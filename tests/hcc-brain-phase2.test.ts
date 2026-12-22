import { test } from "node:test";
import assert from "node:assert/strict";
import { BrainEngine, brainInputSchema, brainOutputSchema, symptomMatchSchema, clinicalRuleSchema, parseBrainConfig, brainConfigFromEnvironment, BrainError } from "../src/lib/hcc-brain";
import { FIXTURE_VERSION_ID, SyntheticKnowledgeProvider, fixtureContent } from "../src/lib/hcc-brain/knowledge/fixture-provider";
import { KnowledgeLoader } from "../src/lib/hcc-brain/knowledge/loader";
import { contentHash } from "../src/lib/hcc-brain/utils/immutable";
import { ExactFixtureSearch } from "../src/lib/hcc-brain/search/search-engine";
import { SyntheticRuleEngine } from "../src/lib/hcc-brain/rules/rule-engine";
import { normalizeText } from "../src/lib/hcc-brain/language/processor";
import { PIPELINE_STAGES, type StageEvent } from "../src/lib/hcc-brain/core/pipeline";
import type { BrainDependencies } from "../src/lib/hcc-brain/core/brain-engine";
import type { KnowledgeContent } from "../src/lib/hcc-brain/contracts/knowledge-provider";

const requestId = "cc000000-0000-4000-8000-000000000099";
const anotherVersion = "cc000000-0000-4000-8000-000000000002";
const input = { requestId, message: "fixture alpha", languagePreference: "en" as const };
const devConfig = { enabled: true, developmentMode: true, debug: true, timeoutMs: 2000 };
function create(deps: BrainDependencies = {}, settings: Record<string, unknown> = {}) {
  return new BrainEngine({ ...devConfig, ...settings }, deps);
}
const run = (engine = create(), value: unknown = input) => engine.process(value, "isolated-development");

