import { normalizeConversationalText } from "@/lib/symptom-language";
import { isLikelyFollowUpAnswer, type FollowUpQuestion, type ClinicalConceptMatch } from "@/lib/clinical-reasoning";
import { clinicalLlmEnabled } from "@/lib/clinical-llm";
import type { DoctorTriage } from "./contracts";
import { hasEmergencySignals } from "./emergency-signals";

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
