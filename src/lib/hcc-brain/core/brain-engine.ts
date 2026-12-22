import { randomUUID } from "node:crypto";
import { z } from "zod";
import { brainInputSchema, requestIdSchema, detectedLanguageSchema, type DetectedLanguage, type LanguagePreference } from "../contracts/input";
import { brainOutputSchema, type BrainOutput, type ProcessingStatus, type WarningCode, type UncertaintyReason, type SafetyStatus } from "../contracts/output";
import { symptomMatchSchema, type SymptomMatch } from "../contracts/symptom";
import type { KnowledgeProvider, KnowledgeSnapshot } from "../contracts/knowledge-provider";
import { parseBrainConfig, type BrainConfig } from "../config/config";
import { BrainError, safeErrorCategory, type ErrorCategory } from "../errors/brain-error";
import { SyntheticKnowledgeProvider } from "../knowledge/fixture-provider";
import { KnowledgeLoader } from "../knowledge/loader";
import { FoundationalLanguageProcessor, normalizeText, type LanguageProcessor } from "../language/processor";
import { CompleteExpressionExtractor, ExactFixtureSearch, type SymptomExtractor, type SymptomSearchEngine } from "../search/search-engine";
import { UninterpretedContextExtractor, type ContextExtractor } from "./processing-context";
import { UnvalidatedSafetyEngine, type SafetyEngine } from "../safety/safety-engine";
import { SyntheticRuleEngine, type RuleEngine } from "../rules/rule-engine";
import { UnavailableCareCategoryMapper, type CareCategoryMapper } from "../adapters/service-ports";
import { DevelopmentResponseEngine, fixedResponse, type ResponseEngine } from "../responses/response-engine";
import { Pipeline, noopBrainLogger, type BrainLogger } from "./pipeline";

export type ProcessingAudience = "isolated-development" | "production-patient";
export interface BrainDependencies {
  knowledgeProvider?: KnowledgeProvider;
  languageProcessor?: LanguageProcessor;
  symptomExtractor?: SymptomExtractor;
  searchEngine?: SymptomSearchEngine;
  contextExtractor?: ContextExtractor;
  safetyEngine?: SafetyEngine;
  ruleEngine?: RuleEngine;
  careMapper?: CareCategoryMapper;
  responseEngine?: ResponseEngine;
  logger?: BrainLogger;
}
function safeRequestId(input: unknown): string {
  if (input !== null && typeof input === "object") {
    const parsed = requestIdSchema.safeParse((input as { requestId?: unknown }).requestId);
    if (parsed.success) return parsed.data;
  }
  return randomUUID();
}
function fallback(requestId: string, status: ProcessingStatus, reason: UncertaintyReason, options: {
  language?: "en" | "bn"; detectedLanguage?: DetectedLanguage; errorCategory?: ErrorCategory;
  productionBlocked?: boolean; warnings?: WarningCode[]; safety?: SafetyStatus; knowledgeVersion?: string | null;
} = {}): BrainOutput {
  return brainOutputSchema.parse({
    requestId, processingStatus: status, detectedLanguage: options.detectedLanguage ?? "unknown",
    candidates: [], followUpQuestions: [], careCategoryIds: [],
    safety: { status: options.safety ?? "not-evaluated", recommendationsPermitted: false },
    uncertainty: { present: true, reasons: [reason] },
    knowledgeVersion: options.productionBlocked ? null : options.knowledgeVersion ?? null,
    warnings: options.warnings ?? ["development-only", "processing-failed"],
    response: fixedResponse({ status, language: options.language ?? "en", productionBlocked: options.productionBlocked }),
    ...(options.errorCategory ? { errorCategory: options.errorCategory } : {}),
  });
}
function responseLanguage(preference: LanguagePreference, detected: DetectedLanguage): "en" | "bn" {
  return preference === "bn" || (preference === "auto" && detected === "bn") ? "bn" : "en";
}
function assertFixtureCandidate(match: SymptomMatch, knowledge: KnowledgeSnapshot, expression: string): void {
  const item = knowledge.symptoms.find(candidate => candidate.id === match.symptomId);
  const exact = item && normalizeText(item.expression) === expression;
  const alias = knowledge.aliases.some(entry => entry.symptomId === match.symptomId && normalizeText(entry.expression) === expression);
  if (!item || match.canonicalName !== item.canonicalName || match.matchedExpression !== expression ||
    match.textSimilarityScore !== 1 || match.negationStatus !== "unknown" || match.contextStatus !== "unknown" ||
    match.duration !== undefined || !((match.method === "exact" && exact) || (match.method === "alias" && alias))) {
    throw new BrainError("search-failure");
  }
}

/**
 * Phase 2: this engine can be exercised only by explicitly selected isolated development callers.
 * A production NODE_ENV or patient audience can never call even the synthetic provider.
 * No runtime HCCBD route imports this class.
 */
export class BrainEngine {
  private readonly config: BrainConfig | null;
  private readonly dependencies: Required<BrainDependencies>;
  private readonly loader: KnowledgeLoader;

