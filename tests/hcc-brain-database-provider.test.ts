import assert from "node:assert/strict";
import test from "node:test";
import type { KnowledgeContent } from "../src/lib/hcc-brain/contracts/knowledge-provider";
import { KnowledgeLoader } from "../src/lib/hcc-brain/knowledge/loader";
import { DatabaseKnowledgeProvider, computeDraftProjectionHash, type BrainSqlReader } from "../src/lib/hcc-brain/knowledge/database-provider";
import { contentHash } from "../src/lib/hcc-brain/utils/immutable";

const versionId = "38143b00-1fbb-45f4-a1de-8ed00f791111";
const conceptId = "38143b00-1fbb-45f4-a1de-8ed00f791112";
const concept2Id = "38143b00-1fbb-45f4-a1de-8ed00f791113";
const content: KnowledgeContent = {
  symptoms: [
    { id: conceptId, canonicalName: "Development lexical token A", expression: "Development lexical token A", locale: "en" },
    { id: concept2Id, canonicalName: "Development lexical token B", expression: "Development lexical token B", locale: "en" },
  ],
  aliases: [
    { id: "alias-a", symptomId: conceptId, expression: "shared synthetic token", locale: "en" },
    { id: "alias-b", symptomId: concept2Id, expression: "shared synthetic token", locale: "en" },
  ],
  dictionaries: [], rules: [], specialtyMappings: [], followUpQuestions: [], responseTemplates: [],
};
const version = {
  id: versionId, status: "published", scope: "development", content_hash: contentHash(content), replaces_version_id: null,
};
const signal = () => new AbortController().signal;

/** Driver double tests validation/exception handling separately from PGlite integration. */
function stub(rows: unknown[]): BrainSqlReader & { calls: { sql: string; params?: unknown[] }[] } {
  return {
    calls: [],
    async query(sql, params) { this.calls.push({ sql, params }); return { rows }; },
  };
}

test("provider readSnapshot verifies hash and returns immutable ambiguous lexical content", async () => {
  const db = stub([{ ...version, content: structuredClone(content) }]);
  const provider = new DatabaseKnowledgeProvider(db);
  const snapshot = await provider.readSnapshot(versionId, signal());
  assert.equal(snapshot.version.provenance, "development-database");
  assert.equal(snapshot.version.contentHash, contentHash(content));
  assert.equal(snapshot.aliases.length, 2);
  assert.deepEqual(snapshot.rules, []);
  assert.deepEqual(snapshot.specialtyMappings, []);
  assert.ok(Object.isFrozen(snapshot));
  assert.ok(Object.isFrozen(snapshot.aliases[0]));
  assert.match(db.calls[0].sql, /scope = 'development' AND v.status = 'published'/);
  assert.deepEqual(db.calls[0].params, [versionId]);
});

test("provider getters preserve Phase2 KnowledgeProvider output contracts", async () => {
  const db = stub([{ ...version, content }]);
  const provider = new DatabaseKnowledgeProvider(db);
  assert.deepEqual(await provider.getSymptoms(versionId, signal()), content.symptoms);
  assert.deepEqual(await provider.getAliases(versionId, signal()), content.aliases);
  assert.deepEqual(await provider.getDictionaries(versionId, signal()), []);
  assert.deepEqual(await provider.getRules(versionId, signal()), []);
  assert.deepEqual(await provider.getSpecialtyMappings(versionId, signal()), []);
  assert.deepEqual(await provider.getFollowUpQuestions(versionId, signal()), []);
  assert.deepEqual(await provider.getResponseTemplates(versionId, signal()), []);
});
test("provider refuses draft, approved-but-unpublished, clinical, missing hash and mismatched IDs even if driver misbehaves", async () => {
  const invalid = [
    { ...version, status: "draft" }, { ...version, status: "approved" },
    { ...version, scope: "clinical" }, { ...version, content_hash: null }, { ...version, id: conceptId },
  ];
  for (const row of invalid) {
    await assert.rejects(new DatabaseKnowledgeProvider(stub([{ ...row, content }])).readSnapshot(versionId, signal()), /^BrainError: knowledge-provider-failure$/);
  }
  await assert.rejects(new DatabaseKnowledgeProvider(stub([])).readSnapshot(versionId, signal()), /knowledge-provider-failure/);
});

