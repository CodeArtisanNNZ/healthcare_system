/** Independent safety gate for synthetic rule evaluation. Clinical release is disabled. */
import { evaluateClinicalRules,type ClinicalFacts,type RuleEvaluation } from "./rule-engine";
export type ClinicalSafetyState="synthetic-check-complete"|"synthetic-interrupted"|"blocked-unavailable"|"blocked-uncertain";
export type ClinicalSafetyDecision={state:ClinicalSafetyState;syntheticRoutinePermitted:boolean;recommendationsPermitted:false;clinicalEvaluation:"not_performed";clinicalClearance:false;reason:string;ruleEvaluation?:RuleEvaluation};
export const unavailableSafety=(reason:string):ClinicalSafetyDecision=>({state:"blocked-unavailable",syntheticRoutinePermitted:false,recommendationsPermitted:false,clinicalEvaluation:"not_performed",clinicalClearance:false,reason});
export function evaluateDevelopmentSafety(args:{rules:unknown[];facts:ClinicalFacts;knowledgeVersion:string;audience:string;signal?:AbortSignal;fail?:boolean}):ClinicalSafetyDecision{
 try{
  if(process.env.NODE_ENV==="production"||args.audience!=="isolated-synthetic-development"||args.fail)return unavailableSafety("safety-unavailable");
  args.signal?.throwIfAborted();
  const result=evaluateClinicalRules({rules:args.rules,facts:args.facts,knowledgeVersion:args.knowledgeVersion,audience:args.audience,signal:args.signal,stage:"safety"});
  const common={recommendationsPermitted:false as const,clinicalEvaluation:"not_performed" as const,clinicalClearance:false as const,ruleEvaluation:result};
  if(result.status==="unavailable"||!result.evaluations.length)return {...common,state:"blocked-unavailable",syntheticRoutinePermitted:false,reason:"missing-or-ineligible-safety-evaluation"};
  if(result.status==="uncertain")return {...common,state:"blocked-uncertain",syntheticRoutinePermitted:false,reason:"uncertain-or-conflicting-safety-evidence"};
  if(result.safetyInterrupted||result.markers.length)return {...common,state:"synthetic-interrupted",syntheticRoutinePermitted:false,reason:"synthetic-safety-interruption"};
  if(args.facts.uncertainty===true)return {...common,state:"blocked-uncertain",syntheticRoutinePermitted:false,reason:"unresolved-language-evidence"};
  return {...common,state:"synthetic-check-complete",syntheticRoutinePermitted:true,reason:"synthetic-fixture-check-only-not-clearance"};
 }catch{return unavailableSafety("safety-unavailable");}
}
