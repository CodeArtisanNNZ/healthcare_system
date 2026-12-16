import "server-only";
import type { supabase } from "@/lib/supabase/server";
import type { adminClient } from "@/lib/supabase/admin";
import { normalizeConversationalText } from "@/lib/symptom-language";
import { answerEvidence, classifyConceptMatches, conceptEvidence, dedupeEvidence, extractGenericEvidence, isExplicitNewProblem, isLikelyFollowUpAnswer, type ClinicalConceptMatch, type ClinicalEvidence, type FollowUpQuestion } from "@/lib/clinical-reasoning";
import type { LlmClinicalExtraction, validatedLlmFacts } from "@/lib/clinical-llm";
import type { Category, ClinicalEpisodeRow, DoctorTriage } from "./contracts";
import { shouldCarryRecentSymptomHistory } from "./conversation";
import { matchClinicalConcepts, resolveDoctorTriage } from "./clinical-repository";

type EpisodeInput = {
  db: Awaited<ReturnType<typeof supabase>>;
  stateDb: ReturnType<typeof adminClient>;
  userId: string;
  history: Array<{ role: "user" | "assistant"; content: string }>;
  requestedCategory: Category;
  normalizedCurrent: string;
  originalQuery: string;
  conversationId: string;
  prefetchedActiveEpisode: ClinicalEpisodeRow | null;
  prefetchedPendingQuestion: FollowUpQuestion | null;
  fastConceptMatches: ClinicalConceptMatch[];
  fastTriage: DoctorTriage | null;
  llmExtraction: LlmClinicalExtraction | null;
  llmFacts: ReturnType<typeof validatedLlmFacts>;
  llmUsed: boolean;
  currentClinicalQuery: string;
};

