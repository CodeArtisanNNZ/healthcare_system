import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { DatabaseKnowledgeProvider, computeDraftProjectionHash } from "../src/lib/hcc-brain/knowledge/database-provider";
import { contentHash } from "../src/lib/hcc-brain/utils/immutable";

const v1 = "38143b00-1fbb-45f4-a1de-8ed00f791121";
const v2 = "38143b00-1fbb-45f4-a1de-8ed00f791122";
const sourceId = "38143b00-1fbb-45f4-a1de-8ed00f791123";
const conceptId = "38143b00-1fbb-45f4-a1de-8ed00f791124";
const aliasId = "38143b00-1fbb-45f4-a1de-8ed00f791125";
const inactiveAliasId = "38143b00-1fbb-45f4-a1de-8ed00f791126";
const retiredId = "38143b00-1fbb-45f4-a1de-8ed00f791127";
const sig = new AbortController().signal;

test("actual PostgreSQL provider: role-protected draft, approval, publication, immutable snapshot and rollback", { timeout: 120_000 }, async () => {
  const db = new PGlite();
  try {
    // Mock public directory schemas contain no data. The real brain migration is executed unmodified.
    await db.exec("CREATE TABLE public.specialties(id uuid PRIMARY KEY); CREATE TABLE public.medicines(id uuid PRIMARY KEY);");
    await db.exec(await readFile(new URL("../supabase/migrations/20261222230000_hcc_brain_knowledge_foundation.sql", import.meta.url), "utf8"));
    await db.exec(`
      CREATE ROLE provider_editor LOGIN; GRANT brain_editor TO provider_editor;
      CREATE ROLE provider_reviewer LOGIN; GRANT brain_clinician TO provider_reviewer;
      CREATE ROLE provider_publisher LOGIN; GRANT brain_publisher TO provider_publisher;
      CREATE ROLE provider_reader LOGIN; GRANT brain_reader TO provider_reader;
    `);
    const changeRole = async (actor: "editor" | "reviewer" | "publisher" | "reader") => {
      const role = actor === "reviewer" ? "clinician" : actor;
      await db.exec(`RESET ROLE; RESET SESSION AUTHORIZATION; SET SESSION AUTHORIZATION provider_${actor}; SET ROLE brain_${role};`);
    };
    const seedDraft = async (version: string, predecessor: string | null, name: string) => {
      await changeRole("editor");
      await db.query("insert into brain.knowledge_versions(id,scope,replaces_version_id) values($1,'development',$2)", [version, predecessor]);
      await db.query("insert into brain.knowledge_sources(version_id,id,code,title,license) values($1,$2,'fixture','Development fixture','Original unreviewed test text')", [version, sourceId]);
      await db.query("insert into brain.symptoms(version_id,id,code,name_en,name_bn,category,body_system,status,source_id) values($1,$2,'fixture-alpha',$3,'পরীক্ষামূলক শব্দ','fixture','none','draft',$4)", [version, conceptId, name, sourceId]);
      await db.query("insert into brain.symptoms(version_id,id,code,name_en,name_bn,category,body_system,status,source_id) values($1,$2,'fixture-retired','Retired test token','পরীক্ষামূলক শব্দ','fixture','none','retired',$3)", [version, retiredId, sourceId]);
      await db.query("insert into brain.aliases(version_id,id,symptom_id,locale,expression,normalized_expression,kind,status,source_id) values($1,$2,$3,'bn','পরীক্ষামূলক শব্দ','পরীক্ষামূলক শব্দ','synonym','active',$4),($1,$5,$3,'en','inactive test token','inactive test token','synonym','inactive',$4)", [version, aliasId, conceptId, sourceId, inactiveAliasId]);
    };

    await seedDraft(v1, null, "Test token A");
    await changeRole("reader");
    const provider = new DatabaseKnowledgeProvider(db);
    assert.deepEqual(await provider.listVersions(sig), []);
    assert.equal(await provider.getActiveVersion(sig), null);
    await assert.rejects(provider.readSnapshot(v1, sig), /knowledge-provider-failure/);
    await assert.rejects(computeDraftProjectionHash(db, v1, sig), /knowledge-provider-failure/);

    await changeRole("editor");
    await db.query("select brain.submit_development_version($1)", [v1]);
    await changeRole("reviewer");
    const hash1 = await computeDraftProjectionHash(db, v1, sig);
    await db.query("select brain.approve_development_version($1,$2,$3)", [v1, hash1, "Development-only integration test"]);
    await changeRole("reader");
    await assert.rejects(provider.readSnapshot(v1, sig), /knowledge-provider-failure/);

    await changeRole("publisher");
    await db.query("select brain.publish_development_version($1)", [v1]);
    await changeRole("reader");
    const s1 = await provider.readActiveSnapshot(sig);
    assert.ok(s1);
    assert.equal(s1.version.id, v1);
    assert.equal(s1.version.contentHash, hash1);
    const { version: skippedVersion, ...projected } = s1;
    assert.equal(contentHash(projected), hash1);
    assert.equal(s1.symptoms.length, 1, "Retired rows must not appear");
    assert.equal(s1.aliases.length, 1, "Inactive aliases must not appear");
    assert.equal(s1.aliases[0].locale, "bn");
    await assert.rejects(db.query("update brain.symptoms set name_en='forbidden' where version_id=$1", [v1]));

    await seedDraft(v2, v1, "Test token B");
    await db.query("select brain.submit_development_version($1)", [v2]);
    await changeRole("reviewer");
    const hash2 = await computeDraftProjectionHash(db, v2, sig);
    assert.notEqual(hash1, hash2);
    await db.query("select brain.approve_development_version($1,$2,$3)", [v2, hash2, "Development-only integration test"]);
    await changeRole("publisher");
    await db.query("select brain.publish_development_version($1)", [v2]);
    await changeRole("reader");
    assert.equal((await provider.getActiveVersion(sig))?.id, v2);
    assert.equal((await provider.readSnapshot(v1, sig)).symptoms[0].canonicalName, "Test token A");

    await changeRole("publisher");
    await db.query("select brain.rollback_development_version($1)", [v1]);
    await changeRole("reader");
    assert.equal((await provider.readActiveSnapshot(sig))?.version.id, v1);
    assert.equal((await provider.readSnapshot(v2, sig)).version.contentHash, hash2);
    assert.equal((await provider.listVersions(sig)).length, 2);
  } finally {
    await db.close();
  }
});
