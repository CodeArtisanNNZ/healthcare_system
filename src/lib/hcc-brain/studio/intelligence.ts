/** Authorized, isolated Brain Studio synthetic tools. No actual clinical rule execution. */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { MultilingualDevelopmentAnalyzer, type DevelopmentAnalysis } from "../language/development-analyzer";
import { multilingualSearchConfigSchema } from "../search/multilingual-search";
import type { KnowledgeSnapshot } from "../contracts/knowledge-provider";

const text = z.string().trim().min(1).max(500);
const uuid = z.string().uuid();
const ref = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/);
export const validateStudioSearchConfig = (input:unknown) => multilingualSearchConfigSchema.parse(input);
export const configRevisionSchema=z.object({id:uuid,createdAt:z.string().datetime(),config:multilingualSearchConfigSchema}).strict();
export const configHistorySchema=z.object({revisions:z.array(configRevisionSchema).max(20)}).strict();
export type ConfigHistory=z.infer<typeof configHistorySchema>;
export function appendSearchConfig(history:unknown, config:unknown):ConfigHistory{
  const previous=configHistorySchema.parse(history??{revisions:[]});
  return {revisions:[{id:randomUUID(),createdAt:new Date().toISOString(),config:validateStudioSearchConfig(config)},...previous.revisions].slice(0,20)};
}
export function selectStudioConfig(history:unknown,id?:string){
  const revisions=configHistorySchema.parse(history??{revisions:[]}).revisions;
  const selected=id?revisions.find(r=>r.id===uuid.parse(id)):revisions[0];
  if(id&&!selected)throw Error("Unknown configuration revision");
  return selected??{id:null,createdAt:null,config:validateStudioSearchConfig({})};
}
const assertionSchema=z.enum(["present","negated","unknown"]);
export const syntheticCaseInputSchema=z.object({
  name:z.string().trim().min(1).max(100),text,synthetic:z.literal(true),
  expectedIds:z.array(ref).max(20),
  expectedAssertions:z.record(ref,assertionSchema).default({}),
  expectedClarification:z.boolean().optional(),
}).strict().refine(x=>Object.keys(x.expectedAssertions).every(k=>x.expectedIds.includes(k)),"Assertions must reference expected mentions");
export const caseReviewSchema=z.object({caseId:uuid,status:z.enum(["open","reviewed","needs-work"]),note:z.string().trim().max(300).optional()}).strict();
const caseRecordSchema=z.object({
  id:uuid,name:z.string().min(1).max(100),text,synthetic:z.literal(true),expectedIds:z.array(ref).max(20),
  expectedAssertions:z.record(ref,assertionSchema),expectedClarification:z.boolean().optional(),
  reviewStatus:z.enum(["open","reviewed","needs-work"]),reviewNote:z.string().max(300).optional(),createdAt:z.string().datetime(),
}).strict();
export const caseHistorySchema=z.object({cases:z.array(caseRecordSchema).max(100)}).strict();
export type CaseHistory=z.infer<typeof caseHistorySchema>;
export type SyntheticCase=z.infer<typeof caseRecordSchema>;
export function appendSyntheticCase(history:unknown,input:unknown):CaseHistory{
  const previous=caseHistorySchema.parse(history??{cases:[]});
  if(previous.cases.length>=100)throw Error("Synthetic test case limit reached");
  const parsed=syntheticCaseInputSchema.parse(input);
  return {cases:[{...parsed,id:randomUUID(),reviewStatus:"open",createdAt:new Date().toISOString()},...previous.cases]};
}
export function reviewSyntheticCase(history:unknown,input:unknown):CaseHistory{
  const previous=caseHistorySchema.parse(history??{cases:[]});
  const review=caseReviewSchema.parse(input);
  if(!previous.cases.some(c=>c.id===review.caseId))throw Error("Unknown synthetic test case");
  return {cases:previous.cases.map(c=>c.id===review.caseId?{...c,reviewStatus:review.status,reviewNote:review.note}:c)};
}
const analyzeInputSchema=z.object({text,synthetic:z.literal(true)}).strict();
function createAnalyzer(snapshot:KnowledgeSnapshot,config:unknown){
  const audience=(snapshot.version.status==="draft"||snapshot.version.status==="in_review")?"isolated-synthetic-draft-development":"isolated-synthetic-development";
  return {audience,analyzer:new MultilingualDevelopmentAnalyzer(snapshot,validateStudioSearchConfig(config),audience)};
}
export function analyzeStudioSynthetic(snapshot:KnowledgeSnapshot,config:unknown,input:unknown):DevelopmentAnalysis{
  const parsed=analyzeInputSchema.parse(input);
  const {audience,analyzer}=createAnalyzer(snapshot,config);
  return analyzer.analyze({message:parsed.text,requestId:randomUUID()},audience);
}
export function compareStudioAnalyses(first:KnowledgeSnapshot,firstConfig:unknown,second:KnowledgeSnapshot,secondConfig:unknown,input:unknown){
  const a=analyzeStudioSynthetic(first,firstConfig,input),b=analyzeStudioSynthetic(second,secondConfig,input);
  const ids=(x:DevelopmentAnalysis)=>x.mentions.map(m=>m.symptomId);
  return {current:a,comparison:b,added:ids(a).filter(id=>!ids(b).includes(id)),removed:ids(b).filter(id=>!ids(a).includes(id)),
    clarificationChanged:a.clarificationRequired!==b.clarificationRequired};
}
export const batchInputSchema=z.object({synthetic:z.literal(true),caseIds:z.array(uuid).max(100).optional()}).strict();
const failureSchema=z.object({caseId:uuid,expectedIds:z.array(ref).max(20),actualIds:z.array(ref).max(50),issues:z.array(z.string().max(120)).max(60),ambiguous:z.boolean(),clarification:z.boolean()}).strict();
const ratio=z.number().min(0).max(1).nullable();
const batchResultSchema=z.object({id:uuid,createdAt:z.string().datetime(),versionId:uuid,contentHash:z.string().regex(/^[a-f0-9]{64}$/),configId:uuid.nullable(),cases:z.number().int().nonnegative(),passed:z.number().int().nonnegative(),failed:z.number().int().nonnegative(),ambiguous:z.number().int().nonnegative(),clarifications:z.number().int().nonnegative(),precision:ratio,recall:ratio,f1:ratio,assertionAccuracy:ratio,averageMs:z.number().nonnegative().nullable(),p95Ms:z.number().nonnegative().nullable(),failures:z.array(failureSchema).max(100),ambiguousCases:z.array(uuid).max(100),clinicalEvaluation:z.literal("not_performed")}).strict();
export const batchHistorySchema=z.object({runs:z.array(batchResultSchema).max(10)}).strict();
export type BatchResult=z.infer<typeof batchResultSchema>;
export function runStudioBatch(snapshot:KnowledgeSnapshot,config:unknown,configId:string|null,history:unknown,input:unknown):BatchResult{
 const parsed=batchInputSchema.parse(input);
 const all=caseHistorySchema.parse(history??{cases:[]}).cases;
 if(parsed.caseIds?.some(id=>!all.some(c=>c.id===id)))throw Error("Unknown synthetic case");
 const cases=parsed.caseIds?all.filter(c=>parsed.caseIds!.includes(c.id)):all;
 if(!cases.length)throw Error("Save at least one synthetic regression case first");
 const {audience,analyzer}=createAnalyzer(snapshot,config);
 const result:BatchResult={id:randomUUID(),createdAt:new Date().toISOString(),versionId:snapshot.version.id,contentHash:snapshot.version.contentHash,configId,
 cases:cases.length,passed:0,failed:0,ambiguous:0,clarifications:0,precision:null,recall:null,f1:null,assertionAccuracy:null,averageMs:null,p95Ms:null,failures:[],ambiguousCases:[],clinicalEvaluation:"not_performed"};
 let tp=0,fp=0,fn=0,assertions=0,correctAssertions=0;
 const latencies:number[]=[];
 for(const row of cases){
   const evaluation=analyzer.analyze({message:row.text,requestId:randomUUID()},audience);
   const actual=evaluation.mentions.filter(m=>!m.ambiguity&&!m.uncertain);
   const actualIds=actual.map(m=>m.symptomId);
   const remaining=[...actualIds];const issues:string[]=[];
   for(const id of row.expectedIds){const idx=remaining.indexOf(id);if(idx>=0){tp++;remaining.splice(idx,1);}else{fn++;issues.push("missing "+id);}}
   fp+=remaining.length;for(const id of remaining)issues.push("unexpected "+id);
   for(const [id,assertion] of Object.entries(row.expectedAssertions)){assertions++;if(actual.some(m=>m.symptomId===id&&m.assertion===assertion))correctAssertions++;else issues.push("assertion "+id);}
   if(row.expectedClarification!==undefined&&row.expectedClarification!==evaluation.clarificationRequired)issues.push("clarification mismatch");
   const ambiguous=evaluation.mentions.some(m=>m.ambiguity);
   if(ambiguous){result.ambiguous++;result.ambiguousCases.push(row.id);}
   if(evaluation.clarificationRequired)result.clarifications++;
   latencies.push(evaluation.explanation.elapsedMs);
   if(issues.length){result.failed++;result.failures.push({caseId:row.id,expectedIds:row.expectedIds,actualIds,issues,ambiguous,clarification:evaluation.clarificationRequired});}
   else result.passed++;
 }
 result.precision=tp+fp?tp/(tp+fp):null;result.recall=tp+fn?tp/(tp+fn):null;
 result.f1=result.precision===null||result.recall===null?null:result.precision+result.recall?2*result.precision*result.recall/(result.precision+result.recall):0;
 result.assertionAccuracy=assertions?correctAssertions/assertions:null;
 latencies.sort((a,b)=>a-b);result.averageMs=latencies.reduce((a,b)=>a+b,0)/latencies.length;result.p95Ms=latencies[Math.ceil(latencies.length*.95)-1];
 return batchResultSchema.parse(result);
}
export function appendStudioBatch(history:unknown,result:unknown){
 const previous=batchHistorySchema.parse(history??{runs:[]});return {runs:[batchResultSchema.parse(result),...previous.runs].slice(0,10)};
}

