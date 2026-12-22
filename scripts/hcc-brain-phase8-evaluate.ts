import { createHash, randomUUID } from "node:crypto";
import { phase8Heldout,phase8Tuning,phase8StratumCounts } from "../src/lib/hcc-brain/evaluation/datasets/phase8";
import { openDevelopmentVocabulary } from "../src/lib/hcc-brain/evaluation/development-snapshot";
import { MultilingualDevelopmentAnalyzer } from "../src/lib/hcc-brain/language/development-analyzer";
import { HeldoutMetrics } from "../src/lib/hcc-brain/evaluation/metrics/heldout-metrics";
import type { HeldoutCase } from "../src/lib/hcc-brain/evaluation/datasets/heldout";
const digest=(rows:readonly HeldoutCase[])=>createHash("sha256").update(JSON.stringify(rows)).digest("hex");
async function main(){
 const tuning=process.argv.includes("--tuning"),selected=tuning?phase8Tuning:phase8Heldout;
 const label=process.argv.includes("--baseline")?"baseline":process.argv.includes("--updated")?"updated":"unspecified";
 const data=await openDevelopmentVocabulary();
 try{
  const analyzer=new MultilingualDevelopmentAnalyzer(data.knowledge,{},"isolated-synthetic-development");
  const overall=new HeldoutMetrics(data.codes),groups=new Map<string,HeldoutMetrics>();
  const intents=new Map<string,{correct:number;total:number}>();
  const codes=new Set(data.codes.values());for(const c of selected){for(const m of c.expectedMentions)if(!codes.has(m.code))throw Error("Invalid concept code "+m.code);for(const alt of c.ambiguityAlternatives??[])for(const code of alt)if(!codes.has(code))throw Error("Invalid alternative "+code);}
  for(const c of selected){
   const a=analyzer.analyze({requestId:randomUUID(),message:c.text},"isolated-synthetic-development");
   overall.add(c,a);
   const group=groups.get(c.category)??new HeldoutMetrics(data.codes);groups.set(c.category,group);group.add(c,a);
   for(const key of ["all",c.language,"stratum:"+c.category]){const tally=intents.get(key)??{correct:0,total:0};tally.total++;tally.correct+=Number(a.intents.includes(c.intent as typeof a.intents[number]));intents.set(key,tally);}
  }
  const report=overall.report();
  console.log(JSON.stringify({scope:"synthetic linguistic evaluation only; not clinically validated",dataset:tuning?"tuning":"heldout",label,count:selected.length,corpusSha256:digest(selected),heldoutStrata:phase8StratumCounts,knowledgeVersion:data.knowledge.version.id,knowledgeHash:data.knowledge.version.contentHash,
   vocabulary:{symptoms:data.knowledge.symptoms.length,aliases:data.knowledge.aliases.length},
   ...report,strata:Object.fromEntries([...groups].map(([k,g])=>[k,g.report().metrics.all])),intent:Object.fromEntries([...intents].map(([k,v])=>[k,{...v,accuracy:v.total?v.correct/v.total:null}])),privacySafeCounters:analyzer.getMetrics()},null,2));
 }finally{await data.close();}
}
main().catch(e=>{console.error("Isolated Phase 8 evaluation failed",e instanceof Error?e.message:"unknown");process.exitCode=1;});