  constructor(config: unknown = {}, dependencies: BrainDependencies = {}) {
    try { this.config = parseBrainConfig(config); } catch { this.config = null; }
    this.dependencies = {
      knowledgeProvider: dependencies.knowledgeProvider ?? new SyntheticKnowledgeProvider(),
      languageProcessor: dependencies.languageProcessor ?? new FoundationalLanguageProcessor(),
      symptomExtractor: dependencies.symptomExtractor ?? new CompleteExpressionExtractor(),
      searchEngine: dependencies.searchEngine ?? new ExactFixtureSearch(),
      contextExtractor: dependencies.contextExtractor ?? new UninterpretedContextExtractor(),
      safetyEngine: dependencies.safetyEngine ?? new UnvalidatedSafetyEngine(),
      ruleEngine: dependencies.ruleEngine ?? new SyntheticRuleEngine(),
      careMapper: dependencies.careMapper ?? new UnavailableCareCategoryMapper(),
      responseEngine: dependencies.responseEngine ?? new DevelopmentResponseEngine(),
      logger: dependencies.logger ?? noopBrainLogger,
    };
    this.loader = new KnowledgeLoader(this.dependencies.knowledgeProvider);
  }

  async process(rawInput: unknown, audience: ProcessingAudience = "production-patient"): Promise<BrainOutput> {
    const requestId = safeRequestId(rawInput);
    if (audience !== "isolated-development" || process.env.NODE_ENV === "production") {
      return fallback(requestId, "unavailable", "engine-disabled", { productionBlocked: true, warnings: ["production-disabled"] });
    }
    const config = this.config;
    if (!config) return fallback(requestId, "error", "processing-unavailable", { errorCategory: "configuration-error" });
    if (!config.enabled || !config.developmentMode) {
      return fallback(requestId, "unavailable", "engine-disabled", { warnings: ["development-only", "engine-disabled"] });
    }
    if (config.providerId !== this.dependencies.knowledgeProvider.id) {
      return fallback(requestId, "error", "processing-unavailable", { errorCategory: "configuration-error" });
    }
    const deps = this.dependencies;
    const pipeline = new Pipeline(requestId, config.timeoutMs, deps.logger, config.debug);
    let preference: LanguagePreference = "auto";
    let detectedLanguage: DetectedLanguage = "unknown";
    let safety: SafetyStatus = "not-evaluated";
    try {
      const input = await pipeline.run("validate", () => {
        const validation = brainInputSchema.safeParse(rawInput);
        if (!validation.success) throw new BrainError("invalid-input");
        return validation.data;
      });
      preference = input.languagePreference;
      const normalized = await pipeline.run("normalize", signal => {
        const text = deps.languageProcessor.normalize(input.message, signal);
        // Normalization is deliberately limited until a later, reviewed language phase.
        if (text.original !== input.message || text.normalized !== normalizeText(input.message) || !text.normalized) {
          throw new BrainError("internal-error");
        }
        return text;
      });
      const language = await pipeline.run("language", signal => {
        const observed = deps.languageProcessor.detect(normalized, preference, signal);
        const checked = z.object({ detectedLanguage: detectedLanguageSchema, method: z.literal("script-hint-only") }).strict().safeParse(observed);
        if (!checked.success) throw new BrainError("unsupported-input");
        return checked.data.detectedLanguage;
      });
      detectedLanguage = language;
      if (language === "unknown" || !config.supportedLanguages.includes(language) ||
          (preference !== "auto" && !config.supportedLanguages.includes(preference))) {
        return fallback(requestId, "unsupported", "unsupported-language", {
          detectedLanguage, language: responseLanguage(preference, detectedLanguage),
          errorCategory: "unsupported-input", warnings: ["development-only", "unsupported-language"],
        });
      }
      const expressions = await pipeline.run("extract", signal => {
        const result = deps.symptomExtractor.extract(normalized, signal);
        if (result.length !== 1 || result[0].expression !== normalized.normalized) throw new BrainError("internal-error");
        return result;
      });
      const knowledge = await pipeline.run("knowledge", async signal => {
        const snapshot = await this.loader.load(config.knowledgeVersionId, signal);
        pipeline.knowledgeVersion = snapshot.version.id;
        return snapshot;
      });
      const matching = await pipeline.run("match", async signal => {
        const result = await deps.searchEngine.search(expressions, knowledge, config.search.maxCandidates, signal);
        const checked = z.object({
          candidates: z.array(symptomMatchSchema).max(config.search.maxCandidates),
          ambiguous: z.boolean(), candidateLimitExceeded: z.boolean(),
        }).strict().safeParse(result);
        if (!checked.success) throw new BrainError("search-failure");
        const matches = checked.data;
        if (new Set(matches.candidates.map(item => item.symptomId)).size !== matches.candidates.length ||
            (matches.candidates.length > 1 && !matches.ambiguous) ||
            (matches.candidateLimitExceeded && !matches.ambiguous)) throw new BrainError("search-failure");
        for (const match of matches.candidates) assertFixtureCandidate(match, knowledge, normalized.normalized);
        return matches;
      });
      const context = await pipeline.run("context", signal => {
        const result = deps.contextExtractor.extract(input, matching.candidates, signal);
        return z.object({
          interpretation: z.literal("not-implemented"), hasConversationContext: z.boolean(),
          hasStructuredSymptoms: z.boolean(), hasLocation: z.boolean(),
        }).strict().parse(result);
      });
      const warnings: WarningCode[] = [
        "development-only", "synthetic-knowledge", "language-script-hint-only",
        "safety-unvalidated", "no-clinical-rule-evaluation", "no-care-category-mapping",
        ...(context.hasConversationContext ? ["context-not-interpreted" as const] : []),
        ...(context.hasStructuredSymptoms ? ["structured-symptoms-not-interpreted" as const] : []),
        ...(context.hasLocation ? ["location-not-used" as const] : []),
      ];
      const safetyDecision = await pipeline.run("safety", async signal => {
        const result = await deps.safetyEngine.evaluate({ candidates: matching.candidates, language, context }, signal);
        const checked = z.object({
          disposition: z.enum(["blocked-unvalidated", "blocked-unavailable", "future-approved-urgent"]),
          recommendationsPermitted: z.literal(false),
        }).strict().safeParse(result);
        if (!checked.success) throw new BrainError("safety-engine-failure");
        return checked.data;
      });
      safety = safetyDecision.disposition === "blocked-unavailable" ? "unavailable" : "unvalidated";
      let status: ProcessingStatus = "success-text";
      const reasons: UncertaintyReason[] = ["clinical-unvalidated"];
      let candidates = matching.candidates;
      if (safetyDecision.disposition === "future-approved-urgent") {
        // Support future short circuit but never render actual clinical guidance from a Phase 2 port.
        status = "unavailable"; warnings.push("future-urgent-disposition-blocked");
        reasons.push("future-urgent-disposition"); candidates = [];
      } else if (safetyDecision.disposition === "blocked-unavailable") {
        status = "unavailable"; reasons.push("processing-unavailable"); candidates = [];
      } else if (!candidates.length) {
        status = "ambiguous"; warnings.push("no-exact-match"); reasons.push("no-exact-match");
      } else if (matching.ambiguous || matching.candidateLimitExceeded) {
        status = "ambiguous"; warnings.push("ambiguous-exact-match");
        if (matching.candidateLimitExceeded) warnings.push("candidate-limit-exceeded");
        reasons.push("multiple-candidates");
      } else {
        // Only a unique synthetic instance reaches the synthetic rule evaluator.
        const rules = await pipeline.run("rules", async signal => {
          const result = await deps.ruleEngine.evaluate(knowledge.rules, { candidates, language }, signal);
          const checked = z.object({
            status: z.literal("synthetic-only"), fixtureMarkers: z.array(z.string().max(80)).max(100), clinicalRulesEvaluated: z.literal(0),
          }).strict().safeParse(result);
          if (!checked.success) throw new BrainError("rule-engine-failure");
          return checked.data;
        });
        if (rules.fixtureMarkers.length) warnings.push("synthetic-rule-evaluated");
        await pipeline.run("care-category", async signal => {
          const result = await deps.careMapper.map({ candidates, rules }, signal);
          if (result.status !== "unavailable" || result.careCategoryIds.length !== 0) throw new BrainError("internal-error");
          // Existing service adapters are interfaces only; no query occurs.
        });
      }
      const response = await pipeline.run("response", async signal => {
        const result = await deps.responseEngine.plan({ status, detectedLanguage, preference }, signal);
        const allowed = z.object({ language: z.enum(["en", "bn"]), kind: z.enum(["match", "clarify", "unsupported", "unavailable"]) }).strict().safeParse(result);
        if (!allowed.success) throw new BrainError("internal-error");
        // Response text is always hardcoded development copy, never returned by an injected component or KB.
        return fixedResponse({ status, language: allowed.data.language });
      });
      return brainOutputSchema.parse({
        requestId, processingStatus: status, detectedLanguage, candidates,
        followUpQuestions: status === "ambiguous" ? [{
          id: "fixture-clarification", developmentOnly: true,
          text: response.language === "bn" ? "কোন কৃত্রিম ফিক্সচার কী পরীক্ষা করবেন?" : "Which synthetic fixture key should be tested?",
        }] : [],
        safety: { status: safety, recommendationsPermitted: false },
        careCategoryIds: [], uncertainty: { present: true, reasons },
        knowledgeVersion: knowledge.version.id, warnings, response,
      });
    } catch (error) {
      const category = safeErrorCategory(error, "internal-error");
      const status: ProcessingStatus = category === "invalid-input" ? "invalid-input" :
        category === "unsupported-input" ? "unsupported" :
        category.endsWith("-failure") || category === "timeout" ? "unavailable" : "error";
      return fallback(requestId, status, status === "invalid-input" ? "invalid-request" :
        status === "unsupported" ? "unsupported-language" : "processing-unavailable", {
        language: responseLanguage(preference, detectedLanguage), detectedLanguage, errorCategory: category, knowledgeVersion: pipeline.knowledgeVersion,
        safety: category === "invalid-input" || category === "unsupported-input" ? "not-evaluated" : "unavailable",
      });
    } finally {
      pipeline.close();
    }
  }
}
