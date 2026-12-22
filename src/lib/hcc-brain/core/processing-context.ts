import type { ValidatedBrainInput } from "../contracts/input";
import type { SymptomMatch } from "../contracts/symptom";

export interface ContextObservation {
  interpretation: "not-implemented";
  hasConversationContext: boolean;
  hasStructuredSymptoms: boolean;
  hasLocation: boolean;
}
export interface ContextExtractor {
  extract(input: ValidatedBrainInput, matches: readonly SymptomMatch[], signal: AbortSignal): ContextObservation;
}

export class UninterpretedContextExtractor implements ContextExtractor {
  extract(input: ValidatedBrainInput, _matches: readonly SymptomMatch[], signal: AbortSignal): ContextObservation {
    signal.throwIfAborted();
    return {
      interpretation: "not-implemented",
      hasConversationContext: Boolean(input.conversationContext?.previous.length),
      hasStructuredSymptoms: Boolean(input.structuredSymptoms?.length),
      hasLocation: Boolean(input.locationId),
    };
  }
}
