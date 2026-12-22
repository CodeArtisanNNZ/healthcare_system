import type { LanguagePreference, DetectedLanguage } from "../contracts/input";
import type { BrainOutput, ProcessingStatus } from "../contracts/output";

export type ResponseKind = "match" | "clarify" | "unsupported" | "unavailable";
export interface ResponsePlan { language: "en" | "bn"; kind: ResponseKind; }
export interface ResponseEngine {
  plan(input: { status: ProcessingStatus; detectedLanguage: DetectedLanguage; preference: LanguagePreference }, signal: AbortSignal): Promise<ResponsePlan>;
}

/** Fixed reviewed-as-software copy, not clinical guidance. Provider templates are deliberately NOT rendered in Phase 2. */
const copy = {
  en: {
    match: "Development-only: one synthetic fixture text matched. This is not a medical finding or clinical clearance.",
    clarify: "Development-only: no unique synthetic fixture match. No clinical interpretation is available.",
    unsupported: "Development-only: this input is unsupported by the fixture processor. No clinical interpretation is available.",
    unavailable: "Development-only: processing is unavailable or invalid. No clinical interpretation is available.",
    blocked: "HCC Brain is not enabled for patient use. No clinical interpretation is available.",
  },
  bn: {
    match: "শুধু উন্নয়ন পরীক্ষার জন্য: একটি কৃত্রিম ফিক্সচার টেক্সট মিলেছে। এটি কোনো চিকিৎসাগত ফলাফল বা নিরাপত্তার নিশ্চয়তা নয়।",
    clarify: "শুধু উন্নয়ন পরীক্ষার জন্য: একটি নির্দিষ্ট কৃত্রিম ফিক্সচার মেলেনি। চিকিৎসাগত ব্যাখ্যা উপলব্ধ নয়।",
    unsupported: "শুধু উন্নয়ন পরীক্ষার জন্য: ফিক্সচার প্রসেসর এই ইনপুট সমর্থন করে না। চিকিৎসাগত ব্যাখ্যা উপলব্ধ নয়।",
    unavailable: "শুধু উন্নয়ন পরীক্ষার জন্য: প্রসেসিং অনুপলব্ধ বা ইনপুট অবৈধ। চিকিৎসাগত ব্যাখ্যা উপলব্ধ নয়।",
    blocked: "HCC Brain রোগীর ব্যবহারের জন্য সক্রিয় নয়। চিকিৎসাগত ব্যাখ্যা উপলব্ধ নয়।",
  },
} as const;

export function fixedResponse(input: { status: ProcessingStatus; language: "en" | "bn"; productionBlocked?: boolean }): BrainOutput["response"] {
  const kind = input.productionBlocked ? "blocked" : input.status === "success-text" ? "match" : input.status === "ambiguous" ? "clarify" : input.status === "unsupported" ? "unsupported" : "unavailable";
  return {
    audience: input.productionBlocked ? "system-unavailable" : "development-only",
    language: input.language,
    text: copy[input.language][kind],
  };
}
export class DevelopmentResponseEngine implements ResponseEngine {
  async plan(input: Parameters<ResponseEngine["plan"]>[0], signal: AbortSignal): Promise<ResponsePlan> {
    signal.throwIfAborted();
    return {
      language: input.preference === "bn" || (input.preference === "auto" && input.detectedLanguage === "bn") ? "bn" : "en",
      kind: input.status === "success-text" ? "match" : input.status === "ambiguous" ? "clarify" : input.status === "unsupported" ? "unsupported" : "unavailable",
    };
  }
}
