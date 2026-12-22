/** Hosted owner-only synthetic vocabulary draft. No production healthcare data or publication. */
import {z} from "zod";
import {randomUUID} from "node:crypto";
import {tables,exportKnowledge,dryRunKnowledge,type KnowledgeBundle} from "../knowledge/database/import-export";
import {developmentVocabulary} from "../knowledge/database/development-vocabulary";
import {knowledgeContentSchema,type KnowledgeSnapshot} from "../contracts/knowledge-provider";
import {contentHash,deepFreeze} from "../utils/immutable";
export interface PilotSql{query<T=Record<string,unknown>>(sql:string,params?:unknown[]):Promise<{rows:T[]}>}
export interface PilotTransactions extends PilotSql{transaction<T>(fn:(tx:PilotSql)=>Promise<T>):Promise<T>}
export const pilotActorSchema=z.object({id:z.string().min(1).max(254)}).strict();
export type PilotActor=z.infer<typeof pilotActorSchema>;
const ownerSchema=z.object({ownerId:z.string().min(1).max(254)}).strict();
const uuid=z.string().uuid();
const normalize=(s:string)=>s.normalize("NFC").trim().replace(/\s+/gu," ").toLowerCase();
const symptomInput=tables.symptoms.omit({id:true}).extend({id:uuid.optional()}).strict();
const aliasInput=tables.aliases.omit({id:true,symptom_id:true,normalized_expression:true}).extend({id:uuid.optional(),symptom_id:uuid.optional(),normalized_expression:z.string().max(120).optional()}).strict();
export const pilotSaveSchema=z.object({expectedRevision:z.number().int().nonnegative(),row:symptomInput,aliases:z.array(aliasInput).max(100).optional()}).strict();
export const pilotConceptActionSchema=z.object({expectedRevision:z.number().int().positive(),symptomId:uuid}).strict();
export const pilotAliasActionSchema=z.object({expectedRevision:z.number().int().positive(),aliasId:uuid}).strict();
export type PilotSave=z.infer<typeof pilotSaveSchema>;
export type PilotConceptAction=z.infer<typeof pilotConceptActionSchema>;
export type PilotAliasAction=z.infer<typeof pilotAliasActionSchema>;
export type PilotState={revision:number;versionId:string;records:KnowledgeBundle;archivedIds:string[];publication:"disabled";audit:{revision:number;action:string;entityId:string|null;createdAt:string}[]};
type Workspace={owner_id:string|null;revision:string|number;draft_version_id:string|null;published_version_id:null};
type Version={id:string;revision:string|number;content:unknown;archived_ids:string[];content_hash:string};
export class PilotForbidden extends Error{constructor(){super("Pilot owner authorization required");this.name="PilotForbidden";}}
export class PilotConflict extends Error{constructor(){super("Vocabulary revision changed. Refresh and retry.");this.name="PilotConflict";}}
const clinicalTables=["specialty_mappings","medicine_aliases","clinical_rules","follow_up_questions","response_templates"] as const;
function validate(bundle:KnowledgeBundle,archived:string[]){
 if(clinicalTables.some(k=>bundle[k].length))throw Error("Only synthetic lexical vocabulary permitted");
 if(bundle.symptoms.length>200||bundle.aliases.length>500)throw Error("Pilot vocabulary capacity reached");
 const parsed=dryRunKnowledge(exportKnowledge(bundle,"json"),"json");
 if(!parsed.valid||!parsed.bundle)throw Error("Invalid or duplicate vocabulary record");
 if(archived.some(id=>!parsed.bundle!.symptoms.some(s=>s.id===id))||new Set(archived).size!==archived.length)throw Error("Invalid archive metadata");
 return parsed.bundle;
}
const rev=(v:string|number)=>z.number().int().safe().nonnegative().parse(Number(v));
const fingerprint=(bundle:KnowledgeBundle,archived:string[])=>contentHash({bundle,archived:[...archived].sort()});
/** Inject a server-only transaction adapter. It MUST bind all callback queries to
 * one native PostgreSQL transaction; never use separate HTTP queries as a transaction. */
