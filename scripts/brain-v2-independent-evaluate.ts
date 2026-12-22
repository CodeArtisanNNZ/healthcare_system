/** Frozen independent synthetic utterances. Not clinical evidence or medical advice.
 * Labels remain exactly as authored. Only deterministic exact catalog reconciliation
 * is permitted; unknown/ambiguous label mappings count as missed, not inferred.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { knowledgeContentSchema, type KnowledgeSnapshot } from "../src/lib/hcc-brain/contracts/knowledge-provider";
import { trainingVocabulary } from "../src/lib/hcc-brain/knowledge/database/training-vocabulary";
import { trainingVocabularyV2 } from "../src/lib/hcc-brain/knowledge/database/training-vocabulary-v2";
import { contentHash, deepFreeze } from "../src/lib/hcc-brain/utils/immutable";
import { preparePilotAnalyzer } from "../src/lib/hcc-brain/pilot/lexical";
import { analyzeBundledSeed, bundledSeedInfo } from "../src/lib/hcc-brain/pilot/bundled-seed";

type Label={label?:string;code?:string;assertion?:string;temporal?:string;subject?:string};
type Row={id:string;language:string;category?:string;text:string;expected?:Label[];mentions?:Label[];ambiguity?:string[];unknown?:boolean;clarification?:boolean};
type Fixture={cases:Row[];authorMethod?:string;methodology?:string};
type Prediction=ReturnType<ReturnType<typeof preparePilotAnalyzer>>;
type Reconciled={label:string;code:string|null;status:"exact"|"unmapped"|"ambiguous";candidateCodes:string[];methods:string[]};
const paths=["brain-v2-independent-holdout.json","brain-v2-trunk-independent-holdout.json"] as const;
const fixtures=paths.map((file,index)=>{
 const raw=readFileSync(new URL("../tests/fixtures/"+file,import.meta.url));
 const fixture=JSON.parse(raw.toString("utf8")) as Fixture;
 assert.equal(fixture.cases.length,index===0?96:60);
 return {file,sha256:createHash("sha256").update(raw).digest("hex"),authorMethod:fixture.authorMethod??fixture.methodology??null,rows:fixture.cases};
});
const rows=fixtures.flatMap(f=>f.rows);
const normText=(s:string)=>s.normalize("NFC").trim().toLowerCase().replace(/\s+/gu," ");
assert.equal(new Set(rows.map(c=>c.id)).size,rows.length,"Duplicate case IDs");
assert.equal(new Set(rows.map(c=>normText(c.text))).size,rows.length,"Overlapping independent utterances");
for(const r of rows){
 assert.ok(["en","bn","banglish"].includes(r.language)&&typeof r.text==="string"&&r.text.length<=500);
 assert.equal(Boolean(r.expected),!Boolean(r.mentions),"One independent label format");
 for(const e of r.expected??r.mentions??[])assert.ok(typeof(e.label??e.code)==="string"&&(e.label??e.code)!.length>0);
}
const labelOf=(e:Label)=>e.label??e.code!;
const authored=(row:Row)=>row.expected??row.mentions??[];

// Freeze this map from the V2 catalog before running either analyzer. Fold
// code slug separators to spaces for exact comparison to canonical labels.
// No fuzzy matching, paraphrase substitution or manual post-result mappings.
const norm=(s:string)=>s.normalize("NFC").toLowerCase().trim().replace(/[-\s]+/gu," ");
const {bundle:v2,codeAliases}=trainingVocabularyV2(),v1=trainingVocabulary();
const codeById=new Map(v2.symptoms.map(s=>[s.id,s.code]));
const sources=new Map<string,Map<string,Set<string>>>();
function addLabel(label:string,code:string,method:string){
 const n=norm(label),codes=sources.get(n)??new Map<string,Set<string>>(),methods=codes.get(code)??new Set<string>();
 methods.add(method);codes.set(code,methods);sources.set(n,codes);
}
for(const s of v2.symptoms){addLabel(s.code,s.code,"code");addLabel(s.name_en,s.code,"english-canonical");}
for(const a of v2.aliases){const code=codeById.get(a.symptom_id);if(code&&a.locale==="en"&&a.status!=="inactive")addLabel(a.expression,code,"english-alias");}
for(const [oldCode,target] of codeAliases)addLabel(oldCode,target,"consolidated-code");
const labels=[...new Set(rows.flatMap(r=>[...authored(r).map(labelOf),...(r.ambiguity??[])]))].sort();
const reconcile=(label:string):Reconciled=>{
 const candidates=sources.get(norm(label));
 const codes=[...(candidates?.keys()??[])].sort();
 return {label,code:codes.length===1?codes[0]:null,status:codes.length===1?"exact":codes.length===0?"unmapped":"ambiguous",candidateCodes:codes,methods:codes.length===1?[...candidates!.get(codes[0])!].sort():[]};
};
const reconciliation=deepFreeze(labels.map(reconcile));
const mapping=new Map(reconciliation.map(x=>[x.label,x]));
const mapLabel=(s:string)=>mapping.get(s)?.code??null;
const labelReconciliationHash=createHash("sha256").update(JSON.stringify(reconciliation)).digest("hex");
const expectedRows=deepFreeze(rows.map(r=>({row:r,gold:authored(r).map(e=>({...e,canonicalCode:mapLabel(labelOf(e))})),alternatives:(r.ambiguity??[]).map(mapLabel)})));

const baseContent=knowledgeContentSchema.parse({
 symptoms:v1.symptoms.map(s=>({id:s.id,canonicalName:s.name_en,expression:s.name_en,locale:"en"})),
 aliases:v1.aliases.filter(a=>a.status!=="inactive").map(a=>({id:a.id,symptomId:a.symptom_id,expression:a.expression,locale:a.locale})),
 dictionaries:v1.language_expressions.map(d=>({id:d.id,locale:d.locale,expression:d.expression,normalizedExpression:d.normalized_expression})),
 rules:[],specialtyMappings:[],followUpQuestions:[],responseTemplates:[]
});
const v1Snapshot:KnowledgeSnapshot=deepFreeze({...baseContent,version:{
 id:"b8131a23-0a6a-4e45-8679-5565a07f3bc0",status:"draft",provenance:"studio-development-draft",contentHash:contentHash(baseContent),replacesVersionId:"61b4a25a-5487-46ca-8b98-30e931e33af6"
}});
const baseline=preparePilotAnalyzer(v1Snapshot);
type Prepared=typeof expectedRows[number];
type Stats={cases:number;goldMentions:number;tp:number;fp:number;fn:number;unmappedExpected:number;negative:number;negativeFP:number;unknown:number;unknownClarified:number;clarificationN:number;clarificationOK:number;clarificationCases:number;assertionN:number;assertionOK:number;temporalN:number;temporalOK:number;subjectN:number;subjectOK:number;ambiguityN:number;ambiguityOK:number;clinicalLeaks:number;latency:number[]};
const empty=():Stats=>({cases:0,goldMentions:0,tp:0,fp:0,fn:0,unmappedExpected:0,negative:0,negativeFP:0,unknown:0,unknownClarified:0,clarificationN:0,clarificationOK:0,clarificationCases:0,assertionN:0,assertionOK:0,temporalN:0,temporalOK:0,subjectN:0,subjectOK:0,ambiguityN:0,ambiguityOK:0,clinicalLeaks:0,latency:[]});
const assertion=(s:string)=>s==="absent"?"negated":s==="uncertain"?"unknown":s;
const temporal=(s:string)=>s==="historical"?"previous":s==="uncertain"?"unknown":s;
// A fixture's generic "other" label permits an explicitly named third party;
// where a specific family role was labeled, require that exact role.
const subjectMatches=(expected:string,actual:string)=>expected===actual||(expected==="other"&&["other","mother","father","brother","sister"].includes(actual));
const rate=(numerator:number,denominator:number)=>denominator?Number((numerator/denominator).toFixed(6)):null;
function add(s:Stats,p:Prepared,result:Prediction,ms:number){
 const {row,gold,alternatives}=p,actual=result.mentions;
 const remaining=[...gold];
 s.cases++;s.goldMentions+=gold.length;s.unmappedExpected+=gold.filter(e=>e.canonicalCode===null).length;s.latency.push(ms);
 if(result.clinicalEvaluation!=="not_performed"||result.recommendationsPermitted!==false)s.clinicalLeaks++;
 if(result.status==="clarification")s.clarificationCases++;
 const contextMismatch:string[]=[];
 const unmatchedActual:string[]=[];
 for(const a of actual){
  const code=codeById.get(a.id);
  const i=remaining.findIndex(e=>e.canonicalCode!==null&&e.canonicalCode===code);
  if(i<0){s.fp++;unmatchedActual.push(code??a.id);continue;}
  const [e]=remaining.splice(i,1);s.tp++;
  if(e.assertion){s.assertionN++;const ok=assertion(e.assertion)===a.assertion;s.assertionOK+=Number(ok);if(!ok)contextMismatch.push(labelOf(e)+":assertion");}
  if(e.temporal){s.temporalN++;const ok=temporal(e.temporal)===a.temporal;s.temporalOK+=Number(ok);if(!ok)contextMismatch.push(labelOf(e)+":temporal");}
  if(e.subject){s.subjectN++;const ok=subjectMatches(e.subject,a.subject);s.subjectOK+=Number(ok);if(!ok)contextMismatch.push(labelOf(e)+":subject");}
 }
 s.fn+=remaining.length;
 const expectedClarification=row.clarification??(row.unknown||row.ambiguity?.length?true:undefined);
 if(expectedClarification!==undefined){s.clarificationN++;s.clarificationOK+=Number((result.status==="clarification")===expectedClarification);}
 if(!gold.length&&!row.unknown&&!row.ambiguity?.length&&row.clarification!==true){s.negative++;s.negativeFP+=Number(actual.length>0);}
 if(row.unknown){s.unknown++;s.unknownClarified+=Number(result.status==="clarification"&&actual.length===0);}
 if(row.ambiguity?.length){
  s.ambiguityN++;
  const predicted=new Set(actual.flatMap(a=>[codeById.get(a.id),...(a.alternatives??[]).map(x=>codeById.get(x.id))]));
  s.ambiguityOK+=Number(result.status==="clarification"&&alternatives.every(x=>x!==null&&predicted.has(x)));
 }
 return {id:row.id,unmatchedExpected:remaining.map(e=>labelOf(e)),unmatchedActual,contextMismatch};
}
function report(s:Stats){
 const sorted=[...s.latency].sort((a,b)=>a-b);
 const percentile=(p:number)=>sorted.length?Number(sorted[Math.ceil(p*sorted.length)-1].toFixed(3)):null;
 return {...s,latency:undefined,precision:rate(s.tp,s.tp+s.fp),recall:rate(s.tp,s.tp+s.fn),f1:rate(2*s.tp,2*s.tp+s.fp+s.fn),negativeFPR:rate(s.negativeFP,s.negative),assertionOnMatched:rate(s.assertionOK,s.assertionN),temporalOnMatched:rate(s.temporalOK,s.temporalN),subjectOnMatched:rate(s.subjectOK,s.subjectN),clarificationAccuracy:rate(s.clarificationOK,s.clarificationN),clarificationRate:rate(s.clarificationCases,s.cases),unknownClarificationAccuracy:rate(s.unknownClarified,s.unknown),ambiguityAlternativeCoverage:rate(s.ambiguityOK,s.ambiguityN),averageMs:sorted.length?Number((sorted.reduce((a,b)=>a+b,0)/sorted.length).toFixed(3)):null,medianMs:percentile(.5),p95Ms:percentile(.95),p99Ms:percentile(.99)};
}
function evaluate(analyze:(input:unknown)=>Prediction){
 const total=empty(),byLanguage=new Map<string,Stats>(),byFixture=new Map<string,Stats>(),failures=[];
 for(const p of expectedRows){
  const t=performance.now(),result=analyze({text:p.row.text,synthetic:true}),ms=performance.now()-t;
  const f=add(total,p,result,ms);
  const l=byLanguage.get(p.row.language)??empty();add(l,p,result,ms);byLanguage.set(p.row.language,l);
  const fixture=fixtures.find(x=>x.rows.some(r=>r.id===p.row.id))!.file;
  const g=byFixture.get(fixture)??empty();add(g,p,result,ms);byFixture.set(fixture,g);
  if(f.unmatchedExpected.length||f.unmatchedActual.length||f.contextMismatch.length)failures.push(f);
 }
 return {overall:report(total),byLanguage:Object.fromEntries([...byLanguage].map(([k,v])=>[k,report(v)])),byFixture:Object.fromEntries([...byFixture].map(([k,v])=>[k,report(v)])),failures};
}
const baselineResults=evaluate(baseline),updatedResults=evaluate(analyzeBundledSeed);
console.log(JSON.stringify({
 scope:"Independently authored synthetic lexical observation utterances only; not clinical or patient validation",
 method:"Before evaluation, exact deterministic reconciliation of normalized code, English canonical, English alias and explicit consolidation map; hyphen/space normalized. No fuzzy/semantic inference, no relabeling, unresolved labels counted as misses. Strict emitted-mention scores include uncertain extra mentions; alternatives separately scored. Matched-only context. Warm in-process sequential latency, not HTTP.",
 fixtures:fixtures.map(({rows,...rest})=>({...rest,cases:rows.length})),cases:rows.length,labelReconciliationHash,
 labelReconciliation:{distinctLabels:labels.length,unmappedOrAmbiguousDistinct:reconciliation.filter(x=>x.code===null).length,unmappedOrAmbiguousExpectedOccurrences:expectedRows.flatMap(p=>p.gold).filter(e=>e.canonicalCode===null).length,entries:reconciliation},
 baseline:{version:"V1 original trainingVocabulary, default preparePilotAnalyzer options on shared implementation",concepts:v1.symptoms.length,aliases:v1.aliases.length,contentHash:v1Snapshot.version.contentHash,...baselineResults},
 updated:{version:bundledSeedInfo,...updatedResults},
 delta:{f1:Number(((updatedResults.overall.f1??0)-(baselineResults.overall.f1??0)).toFixed(6)),recall:Number(((updatedResults.overall.recall??0)-(baselineResults.overall.recall??0)).toFixed(6))}
},null,2));
