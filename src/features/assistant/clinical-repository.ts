import "server-only";
import type { supabase } from "@/lib/supabase/server";
import type { adminClient } from "@/lib/supabase/admin";
import { recognizeKnownSymptoms } from "@/lib/symptom-language";
import type { ClinicalConceptMatch } from "@/lib/clinical-reasoning";
import { emptyTriage, type DoctorTriage, type TriageSuggestion } from "./contracts";

export async function matchClinicalConcepts(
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

export async function resolveDoctorTriage(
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
