/** Private local Brain Studio store; never connect to production. */
import { PGlite } from "@electric-sql/pglite";
import { readFile, mkdir } from "node:fs/promises";
import { isAbsolute, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { tables, type Table, type KnowledgeTransactions, dryRunStoredKnowledge, importDraftKnowledge, exportStoredKnowledge, exportKnowledge, summarizeDryRun } from "../knowledge/database/import-export";
import { developmentVocabulary } from "../knowledge/database/development-vocabulary";
import { knowledgeContentSchema, type KnowledgeSnapshot } from "../contracts/knowledge-provider";
import { contentHash, deepFreeze } from "../utils/immutable";
import { makeLocalBackup } from "../recovery/backup";

export const studioActorSchema=z.object({id:z.string().min(1).max(128),role:z.enum(["editor","administrator","reviewer","publisher","viewer"])}).strict();
export type StudioActor=z.infer<typeof studioActorSchema>;
export const studioTableSchema=z.enum(Object.keys(tables) as [Table,...Table[]]);
export const studioMutationSchema=z.object({
 expectedRevision:z.number().int().nonnegative(),action:z.enum(["save","save-symptom-with-aliases","remove","archive-symptom","restore-symptom","fork","create-draft","submit-review","prepare-rollback","request-changes","import"]),
 versionId:z.string().uuid().optional(),table:studioTableSchema.optional(),row:z.record(z.string(),z.unknown()).optional(),aliases:z.array(z.record(z.string(),z.unknown())).max(100).optional(),id:z.string().uuid().optional(),
 format:z.enum(["json","csv"]).optional(),input:z.string().max(2_000_000).optional(),description:z.string().trim().max(500).optional()
}).strict();
export type StudioMutation=z.infer<typeof studioMutationSchema>;
export type StudioRecords=Record<Table,Record<string,unknown>[]>;
export type StudioVersion={id:string;status:string;description:string;created_at:string;replaces_version_id:string|null;forked_from:string|null};
export type StudioState={revision:number;versions:StudioVersion[];versionId:string;records:StudioRecords;conflicts:Record<string,unknown>[];audit:Record<string,unknown>[];directoryReferences:{specialties:{id:string;name:string}[];medicines:{id:string;name:string}[]}};
export const studioArtifactKeys=["search-config","language-config","synthetic-cases","batch-results","failed-matches","clinical-rule-drafts","clinical-review-events","clinical-synthetic-cases"] as const;
export type StudioArtifactKey=typeof studioArtifactKeys[number];
type Query={query<T=Record<string,unknown>>(sql:string,params?:unknown[]):Promise<{rows:T[]}>;exec(sql:string):Promise<unknown>};
const keys=Object.keys(tables) as Table[];
const seedVersion="53000000-0000-4000-8000-000000000001";
const localDirectoryReferences={specialties:[{id:"53000000-0000-4000-8000-000000000101",name:"Synthetic specialty reference A"}],medicines:[{id:"53000000-0000-4000-8000-000000000201",name:"Synthetic medicine reference A"}]};
const editor=(a:StudioActor)=>a.role==="editor"||a.role==="administrator";
const requireDevelopment=()=>{if(process.env.NODE_ENV==="production")throw Error("Brain Studio local store disabled");};
const uuid=z.string().uuid();
const actorCheck=(a:StudioActor)=>{requireDevelopment();return studioActorSchema.parse(a);};
const serializable=(x:unknown)=>JSON.parse(JSON.stringify(x)) as unknown;
const jsonFields=new Set(["definition","context","conditions","external_ids","population","exclusions","options"]);
const asParams=(col:string,x:unknown)=>jsonFields.has(col)&&x!==null?JSON.stringify(x):x;
const txAdapter=(tx:Query):KnowledgeTransactions=>({query:(sql,params)=>tx.query(sql,params),transaction:fn=>fn(tx)});
export class StudioConflict extends Error { constructor(){super("Workspace revision changed. Refresh and retry.");this.name="StudioConflict";} }
export class StudioForbidden extends Error { constructor(){super("Role is not authorized for this action.");this.name="StudioForbidden";} }

/** All read/mutation requests share a serialized local DB transaction. The root
 * connection can access Studio metadata only; knowledge writes run as brain_editor
 * with native Phase 3 constraints/RLS. Actor identities are audited by the Studio
 * layer independently of the local native database service identity. */
export class StudioStore {
 private tail:Promise<void>=Promise.resolve();
 private constructor(private readonly db:PGlite){}
 static async open(directory:string):Promise<StudioStore>{
  requireDevelopment();
  if(!directory||!isAbsolute(directory)||resolve(directory)==="/")throw Error("Explicit absolute local directory required");
  await mkdir(directory,{recursive:true,mode:0o700});
  const db=new PGlite(directory);
  try{
   const marker=(await db.query<{exists:boolean}>("select to_regclass('brain_studio_local.workspace') is not null as exists")).rows[0]?.exists;
   if(!marker){
    const existing=(await db.query<{exists:boolean}>("select to_regnamespace('brain') is not null or to_regclass('public.specialties') is not null or to_regclass('public.medicines') is not null as exists")).rows[0]?.exists;
    if(existing)throw Error("Directory is not an initialized isolated Brain Studio workspace");
    await db.exec("CREATE TABLE public.specialties(id uuid PRIMARY KEY); CREATE TABLE public.medicines(id uuid PRIMARY KEY);");
    const migration=await readFile(resolve(process.cwd(),"supabase/migrations/20261222230000_hcc_brain_knowledge_foundation.sql"),"utf8");
    await db.exec(migration);
    await db.transaction(async tx=>{
     for(const x of localDirectoryReferences.specialties)await tx.query("insert into public.specialties values($1)",[x.id]);
     for(const x of localDirectoryReferences.medicines)await tx.query("insert into public.medicines values($1)",[x.id]);
     await tx.exec(`CREATE SCHEMA brain_studio_local;
      CREATE TABLE brain_studio_local.workspace(id integer PRIMARY KEY CHECK(id=1),revision bigint NOT NULL DEFAULT 0);
      INSERT INTO brain_studio_local.workspace(id) VALUES(1);
      CREATE TABLE brain_studio_local.forks(version_id uuid PRIMARY KEY REFERENCES brain.knowledge_versions(id),forked_from uuid NOT NULL REFERENCES brain.knowledge_versions(id));
      CREATE TABLE brain_studio_local.events(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), revision bigint NOT NULL, at timestamptz NOT NULL DEFAULT now(), actor text NOT NULL, action text NOT NULL, version_id uuid, entity text, entity_id uuid, detail text);
      CREATE TABLE brain_studio_local.artifacts(key text PRIMARY KEY, value jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());
      REVOKE ALL ON SCHEMA brain_studio_local FROM PUBLIC;`);
     await tx.exec("SET LOCAL ROLE brain_editor");
     await tx.query("insert into brain.knowledge_versions(id,scope,description) values($1,'development','Original synthetic development vocabulary')",[seedVersion]);
     const imported=await importDraftKnowledge(txAdapter(tx as unknown as Query),seedVersion,exportKnowledge(developmentVocabulary(),"json"),"json");
     if(!imported.imported)throw Error("Initial synthetic seed import failed");
     await tx.exec("RESET ROLE");
    });
   }
   return new StudioStore(db);
  }catch(e){await db.close();throw e;}
 }
 private async lock<T>(fn:()=>Promise<T>):Promise<T>{
  const prior=this.tail;let release!:()=>void;this.tail=new Promise<void>(r=>release=r);await prior;
  try{return await fn();}finally{release();}
 }
 private async revision(tx:Query, forUpdate=false){
  const v=(await tx.query<{revision:string|number}>("select revision from brain_studio_local.workspace where id=1"+(forUpdate?" for update":""))).rows[0]?.revision;
  if(v===undefined)throw Error("Workspace metadata unavailable");return Number(v);
 }
 private async versions(tx:Query):Promise<StudioVersion[]>{
  const rows=(await tx.query<StudioVersion>(`select v.id,v.status,v.description,v.created_at,v.replaces_version_id,f.forked_from from brain.knowledge_versions v left join brain_studio_local.forks f on f.version_id=v.id where v.scope='development' order by v.created_at desc,v.id desc limit 101`)).rows;
  if(rows.length>100)throw Error("Local version limit exceeded");
  return serializable(rows) as StudioVersion[];
 }
 private async records(tx:Query,versionId:string):Promise<StudioRecords>{
  const result={} as StudioRecords;let count=0;
  for(const table of keys){
   const rows=(await tx.query("select * from brain."+table+" where version_id=$1 order by id limit 5001",[versionId])).rows;
   count+=rows.length;if(count>5000)throw Error("Local record limit exceeded");
   result[table]=serializable(rows) as Record<string,unknown>[];
  }
  return result;
 }
 private async state(tx:Query,versionId?:string):Promise<StudioState>{
  const versions=await this.versions(tx);
  const selected=versionId?versions.find(v=>v.id===versionId):versions[0];
  if(!selected)throw Error("Development version unavailable");
  const records=await this.records(tx,selected.id);
  const conflicts=(await tx.query("select * from brain.alias_conflicts where version_id=$1",[selected.id])).rows;
  const audit=(await tx.query(`select id,revision,at,actor,action,version_id,entity,entity_id,detail from brain_studio_local.events order by revision desc limit 250`)).rows;
  return {revision:await this.revision(tx),versions,versionId:selected.id,records,conflicts:serializable(conflicts) as Record<string,unknown>[],audit:serializable(audit) as Record<string,unknown>[],directoryReferences:structuredClone(localDirectoryReferences)};
 }
 async read(actor:StudioActor,versionId?:string):Promise<StudioState>{
  actorCheck(actor);if(versionId)uuid.parse(versionId);
  return this.lock(()=>this.db.transaction(tx=>this.state(tx as unknown as Query,versionId)));
 }
 private async ensureDraft(tx:Query,id:string){
  const row=(await tx.query<{status:string}>("select status from brain.knowledge_versions where id=$1 and scope='development'",[id])).rows[0];
  if(row?.status!=="draft")throw Error("Only development draft versions may be edited");
 }
 private async save(tx:Query,v:string,table:Table,raw:Record<string,unknown>){
  const r={...raw,id:raw.id??randomUUID()};
  // Never allow caller-selected version, metadata, actor or lifecycle fields. Exact schema allow-list.
  const row=tables[table].parse(r) as Record<string,unknown>;
  if("normalized_expression" in row&&typeof row.expression==="string"){
   if(row.normalized_expression!==row.expression.normalize("NFC").trim().replace(/\s+/gu," ").toLowerCase())throw Error("Expression normalization mismatch");
  }
  const id=String(row.id);
  const exists=(await tx.query("select id from brain."+table+" where version_id=$1 and id=$2",[v,id])).rows.length>0;
  const cols=Object.keys(row).filter(k=>k!=="id");
  if(exists){
   const result=await tx.query("update brain."+table+" set "+cols.map((k,i)=>k+"=$"+(i+3)).join(",")+" where version_id=$1 and id=$2 returning id",[v,id,...cols.map(k=>asParams(k,row[k]))]);
   if(!result.rows.length)throw Error("Record update denied");
  }else{
   const cols=["version_id",...Object.keys(row)];const values=[v,...Object.entries(row).map(([k,x])=>asParams(k,x))];
   await tx.query("insert into brain."+table+"("+cols.join(",")+") values("+values.map((_,i)=>"$"+(i+1)).join(",")+")",values);
  }
  return id;
 }
 async mutate(actor:StudioActor,mutation:StudioMutation):Promise<StudioState>{
  const a=actorCheck(actor),m=studioMutationSchema.parse(mutation);
  if(m.action==="request-changes"?a.role!=="reviewer":m.action==="prepare-rollback"?!(editor(a)||a.role==="publisher"):!editor(a))throw new StudioForbidden();
  return this.lock(()=>this.db.transaction(async native=>{
   const tx=native as unknown as Query;
   const revision=await this.revision(tx,true);if(revision!==m.expectedRevision)throw new StudioConflict();
   const versions=await this.versions(tx);let v=m.versionId??versions[0]?.id,entityId=m.id??null;
   if(!v||!versions.some(x=>x.id===v))throw Error("Development version unavailable");
   let forkFrom:string|null=null;
   await tx.exec("SET LOCAL ROLE "+(m.action==="request-changes"?"brain_clinician":"brain_editor"));
   if(m.action==="create-draft"||m.action==="fork"||m.action==="prepare-rollback"){
    if(versions.length>=100)throw Error("Version limit");
    const source=m.action==="create-draft"?null:v;v=randomUUID();
    await tx.query("insert into brain.knowledge_versions(id,scope,description) values($1,'development',$2)",[v,m.description??(source?"Isolated fork of "+source:"New empty draft")]);
    if(source){
     for(const table of keys){
      const rows=(await tx.query("select * from brain."+table+" where version_id=$1 order by id",[source])).rows;
      for(const row of rows){
       const clean=Object.fromEntries(Object.entries(row).filter(([k])=>!["version_id","created_at","updated_at","reviewer","effective_at"].includes(k)));
       const cols=["version_id",...Object.keys(clean)],vals=[v,...Object.entries(clean).map(([k,x])=>asParams(k,x))];
       await tx.query("insert into brain."+table+"("+cols.join(",")+") values("+vals.map((_,i)=>"$"+(i+1)).join(",")+")",vals);
      }
     }
     forkFrom=source;
    }
   }else if(m.action==="request-changes"){
    await tx.query("select brain.reject_development_version($1,$2)",[v,m.description??"Development editorial changes requested"]);
   }else{
    await this.ensureDraft(tx,v);
    switch(m.action){
     case "save":if(!m.table||!m.row)throw Error("Table and record required");entityId=await this.save(tx,v,m.table,m.row);break;
     case "save-symptom-with-aliases":{
      if(!m.row||!m.aliases||m.table&&m.table!=="symptoms")throw Error("Symptom and aliases required");
      entityId=await this.save(tx,v,"symptoms",m.row);
      for(const alias of m.aliases){
       if(alias.symptom_id!==undefined&&alias.symptom_id!==entityId)throw Error("Alias belongs to another symptom");
       if(alias.id!==undefined){
        const existing=(await tx.query<{symptom_id:string}>("select symptom_id from brain.aliases where version_id=$1 and id=$2",[v,alias.id])).rows[0];
        if(existing&&existing.symptom_id!==entityId)throw Error("Alias belongs to another symptom");
       }
       await this.save(tx,v,"aliases",{...alias,symptom_id:entityId});
      }
      break;
     }
     case "remove":if(!m.table||!m.id||m.table==="symptoms")throw Error("Use archive for symptoms; child record ID required");
      if(!(await tx.query("delete from brain."+m.table+" where version_id=$1 and id=$2 returning id",[v,m.id])).rows.length)throw Error("Record unavailable");break;
     case "archive-symptom":case "restore-symptom":
      if(!m.id)throw Error("Concept ID required");
      if(!(await tx.query("update brain.symptoms set status=$3 where version_id=$1 and id=$2 returning id",[v,m.id,m.action==="archive-symptom"?"retired":"draft"])).rows.length)throw Error("Concept unavailable");break;
     case "submit-review":await tx.query("select brain.submit_development_version($1)",[v]);break;
     case "import":{
      if(!m.input||!m.format)throw Error("File content and format required");
      const result=await importDraftKnowledge(txAdapter(tx),v,m.input,m.format);
      if(!result.imported)throw Error("Import validation failed; no changes written");
      break;}
    }
   }
   await tx.exec("RESET ROLE");
   if(forkFrom)await tx.query("insert into brain_studio_local.forks values($1,$2)",[v,forkFrom]);
   await tx.query("update brain_studio_local.workspace set revision=revision+1 where id=1");
   await tx.query("insert into brain_studio_local.events(revision,actor,action,version_id,entity,entity_id,detail) values($1,$2,$3,$4,$5,$6,$7)",[revision+1,a.id,m.action,v,m.action==="save-symptom-with-aliases"?"symptoms":m.table??null,entityId,m.action==="request-changes"?"Editorial change request":null]);
   return this.state(tx,v);
  }));
 }
 async dryRun(actor:StudioActor,input:string,format:"json"|"csv",versionId?:string){
  if(!editor(actorCheck(actor)))throw new StudioForbidden();
  return this.lock(()=>this.db.transaction(async native=>{
   const tx=native as unknown as Query;await tx.exec("SET LOCAL ROLE brain_editor");
   const run=await dryRunStoredKnowledge(tx,input,format);
   const {bundle:_bundle,...report}=run;
   if(versionId&&run.valid){
    uuid.parse(versionId);await this.ensureDraft(tx,versionId);
    await tx.exec("SAVEPOINT dry_run");
    try{
     const check=await importDraftKnowledge(txAdapter(tx),versionId,input,format);
     if(!check.imported)throw Error("Target validation failed");
    }catch{
     await tx.exec("ROLLBACK TO SAVEPOINT dry_run");
     const failed={...report,valid:false,errors:[...report.errors,{code:"target-conflict",detail:"Target draft contains duplicate or incompatible records; no writes committed"}]};
     return {...failed,summary:summarizeDryRun(failed)};
    }
    await tx.exec("ROLLBACK TO SAVEPOINT dry_run");
   }
   return {...report,summary:summarizeDryRun(report)};
  }));
 }
 async export(actor:StudioActor,versionId:string,format:"json"|"csv"){
  actorCheck(actor);uuid.parse(versionId);
  return this.lock(()=>this.db.transaction(async native=>{
   const tx=native as unknown as Query;if(!(await this.versions(tx)).some(v=>v.id===versionId))throw Error("Version unavailable");
   await tx.exec("SET LOCAL ROLE brain_editor");return exportStoredKnowledge(txAdapter(tx),versionId,format);
  }));
 }
 async snapshot(actor:StudioActor,versionId:string):Promise<KnowledgeSnapshot>{
  const state=await this.read(actor,versionId);const r=state.records;
  const version=state.versions.find(v=>v.id===versionId);if(!version||!["draft","in_review"].includes(version.status))throw Error("Only local draft snapshot allowed");
  const ids=new Set(r.symptoms.filter(x=>x.status!=="retired").map(x=>x.id));
  const content=knowledgeContentSchema.parse({
   symptoms:r.symptoms.filter(x=>ids.has(x.id)).map(x=>({id:x.id,canonicalName:x.name_en,expression:x.name_en,locale:"en"})),
   aliases:r.aliases.filter(x=>x.status==="active"&&ids.has(x.symptom_id)).map(x=>({id:x.id,symptomId:x.symptom_id,locale:x.locale,expression:x.expression})),
   dictionaries:r.language_expressions.map(x=>({id:x.id,locale:x.locale,expression:x.expression,normalizedExpression:x.normalized_expression})),
   rules:[],specialtyMappings:[],followUpQuestions:[],responseTemplates:[]
  });
  return deepFreeze({...content,version:{id:versionId,status:version.status as "draft"|"in_review",provenance:"studio-development-draft",contentHash:contentHash(content),replacesVersionId:version.replaces_version_id}});
 }
 async readArtifact(actor:StudioActor,key:StudioArtifactKey):Promise<unknown|null>{
  actorCheck(actor);z.enum(studioArtifactKeys).parse(key);
  return this.lock(async()=> (await this.db.query<{value:unknown}>("select value from brain_studio_local.artifacts where key=$1",[key])).rows[0]?.value??null);
 }
 async writeArtifact(actor:StudioActor,args:{expectedRevision:number,key:StudioArtifactKey,value:unknown}):Promise<number>{
  const a=actorCheck(actor);if(args.key==="clinical-review-events"?a.role!=="reviewer":!editor(a))throw new StudioForbidden();
  z.enum(studioArtifactKeys).parse(args.key);const json=JSON.stringify(args.value);if(!json||Buffer.byteLength(json)>1_000_000)throw Error("Artifact limit");
  return this.lock(()=>this.db.transaction(async native=>{
   const tx=native as unknown as Query;const revision=await this.revision(tx,true);if(revision!==args.expectedRevision)throw new StudioConflict();
   await tx.query("insert into brain_studio_local.artifacts(key,value) values($1,$2::jsonb) on conflict(key) do update set value=excluded.value,updated_at=now()",[args.key,json]);
   await tx.query("update brain_studio_local.workspace set revision=revision+1 where id=1");
   await tx.query("insert into brain_studio_local.events(revision,actor,action,entity) values($1,$2,'write-artifact',$3)",[revision+1,a.id,args.key]);return revision+1;
  }));
 }
 /** Offline operator backup only; never exposed as a Studio HTTP action. */
 async backupLocal(actor:StudioActor,key:Uint8Array){
  if(!editor(actorCheck(actor)))throw new StudioForbidden();
  return this.lock(()=>makeLocalBackup(this.db,"studio",key));
 }
 async close(){return this.lock(()=>this.db.close());}
}

