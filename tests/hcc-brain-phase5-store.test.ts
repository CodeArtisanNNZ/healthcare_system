import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {StudioStore,StudioConflict,StudioForbidden,type StudioActor} from "../src/lib/hcc-brain/studio/store";
const editor:StudioActor={id:"synthetic-editor",role:"editor"};
const reviewer:StudioActor={id:"synthetic-reviewer",role:"reviewer"};
const viewer:StudioActor={id:"synthetic-viewer",role:"viewer"};
test("isolated persistent studio store",async t=>{
 const path=await mkdtemp(join(tmpdir(),"hcc-brain-phase5-"));
 let store=await StudioStore.open(path);
 try{
  let state=await store.read(editor);
  assert.equal(state.records.symptoms.length,65);assert.equal(state.records.aliases.length,325);
  const seed=state.versionId,concept=String(state.records.symptoms[0].id);
  await t.test("permissions and revision conflict",async()=>{
   await assert.rejects(store.mutate(viewer,{action:"archive-symptom",versionId:seed,id:concept,expectedRevision:state.revision}),StudioForbidden);
   await assert.rejects(store.mutate(editor,{action:"archive-symptom",versionId:seed,id:concept,expectedRevision:999}),StudioConflict);
  });
  await t.test("archive restore and real persistent mutation",async()=>{
   state=await store.mutate(editor,{action:"archive-symptom",versionId:seed,id:concept,expectedRevision:state.revision});
   assert.equal(state.records.symptoms.find(x=>x.id===concept)?.status,"retired");
   assert.equal((await store.snapshot(editor,seed)).symptoms.length,64);
   await store.close();store=await StudioStore.open(path);
   assert.equal((await store.read(editor,seed)).revision,state.revision);
   assert.equal((await store.read(editor,seed)).records.symptoms.find(x=>x.id===concept)?.status,"retired");
   state=await store.mutate(editor,{action:"restore-symptom",id:concept,versionId:seed,expectedRevision:state.revision});
   assert.equal((await store.snapshot(editor,seed)).symptoms.length,65);
  });
  await t.test("validated row CRUD and native FK",async()=>{
   const source=String(state.records.knowledge_sources[0].id);
   state=await store.mutate(editor,{action:"save",table:"aliases",versionId:seed,expectedRevision:state.revision,row:{source_id:source,symptom_id:concept,locale:"en",expression:"synthetic alias xyz",normalized_expression:"synthetic alias xyz",kind:"synonym"}});
   const alias=state.records.aliases.find(x=>x.expression==="synthetic alias xyz");assert.ok(alias);
   await assert.rejects(store.mutate(editor,{action:"save",table:"aliases",versionId:seed,expectedRevision:state.revision,row:{source_id:source,symptom_id:"53000000-0000-4000-8000-000000000999",locale:"en",expression:"broken relation",normalized_expression:"broken relation",kind:"synonym"}}));
   assert.equal((await store.read(editor,seed)).revision,state.revision);
   state=await store.mutate(editor,{action:"remove",table:"aliases",id:String(alias?.id),versionId:seed,expectedRevision:state.revision});
   assert.equal(state.records.aliases.length,325);
  });
  await t.test("fork and workflow freeze; reviewer may request changes, never publish",async()=>{
   state=await store.mutate(editor,{action:"fork",versionId:seed,expectedRevision:state.revision});
   const fork=state.versionId;assert.notEqual(fork,seed);assert.equal(state.records.symptoms.length,65);assert.equal(state.versions.find(x=>x.id===fork)?.forked_from,seed);
   state=await store.mutate(editor,{action:"submit-review",versionId:fork,expectedRevision:state.revision});
   assert.equal(state.versions.find(x=>x.id===fork)?.status,"in_review");
   await assert.rejects(store.mutate(editor,{action:"archive-symptom",versionId:fork,id:concept,expectedRevision:state.revision}));
   state=await store.mutate(reviewer,{action:"request-changes",versionId:fork,description:"Development change request",expectedRevision:state.revision});
   assert.equal(state.versions.find(x=>x.id===fork)?.status,"draft");
   assert.ok(state.audit.some(x=>x.actor==="synthetic-reviewer"&&x.action==="request-changes"));
  });
  await t.test("export and import roundtrip to empty draft, atomic failure",async()=>{
   const file=await store.export(editor,seed,"json");
   assert.equal((await store.dryRun(editor,file,"json")).valid,true);
   state=await store.mutate(editor,{action:"create-draft",expectedRevision:state.revision,versionId:state.versionId});
   assert.equal(state.records.symptoms.length,0);
   assert.equal((await store.dryRun(editor,file,"json",state.versionId)).valid,true);
   assert.equal((await store.read(editor,state.versionId)).records.symptoms.length,0);
   state=await store.mutate(editor,{action:"import",input:file,format:"json",versionId:state.versionId,expectedRevision:state.revision});
   assert.equal(state.records.symptoms.length,65);
   assert.equal((await store.dryRun(editor,file,"json",state.versionId)).valid,false);
   await assert.rejects(store.mutate(editor,{action:"import",input:file,format:"json",versionId:state.versionId,expectedRevision:state.revision}));assert.equal((await store.read(editor,state.versionId)).revision,state.revision);
  });
  await t.test("artifact revision and no clinical snapshot",async()=>{
   const revision=await store.writeArtifact(editor,{key:"search-config",value:{revisions:[]},expectedRevision:state.revision});
   assert.deepEqual(await store.readArtifact(viewer,"search-config"),{revisions:[]});
   assert.equal(revision,state.revision+1);
   const s=await store.snapshot(viewer,state.versionId);assert.equal(s.version.status,"draft");assert.equal(s.version.provenance,"studio-development-draft");assert.equal(s.rules.length,0);assert.equal(s.specialtyMappings.length,0);
  });
 }finally{await store.close();await rm(path,{recursive:true,force:true});}
});
