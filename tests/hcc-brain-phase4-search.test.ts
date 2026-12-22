import {test} from "node:test";
import assert from "node:assert/strict";
import { normalizeMultilingual } from "../src/lib/hcc-brain/language/normalizer";
import { MultilingualSearchEngine, multilingualSearchConfigSchema } from "../src/lib/hcc-brain/search/multilingual-search";
import { editDistance } from "../src/lib/hcc-brain/search/fuzzy-matcher";
import { developmentVocabulary } from "../src/lib/hcc-brain/knowledge/database/development-vocabulary";
import type { KnowledgeSnapshot } from "../src/lib/hcc-brain/contracts/knowledge-provider";
import { contentHash } from "../src/lib/hcc-brain/utils/immutable";
const bundle=developmentVocabulary();
const content={
 symptoms:bundle.symptoms.map(x=>({id:x.id,canonicalName:x.name_en,expression:x.name_en,locale:"en" as const})),
 aliases:bundle.aliases.map(x=>({id:x.id,symptomId:x.symptom_id,expression:x.expression,locale:x.locale})),
 dictionaries:[],rules:[],specialtyMappings:[],followUpQuestions:[],responseTemplates:[]
};
const k:KnowledgeSnapshot={...content,version:{id:"cc000000-0000-4000-8000-000000000031",contentHash:contentHash(content),status:"published",provenance:"development-database",replacesVersionId:null}};
const engine=new MultilingualSearchEngine();
const search=(text:string,instance=engine,knowledge=k)=>instance.search(text,normalizeMultilingual(text).tokens,knowledge,new AbortController().signal);
const names=(text:string)=>search(text).mentions.map(x=>x.canonicalName);
test("canonical then exact alias offsets and multiword longest lock",()=>{
 assert.deepEqual(names("I have dry cough and headache"),["dry cough","headache"]);
 const r=search("My HEADACHE, কাশি.");
 assert.deepEqual(r.mentions.map(m=>[m.originalExpression,m.matchMethod]),[["HEADACHE","exact"],["কাশি","alias"]]);
 assert.equal(r.comparisons,0);
});
test("mixed Bangla and Banglish spacing/curated variants",()=>{
 for(const text of ["আমার মাথা ব্যথা","mathabetha","Amar matha batha","mathay betha","matha betah","matha bethaa"]) assert.ok(names(text).includes("headache"),text);
 assert.deepEqual(names("jhor asche, kaashi hoise"),["fever","cough"]);
 assert.equal(search("jhor asche").mentions[0]?.originalExpression,"jhor");
});
test("fuzzy insert delete swap and short restrictions",()=>{
 assert.equal(editDistance("betha","betah",true),1);
 assert.equal(editDistance("betha","betah",false),2);
 for(const [q,expected] of [["headach","headache"],["hedache","headache"],["fevr","fever"],["kasii","cough"],["headaaache","headache"]])assert.ok(names(q).includes(expected),q);
 assert.deepEqual(names("ever jar cat coach cash"),[]);
});
test("punctuation blocks phrase spanning",()=>{
 assert.equal(search("matha, betha").mentions.some(m=>m.canonicalName==="headache"),false);
 assert.deepEqual(names("cough, fever and headache"),["cough","fever","headache"]);
});
test("identical alias ambiguity retains candidate alternatives",()=>{
 const x=k.symptoms[0], y=k.symptoms[1];
 const changed={...content,aliases:[...content.aliases,{id:"test-conflict-1",symptomId:x.id,expression:"shared token",locale:"en" as const},{id:"test-conflict-2",symptomId:y.id,expression:"shared token",locale:"en" as const}]};
 const snap={...changed,version:{...k.version,id:"cc000000-0000-4000-8000-000000000032",contentHash:contentHash(changed)}};
 const r=search("shared token",engine,snap);
 assert.equal(r.mentions[0]?.ambiguity,true);assert.equal(r.mentions[0]?.candidates.length,2);
 assert.equal(search("shared token",engine,k).mentions.length,0);
});
test("limits and configurable fuzzy switch; offset corruption rejected",()=>{
 assert.equal(search("headach",new MultilingualSearchEngine({fuzzy:false})).mentions.length,0);
 assert.equal(search("x".repeat(1300)).rejected[0]?.reason,"input-limit");
 assert.equal(engine.search("abc",[{text:"wrong",start:0,end:3}],k,new AbortController().signal).rejected[0]?.reason,"invalid-offset");
 assert.equal(multilingualSearchConfigSchema.safeParse({minFuzzyChars:2}).success,false);
 assert.equal(multilingualSearchConfigSchema.safeParse({exactPriority:4,aliasPriority:8}).success,false);
});
test("abort signal honored, repeated mentions retain distinct offsets",()=>{
 const signal=AbortSignal.abort();
 assert.throws(()=>engine.search("fever",normalizeMultilingual("fever").tokens,k,signal));
 const r=search("fever, fever");
 assert.deepEqual(r.mentions.map(m=>[m.start,m.end]),[[0,5],[7,12]]);
});
