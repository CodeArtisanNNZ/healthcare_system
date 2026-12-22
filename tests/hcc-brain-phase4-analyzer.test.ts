import test from "node:test";
import assert from "node:assert/strict";
import { normalizeMultilingual } from "../src/lib/hcc-brain/language/normalizer";
import { detectMultilingual } from "../src/lib/hcc-brain/language/language-detector";
import { MultilingualDevelopmentAnalyzer } from "../src/lib/hcc-brain/language/development-analyzer";
import { developmentVocabulary } from "../src/lib/hcc-brain/knowledge/database/development-vocabulary";
import { knowledgeContentSchema,type KnowledgeSnapshot } from "../src/lib/hcc-brain/contracts/knowledge-provider";
import { contentHash } from "../src/lib/hcc-brain/utils/immutable";
const audience="isolated-synthetic-development", requestId="cc000000-0000-4000-8000-000000000099";
const b=developmentVocabulary();
const content=knowledgeContentSchema.parse({symptoms:b.symptoms.map(s=>({id:s.id,canonicalName:s.name_en,expression:s.name_en,locale:"en"})),aliases:b.aliases.map(a=>({id:a.id,symptomId:a.symptom_id,expression:a.expression,locale:a.locale})),dictionaries:[],rules:[],specialtyMappings:[],followUpQuestions:[],responseTemplates:[]});
const snapshot:KnowledgeSnapshot={version:{id:"33000000-0000-4000-8000-000000000001",status:"published",provenance:"development-database",contentHash:contentHash(content),replacesVersionId:null},...content};
const analyze=(message:string)=>new MultilingualDevelopmentAnalyzer(snapshot,{},audience).analyze({requestId,message},audience);

