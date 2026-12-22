import type { ContextObservation } from "../core/processing-context";
import type { DetectedLanguage } from "../contracts/input";
import type { SymptomMatch } from "../contracts/symptom";

export type SafetyDisposition = "blocked-unvalidated" | "blocked-unavailable" | "future-approved-urgent";
export interface SafetyDecision {
  disposition: SafetyDisposition;
  recommendationsPermitted: false;
}
export interface SafetyEngine {
  evaluate(input: {
    candidates: readonly SymptomMatch[];
    language: DetectedLanguage;
    context: ContextObservation;
  }, signal: AbortSignal): Promise<SafetyDecision>;
}

/** Intentionally not a clinical rule engine. No match never implies safe. */
export class UnvalidatedSafetyEngine implements SafetyEngine {
  async evaluate(_input: Parameters<SafetyEngine["evaluate"]>[0], signal: AbortSignal): Promise<SafetyDecision> {
    signal.throwIfAborted();
    return { disposition: "blocked-unvalidated", recommendationsPermitted: false };
  }
}
