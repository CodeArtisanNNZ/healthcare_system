import { openDevelopmentVocabulary } from "../src/lib/hcc-brain/evaluation/development-snapshot";
import { MultilingualDevelopmentAnalyzer } from "../src/lib/hcc-brain/language/development-analyzer";
async function main(){
  const data=await openDevelopmentVocabulary();
  try{
    const audience="isolated-synthetic-development";
    const analyzer=new MultilingualDevelopmentAnalyzer(data.knowledge,{},audience);
    for(const [i,message] of ["Amar 3 din dhore matha betha but jor nai.","আগে মাথা ব্যথা ছিল, এখন নেই।","Amar babar matha betah ar kashi hocche."].entries()){
      const r=analyzer.analyze({requestId:"44000000-0000-4000-8000-"+String(i+1).padStart(12,"0"),message},audience);
      console.log(JSON.stringify({message,knowledgeVersion:r.knowledgeVersion,language:r.language,subject:r.subject,intents:r.intents,
        mentions:r.mentions.map(m=>({canonicalName:m.canonicalName,originalExpression:m.originalExpression,assertion:m.assertion,temporal:m.temporal,currentAssertion:m.currentAssertion,subject:m.subject,duration:m.duration,method:m.matchMethod,textSimilarityScore:m.textSimilarityScore,span:[m.start,m.end]})),
        clarificationRequired:r.clarificationRequired,clinicalEvaluation:r.clinicalEvaluation,safety:r.safety},null,2));
    }
  }finally{await data.close();}
}
main().catch(e=>{console.error("Isolated demo failed",e instanceof Error?e.message:"unknown");process.exitCode=1;});
