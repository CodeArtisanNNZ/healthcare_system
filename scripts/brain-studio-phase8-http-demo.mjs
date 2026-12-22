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
const editor=await credentials("editor"),viewer=await credentials("viewer"),patient=await credentials("patient"),reviewer=await credentials("reviewer"),publisher=await credentials("publisher");
async function post(body,cookie=editor,origin=true){
 const r=await fetch(base+"/api/admin/brain-studio",{method:"POST",headers:{"Content-Type":"application/json",Cookie:cookie,...(origin?{Origin:base,"Sec-Fetch-Site":"same-origin"}:{})},body:JSON.stringify(body)});
 const raw=await r.text();try{return {status:r.status,data:JSON.parse(raw)};}catch{return {status:r.status,data:{error:raw.slice(0,250)}};}
}
async function call(body){const r=await post(body);assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.ok,true);return r.data.data;}
const read=(versionId)=>call({operation:"read",versionId});
const page=await fetch(base+"/admin/brain-studio",{headers:{Cookie:editor},redirect:"manual"});const html=await page.text();
assert.equal(page.status,200);assert.ok(html.includes("Brain Studio"));console.log("PASS actual protected route response");

const timings=[];
async function api(operation,body,cookie=viewer,origin=true){
 const started=performance.now();const r=await fetch(base+"/api/brain/"+operation,{method:"POST",headers:{"Content-Type":"application/json",Cookie:cookie,...(origin?{Origin:base,"Sec-Fetch-Site":"same-origin"}:{})},body:JSON.stringify(body)});
 const result={status:r.status,data:await r.json()};timings.push({operation,ms:performance.now()-started,status:r.status});return result;
}
async function brain(operation,p,cookie=viewer){const r=await api(operation,{synthetic:true,...p},cookie);assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.ok,true);return r.data.data;}
const status=()=>brain("status",{},editor);
const release=(operation,p,cookie=editor)=>brain("release",{operation,...p},cookie);
let s=await read();const oldDraft=s.versionId;
assert.equal((await brain("analyze",{text:"I have a headache."})).status,"unavailable");
let out=await release("create-draft",{studioVersionId:oldDraft});const first=out.createdVersionId;assert.ok(first);
assert.equal((await brain("analyze",{text:"I have a headache."})).status,"unavailable");
await release("submit",{versionId:first});
assert.equal((await api("release",{synthetic:true,operation:"approve",versionId:first},editor)).status,403);
await release("approve",{versionId:first},reviewer);await release("publish",{versionId:first},publisher);
assert.equal((await brain("status",{})).activeVersionId,first);
const coldStart=performance.now(),cold=await brain("analyze",{text:"I have a headache."}),coldMs=performance.now()-coldStart;
const warmStart=performance.now(),warm=await brain("analyze",{text:"I have a headache."}),warmMs=performance.now()-warmStart;
assert.ok(cold.mentions.length&&warm.mentions.length);assert.equal(cold.knowledgeVersion,first);
console.log("PASS separate technical release, published snapshot cold/warm",coldMs.toFixed(1),warmMs.toFixed(1));
const id=randomUUID(),source=s.records.knowledge_sources[0].id;
async function mutate(m){s=await call({operation:"mutate",mutation:{expectedRevision:s.revision,versionId:s.versionId,...m}});return s;}
await mutate({action:"fork",description:"Phase 7 invented lexical change"});
await mutate({action:"save",table:"symptoms",row:{id,code:"stage7-sample-resonance",name_en:"Sample resonance",name_bn:"নমুনা অনুভূতি",description_en:"Invented technical fixture only",description_bn:"পরীক্ষামূলক শব্দ।",category:"Synthetic",body_system:null,status:"draft",review_status:"draft",source_id:source}});
for(const [locale,expression] of [["en","sample resonance"],["bn","নমুনা অনুভূতি"],["banglish","nomuna onubhuti"]])await mutate({action:"save",table:"aliases",row:{id:randomUUID(),symptom_id:id,source_id:source,locale,expression,normalized_expression:expression.normalize("NFC").toLowerCase(),kind:"synonym",status:"active",review_status:"draft"}});
// Persist a real synthetic Studio test case and draft rule; these never enter released vocabulary.
const clinical=(operation,fields={})=>call({operation,versionId:s.versionId,...fields});
s=await read(s.versionId);const neutralCase=await clinical("retest-clinical-corrected-answer",{expectedRevision:s.revision,case:{name:"RC neutral fixture",synthetic:true,facts:{fixtureLabel:"fixture-normal",fixtureFlag:true},expected:[]}});
const mk=(id,category,condition)=>({id,name:id,description:"Invented neutral RC marker",category,scope:"synthetic-nonclinical",knowledgeVersion:s.versionId,version:1,population:"synthetic-only",requiredFields:[],condition,exclusions:[],priority:100,action:{kind:"record-fixture-marker",markerId:id+"-marker"},sourceReferences:[{sourceId:source,version:1,verificationStatus:"unreviewed",status:"active"}],review:{status:"draft"},publicationStatus:"draft",testCaseIds:[neutralCase.record.id]});
for(const rule of [mk("fixture-rc-safety","safety",{op:"EQUALS",field:"fixtureLabel",value:"fixture-safety-trigger"}),mk("fixture-rc-routine","general-information",{op:"EQUALS",field:"fixtureFlag",value:true})]){
 s=await read(s.versionId);await clinical("save-clinical-draft",{expectedRevision:s.revision,rule});
}
const evalFixture=(facts,simulation="none")=>clinical("evaluate-clinical-synthetic",{synthetic:true,facts,simulation});
for(const [flag,truth] of [[true,"TRUE"],[false,"FALSE"],[undefined,"UNKNOWN"]]){const r=await evalFixture({fixtureLabel:"fixture-normal",fixtureFlag:flag});assert.equal(r.evaluation.evaluations.find(e=>e.id==="fixture-rc-routine").truth,truth);assert.equal(r.recommendationsPermitted,false);}
const safety=await evalFixture({fixtureLabel:"fixture-normal",fixtureFlag:true},"safety-failure");assert.equal(safety.evaluation,null);assert.equal(safety.recommendationsPermitted,false);
assert.notEqual((await post({operation:"approve-clinical",versionId:s.versionId},editor)).status,200);
console.log("PASS neutral rule persisted, actual TRUE/FALSE/UNKNOWN, safety failure, real clinical approval denied");
const expr="Amar nomuna onubhuti ache.";
const playground=await call({operation:"playground",versionId:s.versionId,text:expr,synthetic:true});assert.ok(playground.mentions.some(m=>m.symptomId===id));
const previous=await call({operation:"playground",versionId:oldDraft,text:expr,synthetic:true});assert.ok(!previous.mentions.some(m=>m.symptomId===id));
assert.ok(!(await brain("analyze",{text:expr})).mentions.some(m=>m.id===id));
out=await release("create-draft",{studioVersionId:s.versionId});const second=out.createdVersionId;assert.ok(second);
await release("submit",{versionId:second});await release("approve",{versionId:second},reviewer);await release("publish",{versionId:second},publisher);
const staged=await brain("analyze",{text:expr});assert.ok(staged.mentions.some(m=>m.id===id));assert.equal(staged.knowledgeVersion,second);
for(const text of ["I have a headache.","Amar matha betha.","আমার মাথা ব্যথা।","Matha betah.","Amar jor nai.","Amar age kashi chilo.","3 din dhore matha betha.","Amar matha betha ar kashi hocche."]){const d=await brain("analyze",{text});assert.equal(d.clinicalEvaluation,"not_performed");assert.equal(d.recommendationsPermitted,false);console.log("LANG",text,d.language,d.status,d.mentions.map(m=>[m.name,m.assertion,m.temporal,m.subject]));assert.ok(!("explanation" in d));}
const unclear=await brain("analyze",{text:"Zyx unknown fixture"});assert.equal(unclear.status,"clarification");assert.ok(unclear.clarification);
const yes=await brain("follow-up",{sessionId:unclear.sessionId,expectedRevision:unclear.revision,answer:"yes"});const no=await brain("follow-up",{sessionId:yes.sessionId,expectedRevision:yes.revision,answer:"no"});assert.equal(no.revision,3);assert.ok(no.message.includes("rejected"));
assert.equal((await api("follow-up",{synthetic:true,sessionId:no.sessionId,expectedRevision:no.revision,answer:"yes"},editor)).status,409);
await brain("feedback",{sessionId:no.sessionId,helpful:true});
for(const text of ["Find doctor in Dhaka","ঢাকায় ডাক্তার দেখাও","daktar khujo Dhaka te","Find hospital in Dhanmondi","Show medicine Fixture Brand Alpha","Find caregiver in Dhaka","Show ambulance","Book appointment"]){const d=await brain("search",{text});console.log("DIRECTORY",text,d.directory.status,d.directory.results.map(r=>[r.intent,r.status,r.externalCalls]));assert.equal(d.emergencyPath,"/emergency");for(const e of d.directory.results)assert.equal(e.externalCalls,0);}
const failed=await brain("analyze",{text:"Find doctor in Dhaka",simulation:"provider-failure"});assert.equal(failed.status,"directory");assert.equal(failed.directory.status,"recognized");
const timeout=await brain("analyze",{text:"Zyx unknown fixture",simulation:"timeout"});assert.equal(timeout.status,"unavailable");
assert.equal((await api("analyze",{text:"hi",synthetic:true},patient)).status,403);
assert.equal((await api("status",{synthetic:true},editor,false)).status,403);
assert.equal((await api("analyze",{text:"x".repeat(9000),synthetic:true})).status,413);
assert.equal((await api("analyze",{text:"hi",synthetic:true,clinical:true})).status,400);
assert.equal((await api("release",{synthetic:true,operation:"publish",versionId:second},viewer)).status,403);
const same=await brain("analyze",{text:"unknown invented sample"});
const races=await Promise.all([api("analyze",{synthetic:true,text:"Amar matha betha",sessionId:same.sessionId,expectedRevision:same.revision}),api("analyze",{synthetic:true,text:"আমার মাথা ব্যথা",sessionId:same.sessionId,expectedRevision:same.revision})]);
assert.deepEqual(races.map(r=>r.status).sort(),[200,409]);console.log("PASS concurrent stale replacement rejected");
const observed=await Promise.all(["I have a headache.","Amar matha betha.","আমার মাথা ব্যথা।"].map(text=>brain("analyze",{text})));assert.ok(observed.every(r=>r.knowledgeVersion===second));
await release("rollback",{versionId:first},publisher);assert.ok(!(await brain("analyze",{text:expr})).mentions.some(m=>m.id===id));
assert.equal((await api("follow-up",{synthetic:true,sessionId:no.sessionId,expectedRevision:no.revision,answer:"yes"})).status,409);
const final=await status();assert.equal(final.activeVersionId,first);assert.equal(final.clinicalActivation,"disabled");
const pagePreview=await fetch(base+"/admin/brain-studio/assistant-preview",{headers:{Cookie:viewer},redirect:"manual"});assert.equal(pagePreview.status,200);
console.log("PASS staged lexical change, version isolation/rollback, clarification/correction/owner scope, fallback, API authorization and local protected preview");
const sorted=timings.map(x=>x.ms).sort((a,b)=>a-b);console.log("METRICS",JSON.stringify({httpCalls:sorted.length,httpAvgMs:sorted.reduce((a,b)=>a+b,0)/sorted.length,httpMedianMs:sorted[Math.ceil(sorted.length*.5)-1],httpP95Ms:sorted[Math.ceil(sorted.length*.95)-1],httpP99Ms:sorted[Math.ceil(sorted.length*.99)-1],httpErrors:timings.filter(t=>t.status>=400).length,coldMs,warmMs,controller:final.metrics,releaseCache:final.release.cache}));
