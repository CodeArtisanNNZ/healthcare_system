import {randomUUID} from "node:crypto";
import {performance} from "node:perf_hooks";
import {z} from "zod";
import {MultilingualDevelopmentAnalyzer} from "../language/development-analyzer";
import type {KnowledgeSnapshot} from "../contracts/knowledge-provider";
import {validateClinicalContext} from "../clinical/context-validation";
import {searchStagingServices} from "./service-adapters";
import type {StagingActor,StagingFlags} from "./policy";
import {Sessions,SessionConflict,clarification,type TurnSummary} from "./session";
export type ReleasePort={pinActive(actor:StagingActor,signal?:AbortSignal):Promise<KnowledgeSnapshot|null>;list(actor:StagingActor):Promise<{activeVersionId:string|null}>};
const input=z.object({text:z.string().trim().min(1).max(500),synthetic:z.literal(true),sessionId:z.string().uuid().optional(),expectedRevision:z.number().int().positive().optional(),simulation:z.enum(["none","provider-failure","timeout"]).default("none")}).strict().refine(p=>!!p.sessionId===(p.expectedRevision!==undefined),"Session revision required");
export const requestSchemas={
 analyze:input,"follow-up":z.object({sessionId:z.string().uuid(),expectedRevision:z.number().int().positive(),answer:z.enum(["yes","no","unknown","reset"]),synthetic:z.literal(true)}).strict(),
 search:z.object({text:z.string().trim().min(1).max(500),synthetic:z.literal(true)}).strict(),
 status:z.object({synthetic:z.literal(true)}).strict(),feedback:z.object({sessionId:z.string().uuid(),helpful:z.boolean(),synthetic:z.literal(true)}).strict()
};
export class RateLimitError extends Error{constructor(){super("Staging request limit");this.name="RateLimitError";}}
export class StagingController{
 private sessions=new Sessions();private limits=new Map<string,{count:number;until:number}>();private cached:{key:string;analyzer:MultilingualDevelopmentAnalyzer}|null=null;
 private stats={requests:0,errors:0,timeouts:0,releaseRequests:0,unavailable:0,clarifications:0,feedbackPositive:0,feedbackNegative:0,cacheHits:0,cacheMisses:0,totalMs:0,maxMs:0,metadataOnly:true as const};private samples:number[]=[];
 constructor(private release:ReleasePort,readonly flags:StagingFlags,private timeoutMs=1000){}
 private gate(actor:StagingActor){if(!this.flags.integration||process.env.NODE_ENV==="production")throw Error("Isolated staging disabled");const now=Date.now();for(const [id,r] of this.limits)if(now>=r.until)this.limits.delete(id);const old=this.limits.get(actor.id);if(old&&old.count>=60)throw new RateLimitError();this.limits.set(actor.id,{count:(old?.count??0)+1,until:old?.until??now+60_000});}
 private async bounded<T>(fn:(signal:AbortSignal)=>Promise<T>):Promise<T>{const ac=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined;try{return await Promise.race([fn(ac.signal),new Promise<T>((_,reject)=>{timer=setTimeout(()=>{this.stats.timeouts++;ac.abort();reject(Error("staging timeout"));},this.timeoutMs);})]);}finally{clearTimeout(timer);}}
 private async snapshot(actor:StagingActor,simulation:string){if(simulation==="provider-failure")throw Error("simulated failure");return this.bounded(signal=>simulation==="timeout"?new Promise<never>((_,reject)=>signal.addEventListener("abort",()=>reject(Error("timeout")),{once:true})):this.release.pinActive(actor,signal));}

