"use client";
import {useState,useEffect,useCallback,useMemo,type FormEvent} from "react";
import type {KnowledgeBundle} from "@/lib/hcc-brain/knowledge/database/import-export";
import IntelligencePanel from "./IntelligencePanel";
import ClinicalStudioPanel from "./ClinicalStudioPanel";
import StagingReleasePanel from "./StagingReleasePanel";
import styles from "./brain-studio.module.css";

type Row=Record<string,unknown>;
type Table=keyof KnowledgeBundle;
type Version={id:string;status:string;description?:string;created_at?:string;replaces_version_id?:string|null};
type Reference={id:string;name:string};
type StudioData={revision:number;versions:Version[];versionId:string;records:Record<Table,Row[]>;conflicts:Row[];audit:Row[];directoryReferences?:{specialties:Reference[];medicines:Reference[]};reviewQueue?:Row[];providerStatus?:string;actorRole?:string};
type Field={key:string;label:string;kind?:"textarea"|"select"|"number"|"url"|"json"|"date";options?:string[];reference?:"source"|"symptom"|"term"|"specialties"|"medicines";required?:boolean;hint?:string;default?:unknown};
const navigation=[
 ["Overview",["Dashboard","Knowledge Overview","System Status","Staging Assistant"]],
 ["Knowledge",["Symptom Library","Medical Dictionary","Language Dictionary","Banglish Dictionary","Body Systems","Specialty Mapping","Medicine References"]],
 ["Intelligence",["Search Configuration","Fuzzy Search Rules","Language Processing Rules","Clinical Rule Builder","Clinical Evaluation","Follow-up Questions","Response Templates"]],
 ["Testing",["Brain Playground","Batch Testing","Failed Matches","Ambiguous Expressions"]],
 ["Management",["Knowledge Import","Knowledge Export","Review Queue","Knowledge Sources","Version History","Staging Releases","Audit Logs","Settings"]]
] as const;
const intelligenceSections=["Search Configuration","Fuzzy Search Rules","Language Processing Rules","Brain Playground","Batch Testing","Failed Matches","Ambiguous Expressions"];
const locale=["en","bn","banglish","mixed"];
const aliasKind=["canonical","synonym","spelling","regional","colloquial","transliteration","abbreviation"];
const sourceField:Field={key:"source_id",label:"Knowledge source",reference:"source",required:true};
const symptomField:Field={key:"symptom_id",label:"Symptom concept",reference:"symptom",required:true};
const localeField:Field={key:"locale",label:"Language",kind:"select",options:locale,default:"en",required:true};
const expressionField:Field={key:"expression",label:"Expression",required:true};
const fields:Partial<Record<Table,Field[]>>={
 symptoms:[{key:"code",label:"Stable code",hint:"Lowercase letters, numbers and hyphens. Cannot change after creation.",required:true},{key:"name_en",label:"English name",required:true},{key:"name_bn",label:"Bangla name",required:true},{key:"description_en",label:"English description",kind:"textarea",required:true},{key:"description_bn",label:"Bangla description",kind:"textarea",required:true},{key:"category",label:"Category",required:true},{key:"body_system",label:"Body system"},sourceField],
 aliases:[symptomField,localeField,expressionField,{key:"kind",label:"Alias type",kind:"select",options:aliasKind,default:"synonym"},sourceField],
 medical_terminology:[localeField,{key:"term",label:"Term",required:true},{key:"definition",label:"Definition",kind:"textarea",required:true},{key:"canonical_en",label:"English canonical label"},{key:"canonical_bn",label:"Bangla canonical label"},{key:"category",label:"Category"},sourceField],
 language_expressions:[localeField,expressionField,{key:"kind",label:"Expression use",kind:"select",options:["negation","duration","intensity","subject","conjunction","greeting","temporal","other"],default:"other"},sourceField],
 symptom_relationships:[{key:"from_symptom_id",label:"From concept",reference:"symptom",required:true},{key:"to_symptom_id",label:"To concept",reference:"symptom",required:true},{key:"kind",label:"Relationship",kind:"select",options:["related","broader","narrower"],default:"related"},sourceField],
 symptom_term_links:[symptomField,{key:"terminology_id",label:"Terminology",reference:"term",required:true},{key:"kind",label:"Relationship type",kind:"select",options:["body-system","category","vocabulary"],default:"vocabulary"},sourceField],
 specialty_mappings:[symptomField,{key:"specialty_id",label:"Existing specialty",reference:"specialties",required:true},{key:"priority",label:"Priority",kind:"number",default:0},sourceField],
 medicine_aliases:[{key:"medicine_id",label:"Existing medicine",reference:"medicines",required:true},localeField,expressionField,{key:"kind",label:"Reference type",kind:"select",options:["brand","generic","spelling","transliteration","synonym"],default:"spelling"},sourceField],
 follow_up_questions:[symptomField,localeField,{key:"text",label:"Question",kind:"textarea",required:true},{key:"text_en",label:"English alternative",kind:"textarea"},{key:"text_bn",label:"Bangla alternative",kind:"textarea"},{key:"response_type",label:"Answer format",kind:"select",options:["text","boolean","choice","number","duration"],default:"text"},{key:"sort_order",label:"Order",kind:"number",default:0},sourceField],
 response_templates:[{...localeField,options:["en","bn"]},{key:"kind",label:"Response type",kind:"select",options:["match","clarify","unsupported","unavailable","uncertainty"],default:"clarify"},{key:"text",label:"Plain-text draft template",kind:"textarea",required:true},sourceField],
 knowledge_sources:[{key:"code",label:"Source code",required:true},{key:"title",label:"Title",required:true},{key:"uri",label:"HTTPS source URL (optional)",kind:"url"},{key:"license",label:"License / permission",required:true},{key:"notes",label:"Verification notes",kind:"textarea",default:"Unreviewed development reference."},{key:"author",label:"Author"},{key:"publication_date",label:"Publication date",kind:"date"},{key:"source_version",label:"Source version"}],
 clinical_rules:[{key:"code",label:"Draft rule code",required:true},{key:"name",label:"Rule name",required:true},{key:"description",label:"Description",kind:"textarea"},sourceField]
};
const sectionTable:Record<string,Table>={"Medical Dictionary":"medical_terminology","Language Dictionary":"language_expressions","Banglish Dictionary":"aliases","Specialty Mapping":"specialty_mappings","Medicine References":"medicine_aliases","Follow-up Questions":"follow_up_questions","Response Templates":"response_templates","Knowledge Sources":"knowledge_sources","Clinical Rule Builder":"clinical_rules"};
function str(value:unknown){return typeof value==="string"?value:typeof value==="number"?String(value):"";}
function title(row:Row){return str(row.name_en||row.term||row.title||row.expression||row.name||row.text||row.code||row.kind||row.id);}
function short(id?:string){return id? id.slice(0,8):"—";}
function normal(value:string){return value.normalize("NFC").trim().replace(/\s+/gu," ").toLowerCase();}
function newId(){return crypto.randomUUID();}
function parseFeed(text:string):string{
 // Explicit structured lines only; no extraction from free text or clinical inference.
 const allowed=["code","english name","bangla name","english description","bangla description","category","body system","english aliases","bangla aliases","banglish aliases","source title","source url","source license"];
 const values:Record<string,string>={};
 for(const raw of text.trim().split(/\r?\n/u)){if(!raw.trim())continue;const at=raw.indexOf(":");if(at<1)throw Error("Use named fields, one per line.");const key=raw.slice(0,at).trim().toLowerCase();if(!allowed.includes(key)||key in values)throw Error("Unrecognized or repeated field: "+key);values[key]=raw.slice(at+1).trim();}
 for(const key of ["code","english name","bangla name","english description","bangla description","category","source title","source license"])if(!values[key])throw Error("Required structured field missing: "+key);
 const sourceId=newId(),symptomId=newId();
 const bundle={knowledge_sources:[{id:sourceId,code:"feed-"+sourceId.slice(0,8),title:values["source title"],uri:values["source url"]||null,license:values["source license"],verification_status:"unreviewed",notes:"Structured draft feed; no clinical verification."}],symptoms:[{id:symptomId,code:values.code,name_en:values["english name"],name_bn:values["bangla name"],description_en:values["english description"],description_bn:values["bangla description"],category:values.category,body_system:values["body system"]||null,status:"draft",source_id:sourceId,review_status:"draft"}],aliases:[] as Row[]};
 for(const [key,locale] of [["english aliases","en"],["bangla aliases","bn"],["banglish aliases","banglish"]] as const)for(const expression of [...new Set((values[key]||"").split(/[,;]+/u).map(s=>s.trim()).filter(Boolean))])bundle.aliases.push({id:newId(),symptom_id:symptomId,locale,expression,normalized_expression:normal(expression),kind:locale==="banglish"?"transliteration":"synonym",source_id:sourceId,status:"active",review_status:"draft"});
 return JSON.stringify(bundle,null,2);
}
const feedTemplate="Code: demo-lexical-term\nEnglish name: Demo lexical term\nBangla name: পরীক্ষামূলক শব্দ\nEnglish description: Original development vocabulary only\nBangla description: পরীক্ষার জন্য শব্দ\nCategory: development\nBody system: general\nEnglish aliases: demo wording, sample wording\nBangla aliases: পরীক্ষার শব্দ\nBanglish aliases: demo shobdo\nSource title: Original synthetic example\nSource URL: \nSource license: Original project-authored development example";
function download(text:string,format:string){const url=URL.createObjectURL(new Blob([text],{type:format==="csv"?"text/csv":"application/json"}));const a=document.createElement("a");a.href=url;a.download="hcc-brain-knowledge."+format;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
async function request(body:Record<string,unknown>):Promise<unknown>{
 const response=await fetch("/api/admin/brain-studio",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),cache:"no-store"});
 const result=await response.json() as {ok:boolean;data?:unknown;error?:unknown};
 if(!response.ok||!result.ok) throw Error(typeof result.error==="string"?result.error:"Brain Studio service unavailable");
 return result.data;
}
function rowOptions(data:StudioData,reference:Field["reference"]):Reference[]{
 if(reference==="source")return data.records.knowledge_sources.map(r=>({id:str(r.id),name:title(r)}));
 if(reference==="symptom")return data.records.symptoms.map(r=>({id:str(r.id),name:title(r)}));
 if(reference==="term")return data.records.medical_terminology.map(r=>({id:str(r.id),name:title(r)}));
 return reference==="specialties"||reference==="medicines"? data.directoryReferences?.[reference]??[]:[];
}
function initial(table:Table,row?:Row,extra?:Row):Row{
 const base:Row={};
 if(table==="clinical_rules"&&row?.definition&&typeof row.definition==="object"){const def=row.definition as Row;const condition=def.condition as Row|undefined;if(condition?.op==="candidate-id"){base.condition_code=condition.value;base.condition_logic="single";}else if(condition?.op==="NOT"){base.condition_logic="NOT";base.condition_code=(condition.condition as Row)?.value;}else if(condition?.op==="AND"||condition?.op==="OR"){base.condition_logic=condition.op;const clauses=condition.conditions as Row[];base.condition_code=clauses[0]?.value;base.condition_code_2=clauses[1]?.value;}}
 for(const field of fields[table]??[]) if(field.default!==undefined)base[field.key]=field.default;
 return {...base,...row,...extra};
}
function FieldInput({field,value,onChange,data,disabled}:{field:Field;value:unknown;onChange:(value:unknown)=>void;data:StudioData;disabled?:boolean}){
 const id="field-"+field.key;
 return <label className={styles.field} htmlFor={id}><span>{field.label}{field.required&&<b> *</b>}</span>
 {field.reference?<select id={id} value={str(value)} required={field.required} disabled={disabled} onChange={e=>onChange(e.target.value)}>
  <option value="">Choose {field.label.toLowerCase()}</option>{rowOptions(data,field.reference).map(option=><option value={option.id} key={option.id}>{option.name}</option>)}
 </select>:field.kind==="select"?<select id={id} value={str(value)} required={field.required} disabled={disabled} onChange={e=>onChange(e.target.value)}>
  <option value="">Choose an option</option>{field.options?.map(option=><option key={option}>{option}</option>)}
 </select>:field.kind==="textarea"?<textarea id={id} rows={3} value={str(value)} required={field.required} disabled={disabled} onChange={e=>onChange(e.target.value)}/>:<input id={id} value={str(value)} type={field.kind==="number"?"number":field.kind==="url"?"url":field.kind==="date"?"date":"text"} required={field.required} disabled={disabled} onChange={e=>onChange(field.kind==="number"?Number(e.target.value):e.target.value)}/>}
 {field.hint&&<small>{field.hint}</small>}</label>;
}
type EditorState={table:Table;row:Row;existing:boolean;tagInput?:string};
function normalizeRow(editor:EditorState):Row{
 const row={...editor.row};
 // Only send columns permitted in the typed import/schema contract, not returned version metadata.
 for(const key of ["version_id","created_at","updated_at","reviewer","effective_at","archived_at"])delete row[key];
 for(const key of Object.keys(row)) if(row[key]===""&&!["notes"].includes(key))delete row[key];
 if(editor.table==="symptoms")row.status="draft";
 if(editor.table==="knowledge_sources"){row.verification_status="unreviewed";row.uri=row.uri??null;row.notes=row.notes??"";}
 else row.review_status="draft";
 if(["aliases","medicine_aliases","language_expressions"].includes(editor.table))row.normalized_expression=normal(str(row.expression));
 if(editor.table==="aliases")row.status=row.status??"active";
 if(editor.table==="specialty_mappings")row.publication_status="draft";
 if(editor.table==="response_templates"){row.safe_markup="plain";row.allowed_variables=[];}
 if(editor.table==="clinical_rules"){
  const code=str(row.code);
  const first={op:"candidate-id",value:str(row.condition_code)};
  const second={op:"candidate-id",value:str(row.condition_code_2)};
  const logic=str(row.condition_logic)||"single";
  const condition=logic==="NOT"?{op:"NOT",condition:first}:logic==="AND"||logic==="OR"?{op:logic,conditions:[first,second]}:first;
  const definition={id:code,version:1,scope:"synthetic-nonclinical",condition,priority:0,expectedContext:"synthetic-development",action:{kind:"record-fixture-marker",markerId:"studio-draft-marker"},sourceReferences:[str(row.source_id)],reviewStatus:"draft",clinicalReviewer:null,publicationStatus:"draft"};
  row.rule_version=1;row.definition=definition;row.publication_status="draft";delete row.condition_code;delete row.condition_code_2;delete row.condition_logic;
 }
 return row;
}
export default function BrainStudio({actorRole}:{actorRole?:string}={}){
 const [data,setData]=useState<StudioData|null>(null),[section,setSection]=useState("Dashboard"),[open,setOpen]=useState<string[]>(["Overview","Knowledge","Intelligence","Testing","Management"]);
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[query,setQuery]=useState(""),[statusFilter,setStatusFilter]=useState("all"),[editor,setEditor]=useState<EditorState|null>(null);
 const [feedInput,setFeedInput]=useState("");
 const [evaluation,setEvaluation]=useState<Row|null>(null);
 const [aliasTags,setAliasTags]=useState<{en:string;bn:string;banglish:string}>({en:"",bn:"",banglish:""}),[importInput,setImportInput]=useState(""),[format,setFormat]=useState<"json"|"csv">("json"),[report,setReport]=useState<Row|null>(null),[description,setDescription]=useState(""),[selectedSymptom,setSelectedSymptom]=useState("");
 const read=useCallback(async(versionId?:string)=>{
  setBusy(true);setError("");
  try{const value=await request({operation:"read",versionId}) as StudioData;setData(value);return value;}catch(err){setError(err instanceof Error?err.message:"Unavailable");return null;}finally{setBusy(false);}
 },[]);
 useEffect(()=>{void read();},[read]);
 useEffect(()=>{let live=true;if(data&&section==="Dashboard")request({operation:"get-intelligence"}).then(result=>{if(live)setEvaluation(result as Row);}).catch(()=>{if(live)setEvaluation(null);});return()=>{live=false;};},[data?.revision,section]);
 useEffect(()=>{if(!editor)return;const key=(event:KeyboardEvent)=>{if(event.key==="Escape"&&!busy)setEditor(null);};document.addEventListener("keydown",key);return()=>document.removeEventListener("keydown",key);},[editor,busy]);
 const version=data?.versions.find(v=>v.id===data.versionId);
 const role=data?.actorRole??actorRole;
 const mayEdit=role==="editor"||role==="administrator";
 const writable=version?.status==="draft"&&mayEdit;
 const mutate=async(mutation:Record<string,unknown>,base=data)=>{
  if(!base)throw Error("No knowledge version selected");
  const fresh=await request({operation:"mutate",versionId:base.versionId,mutation:{versionId:base.versionId,expectedRevision:base.revision,...mutation}}) as StudioData;
  setData(fresh);return fresh;
 };
 const run=async(action:()=>Promise<unknown>,message?:string)=>{
  setBusy(true);setNotice("");setError("");
  try{await action();if(message)setNotice(message);}catch(err){setError(err instanceof Error?err.message:"Operation failed");}finally{setBusy(false);}
 };
 function navigate(target:string){setSection(target);setQuery("");setStatusFilter("all");setEditor(null);setNotice("");setError("");setReport(null);}
 function start(table:Table,row?:Row,extra?:Row){setEditor({table,row:initial(table,row,extra),existing:Boolean(row)});setAliasTags({en:"",bn:"",banglish:""});}
 async function submitEditor(event:FormEvent){
  event.preventDefault();if(!editor)return;
  await run(async()=>{
   const row=normalizeRow(editor);
   if(!row.id){row.id=newId();setEditor(old=>old?{...old,row:{...old.row,id:row.id}}:null);}
   let fresh=await mutate({action:"save",table:editor.table,row});
   if(editor.table==="symptoms"){
    // Aliases are draft knowledge with their own provenance. Distinct records are saved with version checks.
    for(const language of ["en","bn","banglish"] as const){
     const values=[...new Set(aliasTags[language].split(/[\n,;]+/u).map(x=>x.trim()).filter(Boolean))];
     for(const expression of values){
      if(fresh.records.aliases.some(x=>x.symptom_id===row.id&&x.locale===language&&x.normalized_expression===normal(expression)))continue;
      fresh=await mutate({action:"save",table:"aliases",row:{id:newId(),source_id:row.source_id,symptom_id:row.id,locale:language,expression,normalized_expression:normal(expression),kind:language==="banglish"?"transliteration":"synonym",status:"active",review_status:"draft"}},fresh);
     }
    }
    setSelectedSymptom(str(row.id));
   }
   setEditor(null);setAliasTags({en:"",bn:"",banglish:""});
  },"Draft record saved.");
 }
 const rows=data?.records;
 const aliasCount=(lang:string)=>rows?.aliases.filter(r=>r.locale===lang).length??0;
 const recent=useMemo(()=>data?.audit.slice(0,6)??[],[data]);
 const canEdit=Boolean(writable&&!busy);
 function showRecords(table:Table,override?:Row[]){
  if(!data)return null;
  const records=(override??data.records[table]).filter(row=>{
   const matches=!query||JSON.stringify(row).toLowerCase().includes(query.toLowerCase());
   return matches&&(statusFilter==="all"||str(row.status||row.review_status)===statusFilter);
  });
  return <section className={styles.panel}><div className={styles.panelHeading}><div><h2>{section}</h2><p>{records.length} records · {writable?"Editable draft":"Read-only version"}</p></div><button className={styles.primary} disabled={!canEdit} onClick={()=>start(table,undefined,table==="aliases"&&section==="Banglish Dictionary"?{locale:"banglish",kind:"transliteration"}:undefined)}>＋ Add {table==="symptoms"?"symptom":"record"}</button></div>
  <div className={styles.filter}><input aria-label="Search records" placeholder="Search records…" value={query} onChange={e=>setQuery(e.target.value)}/>{table==="symptoms"&&<select aria-label="Filter status" value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="all">All statuses</option><option value="draft">Draft</option><option value="active">Active</option><option value="retired">Archived</option></select>}</div>
  <div className={styles.records}>{records.length?records.map(row=><div className={styles.record} key={str(row.id)}><div><strong>{title(row)}</strong><small>{str(row.name_bn||row.locale||row.category||row.code||row.kind)} {row.review_status?" · "+str(row.review_status):""}</small>{table==="symptoms"&&<small>{str(row.body_system)||"No body system"} · {data.records.aliases.filter(a=>a.symptom_id===row.id).length} aliases · {str(row.status)}</small>}</div><div className={styles.actions}>
  {table==="symptoms"&&<button onClick={()=>setSelectedSymptom(str(row.id))}>Details</button>}
  <button disabled={!canEdit||row.status==="retired"} onClick={()=>start(table,row)}>Edit</button>
  {table==="symptoms"?<button disabled={!canEdit} onClick={()=>void run(()=>mutate({action:row.status==="retired"?"restore-symptom":"archive-symptom",id:row.id}),row.status==="retired"?"Restored draft concept.":"Archived draft concept.")}>{row.status==="retired"?"Restore":"Archive"}</button>:<button disabled={!canEdit} onClick={()=>{if(window.confirm("Remove this draft record? Linked records may prevent removal."))void run(()=>mutate({action:"remove",table,id:row.id}),"Draft record removed.");}}>Remove</button>}
  </div></div>):<p className={styles.empty}>No matching records in this version.</p>}</div></section>;
 }
 const linked=rows?.symptoms.find(s=>s.id===selectedSymptom);
 function detail(){return data&&linked&&section==="Symptom Library"?<section className={styles.panel}><div className={styles.panelHeading}><div><span className={styles.eyebrow}>Concept detail</span><h2>{title(linked)} · {str(linked.name_bn)}</h2><p>Stable ID: {str(linked.id)} · {str(linked.code)}</p></div><button onClick={()=>setSelectedSymptom("")}>Close</button></div><p>{str(linked.description_en)}</p><p lang="bn">{str(linked.description_bn)}</p><p>Source: {title(data.records.knowledge_sources.find(s=>s.id===linked.source_id)??{})||"Unavailable"}</p>
 <div className={styles.heading}><h3>Aliases</h3><button disabled={!canEdit} onClick={()=>start("aliases",undefined,{symptom_id:linked.id,source_id:linked.source_id})}>＋ Add alias</button></div>
 <div className={styles.tags}>{data.records.aliases.filter(a=>a.symptom_id===linked.id).map(a=><div className={styles.tag} key={str(a.id)}>{str(a.expression)} <small>{str(a.locale)}</small><button disabled={!canEdit} onClick={()=>start("aliases",a)} aria-label={"Edit "+str(a.expression)}>✎</button></div>)}</div>
 <div className={styles.heading}><h3>Relationships</h3><button disabled={!canEdit} onClick={()=>start("symptom_relationships",undefined,{from_symptom_id:linked.id,source_id:linked.source_id})}>＋ Add relationship</button></div>
 <div className={styles.records}>{data.records.symptom_relationships.filter(r=>r.from_symptom_id===linked.id||r.to_symptom_id===linked.id).map(r=><div className={styles.record} key={str(r.id)}><span>{str(r.kind)} · {title(data.records.symptoms.find(s=>s.id===(r.from_symptom_id===linked.id?r.to_symptom_id:r.from_symptom_id))??{})}</span><button disabled={!canEdit} onClick={()=>start("symptom_relationships",r)}>Edit</button></div>)}</div>
 <div className={styles.heading}><h3>Related vocabulary</h3><button disabled={!canEdit} onClick={()=>start("symptom_term_links",undefined,{symptom_id:linked.id,source_id:linked.source_id})}>＋ Link term</button></div>
 <div className={styles.tags}>{data.records.symptom_term_links.filter(r=>r.symptom_id===linked.id).map(r=><div className={styles.tag} key={str(r.id)}>{title(data.records.medical_terminology.find(s=>s.id===r.terminology_id)??{})}<button disabled={!canEdit} onClick={()=>start("symptom_term_links",r)}>Edit</button></div>)}</div>
 <h3>Previous revisions</h3><p>Use Version History to inspect immutable snapshots. {data.versions.length} version(s) available.</p></section>:null;}
 function renderContent(){
  if(!data||!rows)return <div className={styles.panel}><h2>{busy?"Loading knowledge workspace…":"Knowledge store unavailable"}</h2><p>No fabricated data is displayed. The service must be available to manage knowledge.</p><button onClick={()=>void read()} disabled={busy}>Retry connection</button></div>;
  if(["System Status","Staging Assistant","Staging Releases"].includes(section))return <StagingReleasePanel studioVersionId={data.versionId} section={section}/>;
  if(section==="Clinical Rule Builder"||section==="Clinical Evaluation")return <ClinicalStudioPanel section={section} versionId={data.versionId} versionStatus={version?.status??""} revision={data.revision} actorRole={role} onRefresh={()=>read(data.versionId)} request={request}/>;
  if(intelligenceSections.includes(section))return <IntelligencePanel section={section} versionId={data.versionId} records={rows} revision={data.revision} versions={data.versions} onRefresh={()=>read(data.versionId)} request={request}/>;
  if(section==="Dashboard"||section==="Knowledge Overview"){
   const latest=((evaluation?.batches as {runs?:Row[]}|undefined)?.runs??[])[0];
   const configCount=((evaluation?.configs as {revisions?:Row[]}|undefined)?.revisions??[]).length;
   const metrics:[string,number|string][]=[["Symptom concepts",rows.symptoms.length],["Medical terms",rows.medical_terminology.length],["English aliases",aliasCount("en")],["Bangla aliases",aliasCount("bn")],["Banglish aliases",aliasCount("banglish")],["Language expressions",rows.language_expressions.length],["Draft clinical rules",rows.clinical_rules.length],["Pending reviews",data.versions.filter(v=>v.status==="in_review"||v.status==="submitted").length],["Published versions",data.versions.filter(v=>v.status==="published").length],["Vocabulary conflicts",data.conflicts.length],["Source references",rows.knowledge_sources.length],["Search config revisions",evaluation?configCount:"Unavailable"],["Latest batch",latest?str(latest.passed)+"/"+str(latest.cases)+" passed":"Not measured"],["Latest F1",typeof latest?.f1==="number"?(latest.f1*100).toFixed(1)+"%":"Not measured"]];
   return <><div className={styles.hero}><div><span className={styles.eyebrow}>HCC Brain / Knowledge workspace</span><h2>Meet your knowledge base.</h2><p>Edit drafts, inspect linguistic evidence and prepare changes for qualified review. Clinical decisions remain disabled.</p></div><span className={styles.heroIcon} aria-hidden="true">◎</span></div><div className={styles.metricGrid}>{metrics.map(([label,value])=><div className={styles.metric} key={label}><small>{label}</small><strong>{value}</strong></div>)}</div><section className={styles.panel}><h2>Quick actions</h2><div className={styles.quick}>{[["Add symptom","Symptom Library"],["Add vocabulary","Banglish Dictionary"],["Import knowledge","Knowledge Import"],["Test Brain","Brain Playground"],["Review changes","Review Queue"]].map(([label,target])=><button key={target} onClick={()=>{navigate(target);if(target==="Symptom Library"&&canEdit)start("symptoms");if(target==="Banglish Dictionary"&&canEdit)start("aliases",undefined,{locale:"banglish",kind:"transliteration"});}}>{label} <span>↗</span></button>)}</div></section><section className={styles.panel}><h2>Recent activity</h2>{recent.length?recent.map((r,i)=><p key={str(r.id)||i}>{str(r.action||r.entity||"Knowledge change")} <small>{str(r.created_at||r.at)}</small></p>):<p>No audit activity in this workspace.</p>}</section></>;
  }
  if(section==="System Status"||section==="Settings")return <section className={styles.panel}><h2>{section}</h2><div className={styles.statusLine}><span>Knowledge service</span><strong>Connected</strong></div><div className={styles.statusLine}><span>Version</span><strong>{short(data.versionId)} · {version?.status}</strong></div><div className={styles.statusLine}><span>Provider</span><strong>{data.providerStatus??"Isolated admin workspace"}</strong></div><div className={styles.statusLine}><span>Clinical decision engine</span><strong>Disabled</strong></div><div className={styles.statusLine}><span>Live Assistant integration</span><strong>Not connected</strong></div><p>Search configuration is managed in Intelligence. Production activation and clinical approval are intentionally unavailable.</p><button onClick={()=>navigate("Search Configuration")}>Open configuration</button></section>;
  if(section==="Symptom Library")return <>{detail()}{showRecords("symptoms")}</>;
  if(section==="Body Systems"){const counts=new Map<string,number>();for(const row of rows.symptoms){const key=str(row.body_system)||"Not assigned";counts.set(key,(counts.get(key)??0)+1);}return <><section className={styles.panel}><h2>Body systems</h2><p>Categories come from the selected knowledge version; edit the associated concept to change its body system.</p><div className={styles.metricGrid}>{Array.from(counts).map(([name,n])=><button className={styles.metric} key={name} onClick={()=>{navigate("Symptom Library");setQuery(name);}}><small>{name}</small><strong>{n}</strong></button>)}</div></section>{showRecords("symptom_term_links",rows.symptom_term_links.filter(r=>r.kind==="body-system"))}</>;}
  if(sectionTable[section])return <>{section==="Clinical Rule Builder"&&<div className={styles.warning}>Only declarative non-clinical draft markers may be saved. Clinical actions, prescribing, diagnosis and publication are disabled.</div>}{section==="Specialty Mapping"&&<div className={styles.warning}>Draft references only; no clinical specialty recommendations.</div>}{showRecords(sectionTable[section],section==="Banglish Dictionary"?rows.aliases.filter(r=>r.locale==="banglish"):undefined)}</>;
  if(section==="Version History"||section==="Review Queue")return <section className={styles.panel}><div className={styles.panelHeading}><div><h2>{section}</h2><p>Draft versions are isolated. Submitted versions cannot be published from this workspace.</p></div></div><label className={styles.field}>Draft description<input value={description} onChange={e=>setDescription(e.target.value)} placeholder="Describe the proposed knowledge update"/></label><div className={styles.actions}><button disabled={busy||!mayEdit} onClick={()=>void run(()=>mutate({action:"create-draft",description:description||"New knowledge draft"}),"New draft created.")}>＋ New empty draft</button><button disabled={busy||!mayEdit} onClick={()=>void run(()=>mutate({action:"fork",description:description||"Forked draft"}),"Draft fork created.")}>Fork selected version</button><button disabled={busy||(!mayEdit&&role!=="publisher")} onClick={()=>void run(()=>mutate({action:"prepare-rollback",description:description||"Rollback preparation draft"}),"Rollback draft prepared; no activation.")}>Prepare rollback draft</button><button className={styles.primary} disabled={!canEdit} onClick={()=>void run(()=>mutate({action:"submit-review",description:description||"Submitted for review"}),"Submitted for review. Clinical approval remains pending.")}>Submit for review</button>{role==="reviewer"&&<button disabled={busy||version?.status!=="in_review"} onClick={()=>void run(()=>mutate({action:"request-changes",description:description||"Editorial changes requested"}),"Changes requested.")}>Request changes</button>}</div><div className={styles.records}>{data.versions.map(v=><div className={styles.record} key={v.id}><div><strong>{v.description||"Knowledge version"}</strong><small>{short(v.id)} · {v.status} · {v.created_at??""}</small>{v.replaces_version_id&&<small>Based on {short(v.replaces_version_id)}</small>}</div><button disabled={busy||v.id===data.versionId} onClick={()=>void read(v.id)}>{v.id===data.versionId?"Selected":"Inspect"}</button></div>)}</div>{section==="Review Queue"&&<p>Clinical authorization and live publishing are intentionally unavailable.</p>}</section>;
  if(section==="Audit Logs")return <section className={styles.panel}><h2>Audit logs</h2><p>Administrative knowledge activity only. No patient conversation data.</p><div className={styles.records}>{data.audit.length?data.audit.map((r,i)=><div className={styles.record} key={str(r.id)||i}><div><strong>{str(r.action||"Knowledge event")}</strong><small>{str(r.entity)} · {str(r.created_at||r.timestamp||r.at)}</small></div><small>{short(str(r.version_id))}</small></div>):<p>No audit events yet.</p>}</div></section>;
  if(section==="Knowledge Import"||section==="Knowledge Export")return <section className={styles.panel}><h2>{section}</h2><p>Only knowledge metadata; never upload patient information, personal histories or secrets. CSV uses entity,row_json records.</p><label className={styles.field}>Format<select value={format} onChange={e=>{setFormat(e.target.value as "json"|"csv");setReport(null);}}><option>json</option><option>csv</option></select></label>{section==="Knowledge Import"?<><details><summary>Feed knowledge with labeled text</summary><p>Paste the structured fields below. The preview creates an unreviewed draft concept and source, not a clinical rule.</p><button onClick={()=>setFeedInput(feedTemplate)}>Use synthetic example</button><label className={styles.field}>Structured knowledge text<textarea rows={9} value={feedInput} onChange={e=>setFeedInput(e.target.value)} placeholder="Code: ..."/></label><button disabled={!feedInput.trim()||busy} onClick={()=>{try{setImportInput(parseFeed(feedInput));setFormat("json");setReport(null);setError("");setNotice("Structured preview ready. Validate the generated draft before import.");}catch(err){setError(err instanceof Error?err.message:"Invalid structured feed");}}}>Generate import preview</button></details><label className={styles.field}>Upload file<input type="file" accept=".json,.csv" onChange={async e=>{const file=e.target.files?.[0];if(file&&file.size>2_000_000){setError("File exceeds 2 MB.");return;}if(file){setImportInput(await file.text());setReport(null);setFormat(file.name.endsWith(".csv")?"csv":"json");}}}/></label><label className={styles.field}>Or paste knowledge records<textarea rows={8} value={importInput} onChange={e=>{setImportInput(e.target.value);setReport(null);}}/></label><div className={styles.actions}><button disabled={busy||!mayEdit||!importInput} onClick={()=>void run(async()=>setReport(await request({operation:"dryRun",versionId:data.versionId,input:importInput,format}) as Row),"Dry-run complete.")}>Validate dry-run</button><button className={styles.primary} disabled={!canEdit||report?.valid!==true} onClick={()=>void run(()=>mutate({action:"import",input:importInput,format}),"Knowledge imported into draft.")}>Import validated draft</button></div>{report&&<div className={styles.output}><strong>{report.valid===true?"Ready to import":"Validation issues"}</strong><pre>{JSON.stringify({counts:report.counts,summary:report.summary,errors:report.errors,conflicts:report.conflicts},null,2)}</pre></div>}</>:<button className={styles.primary} disabled={busy} onClick={()=>void run(async()=>{const result=await request({operation:"export",versionId:data.versionId,format});const value=typeof result==="string"?result:str((result as Row).content||(result as Row).text||JSON.stringify(result));download(value,format);},"Knowledge export downloaded.")}>Download {format.toUpperCase()}</button>}</section>;
  return <section className={styles.panel}><h2>{section}</h2><p>Section unavailable.</p></section>;
 }
 return <div className={styles.studio}><header className={styles.top}><div><span className={styles.eyebrow}>Healthcare Central Bangladesh / Admin</span><h1>Brain Studio</h1><p>Knowledge management &amp; language intelligence</p></div><div className={styles.version}><span className={styles.badge}>Development only</span><label>Knowledge version<select value={data?.versionId??""} disabled={!data||busy} onChange={e=>void read(e.target.value)}>{data?.versions.map(v=><option key={v.id} value={v.id}>{short(v.id)} · {v.status}</option>)}</select></label></div></header><div className={styles.layout}><nav className={styles.nav} aria-label="Brain Studio sections">{navigation.map(([group,sections])=><div key={group} className={styles.navGroup}><button className={styles.group} aria-expanded={open.includes(group)} onClick={()=>setOpen(x=>x.includes(group)?x.filter(v=>v!==group):[...x,group])}>{group}<span>{open.includes(group)?"−":"+"}</span></button>{open.includes(group)&&sections.map(name=><button key={name} className={section===name?styles.activeNav:styles.navItem} aria-current={section===name?"page":undefined} onClick={()=>navigate(name)}>{name}</button>)}</div>)}</nav><main className={styles.main}><div className={styles.breadcrumb}>Brain Studio <span>›</span> {section}</div>{error&&<div role="alert" className={styles.error}>{error}</div>}{notice&&<div role="status" className={styles.notice}>{notice}</div>}{busy&&<div role="status" className={styles.loading}>Updating workspace…</div>}{renderContent()}</main></div>
 {editor&&data&&<div className={styles.overlay} onMouseDown={e=>{if(e.target===e.currentTarget&&!busy)setEditor(null);}}><div className={styles.modal} role="dialog" aria-modal="true" aria-label={editor.existing?"Edit record":"Create draft record"}><div className={styles.panelHeading}><div><span className={styles.eyebrow}>Draft editor</span><h2>{editor.existing?"Edit":"Create"} {editor.table==="symptoms"?"symptom":editor.table.replaceAll("_"," ")}</h2>{editor.existing&&<small>Stable ID: {str(editor.row.id)}</small>}</div><button onClick={()=>setEditor(null)} disabled={busy} aria-label="Close editor">×</button></div>{error&&<div role="alert" className={styles.error}>{error}</div>}<form onSubmit={submitEditor}><div className={styles.formGrid}>{(fields[editor.table]??[]).map(f=><FieldInput key={f.key} field={f} value={editor.row[f.key]} data={data} disabled={busy||(editor.existing&&editor.table==="symptoms"&&f.key==="code")} onChange={value=>setEditor(old=>old?{...old,row:{...old.row,[f.key]:value}}:null)}/>)}</div>
 {editor.table==="symptoms"&&<><h3>Alias tags</h3><p>Paste comma-separated or line-separated expressions. Existing aliases remain unchanged. The concept and each tag are separate revision-checked saves; retry any tag if a later write fails.</p><div className={styles.formGrid}>{(["en","bn","banglish"] as const).map(lang=><label key={lang} className={styles.field}>{lang==="en"?"English synonyms":lang==="bn"?"Bangla synonyms":"Banglish expressions"}<textarea rows={2} value={aliasTags[lang]} placeholder="One expression per line" onChange={e=>setAliasTags(old=>({...old,[lang]:e.target.value}))}/><div className={styles.tags}>{aliasTags[lang].split(/[\n,;]+/u).filter(x=>x.trim()).map((x,i)=><span className={styles.tag} key={i}>{x.trim()}</span>)}</div></label>)}</div></>}
 {editor.table==="clinical_rules"&&<><label className={styles.field}>Condition operator<select value={str(editor.row.condition_logic)||"single"} onChange={e=>setEditor(old=>old?{...old,row:{...old.row,condition_logic:e.target.value}}:null)}><option value="single">Single candidate</option><option value="AND">AND · Both candidates</option><option value="OR">OR · Either candidate</option><option value="NOT">NOT · Candidate absent</option></select></label><label className={styles.field}>Synthetic marker condition (candidate concept)<select required value={str(editor.row.condition_code)} onChange={e=>setEditor(old=>old?{...old,row:{...old.row,condition_code:e.target.value}}:null)}><option value="">Select a concept</option>{data.records.symptoms.map(r=><option key={str(r.id)} value={str(r.id)}>{title(r)}</option>)}</select><small>Non-clinical marker only. No medication or diagnostic actions.</small></label>{["AND","OR"].includes(str(editor.row.condition_logic))&&<label className={styles.field}>Second candidate<select required value={str(editor.row.condition_code_2)} onChange={e=>setEditor(old=>old?{...old,row:{...old.row,condition_code_2:e.target.value}}:null)}><option value="">Select a concept</option>{data.records.symptoms.map(r=><option key={str(r.id)} value={str(r.id)}>{title(r)}</option>)}</select></label>}</>}
 <div className={styles.modalActions}><button type="button" onClick={()=>setEditor(null)} disabled={busy}>Cancel</button><button className={styles.primary} type="submit" disabled={busy}>{busy?"Saving…":"Save draft"}</button></div></form></div></div>}</div>;
}
