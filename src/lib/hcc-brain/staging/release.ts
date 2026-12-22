/** Local technical staging: no production DB or clinical activation. */
import {PGlite} from "@electric-sql/pglite";
import {readFile,mkdir} from "node:fs/promises";
import {isAbsolute,resolve} from "node:path";
import {randomUUID} from "node:crypto";
import {z} from "zod";
import {tables,emptyBundle,type Table,type KnowledgeBundle,exportKnowledge,importDraftKnowledge,dryRunKnowledge} from "../knowledge/database/import-export";
import {developmentVocabulary} from "../knowledge/database/development-vocabulary";
import {DatabaseKnowledgeProvider,computeDraftProjectionHash} from "../knowledge/database-provider";
import type {KnowledgeSnapshot} from "../contracts/knowledge-provider";
import type {StudioRecords} from "../studio/store";
import {makeLocalBackup} from "../recovery/backup";

export const stagingPrincipalsSchema=z.object({editorId:z.string().min(1).max(128),reviewerId:z.string().min(1).max(128),publisherId:z.string().min(1).max(128),readerId:z.string().min(1).max(128)}).strict().refine(p=>new Set(Object.values(p)).size===4,"Distinct staging identities required");
export type StagingPrincipals=z.infer<typeof stagingPrincipalsSchema>;
export const stagingActorSchema=z.object({id:z.string().min(1).max(128),role:z.enum(["editor","reviewer","publisher","reader"])}).strict();
export type StagingActor=z.infer<typeof stagingActorSchema>;
export type StagingVersion={id:string;status:string;scope:string;description:string;replaces_version_id:string|null;content_hash:string|null;created_at:string;approved_at:string|null;published_at:string|null};
export type StagingState={versions:StagingVersion[];activeVersionId:string|null;audit:{actor:string;action:string;version_id:string;created_at:string}[];cache:{hits:number;misses:number;versionId:string|null;providerQueries:number;lastPinMs:number|null}};
const roles={editor:"brain_editor",reviewer:"brain_clinician",publisher:"brain_publisher",reader:"brain_reader"} as const;
const native={editor:"staging_editor",reviewer:"staging_reviewer",publisher:"staging_publisher",reader:"staging_reader"} as const;
const requireDevelopment=()=>{if(process.env.NODE_ENV==="production")throw Error("Technical staging disabled in production");};
const allowTables=["knowledge_sources","symptoms","aliases","language_expressions","medical_terminology","symptom_relationships","symptom_term_links"] as const satisfies readonly Table[];
const allowSet=new Set<Table>(allowTables);
const keys=Object.keys(tables) as Table[];
const asJSON=<T>(v:T):T=>JSON.parse(JSON.stringify(v)) as T;
const uuid=z.string().uuid();
export class StagingForbidden extends Error {constructor(){super("Unauthorized staging operation");this.name="StagingForbidden";}}

