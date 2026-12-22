/** Actual isolated Next.js route/API smoke and persistence demo. No browser rendering claims. */
import { createServerClient } from "@supabase/ssr";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
const base=process.env.HCC_STUDIO_DEMO_URL??"http://127.0.0.1:3105";
const auth=process.env.HCC_STUDIO_DEMO_AUTH??"http://127.0.0.1:54421";
if(process.env.NODE_ENV==="production"||![base,auth].every(x=>new URL(x).hostname==="127.0.0.1"))throw Error("Loopback synthetic test only");
async function credentials(name){
 const jar=new Map();const client=createServerClient(auth,"local-fixture-key",{cookies:{getAll:()=>Array.from(jar).map(([name,value])=>({name,value})),setAll:xs=>xs.forEach(x=>jar.set(x.name,x.value))}});
 const s=await client.auth.signInWithPassword({email:name+"@studio.invalid",password:"local-only-synthetic"});assert.ok(s.data.session,s.error?.message);
 return [...jar].map(([n,v])=>n+"="+encodeURIComponent(v)).join("; ");
}
const editor=await credentials("editor"),viewer=await credentials("viewer"),patient=await credentials("patient"),reviewer=await credentials("reviewer");
async function post(body,cookie=editor,origin=true){
 const r=await fetch(base+"/api/admin/brain-studio",{method:"POST",headers:{"Content-Type":"application/json",Cookie:cookie,...(origin?{Origin:base,"Sec-Fetch-Site":"same-origin"}:{})},body:JSON.stringify(body)});
 const raw=await r.text();try{return {status:r.status,data:JSON.parse(raw)};}catch{return {status:r.status,data:{error:raw.slice(0,250)}};}
}
async function call(body){const r=await post(body);assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.ok,true);return r.data.data;}
const read=(versionId)=>call({operation:"read",versionId});
const page=await fetch(base+"/admin/brain-studio",{headers:{Cookie:editor},redirect:"manual"});const html=await page.text();
assert.equal(page.status,200);assert.ok(html.includes("Brain Studio"));console.log("PASS actual protected route response");
let s=await read();const initial=s.versionId;console.log("PASS initial seed",s.records.symptoms.length,s.records.aliases.length);
async function mutate(m){s=await call({operation:"mutate",mutation:{expectedRevision:s.revision,versionId:s.versionId,...m}});return s;}
await mutate({action:"fork",description:"Synthetic HTTP acceptance before variation"});const draft=s.versionId;
const id=randomUUID(),source=s.records.knowledge_sources[0].id;
await mutate({action:"save",table:"symptoms",row:{id,code:"studio-sample-resonance",name_en:"Studio sample resonance",name_bn:"স্টুডিও নমুনা অনুভূতি",description_en:"Invented QA concept only",description_bn:"পরীক্ষামূলক শব্দ, চিকিৎসা তথ্য নয়।",category:"Synthetic",body_system:null,status:"draft",review_status:"draft",source_id:source}});
for(const [locale,expression] of [["en","sample resonance"],["bn","নমুনা অনুভূতি"],["banglish","nomuna onubhuti"]])await mutate({action:"save",table:"aliases",row:{id:randomUUID(),symptom_id:id,source_id:source,locale,expression,normalized_expression:expression.normalize("NFC").toLowerCase(),kind:"synonym",status:"active",review_status:"draft"}});
s=await read(draft);assert.equal(s.records.aliases.filter(x=>x.symptom_id===id).length,3);console.log("PASS saved synthetic concept and 3 languages, reread from DB",draft,id);
const sample="Amar nomuna onubhti ache.";const analyze=versionId=>call({operation:"playground",versionId,text:sample,synthetic:true});
const before=await analyze(draft);assert.equal(before.clinicalEvaluation,"not_performed");console.log("PASS draft playground before",before.mentions.map(x=>[x.canonicalName,x.matchMethod,x.textSimilarityScore]));
await mutate({action:"fork",description:"Synthetic HTTP acceptance after variation"});const afterId=s.versionId;
await mutate({action:"save",table:"aliases",row:{id:randomUUID(),symptom_id:id,source_id:source,locale:"banglish",expression:"nomuna onubhti",normalized_expression:"nomuna onubhti",kind:"spelling",status:"active",review_status:"draft"}});
const after=await analyze(afterId);assert.ok(after.mentions.some(x=>x.symptomId===id&&x.matchMethod==="alias"));console.log("PASS retest after adding alias",after.mentions.map(x=>[x.canonicalName,x.matchMethod,x.textSimilarityScore]));
const comparison=await call({operation:"compare-analysis",versionId:afterId,compareVersionId:draft,text:sample,synthetic:true});assert.equal(comparison.current.clinicalEvaluation,"not_performed");console.log("PASS before/after comparison",comparison.added,comparison.removed);
await call({operation:"save-test-case",expectedRevision:s.revision,case:{name:"Synthetic HTTP variation test",text:sample,synthetic:true,expectedIds:[id],expectedAssertions:{[id]:"present"}}});s=await read(afterId);
const batch=await call({operation:"batch-test",expectedRevision:s.revision,versionId:afterId,synthetic:true});s=await read(afterId);console.log("PASS saved regression & real batch",batch.passed,batch.cases,batch.precision,batch.recall);
await mutate({action:"submit-review"});assert.equal(s.versions.find(v=>v.id===afterId).status,"in_review");assert.equal(s.versions.filter(v=>v.status==="published").length,0);console.log("PASS submit review, isolated no publication");
assert.equal((await post({operation:"read"},patient)).status,403);
assert.equal((await post({operation:"mutate",mutation:{action:"create-draft",expectedRevision:s.revision,versionId:afterId}},viewer)).status,403);
assert.equal((await post({operation:"mutate",mutation:{action:"create-draft",expectedRevision:s.revision,versionId:afterId}},reviewer)).status,403);
assert.equal((await post({operation:"mutate",mutation:{action:"create-draft",expectedRevision:0,versionId:afterId}})).status,409);
assert.notEqual((await post({operation:"mutate",mutation:{action:"approve",expectedRevision:s.revision,versionId:afterId}})).status,200);
assert.equal((await post({operation:"read"},editor,false)).status,403);
assert.equal((await read(afterId)).versions.find(v=>v.id===afterId).status,"in_review");console.log("PASS role authorization, stale revision, approval blocked, CSRF and persisted review status");
