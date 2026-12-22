import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {StagingReleaseStore,StagingForbidden,bundleFromStudioRecords,type StagingActor} from "../src/lib/hcc-brain/staging/release";
import {developmentVocabulary} from "../src/lib/hcc-brain/knowledge/database/development-vocabulary";
import {StudioStore} from "../src/lib/hcc-brain/studio/store";
const principals={editorId:"test-editor",reviewerId:"test-reviewer",publisherId:"test-publisher",readerId:"test-reader"};
const editor:StagingActor={id:principals.editorId,role:"editor"},reviewer:StagingActor={id:principals.reviewerId,role:"reviewer"},publisher:StagingActor={id:principals.publisherId,role:"publisher"},reader:StagingActor={id:principals.readerId,role:"reader"};
test("isolated staging vocabulary publication, role separation, immutable snapshot and rollback",async t=>{
 const path=await mkdtemp(join(tmpdir(),"hcc-brain-stage7-"));let store=await StagingReleaseStore.open(path,principals);
 try{
  let first="",second="";
  await t.test("empty pointer and role spoofing denied",async()=>{
   assert.equal(await store.pinActive(reader),null);
   await assert.rejects(store.createDraft(reader),StagingForbidden);
   await assert.rejects(store.createDraft({id:editor.id,role:"publisher"}),StagingForbidden);
  });
  await t.test("draft isolation, role barriers, technical review and publish",async()=>{
   first=(await store.createDraft(editor)).createdVersionId;
   assert.equal((await store.list(reader)).versions.length,0);assert.equal(await store.pinActive(reader),null);assert.equal(await store.pinActive(editor),null);
   await assert.rejects(store.pinVersion(reader,first));await assert.rejects(store.pinVersion(editor,first));
   await assert.rejects(store.publish(publisher,first));
   await assert.rejects(store.approveTechnical(editor,first),StagingForbidden);
   await store.submit(editor,first);await store.approveTechnical(reviewer,first);
   assert.equal(await store.pinActive(reader),null);
   await assert.rejects(store.publish(reviewer,first),StagingForbidden);
   const state=await store.publish(publisher,first);
   assert.equal(state.activeVersionId,first);
   assert.ok(state.audit.some(x=>x.actor===reviewer.id&&x.action==="approve-technical"));
   assert.ok(state.audit.some(x=>x.actor===publisher.id&&x.action==="publish"));
  });
  const preCold=(await store.list(editor)).cache.providerQueries,pinned=await store.pinActive(reader);assert.ok(pinned);
  const cold=(await store.list(editor)).cache;assert.equal(cold.providerQueries-preCold,2);
  await t.test("actual provider pin, cache hit and frozen snapshot",async()=>{
   assert.equal(pinned.version.id,first);assert.equal(pinned.symptoms.length,65);assert.equal(pinned.aliases.length,325);
   assert.equal(pinned.rules.length,0);assert.equal(pinned.specialtyMappings.length,0);
   assert.ok(Object.isFrozen(pinned));assert.ok(Object.isFrozen(pinned.symptoms));
   assert.strictEqual(await store.pinActive(editor),pinned);
   const warm=(await store.list(editor)).cache;assert.equal(warm.hits,1);assert.equal(warm.providerQueries-cold.providerQueries,1);
   t.diagnostic("actual native provider queries: cold 2 / warm 1; pin latency cold "+cold.lastPinMs?.toFixed(3)+"ms / warm "+warm.lastPinMs?.toFixed(3)+"ms");
  });
  await t.test("actual Studio DB edit projected; clinical records and retired concepts excluded",async()=>{
   const studioPath=await mkdtemp(join(tmpdir(),"hcc-brain-stage7-studio-"));const studio=await StudioStore.open(studioPath);
   try{
    let state=await studio.read(editor);
    const originalId=String(state.records.symptoms[0].id);
    state=await studio.mutate(editor,{action:"archive-symptom",versionId:state.versionId,id:originalId,expectedRevision:state.revision});
    const record=state.records.symptoms[1];
    const row=Object.fromEntries(["id","source_id","code","name_en","name_bn","description_en","description_bn","category","body_system","status","review_status"].map(k=>[k,record[k]]));row.name_en="technical staging edited phrase";
    state=await studio.mutate(editor,{action:"save",table:"symptoms",versionId:state.versionId,row,expectedRevision:state.revision});
    const records=structuredClone(state.records);
    records.clinical_rules.push({id:"must-not-copy"});records.specialty_mappings.push({id:"must-not-copy"});
    const {bundle,excluded}=bundleFromStudioRecords(records);
    assert.equal(bundle.symptoms.length,64);assert.ok(bundle.symptoms.some(x=>x.name_en==="technical staging edited phrase"));
    assert.equal(bundle.clinical_rules.length,0);assert.equal(excluded.clinical_rules,1);assert.equal(excluded.specialty_mappings,1);
    second=(await store.createDraft(editor,{bundle})).createdVersionId;
    assert.equal((await store.pinActive(reader))?.version.id,first);
    assert.equal((await store.list(editor)).versions.find(x=>x.id===second)?.replaces_version_id,first);
    await store.submit(editor,second);await store.approveTechnical(reviewer,second);await store.publish(publisher,second);
   }finally{await studio.close();await rm(studioPath,{recursive:true,force:true});}
  });
  await t.test("cache invalidates on publish; in-flight snapshot unchanged; rollback restores ancestor",async()=>{
   const latest=await store.pinActive(reader);assert.ok(latest);assert.equal(latest.version.id,second);assert.equal(latest.symptoms.length,64);assert.equal(pinned.symptoms.length,65);
   assert.notEqual(latest.version.contentHash,pinned.version.contentHash);
   assert.equal((await store.pinVersion(reader,first)).version.contentHash,pinned.version.contentHash);
   await assert.rejects(store.rollback(editor,first),StagingForbidden);await store.rollback(publisher,first);
   const restored=await store.pinActive(reader);assert.equal(restored?.version.id,first);assert.equal(restored?.version.contentHash,pinned.version.contentHash);
   assert.equal((await store.list(editor)).versions.filter(x=>x.status==="published").length,2);
  });
  await t.test("restart persistence and configured identity pin",async()=>{
   await store.close();store=await StagingReleaseStore.open(path,principals);
   assert.equal((await store.pinActive(reader))?.version.id,first);assert.equal((await store.list(reader)).audit.length,0);
  });
  await t.test("explicit clinical content rejected before import",async()=>{
   const bundle=developmentVocabulary();bundle.specialty_mappings.push({id:"66000000-0000-4000-8000-000000000001",source_id:"66000000-0000-4000-8000-000000000002",symptom_id:"66000000-0000-4000-8000-000000000003",specialty_id:"66000000-0000-4000-8000-000000000004",review_status:"draft"});
   await assert.rejects(store.createDraft(editor,{bundle}),/Only isolated lexical vocabulary/);
  });
 }finally{await store.close();await rm(path,{recursive:true,force:true});}
});
