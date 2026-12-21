import { after, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { currentUser } from "@/lib/auth";
import { checkMembership } from "@/lib/applink/service";
import { browsePublicDirectory, publicDirectoryKinds } from "@/lib/public-directory";
import { supabase } from "@/lib/supabase/server";
import { adminClient } from "@/lib/supabase/admin";
import { healthcareLocations } from "@/lib/locations";
import type { Row } from "@/lib/entities";
import { normalizeConversationalText, detectLanguage, recognizeKnownSymptoms } from "@/lib/symptom-language";
import {
  answerEvidence,
  chooseNextQuestion,
  conversationalFollowUpReply,
  classifyConceptMatches,
  conceptEvidence,
  dedupeEvidence,
  extractGenericEvidence,
  isExplicitNewProblem,
  isLikelyFollowUpAnswer,
  isRedFlagAttribute,
  redFlagAnswerIsPositive,
  redFlagNotice,
  type ClinicalConceptMatch,
  type ClinicalEvidence,
  type FollowUpQuestion,
} from "@/lib/clinical-reasoning";
import {
  clinicalLlmEnabled,
  extractClinicalMessage,
  validatedLlmFacts,
} from "@/lib/clinical-llm";

export const runtime = "nodejs";

const categorySchema = z.enum([
  "doctor",
  "medicine",
  "hospital",
  "lab-test",
  "caregiver",
  "ambulance",
]);

type Category = z.infer<typeof categorySchema>;

const historyItemSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(900),
});

const requestSchema = z
  .object({
    message: z.string().trim().min(1).max(500),
    category: categorySchema.default("doctor"),
    location: z.string().trim().max(100).default(""),
    conversationId: z.string().uuid().optional(),
    privateSession: z.boolean().optional().default(false),
    history: z.array(historyItemSchema).max(10).optional().default([]),
  })
  .strict();

type ResultDetail = { label: string; value: string };

type SearchResult = {
  id: string;
  title: string;
  subtitle?: string;
  details: ResultDetail[];
  phone?: string;
  secondaryPhone?: string;
  href?: string;
};

type TriageMatchedSymptom = {
  phrase: string;
  strength?: number;
};

type TriageSuggestion = {
  specialty_id: string;
  specialty_name: string;
  score?: number;
  matched_count?: number;
  matched_symptoms?: TriageMatchedSymptom[];
};

type DoctorTriage = {
  urgent: boolean;
  emergency_notice: string | null;
  patient_guidance: string | null;
  primary_specialty_id: string | null;
  primary_specialty_name: string | null;
  suggestions: TriageSuggestion[];
};

type ClinicalEpisodeRow = {
  id: string;
  user_id: string;
  conversation_id: string;
  status: "active" | "closed";
  primary_concept_id: string | null;
  primary_concept_code: string | null;
  primary_specialty_name: string | null;
  context_text: string;
  pending_question_id: string | null;
  pending_attribute_key: string | null;
  urgency_level: string;
};

type ConversationLanguage = "bn" | "banglish" | "en";

const emptyTriage: DoctorTriage = {
  urgent: false,
  emergency_notice: null,
  patient_guidance: null,
  primary_specialty_id: null,
  primary_specialty_name: null,
  suggestions: [],
};

const medicineFirstConceptCodes = new Set([
  "headache",
  "dizziness",
  "fever",
  "cough",
  "nausea",
  "vomiting",
  "diarrhea",
  "abdominal_bloating",
  "acid_reflux",
  "appetite_loss",
  "general_weakness",
]);

function applyMedicineFirstRoute(
  triage: DoctorTriage | null,
  primaryConcept: ClinicalConceptMatch | null,
  urgent: boolean,
): DoctorTriage | null {
  if (
    urgent ||
    !primaryConcept ||
    !medicineFirstConceptCodes.has(primaryConcept.code)
  ) {
    return triage;
  }

  return {
    ...(triage || emptyTriage),
    urgent: false,
    emergency_notice: null,
    primary_specialty_id: null,
    primary_specialty_name: "Medicine Specialist",
    suggestions: [],
  };
}

