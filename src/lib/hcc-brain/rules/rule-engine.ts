import { clinicalRuleSchema, type ClinicalRule, type RuleCondition } from "../contracts/clinical-rule";
import type { DetectedLanguage } from "../contracts/input";
import type { SymptomMatch } from "../contracts/symptom";
import { BrainError } from "../errors/brain-error";

export type RuleEvaluation = { status: "synthetic-only"; fixtureMarkers: readonly string[]; clinicalRulesEvaluated: 0 };
export interface RuleEngine {
  evaluate(rules: readonly ClinicalRule[], input: { candidates: readonly SymptomMatch[]; language: DetectedLanguage }, signal: AbortSignal): Promise<RuleEvaluation>;
}
type Facts = Parameters<RuleEngine["evaluate"]>[1];
function matches(condition: RuleCondition, facts: Facts): boolean {
  switch (condition.op) {
    case "candidate-id": return facts.candidates.some(item => item.symptomId === condition.value);
    case "language-is": return facts.language === condition.value;
    case "AND": return condition.conditions.every(child => matches(child, facts));
    case "OR": return condition.conditions.some(child => matches(child, facts));
    case "NOT": return !matches(condition.condition, facts);
  }
}

export class SyntheticRuleEngine implements RuleEngine {
  async evaluate(rules: readonly ClinicalRule[], input: Facts, signal: AbortSignal): Promise<RuleEvaluation> {
    signal.throwIfAborted();
    const markers: string[] = [];
    for (const raw of [...rules].sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id))) {
      const parsed = clinicalRuleSchema.safeParse(raw);
      if (!parsed.success) throw new BrainError("rule-engine-failure");
      const rule = parsed.data;
      if (rule.scope !== "synthetic-nonclinical" || rule.expectedContext !== "synthetic-development" ||
        rule.action.kind !== "record-fixture-marker" || rule.publicationStatus !== "draft" ||
        rule.reviewStatus !== "draft" || rule.clinicalReviewer !== null) throw new BrainError("rule-engine-failure");
      if (matches(rule.condition, input)) markers.push(rule.action.markerId);
    }
    return { status: "synthetic-only", fixtureMarkers: [...new Set(markers)], clinicalRulesEvaluated: 0 };
  }
}
