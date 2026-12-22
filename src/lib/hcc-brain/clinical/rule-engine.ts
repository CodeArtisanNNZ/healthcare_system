/** Phase 6: restricted declarative *synthetic* rule evaluator.
 * No clinical activation, action execution, database mutation, or patient data.
 */
import {z} from "zod";

export type Truth="TRUE"|"FALSE"|"UNKNOWN";
const id=z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/);
const fieldSchemas={
 language:z.enum(["en","bn","banglish","mixed","unknown"]),
 subject:z.enum(["self","father","mother","sister","brother","other","multiple","unknown"]),
 population:z.enum(["synthetic-only","clinical-reserved","unknown"]),
 mentionCount:z.number().int().min(0).max(200),
 symptomIds:z.array(id).max(200),
 assertion:z.enum(["present","negated","unknown"]),
 temporal:z.enum(["current","previous","resolved","recurring","hypothetical","unknown"]),
 durationValue:z.number().finite().positive().max(1e9),
 durationUnit:z.enum(["seconds","minutes","hours","days","weeks","months","years","unknown"]),
 uncertainty:z.boolean(),
 fixtureFlag:z.boolean(),
 fixtureNumber:z.number().finite().min(-1e9).max(1e9),
 fixtureLabel:id,
} as const;
export const clinicalFactsSchema=z.object(fieldSchemas).strict().partial();
export type ClinicalFacts=z.infer<typeof clinicalFactsSchema>;
export const clinicalFieldSchema=z.enum(Object.keys(fieldSchemas) as [keyof typeof fieldSchemas,...(keyof typeof fieldSchemas)[]]);
export type ClinicalField=z.infer<typeof clinicalFieldSchema>;
type Value=string|number|boolean;
const valueSchema=z.union([z.string().min(1).max(80),z.number().finite().min(-1e9).max(1e9),z.boolean()]);
export type ClinicalCondition=
 {op:"AND"|"OR";conditions:ClinicalCondition[]}|{op:"NOT";condition:ClinicalCondition}|
 {op:"EXISTS";field:ClinicalField}|{op:"EQUALS"|"NOT_EQUALS"|"GREATER_THAN"|"LESS_THAN";field:ClinicalField;value:Value}|
 {op:"IN";field:ClinicalField;values:Value[]};
