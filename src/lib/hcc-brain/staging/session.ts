/** Ephemeral synthetic conversation state; no original user text. */
import {randomUUID} from "node:crypto";
import {applyAnswer,emptyFollowUpState,resetFollowUp,selectFollowUp,type FollowUpState,type SyntheticQuestion} from "../clinical/follow-up";
export type StagingMention={id:string;name:string;assertion:string;temporal:string;subject:string;uncertain:boolean;alternatives:string[];duration?:{kind:string;value?:number;unit?:string};currentAssertion?:string};
export type Clarification={id:"confirm-meaning";prompt:string;choices:["yes","no","unknown"]};
export type TurnSummary={status:"recognized"|"clarification"|"unavailable"|"unsupported"|"directory";language:string;mentions:StagingMention[];message:string;knowledgeVersion:string|null;clarification:Clarification|null};
type Session={id:string;owner:string;expires:number;revision:number;summary:TurnSummary;questionState:FollowUpState;feedback?:boolean};
const questions:SyntheticQuestion[]=[{id:"fixture-confirm-meaning",field:"fixture-flag",priority:100,required:true,choices:["fixture-yes","fixture-no","unknown"],dependencies:[],sourceId:"fixture-staging-synthetic",language:"en"}];
export class SessionConflict extends Error{constructor(message:string){super(message);this.name="SessionConflict";}}
export class Sessions{
 private map=new Map<string,Session>();
 constructor(private limit=200,private ttlMs=15*60*1000){}
 private sweep(now=Date.now()){for(const [id,v] of this.map)if(v.expires<=now)this.map.delete(id);}
 private get(owner:string,id:string){this.sweep();const s=this.map.get(id);if(!s||s.owner!==owner)throw new SessionConflict("Session unavailable");return s;}
 assertTurn(owner:string,id:string,expectedRevision:number){const s=this.get(owner,id);if(s.revision!==expectedRevision)throw new SessionConflict("Stale revision");}
 put(owner:string,summary:TurnSummary,id?:string,expectedRevision?:number){
  this.sweep();const prev=id?this.get(owner,id):undefined;if(prev&&prev.revision!==expectedRevision)throw new SessionConflict("Stale revision");if(!prev&&this.map.size>=this.limit)throw new SessionConflict("Session capacity");
  const s:Session={id:prev?.id??randomUUID(),owner,expires:Date.now()+this.ttlMs,revision:(prev?.revision??0)+1,summary,questionState:emptyFollowUpState()};this.map.set(s.id,s);return this.output(s);
 }
 answer(owner:string,id:string,revision:number,answer:"yes"|"no"|"unknown"|"reset",activeVersion:string|null){
  const s=this.get(owner,id);if(s.revision!==revision)throw new SessionConflict("Stale revision");if(s.summary.knowledgeVersion!==activeVersion){this.map.delete(id);throw new SessionConflict("Knowledge changed");}
  if(answer==="reset"){s.questionState=resetFollowUp(s.questionState,s.questionState.revision);s.summary={status:"clarification",language:s.summary.language,mentions:[],message:"Synthetic exercise reset. Enter a new invented example.",knowledgeVersion:activeVersion,clarification:null};}
  else{if(s.summary.status!=="clarification"&&s.questionState.revision===0)throw new SessionConflict("No pending clarification");s.questionState=applyAnswer(questions,s.questionState,{questionId:"fixture-confirm-meaning",value:answer==="yes"?"fixture-yes":answer==="no"?"fixture-no":"unknown"},s.questionState.revision);const evaluated=selectFollowUp(questions,s.questionState,s.summary.language==="bn"?"bn":"en");s.summary={...s.summary,status:"clarification",clarification:null,message:answer==="yes"?"Synthetic interpretation acknowledged. No medical conclusion was made.":answer==="no"?"Synthetic interpretation rejected. Re-enter an invented example.":evaluated.unresolved.length?"Synthetic answer remains unknown; no inference made.":"No interpretation established."};}
  s.revision++;s.expires=Date.now()+this.ttlMs;return this.output(s);
 }
 feedback(owner:string,id:string,helpful:boolean){const s=this.get(owner,id);if(s.feedback!==undefined)throw new SessionConflict("Feedback already recorded");s.feedback=helpful;return true;}
 private output(s:Session){return {...s.summary,sessionId:s.id,revision:s.revision};}
}
export const clarification=(language:string):Clarification=>({id:"confirm-meaning",prompt:language==="bn"?"পরীক্ষামূলক শব্দের ব্যাখ্যা কি ঠিক হয়েছে? এটি চিকিৎসা মূল্যায়ন নয়।":"Does this synthetic word interpretation match your intention? This is not medical evaluation.",choices:["yes","no","unknown"]});