test("NFC, Unicode Bangla digits, case, whitespace and exact UTF16 offsets",()=>{
 const input="  AMAR  ৩ দিন ধরে মাথা ব্যথা। Cafe\u0301!  ";
 const n=normalizeMultilingual(input);
 assert.equal(n.normalized,"amar 3 দিন ধরে মাথা ব্যথা। café!");
 for(const t of n.tokens)assert.equal(input.slice(t.start,t.end),t.text);
 assert.equal(n.offsets.length,n.normalized.length);
 assert.equal(n.tokens.find(t=>t.normalized==="3")?.text,"৩");
 const e=n.normalized.indexOf("é");assert.equal(input.slice(n.offsets[e].start,n.offsets[e].end),"e\u0301");
 assert.equal(n.tokens.find(t=>t.normalized==="।")?.kind,"punctuation");
});
test("Bangla vowel signs preserved and repeated Latin variant never mutates original",()=>{
 const n=normalizeMultilingual("মাথা ব্যথা cooough");
 assert.equal(n.normalized,"মাথা ব্যথা cooough");
 assert.equal(n.tokens[2].repeatedVariant,"coough");
});
test("language detection distinguishes Banglish, English, mixed and unknown",()=>{
 for(const [text,lang] of [["Amar matha betha","banglish"],["I have headache","en"],["আমার headache","mixed"],["Amar headache","mixed"],["অল্প মাথা ব্যথা","bn"],["xyzzy","unknown"]] as const){
   assert.equal(detectMultilingual(normalizeMultilingual(text),snapshot).language,lang);
 }
});
test("standalone synthetic example retains lexical offsets, negation and duration, no clinical evaluation",()=>{
 const output=analyze("Amar 3 din dhore matha betha but jor nai.");
 assert.equal(output.clinicalEvaluation,"not_performed");
 assert.equal(output.safety.recommendationsPermitted,false);
 const head=output.mentions.find(m=>m.canonicalName==="headache");
 const fever=output.mentions.find(m=>m.canonicalName==="fever");
 assert.equal(head?.assertion,"present");assert.equal(head?.duration?.value,3);
 assert.equal(fever?.assertion,"negated");
 assert.equal(output.explanation.original.slice(head!.start,head!.end),head?.originalExpression);
 assert.ok(output.phase2Matches.every(m=>m.negationStatus!=="unknown"));
});
test("unsafe audience denied and snapshot hash or published status cannot be spoofed",()=>{
 assert.throws(()=>new MultilingualDevelopmentAnalyzer(snapshot));
 assert.throws(()=>new MultilingualDevelopmentAnalyzer({...snapshot,version:{...snapshot.version,status:"draft"}},{},audience));
 assert.throws(()=>new MultilingualDevelopmentAnalyzer({...snapshot,symptoms:snapshot.symptoms.slice(1)},{},audience));
 const a=new MultilingualDevelopmentAnalyzer(snapshot,{},audience);
 assert.throws(()=>a.analyze({requestId,message:"fixture"}));
});
test("invalid input rejected; analytics exposes only numeric aggregates, not input",()=>{
 const a=new MultilingualDevelopmentAnalyzer(snapshot,{},audience);
 assert.throws(()=>a.analyze({requestId,message:""},audience));
 const result=a.analyze({requestId,message:"zzunmatchedprivatemarker"},audience);
 assert.equal(result.unknownExpression,true);assert.equal(result.clarificationRequired,true);
 assert.equal(result.clinicalEvaluation,"not_performed");
 const metrics=a.getMetrics();
 assert.equal(metrics.requests,2);assert.equal(metrics.invalid,1);
 assert.ok(Object.values(metrics).every(x=>typeof x==="number"));
 assert.ok(!JSON.stringify(metrics).includes("zzunmatchedprivatemarker"));
});
test("production blocks even a caller using synthetic-development marker",()=>{
 const prior=process.env.NODE_ENV;Object.assign(process.env,{NODE_ENV:"production"});
 try{assert.throws(()=>new MultilingualDevelopmentAnalyzer(snapshot,{},audience));}
 finally{if(prior===undefined)Reflect.deleteProperty(process.env,"NODE_ENV");else Object.assign(process.env,{NODE_ENV:prior});}
});
test("owner Bangla temporal, duration and multiple-symptom examples work end to end",()=>{
 const historical=analyze("আগে মাথা ব্যথা ছিল, এখন নেই।").mentions.find(m=>m.canonicalName==="headache");
 assert.equal(historical?.temporal,"previous");assert.equal(historical?.currentAssertion,"negated");
 const current=analyze("আমার জ্বর, কাশি এবং মাথা ব্যথা হচ্ছে।");
 assert.deepEqual(current.mentions.map(m=>m.canonicalName),["fever","cough","headache"]);
 const duration=analyze("৩ দিন ধরে মাথা ব্যথা").mentions.find(m=>m.canonicalName==="headache");
 assert.equal(duration?.duration?.value,3);assert.equal(duration?.duration?.originalExpression,"৩ দিন ধরে");
});
test("owner romanized variants, swapped spelling and family subject work end to end",()=>{
 for(const text of ["Amar MATHA betha","Amar   matha   betha","Amar matha batha","matha byatha","mathay betha","matha bethaa","matha betah","headach","hedache"]){
   assert.ok(analyze(text).mentions.some(m=>m.canonicalName==="headache"),text);
 }
 assert.equal(analyze("Amar babar matha betha.").mentions[0]?.subject,"father");
 assert.equal(analyze("Amar boner kashi hocche.").mentions[0]?.subject,"sister");
 assert.equal(analyze("My mother had a fever.").mentions[0]?.subject,"mother");
 assert.equal(analyze("Amar jor nai but kashi ache.").mentions[0]?.assertion,"negated");
 assert.equal(analyze("Amar jor nai but kashi ache.").mentions[1]?.assertion,"present");
});
test("ambiguous shared alias from synthetic dictionary retains both alternatives and no legacy selection",()=>{
 const changed={...content,aliases:[...content.aliases,{id:"fixture-shared-a",symptomId:content.symptoms[0].id,expression:"shared lexical token",locale:"en" as const},{id:"fixture-shared-b",symptomId:content.symptoms[1].id,expression:"shared lexical token",locale:"en" as const}]};
 const local:KnowledgeSnapshot={...changed,version:{...snapshot.version,contentHash:contentHash(changed)}};
 const a=new MultilingualDevelopmentAnalyzer(local,{},audience).analyze({requestId,message:"shared lexical token"},audience);
 assert.equal(a.mentions[0]?.ambiguity,true);
 assert.equal(a.mentions[0]?.candidates.length,2);
 assert.equal(a.clarificationRequired,true);assert.equal(a.phase2Matches.length,0);
 assert.equal(a.clinicalEvaluation,"not_performed");
});