function medicineFirstGuidance(
  conceptCode: string | null,
  language: ConversationLanguage,
) {
  if (conceptCode === "headache") {
    if (language === "bn") {
      return "মৃদু মাথাব্যথা হলে বিশ্রাম, পানি পান, নিয়মিত খাবার ও কিছুক্ষণ স্ক্রিন থেকে দূরে থাকা সহায়ক হতে পারে। ব্যথা না কমলে, বারবার হলে, বা দৈনন্দিন কাজে বাধা দিলে আগে একজন সাধারণ চিকিৎসক বা মেডিসিন ডাক্তার দেখান।";
    }

    if (language === "banglish") {
      return "Mild matha betha hole rest, pani, regular khabar ebong kichukhon screen theke dure thaka helpful hote pare. Betha na komle, bar bar hole, ba daily kaj-e problem korle age General Physician ba Medicine doctor dekhan.";
    }

    return "For a mild headache, rest, fluids, regular food, and a break from screen strain may help. If it does not improve, keeps returning, or affects daily life, start with a General Physician or Medicine doctor.";
  }

  if (conceptCode === "dizziness") {
    if (language === "bn") {
      return "মাথা ঘুরলে বসে বা শুয়ে পড়ুন, সিঁড়ি বা গাড়ি চালানো এড়িয়ে চলুন এবং সম্ভব হলে পানি পান করুন। এটি চলতে থাকলে, বারবার হলে, বা উদ্বেগজনক মনে হলে একজন সাধারণ চিকিৎসক বা মেডিসিন ডাক্তার দেখান।";
    }

    if (language === "banglish") {
      return "Matha ghurle bose ba suye porun, siri ba gari chalano avoid korun, ebong possible hole pani pan korun. Eta cholte thakle, bar bar hole, ba chintar mone hole General Physician ba Medicine doctor dekhan.";
    }

    return "If you feel dizzy, sit or lie down, avoid driving or stairs, and drink fluids if you can. If it continues, returns, or worries you, start with a General Physician or Medicine doctor.";
  }

  return null;
}

function unclearSymptomReply(language: ConversationLanguage) {
  if (language === "bn") {
    return "কী সমস্যা, কোথায় এবং কতদিন ধরে হচ্ছে? হঠাৎ তীব্র বা দ্রুত খারাপ হলে জরুরি চিকিৎসা নিন।";
  }

  if (language === "banglish") {
    return "Ki problem, kothay ebong koto din dhore? Hotat tibro ba rapidly worse hole emergency care nin.";
  }

  return "What is the symptom, where is it, and when did it start? Seek emergency care if it is sudden and severe or rapidly worsening.";
}

const entityByCategory: Record<Category, string> = {
  doctor: "doctors",
  medicine: "medicines",
  hospital: "hospitals",
  "lab-test": "lab_tests",
  caregiver: "caregivers",
  ambulance: "ambulances",
};

const pathByCategory: Record<Category, string> = {
  doctor: "/doctors",
  medicine: "/medicines",
  hospital: "/hospitals",
  "lab-test": "/lab-tests",
  caregiver: "/caregivers",
  ambulance: "/emergency",
};

const categoryTitle: Record<Category, string> = {
  doctor: "Doctors",
  medicine: "Medicines",
  hospital: "Hospitals",
  "lab-test": "Lab tests",
  caregiver: "Caregivers",
  ambulance: "Ambulance services",
};

function text(value: unknown) {
  return value === null || value === undefined ? "" : String(value).trim();
}

function detail(label: string, value: unknown): ResultDetail | null {
  const cleaned = text(value);
  return cleaned ? { label, value: cleaned } : null;
}

function compact(items: Array<ResultDetail | null>) {
  return items.filter((item): item is ResultDetail => Boolean(item));
}

function canonicalLocation(value: string) {
  if (!value) return "";

  return (
    healthcareLocations.find(
      (item) => item.toLowerCase() === value.trim().toLowerCase(),
    ) || ""
  );
}

