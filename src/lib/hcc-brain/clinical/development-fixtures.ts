/** Neutral synthetic fixture rules. These have no medical semantics or approved clinical source. */
import type { ClinicalRuleDefinition } from "./rule-engine";
import type { SyntheticQuestion } from "./follow-up";
export const fixtureClinicalVersion="66000000-0000-4000-8000-000000000001";
export function fixtureRule(version=fixtureClinicalVersion,overrides:Partial<ClinicalRuleDefinition>={}):ClinicalRuleDefinition{
 return {id:"fixture-routine-rule",name:"Synthetic flag marker",description:"Technical rule-language fixture only",category:"clinical-support",
  scope:"synthetic-nonclinical",knowledgeVersion:version,version:1,population:"synthetic-only",requiredFields:["fixtureFlag"],
  condition:{op:"EQUALS",field:"fixtureFlag",value:true},exclusions:[],priority:10,action:{kind:"record-fixture-marker",markerId:"fixture-routine-marker"},
  sourceReferences:[{sourceId:"fixture-technical-source",version:1,verificationStatus:"unreviewed",status:"active"}],
  review:{status:"draft"},publicationStatus:"draft",testCaseIds:["fixture-test-flag"],...overrides};
}
export function fixtureSafetyRule(version=fixtureClinicalVersion):ClinicalRuleDefinition{
 return fixtureRule(version,{id:"fixture-safety-rule",name:"Synthetic interrupt marker",category:"safety",requiredFields:["fixtureLabel"],condition:{op:"EQUALS",field:"fixtureLabel",value:"fixture-safety-trigger"},priority:100,action:{kind:"record-fixture-marker",markerId:"fixture-stop-marker"}});
}
export const fixtureQuestions:readonly SyntheticQuestion[]=[
 {id:"fixture-q-flag",field:"fixture-flag",priority:100,required:true,choices:["fixture-yes","fixture-no","unknown","refused"],dependencies:[],sourceId:"fixture-technical-source",language:"en"},
 {id:"fixture-q-label",field:"fixture-label",priority:50,required:false,choices:["fixture-a","fixture-b","unknown"],dependencies:[{questionId:"fixture-q-flag",equals:"fixture-yes"}],sourceId:"fixture-technical-source",language:"en"}
];
