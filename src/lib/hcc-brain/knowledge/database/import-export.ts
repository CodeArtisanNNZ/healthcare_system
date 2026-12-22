import { z } from 'zod';
import { clinicalRuleSchema } from '../../contracts/clinical-rule';
import { languageSchema } from '../../contracts/input';

// Administrative tooling only. No patient records, arbitrary SQL, or live application wiring.
const uuid = z.string().uuid();
const text = (max: number) => z.string().trim().min(1).max(max);
const normalized = (s: string) => s.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase();
const review = { review_status: z.literal("draft").optional() };
const base = { id: uuid, source_id: uuid };
const optionalText=(n:number)=>text(n).nullable().optional();
const jsonObject=z.record(z.string().max(80),z.unknown()).refine(v=> JSON.stringify(v).length<=10000);
const jsonArray=z.array(z.unknown()).max(100).refine(v=>JSON.stringify(v).length<=10000);
const expression = { locale: languageSchema, expression: text(120), normalized_expression: text(120) };
export const tables = {
  knowledge_sources: z.object({ id: uuid, code: text(80), title: text(200), uri: z.string().url().max(500).refine(x=>x.startsWith('https://')).nullable(), license: text(200), verification_status: z.literal('unreviewed'), notes: z.string().max(500),author:optionalText(200),publication_date:z.string().date().nullable().optional(),category:optionalText(120),accessed_at:z.string().datetime({offset:true}).nullable().optional(),source_version:optionalText(120) }).strict(),
  symptoms: z.object({ ...base, code: z.string().regex(/^[a-z][a-z0-9-]{0,79}$/), name_en: text(150), name_bn: text(150), description_en: text(500), description_bn: text(500), category: text(80), body_system: text(80).nullable().optional(), status: z.literal('draft'),...review }).strict(),
  aliases: z.object({ ...base, symptom_id: uuid, ...expression, kind: z.enum(['canonical','synonym','spelling','regional','colloquial','transliteration','abbreviation']),status:z.enum(['active','inactive']).optional(),...review }).strict(),
  language_expressions: z.object({ ...base, ...expression, kind: text(80),...review }).strict(),
  medical_terminology: z.object({ ...base, locale: languageSchema, term: text(120), definition: text(500),canonical_en:optionalText(150),canonical_bn:optionalText(150),banglish_aliases:z.array(text(120)).max(20).optional(),category:optionalText(80),external_ids:jsonObject.optional(),...review }).strict(),
  symptom_relationships: z.object({ ...base, from_symptom_id: uuid, to_symptom_id: uuid, kind: z.enum(['related','broader','narrower']),...review }).strict(),
  specialty_mappings: z.object({ ...base, symptom_id: uuid, specialty_id: uuid, review_status: z.literal('draft'),context:jsonObject.optional(),conditions:jsonObject.optional(),priority:z.number().int().min(0).max(10000).optional(),publication_status:z.literal('draft').optional() }).strict(),
  medicine_aliases: z.object({ ...base, medicine_id: uuid, ...expression,kind:z.enum(['brand','generic','spelling','transliteration','synonym']).optional(),...review }).strict(),
  clinical_rules: z.object({ ...base, code: text(80), rule_version: z.number().int().positive(), definition: clinicalRuleSchema, review_status: z.literal('draft'),name:text(150).optional(),description:optionalText(500),population:jsonObject.optional(),context:jsonObject.optional(),exclusions:jsonArray.optional(),publication_status:z.literal('draft').optional(),review_due_at:z.string().datetime({offset:true}).nullable().optional() }).strict().refine(x => x.definition.reviewStatus === 'draft' && x.definition.publicationStatus === 'draft' && x.definition.clinicalReviewer === null, 'Only unreviewed draft rules may be imported'),
  follow_up_questions: z.object({ ...base, symptom_id: uuid, locale: languageSchema, text: text(200),text_en:optionalText(200),text_bn:optionalText(200),response_type:z.enum(['text','boolean','choice','number','duration']).optional(),options:jsonArray.optional(),category:optionalText(80),sort_order:z.number().int().optional(),...review }).strict(),
  response_templates: z.object({ ...base, locale: z.enum(['en','bn']), kind: z.enum(['match','clarify','unsupported','unavailable','uncertainty','medical-guidance']), text: text(400).refine(x=>!/[<>]/u.test(x)),allowed_variables:z.array(z.enum(['request_id','language','processing_status'])).max(3).optional(),safe_markup:z.literal('plain').optional(),...review }).strict().refine(row=>!(row.text.replace(/\{\{([a-z_]+)\}\}/gu,(placeholder,variable)=>row.allowed_variables?.includes(variable as 'request_id'|'language'|'processing_status')?'':placeholder).match(/[{}<>]/u)),'Unknown template variable'),
  symptom_term_links:z.object({...base,symptom_id:uuid,terminology_id:uuid,kind:z.enum(['body-system','category','vocabulary']),...review}).strict(),
} as const;
export type Table = keyof typeof tables;
export type KnowledgeBundle = { [K in Table]: z.infer<(typeof tables)[K]>[] };
const keys = Object.keys(tables) as Table[];
export function emptyBundle(): KnowledgeBundle { return Object.fromEntries(keys.map(k => [k, []])) as unknown as KnowledgeBundle; }
const LIMIT_BYTES = 2_000_000;
const LIMIT_ROWS = 5_000;
export type ImportIssue = { code: string; table?: Table; row?: number; detail: string; records?:number };
export type DryRun = { valid: boolean; counts: Record<Table, number>; errors: ImportIssue[]; conflicts: ImportIssue[]; bundle?: KnowledgeBundle };
export function summarizeDryRun(run: DryRun, imported = false) {
  const total = Object.values(run.counts).reduce((a,b)=>a+b,0);
  const invalid = new Set(run.errors.filter(x=>x.table && x.row).map(x=>x.table+':'+x.row)).size;
  const duplicateIssues=run.errors.filter(x=>x.code.startsWith('duplicate'));
  const duplicate = new Set(duplicateIssues.map(x=>x.table+':'+x.row)).size;
  return {total, validRecords:run.valid?total:Math.max(0,total-invalid), invalidRecords:invalid, duplicateIssues:duplicateIssues.length, duplicateRecords:duplicate, conflicts:run.conflicts.length, conflictingRecords:run.conflicts.reduce((n,i)=>n+(i.records??0),0), importedRecords:imported?total:0, batchValid:run.valid};
}
function parseCsv(input: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], cell = '', quoted = false, closed = false;
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (quoted) {
      if (c === '"' && input[i+1] === '"') { cell += '"'; i++; }
      else if (c === '"') { quoted = false; closed = true; }
      else cell += c;
    } else if (c === '"' && cell === '' && !closed) quoted = true;
    else if (c === ',' || c === '\r' || c === '\n') {
      row.push(cell); cell = ''; closed = false;
      if (c !== ',') { if (c === '\r' && input[i+1] === '\n') i++; rows.push(row); row = []; }
    } else { if (closed || c === '"') throw Error('Malformed CSV quote'); cell += c; }
    if (rows.length > LIMIT_ROWS + 1 || row.length > 2) throw Error('CSV limit exceeded');
  }
  if (quoted) throw Error('Unclosed CSV quote');
  if (cell || row.length || closed) { row.push(cell); rows.push(row); }
  return rows;
}
function decode(input: string, format: 'json'|'csv'): unknown {
  if (Buffer.byteLength(input, 'utf8') > LIMIT_BYTES) throw Error('File exceeds two megabytes');
  if (format === 'json') {const decoded=JSON.parse(input); return decoded?.version && decoded?.records ? decoded.records : decoded;}
  const rows = parseCsv(input.replace(/^\uFEFF/u, ''));
  if (rows.shift()?.join(',') !== 'entity,row_json') throw Error('CSV must have entity,row_json header');
  const result: Record<string, unknown[]> = Object.fromEntries(keys.map(k => [k, []]));
  for (const row of rows) {
    if(row.length===2 && row[0]==='version') { JSON.parse(row[1]); continue; }
    if (row.length !== 2 || !keys.includes(row[0] as Table)) throw Error('Unknown CSV entity or column count');
    result[row[0]].push(JSON.parse(row[1]));
  }
  return result;
}
export function dryRunKnowledge(input: string, format: 'json'|'csv'): DryRun {
  const counts = Object.fromEntries(keys.map(k => [k, 0])) as Record<Table, number>;
  const errors: ImportIssue[] = [], conflicts: ImportIssue[] = [];
  const bundle = emptyBundle();
  let data: unknown;
  try { data = decode(input, format); } catch { return { valid: false, counts, errors: [{ code: 'format', detail: 'Malformed or over-limit input' }], conflicts }; }
  const queue:Array<[unknown,number]>=[[data,0]];
  let nodes=0;
  while(queue.length) {
    const [node,depth]=queue.pop()!;
    if(++nodes>150000 || depth>25) return {valid:false,counts,errors:[{code:'limit',detail:'Structure exceeds depth or node limit'}],conflicts};
    if(node!==null && typeof node==='object') for(const value of Object.values(node)) queue.push([value,depth+1]);
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { valid: false, counts, errors: [{code:'format', detail:'Expected entity object'}], conflicts };
  const obj = data as Record<string, unknown>;
  if (Object.keys(obj).some(k => !keys.includes(k as Table))) errors.push({code:'unknown-entity', detail:'Unsupported entity'});
  let rowTotal = 0;
  for (const table of keys) {
    const rows = obj[table];
    if (rows === undefined) continue;
    if (!Array.isArray(rows)) { errors.push({code:'invalid-entity', table, detail:'Expected an array'}); continue; }
    counts[table] = rows.length;
    rowTotal += rows.length;
    if (rowTotal > LIMIT_ROWS) { errors.push({code:'limit', detail:'Row limit exceeded'}); break; }
    const seen = new Set<string>();
    for (const [index, raw] of rows.entries()) {
      const parsed = tables[table].safeParse(raw);
      if (!parsed.success) { errors.push({code:'invalid-row', table, row:index+1, detail:parsed.error.issues.map(i=>i.path.join('.') || 'row').join('; ')}); continue; }
      const value = parsed.data;
      if (seen.has(value.id)) errors.push({code:'duplicate-id', table, row:index+1, detail:'Duplicate stable ID'});
      seen.add(value.id);
      if ('normalized_expression' in value && normalized(value.expression) !== value.normalized_expression) errors.push({code:'normalization',table,row:index+1,detail:'Normalization is inconsistent'});
      (bundle[table] as unknown[]).push(value);
    }
  }
  const sourceIds = new Set(bundle.knowledge_sources.map(r=>r.id));
  const symptomIds = new Set(bundle.symptoms.map(r=>r.id));
  for (const table of keys) for (const [i, row] of bundle[table].entries()) {
    if ('source_id' in row && !sourceIds.has(row.source_id)) errors.push({code:'missing-source',table,row:i+1,detail:'Source ID is absent'});
    if ('symptom_id' in row && !symptomIds.has(row.symptom_id)) errors.push({code:'missing-symptom',table,row:i+1,detail:'Symptom ID is absent'});
    if ('terminology_id' in row && !bundle.medical_terminology.some(t=>t.id===row.terminology_id)) errors.push({code:'missing-terminology',table,row:i+1,detail:'Terminology ID is absent'});
    if ('from_symptom_id' in row && (!symptomIds.has(row.from_symptom_id) || !symptomIds.has(row.to_symptom_id) || row.from_symptom_id === row.to_symptom_id)) errors.push({code:'invalid-relationship',table,row:i+1,detail:'Missing or identical relationship endpoint'});
  }
  function unique(table: Table, values:string[]) { const seen=new Set<string>(); for(const [i,value] of values.entries()){ if(seen.has(value)) errors.push({code:'duplicate-key',table,row:i+1,detail:'Duplicate natural key'}); seen.add(value); } }
  unique('knowledge_sources',bundle.knowledge_sources.map(r=>r.code)); unique('symptoms',bundle.symptoms.map(r=>r.code));
  unique('aliases',bundle.aliases.map(r=>`${r.symptom_id}:${r.locale}:${r.normalized_expression}`));
  unique('symptom_relationships',bundle.symptom_relationships.map(r=>`${r.from_symptom_id}:${r.to_symptom_id}:${r.kind}`));
  unique('language_expressions',bundle.language_expressions.map(r=>r.locale+':'+r.normalized_expression+':'+r.kind));
  unique('medical_terminology',bundle.medical_terminology.map(r=>r.locale+':'+r.term));
  unique('specialty_mappings',bundle.specialty_mappings.map(r=>r.symptom_id+':'+r.specialty_id));
  unique('medicine_aliases',bundle.medicine_aliases.map(r=>r.medicine_id+':'+r.locale+':'+r.normalized_expression));
  unique('response_templates',bundle.response_templates.map(r=>r.locale+':'+r.kind));
  unique('symptom_term_links',bundle.symptom_term_links.map(r=>r.symptom_id+':'+r.terminology_id+':'+r.kind));
  unique('clinical_rules',bundle.clinical_rules.map(r=>`${r.code}:${r.rule_version}`));
  const expressions = new Map<string,Set<string>>();
  for (const r of bundle.aliases) { const k=`${r.locale}:${r.normalized_expression}`; const ids=expressions.get(k) ?? new Set<string>(); ids.add(r.symptom_id); expressions.set(k,ids); }
  for (const ids of expressions.values()) if (ids.size>1) conflicts.push({code:'ambiguous-alias',table:'aliases',detail:`Alias maps to ${ids.size} concepts; retain conflict for editorial review`,records:ids.size});
  const allSourceReferences=new Set(bundle.knowledge_sources.flatMap(r=>[r.id,r.code]));
  const allConceptReferences=new Set(bundle.symptoms.flatMap(r=>[r.id,r.code]));
  for(const [i,rule] of bundle.clinical_rules.entries()) {
    if(rule.definition.sourceReferences.some(id=>!allSourceReferences.has(id))) errors.push({code:'missing-rule-source',table:'clinical_rules',row:i+1,detail:'Rule source reference is absent'});
    const pending=[rule.definition.condition];
    while(pending.length) {
      const cond=pending.pop()!;
      if(cond.op==='candidate-id' && !allConceptReferences.has(cond.value)) errors.push({code:'missing-rule-concept',table:'clinical_rules',row:i+1,detail:'Rule condition references unknown concept'});
      else if(cond.op==='AND'||cond.op==='OR') pending.push(...cond.conditions);
      else if(cond.op==='NOT') pending.push(cond.condition);
    }
  }
  if (!bundle.knowledge_sources.length) errors.push({code:'missing-source',detail:'At least one explicit source required'});
  if (!bundle.symptoms.length) errors.push({code:'missing-symptom',detail:'At least one concept required'});
  return {valid:errors.length===0,counts,errors,conflicts,...(errors.length ? {} : {bundle})};
}

export interface KnowledgeSql { query<T = Record<string,unknown>>(sql:string, params?: unknown[]): Promise<{rows:T[]}> }
export interface KnowledgeTransactions extends KnowledgeSql { transaction<T>(fn:(tx:KnowledgeSql)=>Promise<T>):Promise<T> }
// External directory IDs must be real known IDs; never read medical records, only public directory identifiers.
export async function validateDirectoryReferences(db:KnowledgeSql, bundle:KnowledgeBundle):Promise<ImportIssue[]> {
  const errors:ImportIssue[]=[];
  for(const [table, directory, ids] of [ ['specialty_mappings','specialty', bundle.specialty_mappings.map(r=>r.specialty_id)], ['medicine_aliases','medicine',bundle.medicine_aliases.map(r=>r.medicine_id)] ] as const) {
    if (!ids.length) continue;
    const known=await Promise.all([...new Set(ids)].map(async id=>(await db.query<{present:boolean}>('select brain.directory_reference_exists($1,$2) as present',[directory,id])).rows[0]?.present===true));
    if(known.some(p=>!p)) errors.push({code:'missing-directory-reference',table,detail:'Directory identifier does not exist'});
  }
  return errors;
}
export async function dryRunStoredKnowledge(db:KnowledgeSql,input:string,format:'json'|'csv'):Promise<DryRun> {
  const run=dryRunKnowledge(input,format);
  if(!run.valid||!run.bundle) return run;
  const errors=await validateDirectoryReferences(db,run.bundle);
  return errors.length ? {...run,valid:false,errors,bundle:undefined} : run;
}
export async function importDraftKnowledge(db:KnowledgeTransactions, versionId:string, input:string, format:'json'|'csv') {
  uuid.parse(versionId);
  const dryRun=dryRunKnowledge(input,format);
  if(!dryRun.valid || !dryRun.bundle) return { ...dryRun, imported:false,summary:summarizeDryRun(dryRun) };
  const bundle=dryRun.bundle;
  // The caller must connect with an editor role. Triggers enforce draft-only writes.
  await db.transaction(async tx=>{
    const directoryErrors=await validateDirectoryReferences(tx,bundle);
    if(directoryErrors.length) throw new Error('Invalid directory reference; no import committed');
    const version=await tx.query<{status:string}>(`select status from brain.knowledge_versions where id=$1`,[versionId]);
    if(version.rows[0]?.status!=='draft') throw Error('Only an existing draft version may receive imports');
    for(const table of keys) for(const row of bundle[table]) {
      const columns=['version_id',...Object.keys(row)];
      const params=[versionId,...Object.entries(row).map(([k,v])=>['definition','context','conditions','external_ids','population','exclusions','options'].includes(k)?JSON.stringify(v):v)];
      // Column names are derived exclusively from strict validated internal schemas, never raw input.
      await tx.query(`insert into brain.${table}(${columns.join(',')}) values(${params.map((_,i)=>`$${i+1}`).join(',')})`,params);
    }
  });
  return {...dryRun,imported:true,summary:summarizeDryRun(dryRun,true)};
}
function escapeCell(value:string) { return `"${value.replace(/"/gu,'""')}"`; }
export function exportKnowledge(bundle:KnowledgeBundle,format:'json'|'csv'):string {
  // Whitelist columns with strict schema and refuse extra fields (e.g. identities or audit notes).
  const safe=emptyBundle();
  for(const table of keys) (safe[table] as unknown[])=bundle[table].map(row=>tables[table].parse(row));
  if(format==='json') return JSON.stringify(safe,null,2);
  return ['entity,row_json',...keys.flatMap(table=>safe[table].map(row=>`${table},${escapeCell(JSON.stringify(row))}`))].join('\r\n');
}

// Version-aware administrative export. These are explicitly permitted knowledge fields,
// not arbitrary table data, audit actors, patient data, or internal account identities.
const exportColumns: Record<Table,string> = {
  knowledge_sources:'id,code,title,uri,license,verification_status,notes,author,publication_date,category,accessed_at,source_version',
  symptoms:'id,code,name_en,name_bn,description_en,description_bn,category,body_system,status,review_status,source_id',
  aliases:'id,symptom_id,locale,expression,normalized_expression,kind,status,review_status,source_id',
  language_expressions:'id,locale,expression,normalized_expression,kind,review_status,source_id',
  medical_terminology:'id,locale,term,definition,canonical_en,canonical_bn,banglish_aliases,category,external_ids,review_status,source_id',
  symptom_relationships:'id,from_symptom_id,to_symptom_id,kind,review_status,source_id',
  specialty_mappings:'id,symptom_id,specialty_id,source_id,review_status,context,conditions,priority,publication_status',
  medicine_aliases:'id,medicine_id,locale,expression,normalized_expression,kind,review_status,source_id',
  clinical_rules:'id,code,rule_version,definition,source_id,review_status,name,description,population,context,exclusions,publication_status,review_due_at',
  follow_up_questions:'id,symptom_id,locale,text,source_id,text_en,text_bn,response_type,options,category,sort_order,review_status',
  response_templates:'id,locale,kind,text,source_id,allowed_variables,safe_markup,review_status',
  symptom_term_links:'id,symptom_id,terminology_id,kind,source_id,review_status',
};
export async function exportStoredKnowledge(db:KnowledgeTransactions,versionId:string,format:'json'|'csv'):Promise<string> {
  uuid.parse(versionId);
  return db.transaction(async tx=>{
    const {rows:[version]}=await tx.query('select id,status,scope,replaces_version_id,description,content_hash,created_at,approved_at,published_at from brain.knowledge_versions where id=$1',[versionId]);
    if(!version) throw Error('Version unavailable');
    const records:Record<string,unknown[]>={};
    for(const table of keys) {
      const result=await tx.query('select '+exportColumns[table]+' from brain.'+table+' where version_id=$1 order by id limit 5001',[versionId]);
      records[table]=result.rows.map(row=>{
        // Rule reviewer is an internal identity; lifecycle is retained but that identifier is excluded.
        if(table==='clinical_rules' && row.definition && typeof row.definition==='object') {
          const {clinicalReviewer: _reviewer,...safeDefinition}=row.definition as Record<string,unknown>;
          return {...row,definition:{...safeDefinition,clinicalReviewer:null}};
        }
        return Object.fromEntries(Object.entries(row).map(([k,v])=>[k,v instanceof Date?(k==='publication_date'?v.toISOString().slice(0,10):v.toISOString()):v]));
      });
    }
    if(Object.values(records).flat().length>LIMIT_ROWS) throw Error('Export row limit exceeded');
    const output = format==='json' ? JSON.stringify({version,records},null,2) :
      ['entity,row_json','version,'+escapeCell(JSON.stringify(version)),...keys.flatMap(table=>records[table].map(row=>table+','+escapeCell(JSON.stringify(row))))].join('\r\n');
    if(Buffer.byteLength(output,'utf8')>LIMIT_BYTES) throw Error('Export size limit exceeded');
    return output;
  });
}
