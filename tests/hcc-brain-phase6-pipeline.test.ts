import test from "node:test";
import assert from "node:assert/strict";
import {runClinicalDevelopment,runClinicalFromProvider,clinicalStates} from "../src/lib/hcc-brain/clinical/development-pipeline";
import {fixtureClinicalVersion as v,fixtureRule,fixtureSafetyRule,fixtureQuestions} from "../src/lib/hcc-brain/clinical/development-fixtures";
import {applyAnswer,emptyFollowUpState,resetFollowUp} from "../src/lib/hcc-brain/clinical/follow-up";
import {developmentVocabulary} from "../src/lib/hcc-brain/knowledge/database/development-vocabulary";
import {contentHash} from "../src/lib/hcc-brain/utils/immutable";
import {analyzeStudioSynthetic} from "../src/lib/hcc-brain/studio/intelligence";
import type {KnowledgeSnapshot} from "../src/lib/hcc-brain/contracts/knowledge-provider";
const audience="isolated-synthetic-development";
const rules=[fixtureSafetyRule(),fixtureRule()];
const facts={population:"synthetic-only" as const,fixtureLabel:"fixture-normal",fixtureFlag:true};
const base={knowledgeVersion:v,rules,facts};
const run=(overrides:Record<string,unknown>={})=>runClinicalDevelopment({...base,...overrides},audience);
const safe=(r:ReturnType<typeof run>)=>{
 assert.equal(r.clinicalEvaluation,"not_performed");assert.equal(r.recommendationsPermitted,false);assert.equal(r.clinicalClearance,false);
 assert.equal(r.careNavigation.externalCalls,0);assert.deepEqual(r.careNavigation.referenceIds,[]);
 assert.ok(clinicalStates.includes(r.status));assert.ok(!r.status.startsWith("APPROVED_"));
};
test("ordered synthetic pipeline records marker only; no medical clearance",()=>{
 const r=run();safe(r);assert.equal(r.status,"NOT_EVALUATED");assert.equal(r.evaluation?.evaluations.find(x=>x.id==="fixture-routine-rule")?.truth,"TRUE");
 assert.ok(r.trace.indexOf("safety")<r.trace.indexOf("rules"));assert.deepEqual(r.evaluation?.markers,["fixture-routine-marker"]);
 assert.equal(r.responseValidation?.valid,true);assert.match(r.response,/No clinical evaluation/);
});
test("false and unknown explicitly differ and do not imply safety",()=>{
 const f=run({facts:{...facts,fixtureFlag:false}});safe(f);assert.equal(f.evaluation?.evaluations.find(x=>x.id==="fixture-routine-rule")?.truth,"FALSE");assert.deepEqual(f.evaluation?.markers,[]);
 const u=run({facts:{population:"synthetic-only",fixtureLabel:"fixture-normal"}});safe(u);assert.equal(u.status,"INSUFFICIENT_INFORMATION");assert.equal(u.evaluation?.evaluations.find(x=>x.id==="fixture-routine-rule")?.truth,"UNKNOWN");
});
test("safety true and unknown block routine and questions; missing safety fails closed",()=>{
 const stop=run({facts:{...facts,fixtureLabel:"fixture-safety-trigger"},questions:fixtureQuestions});safe(stop);assert.equal(stop.safety.state,"synthetic-interrupted");assert.equal(stop.evaluation,null);assert.equal(stop.questions,null);
 const unknown=run({facts:{population:"synthetic-only"}});safe(unknown);assert.equal(unknown.safety.state,"blocked-uncertain");assert.equal(unknown.evaluation,null);
 const missing=run({rules:[fixtureRule()]});safe(missing);assert.equal(missing.status,"KNOWLEDGE_UNAVAILABLE");
});
test("equal priority conflict cannot select a marker; higher explicit technical priority is deterministic",()=>{
 const conflicting=fixtureRule(v,{id:"fixture-other-rule",action:{kind:"record-fixture-marker",markerId:"fixture-other-marker"}});
 let r=run({rules:[...rules,conflicting]});safe(r);assert.equal(r.status,"RULE_CONFLICT");assert.deepEqual(r.evaluation?.markers,[]);
 r=run({rules:[...rules,{...conflicting,priority:5}]});safe(r);assert.deepEqual(r.evaluation?.markers,["fixture-routine-marker"]);
});
test("unsupported population, invalid facts, version mismatch, withdrawn or expired and approved rules blocked",()=>{
 for(const value of ["unknown","clinical-reserved"]){const r=run({facts:{...facts,population:value}});safe(r);assert.equal(r.status,"UNSUPPORTED_INPUT");}
 const invalid=run({facts:{...facts,age:25}});safe(invalid);assert.equal(invalid.status,"UNSUPPORTED_INPUT");
 for(const invalidRule of [fixtureRule("66000000-0000-4000-8000-000000000002"),fixtureRule(v,{sourceReferences:[{sourceId:"fixture-source",version:1,status:"withdrawn",verificationStatus:"unreviewed"}]}),fixtureRule(v,{review:{status:"draft",reviewDueAt:"2000-01-01T00:00:00Z"}}),fixtureRule(v,{review:{status:"approved",reviewerId:"fixture-reviewer",reviewedAt:"2026-01-01T00:00:00Z"},publicationStatus:"published"}),fixtureRule(v,{action:{kind:"safety-guidance-reserved",referenceId:"fixture-reserved"}})]){
  const r=run({rules:[fixtureSafetyRule(),invalidRule]});safe(r);assert.equal(r.status,"KNOWLEDGE_UNAVAILABLE");
 }
});
test("fixture follow-up, answer correction, dependent invalidation and version-bound state",()=>{
 const empty=emptyFollowUpState();const neutral={population:"synthetic-only",fixtureLabel:"fixture-normal"};
 let r=run({facts:neutral,questions:fixtureQuestions,conversation:empty});safe(r);assert.equal(r.questions?.question?.id,"fixture-q-flag");
 const yes=applyAnswer(fixtureQuestions,empty,{questionId:"fixture-q-flag",value:"fixture-yes"},0);
 r=run({facts:neutral,questions:fixtureQuestions,conversation:yes,conversationKnowledgeVersion:v});safe(r);assert.equal(r.evaluation?.evaluations.find(x=>x.id==="fixture-routine-rule")?.truth,"TRUE");
 assert.equal(r.questions?.question?.id,"fixture-q-label");
 const second=applyAnswer(fixtureQuestions,yes,{questionId:"fixture-q-label",value:"fixture-b"},1);
 const corrected=applyAnswer(fixtureQuestions,second,{questionId:"fixture-q-flag",value:"fixture-no"},2);
 r=run({facts:neutral,questions:fixtureQuestions,conversation:corrected,conversationKnowledgeVersion:v});safe(r);assert.equal(r.evaluation?.evaluations.find(x=>x.id==="fixture-routine-rule")?.truth,"FALSE");assert.equal(corrected.answers.length,1);assert.equal(r.questions?.question,null);
 assert.equal(run({facts:neutral,questions:fixtureQuestions,conversation:corrected}).status,"KNOWLEDGE_UNAVAILABLE");
 assert.equal(resetFollowUp(corrected,3).answers.length,0);
});
test("unknown answer overrides prior fixture value, not silently reused",()=>{
 const s=applyAnswer(fixtureQuestions,emptyFollowUpState(),{questionId:"fixture-q-flag",value:"unknown"},0);
 const r=run({questions:fixtureQuestions,conversation:s,conversationKnowledgeVersion:v});safe(r);assert.equal(r.evaluation?.evaluations.find(x=>x.id==="fixture-routine-rule")?.truth,"UNKNOWN");assert.equal(r.status,"INSUFFICIENT_INFORMATION");
});
test("provider error/timeout, absent and corrupt versions, safety/translation/template faults fail closed",async()=>{
 for(const simulation of ["provider-failure","timeout","withdrawn","expired","corrupt","missing-template","invalid-translation","safety-failure"]){const r=run({simulation});safe(r);assert.ok(["KNOWLEDGE_UNAVAILABLE","SYSTEM_ERROR"].includes(r.status));assert.equal(r.questions,null);}
 const input={knowledgeVersion:v,facts};const failed=await runClinicalFromProvider(input,{loadRules:async()=>{throw Error("synthetic failure");}},audience,100);
 assert.equal(failed.status,"KNOWLEDGE_UNAVAILABLE");safe(failed);
 const timed=await runClinicalFromProvider(input,{loadRules:async()=>new Promise(()=>{})},audience,5);assert.equal(timed.status,"SYSTEM_ERROR");safe(timed);
 const rejected=await runClinicalFromProvider(input,{loadRules:async()=>({knowledgeVersion:v,rules,status:"withdrawn"})},audience);assert.equal(rejected.status,"KNOWLEDGE_UNAVAILABLE");safe(rejected);
 const actual=await runClinicalFromProvider(input,{loadRules:async()=>({knowledgeVersion:v,rules,status:"draft"})},audience);assert.equal(actual.status,"NOT_EVALUATED");safe(actual);
});
test("production and default audience denied before evaluation",()=>{
 assert.equal(runClinicalDevelopment(base).status,"SYSTEM_ERROR");
 const prev=process.env.NODE_ENV;Object.assign(process.env,{NODE_ENV:"production"});
 try{const r=run();safe(r);assert.equal(r.status,"SYSTEM_ERROR");assert.equal(r.trace.length,0);}finally{if(prev===undefined)Reflect.deleteProperty(process.env,"NODE_ENV");else Object.assign(process.env,{NODE_ENV:prev});}
});
test("actual Phase4 lexical evidence: typo, denied/history and mixed subjects do not become clinical findings",()=>{
 const b=developmentVocabulary(),c={symptoms:b.symptoms.map(s=>({id:s.id,canonicalName:s.name_en,expression:s.name_en,locale:"en" as const})),aliases:b.aliases.map(a=>({id:a.id,symptomId:a.symptom_id,expression:a.expression,locale:a.locale})),dictionaries:[],rules:[],specialtyMappings:[],followUpQuestions:[],responseTemplates:[]};
 const snapshot:KnowledgeSnapshot={...c,version:{id:v,status:"draft",provenance:"studio-development-draft",contentHash:contentHash(c),replacesVersionId:null}};
 for(const text of ["Amar jor nai.","Amar age kashi chilo.","Amar babar matha betah ar kashi hocche.","Amar jor nai but amar babar kashi ache."]){
  const analysis=analyzeStudioSynthetic(snapshot,{}, {text,synthetic:true});
  const r=run({analysis});safe(r);assert.ok(r.context);assert.deepEqual(r.context?.verifiedFindings,[]);
 }
 const ambiguous=analyzeStudioSynthetic(snapshot,{}, {text:"fixture completely unknown",synthetic:true});
 const blocked=run({analysis:ambiguous});safe(blocked);assert.equal(blocked.evaluation,null);
});