export const intelligenceOperations=["get-intelligence","save-search-config","playground","save-test-case","batch-test","compare-analysis","case-review"] as const;
type ArtifactKey="search-config"|"synthetic-cases"|"batch-results";
interface IntelligenceStore<A>{
 readArtifact(actor:A,key:ArtifactKey):Promise<unknown>;
 writeArtifact(actor:A,input:{expectedRevision:number;key:ArtifactKey;value:unknown}):Promise<unknown>;
 snapshot(actor:A,versionId:string):Promise<KnowledgeSnapshot>;
}
const revision=z.number().int().nonnegative();
const operations=z.discriminatedUnion("operation",[
 z.object({operation:z.literal("get-intelligence")}).strict(),
 z.object({operation:z.literal("save-search-config"),expectedRevision:revision,config:z.unknown()}).strict(),
 z.object({operation:z.literal("save-test-case"),expectedRevision:revision,case:z.unknown()}).strict(),
 z.object({operation:z.literal("case-review"),expectedRevision:revision,caseId:uuid,status:z.enum(["open","reviewed","needs-work"]),note:z.string().max(300).optional()}).strict(),
 z.object({operation:z.literal("playground"),versionId:uuid,configId:uuid.optional(),text,synthetic:z.literal(true)}).strict(),
 z.object({operation:z.literal("compare-analysis"),versionId:uuid,compareVersionId:uuid.optional(),configId:uuid.optional(),compareConfigId:uuid.optional(),text,synthetic:z.literal(true)}).strict(),
 z.object({operation:z.literal("batch-test"),versionId:uuid,expectedRevision:revision,configId:uuid.optional(),caseIds:z.array(uuid).max(100).optional(),synthetic:z.literal(true)}).strict()
]);
/** The enclosing API route must perform existing server-side admin/role authorization before calling. */
export async function handleIntelligenceOperation<A>(store:IntelligenceStore<A>,actor:A,input:unknown){
 if(process.env.NODE_ENV==="production")throw Error("Isolated Brain Studio intelligence disabled in production");
 const body=operations.parse(input);
 if(body.operation==="get-intelligence"){
   return {configs:configHistorySchema.parse(await store.readArtifact(actor,"search-config")??{revisions:[]}),
     cases:caseHistorySchema.parse(await store.readArtifact(actor,"synthetic-cases")??{cases:[]}),
     batches:batchHistorySchema.parse(await store.readArtifact(actor,"batch-results")??{runs:[]}),defaultConfig:validateStudioSearchConfig({})};
 }
 if(body.operation==="save-search-config"){
   const value=appendSearchConfig(await store.readArtifact(actor,"search-config"),body.config);
   await store.writeArtifact(actor,{key:"search-config",expectedRevision:body.expectedRevision,value});return value;
 }
 if(body.operation==="save-test-case"||body.operation==="case-review"){
   const history=await store.readArtifact(actor,"synthetic-cases");
   const value=body.operation==="save-test-case"?appendSyntheticCase(history,body.case):reviewSyntheticCase(history,{caseId:body.caseId,status:body.status,note:body.note});
   await store.writeArtifact(actor,{key:"synthetic-cases",expectedRevision:body.expectedRevision,value});return value;
 }
 const configurations=await store.readArtifact(actor,"search-config");
 const config=selectStudioConfig(configurations,body.configId);
 const snapshot=await store.snapshot(actor,body.versionId);
 if(body.operation==="playground")return analyzeStudioSynthetic(snapshot,config.config,{text:body.text,synthetic:true});
 if(body.operation==="compare-analysis"){
   const comparisonSnapshot=body.compareVersionId?await store.snapshot(actor,body.compareVersionId):snapshot;
   const comparisonConfig=selectStudioConfig(configurations,body.compareConfigId);
   return compareStudioAnalyses(snapshot,config.config,comparisonSnapshot,comparisonConfig.config,{text:body.text,synthetic:true});
 }
 const result=runStudioBatch(snapshot,config.config,config.id,await store.readArtifact(actor,"synthetic-cases"),{synthetic:true,caseIds:body.caseIds});
 const value=appendStudioBatch(await store.readArtifact(actor,"batch-results"),result);
 await store.writeArtifact(actor,{key:"batch-results",expectedRevision:body.expectedRevision,value});
 return result;
}
