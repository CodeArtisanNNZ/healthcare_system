import { z } from "zod";
import { languageSchema, referenceIdSchema } from "./input";

export type RuleCondition =
  | { op: "candidate-id"; value: string }
  | { op: "language-is"; value: "en" | "bn" | "banglish" | "mixed" }
  | { op: "AND" | "OR"; conditions: RuleCondition[] }
  | { op: "NOT"; condition: RuleCondition };

const ruleConditionSchema: z.ZodType<RuleCondition> = z.lazy(() => z.union([
  z.object({ op: z.literal("candidate-id"), value: referenceIdSchema }).strict(),
  z.object({ op: z.literal("language-is"), value: languageSchema }).strict(),
  z.object({ op: z.enum(["AND", "OR"]), conditions: z.array(ruleConditionSchema).min(1).max(8) }).strict(),
  z.object({ op: z.literal("NOT"), condition: ruleConditionSchema }).strict(),
]));

// Bound shape depth and size before recursive schema parsing; reject cycles and giant input.
function safelyBounded(value: unknown): boolean {
  const queue: Array<[unknown, number]> = [[value, 0]];
  const seen = new Set<object>();
  let count = 0;
  while (queue.length) {
    const [node, depth] = queue.pop()!;
    if (++count > 200 || depth > 16) return false;
    if (node !== null && typeof node === "object") {
      if (seen.has(node)) return false;
      seen.add(node);
      for (const item of Object.values(node)) queue.push([item, depth + 1]);
    }
  }
  return true;
}

const rawRuleSchema = z.object({
  id: referenceIdSchema,
  version: z.number().int().positive(),
  scope: z.enum(["synthetic-nonclinical", "clinical-reserved"]),
  condition: ruleConditionSchema,
  priority: z.number().int().min(0).max(10000),
  expectedContext: z.enum(["synthetic-development", "reviewed-context-reserved"]),
  action: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("record-fixture-marker"), markerId: referenceIdSchema }).strict(),
    z.object({ kind: z.literal("care-category-reserved"), categoryId: referenceIdSchema }).strict(),
    z.object({ kind: z.literal("safety-guidance-reserved"), templateId: referenceIdSchema }).strict(),
  ]),
  sourceReferences: z.array(z.string().min(1).max(300)).min(1).max(10),
  reviewStatus: z.enum(["draft", "approved", "rejected"]),
  clinicalReviewer: z.object({ reviewerId: referenceIdSchema, reviewedAt: z.string().datetime() }).strict().nullable(),
  publicationStatus: z.enum(["draft", "published", "retired"]),
}).strict();

export type ClinicalRule = z.infer<typeof rawRuleSchema>;
export const clinicalRuleSchema: z.ZodType<ClinicalRule> = z.preprocess((value, ctx) => {
  if (!safelyBounded(value)) {
    ctx.addIssue({ code: "custom", message: "Rule structure exceeds limits." });
    return z.NEVER;
  }
  return value;
}, rawRuleSchema);
