import test from "node:test";
import assert from "node:assert/strict";
import { recognizeContext } from "../src/lib/hcc-brain/language/context";
function ctx(text:string, expressions:string[]){
  let cursor=0;
  return recognizeContext(text,expressions.map((expression,i)=>{
    const start=text.indexOf(expression,cursor);cursor=start+expression.length;
    return {start,end:cursor,originalExpression:expression,canonicalName:expression,id:String(i),testEvidence:"preserved"};
  }));
}
test("Banglish fever explicitly denied; contrast cough present",()=>{
  const r=ctx("Amar jor nai but kashi ache.",["jor","kashi"]);
  assert.deepEqual(r.mentions.map(m=>m.assertion),["negated","present"]);
  assert.equal(r.subject,"self");assert.equal(r.mentions[1].subject,"self");
  assert.equal(r.mentions[0].testEvidence,"preserved");
  assert.equal(r.mentions[0].evidence.find(e=>e.kind==="negation")?.expression,"nai");
});
test("earlier Bangla symptom remains historical with separate current denial",()=>{
  const r=ctx("আগে মাথা ব্যথা ছিল, এখন নেই।",["মাথা ব্যথা"]);
  assert.equal(r.mentions[0].temporal,"previous");assert.equal(r.mentions[0].assertion,"present");
  assert.equal(r.mentions[0].currentAssertion,"negated");
  assert.equal(r.mentions[0].transitions?.[0].temporal,"resolved");
});
test("duration before and after separate mentions, original Bengali digits retained",()=>{
  const r=ctx("আমার ৩ দিন ধরে মাথা ব্যথা আর কাশি 2 hours.",["মাথা ব্যথা","কাশি"]);
  assert.deepEqual(r.mentions.map(m=>[m.duration?.value,m.duration?.unit]),[[3,"days"],[2,"hours"]]);
  assert.match(r.mentions[0].duration!.originalExpression,/৩ দিন ধরে/);
});
test("Bangla words and relative durations remain explicit",()=>{
  const r=ctx("দুই সপ্তাহ কাশি, kal theke jor",["কাশি","jor"]);
  assert.deepEqual(r.mentions[0].duration,{kind:"exact",value:2,unit:"weeks",originalExpression:"দুই সপ্তাহ"});
  assert.deepEqual(r.mentions[1].duration,{kind:"relative",originalExpression:"kal theke"});
});
test("approximate duration and original user reported intensity",()=>{
  const r=ctx("My severe headache for about 2 hours.",["headache"]);
  assert.equal(r.mentions[0].intensity,"severe");
  assert.equal(r.mentions[0].duration?.kind,"approximate");
  assert.equal(r.mentions[0].duration?.value,2);
});
test("family experiencers override possessive self marker and carry across conjunctions",()=>{
  const r=ctx("Amar babar matha betha ar kashi ache but amar boner jor nai.",["matha betha","kashi","jor"]);
  assert.deepEqual(r.mentions.map(m=>m.subject),["father","father","sister"]);assert.equal(r.subject,"multiple");
  assert.equal(ctx("My mother had a fever.",["fever"]).mentions[0].subject,"mother");
});
test("previous, recurring, hypothetical and unresolved forms",()=>{
  assert.equal(ctx("Amar age kashi chilo.",["kashi"]).mentions[0].temporal,"previous");
  assert.equal(ctx("majhe majhe kashi",["kashi"]).mentions[0].temporal,"recurring");
  const r=ctx("If fever or cough?",["fever","cough"]);
  assert.deepEqual(r.mentions.map(m=>m.temporal),["hypothetical","hypothetical"]);
  assert.deepEqual(r.mentions.map(m=>m.assertion),["unknown","unknown"]);
});
test("negation scope does not positively infer unclear coordination",()=>{
  const r=ctx("no fever and cough",["fever","cough"]);
  assert.deepEqual(r.mentions.map(m=>m.assertion),["negated","unknown"]);
  const r2=ctx("fever and cough nai",["fever","cough"]);
  assert.deepEqual(r2.mentions.map(m=>m.assertion),["unknown","negated"]);
  const r3=ctx("no fever or cough",["fever","cough"]);
  assert.deepEqual(r3.mentions.map(m=>m.assertion),["negated","negated"]);
});
test("intent is independent, allows multiple and no symptom",()=>{
  const r=ctx("Hello, doctor appointment and hospital information.",[]);
  assert.deepEqual(r.intents,["doctor_search","hospital_search","appointment_request","greeting"]);
  assert.deepEqual(ctx("random unrelated words",[]).intents,["unknown"]);
});
test("uncertainty and questions remain unknown",()=>{
  assert.equal(ctx("maybe headache",["headache"]).mentions[0].assertion,"unknown");
  assert.equal(ctx("headache?",["headache"]).mentions[0].assertion,"unknown");
  assert.equal(ctx("Amar matha betha hocche na",["matha betha"]).mentions[0].assertion,"negated");
});
test("UTF16 offsets strict and all evidence matches original substrings",()=>{
  const source="😷 আমার খুব মাথা ব্যথা হচ্ছে না।";
  const r=ctx(source,["মাথা ব্যথা"]);
  for(const e of r.mentions[0].evidence)assert.equal(source.slice(e.start,e.end),e.expression);
  assert.throws(()=>recognizeContext(source,[{start:0,end:1,canonicalName:"bad",originalExpression:"x"}]),RangeError);
});
test("duration range does not invent a single value; indefinite article denotes one",()=>{
  const r=ctx("cough for 3–4 days",["cough"]);
  assert.deepEqual(r.mentions[0].duration,{kind:"approximate",unit:"days",originalExpression:"3–4 days"});
  assert.equal(ctx("cough for a week",["cough"]).mentions[0].duration?.value,1);
});
test("not-only contrast is not denial; history transition without comma is preserved",()=>{
  assert.equal(ctx("not only fever but cough",["fever","cough"]).mentions[0].assertion,"present");
  const r=ctx("আগে মাথা ব্যথা ছিল এখন নেই",["মাথা ব্যথা"]);
  assert.equal(r.mentions[0].temporal,"previous");assert.equal(r.mentions[0].currentAssertion,"negated");
});
