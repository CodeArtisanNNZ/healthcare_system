import assert from "node:assert/strict";
import test from "node:test";
import { validateClinicalContext } from "../src/lib/hcc-brain/clinical/context-validation";
import { syntheticQuestionSchema,emptyFollowUpState,selectFollowUp,applyAnswer,resetFollowUp,factsFromFollowUp } from "../src/lib/hcc-brain/clinical/follow-up";
import { validateSyntheticNavigation } from "../src/lib/hcc-brain/clinical/navigation";
import { validateClinicalResponse } from "../src/lib/hcc-brain/clinical/response-validator";

const version="60000000-0000-4000-8000-000000000001";
const mention={symptomId:"fixture-token",start:0,end:12,originalExpression:"marker alpha",assertion:"present",temporal:"current",subject:"self",ambiguity:false,uncertain:false};
const language={language:"en",languageUncertain:false,subject:"self",mentions:[mention],uncertainty:false,clarificationRequired:false,unknownExpression:false,knowledgeVersion:version,clinicalEvaluation:"not_performed",safety:{recommendationsPermitted:false,status:"unvalidated"},explanation:{original:"marker alpha",budgetExceeded:false}};

test("context only records unverified lexical report, explicit subject and exact duration, never a finding",()=>{
 const result=validateClinicalContext({...language,mentions:[{...mention,duration:{kind:"exact",value:3,unit:"days",originalExpression:"3 days"}}],explanation:{original:"marker alpha 3 days",budgetExceeded:false}});
 assert.equal(result.status,"validated-linguistic-only");
 assert.deepEqual(result.verifiedFindings,[]);assert.equal(result.reports[0].status,"self-reported-unverified");
 assert.equal(result.facts.durationValue,3);assert.equal(result.facts.subject,"self");
 assert.equal(result.clinicalEvaluation,"not_performed");
});
test("mixed subject, unknown, ambiguous and invalid offsets cannot contribute lexical facts",()=>{
 const mixed=validateClinicalContext({...language,subject:"multiple",mentions:[mention,{...mention,start:13,end:25,subject:"father"}],explanation:{original:"marker alpha marker alpha",budgetExceeded:false}},"self");
 assert.equal(mixed.unresolved,true);assert.equal(mixed.facts.symptomIds,undefined);
 const ambiguous=validateClinicalContext({...language,mentions:[{...mention,ambiguity:true}]});
 assert.equal(ambiguous.unresolved,true);assert.equal(ambiguous.facts.assertion,undefined);
 assert.equal(validateClinicalContext({...language,mentions:[{...mention,start:3}]}).unsupported,true);
 assert.equal(validateClinicalContext({...language,language:"unknown"}).unsupported,true);
});
test("conflicting current self reports do not create positives, historical state remains historical",()=>{
 const conflict=validateClinicalContext({...language,mentions:[mention,{...mention,start:13,end:25,assertion:"negated"}],explanation:{original:"marker alpha marker alpha",budgetExceeded:false}});
 assert.equal(conflict.conflict,true);assert.equal(conflict.facts.symptomIds,undefined);
 const history=validateClinicalContext({...language,mentions:[{...mention,temporal:"previous",currentAssertion:"negated"}]});
 assert.equal(history.facts.temporal,"previous");assert.equal(history.reports[0].currentAssertion,"negated");
});
test("approximate/relative duration isn't fabricated as exact, subject mismatch unresolved",()=>{
 const approx=validateClinicalContext({...language,mentions:[{...mention,duration:{kind:"approximate",value:2,unit:"days",originalExpression:"about 2 days"}}],explanation:{original:"marker alpha about 2 days",budgetExceeded:false}});
 assert.equal(approx.facts.durationValue,undefined);
 assert.equal(validateClinicalContext(language,"father").unresolved,true);
});

