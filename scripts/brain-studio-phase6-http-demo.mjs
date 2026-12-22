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

let s=await read();const versionId=s.versionId,sourceId=s.records.knowledge_sources[0].id;
async function invoke(operation,fields={},cookie=editor){return post({operation,versionId,...fields},cookie);}
async function op(operation,fields={}){const r=await invoke(operation,fields);assert.equal(r.status,200,JSON.stringify(r.data));return r.data.data;}
async function write(operation,fields={}){s=await read(versionId);return op(operation,{expectedRevision:s.revision,...fields});}
const created=await write("retest-clinical-corrected-answer",{case:{name:"HTTP neutral fixture baseline",synthetic:true,facts:{fixtureLabel:"fixture-normal",fixtureFlag:true},expected:[]}});
const rule=(id,category,condition,priority=100)=>({id,name:id,description:"Invented neutral marker",category,scope:"synthetic-nonclinical",knowledgeVersion:versionId,version:1,population:"synthetic-only",requiredFields:[],condition,exclusions:[],priority,action:{kind:"record-fixture-marker",markerId:id+"-marker"},sourceReferences:[{sourceId,version:1,verificationStatus:"unreviewed",status:"active"}],review:{status:"draft"},publicationStatus:"draft",testCaseIds:[created.record.id]});
const safety=rule("fixture-http-safety","safety",{op:"EQUALS",field:"fixtureLabel",value:"fixture-safety-trigger"});
const routine=rule("fixture-http-routine","general-information",{op:"EQUALS",field:"fixtureFlag",value:true});
for(const r of [safety,routine])await write("save-clinical-draft",{rule:r});
const evaluate=(facts,extra={})=>op("evaluate-clinical-synthetic",{synthetic:true,facts,...extra});
for(const [flag,truth] of [[true,"TRUE"],[false,"FALSE"],[undefined,"UNKNOWN"]]){const x=await evaluate({fixtureLabel:"fixture-normal",fixtureFlag:flag});assert.equal(x.evaluation.evaluations.find(r=>r.id===routine.id).truth,truth);assert.equal(x.recommendationsPermitted,false);console.log("PASS actual API: "+truth);}
const conflict=rule("fixture-http-conflict","general-information",routine.condition);
await write("save-clinical-draft",{rule:conflict});
const conflictResult=await evaluate({fixtureLabel:"fixture-normal",fixtureFlag:true});assert.equal(conflictResult.status,"RULE_CONFLICT");console.log("PASS conflict",conflictResult.status);
await write("save-clinical-draft",{rule:{...conflict,version:2,priority:1}});
const facts={fixtureLabel:"fixture-normal",fixtureFlag:true};
let x=await evaluate(facts,{withQuestion:true});assert.equal(x.questions.question.id,"fixture-flag-question");
const answer=async(questionId,value)=>{x=await op("answer-clinical-synthetic",{synthetic:true,facts,conversation:x.conversation,conversationKnowledgeVersion:versionId,answer:{questionId,value},expectedConversationRevision:x.conversation.revision});};
await answer("fixture-flag-question","fixture-yes");assert.equal(x.questions.question.id,"fixture-label-question");await answer("fixture-label-question","fixture-a");await answer("fixture-flag-question","fixture-no");assert.equal(x.conversation.answers.length,1);console.log("PASS follow-up correction revision",x.conversation.revision);
const rec=await write("retest-clinical-corrected-answer",{caseId:created.record.id,case:{name:"HTTP corrected fixture",synthetic:true,facts:{fixtureLabel:"fixture-normal",fixtureFlag:false},expected:[{ruleId:routine.id,truth:"FALSE"}]}});
assert.equal(rec.record.result.comparison[0].passed,true);
await write("submit-clinical-review",{ruleId:routine.id,ruleVersion:1});s=await read(versionId);
assert.equal((await invoke("request-clinical-changes",{expectedRevision:s.revision,ruleId:routine.id,ruleVersion:1,note:"Neutral editorial review"},editor)).status,403);
assert.equal((await invoke("request-clinical-changes",{expectedRevision:s.revision,ruleId:routine.id,ruleVersion:1,note:"Neutral editorial review"},reviewer)).status,200);
assert.equal((await invoke("save-clinical-draft",{expectedRevision:s.revision,rule:routine},viewer)).status,403);assert.equal((await invoke("get-clinical-studio",{},patient)).status,403);
assert.notEqual((await invoke("approve-clinical",{},editor)).status,200);
const fail=await evaluate(facts,{simulation:"safety-failure"});assert.equal(fail.evaluation,null);assert.equal(fail.recommendationsPermitted,false);console.log("PASS safety failure",fail.status);
const state=await op("get-clinical-studio");assert.equal(state.clinicalActivation,"disabled");assert.equal(state.drafts.length,4);assert.equal(state.cases.length,2);assert.equal(state.reviews.length,1);s=await read(versionId);assert.equal(s.versions.some(v=>v.status==="published"),false);console.log("PASS persisted revisions, clinical release disabled and role limits");
