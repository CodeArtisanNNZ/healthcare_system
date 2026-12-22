import {test} from "node:test";
import assert from "node:assert/strict";
import {evaluateCondition,evaluateClinicalRules,phase6RuleSchema,type ClinicalRuleDefinition,type ClinicalFacts} from "../src/lib/hcc-brain/clinical/rule-engine";
const v="66000000-0000-4000-8000-000000000001";
const fixture=(overrides:Partial<ClinicalRuleDefinition>={}):ClinicalRuleDefinition=>({
 id:"fixture-rule-a",name:"Technical marker",description:"Synthetic-only declarative test",category:"general-information",scope:"synthetic-nonclinical",knowledgeVersion:v,version:1,population:"synthetic-only",requiredFields:["fixtureFlag"],condition:{op:"EQUALS",field:"fixtureFlag",value:true},exclusions:[],priority:10,action:{kind:"record-fixture-marker",markerId:"fixture-marker-a"},sourceReferences:[{sourceId:"synthetic-source",version:1,verificationStatus:"unreviewed",status:"active"}],review:{status:"draft"},publicationStatus:"draft",testCaseIds:["fixture-case"],...overrides
});
const safety=fixture({id:"fixture-safety",category:"safety",condition:{op:"EQUALS",field:"fixtureFlag",value:false},action:{kind:"record-fixture-marker",markerId:"fixture-marker-safety"}});
const facts:ClinicalFacts={population:"synthetic-only",fixtureFlag:true,fixtureNumber:5,fixtureLabel:"token-a"};
const run=(rules:unknown[],input:ClinicalFacts=facts,stage:"all"|"safety"|"non-safety"="all")=>evaluateClinicalRules({rules,facts:input,knowledgeVersion:v,audience:"isolated-synthetic-development",stage,now:"2026-12-22T00:00:00.000Z"});
test("all eight typed condition operators and three-valued results",()=>{
 assert.equal(evaluateCondition({op:"EQUALS",field:"fixtureFlag",value:true},facts),"TRUE");
 assert.equal(evaluateCondition({op:"NOT_EQUALS",field:"fixtureFlag",value:true},facts),"FALSE");
 assert.equal(evaluateCondition({op:"EXISTS",field:"fixtureLabel"},facts),"TRUE");
 assert.equal(evaluateCondition({op:"GREATER_THAN",field:"fixtureNumber",value:4},facts),"TRUE");
 assert.equal(evaluateCondition({op:"LESS_THAN",field:"fixtureNumber",value:4},facts),"FALSE");
 assert.equal(evaluateCondition({op:"IN",field:"fixtureLabel",values:["token-a","token-b"]},facts),"TRUE");
 assert.equal(evaluateCondition({op:"IN",field:"symptomIds",values:["fixture-a"]},{symptomIds:["fixture-a"]}),"TRUE");
 assert.equal(evaluateCondition({op:"NOT",condition:{op:"EXISTS",field:"fixtureNumber"}},{}),"UNKNOWN");
 assert.equal(evaluateCondition({op:"AND",conditions:[{op:"EXISTS",field:"fixtureLabel"},{op:"EQUALS",field:"fixtureFlag",value:false}]},facts),"FALSE");
 assert.equal(evaluateCondition({op:"OR",conditions:[{op:"EXISTS",field:"durationUnit"},{op:"EQUALS",field:"fixtureFlag",value:true}]},facts),"TRUE");
});
test("missing, unknown enums, negated missing, malformed and strict field types remain unknown",()=>{
 for(const c of [{op:"NOT_EQUALS",field:"fixtureFlag",value:false},{op:"EXISTS",field:"fixtureFlag"},{op:"EQUALS",field:"fixtureFlag",value:false},{op:"IN",field:"fixtureLabel",values:["token-a"]}])assert.equal(evaluateCondition(c,{}),"UNKNOWN");
 assert.equal(evaluateCondition({op:"EXISTS",field:"assertion"},{assertion:"unknown"}),"UNKNOWN");
 assert.equal(evaluateCondition({op:"GREATER_THAN",field:"fixtureLabel",value:"token"} ,facts),"UNKNOWN");
 assert.equal(evaluateCondition({op:"EQUALS",field:"fixtureFlag",value:"true"},facts),"UNKNOWN");
 assert.equal(evaluateCondition({op:"EQUALS",field:"patientName",value:"test"},facts),"UNKNOWN");
});
test("reject corrupt/cyclic/oversized shape without arbitrary execution",()=>{
 const cyc:Record<string,unknown>={op:"NOT"};cyc.condition=cyc;
 assert.equal(evaluateCondition(cyc,facts),"UNKNOWN");
 const r={...fixture(),condition:cyc};
 assert.equal(run([r]).status,"unavailable");
 let deep:unknown={op:"EXISTS",field:"fixtureFlag"};
 for(let i=0;i<100;i++)deep={op:"NOT",condition:deep};
 assert.equal(run([{...fixture(),condition:deep}]).status,"unavailable");
 assert.equal(run([{...fixture(),condition:{op:"eval",code:"throw Error()"}}]).status,"unavailable");
 assert.equal(run([{...fixture(),unexpected:true}]).status,"unavailable");
});
test("only exact eligible synthetic version draft/source/test metadata can run",()=>{
 assert.ok(phase6RuleSchema.safeParse(fixture()).success);
 const accepted=run([safety,fixture()]);
 assert.deepEqual(accepted.markers,["fixture-marker-a"]);assert.equal(accepted.executionPermitted,false);
 for(const invalid of [
  fixture({scope:"clinical-reserved"}),fixture({population:"clinical-reserved"}),
  fixture({publicationStatus:"published"}),fixture({publicationStatus:"withdrawn"}),
  fixture({review:{status:"approved",reviewerId:"synthetic-reviewer",reviewedAt:"2026-12-01T00:00:00.000Z"}}),
  fixture({review:{status:"draft",reviewDueAt:"2026-12-01T00:00:00.000Z"}}),
  fixture({sourceReferences:[{sourceId:"synthetic-source",version:1,verificationStatus:"unreviewed",status:"withdrawn"}]}),
  fixture({knowledgeVersion:"66000000-0000-4000-8000-000000000002"}),
  fixture({action:{kind:"safety-guidance-reserved",referenceId:"future-template"}}),
  fixture({action:{kind:"record-fixture-marker",markerId:"unprefixed"}}),
 ])assert.equal(run([safety,invalid]).status,"unavailable");
 assert.equal(run([safety,fixture(),fixture()]).status,"unavailable");
 assert.equal(run([]).status,"unavailable");
 for(const stage of ["all","safety","non-safety"] as const){const emptySafety=run([fixture()],facts,stage);assert.equal(emptySafety.status,"unavailable");assert.equal(emptySafety.safetyInterrupted,true);}
 assert.equal(run([safety,fixture()],{fixtureFlag:true}).status,"uncertain");
});
test("required information/exclusions block uncertain markers; explicit exclusion false result",()=>{
 const candidate=fixture({requiredFields:["fixtureNumber","fixtureFlag"]});
 const unknown=run([safety,candidate],{population:"synthetic-only",fixtureFlag:true});
 assert.equal(unknown.status,"uncertain");assert.deepEqual(unknown.markers,[]);
 const ruledOut=run([safety,fixture({exclusions:[{op:"EQUALS",field:"fixtureFlag",value:true}]})]);
 assert.deepEqual(ruledOut.markers,[]);assert.equal(ruledOut.evaluations.at(-1)?.reason,"excluded");
 const unknownEx=run([safety,fixture({exclusions:[{op:"EXISTS",field:"durationValue"}]})]);
 assert.equal(unknownEx.status,"uncertain");
});
test("synthetic safety category blocks routine even when priorities differ, including non-safety stage bypass attempt",()=>{
 const interrupt=fixture({id:"interrupt",category:"safety",priority:0,action:{kind:"record-fixture-marker",markerId:"fixture-marker-stop"}});
 const routine=fixture({priority:10000});
 const r=run([routine,interrupt]);assert.equal(r.safetyInterrupted,true);assert.deepEqual(r.markers,["fixture-marker-stop"]);assert.equal(r.evaluations.length,1);
 const bypass=run([routine,interrupt],facts,"non-safety");assert.equal(bypass.safetyInterrupted,true);assert.deepEqual(bypass.markers,["fixture-marker-stop"]);
});
test("conflicting top priority candidates are uncertain; category precedes priority and stable ordering",()=>{
 const a=fixture(),b=fixture({id:"fixture-b",action:{kind:"record-fixture-marker",markerId:"fixture-marker-b"}});
 const c=run([a,b,safety]);assert.equal(c.status,"uncertain");assert.equal(c.conflicts.length,2);assert.deepEqual(c.markers,[]);
 const selected=run([fixture({category:"clarification",priority:0}),fixture({id:"routine-b",category:"admin-search",priority:10000,action:{kind:"record-fixture-marker",markerId:"fixture-marker-b"}}),safety]);
 assert.deepEqual(selected.markers,["fixture-marker-a"]);
});
test("development gate and aborted evaluation fail closed",()=>{
 for(const audience of ["patient","production","disabled"])assert.equal(evaluateClinicalRules({rules:[fixture()],facts,knowledgeVersion:v,audience}).status,"unavailable");
 assert.equal(evaluateClinicalRules({rules:[fixture()],facts,knowledgeVersion:v,audience:"isolated-synthetic-development",signal:AbortSignal.abort()}).status,"unavailable");
});