function normalize(value: string) {
  return value
    .toLowerCase()
    .replace(/[.,/#!$%^&*;:{}=\-_\`~()?]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function shouldCarryRecentSymptomHistory(value: string) {
  const q = normalizeConversationalText(value).toLowerCase().trim();

  if (!q || q.length > 140) return false;

  const followUpPatterns = [
    /^(আর|আরও|এছাড়া|এছাড়াও|সাথে|তার সাথে|এখন|আজ|কাল থেকে|গতকাল থেকে|হ্যাঁ|না)\b/i,
    /^(also|and|plus|now|yes|no|since|for)\b/i,
    /^(aro|ar|sathe|ekhon|aj|kal theke|hya|na)\b/i,
    /^\d+\s*(din|day|days|week|weeks|mas|month|months|ghonta|hour|hours)\b/i,
    /\b(o hocche|o ache|also|too|aro ache|aro hocche|same problem|ager moto|eita|eta|oi ta)\b/i,
    /(ও হচ্ছে|ও আছে|আরও হচ্ছে|আরও আছে|একই সমস্যা|আগের মতো)/i,
  ];

  return followUpPatterns.some((pattern) => pattern.test(q));
}

function shouldUseClinicalLlmFastPath({
  message,
  pendingQuestion,
  fastConceptMatches,
  fastTriage,
}: {
  message: string;
  pendingQuestion: FollowUpQuestion | null;
  fastConceptMatches: ClinicalConceptMatch[];
  fastTriage: DoctorTriage | null;
}) {
  if (!clinicalLlmEnabled()) return false;

  // Cheap, obvious answers should never wait for an LLM.
  if (
    pendingQuestion &&
    isLikelyFollowUpAnswer(message, pendingQuestion)
  ) {
    return false;
  }

  // Only clear follow-up answers skip extraction.

  const q = normalizeConversationalText(message).toLowerCase();
  const topScore = Number(fastConceptMatches[0]?.score || 0);
  const confidentLocalMatch =
    topScore >= 0.9 && Boolean(fastConceptMatches[0]?.default_specialty_name || fastTriage?.primary_specialty_name);

  // LLM extraction is a narrow fallback for a longer, unknown description.
  // Known Bangla/Banglish symptoms and emergency wording always stay local.
  return (
    !confidentLocalMatch &&
    q.length >= 4 &&
    q.length <= 500 &&
    !hasEmergencySignals(message)
  );
}

function hasEmergencySignals(value: string) {
  const q = value.normalize("NFC").replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();

  return [
    // Breathing / choking / severe allergic reaction
    /\b(can(?:not|'t) breathe|unable to breathe|not breathing|gasping for breath|severe difficulty breathing)\b/i,
    /\b(choking.{0,20}(cannot|can't|unable).{0,10}breathe|blue lips.{0,20}breath)\b/i,
    /\b(throat swelling.{0,24}breath|tongue swelling.{0,24}breath|anaphylaxis)\b/i,
    /শ্বাস.{0,18}(বন্ধ|কষ্ট|নিতে পারছি না|নিতে সমস্যা)/i,
    /(গলা|জিহ্বা).{0,14}ফুলে.{0,18}শ্বাসকষ্ট/i,
    /ঠোঁট.{0,12}নীল.{0,18}শ্বাস/i,
    /\b(shash|sas|dom).{0,20}(bondho|nite parchi na|kosto)\b/i,
    /\b(gola|jihba).{0,14}fule.{0,18}shash/i,

    // Chest pain / possible cardiac emergency
    /\b(severe chest pain|crushing chest pain|chest pressure|chest pain.{0,24}(sweating|breath|faint))\b/i,
    /বুকে.{0,16}(তীব্র ব্যথা|চাপ).{0,24}(শ্বাস|ঘাম|অজ্ঞান)?/i,
    /\bbuk(?:e)?\s+(?:e\s+)?(?:tibro\s+)?betha.{0,22}(shash|gham|ojnan)?\b/i,

    // Stroke / sudden neurologic deficit
    /\b(face droop|one sided weakness|one-sided weakness|slurred speech|sudden weakness on one side|sudden vision loss|sudden severe headache|thunderclap headache|worst headache of my life)\b/i,
    /হঠাৎ.{0,20}(তীব্র|প্রচণ্ড|ভয়ানক|ভয়ানক).{0,15}মাথা.{0,10}ব্যথা/i,
    /\b(hotat|hothat).{0,20}(tibro|prochondo|khub).{0,18}matha.{0,10}betha\b/i,
    /মুখ.{0,12}বেঁকে|এক পাশ.{0,12}(দুর্বল|অবশ)|কথা.{0,12}জড়িয়ে/i,
    /\b(mukh beke|ek pashe (?:durbol|obosh)|kotha joriye).{0,28}/i,

    // Consciousness / seizure
    /\b(unconscious|not waking up|unresponsive|fainted.{0,16}not waking)\b/i,
    /\b(seizure.{0,24}(5 minutes|five minutes|not stopping)|continuous seizure|repeated seizure.{0,24}no recovery)\b/i,
    /অজ্ঞান|জ্ঞান নেই|খিঁচুনি.{0,18}(থামছে না|৫ মিনিট|পাঁচ মিনিট)/i,
    /\b(ojnan|gian nai|khichuni.{0,18}(thamche na|5 minute|pach minute))\b/i,

    // Major bleeding / head injury / internal bleeding
    /\b(severe bleeding|uncontrolled bleeding|heavy bleeding.{0,18}(won't|will not|not) stop|vomiting blood|blood vomit)\b/i,
    /\b(head bleeding|bleeding from head|head injury.{0,20}(bleeding|unconscious)|severe head injury)\b/i,
    /রক্ত.{0,16}(বন্ধ হচ্ছে না|অনেক|বমি)|বমি.{0,10}রক্ত/i,
    /মাথা.{0,14}(থেকে|দিয়ে|কেটে).{0,14}রক্ত/i,
    /\b(matha.{0,14}(diye|theke|kete).{0,14}rokto|rokto bondho hocche na|bomi te rokto)\b/i,

    // Poisoning / overdose / severe burn / electrical injury / drowning
    /\b(poisoning|poison swallowed|medicine overdose|drug overdose|severe burn|electric shock.{0,20}unconscious|drowning.{0,20}not breathing)\b/i,
    /বিষ.{0,12}খেয়েছে|ওষুধ.{0,14}বেশি.{0,10}খেয়েছে|গুরুতর.{0,10}পোড়া|বিদ্যুৎস্পৃষ্ট.{0,14}অজ্ঞান/i,
    /\b(bish kheyeche|oshudh beshi kheyeche|agun e onek pure|current lege ojnan)\b/i,

    // Pregnancy / postpartum emergencies
    /\b(pregnan(?:t|cy).{0,24}(heavy bleeding|seizure|fainting)|delivery.{0,20}heavy bleeding)\b/i,
    /গর্ভাবস্থায়.{0,20}(অতিরিক্ত রক্তপাত|খিঁচুনি)|প্রসবের পর.{0,18}অতিরিক্ত রক্তপাত/i,
    /\b(pregnan(?:t|cy).{0,20}(onek rokto|khichuni)|delivery.{0,18}onek rokto)\b/i,
  ].some((pattern) => pattern.test(q));
}

function locationText(category: Category, row: Row) {
  if (category === "doctor" || category === "caregiver") {
    return [
      text(row.location),
      text(row.area),
      text(row.district),
      text(row.chamber_address),
    ]
      .filter(Boolean)
      .join(" ");
  }

  if (category === "hospital" || category === "lab-test") {
    return [text(row.location), text(row.address)].filter(Boolean).join(" ");
  }

  if (category === "ambulance") {
    return [
      text(row.location),
      text(row.city),
      text(row.address),
      text(row.hospital_name),
      text(row.coverage),
    ]
      .filter(Boolean)
      .join(" ");
  }

  return "";
}

function filterByLocation(category: Category, rows: Row[], location: string) {
  if (!location || category === "medicine") return rows;

  const needle = normalize(location);

  return rows.filter((row) => {
    const haystack = normalize(locationText(category, row));
    return (
      haystack.includes(needle) ||
      (category === "ambulance" && haystack.includes("dhaka citywide"))
    );
  });
}

async function searchDirectory(
  db: Awaited<ReturnType<typeof supabase>>,
  category: Category,
  q: string,
  location: string,
) {
  const entity = entityByCategory[category];

  const filtered = await db.rpc("search_directory_filtered", {
    entity,
    q: q.slice(0, 160),
    location_filter: category === "medicine" ? "" : location,
    page_number: 1,
  });

  if (!filtered.error) {
    return (filtered.data || []) as Row[];
  }

  const fallback = await db.rpc("search_directory", {
    entity,
    q: q.slice(0, 160),
    page_number: 1,
  });

  if (fallback.error) {
    console.error("Assistant directory search failed", {
      filtered: filtered.error.message,
      fallback: fallback.error.message,
    });

    throw new Error("Search is temporarily unavailable. Please try again.");
  }

  return filterByLocation(
    category,
    (fallback.data || []) as Row[],
    location,
  );
}

async function emergencyResources(
  db: Awaited<ReturnType<typeof supabase>>,
  location: string,
) {
  const dedupe = (rows: Row[]) => {
    const seen = new Set<string>();
    return rows.filter((row) => {
      const id = String(row.id);
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  };

  let hospitals = await searchDirectory(db, "hospital", "", location);
  let ambulances = await searchDirectory(db, "ambulance", "", location);
  let matchedArea = location;

  if (location && (hospitals.length < 3 || ambulances.length < 3)) {
    const { data: fallback } = await db
      .from("healthcare_area_fallbacks")
      .select("canonical_area,nearby_areas")
      .eq("area", location)
      .maybeSingle();

    const nearby = [
      text(fallback?.canonical_area),
      ...((Array.isArray(fallback?.nearby_areas)
        ? fallback.nearby_areas
        : []) as string[]),
    ]
      .filter(Boolean)
      .filter((area, index, all) => all.indexOf(area) === index)
      .filter((area) => normalize(area) !== normalize(location))
      .slice(0, 4);

    for (const area of nearby) {
      if (hospitals.length < 3) {
        hospitals = dedupe([
          ...hospitals,
          ...(await searchDirectory(db, "hospital", "", area)),
        ]);
      }

      if (ambulances.length < 3) {
        ambulances = dedupe([
          ...ambulances,
          ...(await searchDirectory(db, "ambulance", "", area)),
        ]);
      }

      if ((hospitals.length >= 3 || ambulances.length >= 3) && !matchedArea) {
        matchedArea = area;
      }

      if (hospitals.length >= 3 && ambulances.length >= 3) break;
    }
  }

  // If the directory has no area-specific rows, still show verified emergency
  // options rather than leaving an urgent user with an empty screen.
  if (hospitals.length === 0) {
    hospitals = await searchDirectory(db, "hospital", "", "");
  }

  if (ambulances.length === 0) {
    ambulances = await searchDirectory(db, "ambulance", "", "");
  }

  return {
    hospitals: dedupe(hospitals).slice(0, 4),
    ambulances: dedupe(ambulances).slice(0, 4),
    matchedArea,
  };
}

async function matchClinicalConcepts(
  db: Awaited<ReturnType<typeof supabase>>,
  stateDb: ReturnType<typeof adminClient>,
  query: string,
): Promise<ClinicalConceptMatch[]> {
  const known = recognizeKnownSymptoms(query);
  const dictionaryLookup = async (): Promise<ClinicalConceptMatch[]> => {
    if (!known.length) return [];
    // Only the non-patient clinical reference dictionary is read here.
    const { data, error } = await stateDb.from("symptom_concepts")
      .select("id,code,canonical_name,canonical_bn,default_specialty_id")
      .eq("active", true).in("code", known.map(item => item.code));
    if (error || !data) return [];
    const specialtyIds = [...new Set(data.map(row => row.default_specialty_id).filter(Boolean))];
    const specialties = specialtyIds.length
      ? await stateDb.from("specialties").select("id,name").in("id", specialtyIds)
      : { data: [] };
    const names = new Map((specialties.data || []).map(row => [row.id, row.name]));
    return known.flatMap(item => {
      const row = data.find(entry => entry.code === item.code);
      return row ? [{
        concept_id: row.id, code: row.code, canonical_name: row.canonical_name,
        canonical_bn: row.canonical_bn, matched_alias: item.alias, score: 0.95,
        normalized_query: query.toLowerCase(), default_specialty_id: row.default_specialty_id,
        default_specialty_name: names.get(row.default_specialty_id) || null,
      }] : [];
    });
  };
  // A bounded RPC supplements the direct lookup with less common concepts.
  const [direct, rpc] = await Promise.all([
    dictionaryLookup(),
    db.rpc("match_symptom_concepts", { query_text: query })
      .abortSignal(AbortSignal.timeout(1800)),
  ]);
  const additional = rpc.error ? [] : (rpc.data || []) as ClinicalConceptMatch[];
  return [...direct, ...additional.filter(item => !direct.some(match => match.code === item.code))];
}

async function resolveDoctorTriage(
  db: Awaited<ReturnType<typeof supabase>>,
  query: string,
): Promise<DoctorTriage> {
  const { data, error } = await db.rpc("resolve_doctor_triage_multi", {
    query_text: query.slice(-500),
  }).abortSignal(AbortSignal.timeout(2200));

  if (error) {
    console.error("Doctor triage resolver unavailable", error.message);
    return emptyTriage;
  }

  if (!data || typeof data !== "object") return emptyTriage;

  const raw = data as Partial<DoctorTriage>;

  return {
    urgent: Boolean(raw.urgent),
    emergency_notice:
      typeof raw.emergency_notice === "string" ? raw.emergency_notice : null,
    patient_guidance:
      typeof raw.patient_guidance === "string" ? raw.patient_guidance : null,
    primary_specialty_id:
      typeof raw.primary_specialty_id === "string"
        ? raw.primary_specialty_id
        : null,
    primary_specialty_name:
      typeof raw.primary_specialty_name === "string"
        ? raw.primary_specialty_name
        : null,
    suggestions: Array.isArray(raw.suggestions)
      ? (raw.suggestions as TriageSuggestion[]).slice(0, 3)
      : [],
  };
}

function resultFor(category: Category, row: Row): SearchResult {
  if (category === "doctor") {
    return {
      id: row.id,
      title: text(row.full_name) || "Doctor",
      subtitle: text(row.specialization) || undefined,
      details: compact([
        detail("Qualification", row.qualification),
        detail("Hospital", row.hospital_name || row.chamber_name),
        detail("Experience", row.experience ? `${row.experience} years` : ""),
        detail("Location", row.area || row.location),
        detail(
          "Consultation fee",
          row.consultation_fee ? `৳${row.consultation_fee}` : "",
        ),
      ]),
      href: `/doctors/${row.id}`,
    };
  }

  if (category === "medicine") {
    return {
      id: row.id,
      title: text(row.name) || "Medicine",
      subtitle:
        [text(row.generic), text(row.strength)].filter(Boolean).join(" · ") ||
        undefined,
      details: [],
      href: `/medicines/${row.id}`,
    };
  }

  if (category === "hospital") {
    return {
      id: row.id,
      title: text(row.name) || "Hospital",
      subtitle: text(row.departments) || undefined,
      details: compact([
        detail("Location", row.location),
        detail("Address", row.address),
      ]),
      phone: text(row.phone) || undefined,
      secondaryPhone: text(row.emergency_phone) || undefined,
      href: `/hospitals/${row.id}`,
    };
  }

  if (category === "lab-test") {
    return {
      id: row.id,
      title: text(row.test_name) || "Lab test",
      subtitle: text(row.laboratory_name) || undefined,
      details: compact([
        detail("Price", row.price ? `৳${row.price}` : ""),
        detail("Location", row.location),
      ]),
      phone: text(row.contact) || undefined,
    };
  }

  if (category === "caregiver") {
    return {
      id: row.id,
      title: text(row.full_name) || "Caregiver",
      subtitle: text(row.qualification) || undefined,
      details: compact([
        detail("Services", row.services),
        detail("Experience", row.experience ? `${row.experience} years` : ""),
        detail("Location", row.location),
        detail("Daily fee", row.fee_per_day ? `৳${row.fee_per_day}` : ""),
      ]),
    };
  }

  return {
    id: row.id,
    title: text(row.service_name) || "Ambulance service",
    subtitle: text(row.ambulance_type) || undefined,
    details: compact([
      detail("Location", row.location || row.city),
      detail("Hospital", row.hospital_name),
      detail("Availability", row.availability),
      detail("Coverage", row.coverage),
    ]),
    phone: text(row.driver_phone) || undefined,
    secondaryPhone: text(row.alternate_phone) || undefined,
  };
}

// Keep the conversation layer separate from medical routing: it can explain
// the existing decision, but cannot change urgency or recommend medication.
function symptomAcknowledgement(
  concept: ClinicalConceptMatch | null,
  language: ConversationLanguage,
) {
  if (!concept) return "";
  const banglishNames: Record<string, string> = {
    headache: "matha betha", dizziness: "matha ghora", fever: "jor",
    cough: "kashi", nausea: "bomi bomi bhab", vomiting: "bomi",
    diarrhea: "patla paykhana", chest_pain: "buke betha",
    breathing_difficulty: "shashkosto", abdominal_pain: "pet betha",
    general_weakness: "durbolota", sore_throat: "gola betha",
    back_pain: "pithe betha", eye_problem: "chokher shomossha",
  };
  if (language === "bn") {
    return concept.canonical_bn
      ? `আপনি ${concept.canonical_bn} নিয়ে বলছেন।`
      : "";
  }
  if (language === "banglish") {
    const name = banglishNames[concept.code];
    return name ? `Apni ${name} niye bolchen.` : "";
  }
  return `You're describing ${concept.canonical_name.toLowerCase()}.`;
}

function naturalFollowUp({
  question, language, evidence, concept, firstTurn,
}: {
  question: FollowUpQuestion;
  language: ConversationLanguage;
  evidence: ClinicalEvidence[];
  concept: ClinicalConceptMatch | null;
  firstTurn: boolean;
}) {
  const prompt = conversationalFollowUpReply(question, language, evidence);
  if (isRedFlagAttribute(question.attribute_key)) {
    const lead = language === "bn"
      ? "আগে একটি জরুরি বিষয় নিশ্চিত করি।"
      : language === "banglish"
        ? "Age ekta joruri bishoy nishchit kori."
        : "First, I want to check for a warning sign.";
    return [lead, prompt].join(" ");
  }
  return [firstTurn ? symptomAcknowledgement(concept, language) : "", prompt]
    .filter(Boolean).join(" ");
}

function humanReply({
  language,
  requestedCategory,
  category,
  urgent,
  triage,
  resultCount,
  location,
  usedNearby,
  matchedArea,
  primaryConceptCode,
  primaryConcept,
}: {
  language: ConversationLanguage;
  requestedCategory: Category;
  category: Category;
  urgent: boolean;
  triage: DoctorTriage | null;
  resultCount: number;
  location: string;
  usedNearby: boolean;
  matchedArea: string;
  primaryConceptCode: string | null;
  primaryConcept: ClinicalConceptMatch | null;
}) {
  if (urgent) {
    const notice = triage?.emergency_notice?.trim();

    if (language === "bn") {
      return ["এখনই নিকটস্থ জরুরি বিভাগে যান। জরুরি অ্যাম্বুলেন্সের জন্য ৯৯৯-এ কল করুন। অনলাইন উত্তরের জন্য অপেক্ষা করবেন না।", notice].filter(Boolean).join(" ");
    }
    if (language === "banglish") {
      return ["Ekhoni nearest emergency department-e jan. Ambulance-er jonno 999-e call korun. Online reply-er jonno wait korben na.", notice].filter(Boolean).join(" ");
    }
    return ["Go to the nearest emergency department now. Call 999 for an emergency ambulance. Do not wait for an online reply.", notice].filter(Boolean).join(" ");
  }

  if (requestedCategory === "doctor") {
    const specialty = triage?.primary_specialty_name?.trim();
    const localGuidance = medicineFirstGuidance(primaryConceptCode, language);
    const guidance = localGuidance || triage?.patient_guidance || "";

    if (specialty) {
      const nearby = usedNearby && matchedArea;
      if (language === "bn") {
        return [guidance || symptomAcknowledgement(primaryConcept, language), localGuidance ? "" : `আপনার উপসর্গের জন্য ${specialty} দিয়ে শুরু করা যুক্তিসংগত হতে পারে।`, nearby ? `কাছের ${matchedArea} এলাকার ডাক্তার দেখাচ্ছি।` : !resultCount ? "এই মুহূর্তে তালিকায় সংশ্লিষ্ট ডাক্তার নেই।" : "", "শুধু এই তথ্য থেকে রোগ নিশ্চিত করা যায় না।"].filter(Boolean).join(" ");
      }
      if (language === "banglish") {
        return [guidance || symptomAcknowledgement(primaryConcept, language), localGuidance ? "" : `Apnar symptom-er jonno ${specialty} diye shuru kora reasonable hote pare.`, nearby ? `Kacher ${matchedArea} area-r doctor dekhacchi.` : !resultCount ? "Ekhon talikay matching doctor nei." : "", "Shudhu ei information diye rog nishchit kora jay na."].filter(Boolean).join(" ");
      }
      return [guidance || symptomAcknowledgement(primaryConcept, language), localGuidance ? "" : `Based on what you described, a ${specialty} would be a reasonable starting point.`, nearby ? `I found doctors in nearby ${matchedArea}.` : !resultCount ? "There are no matching doctors in our directory right now." : "", "I can’t confirm a diagnosis from these symptoms alone."].filter(Boolean).join(" ");
    }

    if (resultCount > 0) {
      if (language === "bn") {
        return usedNearby && matchedArea
          ? `${location}-এ exact matching doctor না থাকায় কাছের ${matchedArea} এলাকার doctor দেখাচ্ছি। যদি উপসর্গ থেকে specialist জানতে চান, সমস্যাটা নিজের ভাষায় লিখুন।`
          : "আপনার search অনুযায়ী matching doctor পেয়েছি। নিচে সবচেয়ে relevant doctorগুলো দেখুন। যদি আসলে উপসর্গ থেকে কোন specialist দরকার সেটা জানতে চান, তাহলে সমস্যাটা নিজের ভাষায় লিখুন।";
      }

      if (language === "banglish") {
        return usedNearby && matchedArea
          ? `${location}-e exact matching doctor na thakay kacher ${matchedArea} area-r doctor dekhacchi. Symptom theke specialist jante chaile problem-ta nijer vashay likhun.`
          : "Apnar search onujayi matching doctor peyechi. Niche relevant doctor-gulo dekhun. Jodi symptom theke kon specialist dorkar seta jante chan, tahole problem-ta nijer vashay likhun.";
      }

      return usedNearby && matchedArea
        ? `There was no exact matching doctor in ${location}, so I am showing the closest matches from ${matchedArea}. If you want symptom-based specialist guidance, describe what is happening in your own words.`
        : "I found matching doctors for your search. The closest results are below. If you want symptom-based specialist guidance instead, describe what is happening in your own words.";
    }

    if (language === "bn") {
      return "আপনার কথায় এখনো নির্দিষ্ট specialist বেছে নেওয়ার মতো পরিষ্কার উপসর্গ পাওয়া যাচ্ছে না। কী সমস্যা হচ্ছে, শরীরের কোথায়, কতদিন ধরে, ব্যথা/জ্বর/বমি/শ্বাসকষ্ট আছে কি না—এগুলো একসাথে লিখুন। তারপর আমি কোন ধরনের ডাক্তার দেখানো উচিত সেটা মিলিয়ে বলব।";
    }

    if (language === "banglish") {
      return "Ekhono specific specialist choose korar moto clear symptom pacchi na. Ki problem hocche, body-r kothay, koto din dhore, betha/jor/bomi/shashkosto ache kina—egulo ekshathe likhun. Tarpor kon type-er doctor dekhano uchit seta match kore bolbo.";
    }

    return "I do not have enough symptom detail yet to choose a specialist safely. Tell me what is happening, where in your body, how long it has been going on, and whether you have pain, fever, vomiting, breathing trouble, weakness, or another important symptom. Then I can route you to the most relevant type of doctor.";
  }

  const label = categoryTitle[category].toLowerCase();

  if (language === "bn") {
    return resultCount
      ? `আপনার কথার সাথে মিলিয়ে ${resultCount}টি ${label} result পেয়েছি${location ? ` (${location})` : ""}। নিচে সবচেয়ে relevantগুলো দেখুন।`
      : "এই কথার সাথে matching result পাইনি। নাম, সেবা বা জায়গাটা আরেকটু নির্দিষ্ট করে লিখুন।";
  }

  if (language === "banglish") {
    return resultCount
      ? `Apnar query-r sathe ${resultCount}ta ${label} result peyechi${location ? ` (${location})` : ""}. Niche relevant result-gulo dekhun.`
      : "Matching result pacchi na. Naam, service ba location-ta ektu specific kore likhun.";
  }

  return resultCount
    ? `I found ${resultCount} relevant ${label} result${resultCount === 1 ? "" : "s"}${location ? ` in ${location}` : ""}. The closest matches are below.`
    : "I could not find a matching result. Try giving me a more specific name, service, or location.";
}

// Unsubscribed visitors can use the directory and existing deterministic triage.
// No conversation/history lookup, AI provider, patient-table write, or user
// identifiers are used by this branch.
async function publicSpecialtyHint(message: string): Promise<DoctorTriage> {
  const codes = [...new Set(recognizeKnownSymptoms(message).map(item => item.code))].slice(0, 8);
  if (!codes.length) return emptyTriage;
  const reference = adminClient(); // Non-patient reference rows only.
  const { data, error } = await reference.from("symptom_concepts")
    .select("default_specialty_id").in("code", codes).eq("active", true)
    .limit(codes.length).abortSignal(AbortSignal.timeout(1800));
  if (error || !data?.length) return emptyTriage;
  const ids = [...new Set(data.map(row => row.default_specialty_id))].filter(Boolean);
  if (ids.length !== 1 || data.some(row => !row.default_specialty_id)) return emptyTriage;
  const { data: specialty } = await reference.from("specialties").select("id,name")
    .eq("id", ids[0]).abortSignal(AbortSignal.timeout(1800)).maybeSingle();
  return specialty
    ? { ...emptyTriage, primary_specialty_id: specialty.id, primary_specialty_name: specialty.name }
    : emptyTriage;
}

async function publicSearch(
  db: Awaited<ReturnType<typeof supabase>>,
  entry: z.infer<typeof requestSchema>,
  selectedLocation: string,
) {
  const language = detectLanguage(entry.message);
  const normalized = normalizeConversationalText(entry.message);
  const requestedCategory = entry.category;
  const symptomSearch = requestedCategory === "doctor";
  const isUrgentWording = symptomSearch && hasEmergencySignals(entry.message);
  const triage = symptomSearch && !isUrgentWording ? await publicSpecialtyHint(normalized).catch(() => emptyTriage) : null;
  const urgent = Boolean(triage?.urgent || isUrgentWording);
  const category: Category = urgent ? "hospital" : requestedCategory;
  const needsGuidance = symptomSearch && !urgent && !triage?.primary_specialty_name;
  const resources = urgent ? await emergencyResources(db, selectedLocation).catch(() => null) : null;
  const term = triage?.primary_specialty_name || normalized.slice(0, 160);
  const kind = entityByCategory[category];
  const rows = resources?.hospitals ?? (urgent || needsGuidance ? [] : publicDirectoryKinds.has(kind)
    ? await browsePublicDirectory(kind, term, 1, selectedLocation)
    : await searchDirectory(db, category, term, selectedLocation));
  const results = rows.slice(0, 6).map((row) => resultFor(category, row));
  const params = new URLSearchParams();
  // Never copy a visitor's symptom wording into the directory URL.
  if (!urgent && triage?.primary_specialty_name) params.set("q", triage.primary_specialty_name);
  if (selectedLocation && category !== "medicine") params.set("location", selectedLocation);
  const reply = needsGuidance ? unclearSymptomReply(language) : humanReply({
    language, requestedCategory, category, urgent, triage, resultCount: results.length,
    location: selectedLocation, usedNearby: false, matchedArea: "",
    primaryConceptCode: null, primaryConcept: null,
  });
  return NextResponse.json({
    category, requestedCategory, language, location: selectedLocation, urgent,
    title: categoryTitle[category], reply, triage, results,
    clinicalState: { engine: "public-directory", llmUsed: false, needsMoreInfo: needsGuidance },
    emergencyNumber: urgent ? "999" : null,
    emergencyHospitals: urgent ? results.slice(0, 4) : [],
    emergencyAmbulances: resources?.ambulances.map(row => resultFor("ambulance", row)) || [],
    emergencyMatchedArea: resources?.matchedArea || "",
    directoryUrl: pathByCategory[category] + (params.size ? "?" + params.toString() : ""),
    directoryLabel: `View all ${categoryTitle[category].toLowerCase()}`,
  }, { headers: { "Cache-Control": "private, no-store" } });
}

async function readAssistantPayload(request: NextRequest): Promise<unknown> {
  const limit = 16_384;
  if (Number(request.headers.get("content-length") || 0) > limit) return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let value = "";
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > limit) {
        await reader.cancel();
        return null;
      }
      value += decoder.decode(chunk.value, { stream: true });
    }
    value += decoder.decode();
    return JSON.parse(value) as unknown;
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");

  if (origin && origin !== request.nextUrl.origin) {
    return NextResponse.json(
      { error: "Invalid request origin." },
      { status: 403 },
    );
  }

  let publicLookup = true;
  try {
    const parsed = requestSchema.safeParse(await readAssistantPayload(request));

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
    const user = parsed.data.privateSession ? null : await currentUser();
    if (!user || user.status !== "Active" || !(user.role === "admin" || (user.role === "patient" && await checkMembership(user.id)))) {
      return publicSearch(db, parsed.data, selectedLocation);
    }
    publicLookup = false;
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

    let conceptMatches: ClinicalConceptMatch[] = [];
    let currentConceptMatches: ClinicalConceptMatch[] = [];
    let questions: FollowUpQuestion[] = [];
    let primaryConcept: ClinicalConceptMatch | null = null;
    let clinicalEvidence: ClinicalEvidence[] = [];
    let followUp: FollowUpQuestion | null = null;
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
          .eq("user_id", user.id);

        activeEpisode = null;
      }

      if (!activeEpisode) {
        const createResult = await stateDb
          .from("clinical_episodes")
          .insert({
            user_id: user.id,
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
          .eq("user_id", user.id)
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
        ? parsed.data.history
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
    if (!publicLookup) console.error("Healthcare Central Assistant error", error);

    return NextResponse.json(
      {
        error: "Search is temporarily unavailable. Please try again.",
      },
      { status: 503 },
    );
  }
}
