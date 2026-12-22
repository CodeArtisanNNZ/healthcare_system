import type { DetectedLanguage, LanguagePreference } from "../contracts/input";

export interface NormalizedText {
  original: string;
  normalized: string;
}
export interface LanguageObservation {
  detectedLanguage: DetectedLanguage;
  method: "script-hint-only";
}
export interface LanguageProcessor {
  normalize(message: string, signal: AbortSignal): NormalizedText;
  detect(text: NormalizedText, preference: LanguagePreference, signal: AbortSignal): LanguageObservation;
}

export function normalizeText(input: string): string {
  return input.normalize("NFC").replace(/\s+/gu, " ").trim();
}

export class FoundationalLanguageProcessor implements LanguageProcessor {
  normalize(message: string, signal: AbortSignal): NormalizedText {
    signal.throwIfAborted();
    return { original: message, normalized: normalizeText(message) };
  }
  detect(text: NormalizedText, preference: LanguagePreference, signal: AbortSignal): LanguageObservation {
    signal.throwIfAborted();
    const letters = text.normalized.match(/\p{L}/gu) ?? [];
    const hasOther = letters.some(c => !/\p{Script=Latin}|\p{Script=Bengali}/u.test(c));
    const latin = /\p{Script=Latin}/u.test(text.normalized);
    const bn = /\p{Script=Bengali}/u.test(text.normalized);
    let detectedLanguage: DetectedLanguage = "unknown";
    if (!hasOther) {
      if (latin && bn) detectedLanguage = "mixed";
      else if (bn) detectedLanguage = "bn";
      else if (latin) detectedLanguage = preference === "banglish" ? "banglish" : "en";
    }
    return { detectedLanguage, method: "script-hint-only" };
  }
}
