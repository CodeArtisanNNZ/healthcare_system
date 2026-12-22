import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { StudioStore } from "../src/lib/hcc-brain/studio/store";
import { appendSearchConfig, appendSyntheticCase, handleIntelligenceOperation, runStudioBatch, analyzeStudioSynthetic } from "../src/lib/hcc-brain/studio/intelligence";
import { MultilingualDevelopmentAnalyzer } from "../src/lib/hcc-brain/language/development-analyzer";
import { KnowledgeLoader } from "../src/lib/hcc-brain/knowledge/loader";
test("strict configuration and synthetic-case validation",()=>{
 assert.throws(()=>appendSearchConfig(null,{fuzzyThreshold:.01}));
 assert.throws(()=>appendSearchConfig(null,{clinicalEnabled:true}));
 assert.throws(()=>appendSyntheticCase(null,{name:"unsafe",text:"synthetic",synthetic:false,expectedIds:[]}));
 assert.throws(()=>appendSyntheticCase(null,{name:"invalid",text:"synthetic",synthetic:true,expectedIds:[],expectedAssertions:{wrong:"present"}}));
 const v1=appendSearchConfig(null,{fuzzy:true}),v2=appendSearchConfig(v1,{fuzzy:false});
 assert.notEqual(v1.revisions[0].id,v2.revisions[0].id);
 assert.equal(v2.revisions[1].config.fuzzy,true);assert.equal(v2.revisions[0].config.fuzzy,false);
});
test("real local Studio store: actual draft analysis, saved config and labeled regression batch", {timeout:120_000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),"hcc-studio-intelligence-"));
 const actor={id:"synthetic-editor",role:"administrator"} as const;
 const viewer={id:"synthetic-viewer",role:"viewer"} as const;
 const db=await StudioStore.open(dir);
 try{
  const state=await db.read(actor);
  const draft=await db.snapshot(actor,state.versionId);
  assert.equal(draft.version.status,"draft");assert.equal(draft.version.provenance,"studio-development-draft");
  assert.throws(()=>new MultilingualDevelopmentAnalyzer(draft,{},"isolated-synthetic-development"));
  const headache=draft.symptoms.find(s=>s.canonicalName.toLowerCase()==="headache")!;
  assert.ok(headache);
  const input={operation:"playground",versionId:state.versionId,text:"I have a headache",synthetic:true};
  await assert.rejects(handleIntelligenceOperation(db,actor,{...input,synthetic:false}));
  const language=analyzeStudioSynthetic(draft,{}, {text:"I have a headache",synthetic:true});
  assert.equal(language.clinicalEvaluation,"not_performed");assert.equal(language.safety.recommendationsPermitted,false);
  assert.ok(language.mentions.some(m=>m.symptomId===headache.id));
  await handleIntelligenceOperation(db,actor,{operation:"save-search-config",config:{fuzzy:false},expectedRevision:state.revision});
  let next=await db.read(actor);
  await assert.rejects(handleIntelligenceOperation(db,viewer,{operation:"save-search-config",config:{fuzzy:true},expectedRevision:next.revision}));
  await assert.rejects(handleIntelligenceOperation(db,actor,{operation:"save-search-config",config:{fuzzy:true},expectedRevision:state.revision}));
  await handleIntelligenceOperation(db,actor,{operation:"save-test-case",expectedRevision:next.revision,case:{name:"Headache lexical label",text:"I have a headache",synthetic:true,expectedIds:[headache.id],expectedAssertions:{[headache.id]:"present"}}});
  next=await db.read(actor);
  const batch=await handleIntelligenceOperation(db,actor,{operation:"batch-test",versionId:state.versionId,expectedRevision:next.revision,synthetic:true}) as Awaited<ReturnType<typeof runStudioBatch>>;
  assert.equal(batch.cases,1);assert.equal(batch.passed,1);assert.equal(batch.precision,1);assert.equal(batch.recall,1);assert.equal(batch.assertionAccuracy,1);
  const cases=(await db.readArtifact(actor,"synthetic-cases")) as {cases:{id:string}[]};
  next=await db.read(actor);
  await handleIntelligenceOperation(db,actor,{operation:"case-review",expectedRevision:next.revision,caseId:cases.cases[0].id,status:"reviewed",note:"Development label checked"});
  const after=await db.readArtifact(actor,"synthetic-cases") as {cases:{reviewStatus:string}[]};
  assert.equal(after.cases[0].reviewStatus,"reviewed");
  const saved=await db.readArtifact(actor,"batch-results") as {runs:{id:string}[]};assert.equal(saved.runs[0].id,batch.id);
  // The separate Phase 2 loader continues rejecting draft provenance.
  await assert.rejects(new KnowledgeLoader({id:"stub",listVersions:async()=>[draft.version],getSymptoms:async()=>draft.symptoms,getAliases:async()=>draft.aliases,getDictionaries:async()=>draft.dictionaries,getRules:async()=>[],getSpecialtyMappings:async()=>[],getFollowUpQuestions:async()=>[],getResponseTemplates:async()=>[]}).load(draft.version.id,new AbortController().signal),/knowledge-provider-failure/);
 }finally{await db.close();await rm(dir,{recursive:true,force:true});}
});
