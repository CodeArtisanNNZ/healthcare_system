/** Phase 6 synthetic question infrastructure; never asks patients clinical questions. */
import { z } from "zod";

const fixtureId=z.string().regex(/^fixture-[a-z0-9][a-z0-9-]{0,63}$/);
const choiceSchema=z.enum(["fixture-a","fixture-b","fixture-yes","fixture-no","unknown","refused"]);
export const syntheticQuestionSchema=z.object({
 id:fixtureId,field:fixtureId,priority:z.number().int().min(0).max(1000),required:z.boolean(),
 choices:z.array(choiceSchema).min(1).max(6).refine(v=>new Set(v).size===v.length),
 dependencies:z.array(z.object({questionId:fixtureId,equals:choiceSchema.exclude(["unknown","refused"])}).strict()).max(5).default([]),
 sourceId:fixtureId,language:z.enum(["en","bn"]),
}).strict();
export type SyntheticQuestion=z.infer<typeof syntheticQuestionSchema>;
export const answerSchema=z.object({questionId:fixtureId,value:choiceSchema}).strict();
export type SyntheticAnswer=z.infer<typeof answerSchema>;
const storedAnswerSchema=answerSchema.extend({revision:z.number().int().positive()}).strict();
export const followUpStateSchema=z.object({revision:z.number().int().nonnegative(),answers:z.array(storedAnswerSchema).max(30)}).strict().refine(s=>s.answers.every(a=>a.revision<=s.revision)&&new Set(s.answers.map(a=>a.questionId)).size===s.answers.length);
export type FollowUpState=z.infer<typeof followUpStateSchema>;
export const emptyFollowUpState=():FollowUpState=>({revision:0,answers:[]});
function registry(raw:unknown){
 const questions=z.array(syntheticQuestionSchema).max(30).parse(raw);
 const map=new Map(questions.map(q=>[q.id,q]));
 if(map.size!==questions.length||new Set(questions.map(q=>q.field)).size!==questions.length)throw Error("invalid synthetic questions");
 const seen=new Set<string>(),visiting=new Set<string>();
 function walk(id:string){
  if(visiting.has(id))throw Error("question dependency cycle");
  if(seen.has(id))return;
  const q=map.get(id);if(!q)throw Error("unknown question dependency");
  visiting.add(id);
  for(const dep of q.dependencies){const predecessor=map.get(dep.questionId);if(!predecessor?.choices.includes(dep.equals))throw Error("invalid dependency answer");walk(dep.questionId);}
  visiting.delete(id);seen.add(id);
 }
 for(const q of questions)walk(q.id);
 return map;
}
function checkedState(state:unknown,map:Map<string,SyntheticQuestion>){
 const parsed=followUpStateSchema.parse(state);
 const answers=new Map(parsed.answers.map(a=>[a.questionId,a]));
 for(const a of parsed.answers){const q=map.get(a.questionId);if(!q?.choices.includes(a.value)||!eligible(q,answers))throw Error("invalid answer state");}
 return parsed;
}
function eligible(q:SyntheticQuestion,answers:ReadonlyMap<string,SyntheticAnswer>){
 return q.dependencies.every(d=>answers.get(d.questionId)?.value===d.equals);
}
export function selectFollowUp(questions:readonly SyntheticQuestion[],state:FollowUpState,language:"en"|"bn"="en"){
 const map=registry(questions),validated=checkedState(state,map);
 const answers=new Map(validated.answers.map(a=>[a.questionId,a]));
 const eligibleQuestions=[...map.values()].filter(q=>eligible(q,answers)).sort((a,b)=>Number(b.required)-Number(a.required)||b.priority-a.priority||a.id.localeCompare(b.id));
 const outstanding=eligibleQuestions.filter(q=>!answers.has(q.id));
 const unresolved=eligibleQuestions.filter(q=>q.required&&["unknown","refused"].includes(answers.get(q.id)?.value??""));
 const question=outstanding[0];
 return {question:question?{id:question.id,field:question.field,choices:question.choices,prompt:language==="bn"?"পরীক্ষামূলক ফিক্সচারের উত্তর নির্বাচন করুন।":"Select a synthetic fixture answer.",language,sourceId:question.sourceId,developmentOnly:true as const}:null,
  unresolved:unresolved.map(q=>q.id),complete:!outstanding.length&&!unresolved.length,revision:validated.revision};
}
/** Explicit answer/revision invalidates all descendant answers, even if value did not change. */
export function applyAnswer(questions:readonly SyntheticQuestion[],state:FollowUpState,input:unknown,expectedRevision:number):FollowUpState{
 const map=registry(questions),validated=checkedState(state,map);
 if(validated.revision!==expectedRevision)throw Error("stale follow-up revision");
 const a=answerSchema.parse(input),question=map.get(a.questionId);
 if(!question||!question.choices.includes(a.value)||!eligible(question,new Map(validated.answers.map(v=>[v.questionId,v]))))throw Error("answer not permitted");
 const invalid=new Set([a.questionId]);let changed=true;
 while(changed){changed=false;for(const q of map.values())if(!invalid.has(q.id)&&q.dependencies.some(d=>invalid.has(d.questionId))){invalid.add(q.id);changed=true;}}
 if(validated.revision>=Number.MAX_SAFE_INTEGER)throw Error("revision limit");
 return followUpStateSchema.parse({revision:validated.revision+1,answers:[...validated.answers.filter(v=>!invalid.has(v.questionId)),{...a,revision:validated.revision+1}]});
}
export function resetFollowUp(state:FollowUpState,expectedRevision:number):FollowUpState{
 const checked=followUpStateSchema.parse(state);
 if(checked.revision!==expectedRevision)throw Error("stale follow-up revision");
 return followUpStateSchema.parse({revision:checked.revision+1,answers:[]});
}

import type { ClinicalFacts } from "./rule-engine";
/** Only two explicitly neutral fixture fields can be contributed; no symptom/subject state. */
export function factsFromFollowUp(questions:readonly SyntheticQuestion[],state:FollowUpState):Partial<ClinicalFacts>{
 const map=registry(questions),valid=checkedState(state,map);
 const answers=new Map(valid.answers.map(a=>[a.questionId,a]));
 const facts:Partial<ClinicalFacts>={};
 for(const a of valid.answers){
  const q=map.get(a.questionId)!;
  if(!eligible(q,answers))continue;
  if(q.field==="fixture-flag"&&(a.value==="fixture-yes"||a.value==="fixture-no"))facts.fixtureFlag=a.value==="fixture-yes";
  if(q.field==="fixture-label"&&(a.value==="fixture-a"||a.value==="fixture-b"))facts.fixtureLabel=a.value;
 }
 return facts;
}
