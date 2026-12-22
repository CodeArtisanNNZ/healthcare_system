// Pure client-side helpers; server dry-run and transaction validation remain mandatory.
export type RecordRow=Record<string,unknown>;
export const mappingFields=["code","name_en","name_bn","description_en","description_bn","category","body_system","aliases_en","aliases_bn","aliases_banglish"] as const;
export type MappingField=typeof mappingFields[number];
export type ColumnMapping=Partial<Record<MappingField,string>>;
const requiredFields=mappingFields.slice(0,6);
export function parseSpreadsheetCsv(input:string){
 if(new TextEncoder().encode(input).byteLength>2_000_000)throw Error("CSV exceeds 2 MB");
 const text=input.replace(/^\uFEFF/u,"");const rows:string[][]=[];let row:string[]=[],field="",quoted=false,closed=false;
 for(let i=0;i<text.length;i++){const ch=text[i];if(quoted){if(ch==='"'&&text[i+1]==='"'){field+='"';i++;}else if(ch==='"'){quoted=false;closed=true;}else field+=ch;}
 else if(ch==='"'&&field===""&&!closed)quoted=true;
 else if(ch===","||ch==="\r"||ch==="\n"){row.push(field);field="";closed=false;if(ch!==","){if(ch==="\r"&&text[i+1]==="\n")i++;if(row.some(v=>v.trim()))rows.push(row);row=[];}}
 else{if(closed||ch==='"')throw Error("Malformed CSV quotes");field+=ch;}if(rows.length>501||row.length>50)throw Error("CSV limited to 500 rows and 50 columns");}
 if(quoted)throw Error("Unclosed quoted field");if(field||row.length||closed){row.push(field);if(row.some(v=>v.trim()))rows.push(row);}
 const headers=rows.shift()?.map(x=>x.trim());if(!headers?.length||headers.length>50||headers.some(x=>!x)||new Set(headers).size!==headers.length)throw Error("CSV needs unique non-empty column headings");
 if(!rows.length||rows.length>500||rows.some(r=>r.length!==headers.length))throw Error("CSV needs 1–500 consistent rows");return {headers,rows};
}
export function guessColumnMapping(headers:string[]):ColumnMapping{const result:ColumnMapping={};for(const field of mappingFields){const exact=headers.find(h=>h.toLowerCase().replace(/[ -]/g,"_")===field);if(exact)result[field]=exact;}return result;}
export function mappedSymptomBundle(csv:string,mapping:ColumnMapping,source:{title:string;license:string;uri?:string},makeId:()=>string){
 const {headers,rows}=parseSpreadsheetCsv(csv);const selected=Object.values(mapping).filter(Boolean);
 if(new Set(selected).size!==selected.length||selected.some(c=>!headers.includes(c)))throw Error("Map each field to a unique existing column");
 for(const field of requiredFields)if(!mapping[field])throw Error("Missing required column mapping: "+field);
 if(!source.title.trim()||!source.license.trim())throw Error("Source title and license are required");
 const sourceId=makeId();const bundle:{knowledge_sources:RecordRow[];symptoms:RecordRow[];aliases:RecordRow[]}={knowledge_sources:[{id:sourceId,code:"spreadsheet-"+sourceId.slice(0,8),title:source.title.trim(),license:source.license.trim(),uri:source.uri?.trim()||null,verification_status:"unreviewed",notes:"Mapped synthetic spreadsheet import, unreviewed."}],symptoms:[],aliases:[]};
 for(const [i,row] of rows.entries()){const get=(field:MappingField)=>mapping[field]?row[headers.indexOf(mapping[field]!)].trim():"";for(const field of requiredFields)if(!get(field))throw Error("Row "+(i+2)+" is missing "+field);const id=makeId();
 bundle.symptoms.push({id,code:get("code"),name_en:get("name_en"),name_bn:get("name_bn"),description_en:get("description_en"),description_bn:get("description_bn"),category:get("category"),body_system:get("body_system")||null,source_id:sourceId,status:"draft",review_status:"draft"});
 for(const [field,locale] of [["aliases_en","en"],["aliases_bn","bn"],["aliases_banglish","banglish"]] as const)for(const expression of [...new Set(get(field).split(/[;\n,]+/u).map(x=>x.trim()).filter(Boolean))])bundle.aliases.push({id:makeId(),source_id:sourceId,symptom_id:id,locale,expression,normalized_expression:expression.normalize("NFC").trim().replace(/\s+/gu," ").toLowerCase(),kind:locale==="banglish"?"transliteration":"synonym",status:"active",review_status:"draft"});}
 return bundle;
}
const ignore=new Set(["created_at","updated_at","version_id"]);
function stable(value:unknown):string{if(value===undefined)return "null";if(Array.isArray(value))return "["+value.map(stable).join(",")+"]";if(value&&typeof value==="object")return "{"+Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>JSON.stringify(k)+":"+stable(v)).join(",")+"}";return JSON.stringify(value);}
export type RecordDiff={table:string;id:string;kind:"added"|"removed"|"changed";fields:{name:string;before:unknown;after:unknown}[]};
export function compareSnapshots(before:Record<string,RecordRow[]>,after:Record<string,RecordRow[]>):RecordDiff[]{const result:RecordDiff[]=[];for(const table of [...new Set([...Object.keys(before),...Object.keys(after)])].sort()){const old=new Map((before[table]??[]).map(row=>[String(row.id),row])),current=new Map((after[table]??[]).map(row=>[String(row.id),row]));for(const id of [...new Set([...old.keys(),...current.keys()])].sort()){const a=old.get(id),b=current.get(id);const keys=[...new Set([...Object.keys(a??{}),...Object.keys(b??{})])].filter(k=>!ignore.has(k)&&k!=="id").sort();const fields=keys.filter(k=>stable(a?.[k])!==stable(b?.[k])).map(name=>({name,before:a?.[name]??null,after:b?.[name]??null}));if(!a||!b||fields.length)result.push({table,id,kind:!a?"added":!b?"removed":"changed",fields});}}return result;}
export function sameImportValidation(a:{versionId:string;revision:number;format:string;input:string}|null,b:{versionId:string;revision:number;format:string;input:string}){return a!==null&&a.versionId===b.versionId&&a.revision===b.revision&&a.format===b.format&&a.input===b.input;}