export class PilotStore{
 private readonly ownerId:string;
 constructor(private readonly db:PilotTransactions,options:{ownerId:string}){this.ownerId=ownerSchema.parse(options).ownerId;}
 private actor(a:PilotActor){const x=pilotActorSchema.parse(a);if(x.id!==this.ownerId)throw new PilotForbidden();return x;}
 private async workspace(tx:PilotSql,lock=false):Promise<Workspace>{
  const row=(await tx.query<Workspace>("select owner_id,revision,draft_version_id,published_version_id from brain_pilot.workspace where id=1"+(lock?" for update":""))).rows[0];
  if(!row||row.published_version_id!==null)throw Error("Pilot workspace unavailable");
  if(row.owner_id!==null&&row.owner_id!==this.ownerId)throw new PilotForbidden();return row;
 }
 private async version(tx:PilotSql,w:Workspace):Promise<{bundle:KnowledgeBundle;archived:string[];id:string;revision:number}>{
  if(w.owner_id!==this.ownerId||!w.draft_version_id)throw Error("Pilot workspace not initialized");
  const v=(await tx.query<Version>("select id,revision,content,archived_ids,content_hash from brain_pilot.versions where id=$1 and revision=$2",[w.draft_version_id,w.revision])).rows[0];
  if(!v)throw Error("Pilot version unavailable");
  const archived=z.array(uuid).max(200).parse(v.archived_ids);
  const bundle=validate(v.content as KnowledgeBundle,archived);
  if(fingerprint(bundle,archived)!==v.content_hash)throw Error("Pilot version integrity mismatch");
  return {bundle,archived,id:v.id,revision:rev(v.revision)};
 }
 private async state(tx:PilotSql,w:Workspace):Promise<PilotState>{
  const v=await this.version(tx,w);
  const rows=(await tx.query<{revision:string|number;action:string;entity_id:string|null;created_at:Date|string}>("select revision,action,entity_id,created_at from brain_pilot.audit order by revision desc limit 100")).rows;
  return {revision:v.revision,versionId:v.id,records:v.bundle,archivedIds:v.archived,publication:"disabled",audit:rows.map(x=>({revision:rev(x.revision),action:x.action,entityId:x.entity_id,createdAt:new Date(x.created_at).toISOString()}))};
 }
 private async append(tx:PilotSql,w:Workspace,bundle:KnowledgeBundle,archived:string[],action:string,entityId:string|null){
  const versionId=randomUUID(),revision=rev(w.revision)+1,b=validate(bundle,archived);
  await tx.query("insert into brain_pilot.versions(id,revision,content,archived_ids,content_hash) values($1,$2,$3::jsonb,$4::uuid[],$5)",[versionId,revision,JSON.stringify(b),archived,fingerprint(b,archived)]);
  const changed=await tx.query("update brain_pilot.workspace set owner_id=$1,revision=$2,draft_version_id=$3 where id=1 and revision=$4 returning id",[this.ownerId,revision,versionId,w.revision]);
  if(changed.rows.length!==1)throw new PilotConflict();
  await tx.query("insert into brain_pilot.audit(revision,actor_id,action,entity_id) values($1,$2,$3,$4)",[revision,this.ownerId,action,entityId]);
  return this.state(tx,{owner_id:this.ownerId,revision,draft_version_id:versionId,published_version_id:null});
 }
 async initialize(actor:PilotActor):Promise<PilotState>{this.actor(actor);return this.db.transaction(async tx=>{
  const w=await this.workspace(tx,true);
  if(w.owner_id!==null)return this.state(tx,w);
  return this.append(tx,w,developmentVocabulary(),[],"initialize",null);
 });}
 async read(actor:PilotActor):Promise<PilotState>{this.actor(actor);return this.db.transaction(async tx=>{
  const w=await this.workspace(tx,true);return this.state(tx,w);
 });}
 private async mutate(actor:PilotActor,expected:number,action:string,fn:(bundle:KnowledgeBundle,archived:string[])=>string|null):Promise<PilotState>{
  this.actor(actor);return this.db.transaction(async tx=>{
   const w=await this.workspace(tx,true);if(rev(w.revision)!==expected)throw new PilotConflict();
   const v=await this.version(tx,w),entity=fn(v.bundle,v.archived);
   return this.append(tx,w,v.bundle,v.archived,action,entity);
  });
 }
 async saveSymptom(actor:PilotActor,input:PilotSave):Promise<PilotState>{
  const p=pilotSaveSchema.parse(input);return this.mutate(actor,p.expectedRevision,"save-symptom",(bundle,archived)=>{
   const id=p.row.id??randomUUID(),old=bundle.symptoms.find(s=>s.id===id);
   if(archived.includes(id))throw Error("Restore archived concept before editing");
   if(old&&old.code!==p.row.code)throw Error("Stable symptom code cannot change");
   if(!bundle.knowledge_sources.some(s=>s.id===p.row.source_id))throw Error("Synthetic source required");
   const row=tables.symptoms.parse({...p.row,id,status:"draft"});
   if(old)bundle.symptoms[bundle.symptoms.findIndex(x=>x.id===id)]=row;else bundle.symptoms.push(row);
   const seen=new Set<string>();
   for(const alias of p.aliases??[]){
    const aliasId=alias.id??randomUUID();if(seen.has(aliasId))throw Error("Duplicate alias identity");seen.add(aliasId);
    if(alias.symptom_id&&alias.symptom_id!==id)throw Error("Alias belongs to another concept");
    const existing=bundle.aliases.find(x=>x.id===aliasId);if(existing&&existing.symptom_id!==id)throw Error("Alias belongs to another concept");
    const next=tables.aliases.parse({...alias,id:aliasId,symptom_id:id,normalized_expression:normalize(alias.expression)});
    if(existing)bundle.aliases[bundle.aliases.findIndex(x=>x.id===aliasId)]=next;else bundle.aliases.push(next);
   }
   return id;
  });
 }
 async archiveSymptom(actor:PilotActor,input:PilotConceptAction){const p=pilotConceptActionSchema.parse(input);return this.mutate(actor,p.expectedRevision,"archive-symptom",(bundle,archived)=>{
  if(!bundle.symptoms.some(x=>x.id===p.symptomId)||archived.includes(p.symptomId))throw Error("Concept unavailable");archived.push(p.symptomId);return p.symptomId;
 });}
 async restoreSymptom(actor:PilotActor,input:PilotConceptAction){const p=pilotConceptActionSchema.parse(input);return this.mutate(actor,p.expectedRevision,"restore-symptom",(_bundle,archived)=>{
  const i=archived.indexOf(p.symptomId);if(i<0)throw Error("Archived concept unavailable");archived.splice(i,1);return p.symptomId;
 });}
 async removeAlias(actor:PilotActor,input:PilotAliasAction){const p=pilotAliasActionSchema.parse(input);return this.mutate(actor,p.expectedRevision,"remove-alias",(bundle)=>{
  const i=bundle.aliases.findIndex(x=>x.id===p.aliasId);if(i<0)throw Error("Alias unavailable");bundle.aliases.splice(i,1);return p.aliasId;
 });}
 async snapshot(actor:PilotActor,mode:"draft"|"published"="draft"):Promise<KnowledgeSnapshot>{
  this.actor(actor);if(mode!=="draft")throw Error("Pilot publication disabled");
  const state=await this.read(actor),b=state.records,archived=new Set(state.archivedIds),live=new Set(b.symptoms.filter(s=>!archived.has(s.id)).map(s=>s.id));
  const content=knowledgeContentSchema.parse({
   symptoms:b.symptoms.filter(s=>live.has(s.id)).map(s=>({id:s.id,canonicalName:s.name_en,expression:s.name_en,locale:"en"})),
   aliases:b.aliases.filter(a=>live.has(a.symptom_id)&&a.status!=="inactive").map(a=>({id:a.id,symptomId:a.symptom_id,expression:a.expression,locale:a.locale})),
   dictionaries:b.language_expressions.map(d=>({id:d.id,locale:d.locale,expression:d.expression,normalizedExpression:d.normalized_expression})),
   rules:[],specialtyMappings:[],followUpQuestions:[],responseTemplates:[]
  });
  return deepFreeze({...content,version:{id:state.versionId,status:"draft",provenance:"studio-development-draft",contentHash:contentHash(content),replacesVersionId:null}});
 }
}