 private seal(){return {requestId:randomUUID(),clinicalEvaluation:"not_performed" as const,recommendationsPermitted:false as const,emergencyPath:"/emergency" as const};}
 /** The authenticated server consumes exactly one quota per mutation, before DB writes. */
 reserveRelease(actor:StagingActor){this.gate(actor);this.stats.releaseRequests++;}
 releaseStatus(actor:StagingActor,release:{activeVersionId:string|null}){
  if(this.cached&&!this.cached.key.startsWith((release.activeVersionId??"")+":"))this.cached=null;
  const ordered=[...this.samples].sort((a,b)=>a-b),quantile=(q:number)=>ordered.length?ordered[Math.ceil(q*ordered.length)-1]:0;
  return {...this.seal(),activeVersionId:release.activeVersionId,release,actorRole:actor.role,flags:this.flags,clinicalActivation:"disabled",metrics:{...this.stats,averageMs:ordered.length?ordered.reduce((a,b)=>a+b,0)/ordered.length:0,medianMs:quantile(.5),p95Ms:quantile(.95),p99Ms:quantile(.99),sampleCount:ordered.length},cache:{index:this.cached?"loaded":"empty"}};
 }
 async handle(actor:StagingActor,operation:keyof typeof requestSchemas,body:unknown){
  this.gate(actor);const requestId=randomUUID(),start=performance.now();this.stats.requests++;
  const seal={requestId,clinicalEvaluation:"not_performed" as const,recommendationsPermitted:false as const,emergencyPath:"/emergency" as const};
  try{
   if(operation==="status"){requestSchemas.status.parse(body);return this.releaseStatus(actor,await this.bounded(()=>this.release.list(actor)));}
   if(operation==="feedback"){const p=requestSchemas.feedback.parse(body);this.sessions.feedback(actor.id,p.sessionId,p.helpful);if(p.helpful)this.stats.feedbackPositive++;else this.stats.feedbackNegative++;return {...seal,accepted:true};}
   if(operation==="search"){const p=requestSchemas.search.parse(body);return {...seal,directory:await this.bounded(signal=>searchStagingServices(p.text,signal))};}
   if(operation==="follow-up"){const p=requestSchemas["follow-up"].parse(body);let active;try{active=await this.snapshot(actor,"none");}catch{throw new SessionConflict("Knowledge unavailable");}return {...seal,...this.sessions.answer(actor.id,p.sessionId,p.expectedRevision,p.answer,active?.version.id??null),directory:null};}
   const p=requestSchemas.analyze.parse(body);if(p.sessionId)this.sessions.assertTurn(actor.id,p.sessionId,p.expectedRevision!);let directory:Awaited<ReturnType<typeof searchStagingServices>>|null=null;try{directory=await this.bounded(signal=>searchStagingServices(p.text,signal));}catch{}
   let summary:TurnSummary={status:"unavailable",language:"unknown",mentions:[],clarification:null,knowledgeVersion:null,message:"Synthetic language knowledge unavailable. Explicit directory information remains separate."};
   try{
    if(!this.flags.knowledge||!this.flags.multilingual)throw Error("flags disabled");const snapshot=await this.snapshot(actor,p.simulation);if(!snapshot||snapshot.version.status!=="published"||snapshot.rules.length||snapshot.specialtyMappings.length)throw Error("knowledge unavailable");
    const key=snapshot.version.id+":"+snapshot.version.contentHash+":"+this.flags.fuzzy;if(!this.cached||this.cached.key!==key){this.cached={key,analyzer:new MultilingualDevelopmentAnalyzer(snapshot,{fuzzy:this.flags.fuzzy,timeoutMs:Math.min(250,this.timeoutMs)},"isolated-synthetic-development")};this.stats.cacheMisses++;}else this.stats.cacheHits++;
    const a=this.cached.analyzer.analyze({message:p.text,requestId},"isolated-synthetic-development");const context=validateClinicalContext(a);const uncertain=a.clarificationRequired||context.unresolved||context.unsupported||context.conflict;
    summary={status:uncertain?"clarification":"recognized",language:a.language,knowledgeVersion:a.knowledgeVersion,mentions:a.mentions.map(m=>({id:m.symptomId,name:m.canonicalName,assertion:m.assertion,temporal:m.temporal,subject:m.subject,uncertain:m.uncertain||m.ambiguity,alternatives:m.ambiguity?m.candidates.map(c=>c.canonicalName):[],...(m.duration?{duration:{kind:m.duration.kind,value:m.duration.value,unit:m.duration.unit}}:{}),...(m.currentAssertion?{currentAssertion:m.currentAssertion}:{})})),clarification:uncertain?clarification(a.language):null,message:uncertain?"Synthetic wording is uncertain. Clarify or try an invented example. No medical interpretation.":"Synthetic vocabulary recognized. This is text matching, not a medical evaluation."};
   }catch{this.stats.unavailable++;}
   if(directory&&directory.status==="recognized")summary={...summary,status:"directory",clarification:null,message:"Explicit synthetic directory lookup. No booking, treatment or patient recommendation."};if(summary.status==="clarification")this.stats.clarifications++;
   return {...seal,...this.sessions.put(actor.id,summary,p.sessionId,p.expectedRevision),directory:directory?.status==="unknown"?null:directory};
  }catch(e){this.stats.errors++;throw e;}finally{const ms=performance.now()-start;this.stats.totalMs+=ms;this.stats.maxMs=Math.max(this.stats.maxMs,ms);this.samples.push(ms);if(this.samples.length>256)this.samples.shift();}
 }
}
