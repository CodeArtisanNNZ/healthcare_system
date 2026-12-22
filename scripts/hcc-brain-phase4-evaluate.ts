import { randomUUID } from "node:crypto";
import { heldoutCases } from "../src/lib/hcc-brain/evaluation/datasets/heldout";
import { openDevelopmentVocabulary } from "../src/lib/hcc-brain/evaluation/development-snapshot";
import { MultilingualDevelopmentAnalyzer } from "../src/lib/hcc-brain/language/development-analyzer";
import { HeldoutMetrics } from "../src/lib/hcc-brain/evaluation/metrics/heldout-metrics";
async function main(){
  const data=await openDevelopmentVocabulary();
  try{
    const audience="isolated-synthetic-development";
    const analyzer=new MultilingualDevelopmentAnalyzer(data.knowledge,{},audience);
    const evaluation=new HeldoutMetrics(data.codes);
    if(heldoutCases.length<500)throw Error("Incomplete independently labeled dataset");
    for(const item of heldoutCases){
      const result=analyzer.analyze({requestId:randomUUID(),message:item.text},audience);
      evaluation.add(item,result);
    }
    console.log(JSON.stringify({scope:"synthetic language evaluation; not clinical validation",version:data.knowledge.version.id,knowledgeHash:data.knowledge.version.contentHash,
      vocabulary:{symptoms:data.knowledge.symptoms.length,aliases:data.knowledge.aliases.length},
      categories:heldoutCases.reduce<Record<string,number>>((a,c)=>(a[c.category]=(a[c.category]??0)+1,a),{}),
      ...evaluation.report(),privacySafeCounters:analyzer.getMetrics()},null,2));
  }finally{await data.close();}
}
main().catch(e=>{console.error("Isolated evaluation failed",e instanceof Error?e.message:"unknown");process.exitCode=1;});
