import "server-only";
import { normalizeConversationalText } from "@/lib/symptom-language";
import {
  isLikelyFollowUpAnswer,
  type ClinicalConceptMatch,
  type FollowUpQuestion,
} from "@/lib/clinical-reasoning";
import { clinicalLlmEnabled } from "@/lib/clinical-llm";
import {
  type DoctorTriage,
  type ConversationLanguage,
  emptyTriage,
  normalize,
} from "@/models/assistant/contracts";
export const medicineFirstConceptCodes = new Set([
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

export function applyMedicineFirstRoute(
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

export function medicineFirstGuidance(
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

export function shouldCarryRecentSymptomHistory(value: string) {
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

export function shouldUseClinicalLlmFastPath({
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
  if (pendingQuestion && isLikelyFollowUpAnswer(message, pendingQuestion)) {
    return false;
  }

  // Only clear follow-up answers skip extraction.

  const q = normalizeConversationalText(message).toLowerCase();
  const topScore = Number(fastConceptMatches[0]?.score || 0);
  const confidentLocalMatch =
    topScore >= 0.9 &&
    Boolean(
      fastConceptMatches[0]?.default_specialty_name ||
      fastTriage?.primary_specialty_name,
    );

  // LLM extraction is a narrow fallback for a longer, unknown description.
  // Known Bangla/Banglish symptoms and emergency wording always stay local.
  return (
    !confidentLocalMatch &&
    q.length >= 4 &&
    q.length <= 500 &&
    !hasEmergencySignals(message)
  );
}

export function hasEmergencySignals(value: string) {
  const q = value
    .normalize("NFC")
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, " ")
    .trim();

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
