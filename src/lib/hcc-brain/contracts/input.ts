import { z } from "zod";

export const languageSchema = z.enum(["en", "bn", "banglish", "mixed"]);
export type SupportedLanguage = z.infer<typeof languageSchema>;
export const detectedLanguageSchema = z.union([languageSchema, z.literal("unknown")]);
export type DetectedLanguage = z.infer<typeof detectedLanguageSchema>;
export const languagePreferenceSchema = z.union([languageSchema, z.literal("auto")]);
export type LanguagePreference = z.infer<typeof languagePreferenceSchema>;

export const referenceIdSchema = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/);
export const requestIdSchema = z.string().uuid();

export const brainInputSchema = z.object({
  requestId: requestIdSchema,
  message: z.string().min(1).max(500).refine(value => value.trim().length > 0),
  languagePreference: languagePreferenceSchema.default("auto"),
  locationId: referenceIdSchema.optional(),
  conversationContext: z.object({
    previous: z.array(z.object({
      role: z.enum(["user", "assistant"]),
      text: z.string().min(1).max(240),
    }).strict()).max(3),
  }).strict().optional(),
  structuredSymptoms: z.array(z.object({
    symptomId: referenceIdSchema.optional(),
    expression: z.string().min(1).max(120),
  }).strict()).max(8).optional(),
}).strict();

export type BrainInput = z.input<typeof brainInputSchema>;
export type ValidatedBrainInput = z.output<typeof brainInputSchema>;
