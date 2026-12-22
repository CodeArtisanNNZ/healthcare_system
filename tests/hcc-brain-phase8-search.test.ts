import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { phase8Heldout,phase8Tuning,phase8StratumCounts } from "../src/lib/hcc-brain/evaluation/datasets/phase8";
import { developmentVocabulary } from "../src/lib/hcc-brain/knowledge/database/development-vocabulary";
import { knowledgeContentSchema,type KnowledgeSnapshot } from "../src/lib/hcc-brain/contracts/knowledge-provider";
import { contentHash } from "../src/lib/hcc-brain/utils/immutable";
import { MultilingualDevelopmentAnalyzer } from "../src/lib/hcc-brain/language/development-analyzer";
const hash=(a:unknown)=>createHash("sha256").update(JSON.stringify(a)).digest("hex");
test("Phase 8 independently authored heldout is frozen, 1000 distinct labels and 30 separate tuning examples",()=>{
 assert.equal(phase8Heldout.length,1000);assert.equal(phase8Tuning.length,30);
 assert.equal(hash(phase8Heldout),"e3474e2b43c5fe07df807459d3d667c05d18a05032619d7e3b2fbf9a4b754619");
 assert.equal(hash(phase8Tuning),"01df97aa634e4f45232b5aa9b0d260f857da85cef4bc5e06be38f5838cc65d48");
 assert.deepEqual(phase8StratumCounts,{en:150,bn:150,banglish:150,mixed:100,typo:100,negation:75,temporal:75,multiple:50,ambiguity:50,negative:50,subject:50});
});
const b=developmentVocabulary();
const c=knowledgeContentSchema.parse({symptoms:b.symptoms.map(s=>({id:s.id,canonicalName:s.name_en,expression:s.name_en,locale:"en"})),aliases:b.aliases.map(a=>({id:a.id,symptomId:a.symptom_id,expression:a.expression,locale:a.locale})),dictionaries:[],rules:[],specialtyMappings:[],followUpQuestions:[],responseTemplates:[]});
const snapshot:KnowledgeSnapshot={version:{id:"33000000-0000-4000-8000-000000000001",status:"published",provenance:"development-database",contentHash:contentHash(c),replacesVersionId:null},...c};
const analyzer=new MultilingualDevelopmentAnalyzer(snapshot,{},"isolated-synthetic-development");
const analyze=(message:string)=>analyzer.analyze({requestId:"cc000000-0000-4000-8000-000000000099",message},"isolated-synthetic-development");
test("bounded lexical inflections preserve original text and no clinical evaluation",()=>{
 for(const [text,label] of [["I coughed for a minute","cough"],["I vomited earlier","vomiting"],["আমার মাথায় ব্যথা হচ্ছে","headache"],["Amar jwar hoyeche","fever"]]){
  const r=analyze(text),m=r.mentions.find(x=>x.canonicalName===label);assert.ok(m,text);assert.equal(text.slice(m.start,m.end),m.originalExpression);assert.equal(r.clinicalEvaluation,"not_performed");assert.equal(r.safety.recommendationsPermitted,false);
 }
});
test("metalinguistic references abstain, actual symptom declaration is not suppressed",()=>{
 assert.equal(analyze("Spell the word headache for me").mentions.length,0);
 assert.equal(analyze("জ্বর শব্দের অর্থ লিখে দাও").mentions.length,0);
 assert.ok(analyze("I have headache, how do you spell the word?").mentions.some(m=>m.canonicalName==="headache"));
});
test("contracted negation and family subject evidence preserved",()=>{
 assert.equal(analyze("I haven't been coughing since breakfast").mentions[0]?.assertion,"negated");
 assert.equal(analyze("Father says he feels dizziness").mentions[0]?.subject,"father");
 assert.equal(analyze("Mom reports coughing").mentions[0]?.subject,"mother");
 assert.equal(analyze("I've had drymouth since noon").mentions[0]?.temporal,"current");
});

