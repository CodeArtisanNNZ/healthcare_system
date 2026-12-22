/** Offline demo: fresh ephemeral PostgreSQL-compatible database; never uses production credentials. */
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { developmentVocabulary } from "../src/lib/hcc-brain/knowledge/database/development-vocabulary";
import { exportKnowledge, importDraftKnowledge, dryRunKnowledge, summarizeDryRun } from "../src/lib/hcc-brain/knowledge/database/import-export";
import { DatabaseKnowledgeProvider, computeDraftProjectionHash } from "../src/lib/hcc-brain/knowledge/database-provider";

async function main() {
  if (process.env.NODE_ENV === "production") throw Error("Development demo only");
  const db = new PGlite();
  const first = "33000000-0000-4000-8000-000000000001";
  const second = "33000000-0000-4000-8000-000000000002";
  const signal = new AbortController().signal;
  try {
    await db.exec("CREATE TABLE public.specialties(id uuid PRIMARY KEY); CREATE TABLE public.medicines(id uuid PRIMARY KEY);");
    await db.exec(await readFile(new URL("../supabase/migrations/20261222230000_hcc_brain_knowledge_foundation.sql", import.meta.url), "utf8"));
    await db.exec("CREATE ROLE demo_editor LOGIN; GRANT brain_editor TO demo_editor; CREATE ROLE demo_clinician LOGIN; GRANT brain_clinician TO demo_clinician; CREATE ROLE demo_publisher LOGIN; GRANT brain_publisher TO demo_publisher; CREATE ROLE demo_reader LOGIN; GRANT brain_reader TO demo_reader;");
    async function role(name: "editor" | "clinician" | "publisher" | "reader") {
      await db.exec(`RESET ROLE; RESET SESSION AUTHORIZATION; SET SESSION AUTHORIZATION demo_${name}; SET ROLE brain_${name};`);
    }
    const bundle = developmentVocabulary();
    const json = exportKnowledge(bundle, "json");
    const preview = summarizeDryRun(dryRunKnowledge(json, "json"));
    const aliasCounts: Record<string,number> = {};
    for (const row of bundle.aliases) aliasCounts[row.locale] = (aliasCounts[row.locale] ?? 0) + 1;
    async function release(id:string, predecessor:string|null, edit = false) {
      await role("editor");
      await db.query("insert into brain.knowledge_versions(id,scope,replaces_version_id) values($1,'development',$2)", [id, predecessor]);
      const source = developmentVocabulary();
      if (edit) source.symptoms[0].name_en = "headache (development label)";
      const imported = await importDraftKnowledge(db,id,exportKnowledge(source,"json"),"json");
      if (!imported.imported) throw Error("Development import failed");
      await db.query("select brain.submit_development_version($1)",[id]);
      await role("clinician");
      const digest = await computeDraftProjectionHash(db,id,signal);
      await db.query("select brain.approve_development_version($1,$2,$3)",[id,digest,"Technical vocabulary demo; not clinical approval"]);
      await role("publisher");
      await db.query("select brain.publish_development_version($1)",[id]);
      return digest;
    }
    const hash1 = await release(first,null);
    await role("reader");
    const provider = new DatabaseKnowledgeProvider(db);
    const snapshot1 = await provider.readActiveSnapshot(signal);
    const hash2 = await release(second,first,true);
    await role("reader");
    const snapshot2 = await provider.readActiveSnapshot(signal);
    await role("publisher");
    await db.query("select brain.rollback_development_version($1)",[first]);
    await role("reader");
    const restored = await provider.readActiveSnapshot(signal);
    if (!snapshot1 || !snapshot2 || !restored || restored.version.id !== first || hash1 === hash2) throw Error("Version demo failed");
    console.log(JSON.stringify({ scope:"development-only; unreviewed vocabulary", preview, aliasCounts, symptoms: snapshot1.symptoms.length, rules:snapshot1.rules.length, specialtyMappings:snapshot1.specialtyMappings.length, first:{ id:first, hash:hash1 }, second:{ id:second, hash:hash2 }, rollback:{ active:restored.version.id, previousReleaseRetained:(await provider.readSnapshot(second,signal)).version.id } },null,2));
  } finally { await db.close(); }
}
main().catch(() => { console.error("Isolated Phase 3 demo failed"); process.exitCode = 1; });
