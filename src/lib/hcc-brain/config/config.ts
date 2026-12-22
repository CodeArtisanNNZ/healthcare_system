import { z } from "zod";
import { languageSchema, referenceIdSchema } from "../contracts/input";
import { BrainError } from "../errors/brain-error";

const defaultFixtureVersion = "cc000000-0000-4000-8000-000000000001";
export const brainConfigSchema = z.object({
  enabled: z.boolean().default(false),
  developmentMode: z.boolean().default(false),
  providerId: referenceIdSchema.default("synthetic-fixture"),
  supportedLanguages: z.array(languageSchema).min(1).max(4)
    .refine(items => new Set(items).size === items.length).default(["en", "bn", "banglish", "mixed"]),
  search: z.object({
    mode: z.literal("exact"),
    maxCandidates: z.number().int().min(1).max(20),
  }).strict().default({ mode: "exact", maxCandidates: 8 }),
  knowledgeVersionId: z.string().uuid().default(defaultFixtureVersion),
  debug: z.boolean().default(false),
  timeoutMs: z.number().int().min(10).max(5000).default(1000),
}).strict();
export type BrainConfig = z.output<typeof brainConfigSchema>;

export function parseBrainConfig(value: unknown): BrainConfig {
  const parsed = brainConfigSchema.safeParse(value);
  if (!parsed.success) throw new BrainError("configuration-error");
  return parsed.data;
}

const optionalBoolean = z.enum(["true", "false"]).optional().transform(value => value === undefined ? undefined : value === "true");
const optionalInteger = z.string().regex(/^\d+$/).optional().transform(value => value === undefined ? undefined : Number(value));

/** Explicit server configuration reader; no dotenv, UI imports or secrets. */
export function brainConfigFromEnvironment(env: Readonly<Record<string, string | undefined>> = process.env): BrainConfig {
  const flags = z.object({
    enabled: optionalBoolean, developmentMode: optionalBoolean, debug: optionalBoolean,
    timeoutMs: optionalInteger, maxCandidates: optionalInteger,
  }).safeParse({
    enabled: env.HCC_BRAIN_ENABLED,
    developmentMode: env.HCC_BRAIN_DEVELOPMENT_MODE,
    debug: env.HCC_BRAIN_DEBUG,
    timeoutMs: env.HCC_BRAIN_TIMEOUT_MS,
    maxCandidates: env.HCC_BRAIN_MAX_CANDIDATES,
  });
  if (!flags.success) throw new BrainError("configuration-error");
  return parseBrainConfig({
    enabled: flags.data.enabled,
    developmentMode: flags.data.developmentMode,
    debug: flags.data.debug,
    timeoutMs: flags.data.timeoutMs,
    providerId: env.HCC_BRAIN_PROVIDER,
    knowledgeVersionId: env.HCC_BRAIN_KNOWLEDGE_VERSION,
    supportedLanguages: env.HCC_BRAIN_LANGUAGES?.split(",").map(value => value.trim()),
    search: { mode: env.HCC_BRAIN_SEARCH_MODE ?? "exact", maxCandidates: flags.data.maxCandidates ?? 8 },
  });
}
