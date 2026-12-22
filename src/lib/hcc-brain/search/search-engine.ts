import type { KnowledgeSnapshot } from "../contracts/knowledge-provider";
import type { SymptomMatch } from "../contracts/symptom";
import type { NormalizedText } from "../language/processor";
import { normalizeText } from "../language/processor";

export interface ExtractedExpression { expression: string; }
export interface SymptomExtractor {
  extract(text: NormalizedText, signal: AbortSignal): readonly ExtractedExpression[];
}
/** A single complete string for fixture matching; not symptom extraction or NLP. */
export class CompleteExpressionExtractor implements SymptomExtractor {
  extract(text: NormalizedText, signal: AbortSignal): readonly ExtractedExpression[] {
    signal.throwIfAborted();
    return text.normalized ? [{ expression: text.normalized }] : [];
  }
}
export interface SearchResult {
  candidates: readonly SymptomMatch[];
  ambiguous: boolean;
  candidateLimitExceeded: boolean;
}
/** Future fuzzy/semantic engines implement this port, not clinical routing. */
export interface SymptomSearchEngine {
  search(expressions: readonly ExtractedExpression[], knowledge: KnowledgeSnapshot, limit: number, signal: AbortSignal): Promise<SearchResult>;
}

export class ExactFixtureSearch implements SymptomSearchEngine {
  async search(expressions: readonly ExtractedExpression[], knowledge: KnowledgeSnapshot, limit: number, signal: AbortSignal): Promise<SearchResult> {
    signal.throwIfAborted();
    const matches = new Map<string, SymptomMatch>();
    for (const { expression } of expressions) {
      const key = normalizeText(expression);
      for (const item of knowledge.symptoms) {
        if (normalizeText(item.expression) === key) matches.set(item.id, {
          symptomId: item.id, canonicalName: item.canonicalName, matchedExpression: expression,
          method: "exact", textSimilarityScore: 1, negationStatus: "unknown", contextStatus: "unknown",
        });
      }
      for (const alias of knowledge.aliases) {
        const item = knowledge.symptoms.find(symptom => symptom.id === alias.symptomId);
        if (item && normalizeText(alias.expression) === key && !matches.has(item.id)) matches.set(item.id, {
          symptomId: item.id, canonicalName: item.canonicalName, matchedExpression: expression,
          method: "alias", textSimilarityScore: 1, negationStatus: "unknown", contextStatus: "unknown",
        });
      }
    }
    const candidates = [...matches.values()].sort((a, b) => a.symptomId.localeCompare(b.symptomId));
    return { candidates: candidates.slice(0, limit), ambiguous: candidates.length > 1, candidateLimitExceeded: candidates.length > limit };
  }
}