test("provider detects content tampering, duplicate IDs and clinical mapping injection", async () => {
  const invalidContents = [
    { ...content, symptoms: [{ ...content.symptoms[0], canonicalName: "tampered" }, content.symptoms[1]] },
    { ...content, symptoms: [content.symptoms[0], content.symptoms[0]] },
    { ...content, specialtyMappings: [{ id: "unexpected", symptomId: conceptId, specialtyId: "unexpected" }] },
  ];
  // First row has original hash: tampered. Others are self-consistent but forbidden.
  for (const [i, changed] of invalidContents.entries()) {
    await assert.rejects(new DatabaseKnowledgeProvider(stub([{
      ...version, content_hash: i === 0 ? version.content_hash : contentHash(changed), content: changed,
    }])).readSnapshot(versionId, signal()), /knowledge-provider-failure/);
  }
});

test("provider detects a second hash assigned to a previously read version", async () => {
  let row = { ...version, content };
  const db: BrainSqlReader = { async query() { return { rows: [row] }; } };
  const provider = new DatabaseKnowledgeProvider(db);
  await provider.readSnapshot(versionId, signal());
  const changed = { ...content, aliases: [] };
  row = { ...version, content: changed, content_hash: contentHash(changed) };
  await assert.rejects(provider.readSnapshot(versionId, signal()), /knowledge-provider-failure/);
});
test("listVersions publishes metadata only; Phase2 loader continues to block DB vocabulary", async () => {
  const db = stub([version]);
  const provider = new DatabaseKnowledgeProvider(db);
  const versions = await provider.listVersions(signal());
  assert.deepEqual(versions, [{
    id: version.id, status: "published", provenance: "development-database", contentHash: version.content_hash, replacesVersionId: null,
  }]);
  assert.match(db.calls[0].sql, /status = 'published' AND scope = 'development'/);
  await assert.rejects(new KnowledgeLoader(provider).load(versionId, signal()), /knowledge-provider-failure/);
  assert.equal(db.calls.length, 2, "No content query permitted by Phase2 loader");
});
test("draft reviewer projection is separate from reader API and returns only hash", async () => {
  const db = stub([{ ...version, status: "in_review", content_hash: null, content }]);
  const hash = await computeDraftProjectionHash(db, versionId, signal());
  assert.equal(hash, contentHash(content));
  assert.match(db.calls[0].sql, /scope = 'development' AND v.status = 'in_review'/);
  await assert.rejects(computeDraftProjectionHash(stub([{ ...version, content }]), versionId, signal()), /knowledge-provider-failure/);
});
test("abort/error handling does not expose raw SQL or credentials", async () => {
  const abort = new AbortController(); abort.abort();
  const db = stub([]);
  await assert.rejects(new DatabaseKnowledgeProvider(db).listVersions(abort.signal), /timeout/);
  assert.equal(db.calls.length, 0);
  const privateError = "postgres://secret_user:secret_password@private.host";
  const bad: BrainSqlReader = { async query() { throw new Error(privateError); } };
  await assert.rejects(new DatabaseKnowledgeProvider(bad).listVersions(signal()), /^BrainError: knowledge-provider-failure$/);
});
test("production blocks before any database access", async () => {
  const original = process.env.NODE_ENV;
  const db = stub([]);
  try {
    Object.assign(process.env, { NODE_ENV: "production" });
    await assert.rejects(new DatabaseKnowledgeProvider(db).listVersions(signal()), /knowledge-provider-failure/);
    await assert.rejects(computeDraftProjectionHash(db, versionId, signal()), /knowledge-provider-failure/);
    assert.equal(db.calls.length, 0);
  } finally {
    if (original === undefined) Reflect.deleteProperty(process.env, "NODE_ENV");
    else Object.assign(process.env, { NODE_ENV: original });
  }
});
test("development pointer resolves active publication or null; explicit version reads remain available", async () => {
  const db = stub([version]);
  const provider = new DatabaseKnowledgeProvider(db);
  assert.equal((await provider.getActiveVersion(signal()))?.id, versionId);
  assert.match(db.calls[0].sql, /brain.release_pointer/);
  assert.equal(await new DatabaseKnowledgeProvider(stub([])).getActiveVersion(signal()), null);
  assert.equal(await new DatabaseKnowledgeProvider(stub([])).readActiveSnapshot(signal()), null);
  await assert.rejects(new DatabaseKnowledgeProvider(stub([{ ...version, status: "draft" }])).getActiveVersion(signal()), /knowledge-provider-failure/);
});
