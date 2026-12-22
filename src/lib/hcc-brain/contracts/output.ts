import { z } from "zod";
import { detectedLanguageSchema, referenceIdSchema, requestIdSchema } from "./input";
import { symptomMatchSchema } from "./symptom";
import { errorCategorySchema } from "../errors/brain-error";

export const processingStatusSchema = z.enum([
  "success-text", "ambiguous", "unsupported", "unavailable", "invalid-input", "error",
]);
export type ProcessingStatus = z.infer<typeof processingStatusSchema>;
export const safetyStatusSchema = z.enum(["not-evaluated", "unvalidated", "unavailable"]);
export type SafetyStatus = z.infer<typeof safetyStatusSchema>;
export const warningCodeSchema = z.enum([
  "development-only", "synthetic-knowledge", "language-script-hint-only",
  "context-not-interpreted", "structured-symptoms-not-interpreted", "location-not-used",
  "no-exact-match", "ambiguous-exact-match", "candidate-limit-exceeded",
  "safety-unvalidated", "no-clinical-rule-evaluation", "synthetic-rule-evaluated",
  "future-urgent-disposition-blocked", "no-care-category-mapping",
  "engine-disabled", "production-disabled", "processing-failed", "unsupported-language",
  "response-provider-ignored",
]);
export type WarningCode = z.infer<typeof warningCodeSchema>;
export const uncertaintyReasonSchema = z.enum([
  "clinical-unvalidated", "no-exact-match", "multiple-candidates", "unsupported-language",
  "processing-unavailable", "invalid-request", "engine-disabled", "future-urgent-disposition",
]);
export type UncertaintyReason = z.infer<typeof uncertaintyReasonSchema>;

export const developerResponseSchema = z.object({
  audience: z.enum(["development-only", "system-unavailable"]),
  language: z.enum(["en", "bn"]),
  text: z.string().min(1).max(600),
}).strict();

export const brainOutputSchema = z.object({
  requestId: requestIdSchema,
  processingStatus: processingStatusSchema,
  detectedLanguage: detectedLanguageSchema,
  candidates: z.array(symptomMatchSchema).max(20),
  followUpQuestions: z.array(z.object({
    id: referenceIdSchema,
    text: z.string().min(1).max(200),
    developmentOnly: z.literal(true),
  }).strict()).max(8),
  safety: z.object({ status: safetyStatusSchema, recommendationsPermitted: z.literal(false) }).strict(),
  careCategoryIds: z.array(referenceIdSchema).max(0),
  uncertainty: z.object({ present: z.literal(true), reasons: z.array(uncertaintyReasonSchema).min(1).max(8) }).strict(),
  knowledgeVersion: z.string().uuid().nullable(),
  warnings: z.array(warningCodeSchema),
  response: developerResponseSchema,
  errorCategory: errorCategorySchema.optional(),
}).strict().superRefine((out, ctx) => {
  if (out.response.audience === "system-unavailable" &&
      (out.candidates.length || out.followUpQuestions.length || out.knowledgeVersion !== null)) {
    ctx.addIssue({ code: "custom", message: "Unavailable production responses cannot expose fixture data." });
  }
  if (out.processingStatus === "success-text" &&
      (out.knowledgeVersion === null || out.candidates.length !== 1 || out.errorCategory)) {
    ctx.addIssue({ code: "custom", message: "Text success requires one candidate and a pinned version." });
  }
});
export type BrainOutput = z.infer<typeof brainOutputSchema>;
