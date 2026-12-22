import assert from "node:assert/strict";
import test from "node:test";
import {getPickerOptions,resolveSelection,selectionInputSchema} from "../src/lib/hcc-brain/pilot/selection";
import {indexPicker,searchPicker} from "../src/lib/hcc-brain/pilot/selection-search";
import {bundledSeedInfo} from "../src/lib/hcc-brain/pilot/bundled-seed";
const options=getPickerOptions();
const index=indexPicker(options);
test("picker same active lexical seed and projected fields only",()=>{
 assert.equal(options.length,bundledSeedInfo.concepts);assert.equal(new Set(options.map(o=>o.id)).size,options.length);
 assert.deepEqual(Object.keys(options[0]).sort(),["aliases","bn","en","id"]);
});
test("English Bangla Banglish search capped and selected labels excluded",()=>{
 for(const q of ["headache","মাথা ব্যথা","matha betha"]){const result=searchPicker(index,q,[]);assert.ok(result.some(x=>x.en==="headache"));assert.ok(result.length<=12);}
 const first=searchPicker(index,"",[])[0];assert.ok(!searchPicker(index,"",[first.id]).some(x=>x.id===first.id));
 assert.equal(searchPicker(index,"garbage-no-such-lexical-entry",[]).length,0);
});
test("ten unique IDs accepted without inferring assertion; clarification preserved",()=>{
 const selectedIds=options.slice(0,10).map(x=>x.id);const r=resolveSelection({mode:"selection",selectedIds,needsClarification:true,synthetic:true});
 assert.equal(r.selected.length,10);assert.equal(r.status,"clarification");assert.equal(r.clinicalEvaluation,"not_performed");assert.equal(r.recommendationsPermitted,false);assert.ok(!("mentions" in r));assert.equal(r.knowledge.concepts,options.length);
});
test("eleven, duplicate, unknown, false consent, extraneous fields denied",()=>{
 const base={mode:"selection",selectedIds:[options[0].id],needsClarification:false,synthetic:true};
 for(const input of [{...base,selectedIds:options.slice(0,11).map(x=>x.id)},{...base,selectedIds:[options[0].id,options[0].id]},{...base,selectedIds:["00000000-0000-4000-8000-000000000000"]},{...base,synthetic:false},{...base,text:"unrelated"}])assert.throws(()=>resolveSelection(input));
 assert.equal(selectionInputSchema.safeParse(base).success,true);
});
test("1000-option search keeps visible output bounded",()=>{
 const large=Array.from({length:1000},(_,i)=>({id:String(i),en:"fictional sample "+i,bn:"উদাহরণ "+i,aliases:["sample "+i]}));
 assert.equal(searchPicker(indexPicker(large),"sample",[]).length,12);
 assert.equal(searchPicker(indexPicker(large),"sample 999",[])[0].id,"999");
});