test("valid strict input and output: exact synthetic match remains clinically unvalidated", async () => {
  assert.ok(brainInputSchema.safeParse(input).success);
  const output = await run();
  assert.ok(brainOutputSchema.safeParse(output).success);
  assert.equal(output.processingStatus, "success-text");
  assert.equal(output.candidates[0].symptomId, "fixture-alpha");
  assert.equal(output.candidates[0].textSimilarityScore, 1);
  assert.equal(output.candidates[0].method, "exact");
  assert.equal(output.candidates[0].negationStatus, "unknown");
  assert.equal(output.candidates[0].contextStatus, "unknown");
  assert.equal(output.candidates[0].duration, undefined);
  assert.equal(output.knowledgeVersion, FIXTURE_VERSION_ID);
  assert.deepEqual(output.safety, { status: "unvalidated", recommendationsPermitted: false });
  assert.deepEqual(output.careCategoryIds, []);
  assert.equal(output.uncertainty.present, true);
  assert.match(output.response.text, /Development-only/);
  assert.ok(output.warnings.includes("synthetic-rule-evaluated"));
});
test("invalid extra identity field is rejected", async () => {
  const output = await run(create(), { ...input, patientId: "synthetic-extra" });
  assert.equal(output.processingStatus, "invalid-input");
  assert.equal(output.errorCategory, "invalid-input");
  assert.equal(output.candidates.length, 0);
});
test("malformed request ID is replaced without reflecting raw input", async () => {
  const result = await run(create(), { ...input, requestId: "private-marker" });
  assert.equal(result.processingStatus, "invalid-input");
  assert.notEqual(result.requestId, "private-marker");
  assert.doesNotMatch(JSON.stringify(result), /private-marker/);
});
test("empty, blank and oversized message rejected", async () => {
  for (const message of ["", "   \n", "x".repeat(501)]) {
    const result = await run(create(), { ...input, message });
    assert.equal(result.processingStatus, "invalid-input");
    assert.equal(result.safety.status, "not-evaluated");
  }
});
test("Unicode NFC and whitespace normalization preserves meaningful punctuation", () => {
  assert.equal(normalizeText("  Cafe\u0301\t!?\nফিক্সচার  "), "Café !? ফিক্সচার");
  assert.equal(normalizeText("fixture alpha!"), "fixture alpha!");
});
test("normalized complete fixture phrase matches, punctuation is not dropped", async () => {
  assert.equal((await run(create(), { ...input, message: "  fixture\talpha  " })).processingStatus, "success-text");
  const result = await run(create(), { ...input, message: "fixture alpha!" });
  assert.equal(result.processingStatus, "ambiguous");
  assert.equal(result.candidates.length, 0);
  assert.equal(result.followUpQuestions[0].developmentOnly, true);
});
test("Bangla fixture alias recognized, response developer-only Bangla", async () => {
  const output = await run(create(), { ...input, message: "ফিক্সচার আলফা", languagePreference: "bn" });
  assert.equal(output.detectedLanguage, "bn");
  assert.equal(output.response.language, "bn");
  assert.equal(output.candidates[0].method, "alias");
  assert.equal(output.safety.status, "unvalidated");
});
test("Banglish explicit language preference remains a script hint", async () => {
  const output = await run(create(), { ...input, message: "fixture alfa", languagePreference: "banglish" });
  assert.equal(output.detectedLanguage, "banglish");
  assert.ok(output.warnings.includes("language-script-hint-only"));
});
test("mixed fixture alias detected as mixed script", async () => {
  const output = await run(create(), { ...input, message: "fixture আলফা", languagePreference: "auto" });
  assert.equal(output.detectedLanguage, "mixed");
  assert.equal(output.processingStatus, "success-text");
});
test("unrecognized script is unsupported, not a safety outcome", async () => {
  const output = await run(create(), { ...input, message: "اختبار" });
  assert.equal(output.processingStatus, "unsupported");
  assert.equal(output.safety.status, "not-evaluated");
  assert.equal(output.safety.recommendationsPermitted, false);
});
test("configured supported languages gate the pipeline", async () => {
  const output = await run(create({}, { supportedLanguages: ["en"] }), { ...input, message: "ফিক্সচার আলফা", languagePreference: "bn" });
  assert.equal(output.errorCategory, "unsupported-input");
});
test("exact alias does not perform fuzzy or substring matching", async () => {
  assert.equal((await run(create(), { ...input, message: "fixture a" })).candidates[0].method, "alias");
  for (const message of ["fixture alph", "has fixture alpha", "I have a headache", "no fixture alpha"]) {
    const output = await run(create(), { ...input, message });
    assert.equal(output.processingStatus, "ambiguous");
    assert.equal(output.candidates.length, 0);
    assert.equal(output.safety.status, "unvalidated");
  }
});
test("ambiguous shared alias short-circuits rules and care mapping", async () => {
  const events: StageEvent[] = [];
  const output = await run(create({ logger: { record: e => events.push(e) } }), { ...input, message: "fixture shared" });
  assert.equal(output.processingStatus, "ambiguous");
  assert.equal(output.candidates.length, 2);
  assert.deepEqual(events.map(e => e.stage), PIPELINE_STAGES.filter(s => s !== "rules" && s !== "care-category"));
});
test("candidate limit cannot turn ambiguous match into unique success", async () => {
  const output = await run(create({}, { search: { mode: "exact", maxCandidates: 1 } }), { ...input, message: "fixture shared" });
  assert.equal(output.candidates.length, 1);
  assert.equal(output.processingStatus, "ambiguous");
  assert.ok(output.warnings.includes("candidate-limit-exceeded"));
});
test("structured symptoms, location and conversation fields accepted but not interpreted", async () => {
  const output = await run(create(), {
    ...input, locationId: "fixture-location", conversationContext: { previous: [{ role: "user", text: "synthetic-previous-text" }] },
    structuredSymptoms: [{ expression: "fixture beta" }],
  });
  assert.equal(output.candidates.length, 1);
  assert.equal(output.candidates[0].symptomId, "fixture-alpha");
  for (const warning of ["context-not-interpreted", "structured-symptoms-not-interpreted", "location-not-used"]) {
    assert.ok(output.warnings.includes(warning as typeof output.warnings[number]));
  }
  assert.doesNotMatch(JSON.stringify(output), /synthetic-previous-text/);
});
test("knowledge-provider replacement via injected port with distinct version", async () => {
  const content = structuredClone(fixtureContent);
  content.symptoms[0].canonicalName = "Fixture Alpha replacement (not a symptom)";
  const provider = new SyntheticKnowledgeProvider(content, { id: "fixture-replacement", versionId: anotherVersion, replacesVersionId: FIXTURE_VERSION_ID });
  const output = await run(create({ knowledgeProvider: provider }, { providerId: provider.id, knowledgeVersionId: anotherVersion }));
  assert.equal(output.knowledgeVersion, anotherVersion);
  assert.equal(output.candidates[0].canonicalName, content.symptoms[0].canonicalName);
});
test("loaded snapshot is deeply immutable", async () => {
  const snapshot = await new KnowledgeLoader(new SyntheticKnowledgeProvider()).load(FIXTURE_VERSION_ID, new AbortController().signal);
  assert.ok(Object.isFrozen(snapshot));
  assert.ok(Object.isFrozen(snapshot.symptoms));
  assert.ok(Object.isFrozen(snapshot.symptoms[0]));
  assert.equal(snapshot.version.contentHash, contentHash(fixtureContent));
});
test("missing knowledge version fails closed", async () => {
  const output = await run(create({}, { knowledgeVersionId: anotherVersion }));
  assert.equal(output.errorCategory, "knowledge-provider-failure");
  assert.equal(output.processingStatus, "unavailable");
  assert.equal(output.safety.status, "unavailable");
  assert.equal(output.knowledgeVersion, null);
});
test("a provider cannot alter content using the same version ID within an engine", async () => {
  let current = new SyntheticKnowledgeProvider();
  class ChangingProvider extends SyntheticKnowledgeProvider {
    override listVersions(signal: AbortSignal) { return current.listVersions(signal); }
    override getSymptoms(id: string, signal: AbortSignal) { return current.getSymptoms(id, signal); }
  }
  const engine = create({ knowledgeProvider: new ChangingProvider() });
  assert.equal((await run(engine)).processingStatus, "success-text");
  const changed = structuredClone(fixtureContent);
  changed.symptoms[0].canonicalName = "Fixture Alpha changed (not a symptom)";
  current = new SyntheticKnowledgeProvider(changed);
  // Hash claimed by provider is now valid for new content, but immutable version ID is reused.
  const output = await run(engine);
  assert.equal(output.errorCategory, "knowledge-provider-failure");
  assert.equal(output.candidates.length, 0);
});
test("malformed publication status, unsafe rule and checksum mismatch rejected", async () => {
  class Published extends SyntheticKnowledgeProvider {
    override async listVersions(signal: AbortSignal) { return (await super.listVersions(signal)).map(v => ({ ...v, status: "published" as const })); }
  }
  class BadHash extends SyntheticKnowledgeProvider {
    override async listVersions(signal: AbortSignal) { return (await super.listVersions(signal)).map(v => ({ ...v, contentHash: "0".repeat(64) })); }
  }
  const unsafeContent: KnowledgeContent = structuredClone(fixtureContent);
  unsafeContent.rules[0].scope = "clinical-reserved";
  for (const provider of [new Published(), new BadHash(), new SyntheticKnowledgeProvider(unsafeContent)]) {
    const output = await run(create({ knowledgeProvider: provider }));
    assert.equal(output.errorCategory, "knowledge-provider-failure");
    assert.equal(output.candidates.length, 0);
  }
});
test("complete pipeline executes in specified stage order; no-care adapter output", async () => {
  const logs: StageEvent[] = [];
  const output = await run(create({ logger: { record: e => logs.push(e) } }));
  assert.equal(output.processingStatus, "success-text");
  assert.deepEqual(logs.map(e => e.stage), PIPELINE_STAGES);
  assert.ok(logs.every(e => e.requestId === requestId && e.durationMs >= 0));
  assert.deepEqual(output.careCategoryIds, []);
});
test("provider failure returns standardized category without raw error or fixture exposure", async () => {
  class Failing extends SyntheticKnowledgeProvider {
    override async getSymptoms(_id: string, _s: AbortSignal): Promise<KnowledgeContent["symptoms"]> {
      throw new Error("sensitive-test-marker");
    }
  }
  const events: StageEvent[] = [];
  const output = await run(create({ knowledgeProvider: new Failing(), logger: { record: e => events.push(e) } }));
  assert.equal(output.errorCategory, "knowledge-provider-failure");
  assert.equal(output.candidates.length, 0);
  assert.equal(events.at(-1)?.stage, "knowledge");
  assert.doesNotMatch(JSON.stringify({ output, events }), /sensitive-test-marker/);
});
test("search failure returns category and no candidates", async () => {
  const output = await run(create({ searchEngine: { async search() { throw new Error("search-private-test"); } } }));
  assert.equal(output.errorCategory, "search-failure");
  assert.equal(output.safety.status, "unavailable");
  assert.equal(output.candidates.length, 0);
  assert.doesNotMatch(JSON.stringify(output), /search-private-test/);
});
test("malformed search result and guessed non-fixture candidate rejected", async () => {
  const output = await run(create({ searchEngine: {
    async search(expressions, knowledge, limit, signal) {
      const result = await new ExactFixtureSearch().search(expressions, knowledge, limit, signal);
      return { ...result, candidates: result.candidates.map(x => ({ ...x, textSimilarityScore: 0.8 })) };
    },
  } }));
  assert.equal(output.errorCategory, "search-failure");
});
test("safety exception conservatively halts all downstream processing", async () => {
  const events: StageEvent[] = [];
  const output = await run(create({
    safetyEngine: { async evaluate() { throw new Error("safety-private-marker"); } },
    logger: { record: e => events.push(e) },
  }));
  assert.equal(output.processingStatus, "unavailable");
  assert.equal(output.errorCategory, "safety-engine-failure");
  assert.deepEqual(output.safety, { status: "unavailable", recommendationsPermitted: false });
  assert.equal(output.candidates.length, 0);
  assert.equal(events.at(-1)?.stage, "safety");
});
test("unavailable safety and reserved urgent disposition halt rules, no invented urgency claim", async () => {
  for (const disposition of ["blocked-unavailable", "future-approved-urgent"] as const) {
    const events: StageEvent[] = [];
    const output = await run(create({
      safetyEngine: { async evaluate() { return { disposition, recommendationsPermitted: false }; } },
      logger: { record: e => events.push(e) },
    }));
    assert.equal(output.processingStatus, "unavailable");
    assert.ok(!events.some(e => e.stage === "rules"));
    assert.equal(output.candidates.length, 0);
    assert.equal(output.safety.recommendationsPermitted, false);
  }
});
test("synthetic rule evaluator supports AND OR NOT and rejects arbitrary expressions", async () => {
  const baseline = fixtureContent.rules[0];
  const changed = { ...baseline, condition: { op: "OR" as const, conditions: [
    { op: "candidate-id" as const, value: "fixture-alpha" },
    { op: "NOT" as const, condition: { op: "language-is" as const, value: "bn" as const } },
  ] } };
  assert.ok(clinicalRuleSchema.safeParse(changed).success);
  const matches = (await run()).candidates;
  const outcome = await new SyntheticRuleEngine().evaluate([changed], { candidates: matches, language: "en" }, new AbortController().signal);
  assert.equal(outcome.clinicalRulesEvaluated, 0);
  assert.deepEqual(outcome.fixtureMarkers, ["fixture-alpha-only"]);
  assert.equal(clinicalRuleSchema.safeParse({ ...baseline, condition: { op: "eval", value: "synthetic" } }).success, false);
  assert.equal(clinicalRuleSchema.safeParse({ ...baseline, code: "arbitrary" }).success, false);
});
test("declarative rule validation rejects cyclic and excessively deep trees", () => {
  const cyclic: Record<string, unknown> = { op: "NOT" }; cyclic.condition = cyclic;
  assert.equal(clinicalRuleSchema.safeParse({ ...fixtureContent.rules[0], condition: cyclic }).success, false);
  let condition: unknown = { op: "language-is", value: "en" };
  for (let i = 0; i < 30; i++) condition = { op: "NOT", condition };
  assert.equal(clinicalRuleSchema.safeParse({ ...fixtureContent.rules[0], condition }).success, false);
});
test("rule failure prevents routing/response claims", async () => {
  const out = await run(create({ ruleEngine: { async evaluate() { throw new Error("fixture-rule-error"); } } }));
  assert.equal(out.errorCategory, "rule-engine-failure");
  assert.deepEqual(out.careCategoryIds, []);
  assert.equal(out.candidates.length, 0);
});
test("config parser verifies flags, defaults, ranges and unknown keys", () => {
  const config = parseBrainConfig({});
  assert.equal(config.enabled, false);
  assert.equal(config.developmentMode, false);
  assert.equal(brainConfigFromEnvironment({}).enabled, false);
  assert.equal(brainConfigFromEnvironment({ HCC_BRAIN_ENABLED: "true", HCC_BRAIN_DEVELOPMENT_MODE: "true", HCC_BRAIN_TIMEOUT_MS: "120" }).timeoutMs, 120);
  for (const invalid of [{ enabled: "true" }, { timeoutMs: -1 }, { search: { mode: "fuzzy", maxCandidates: 8 } }, { secretKey: "synthetic-secret" }, { supportedLanguages: ["en","en"] }]) {
    assert.throws(() => parseBrainConfig(invalid), BrainError);
  }
  assert.throws(() => brainConfigFromEnvironment({ HCC_BRAIN_ENABLED: "possibly" }), BrainError);
});
test("invalid config returns standardized error", async () => {
  const out = await run(create({}, { timeoutMs: -1 }));
  assert.equal(out.errorCategory, "configuration-error");
  assert.equal(out.candidates.length, 0);
});
test("defaults and explicit development-disabled settings never call provider", async () => {
  let calls = 0;
  class Counter extends SyntheticKnowledgeProvider { override listVersions(signal: AbortSignal) { calls++; return super.listVersions(signal); } }
  const provider = new Counter();
  const outputs = await Promise.all([
    run(new BrainEngine({}, { knowledgeProvider: provider })),
    run(create({ knowledgeProvider: provider }, { developmentMode: false })),
    create({ knowledgeProvider: provider }).process(input),
    create({ knowledgeProvider: provider }).process(input, "production-patient"),
  ]);
  assert.equal(calls, 0);
  for (const out of outputs) {
    assert.equal(out.processingStatus, "unavailable");
    assert.equal(out.knowledgeVersion, null);
    assert.equal(out.candidates.length, 0);
    assert.equal(out.followUpQuestions.length, 0);
    assert.doesNotMatch(JSON.stringify(out), /Fixture Alpha/);
  }
  assert.equal(outputs[2].response.audience, "system-unavailable");
});
test("production NODE_ENV blocks even privileged isolated-development request", async () => {
  const env = process.env as Record<string, string | undefined>;
  const original = env.NODE_ENV;
  try {
    env.NODE_ENV = "production";
    const out = await run();
    assert.equal(out.processingStatus, "unavailable");
    assert.equal(out.response.audience, "system-unavailable");
    assert.equal(out.knowledgeVersion, null);
  } finally {
    if (original === undefined) delete env.NODE_ENV;
    else env.NODE_ENV = original;
  }
});
test("bounded timeout fails closed when provider ignores abort", async () => {
  class Hanging extends SyntheticKnowledgeProvider {
    override async listVersions(_signal: AbortSignal): Promise<never> { return new Promise(() => {}); }
  }
  const began = Date.now();
  const result = await run(create({ knowledgeProvider: new Hanging() }, { timeoutMs: 40 }));
  assert.equal(result.errorCategory, "timeout");
  assert.equal(result.safety.status, "unavailable");
  assert.ok(Date.now() - began < 1000);
});
test("logs contain only allowed metadata; no messages, raw errors or identity", async () => {
  const events: StageEvent[] = [];
  const out = await run(create({ logger: { record: e => events.push(e) } }), {
    ...input, conversationContext: { previous: [{ role: "user", text: "synthetic-private-history-test" }] },
  });
  assert.equal(out.processingStatus, "success-text");
  assert.ok(events.length > 0);
  assert.ok(events.every(e => Object.keys(e).every(k => ["requestId", "stage", "durationMs", "engineVersion", "knowledgeVersion", "errorCategory"].includes(k))));
  assert.doesNotMatch(JSON.stringify(events), /fixture alpha|synthetic-private-history-test|message|canonicalName/);
});
test("logging transport failures cannot interrupt safe development processing", async () => {
  const out = await run(create({ logger: { record() { throw new Error("test"); } } }));
  assert.equal(out.processingStatus, "success-text");
  assert.equal(out.safety.recommendationsPermitted, false);
});
test("invalid response injection cannot produce raw medical text or mislead", async () => {
  const out = await run(create({ responseEngine: { async plan() {
    return { kind: "match", language: "en", text: "synthetic-injected-output" } as never;
  } } }));
  assert.equal(out.errorCategory, "internal-error");
  assert.doesNotMatch(JSON.stringify(out), /synthetic-injected-output/);
  assert.equal(out.candidates.length, 0);
});
test("data contracts reject unsafe values, invalid score, and production fixture exposure", async () => {
  const out = await run();
  assert.equal(symptomMatchSchema.safeParse({ ...out.candidates[0], textSimilarityScore: 1.2 }).success, false);
  assert.equal(brainOutputSchema.safeParse({ ...out, safety: { status: "safe", recommendationsPermitted: true } }).success, false);
  assert.equal(brainOutputSchema.safeParse({ ...out, careCategoryIds: ["fake-category"] }).success, false);
  assert.equal(brainOutputSchema.safeParse({ ...out, response: { ...out.response, audience: "system-unavailable" } }).success, false);
  assert.equal(brainInputSchema.safeParse({ ...input, conversationContext: { previous: [{ role: "admin", text: "test" }] } }).success, false);
});
