import { after, NextRequest, NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import { adminClient } from "@/lib/supabase/admin";
import type { Row } from "@/lib/entities";
import { normalizeConversationalText, detectLanguage } from "@/lib/symptom-language";
import {
  chooseNextQuestion,
  classifyConceptMatches,
  isRedFlagAttribute,
  redFlagAnswerIsPositive,
  redFlagNotice,
  type ClinicalConceptMatch,
  type FollowUpQuestion,
} from "@/lib/clinical-reasoning";
import {
  clinicalLlmEnabled,
  extractClinicalMessage,
  validatedLlmFacts,
} from "@/lib/clinical-llm";
import { requestSchema, emptyTriage, categoryTitle, pathByCategory, type Category, type ClinicalEpisodeRow, type ConversationLanguage, type DoctorTriage } from "./contracts";
import { text, canonicalLocation } from "./format";
import { hasEmergencySignals } from "./emergency-signals";
import { shouldUseClinicalLlmFastPath } from "./conversation";
import { matchClinicalConcepts, resolveDoctorTriage } from "./clinical-repository";
import { searchDirectory, emergencyResources, resultFor } from "./directory-repository";
import { prepareClinicalEpisode } from "./episode-service";
import { applyMedicineFirstRoute } from "./triage";
import { humanReply, naturalFollowUp, unclearSymptomReply } from "./replies";

export async function handleAssistantRequest(request: NextRequest) {
  const origin = request.headers.get("origin");

  if (origin && origin !== request.nextUrl.origin) {
    return NextResponse.json(
      { error: "Invalid request origin." },
      { status: 403 },
    );
  }

  try {
    const user = await currentUser();

    if (!user) {
      return NextResponse.json(
        { error: "Sign in to use Healthcare Central Assistant." },
        { status: 401 },
      );
    }

    if (user.status !== "Active" || !["patient", "admin"].includes(user.role)) {
      return NextResponse.json(
        { error: "This account cannot use the Assistant." },
        { status: 403 },
      );
    }

    const parsed = requestSchema.safeParse(await request.json());

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Enter a valid message." },
        { status: 400 },
      );
    }

    const selectedLocation = canonicalLocation(parsed.data.location);

    if (parsed.data.location && !selectedLocation) {
      return NextResponse.json(
        { error: "Choose a location from the list." },
        { status: 400 },
      );
    }

    const db = await supabase();
    const stateDb = adminClient();
    const originalQuery = parsed.data.message.trim();
    const requestedCategory = parsed.data.category;
    const normalizedCurrent = normalizeConversationalText(originalQuery);
    const conversationId =
      parsed.data.conversationId || globalThis.crypto.randomUUID();

    // Fast path: load episode state and run the cheap deterministic concept/triage
    // probes in parallel. Most common symptoms can be answered without waiting
    // for any model call.
    let prefetchedActiveEpisode: ClinicalEpisodeRow | null = null;
    let prefetchedPendingQuestion: FollowUpQuestion | null = null;
    let fastConceptMatches: ClinicalConceptMatch[] = [];
    let fastTriage: DoctorTriage | null = null;

    if (requestedCategory === "doctor") {
      // The first message in a new browser conversation cannot have an active
      // episode yet, so avoid an unnecessary database round trip.
      const activeEpisodeLookup = parsed.data.conversationId
        ? stateDb
            .from("clinical_episodes")
            .select(
              "id,user_id,conversation_id,status,primary_concept_id,primary_concept_code,primary_specialty_name,context_text,pending_question_id,pending_attribute_key,urgency_level",
            )
            .eq("user_id", user.id)
            .eq("conversation_id", conversationId)
            .eq("status", "active")
            .order("updated_at", { ascending: false })
            .limit(1)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null });

      const [activeEpisodeResult, fastConceptResult, fastTriageResult] =
        await Promise.all([
          activeEpisodeLookup,
          matchClinicalConcepts(db, stateDb, normalizedCurrent),
          resolveDoctorTriage(db, normalizedCurrent),
        ]);

      if (activeEpisodeResult.error) {
        console.error(
          "Clinical episode lookup failed",
          activeEpisodeResult.error.message,
        );
      } else {
        prefetchedActiveEpisode =
          (activeEpisodeResult.data as ClinicalEpisodeRow | null) || null;
      }

      fastConceptMatches = fastConceptResult;

      fastTriage = fastTriageResult;

      if (prefetchedActiveEpisode?.pending_question_id) {
        const pendingResult = await stateDb
          .from("symptom_followup_questions")
          .select(
            "id,concept_id,attribute_key,question_en,question_bn,question_banglish,answer_type,options,priority,required",
          )
          .eq("id", prefetchedActiveEpisode.pending_question_id)
          .maybeSingle();

        if (pendingResult.data) {
          prefetchedPendingQuestion = {
            ...pendingResult.data,
            options: Array.isArray(pendingResult.data.options)
              ? pendingResult.data.options.map(String)
              : [],
          } as FollowUpQuestion;
        }
      }
    }

    const episodeSummaryForLlm = prefetchedActiveEpisode
      ? [
          prefetchedActiveEpisode.primary_concept_code
            ? `Primary concept: ${prefetchedActiveEpisode.primary_concept_code}`
            : "",
          prefetchedActiveEpisode.primary_specialty_name
            ? `Current route: ${prefetchedActiveEpisode.primary_specialty_name}`
            : "",
          prefetchedActiveEpisode.context_text
            ? `Episode context: ${prefetchedActiveEpisode.context_text.slice(-600)}`
            : "",
        ]
          .filter(Boolean)
          .join(" | ")
      : null;

    const pendingQuestionForLlm = prefetchedPendingQuestion
      ? [
          prefetchedPendingQuestion.question_en,
          prefetchedPendingQuestion.question_bn,
          prefetchedPendingQuestion.question_banglish,
        ]
          .filter(Boolean)
          .join(" / ")
      : null;

    const shouldCallLlm =
      requestedCategory === "doctor" &&
      shouldUseClinicalLlmFastPath({
        message: originalQuery,
        pendingQuestion: prefetchedPendingQuestion,
        fastConceptMatches,
        fastTriage,
      });

    // At most ONE model call per message. Known/common symptoms skip the model.
    const llmExtraction = shouldCallLlm
      ? await extractClinicalMessage({
          message: originalQuery,
          history: parsed.data.history,
          activeEpisodeSummary: episodeSummaryForLlm,
          pendingQuestion: pendingQuestionForLlm,
        })
      : null;
    const llmFacts = validatedLlmFacts(originalQuery, llmExtraction);
    const llmUsed = Boolean(llmExtraction);
    const detectedLanguage = detectLanguage(originalQuery);
    const language: ConversationLanguage = detectedLanguage !== "en" ? detectedLanguage : llmExtraction?.language || detectedLanguage;
    const currentClinicalQuery = [
      normalizedCurrent,
      llmFacts.canonicalQuery,
    ]
      .filter(Boolean)
      .join(" ")
      .slice(0, 1200);

    const { conceptMatches, questions, primaryConcept, clinicalEvidence, followUpAnswer, episode, episodeId, episodeContext, newEpisodeStarted, currentTriage } = await prepareClinicalEpisode({
      db, stateDb, userId: user.id, history: parsed.data.history, requestedCategory,
      normalizedCurrent, originalQuery, conversationId, prefetchedActiveEpisode,
      prefetchedPendingQuestion, fastConceptMatches, fastTriage, llmExtraction,
      llmFacts, llmUsed, currentClinicalQuery,
    });
    let followUp: FollowUpQuestion | null = null;

    let triage: DoctorTriage | null = null;
    let urgent = hasEmergencySignals(episodeContext);

    if (requestedCategory === "doctor") {
      const resolvedTriage =
        (!llmUsed && episodeContext === normalizedCurrent
          ? currentTriage
          : await resolveDoctorTriage(db, episodeContext)) || emptyTriage;
      triage = resolvedTriage;

      const episodeMentions = classifyConceptMatches(
        episodeContext,
        conceptMatches,
      );
      let safetyText =
        episodeMentions[0]?.normalized_query || episodeContext;

      for (const mention of episodeMentions) {
        if (mention.polarity === "absent" && mention.matched_alias) {
          safetyText = safetyText
            .split(mention.matched_alias.toLowerCase())
            .join(" ");
        }
      }

      const hasAbsentSymptoms = episodeMentions.some((item) => item.polarity === "absent");
      // Re-evaluate remaining positive/uncertain text rather than disabling all emergency rules.
      const safetyTriage = hasAbsentSymptoms && safetyText.trim()
        ? await resolveDoctorTriage(db, safetyText)
        : hasAbsentSymptoms ? null : resolvedTriage;

      const llmSafetyText = llmFacts.safetySignals
        .map((item) => item.canonical_signal)
        .join(" ");

      urgent =
        hasEmergencySignals([safetyText, llmSafetyText].filter(Boolean).join(" ")) ||
        (!hasAbsentSymptoms && hasEmergencySignals(originalQuery)) ||
        Boolean(safetyTriage?.urgent);

      if (
        !resolvedTriage.primary_specialty_name &&
        (primaryConcept?.default_specialty_name ||
          episode?.primary_specialty_name)
      ) {
        triage = {
          ...resolvedTriage,
          primary_specialty_id:
            primaryConcept?.default_specialty_id || null,
          primary_specialty_name:
            primaryConcept?.default_specialty_name ||
            episode?.primary_specialty_name ||
            null,
        };
      }

      triage = applyMedicineFirstRoute(triage, primaryConcept, urgent);

      if (
        !urgent &&
        primaryConcept &&
        followUpAnswer &&
        isRedFlagAttribute(followUpAnswer.key) &&
        redFlagAnswerIsPositive(followUpAnswer.value)
      ) {
        urgent = true;
        triage = {
          ...(triage || emptyTriage),
          urgent: true,
          emergency_notice: redFlagNotice(primaryConcept.code, language),
        };
      }

      followUp = urgent
        ? null
        : chooseNextQuestion(
            questions,
            clinicalEvidence,
            primaryConcept?.code || episode?.primary_concept_code || "",
          );

      if (episodeId) {
        const episodeUpdate = {
          pending_question_id: followUp?.id || null,
          pending_attribute_key: followUp?.attribute_key || null,
          urgency_level: urgent
            ? "emergency"
            : followUp
              ? "unknown"
              : "routine",
          status: urgent ? "closed" : "active",
          closed_at: urgent ? new Date().toISOString() : null,
          updated_at: new Date().toISOString(),
          primary_concept_id:
            episode?.primary_concept_id ||
            primaryConcept?.concept_id ||
            null,
          primary_concept_code:
            episode?.primary_concept_code ||
            primaryConcept?.code ||
            null,
          primary_specialty_name:
            triage?.primary_specialty_name ||
            episode?.primary_specialty_name ||
            primaryConcept?.default_specialty_name ||
            null,
        };

        const stateUpdate = await stateDb
          .from("clinical_episodes")
          .update(episodeUpdate)
          .eq("id", episodeId)
          .eq("user_id", user.id);

        if (stateUpdate.error) {
          console.error(
            "Clinical episode state update failed",
            stateUpdate.error.message,
          );
        }
      }
    }

    const needsMoreInfo =
      requestedCategory === "doctor" && !urgent && Boolean(followUp);
    const needsClarification =
      requestedCategory === "doctor" &&
      !urgent &&
      !primaryConcept &&
      !llmFacts.symptoms.some((item) => item.polarity !== "absent");
    const needsGuidance = needsMoreInfo || needsClarification;

    const category: Category = urgent ? "hospital" : requestedCategory;

    let searchTerm = normalizedCurrent.slice(0, 160);
    let context = primaryConcept
      ? `Clinical concept: ${primaryConcept.canonical_name}`
      : "";

    if (
      requestedCategory === "doctor" &&
      triage?.primary_specialty_name &&
      !urgent
    ) {
      searchTerm = triage.primary_specialty_name;
      context = `Suggested specialist: ${triage.primary_specialty_name}`;
    }

    if (urgent) {
      searchTerm = "";
      context =
        triage?.emergency_notice || "Urgent medical assessment may be needed";
    }

    let rows: Row[] = [];
    let emergencyAmbulanceRows: Row[] = [];
    let emergencyMatchedArea = selectedLocation;

    if (needsGuidance) {
      rows = [];
    } else if (urgent) {
      const emergency = await emergencyResources(db, selectedLocation);
      rows = emergency.hospitals;
      emergencyAmbulanceRows = emergency.ambulances;
      emergencyMatchedArea = emergency.matchedArea;
    } else {
      rows = await searchDirectory(
        db,
        category,
        searchTerm,
        selectedLocation,
      );
    }

    if (
      !needsGuidance &&
      rows.length === 0 &&
      requestedCategory === "doctor" &&
      !urgent &&
      !triage?.primary_specialty_name
    ) {
      rows = await searchDirectory(
        db,
        category,
        normalizedCurrent.slice(0, 160),
        selectedLocation,
      );
    }

    const usedNearby =
      category === "doctor" &&
      rows.length > 0 &&
      Boolean(rows[0]._nearby_fallback);
    const matchedArea =
      category === "doctor" && rows.length > 0
        ? text(rows[0]._matched_area)
        : "";

    if (usedNearby && matchedArea) {
      context = [context, `Nearest available area: ${matchedArea}`]
        .filter(Boolean)
        .join(" · ");
    }

    const results = rows.slice(0, 6).map((row) => resultFor(category, row));
    const emergencyHospitals = urgent ? results.slice(0, 4) : [];
    const emergencyAmbulances = urgent
      ? emergencyAmbulanceRows
          .slice(0, 4)
          .map((row) => resultFor("ambulance", row))
      : [];

    const params = new URLSearchParams();

    if (searchTerm) params.set("q", searchTerm);

    if (selectedLocation && category !== "medicine") {
      params.set("location", selectedLocation);
    }

    const directoryUrl = `${pathByCategory[category]}${
      params.toString() ? `?${params.toString()}` : ""
    }`;

    const fallbackReply =
      needsMoreInfo && followUp
        ? naturalFollowUp({ question: followUp, language, evidence: clinicalEvidence, concept: primaryConcept, firstTurn: newEpisodeStarted })
        : needsClarification
          ? unclearSymptomReply(language)
          : humanReply({
            language,
            requestedCategory,
            category,
            urgent,
            triage,
            resultCount: results.length,
            location: selectedLocation,
            usedNearby,
            matchedArea,
            primaryConceptCode:
              primaryConcept?.code || episode?.primary_concept_code || null,
            primaryConcept,
          });

    // Patient-facing wording stays local and grounded in clinical routing.
    const reply = fallbackReply;

    // Preserve the audit trail without holding the user-facing response open.
    // Next.js runs this after the response is sent.
    after(async () => {
      const { error: chatSaveError } = await adminClient()
        .from("assistant_messages")
        .insert([
          {
            user_id: user.id,
            role: "user",
            content: originalQuery,
            category: requestedCategory,
            requested_category: requestedCategory,
            location: selectedLocation || null,
            urgent,
            conversation_id: conversationId,
            episode_id: episodeId,
            metadata: {
              source: "healthcare-assistant",
              clinicalEngine:
                requestedCategory === "doctor"
                  ? llmUsed
                    ? "v4-llm"
                    : "v3-fallback"
                  : null,
              llmConfigured: clinicalLlmEnabled(),
              llmUsed,
            },
          },
          {
            user_id: user.id,
            role: "assistant",
            content: reply,
            category,
            requested_category: requestedCategory,
            location: selectedLocation || null,
            urgent,
            conversation_id: conversationId,
            episode_id: episodeId,
            metadata: {
              context,
              usedNearby,
              matchedArea,
              emergencyMatchedArea,
              emergencyHospitalCount: emergencyHospitals.length,
              emergencyAmbulanceCount: emergencyAmbulances.length,
              primarySpecialty: triage?.primary_specialty_name || null,
              clinicalEngine:
                requestedCategory === "doctor"
                  ? llmUsed
                    ? "v4-llm"
                    : "v3-fallback"
                  : null,
              llmConfigured: clinicalLlmEnabled(),
              llmUsed,
              conversationId,
              episodeId,
              newEpisodeStarted,
              primaryConcept: primaryConcept?.code || null,
              concepts: conceptMatches.map((item) => ({
                code: item.code,
                name: item.canonical_name,
                score: item.score,
              })),
              evidence: clinicalEvidence,
              needsMoreInfo: needsGuidance,
              followUpAttribute: followUp?.attribute_key || null,
            },
          },
        ]);

      if (chatSaveError) {
        console.error("Assistant chat history save failed", chatSaveError);
      }
    });

    return NextResponse.json(
      {
        category,
        requestedCategory,
        language,
        conversationId,
        episodeId,
        newEpisodeStarted,
        location: selectedLocation,
        urgent,
        title: categoryTitle[category],
        context,
        reply,
        triage,
        usedNearby,
        matchedArea,
        results,
        clinicalState: {
          engine:
            requestedCategory === "doctor"
              ? llmUsed
                ? "v4-llm"
                : "v3-fallback"
              : "directory",
          llmConfigured: clinicalLlmEnabled(),
          llmUsed,
          concepts: conceptMatches.map((item) => ({
            code: item.code,
            name:
              language === "bn" && item.canonical_bn
                ? item.canonical_bn
                : item.canonical_name,
            score: item.score,
            matchedAlias: item.matched_alias,
          })),
          evidence: clinicalEvidence,
          needsMoreInfo: needsGuidance,
          languageUnderstanding: llmUsed
            ? {
                normalizedSummary: llmExtraction?.normalized_summary || "",
                symptomCount: llmFacts.symptoms.length,
                safetySignalCount: llmFacts.safetySignals.length,
              }
            : null,
        },
        followUp:
          needsMoreInfo && followUp
            ? {
                attributeKey: followUp.attribute_key,
                question:
                  language === "bn"
                    ? followUp.question_bn
                    : language === "banglish"
                      ? followUp.question_banglish
                      : followUp.question_en,
                answerType: followUp.answer_type,
                options: followUp.options,
              }
            : null,
        emergencyNumber: urgent ? "999" : null,
        emergencyHospitals,
        emergencyAmbulances,
        emergencyMatchedArea,
        directoryUrl,
        directoryLabel: `View all ${categoryTitle[category].toLowerCase()}`,
      },
      {
        headers: {
          "Cache-Control": "private, no-store",
        },
      },
    );
  } catch (error) {
    console.error("Healthcare Central Assistant error", error);

    return NextResponse.json(
      {
        error: "Search is temporarily unavailable. Please try again.",
      },
      { status: 503 },
    );
  }
}