/** Explicit lexical projection, not a draft relabeled as published. */
export function bundleFromStudioRecords(records:StudioRecords):{bundle:KnowledgeBundle;excluded:Record<string,number>}{
 const bundle=emptyBundle();const excluded:Record<string,number>={};
 const symptomIds=new Set(records.symptoms.filter(r=>r.status!=="retired").map(r=>r.id));
 const terms=new Set(records.medical_terminology.map(r=>r.id));
 const keep=(table:Table,r:Record<string,unknown>)=>{
  if(table==="symptoms")return symptomIds.has(r.id);
  if(table==="aliases")return r.status!=="inactive"&&symptomIds.has(r.symptom_id);
  if(table==="symptom_relationships")return symptomIds.has(r.from_symptom_id)&&symptomIds.has(r.to_symptom_id);
  if(table==="symptom_term_links")return symptomIds.has(r.symptom_id)&&terms.has(r.terminology_id);
  return true;
 };
 const fields:Record<(typeof allowTables)[number],readonly string[]>={
  knowledge_sources:["id","code","title","uri","license","verification_status","notes","author","publication_date","category","accessed_at","source_version"],
  symptoms:["id","source_id","code","name_en","name_bn","description_en","description_bn","category","body_system","status","review_status"],
  aliases:["id","source_id","symptom_id","locale","expression","normalized_expression","kind","status","review_status"],
  language_expressions:["id","source_id","locale","expression","normalized_expression","kind","review_status"],
  medical_terminology:["id","source_id","locale","term","definition","canonical_en","canonical_bn","banglish_aliases","category","external_ids","review_status"],
  symptom_relationships:["id","source_id","from_symptom_id","to_symptom_id","kind","review_status"],
  symptom_term_links:["id","source_id","symptom_id","terminology_id","kind","review_status"],
 };
 const sourceIds=new Set<string>();
 for(const table of allowTables.filter(x=>x!=="knowledge_sources")){
  const values=records[table].filter(r=>keep(table,r));excluded[table]=records[table].length-values.length;
  for(const r of values){
   const out=Object.fromEntries(fields[table].filter(k=>r[k]!==undefined).map(k=>[k,r[k]]));
   if(table==="symptoms")out.status="draft";
   if("review_status" in out&&out.review_status!=="draft")throw Error("Unexpected review status; no technical release");
   const parsed=tables[table].parse(out);if("source_id" in parsed)sourceIds.add(parsed.source_id);
   (bundle[table] as unknown[]).push(parsed);
  }
 }
 for(const r of records.knowledge_sources.filter(r=>sourceIds.has(String(r.id)))){
  const out=Object.fromEntries(fields.knowledge_sources.filter(k=>r[k]!==undefined).map(k=>[k,r[k]]));
  if(typeof out.publication_date==="string")out.publication_date=out.publication_date.slice(0,10);
  bundle.knowledge_sources.push(tables.knowledge_sources.parse(out));
 }
 excluded.knowledge_sources=records.knowledge_sources.length-bundle.knowledge_sources.length;
 for(const table of keys)if(!allowSet.has(table))excluded[table]=records[table].length;
 const result=dryRunKnowledge(exportKnowledge(bundle,"json"),"json");
 if(!result.valid||!result.bundle)throw Error("Studio vocabulary bundle invalid");
 return {bundle:result.bundle,excluded};
}
function checkVocabulary(bundle:KnowledgeBundle){
 if(keys.some(k=>!allowSet.has(k)&&bundle[k].length))throw Error("Only isolated lexical vocabulary may be staged");
 const result=dryRunKnowledge(exportKnowledge(bundle,"json"),"json");
 if(!result.valid||!result.bundle)throw Error("Invalid staging vocabulary");
 if(result.conflicts.length)throw Error("Resolve ambiguous vocabulary conflicts before technical publication");
 return result.bundle;
}

/** Serialized local PostgreSQL connection. Native role separation plus exact
 * server-configured distinct app identities, persisted on first initialization. */