export async function prepareClinicalEpisode({
  db, stateDb, userId, history, requestedCategory, normalizedCurrent, originalQuery, conversationId, prefetchedActiveEpisode, prefetchedPendingQuestion, fastConceptMatches, fastTriage, llmExtraction, llmFacts, llmUsed, currentClinicalQuery
}: EpisodeInput) {
  let conceptMatches: ClinicalConceptMatch[] = [];
  let currentConceptMatches: ClinicalConceptMatch[] = [];
  let questions: FollowUpQuestion[] = [];
  let primaryConcept: ClinicalConceptMatch | null = null;
  let clinicalEvidence: ClinicalEvidence[] = [];
  let followUpAnswer: ClinicalEvidence | null = null;
  let episode: ClinicalEpisodeRow | null = null;
  let episodeId: string | null = null;
  let episodeContext = normalizedCurrent;
  let newEpisodeStarted = false;

  let currentTriage: DoctorTriage | null = null;

  if (requestedCategory === "doctor") {
    if (llmUsed) {
      const [conceptResult, triageResult] = await Promise.all([
        matchClinicalConcepts(db, stateDb, currentClinicalQuery),
        resolveDoctorTriage(db, currentClinicalQuery),
      ]);

      currentConceptMatches = conceptResult;

      currentTriage = triageResult;
    } else {
      currentConceptMatches = fastConceptMatches;
      currentTriage = fastTriage;
    }

    const currentMentions = classifyConceptMatches(
      currentClinicalQuery,
      currentConceptMatches,
    );
    const currentPrimary =
      currentMentions.find((item) => item.polarity === "present") ||
      currentMentions.find((item) => item.polarity === "uncertain") ||
      null;

    let activeEpisode = prefetchedActiveEpisode;
    let pendingQuestion = prefetchedPendingQuestion;

    const strongDifferentConcept =
      Boolean(
        activeEpisode &&
          currentPrimary?.code &&
          activeEpisode.primary_concept_code &&
          currentPrimary.code !== activeEpisode.primary_concept_code &&
          Number(currentPrimary.score || 0) >= 0.82,
      );

    const llmUnderstandsFollowUp =
      Boolean(
        pendingQuestion &&
          llmExtraction?.answers_previous_question &&
          llmExtraction.previous_answer_polarity !== "none",
      );

    const looksLikeFollowUp =
      Boolean(
        pendingQuestion &&
          !strongDifferentConcept &&
          (isLikelyFollowUpAnswer(originalQuery, pendingQuestion) ||
            llmUnderstandsFollowUp),
      );

    if (pendingQuestion && looksLikeFollowUp) {
      let answerValue = originalQuery;

      if (llmUnderstandsFollowUp && llmExtraction) {
        answerValue =
          llmExtraction.previous_answer_polarity === "yes"
            ? "Yes"
            : llmExtraction.previous_answer_polarity === "no"
              ? "No"
              : llmExtraction.previous_answer_polarity === "uncertain"
                ? "Not sure"
                : llmExtraction.answer_summary || originalQuery;
      }

      followUpAnswer = answerEvidence(pendingQuestion, answerValue);
    }

    const llmSaysNewEpisode =
      Boolean(
        llmExtraction?.new_episode &&
          llmExtraction.new_episode_confidence >= 0.78 &&
          !followUpAnswer,
      );

    let startNewEpisode =
      !activeEpisode ||
      isExplicitNewProblem(originalQuery) ||
      llmSaysNewEpisode ||
      Boolean(strongDifferentConcept && !followUpAnswer);

    if (
      activeEpisode &&
      !followUpAnswer &&
      !activeEpisode.pending_question_id &&
      currentPrimary?.code &&
      activeEpisode.primary_concept_code &&
      currentPrimary.code !== activeEpisode.primary_concept_code
    ) {
      startNewEpisode = true;
    }

    if (
      activeEpisode &&
      !followUpAnswer &&
      !activeEpisode.pending_question_id &&
      !currentPrimary &&
      currentTriage?.primary_specialty_name &&
      activeEpisode.primary_specialty_name &&
      currentTriage.primary_specialty_name !==
        activeEpisode.primary_specialty_name &&
      normalizedCurrent.length >= 5
    ) {
      startNewEpisode = true;
    }

    if (startNewEpisode && activeEpisode) {
      await stateDb
        .from("clinical_episodes")
        .update({
          status: "closed",
          closed_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          pending_question_id: null,
          pending_attribute_key: null,
        })
        .eq("id", activeEpisode.id)
        .eq("user_id", userId);

      activeEpisode = null;
    }

    if (!activeEpisode) {
      const createResult = await stateDb
        .from("clinical_episodes")
        .insert({
          user_id: userId,
          conversation_id: conversationId,
          status: "active",
          primary_concept_id: currentPrimary?.concept_id || null,
          primary_concept_code: currentPrimary?.code || null,
          primary_specialty_name:
            currentPrimary?.default_specialty_name ||
            currentTriage?.primary_specialty_name ||
            null,
          context_text: currentClinicalQuery,
          urgency_level: "unknown",
        })
        .select(
          "id,user_id,conversation_id,status,primary_concept_id,primary_concept_code,primary_specialty_name,context_text,pending_question_id,pending_attribute_key,urgency_level",
        )
        .single();

      if (createResult.error) {
        throw new Error(createResult.error.message);
      }

      episode = createResult.data as ClinicalEpisodeRow;
      newEpisodeStarted = true;
    } else {
      const nextContext = followUpAnswer
        ? activeEpisode.context_text
        : [activeEpisode.context_text, currentClinicalQuery]
            .filter(Boolean)
            .join(" ")
            .slice(-1800);

      const updateResult = await stateDb
        .from("clinical_episodes")
        .update({
          primary_concept_id:
            activeEpisode.primary_concept_id ||
            currentPrimary?.concept_id ||
            null,
          primary_concept_code:
            activeEpisode.primary_concept_code ||
            currentPrimary?.code ||
            null,
          primary_specialty_name:
            activeEpisode.primary_specialty_name ||
            currentPrimary?.default_specialty_name ||
            currentTriage?.primary_specialty_name ||
            null,
          context_text: nextContext,
          updated_at: new Date().toISOString(),
        })
        .eq("id", activeEpisode.id)
        .eq("user_id", userId)
        .select(
          "id,user_id,conversation_id,status,primary_concept_id,primary_concept_code,primary_specialty_name,context_text,pending_question_id,pending_attribute_key,urgency_level",
        )
        .single();

      if (updateResult.error) {
        throw new Error(updateResult.error.message);
      }

      episode = updateResult.data as ClinicalEpisodeRow;
    }

    if (!episode) {
      throw new Error("Unable to create or continue the clinical episode.");
    }

    episodeId = episode.id;
    episodeContext = episode.context_text || normalizedCurrent;

    const canReuseFastClinicalLookup =
      !llmUsed && episodeContext === normalizedCurrent;

    if (canReuseFastClinicalLookup) {
      conceptMatches = currentConceptMatches;
    } else {
      conceptMatches = await matchClinicalConcepts(db, stateDb, episodeContext);

    }

    const episodeMentions = classifyConceptMatches(
      episodeContext,
      conceptMatches,
    );
    const currentMentionsForEvidence = classifyConceptMatches(
      currentClinicalQuery,
      currentConceptMatches,
    );

    primaryConcept =
      episodeMentions.find(
        (item) =>
          item.code === episode?.primary_concept_code &&
          item.polarity !== "absent",
      ) ||
      episodeMentions.find((item) => item.polarity === "present") ||
      episodeMentions.find((item) => item.polarity === "uncertain") ||
      currentPrimary ||
      null;

    const llmEvidence: ClinicalEvidence[] = llmFacts.symptoms.flatMap(
      (item, index) => {
        const facts: ClinicalEvidence[] = [
          {
            key: `llm-symptom:${item.canonical_hint.toLowerCase().replace(/[^a-z0-9]+/g, "-")}:${index}`,
            value: item.canonical_hint,
            source: "message",
            polarity: item.polarity,
            confidence: 0.94,
            conceptId: null,
          },
        ];

        if (item.severity !== "unknown") {
          facts.push({
            key: "severity",
            value: item.severity,
            source: "message",
            polarity: "present",
            confidence: 0.9,
            conceptId: null,
          });
        }

        if (item.body_site) {
          facts.push({
            key: "body_site",
            value: item.body_site,
            source: "message",
            polarity: "present",
            confidence: 0.9,
            conceptId: null,
          });
        }

        if (item.laterality !== "unknown") {
          facts.push({
            key: "laterality",
            value: item.laterality,
            source: "message",
            polarity: "present",
            confidence: 0.9,
            conceptId: null,
          });
        }

        if (item.duration) {
          facts.push({
            key: "duration",
            value: item.duration,
            source: "message",
            polarity: "present",
            confidence: 0.9,
            conceptId: null,
          });
        }

        if (item.onset) {
          facts.push({
            key: "onset",
            value: item.onset,
            source: "message",
            polarity: "present",
            confidence: 0.9,
            conceptId: null,
          });
        }

        return facts;
      },
    );

    const newEvidence = dedupeEvidence([
      ...extractGenericEvidence(originalQuery),
      ...conceptEvidence(currentMentionsForEvidence),
      ...llmEvidence,
      ...(followUpAnswer ? [followUpAnswer] : []),
    ]);

    if (newEvidence.length) {
      const evidencePayload = newEvidence.map((item) => ({
        episode_id: episodeId,
        concept_id: item.conceptId || null,
        evidence_key: item.key,
        value: item.value,
        polarity: item.polarity || "present",
        confidence: item.confidence ?? 0.8,
        source_text: originalQuery,
        updated_at: new Date().toISOString(),
      }));

      const evidenceWrite = await stateDb
        .from("clinical_episode_evidence")
        .upsert(evidencePayload, {
          onConflict: "episode_id,evidence_key",
        });

      if (evidenceWrite.error) {
        console.error(
          "Clinical evidence save failed",
          evidenceWrite.error.message,
        );
      }
    }

    if (newEpisodeStarted) {
      // A new episode has no prior evidence. Reuse the validated facts we
      // just wrote instead of issuing a read immediately after the write.
      clinicalEvidence = newEvidence;
    } else {
      const evidenceResult = await stateDb
        .from("clinical_episode_evidence")
        .select(
          "concept_id,evidence_key,value,polarity,confidence,source_text",
        )
        .eq("episode_id", episodeId)
        .order("updated_at");

      clinicalEvidence = (evidenceResult.data || []).map((item) => ({
        key: item.evidence_key,
        value: item.value,
        source: item.source_text === originalQuery ? "message" : "follow-up",
        polarity: item.polarity,
        confidence: Number(item.confidence || 0.8),
        conceptId: item.concept_id,
      })) as ClinicalEvidence[];
    }

    const primaryConceptId =
      episode.primary_concept_id || primaryConcept?.concept_id || null;

    if (primaryConceptId) {
      const questionResult = await stateDb
        .from("symptom_followup_questions")
        .select(
          "id,concept_id,attribute_key,question_en,question_bn,question_banglish,answer_type,options,priority,required",
        )
        .eq("concept_id", primaryConceptId)
        .eq("active", true)
        .order("priority");

      if (!questionResult.error) {
        questions = (questionResult.data || []).map((row) => ({
          ...row,
          options: Array.isArray(row.options)
            ? row.options.map(String)
            : [],
        })) as FollowUpQuestion[];
      }
    }
  } else {
    const carryHistory = shouldCarryRecentSymptomHistory(originalQuery);
    const userHistory = carryHistory
      ? history
          .filter((item) => item.role === "user")
          .slice(-2)
          .map((item) => normalizeConversationalText(item.content))
      : [];

    episodeContext = [...userHistory, normalizedCurrent]
      .filter(Boolean)
      .join(" ")
      .slice(-500);
    clinicalEvidence = extractGenericEvidence(originalQuery);
  }


  return { conceptMatches, questions, primaryConcept, clinicalEvidence, followUpAnswer, episode, episodeId, episodeContext, newEpisodeStarted, currentTriage };
}
