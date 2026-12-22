import {test} from "node:test";
import assert from "node:assert/strict";
import {PGlite} from "@electric-sql/pglite";
import {readFile,mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {PilotStore,PilotForbidden,PilotConflict} from "../src/lib/hcc-brain/pilot/store";
const actor={id:"synthetic-owner"},other={id:"not-authorized"};
test("isolated durable owner-only pilot and native CAS",async t=>{
 const path=await mkdtemp(join(tmpdir(),"hcc-brain-pilot-"));let db=new PGlite(path);let store=new PilotStore(db,{ownerId:actor.id});
 try{
  await db.exec(await readFile("sql/brain-pilot/001_pilot.sql","utf8"));
  await assert.rejects(store.initialize(other),PilotForbidden);
  let state=await store.initialize(actor);
  assert.equal(state.records.symptoms.length,65);assert.equal(state.records.aliases.length,325);assert.equal(state.publication,"disabled");
  assert.equal((await store.initialize(actor)).revision,state.revision);
  await t.test("unauthorized access and clinical publication denied",async()=>{
   await assert.rejects(store.read(other),PilotForbidden);
   await assert.rejects(new PilotStore(db,{ownerId:other.id}).initialize(other),PilotForbidden);
   await assert.rejects(store.snapshot(actor,"published"),/publication disabled/);
   const draft=await store.snapshot(actor);assert.equal(draft.version.status,"draft");assert.equal(draft.version.provenance,"studio-development-draft");assert.equal(draft.rules.length,0);assert.ok(Object.isFrozen(draft));
  });
  const row=state.records.symptoms[0],source=row.source_id;
  const alias={source_id:source,locale:"banglish" as const,expression:"synthetic   alias",kind:"transliteration" as const};
  await t.test("atomic save and normalized alias; duplicate rollback",async()=>{
   const previous=state.revision;
   state=await store.saveSymptom(actor,{expectedRevision:previous,row:{...row,name_en:"synthetic edited label"},aliases:[alias]});
   assert.equal(state.revision,previous+1);assert.equal(state.records.aliases.at(-1)?.normalized_expression,"synthetic alias");
   const before=state.revision;
   await assert.rejects(store.saveSymptom(actor,{expectedRevision:before,row:{...row,name_en:"rollback bad edit"},aliases:[alias]}));
   assert.equal((await store.read(actor)).revision,before);assert.equal((await store.read(actor)).records.symptoms.find(s=>s.id===row.id)?.name_en,"synthetic edited label");
   await assert.rejects(store.saveSymptom(actor,{expectedRevision:before-1,row}),PilotConflict);
  });
  await t.test("archive/restore, alias removal and native append-only history",async()=>{
   state=await store.archiveSymptom(actor,{expectedRevision:state.revision,symptomId:row.id});
   assert.equal((await store.snapshot(actor)).symptoms.length,64);
   state=await store.restoreSymptom(actor,{expectedRevision:state.revision,symptomId:row.id});
   assert.equal((await store.snapshot(actor)).symptoms.length,65);
   const aliasId=state.records.aliases.find(a=>a.normalized_expression==="synthetic alias")!.id;
   state=await store.removeAlias(actor,{expectedRevision:state.revision,aliasId});
   assert.equal(state.records.aliases.length,325);
   await assert.rejects(db.query("update brain_pilot.versions set content_hash=repeat('a',64) where id=$1",[state.versionId]),/append-only/);
   await assert.rejects(db.query("delete from brain_pilot.audit"),/append-only/);
   await assert.rejects(db.query("update brain_pilot.workspace set published_version_id=$1 where id=1",[state.versionId]));
  });
  await t.test("native private schema and durable restart",async()=>{
   await db.exec("create role test_pilot_web;set role test_pilot_web");
   try{await assert.rejects(db.query("select * from brain_pilot.workspace"),/permission denied/);}finally{await db.exec("reset role");}
   await db.close();db=new PGlite(path);store=new PilotStore(db,{ownerId:actor.id});
   const restored=await store.read(actor);
   assert.equal(restored.revision,state.revision);assert.equal(restored.versionId,state.versionId);
   assert.equal(restored.records.symptoms.find(s=>s.id===row.id)?.name_en,"synthetic edited label");
   assert.ok(restored.audit.some(a=>a.action==="save-symptom"));
  });
 }finally{await db.close();await rm(path,{recursive:true,force:true});}
});
