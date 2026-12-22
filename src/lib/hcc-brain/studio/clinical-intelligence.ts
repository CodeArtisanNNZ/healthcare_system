/** Isolated synthetic clinical Studio workflow; no patient data or real clinical approval. */
import {randomUUID} from "node:crypto";
import {z} from "zod";
import {phase6RuleSchema,type ClinicalRuleDefinition,type ClinicalFacts} from "../clinical/rule-engine";
import {applyAnswer,emptyFollowUpState,followUpStateSchema,answerSchema,type SyntheticQuestion} from "../clinical/follow-up";
import {runClinicalDevelopment} from "../clinical/development-pipeline";
import {analyzeStudioSynthetic,selectStudioConfig} from "./intelligence";
import {type StudioStore,type StudioActor,StudioForbidden} from "./store";

const uuid=z.string().uuid();
const limited=z.string().trim().min(1).max(500);
const revision=z.number().int().nonnegative();
const draftRecordSchema=z.object({rule:phase6RuleSchema,authorId:z.string().min(1).max(128),createdAt:z.string().datetime(),submittedAt:z.string().datetime().optional()}).strict();
const draftsSchema=z.array(draftRecordSchema).max(100);
const reviewRecordSchema=z.object({id:uuid,ruleId:z.string().max(80),ruleVersion:z.number().int().positive(),knowledgeVersion:uuid,reviewerId:z.string().min(1).max(128),note:z.string().trim().min(1).max(300),decision:z.literal("changes-requested"),at:z.string().datetime()}).strict();
const reviewSchema=z.array(reviewRecordSchema).max(100);
const factInput=z.object({fixtureFlag:z.boolean().optional(),fixtureNumber:z.number().finite().min(-1000).max(1000).optional(),fixtureLabel:z.enum(["alpha","beta","gamma","fixture-normal","fixture-safety-trigger"]).optional()}).strict();
const simulationSchema=z.enum(["none","safety-failure","provider-failure","timeout","withdrawn","expired","corrupt","missing-template","invalid-translation"]);
const caseInput=z.object({name:z.string().trim().min(1).max(100),facts:factInput,text:limited.optional(),synthetic:z.literal(true),expected:z.array(z.object({ruleId:z.string().max(80),truth:z.enum(["TRUE","FALSE","UNKNOWN"])}).strict()).max(20)}).strict();
const casesSchema=z.array(z.object({id:uuid,knowledgeVersion:uuid,createdAt:z.string().datetime(),input:caseInput,replacesCaseId:uuid.optional(),result:z.object({status:z.string().max(60),comparison:z.array(z.object({ruleId:z.string().max(80),expected:z.enum(["TRUE","FALSE","UNKNOWN"]),actual:z.enum(["TRUE","FALSE","UNKNOWN","NOT_EVALUATED"]),passed:z.boolean()}).strict())}).strict().optional()}).strict()).max(100);
const operationSchema=z.discriminatedUnion("operation",[
 z.object({operation:z.literal("get-clinical-studio"),versionId:uuid}).strict(),
 z.object({operation:z.literal("save-clinical-draft"),versionId:uuid,expectedRevision:revision,rule:phase6RuleSchema}).strict(),
 z.object({operation:z.literal("submit-clinical-review"),versionId:uuid,expectedRevision:revision,ruleId:z.string().max(80),ruleVersion:z.number().int().positive()}).strict(),
 z.object({operation:z.literal("request-clinical-changes"),versionId:uuid,expectedRevision:revision,ruleId:z.string().max(80),ruleVersion:z.number().int().positive(),note:z.string().trim().min(1).max(300)}).strict(),
 z.object({operation:z.literal("evaluate-clinical-synthetic"),versionId:uuid,synthetic:z.literal(true),facts:factInput,text:limited.optional(),withQuestion:z.boolean().optional(),simulation:simulationSchema.optional()}).strict(),
 z.object({operation:z.literal("answer-clinical-synthetic"),versionId:uuid,synthetic:z.literal(true),facts:factInput,text:limited.optional(),conversation:followUpStateSchema,conversationKnowledgeVersion:uuid,answer:answerSchema,expectedConversationRevision:revision}).strict(),
 z.object({operation:z.literal("retest-clinical-corrected-answer"),versionId:uuid,expectedRevision:revision,case:caseInput,caseId:uuid.optional()}).strict(),
]);
export const clinicalStudioOperations=["get-clinical-studio","save-clinical-draft","submit-clinical-review","request-clinical-changes","evaluate-clinical-synthetic","answer-clinical-synthetic","retest-clinical-corrected-answer"] as const;
const isEditor=(actor:StudioActor)=>actor.role==="editor"||actor.role==="administrator";
function assertSyntheticRule(rule:ClinicalRuleDefinition,versionId:string,sourceIds:Set<string>,caseIds:Set<string>){
 if(rule.knowledgeVersion!==versionId||rule.scope!=="synthetic-nonclinical"||rule.population!=="synthetic-only"||rule.action.kind!=="record-fixture-marker"||rule.review.status!=="draft"||rule.publicationStatus!=="draft")throw Error("Only synthetic draft markers may be saved");
 if(rule.sourceReferences.some(s=>!sourceIds.has(s.sourceId)||s.verificationStatus!=="unreviewed"||s.status!=="active"))throw Error("Unreviewed source must belong to this isolated knowledge version");
 if(rule.testCaseIds.some(id=>!caseIds.has(id)))throw Error("Synthetic test case unavailable");
}
export async function handleClinicalStudioOperation(store:StudioStore,actor:StudioActor,body:unknown){
 const args=operationSchema.parse(body);
 const state=await store.read(actor,args.versionId);
 const selected=state.versions.find(v=>v.id===args.versionId);
 if(!selected)throw Error("Knowledge version unavailable");
 const drafts=draftsSchema.parse(await store.readArtifact(actor,"clinical-rule-drafts")??[]);
 const reviews=reviewSchema.parse(await store.readArtifact(actor,"clinical-review-events")??[]);
 const cases=casesSchema.parse(await store.readArtifact(actor,"clinical-synthetic-cases")??[]);
 const current=drafts.filter(d=>d.rule.knowledgeVersion===args.versionId);
 const latest=current.filter(d=>!current.some(other=>other.rule.id===d.rule.id&&other.rule.version>d.rule.version));
 const hereReviews=reviews.filter(r=>r.knowledgeVersion===args.versionId);
 const hereCases=cases.filter(c=>c.knowledgeVersion===args.versionId);
 if(args.operation==="get-clinical-studio")return {drafts:current,reviews:hereReviews,cases:hereCases,sourceIds:state.records.knowledge_sources.filter(s=>s.verification_status==="unreviewed").map(s=>({id:String(s.id),title:String(s.title)})),clinicalActivation:"disabled"};
 const neutralQuestions:SyntheticQuestion[]=[{id:"fixture-flag-question",field:"fixture-flag",priority:100,required:true,choices:["fixture-yes","fixture-no","unknown","refused"],dependencies:[],sourceId:"fixture-original-development",language:"en"},{id:"fixture-label-question",field:"fixture-label",priority:50,required:false,choices:["fixture-a","fixture-b","unknown","refused"],dependencies:[{questionId:"fixture-flag-question",equals:"fixture-yes"}],sourceId:"fixture-original-development",language:"en"}];
 async function evaluate(facts:z.infer<typeof factInput>,text?:string,withQuestion=false,conversation=emptyFollowUpState(),simulation:z.infer<typeof simulationSchema>="none"){
  const activeSources=new Set(state.records.knowledge_sources.filter(s=>s.verification_status==="unreviewed").map(s=>String(s.id)));
  if(latest.some(d=>d.rule.sourceReferences.some(r=>!activeSources.has(r.sourceId))))simulation="withdrawn";
  const snapshot=await store.snapshot(actor,args.versionId);
  const config=selectStudioConfig(await store.readArtifact(actor,"search-config")).config;
  const analysis=text?analyzeStudioSynthetic(snapshot,config,{text,synthetic:true}):undefined;
  return await runClinicalDevelopment({requestId:randomUUID(),knowledgeVersion:args.versionId,rules:latest.map(d=>d.rule),facts:{...facts,population:"synthetic-only"} as ClinicalFacts,simulation,...(analysis?{analysis}:{}),...(withQuestion?{questions:neutralQuestions,conversation,...(conversation.revision>0?{conversationKnowledgeVersion:args.versionId}:{})}:{})},"isolated-synthetic-development");
 }
 if(args.operation==="evaluate-clinical-synthetic")return evaluate(args.facts,args.text,args.withQuestion,emptyFollowUpState(),args.simulation);
 if(args.operation==="answer-clinical-synthetic"){if(args.conversationKnowledgeVersion!==args.versionId)throw Error("Follow-up state belongs to another knowledge version");const updated=applyAnswer(neutralQuestions,args.conversation,args.answer,args.expectedConversationRevision);return evaluate(args.facts,args.text,true,updated);}
 if(args.operation==="request-clinical-changes"){
  if(actor.role!=="reviewer")throw new StudioForbidden();
  const item=current.find(d=>d.rule.id===args.ruleId&&d.rule.version===args.ruleVersion);
  if(!item?.submittedAt||item.authorId===actor.id)throw new StudioForbidden();
  if(hereReviews.some(r=>r.ruleId===args.ruleId&&r.ruleVersion===args.ruleVersion))throw Error("This revision already has an editorial review");
  if(reviews.length>=100)throw Error("Review history limit");
  const review={id:randomUUID(),ruleId:args.ruleId,ruleVersion:args.ruleVersion,knowledgeVersion:args.versionId,reviewerId:actor.id,note:args.note,decision:"changes-requested" as const,at:new Date().toISOString()};
  return {revision:await store.writeArtifact(actor,{key:"clinical-review-events",expectedRevision:args.expectedRevision,value:[...reviews,review]}),review};
 }
 if(!isEditor(actor))throw new StudioForbidden();
 if(selected.status!=="draft")throw Error("Only isolated draft knowledge versions are editable");
 if(args.operation==="save-clinical-draft"){
  assertSyntheticRule(args.rule,args.versionId,new Set(state.records.knowledge_sources.filter(s=>s.verification_status==="unreviewed").map(s=>String(s.id))),new Set(hereCases.map(c=>c.id)));
  const previous=latest.find(d=>d.rule.id===args.rule.id);
  const expectedVersion=previous?previous.rule.version+1:1;
  if(args.rule.version!==expectedVersion||drafts.length>=100)throw Error("Invalid new rule revision or history limit");
  const record={rule:args.rule,authorId:actor.id,createdAt:new Date().toISOString()};
  return {revision:await store.writeArtifact(actor,{key:"clinical-rule-drafts",expectedRevision:args.expectedRevision,value:[...drafts,record]}),record};
 }
 if(args.operation==="submit-clinical-review"){
  const item=latest.find(d=>d.rule.id===args.ruleId&&d.rule.version===args.ruleVersion);
  if(!item||item.submittedAt)throw Error("Latest unsubmitted rule revision required");
  const submitted={...item,submittedAt:new Date().toISOString()};
  return {revision:await store.writeArtifact(actor,{key:"clinical-rule-drafts",expectedRevision:args.expectedRevision,value:drafts.map(d=>d===item?submitted:d)}),record:submitted};
 }
 if(args.operation==="retest-clinical-corrected-answer"){
  if(cases.length>=100)throw Error("Synthetic case history limit");
  if(args.caseId&&!hereCases.some(c=>c.id===args.caseId))throw Error("Synthetic case unavailable");
  if(args.case.expected.some(e=>!latest.some(d=>d.rule.id===e.ruleId)))throw Error("Expected rule unavailable");
  const output=await evaluate(args.case.facts,args.case.text);
  const traces=[...(output.safety.ruleEvaluation?.evaluations??[]),...(output.evaluation?.evaluations??[])];
  const comparison=args.case.expected.map(e=>{const actual=traces.find(t=>t.id===e.ruleId)?.truth??"NOT_EVALUATED" as const;return {ruleId:e.ruleId,expected:e.truth,actual,passed:actual===e.truth};});
  const record={id:randomUUID(),knowledgeVersion:args.versionId,createdAt:new Date().toISOString(),input:args.case,...(args.caseId?{replacesCaseId:args.caseId}:{}),result:{status:output.status,comparison}};
  const rev=await store.writeArtifact(actor,{key:"clinical-synthetic-cases",expectedRevision:args.expectedRevision,value:[...cases,record]});
  return {revision:rev,record,output:{...output,regressionComparison:comparison}};
 }
 throw Error("Unsupported operation");
}
