import assert from "node:assert/strict";
import {getBundledLexicalCatalog,analyzeBundledSeed,bundledSeedInfo} from "../src/lib/hcc-brain/pilot/bundled-seed";
import {preparePilotAnalyzer} from "../src/lib/hcc-brain/pilot/lexical";
import {contentHash} from "../src/lib/hcc-brain/utils/immutable";
import type {KnowledgeSnapshot} from "../src/lib/hcc-brain/contracts/knowledge-provider";
const norm=(s:string)=>s.normalize("NFC").toLowerCase().trim().replace(/\s+/gu," ");
const catalog=getBundledLexicalCatalog();
const cases=new Map<string,{locale:string;text:string;ids:Set<string>}>();
for(const row of catalog)for(const alias of row.aliases){
 const key=alias.locale+"|"+norm(alias.expression),c=cases.get(key)??{locale:alias.locale,text:alias.expression,ids:new Set<string>()};c.ids.add(row.id);cases.set(key,c);
}
type R={total:number;matched:number;ambiguous:number;missing:number;extra:number;budgetExceeded:number;candidateLimitExceeded:number;clinicalLeaks:number;latency:number[];comparisons:number[]};
const init=():R=>({total:0,matched:0,ambiguous:0,missing:0,extra:0,budgetExceeded:0,candidateLimitExceeded:0,clinicalLeaks:0,latency:[],comparisons:[]});
const metrics:Record<string,R>={en:init(),bn:init(),banglish:init()};
const fail:{locale:string;text:string;expected:string[];actual:string[]}[]=[];
for(const row of cases.values()){
 const t=performance.now(),r=analyzeBundledSeed({text:row.text,synthetic:true}),elapsed=performance.now()-t;
 const p=metrics[row.locale];if(!p)throw Error("Unknown lexical locale");p.total++;
 const got=new Set(r.mentions.flatMap(m=>[m.id,...(m.alternatives??[]).map(a=>a.id)]));
 const ok=[...row.ids].every(id=>got.has(id));p.matched+=Number(ok);p.ambiguous+=Number(row.ids.size>1);p.missing+=Number(!ok);p.extra+=Number([...got].some(id=>!row.ids.has(id)));
 if(!ok&&fail.length<30)fail.push({locale:row.locale,text:row.text,expected:[...row.ids],actual:[...got]});
 p.budgetExceeded+=Number(r.searchDiagnostics.budgetExceeded);p.candidateLimitExceeded+=Number(r.searchDiagnostics.candidateLimitExceeded);
 p.clinicalLeaks+=Number(r.clinicalEvaluation!=="not_performed"||r.recommendationsPermitted!==false);p.latency.push(elapsed);p.comparisons.push(r.searchDiagnostics.comparisons);
}
function stats(a:number[]){const sorted=[...a].sort((a,b)=>a-b);return {p50:sorted[Math.ceil(.5*sorted.length)-1],p95:sorted[Math.ceil(.95*sorted.length)-1],max:sorted.at(-1),mean:sorted.reduce((a,b)=>a+b,0)/sorted.length};}
const tail=catalog.at(-1)!;
const tailTests=tail.aliases.map(a=>{const r=analyzeBundledSeed({text:a.expression,synthetic:true});return {locale:a.locale,matched:r.mentions.some(m=>m.id===tail.id||m.alternatives?.some(x=>x.id===tail.id)),comparisons:r.searchDiagnostics.comparisons,budgetExceeded:r.searchDiagnostics.budgetExceeded};});
const fuzzy=analyzeBundledSeed({text:"reported bacterias in urine",synthetic:true});
const fuzzyTail=fuzzy.mentions.some(m=>m.id===tail.id);
const nearTail=catalog.find(c=>c.code==="reported-high-crp")!;
const nearFuzzy=analyzeBundledSeed({text:"reported high CRPP",synthetic:true});
// Mechanical typo probes, chosen from the new tail entries before matching. Not independent language data.
const typoRows=catalog.slice(-60).flatMap(c=>c.aliases.filter(a=>(a.locale==="en"||a.locale==="banglish")&&a.expression.length>=12&&/^[a-z ]+$/i.test(a.expression)).map(a=>({id:c.id,text:a.expression+a.expression.at(-1)}))).slice(0,100);
const typoLatency:number[]=[],typoComparisons:number[]=[];let typoCorrect=0,typoBudget=0,typoLeaks=0;
for(const row of typoRows){const t=performance.now(),r=analyzeBundledSeed({text:row.text,synthetic:true});typoLatency.push(performance.now()-t);typoComparisons.push(r.searchDiagnostics.comparisons);typoCorrect+=Number(r.mentions.some(m=>m.id===row.id||m.alternatives?.some(a=>a.id===row.id)));typoBudget+=Number(r.searchDiagnostics.budgetExceeded);typoLeaks+=Number(r.clinicalEvaluation!=="not_performed"||r.recommendationsPermitted!==false);}

function word(n:number){let x=n,s="";for(let i=0;i<5;i++){s=String.fromCharCode(97+x%26)+s;x=Math.floor(x/26);}return s;}
const synthetic=Array.from({length:1000},(_,i)=>({id:"probe-"+(i+1),canonicalName:"scale probe "+word(i),expression:"scale probe "+word(i),locale:"en" as const}));
const content={symptoms:synthetic,aliases:synthetic.map(s=>({id:"a-"+s.id,symptomId:s.id,expression:s.expression,locale:"en" as const})),dictionaries:[],rules:[],specialtyMappings:[],followUpQuestions:[],responseTemplates:[]};
const snap:KnowledgeSnapshot={...content,version:{id:"36ad638f-76e7-46c0-a588-d111f86a5726",status:"draft",provenance:"studio-development-draft",contentHash:contentHash(content),replacesVersionId:null}};
const start=performance.now(),analyze=preparePilotAnalyzer(snap,{expanded:true}),prepareMs=performance.now()-start;
const thousandth=analyze({text:synthetic[999].expression,synthetic:true});
const probe={scope:"1000 nonmedical artificial scale tokens, not vocabulary concepts or accuracy cases",rows:1000,prepareMs,thousandthMatched:thousandth.mentions.some(m=>m.id==="probe-1000"),budgetExceeded:thousandth.searchDiagnostics.budgetExceeded};
const report={scope:"exhaustive exact functional coverage; not independent accuracy or clinical validation",knowledge:bundledSeedInfo,metrics:Object.fromEntries(Object.entries(metrics).map(([k,v])=>[k,{...v,latency:stats(v.latency),comparisons:stats(v.comparisons)}])),firstFailures:fail,actualIndexEnd:{code:tail.code,tests:tailTests,fuzzyTail,comparisons:fuzzy.searchDiagnostics.comparisons,budgetExceeded:fuzzy.searchDiagnostics.budgetExceeded,nearTail:{code:nearTail.code,matched:nearFuzzy.mentions.some(m=>m.id===nearTail.id),comparisons:nearFuzzy.searchDiagnostics.comparisons,budgetExceeded:nearFuzzy.searchDiagnostics.budgetExceeded}},mechanicalTypos:{cases:typoRows.length,correct:typoCorrect,budgetExceeded:typoBudget,clinicalLeaks:typoLeaks,latency:stats(typoLatency),comparisons:stats(typoComparisons)},artificialScaleProbe:probe};
console.log(JSON.stringify(report,null,2));
assert.ok(Object.values(metrics).every(m=>m.total>=1000&&m.clinicalLeaks===0&&m.budgetExceeded===0),"Coverage scope or safety failure");
assert.ok(tailTests.every(t=>t.matched)&&probe.thousandthMatched,"Index tail not globally searchable");
