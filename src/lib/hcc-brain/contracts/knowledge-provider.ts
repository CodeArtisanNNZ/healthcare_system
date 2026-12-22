import { z } from "zod";
import { languageSchema, referenceIdSchema } from "./input";
import { aliasDefinitionSchema, symptomDefinitionSchema } from "./symptom";
import { clinicalRuleSchema } from "./clinical-rule";

export const knowledgeVersionSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(["draft", "in_review", "approved", "published"]),
  provenance: z.enum(["synthetic-fixture", "development-database", "studio-development-draft", "reviewed-reference-reserved"]),
  contentHash: z.string().regex(/^[0-9a-f]{64}$/),
  replacesVersionId: z.string().uuid().nullable(),
}).strict();
export type KnowledgeVersion = z.infer<typeof knowledgeVersionSchema>;

export const dictionaryEntrySchema = z.object({
  id: referenceIdSchema,
  locale: languageSchema,
  expression: z.string().min(1).max(120),
  normalizedExpression: z.string().min(1).max(120),
}).strict();
export const specialtyMappingSchema = z.object({
  id: referenceIdSchema,
  symptomId: referenceIdSchema,
  specialtyId: referenceIdSchema,
}).strict();
export const followUpDefinitionSchema = z.object({
  id: referenceIdSchema,
  symptomId: referenceIdSchema,
  locale: languageSchema,
  text: z.string().min(1).max(200),
  developmentOnly: z.literal(true),
}).strict();
export const responseTemplateSchema = z.object({
  id: referenceIdSchema,
  locale: z.enum(["en", "bn"]),
  kind: z.enum(["match", "clarify", "unsupported", "unavailable"]),
  text: z.string().min(1).max(400),
  developmentOnly: z.literal(true),
}).strict();

export const knowledgeContentSchema = z.object({
  symptoms: z.array(symptomDefinitionSchema).min(1).max(200),
  aliases: z.array(aliasDefinitionSchema).max(500),
  dictionaries: z.array(dictionaryEntrySchema).max(500),
  rules: z.array(clinicalRuleSchema).max(100),
  specialtyMappings: z.array(specialtyMappingSchema).max(200),
  followUpQuestions: z.array(followUpDefinitionSchema).max(200),
  responseTemplates: z.array(responseTemplateSchema).max(50),
}).strict();

export type KnowledgeContent = z.infer<typeof knowledgeContentSchema>;
export type KnowledgeSnapshot = Readonly<KnowledgeContent & { version: KnowledgeVersion }>;

export interface KnowledgeProvider {
  readonly id: string;
  listVersions(signal: AbortSignal): Promise<readonly KnowledgeVersion[]>;
  getSymptoms(versionId: string, signal: AbortSignal): Promise<readonly KnowledgeContent["symptoms"][number][]>;
  getAliases(versionId: string, signal: AbortSignal): Promise<readonly KnowledgeContent["aliases"][number][]>;
  getDictionaries(versionId: string, signal: AbortSignal): Promise<readonly KnowledgeContent["dictionaries"][number][]>;
  getRules(versionId: string, signal: AbortSignal): Promise<readonly KnowledgeContent["rules"][number][]>;
  getSpecialtyMappings(versionId: string, signal: AbortSignal): Promise<readonly KnowledgeContent["specialtyMappings"][number][]>;
  getFollowUpQuestions(versionId: string, signal: AbortSignal): Promise<readonly KnowledgeContent["followUpQuestions"][number][]>;
  getResponseTemplates(versionId: string, signal: AbortSignal): Promise<readonly KnowledgeContent["responseTemplates"][number][]>;
}
