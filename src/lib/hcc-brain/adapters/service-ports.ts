import type { SymptomMatch } from "../contracts/symptom";
import type { RuleEvaluation } from "../rules/rule-engine";
import type { Row } from "../../entities";

/**
 * Future boundary contracts only. No imports of server clients, no requests.
 * Existing data.directory uses entity, q, page, location, specialty/category filters.
 * Existing lookups("specialties"|"medicines") and medicine-search.ts are separate.
 */
export interface DirectoryQuery {
  q: string;
  page: number;
  location: string;
  specialty?: string;
  category?: string;
}
export interface DoctorSearchPort { searchDoctors(query: DirectoryQuery, signal: AbortSignal): Promise<readonly Row[]>; }
export interface SpecialtyLookupPort { lookupSpecialties(signal: AbortSignal): Promise<readonly Row[]>; }
export interface HospitalSearchPort { searchHospitals(query: DirectoryQuery, signal: AbortSignal): Promise<readonly Row[]>; }
export interface MedicineInformationPort {
  lookupConfirmedNames(names: readonly string[], signal: AbortSignal): Promise<readonly Row[]>;
}
export interface LocationFilterPort { resolveLocationId(id: string, signal: AbortSignal): Promise<string | null>; }

export interface CareCategoryMapper {
  map(input: { candidates: readonly SymptomMatch[]; rules: RuleEvaluation }, signal: AbortSignal):
    Promise<{ status: "unavailable"; careCategoryIds: readonly [] }>;
}
export class UnavailableCareCategoryMapper implements CareCategoryMapper {
  async map(_input: Parameters<CareCategoryMapper["map"]>[0], signal: AbortSignal) {
    signal.throwIfAborted();
    return { status: "unavailable" as const, careCategoryIds: [] as const };
  }
}