export class StagingReleaseStore{
 private tail:Promise<void>=Promise.resolve();
 private cached:KnowledgeSnapshot|null=null;
 private hits=0;private misses=0;private providerQueries=0;private lastPinMs:number|null=null;
 private constructor(private readonly db:PGlite,private readonly principals:StagingPrincipals){}
 static async open(directory:string,rawPrincipals:StagingPrincipals):Promise<StagingReleaseStore>{
  requireDevelopment();const principals=stagingPrincipalsSchema.parse(rawPrincipals);
  if(!directory||!isAbsolute(directory)||resolve(directory)==="/")throw Error("Explicit isolated local staging directory required");
  await mkdir(directory,{recursive:true,mode:0o700});const db=new PGlite(directory);
  try{
   const marker=(await db.query<{exists:boolean}>("select to_regclass('brain_staging_local.principals') is not null as exists")).rows[0]?.exists;
   if(!marker){
    const existing=(await db.query<{exists:boolean}>("select to_regnamespace('brain') is not null or to_regclass('public.specialties') is not null or to_regclass('public.medicines') is not null as exists")).rows[0]?.exists;
    if(existing)throw Error("Directory is not a dedicated staging DB");
    await db.exec("CREATE TABLE public.specialties(id uuid PRIMARY KEY); CREATE TABLE public.medicines(id uuid PRIMARY KEY);");
    await db.exec(await readFile(resolve(process.cwd(),"supabase/migrations/20261222230000_hcc_brain_knowledge_foundation.sql"),"utf8"));
    await db.exec(`CREATE ROLE staging_editor LOGIN; GRANT brain_editor TO staging_editor;
      CREATE ROLE staging_reviewer LOGIN; GRANT brain_clinician TO staging_reviewer;
      CREATE ROLE staging_publisher LOGIN; GRANT brain_publisher TO staging_publisher;
      CREATE ROLE staging_reader LOGIN; GRANT brain_reader TO staging_reader;
      CREATE SCHEMA brain_staging_local; REVOKE ALL ON SCHEMA brain_staging_local FROM PUBLIC;
      CREATE TABLE brain_staging_local.principals(id integer PRIMARY KEY CHECK(id=1),value jsonb NOT NULL);
      CREATE TABLE brain_staging_local.events(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),actor text NOT NULL,action text NOT NULL,version_id uuid NOT NULL REFERENCES brain.knowledge_versions(id),created_at timestamptz NOT NULL DEFAULT now());`);
    await db.query("insert into brain_staging_local.principals values(1,$1::jsonb)",[JSON.stringify(principals)]);
   }else{
    const saved=stagingPrincipalsSchema.parse((await db.query<{value:unknown}>("select value from brain_staging_local.principals where id=1")).rows[0]?.value);
    if(Object.keys(principals).some(k=>principals[k as keyof StagingPrincipals]!==saved[k as keyof StagingPrincipals]))throw Error("Staging principal configuration mismatch");
   }
   return new StagingReleaseStore(db,principals);
  }catch(e){await db.close();throw e;}
 }
 private async serial<T>(f:()=>Promise<T>):Promise<T>{const p=this.tail;let release!:()=>void;this.tail=new Promise<void>(r=>release=r);await p;try{return await f();}finally{release();}}
 private actor(a:StagingActor,role?:StagingActor["role"]){
  requireDevelopment();const x=stagingActorSchema.parse(a);
  if((role&&x.role!==role)||x.id!==this.principals[(x.role+"Id") as keyof StagingPrincipals])throw new StagingForbidden();return x;
 }
 private async assume(a:StagingActor["role"]){await this.db.exec("RESET ROLE; SET SESSION AUTHORIZATION "+native[a]+"; SET ROLE "+roles[a]);}
 private async reset(){await this.db.exec("RESET ROLE; SET SESSION AUTHORIZATION postgres;");}
 private cacheState(){return {hits:this.hits,misses:this.misses,versionId:this.cached?.version.id??null,providerQueries:this.providerQueries,lastPinMs:this.lastPinMs};}
 private readerProvider(){return new DatabaseKnowledgeProvider({query:(sql,params)=>{this.providerQueries++;return this.db.query(sql,params);}});}
 private async listInternal(reader=false):Promise<StagingState>{
  await this.reset();if(reader)await this.assume("reader");
  try{
   const versions=(await this.db.query<StagingVersion>("select id,status,scope,description,replaces_version_id,content_hash,created_at,approved_at,published_at from brain.knowledge_versions where scope='development'"+(reader?" and status='published'":"")+" order by created_at desc,id limit 101")).rows;
   if(versions.length>100)throw Error("Technical staging version limit");
   const activeVersionId=(await this.db.query<{version_id:string|null}>("select version_id from brain.release_pointer where scope='development'")).rows[0]?.version_id??null;
   const audit=reader?[]:(await this.db.query<StagingState["audit"][number]>("select actor,action,version_id,created_at from brain_staging_local.events order by created_at desc,id limit 250")).rows;
   return {versions:asJSON(versions),activeVersionId,audit:asJSON(audit),cache:this.cacheState()};
  }finally{if(reader)await this.reset();}
 }
 async list(actor:StagingActor):Promise<StagingState>{const a=this.actor(actor);return this.serial(()=>this.listInternal(a.role==="reader"));}
 async createDraft(actor:StagingActor,args:{bundle?:KnowledgeBundle;description?:string}={}):Promise<StagingState&{createdVersionId:string}>{
  const a=this.actor(actor,"editor"),bundle=checkVocabulary(args.bundle??developmentVocabulary()),description=z.string().trim().min(1).max(500).parse(args.description??"Technical-only unreviewed vocabulary staging draft");
  return this.serial(async()=>{
   const state=await this.listInternal();if(state.versions.length>=100)throw Error("Technical staging version limit");const id=randomUUID();
   await this.assume(a.role);
   try{
    await this.db.transaction(async tx=>{
     await tx.query("insert into brain.knowledge_versions(id,scope,replaces_version_id,description) values($1,'development',$2,$3)",[id,state.activeVersionId,description]);
     const adapter={query:tx.query.bind(tx),transaction:async<T>(fn:(q:{query:typeof tx.query})=>Promise<T>)=>fn(tx)};
     const result=await importDraftKnowledge(adapter,id,exportKnowledge(bundle,"json"),"json");if(!result.imported)throw Error("Technical vocabulary import failed");
     await tx.exec("RESET ROLE; SET SESSION AUTHORIZATION postgres;");
     await tx.query("insert into brain_staging_local.events(actor,action,version_id) values($1,'create-draft',$2)",[a.id,id]);
    });
   }finally{await this.reset();}
   return {...await this.listInternal(),createdVersionId:id};
  });
 }
 private async transition(actor:StagingActor,versionId:string,role:StagingActor["role"],action:string):Promise<StagingState>{
  const a=this.actor(actor,role);uuid.parse(versionId);
  return this.serial(async()=>{
   await this.assume(a.role);
   try{
    await this.db.transaction(async tx=>{
     if(action==="submit")await tx.query("select brain.submit_development_version($1)",[versionId]);
     else if(action==="approve-technical"){
      const hash=await computeDraftProjectionHash(tx,versionId,new AbortController().signal);
      await tx.query("select brain.approve_development_version($1,$2,$3)",[versionId,hash,"Technical-only lexical staging; no clinical review or medical approval"]);
     }else if(action==="publish")await tx.query("select brain.publish_development_version($1)",[versionId]);
     else if(action==="rollback")await tx.query("select brain.rollback_development_version($1)",[versionId]);
     else throw Error("Unknown transition");
     await tx.exec("RESET ROLE; SET SESSION AUTHORIZATION postgres;");
     await tx.query("insert into brain_staging_local.events(actor,action,version_id) values($1,$2,$3)",[a.id,action,versionId]);
    });
   }finally{await this.reset();}
   if(action==="publish"||action==="rollback")this.cached=null;
   return this.listInternal();
  });
 }
 submit(a:StagingActor,id:string){return this.transition(a,id,"editor","submit");}
 approveTechnical(a:StagingActor,id:string){return this.transition(a,id,"reviewer","approve-technical");}
 publish(a:StagingActor,id:string){return this.transition(a,id,"publisher","publish");}
 rollback(a:StagingActor,id:string){return this.transition(a,id,"publisher","rollback");}
 async pinActive(actor:StagingActor,signal=new AbortController().signal):Promise<KnowledgeSnapshot|null>{
  this.actor(actor);return this.serial(async()=>{
   const start=performance.now();signal.throwIfAborted();await this.assume("reader");
   try{
    const provider=this.readerProvider(),version=await provider.getActiveVersion(signal);
    if(!version){this.cached=null;return null;}
    if(this.cached?.version.id===version.id&&this.cached.version.contentHash===version.contentHash){this.hits++;return this.cached;}
    this.misses++;this.cached=await provider.readSnapshot(version.id,signal);return this.cached;
   }finally{await this.reset();this.lastPinMs=performance.now()-start;}
  });
 }
 async pinVersion(actor:StagingActor,versionId:string,signal=new AbortController().signal):Promise<KnowledgeSnapshot>{
  this.actor(actor);uuid.parse(versionId);return this.serial(async()=>{await this.assume("reader");try{return await this.readerProvider().readSnapshot(versionId,signal);}finally{await this.reset();}});
 }
 /** Offline publisher backup only; native published snapshots and audit remain intact. */
 async backupLocal(actor:StagingActor,key:Uint8Array){
  this.actor(actor,"publisher");return this.serial(async()=>{await this.reset();return makeLocalBackup(this.db,"staging",key);});
 }
 async close(){return this.serial(()=>this.db.close());}
}

