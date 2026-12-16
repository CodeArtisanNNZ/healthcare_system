import type { ClinicalConceptMatch } from "@/lib/clinical-reasoning";
import { emptyTriage, type DoctorTriage } from "./contracts";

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