const numericFields=new Set<ClinicalField>(["mentionCount","durationValue","fixtureNumber"]);
const compatible=(field:ClinicalField,value:unknown)=>field==="symptomIds"?id.safeParse(value).success:fieldSchemas[field].safeParse(value).success;
const rawCondition:z.ZodType<ClinicalCondition>=z.lazy(()=>z.union([
 z.object({op:z.enum(["AND","OR"]),conditions:z.array(rawCondition).min(1).max(8)}).strict(),
 z.object({op:z.literal("NOT"),condition:rawCondition}).strict(),
 z.object({op:z.literal("EXISTS"),field:clinicalFieldSchema}).strict(),
 z.object({op:z.enum(["EQUALS","NOT_EQUALS","GREATER_THAN","LESS_THAN"]),field:clinicalFieldSchema,value:valueSchema}).strict().refine(c=>c.field!=="symptomIds"&&compatible(c.field,c.value)&&(!["GREATER_THAN","LESS_THAN"].includes(c.op)||numericFields.has(c.field))&&c.value!=="unknown","Operator/field/value type mismatch"),
 z.object({op:z.literal("IN"),field:clinicalFieldSchema,values:z.array(valueSchema).min(1).max(20)}).strict().refine(c=>c.values.every(v=>compatible(c.field,v)&&v!=="unknown"),"Operator/field/value type mismatch")
]));
/** Check plain JSON, depth, size and cyclic graphs before Zod recursion. No accessors. */
function bounded(value:unknown,maxNodes=1600,maxDepth=20):boolean{
 const seen=new Set<object>(),stack:[unknown,number][]=[[value,0]];let count=0;
 while(stack.length){const [v,d]=stack.pop()!;if(++count>maxNodes||d>maxDepth)return false;
  if(v===null||typeof v==="string"||typeof v==="boolean"||typeof v==="number")continue;
  if(typeof v!=="object")return false;
  if(seen.has(v))return false;seen.add(v);
  const proto=Object.getPrototypeOf(v);if(proto!==Object.prototype&&proto!==null&&proto!==Array.prototype)return false;
  for(const [k,p] of Object.entries(Object.getOwnPropertyDescriptors(v))){
   if(Array.isArray(v)&&k==="length")continue;
   if(!Object.hasOwn(p,"value")||k==="__proto__"||k==="constructor"||k==="prototype")return false;
   stack.push([p.value,d+1]);
  }
 }
 return true;
}
const boundedPreprocess=(value:unknown,ctx:z.RefinementCtx)=>{if(!bounded(value)){ctx.addIssue({code:"custom",message:"Non-JSON or over-limit rule"});return z.NEVER;}return value;};
export const phase6ConditionSchema=z.preprocess(boundedPreprocess,rawCondition);
const categorySchema=z.enum(["safety","clarification","clinical-support","specialty","general-information","admin-search"]);
const rawRule=z.object({
 id,name:z.string().trim().min(1).max(150),description:z.string().trim().min(1).max(500),category:categorySchema,
 scope:z.enum(["synthetic-nonclinical","clinical-reserved"]),knowledgeVersion:z.string().uuid(),version:z.number().int().positive().max(1e6),
 population:z.enum(["synthetic-only","clinical-reserved"]),requiredFields:z.array(clinicalFieldSchema).max(14).refine(v=>new Set(v).size===v.length),
 condition:rawCondition,exclusions:z.array(rawCondition).max(8),priority:z.number().int().min(0).max(10000),
 action:z.discriminatedUnion("kind",[
  z.object({kind:z.literal("record-fixture-marker"),markerId:id.refine(x=>x.startsWith("fixture-"),"Synthetic marker ID must begin fixture-")}).strict(),
  z.object({kind:z.enum(["care-category-reserved","safety-guidance-reserved","follow-up-reserved"]),referenceId:id}).strict(),
 ]),
 sourceReferences:z.array(z.object({sourceId:id,version:z.union([id,z.number().int().positive()]),verificationStatus:z.enum(["unreviewed","verified"]),status:z.enum(["active","withdrawn"])}).strict()).min(1).max(10),
 review:z.object({status:z.enum(["draft","approved","rejected","withdrawn"]),reviewerId:id.optional(),reviewedAt:z.string().datetime().optional(),reviewDueAt:z.string().datetime().optional()}).strict(),
 publicationStatus:z.enum(["draft","published","retired","withdrawn"]),
 testCaseIds:z.array(id).min(1).max(40).refine(v=>new Set(v).size===v.length),
}).strict().refine(r=>new Set(r.sourceReferences.map(s=>s.sourceId)).size===r.sourceReferences.length,"Duplicate source IDs");
export const phase6RuleSchema=z.preprocess(boundedPreprocess,rawRule);
export type ClinicalRuleDefinition=z.infer<typeof phase6RuleSchema>;
export type RuleCategory=ClinicalRuleDefinition["category"];
type ConditionEvidence={op:ClinicalCondition["op"];field?:ClinicalField;truth:Truth;reason:string;children?:ConditionEvidence[]};
type Result={truth:Truth;evidence:ConditionEvidence};
const isKnown=(v:unknown)=>v!==undefined&&v!==null&&v!=="unknown";
const negate=(t:Truth):Truth=>t==="TRUE"?"FALSE":t==="FALSE"?"TRUE":"UNKNOWN";
const and=(t:Truth[]):Truth=>t.includes("FALSE")?"FALSE":t.includes("UNKNOWN")?"UNKNOWN":"TRUE";
const or=(t:Truth[]):Truth=>t.includes("TRUE")?"TRUE":t.includes("UNKNOWN")?"UNKNOWN":"FALSE";
function evalNode(c:ClinicalCondition,f:ClinicalFacts):Result{
 if(c.op==="AND"||c.op==="OR"){
  const children=c.conditions.map(x=>evalNode(x,f));const truth=(c.op==="AND"?and:or)(children.map(x=>x.truth));return {truth,evidence:{op:c.op,truth,reason:"three-valued-logic",children:children.map(x=>x.evidence)}};
 }
 if(c.op==="NOT"){
  const child=evalNode(c.condition,f);const truth=negate(child.truth);return {truth,evidence:{op:c.op,truth,reason:"three-valued-logic",children:[child.evidence]}};
 }
 const field="field" in c?c.field:undefined;if(!field)throw Error("Malformed condition");
 const actual=f[field];
 if(!isKnown(actual))return {truth:"UNKNOWN",evidence:{op:c.op,field,truth:"UNKNOWN",reason:"field-unavailable"}};
 let match:boolean;
 switch(c.op){
  case "EXISTS":match=true;break;
  case "IN":match=Array.isArray(actual)?actual.some(a=>c.values.includes(a)):c.values.includes(actual as Value);break;
  case "EQUALS":match=actual===c.value;break;
  case "NOT_EQUALS":match=actual!==c.value;break;
  case "GREATER_THAN":match=typeof actual==="number"&&typeof c.value==="number"&&actual>c.value;break;
  case "LESS_THAN":match=typeof actual==="number"&&typeof c.value==="number"&&actual<c.value;break;
  default:throw Error("Malformed condition");
 }
 const truth=match?"TRUE":"FALSE";return {truth,evidence:{op:c.op,field,truth,reason:"typed-comparison"}};
}
export function evaluateCondition(condition:unknown,facts:unknown):Truth{
 try{const c=phase6ConditionSchema.parse(condition),f=clinicalFactsSchema.parse(facts);return evalNode(c,f).truth;}catch{return "UNKNOWN";}
}
export type RuleTrace={id:string;version:number;category:RuleCategory;priority:number;truth:Truth;reason:string;evidence:ConditionEvidence[]};
export type RuleEvaluation={status:"markers-only"|"uncertain"|"unavailable";evaluations:RuleTrace[];markers:string[];conflicts:string[];executionPermitted:false;safetyInterrupted:boolean};
export type RuleEvaluationRequest={rules:unknown[];facts:ClinicalFacts;knowledgeVersion:string;now?:string;audience:string;stage?:"safety"|"non-safety"|"all";signal?:AbortSignal};
const fail=(status:RuleEvaluation["status"],conflicts:string[]=[],evaluations:RuleTrace[]=[],safetyInterrupted=true):RuleEvaluation=>({status,evaluations,markers:[],conflicts,executionPermitted:false,safetyInterrupted});
const categoryRank:Record<RuleCategory,number>={safety:6,clarification:5,"clinical-support":4,specialty:3,"general-information":2,"admin-search":1};
function metadataAllowed(rule:ClinicalRuleDefinition,knowledgeVersion:string,now:number):boolean{
 return rule.scope==="synthetic-nonclinical"&&rule.population==="synthetic-only"&&rule.knowledgeVersion===knowledgeVersion&&
 rule.action.kind==="record-fixture-marker"&&rule.review.status==="draft"&&!rule.review.reviewerId&&!rule.review.reviewedAt&&
 (!rule.review.reviewDueAt||Date.parse(rule.review.reviewDueAt)>now)&&rule.publicationStatus==="draft"&&
 rule.sourceReferences.every(s=>s.status==="active"&&s.verificationStatus==="unreviewed");
}
export function evaluateClinicalRules(request:RuleEvaluationRequest):RuleEvaluation{
 try{
  if(process.env.NODE_ENV==="production"||request.audience!=="isolated-synthetic-development")return fail("unavailable",["development-access-disabled"]);
  request.signal?.throwIfAborted();
  const version=z.string().uuid().parse(request.knowledgeVersion),facts=clinicalFactsSchema.parse(request.facts);
  const stage=z.enum(["safety","non-safety","all"]).parse(request.stage??"all");
  const now=request.now?Date.parse(z.string().datetime().parse(request.now)):Date.now();
  if(!Array.isArray(request.rules)||request.rules.length>100||!Number.isFinite(now))return fail("unavailable",["rule-batch-limit"]);
  if(!request.rules.length)return fail("unavailable",["empty-rule-set"]);
  const rules=request.rules.map(r=>phase6RuleSchema.parse(r));
  if(new Set(rules.map(r=>r.id)).size!==rules.length)return fail("unavailable",["duplicate-rule-id"]);
  if(rules.some(r=>!metadataAllowed(r,version,now)))return fail("unavailable",["rule-metadata-ineligible"]);
  if(!rules.some(r=>r.category==="safety"))return fail("unavailable",["safety-rule-set-empty"]);
  if(facts.population!=="synthetic-only")return fail("uncertain",["unsupported-or-unconfirmed-population"]);
  const traces:RuleTrace[]=[];
  let interrupted=false;
  const doGroup=(group:ClinicalRuleDefinition[])=>{
   const hits:{rule:ClinicalRuleDefinition;marker:string}[]=[];
   let hasUnknown=false;
   for(const rule of group){request.signal?.throwIfAborted();
    const missing=rule.requiredFields.some(x=>!isKnown(facts[x]));
    const exclusionResults=rule.exclusions.map(x=>evalNode(x,facts));
    const condition=evalNode(rule.condition,facts);
    const excluded=or(exclusionResults.map(x=>x.truth));
    const truth:Truth=excluded==="TRUE"?"FALSE":missing||excluded==="UNKNOWN"?"UNKNOWN":condition.truth;
    const reason=excluded==="TRUE"?"excluded":missing?"required-information-missing":excluded==="UNKNOWN"?"exclusion-uncertain":truth==="UNKNOWN"?"condition-uncertain":"condition-evaluated";
    traces.push({id:rule.id,version:rule.version,category:rule.category,priority:rule.priority,truth,reason,evidence:[condition.evidence,...exclusionResults.map(x=>x.evidence)]});
    if(truth==="UNKNOWN")hasUnknown=true;
    if(truth==="TRUE"&&rule.action.kind==="record-fixture-marker")hits.push({rule,marker:rule.action.markerId});
   }
   if(hasUnknown)return {status:"uncertain" as const,markers:[],conflicts:["rule-condition-uncertain"]};
   if(!hits.length)return {status:"markers-only" as const,markers:[],conflicts:[]};
   const sorted=hits.sort((a,b)=>categoryRank[b.rule.category]-categoryRank[a.rule.category]||b.rule.priority-a.rule.priority||a.rule.id.localeCompare(b.rule.id));
   const highest=sorted[0],tied=sorted.filter(x=>categoryRank[x.rule.category]===categoryRank[highest.rule.category]&&x.rule.priority===highest.rule.priority);
   const markers=[...new Set(tied.map(x=>x.marker))];
   if(markers.length>1)return {status:"uncertain" as const,markers:[],conflicts:tied.map(x=>x.rule.id)};
   return {status:"markers-only" as const,markers,conflicts:[]};
  };
  if(stage!=="non-safety"){
   const group=rules.filter(r=>r.category==="safety");
   const safety=doGroup(group);
   interrupted=safety.status!=="markers-only"||safety.markers.length>0;
   if(stage==="safety"||interrupted)return {...safety,evaluations:traces,executionPermitted:false,safetyInterrupted:interrupted};
  }else{
   // A non-safety request may not bypass the synthetic safety gate.
   const pre=doGroup(rules.filter(r=>r.category==="safety"));
   interrupted=pre.status!=="markers-only"||pre.markers.length>0;
   if(interrupted)return {...pre,evaluations:traces,executionPermitted:false,safetyInterrupted:true};
  }
  const routine=doGroup(rules.filter(r=>r.category!=="safety"));
  return {...routine,evaluations:traces,executionPermitted:false,safetyInterrupted:interrupted};
 }catch{return fail("unavailable",["rule-or-fact-validation-failed"]);}
}

