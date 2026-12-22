import { knowledgeContentSchema, type KnowledgeContent, type KnowledgeProvider, type KnowledgeVersion } from "../contracts/knowledge-provider";
import { deepFreeze, contentHash } from "../utils/immutable";
import { BrainError } from "../errors/brain-error";

export const FIXTURE_VERSION_ID = "cc000000-0000-4000-8000-000000000001";
export const fixtureContent = deepFreeze(knowledgeContentSchema.parse({
  symptoms: [
    { id: "fixture-alpha", canonicalName: "Fixture Alpha (not a symptom)", expression: "fixture alpha", locale: "en" },
    { id: "fixture-beta", canonicalName: "Fixture Beta (not a symptom)", expression: "fixture beta", locale: "en" },
  ],
  aliases: [
    { id: "fixture-alpha-bn", symptomId: "fixture-alpha", expression: "ফিক্সচার আলফা", locale: "bn" },
    { id: "fixture-alpha-bl", symptomId: "fixture-alpha", expression: "fixture alfa", locale: "banglish" },
    { id: "fixture-alpha-short", symptomId: "fixture-alpha", expression: "fixture a", locale: "en" },
    { id: "fixture-shared-alpha", symptomId: "fixture-alpha", expression: "fixture shared", locale: "en" },
    { id: "fixture-shared-beta", symptomId: "fixture-beta", expression: "fixture shared", locale: "en" },
    { id: "fixture-alpha-mixed", symptomId: "fixture-alpha", expression: "fixture আলফা", locale: "mixed" },
  ],
  dictionaries: [{ id: "fixture-dictionary", locale: "en", expression: "fixture", normalizedExpression: "fixture" }],
  rules: [{
    id: "fixture-rule-1", version: 1, scope: "synthetic-nonclinical",
    condition: { op: "AND", conditions: [
      { op: "candidate-id", value: "fixture-alpha" },
      { op: "NOT", condition: { op: "candidate-id", value: "fixture-beta" } },
    ] },
    priority: 10, expectedContext: "synthetic-development",
    action: { kind: "record-fixture-marker", markerId: "fixture-alpha-only" },
    sourceReferences: ["fixture:phase-2-only"], reviewStatus: "draft",
    clinicalReviewer: null, publicationStatus: "draft",
  }],
  specialtyMappings: [{ id: "fixture-mapping", symptomId: "fixture-alpha", specialtyId: "fixture-specialty" }],
  followUpQuestions: [{ id: "fixture-followup", symptomId: "fixture-alpha", locale: "en", text: "Synthetic fixture clarification only.", developmentOnly: true }],
  responseTemplates: [
    { id: "fixture-template-en", locale: "en", kind: "match", text: "Synthetic fixture only.", developmentOnly: true },
    { id: "fixture-template-bn", locale: "bn", kind: "match", text: "শুধু পরীক্ষামূলক ফিক্সচার।", developmentOnly: true },
  ],
}));

/** All strings are non-clinical development data. Never registered with a production route. */
export class SyntheticKnowledgeProvider implements KnowledgeProvider {
  readonly id: string;
  private readonly content: KnowledgeContent;
  private readonly version: KnowledgeVersion;

  constructor(content: KnowledgeContent = fixtureContent, options: {
    id?: string; versionId?: string; replacesVersionId?: string;
  } = {}) {
    this.id = options.id ?? "synthetic-fixture";
    this.content = deepFreeze(knowledgeContentSchema.parse(content));
    this.version = deepFreeze({
      id: options.versionId ?? FIXTURE_VERSION_ID,
      provenance: "synthetic-fixture",
      status: "draft",
      contentHash: contentHash(this.content),
      replacesVersionId: options.replacesVersionId ?? null,
    });
  }
  async listVersions(signal: AbortSignal) {
    signal.throwIfAborted();
    return [this.version];
  }
  private data<K extends keyof KnowledgeContent>(key: K, versionId: string, signal: AbortSignal): KnowledgeContent[K] {
    signal.throwIfAborted();
    if (versionId !== this.version.id) throw new BrainError("knowledge-provider-failure");
    return this.content[key];
  }
  async getSymptoms(id: string, s: AbortSignal) { return this.data("symptoms", id, s); }
  async getAliases(id: string, s: AbortSignal) { return this.data("aliases", id, s); }
  async getDictionaries(id: string, s: AbortSignal) { return this.data("dictionaries", id, s); }
  async getRules(id: string, s: AbortSignal) { return this.data("rules", id, s); }
  async getSpecialtyMappings(id: string, s: AbortSignal) { return this.data("specialtyMappings", id, s); }
  async getFollowUpQuestions(id: string, s: AbortSignal) { return this.data("followUpQuestions", id, s); }
  async getResponseTemplates(id: string, s: AbortSignal) { return this.data("responseTemplates", id, s); }
}
