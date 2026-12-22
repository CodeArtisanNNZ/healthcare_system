import { z } from "zod";
import { languageSchema, referenceIdSchema } from "./input";

export const matchMethodSchema = z.enum(["exact", "alias", "fuzzy", "database-similarity", "semantic"]);
export const negationStatusSchema = z.enum(["present", "absent", "uncertain", "unknown"]);
export const contextStatusSchema = z.enum(["current", "historical", "resolved", "uncertain", "unknown"]);

export const symptomMatchSchema = z.object({
  symptomId: referenceIdSchema,
  canonicalName: z.string().min(1).max(150),
  matchedExpression: z.string().min(1).max(500),
  method: matchMethodSchema,
  textSimilarityScore: z.number().finite().min(0).max(1),
  negationStatus: negationStatusSchema,
  contextStatus: contextStatusSchema,
  duration: z.object({
    value: z.number().positive().finite(),
    unit: z.enum(["hour", "day", "week", "month", "year"]),
    sourceExpression: z.string().min(1).max(120),
  }).strict().optional(),
}).strict();
export type SymptomMatch = z.infer<typeof symptomMatchSchema>;

export const symptomDefinitionSchema = z.object({
  id: referenceIdSchema,
  canonicalName: z.string().min(1).max(150),
  expression: z.string().min(1).max(120),
  locale: languageSchema,
}).strict();
export type SymptomDefinition = z.infer<typeof symptomDefinitionSchema>;

export const aliasDefinitionSchema = z.object({
  id: referenceIdSchema,
  symptomId: referenceIdSchema,
  expression: z.string().min(1).max(120),
  locale: languageSchema,
}).strict();
export type AliasDefinition = z.infer<typeof aliasDefinitionSchema>;
