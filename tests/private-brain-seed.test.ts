import {test} from "node:test";
import assert from "node:assert/strict";
import {analyzeBundledSeed,bundledSeedInfo} from "../src/lib/hcc-brain/pilot/bundled-seed";

test("actual Phase 8 seed recognizes Banglish negation and positive lexical labels",()=>{
 const a=analyzeBundledSeed({text:"amar jor nai kintu matha betha",synthetic:true});
 assert.equal(a.mentions.find(x=>x.name==="fever")?.assertion,"negated");
 assert.equal(a.mentions.find(x=>x.name==="headache")?.assertion,"present");
 assert.equal(a.clinicalEvaluation,"not_performed");assert.equal(a.recommendationsPermitted,false);
 assert.deepEqual([bundledSeedInfo.concepts,bundledSeedInfo.aliases],[65,325]);
 assert.equal(a.knowledge.persistedCustomKnowledge,false);
});
test("unknown period wording stays uncertain and cannot give medical reassurance",()=>{
 const a=analyzeBundledSeed({text:"period off",synthetic:true});
 assert.equal(a.status,"clarification");assert.equal(a.mentions.length,0);
 assert.equal(a.recommendationsPermitted,false);assert.equal(a.clinicalEvaluation,"not_performed");
});
test("synthetic confirmation and input limits are fail closed",()=>{
 assert.throws(()=>analyzeBundledSeed({text:"jor",synthetic:false}));
 assert.throws(()=>analyzeBundledSeed({text:"x".repeat(501),synthetic:true}));
 assert.throws(()=>analyzeBundledSeed({text:"jor",synthetic:true,patientId:"not-permitted"}));
});
