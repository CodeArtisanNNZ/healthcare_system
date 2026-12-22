/** Local development benchmark dependency. Never imported by an application route. */
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { developmentVocabulary } from "../knowledge/database/development-vocabulary";
import { exportKnowledge, importDraftKnowledge } from "../knowledge/database/import-export";
import { DatabaseKnowledgeProvider, computeDraftProjectionHash } from "../knowledge/database-provider";

export async function openDevelopmentVocabulary(signal = new AbortController().signal) {
  if(process.env.NODE_ENV==="production") throw Error("Development vocabulary disabled");
  const db = new PGlite();
  try {
    const vocabulary = developmentVocabulary();
    const version = "33000000-0000-4000-8000-000000000001";
    const codes = new Map(vocabulary.symptoms.map(item=>[item.id,item.code]));
    await db.exec("CREATE TABLE public.specialties(id uuid PRIMARY KEY); CREATE TABLE public.medicines(id uuid PRIMARY KEY);");
    const migration = await readFile(new URL("../../../../supabase/migrations/20261222230000_hcc_brain_knowledge_foundation.sql",import.meta.url),"utf8");
    await db.exec(migration);
    await db.exec("CREATE ROLE p4_editor LOGIN; GRANT brain_editor TO p4_editor; CREATE ROLE p4_clinician LOGIN; GRANT brain_clinician TO p4_clinician; CREATE ROLE p4_publisher LOGIN; GRANT brain_publisher TO p4_publisher; CREATE ROLE p4_reader LOGIN; GRANT brain_reader TO p4_reader;");
    async function role(name:"editor"|"clinician"|"publisher"|"reader"){
      await db.exec(`RESET ROLE; RESET SESSION AUTHORIZATION; SET SESSION AUTHORIZATION p4_${name}; SET ROLE brain_${name};`);
    }
    await role("editor");
    await db.query("insert into brain.knowledge_versions(id,scope) values($1,'development')",[version]);
    const result=await importDraftKnowledge(db,version,exportKnowledge(vocabulary,"json"),"json");
    if(!result.imported) throw Error("Isolated import failed");
    await db.query("select brain.submit_development_version($1)",[version]);
    await role("clinician");
    const hash=await computeDraftProjectionHash(db,version,signal);
    await db.query("select brain.approve_development_version($1,$2,$3)",[version,hash,"Technical-only synthetic language evaluation"]);
    await role("publisher");
    await db.query("select brain.publish_development_version($1)",[version]);
    await role("reader");
    const provider=new DatabaseKnowledgeProvider(db);
    const knowledge=await provider.readActiveSnapshot(signal);
    if(!knowledge) throw Error("Published isolated version missing");
    return {knowledge,codes,close:()=>db.close(),provider};
  } catch(e) {
    await db.close();
    throw e;
  }
}
