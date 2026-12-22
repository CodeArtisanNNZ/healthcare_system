import {test} from "node:test";
import assert from "node:assert/strict";
import {analyzeBundledSeed,bundledSeedInfo} from "../src/lib/hcc-brain/pilot/bundled-seed";

test("expanded seed recognizes Banglish negation and positive lexical labels",()=>{
 const a=analyzeBundledSeed({text:"amar jor nai kintu matha betha",synthetic:true});
 assert.equal(a.mentions.find(x=>x.name==="fever")?.assertion,"negated");
 assert.equal(a.mentions.find(x=>x.name==="headache")?.assertion,"present");
 assert.equal(a.clinicalEvaluation,"not_performed");assert.equal(a.recommendationsPermitted,false);
 assert.deepEqual([bundledSeedInfo.concepts,bundledSeedInfo.aliases],[80,499]);
 assert.equal(a.knowledge.persistedCustomKnowledge,false);
});
test("unknown period wording stays uncertain and cannot give medical reassurance",()=>{
 const a=analyzeBundledSeed({text:"period off",synthetic:true});
 assert.equal(a.status,"clarification");assert.equal(a.mentions.length,0);assert.equal(a.clarificationReason,"ambiguous-period-wording");
 assert.equal(a.recommendationsPermitted,false);assert.equal(a.clinicalEvaluation,"not_performed");
});
test("synthetic confirmation and input limits are fail closed",()=>{
 assert.throws(()=>analyzeBundledSeed({text:"jor",synthetic:false}));
 assert.throws(()=>analyzeBundledSeed({text:"x".repeat(501),synthetic:true}));
 assert.throws(()=>analyzeBundledSeed({text:"jor",synthetic:true,patientId:"not-permitted"}));
});

test("explicit invented menstrual wording and no inferred medical evaluation",()=>{
 const a=analyzeBundledSeed({text:"Amar period late",synthetic:true});
 assert.ok(a.mentions.some(m=>m.name==="late period"));
 assert.equal(a.clinicalEvaluation,"not_performed");assert.equal(a.recommendationsPermitted,false);
 for(const text of ["our class period is off","period off","আমার মাসিক বন্ধ","Amar period off kintu matha betha"]){const x=analyzeBundledSeed({text,synthetic:true});assert.equal(x.status,"clarification");assert.ok(!x.mentions.some(m=>/period|menstrual/.test(m.name)));}
});
test("multilingual expanded phrases and context remain neutral",()=>{
 for(const [text,name] of [["My stomach hurts","abdominal pain"],["আমার শ্বাস নিতে কষ্ট","breathlessness"],["Amar pete betha","abdominal pain"],["My father has difficulty breathing","breathlessness"],["amar matha ghuray","dizziness"]]){const x=analyzeBundledSeed({text,synthetic:true});assert.ok(x.mentions.some(m=>m.name===name),text);assert.equal(x.clinicalEvaluation,"not_performed");}
 const negative=analyzeBundledSeed({text:"No chest pain but my tooth hurts",synthetic:true});assert.equal(negative.mentions.find(m=>m.name==="chest pain")?.assertion,"negated");assert.equal(negative.mentions.find(m=>m.name==="toothache")?.assertion,"present");
});

test("ambiguous wording preserves both unreviewed lexical labels and abstains",()=>{const a=analyzeBundledSeed({text:"I have a heavy head",synthetic:true});assert.equal(a.status,"clarification");const m=a.mentions.find(m=>m.alternatives);assert.deepEqual(new Set(m?.alternatives?.map(x=>x.name)),new Set(["headache","head pressure"]));assert.equal(a.recommendationsPermitted,false);});
test("new temporal wording is annotated without clinical evaluation",()=>{for(const [text,temporal] of [["My father had cough last night","previous"],["আমার কাশি প্রতিদিন","recurring"],["I have cough still","current"]]){const a=analyzeBundledSeed({text,synthetic:true});assert.equal(a.mentions.find(m=>m.name==="cough")?.temporal,temporal);assert.equal(a.clinicalEvaluation,"not_performed");}});
