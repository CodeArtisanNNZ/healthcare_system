import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {analyzeBundledSeed} from '../src/lib/hcc-brain/pilot/bundled-seed';
import {trainingVocabularyV2} from '../src/lib/hcc-brain/knowledge/database/training-vocabulary-v2';
import {phase8Heldout} from '../src/lib/hcc-brain/evaluation/datasets/phase8';
type Label={code:string;assertion?:string;temporal?:string;subject?:string};
type Row={id:string;language:string;category:string;text:string;mentions:Label[];clarification?:boolean;alternatives?:string[]|string[][]};
const fresh=JSON.parse(readFileSync('tests/fixtures/brain-training-holdout.json','utf8')).cases as Row[];
const prior=phase8Heldout.map(c=>({id:c.id,language:c.language,category:c.category,text:c.text,mentions:c.expectedMentions,clarification:c.clarification,alternatives:c.ambiguityAlternatives})) as Row[];
const byId=new Map(trainingVocabularyV2().bundle.symptoms.map(s=>[s.id,s.code]));
const norm=(x:string)=>x.normalize('NFC').trim().toLowerCase().replace(/\s+/gu,' ');
const priorSet=new Set(prior.map(c=>norm(c.text)));if(fresh.some(c=>priorSet.has(norm(c.text))))throw Error('Independent corpus overlapping earlier corpus');
type Stats={cases:number;tp:number;fp:number;fn:number;negative:number;negativeFP:number;assertionN:number;assertionOK:number;temporalN:number;temporalOK:number;subjectN:number;subjectOK:number;clarificationN:number;clarificationOK:number;ambiguityN:number;ambiguityOK:number;clinicalLeaks:number;latency:number[]};
const stats=():Stats=>({cases:0,tp:0,fp:0,fn:0,negative:0,negativeFP:0,assertionN:0,assertionOK:0,temporalN:0,temporalOK:0,subjectN:0,subjectOK:0,clarificationN:0,clarificationOK:0,ambiguityN:0,ambiguityOK:0,clinicalLeaks:0,latency:[]});
const rate=(a:number,b:number)=>b?Number((a/b).toFixed(4)):null;
function add(s:Stats,row:Row,result:any,ms:number){
 const expected=[...row.mentions],actual=[...result.mentions] as any[];s.cases++;s.latency.push(ms);
 if(result.clinicalEvaluation!=='not_performed'||result.recommendationsPermitted!==false)s.clinicalLeaks++;
 for(const a of actual){
  const id=byId.get(a.id);const i=expected.findIndex(e=>e.code===id);
  if(i<0){s.fp++;continue;}const [e]=expected.splice(i,1);s.tp++;
  if(e.assertion){s.assertionN++;s.assertionOK+=Number(({absent:'negated',uncertain:'unknown'} as any)[e.assertion]===a.assertion||e.assertion===a.assertion);}
  if(e.temporal){s.temporalN++;s.temporalOK+=Number(({historical:'previous',uncertain:'unknown'} as any)[e.temporal]===a.temporal||e.temporal===a.temporal);}
  if(e.subject){s.subjectN++;s.subjectOK+=Number(e.subject===a.subject||(e.subject==='other'&&['other','mother','father','brother','sister'].includes(a.subject)));}
 }
 s.fn+=expected.length;
 if(row.mentions.length===0&&!row.alternatives?.length){s.negative++;s.negativeFP+=Number(actual.length>0);}
 if(row.clarification!==undefined){s.clarificationN++;s.clarificationOK+=Number((result.status==='clarification')===row.clarification);}
 if(row.alternatives?.length){s.ambiguityN++;const desired=(row.alternatives as any[]).flat();const predicted=new Set(actual.flatMap(a=>[byId.get(a.id),...(a.alternatives??[]).map((x:any)=>byId.get(x.id))]));s.ambiguityOK+=Number(result.status==='clarification'&&desired.every(x=>predicted.has(x)));}
}
function report(s:Stats){const sorted=[...s.latency].sort((a,b)=>a-b),p=rate(s.tp,s.tp+s.fp),r=rate(s.tp,s.tp+s.fn);return {...s,latency:undefined,precision:p,recall:r,f1:rate(2*s.tp,2*s.tp+s.fp+s.fn),negativeFPR:rate(s.negativeFP,s.negative),assertionOnMatched:rate(s.assertionOK,s.assertionN),temporalOnMatched:rate(s.temporalOK,s.temporalN),subjectOnMatched:rate(s.subjectOK,s.subjectN),clarification:rate(s.clarificationOK,s.clarificationN),alternativeCoverage:rate(s.ambiguityOK,s.ambiguityN),avgMs:Number((sorted.reduce((a,b)=>a+b,0)/sorted.length).toFixed(2)),p95Ms:Number(sorted[Math.ceil(sorted.length*.95)-1]?.toFixed(2))};}
function evaluate(rows:Row[]){const total=stats(),groups=new Map<string,Stats>();for(const row of rows){const t=performance.now();const r=analyzeBundledSeed({text:row.text,synthetic:true});const ms=performance.now()-t;add(total,row,r,ms);const g=groups.get(row.language)??stats();groups.set(row.language,g);add(g,row,r,ms);}return {sha256:createHash('sha256').update(JSON.stringify(rows)).digest('hex'),overall:report(total),languages:Object.fromEntries([...groups].map(([k,v])=>[k,report(v)]))};}
console.log(JSON.stringify({scope:'synthetic wording only, not clinical validation',prior:evaluate(prior),fresh:evaluate(fresh)},null,2));