const questions=[
 syntheticQuestionSchema.parse({id:"fixture-question-a",field:"fixture-flag",required:true,priority:5,choices:["fixture-yes","fixture-no","unknown","refused"],dependencies:[],sourceId:"fixture-source-a",language:"en"}),
 syntheticQuestionSchema.parse({id:"fixture-question-b",field:"fixture-label",required:true,priority:4,choices:["fixture-a","fixture-b","unknown"],dependencies:[{questionId:"fixture-question-a",equals:"fixture-yes"}],sourceId:"fixture-source-a",language:"en"}),
];
test("question dependency, neutral answers, correction clears descendants and stale revision rejected",()=>{
 let state=emptyFollowUpState();
 assert.equal(selectFollowUp(questions,state).question?.id,"fixture-question-a");
 assert.throws(()=>applyAnswer(questions,state,{questionId:"fixture-question-b",value:"fixture-a"},0));
 state=applyAnswer(questions,state,{questionId:"fixture-question-a",value:"fixture-yes"},0);
 assert.deepEqual(factsFromFollowUp(questions,state),{fixtureFlag:true});
 assert.equal(selectFollowUp(questions,state).question?.id,"fixture-question-b");
 state=applyAnswer(questions,state,{questionId:"fixture-question-b",value:"fixture-a"},1);
 assert.equal(selectFollowUp(questions,state).complete,true);
 assert.deepEqual(factsFromFollowUp(questions,state),{fixtureFlag:true,fixtureLabel:"fixture-a"});
 assert.throws(()=>applyAnswer(questions,state,{questionId:"fixture-question-a",value:"fixture-no"},1));
 state=applyAnswer(questions,state,{questionId:"fixture-question-a",value:"fixture-no"},2);
 assert.deepEqual(factsFromFollowUp(questions,state),{fixtureFlag:false});assert.equal(state.answers.length,1);
 assert.equal(selectFollowUp(questions,state).complete,true);
 state=resetFollowUp(state,3);assert.deepEqual(state.answers,[]);assert.equal(state.revision,4);
});
test("unknown/refused remain unresolved without repeating an answered question",()=>{
 const state=applyAnswer(questions,emptyFollowUpState(),{questionId:"fixture-question-a",value:"refused"},0);
 const selected=selectFollowUp(questions,state,"bn");
 assert.equal(selected.complete,false);assert.equal(selected.question,null);assert.deepEqual(selected.unresolved,["fixture-question-a"]);
 assert.deepEqual(factsFromFollowUp(questions,state),{});
 assert.throws(()=>selectFollowUp([{...questions[0],dependencies:[{questionId:"fixture-question-a",equals:"fixture-yes"}]}],state));
});
const candidate={knowledgeVersion:version,templateId:"fixture-marker",language:"en",markerIds:["fixture-marker-a"],clinicalEvaluation:"not_performed",recommendationsPermitted:false};
const authority={knowledgeVersion:version,allowedMarkerIds:["fixture-marker-a"],sources:[{sourceId:"fixture-source-a",version:1,status:"active",verificationStatus:"unreviewed"}],audience:"isolated-synthetic-development"};
test("fixed bilingual response validates only authorized synthetic marker",()=>{
 const r=validateClinicalResponse(candidate,authority);
 assert.equal(r.valid,true);assert.equal(r.recommendationsPermitted,false);assert.equal(r.clinicalEvaluation,"not_performed");
 assert.equal(validateClinicalResponse({...candidate,language:"bn"},authority).valid,true);
 assert.equal(validateClinicalResponse({...candidate,language:"bn",text:r.text},authority).valid,false);
});
test("withdrawn, expired, missing, conflicting, incorrect version and unauthorized response fail closed",()=>{
 for(const changed of [
  {...authority,sources:[]},{...authority,sources:[{...authority.sources[0],status:"withdrawn"}]},
  {...authority,sources:[{...authority.sources[0],expiresAt:"2020-01-01T00:00:00.000Z"}]},
  {...authority,conflicting:true},{...authority,allowedMarkerIds:[]},
  {...authority,knowledgeVersion:"60000000-0000-4000-8000-000000000002"}
 ]){
  const r=validateClinicalResponse(candidate,changed);assert.equal(r.valid,false);assert.deepEqual(r.markerIds,[]);assert.equal(r.recommendationsPermitted,false);
 }
});
test("unknown template, injected diagnosis/medication, executable syntax and real directory IDs rejected",()=>{
 for(const changed of [{...candidate,templateId:"care-guidance"},{...candidate,text:"Take medication"},{...candidate,text:"{{execute()}}"},{...candidate,navigationIds:["actual-specialty"]},{...candidate,recommendationsPermitted:true}]){
  const r=validateClinicalResponse(changed,authority);assert.equal(r.valid,false);assert.deepEqual(r.navigationIds,[]);
 }
 assert.deepEqual(validateSyntheticNavigation({id:"fixture-nav-example",kind:"fixture-doctor",audience:"isolated-synthetic-development"}),{status:"synthetic-only",referenceIds:["fixture-nav-example"],externalCalls:0});
 assert.equal(validateSyntheticNavigation({id:"actual-doctor",kind:"fixture-doctor",audience:"isolated-synthetic-development"}).status,"blocked");
});
