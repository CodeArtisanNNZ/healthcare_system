import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {StagingController,RateLimitError} from "../src/lib/hcc-brain/staging/controller";
import {Sessions,SessionConflict} from "../src/lib/hcc-brain/staging/session";
import {stagingFlags,authorizeStagingActor,allowedOrigin,type StagingActor} from "../src/lib/hcc-brain/staging/policy";
import {developmentVocabulary} from "../src/lib/hcc-brain/knowledge/database/development-vocabulary";
import {contentHash} from "../src/lib/hcc-brain/utils/immutable";
import type {KnowledgeSnapshot} from "../src/lib/hcc-brain/contracts/knowledge-provider";
const actor:StagingActor={id:randomUUID(),role:"reader"};
const editor:StagingActor={id:randomUUID(),role:"editor"};
const flags={integration:true,multilingual:true,fuzzy:true,knowledge:true,clinical:false as const,debug:false as const};
function snapshot():KnowledgeSnapshot{const b=developmentVocabulary(),c={symptoms:b.symptoms.map(s=>({id:s.id,canonicalName:s.name_en,expression:s.name_en,locale:"en" as const})),aliases:b.aliases.map(a=>({id:a.id,symptomId:a.symptom_id,expression:a.expression,locale:a.locale})),dictionaries:[],rules:[],specialtyMappings:[],followUpQuestions:[],responseTemplates:[]};return {...c,version:{id:randomUUID(),status:"published",provenance:"development-database",contentHash:contentHash(c),replacesVersionId:null}};}
const port=(initial:KnowledgeSnapshot|null=snapshot())=>({active:initial,async pinActive(){return this.active;},async list(){return {activeVersionId:this.active?.version.id??null};}});
const analyze=(c:StagingController,text:string,extra={})=>c.handle(actor,"analyze",{text,synthetic:true,...extra}) as Promise<any>;
test("safe-by-default staging flags, strict principals and loopback same-origin",()=>{
 assert.equal(stagingFlags({NODE_ENV:"production",HCC_BRAIN_STAGING_ENABLED:"1"}).integration,false);
 const env={NODE_ENV:"development",HCC_BRAIN_STUDIO_DEV_DIR:"/fixture/studio",HCC_BRAIN_STAGING_DIR:"/fixture/release",HCC_BRAIN_STAGING_ENABLED:"1",NEXT_PUBLIC_SUPABASE_URL:"http://127.0.0.1:54421",HCC_BRAIN_STAGING_PRINCIPALS:JSON.stringify({editorId:editor.id,reviewerId:randomUUID(),publisherId:randomUUID(),readerId:actor.id})};
 assert.equal(stagingFlags(env).integration,true);assert.equal(stagingFlags({...env,HCC_BRAIN_STAGING_CLINICAL:"1"}).clinical,false);
 assert.equal(authorizeStagingActor({id:actor.id,role:"viewer"},env)?.role,"reader");
 assert.equal(authorizeStagingActor({id:actor.id,role:"publisher"},env),null);
 assert.equal(authorizeStagingActor({id:actor.id,role:"administrator"},env),null);
 assert.equal(allowedOrigin("http://127.0.0.1:3105","127.0.0.1:3105"),true);assert.equal(allowedOrigin("http://127.0.0.1:3105","localhost:3105"),false);assert.equal(allowedOrigin("https://attacker.invalid","localhost:3105"),false);assert.equal(allowedOrigin("http://localhost:3106","localhost:3105"),false);
});
test("actual multilingual lexical analyzer, negation/history/subject and no clinical output or raw traces",async()=>{
 const c=new StagingController(port(),flags);
 for(const text of ["I have a headache.","Amar matha betha.","আমার মাথা ব্যথা।","Matha betah.","Amar jor nai.","Amar age kashi chilo.","Amar matha betha ar kashi hocche.","Amar babar matha betha."]){const r=await analyze(c,text);assert.equal(r.clinicalEvaluation,"not_performed");assert.equal(r.recommendationsPermitted,false);assert.ok(!("explanation" in r));assert.ok(!("trace" in r));assert.ok(!("original" in r));assert.ok(r.mentions.length>0,text);}
 const neg=await analyze(c,"Amar jor nai.");assert.ok(neg.mentions.some((m:any)=>m.assertion==="negated"));const old=await analyze(c,"Amar age kashi chilo.");assert.ok(old.mentions.some((m:any)=>m.temporal==="previous"));const parent=await analyze(c,"Amar babar matha betha.");assert.ok(parent.mentions.some((m:any)=>m.subject==="father"));
});
test("published only; draft, invalid hash and clinical payload rejected",async()=>{
 const p=port();const c=new StagingController(p,flags);
 p.active={...p.active!,version:{...p.active!.version,status:"draft"}};assert.equal((await analyze(c,"I have a headache.")).status,"unavailable");
 p.active={...snapshot(),version:{...snapshot().version,contentHash:"a".repeat(64)}};assert.equal((await analyze(c,"I have a headache.")).status,"unavailable");
 assert.equal((await analyze(new StagingController(port(null),flags),"I have a headache.")).status,"unavailable");
});
test("explicit directory survives actual provider rejection and simulated timeout without calls or clinical escalation",async()=>{
 const c=new StagingController({pinActive:async()=>{throw Error("fixture failure");},list:async()=>({activeVersionId:null})},flags,20);
 const d=await analyze(c,"Find doctor in Dhaka");assert.equal(d.status,"directory");assert.equal(d.directory.results[0].externalCalls,0);assert.equal(d.emergencyPath,"/emergency");
 const error=await analyze(c,"Unknown fixture");assert.equal(error.status,"unavailable");assert.equal(error.emergencyPath,"/emergency");
 const timeout=await analyze(c,"Unknown fixture",{simulation:"timeout"});assert.equal(timeout.status,"unavailable");
});
test("scoped clarification correction, stale answer, reset, feedback, version swap",async()=>{
 const p=port();const c=new StagingController(p,flags);let r=await analyze(c,"Zyx unknown fixture");assert.ok(r.clarification);
 const answer=(revision:number,value:string,owner=actor)=>c.handle(owner,"follow-up",{synthetic:true,sessionId:r.sessionId,expectedRevision:revision,answer:value}) as Promise<any>;
 await assert.rejects(answer(r.revision,"yes",editor),SessionConflict);let x=await answer(r.revision,"yes");await assert.rejects(answer(r.revision,"yes"),SessionConflict);
 x=await answer(x.revision,"no");assert.equal(x.revision,3);assert.match(x.message,/rejected/);
 await c.handle(actor,"feedback",{synthetic:true,sessionId:r.sessionId,helpful:true});await assert.rejects(c.handle(actor,"feedback",{synthetic:true,sessionId:r.sessionId,helpful:true}),SessionConflict);
 x=await answer(x.revision,"reset");assert.deepEqual(x.mentions,[]);
 p.active=snapshot();await assert.rejects(answer(x.revision,"yes"),SessionConflict);
});
test("strict input, no production activation, rate and session capacity boundaries",async()=>{
 const c=new StagingController(port(),flags);for(const body of [{text:"x",synthetic:false},{text:"x",synthetic:true,clinical:true},{text:"x".repeat(501),synthetic:true},{text:"",synthetic:true}])await assert.rejects(c.handle(actor,"analyze",body));
 const disabled=new StagingController(port(),{...flags,integration:false});await assert.rejects(analyze(disabled,"test"));
 const cap=new Sessions(1,1000),summary={status:"unavailable" as const,language:"unknown",mentions:[],message:"test",knowledgeVersion:null,clarification:null};
 cap.put(actor.id,summary);assert.throws(()=>cap.put(editor.id,summary),SessionConflict);
 for(let i=0;i<56;i++)await c.handle(actor,"status",{synthetic:true});await assert.rejects(c.handle(actor,"status",{synthetic:true}),RateLimitError);
});

test("RC concurrent replacement requires versioned owner-scoped session revision; one winner",async()=>{
 const c=new StagingController(port(),flags);const original=await analyze(c,"Zyx unknown fixture");
 await assert.rejects(analyze(c,"I have a headache.",{sessionId:original.sessionId}));
 await assert.rejects(c.handle(editor,"analyze",{text:"I have a headache.",synthetic:true,sessionId:original.sessionId,expectedRevision:original.revision}),SessionConflict);
 const pair=await Promise.allSettled([analyze(c,"I have a headache.",{sessionId:original.sessionId,expectedRevision:original.revision}),analyze(c,"আমার মাথা ব্যথা।",{sessionId:original.sessionId,expectedRevision:original.revision})]);
 assert.equal(pair.filter(v=>v.status==="fulfilled").length,1);assert.equal(pair.filter(v=>v.status==="rejected").length,1);
 const winner=(pair.find(v=>v.status==="fulfilled") as PromiseFulfilledResult<any>).value;assert.equal(winner.revision,original.revision+1);
 assert.equal(winner.recommendationsPermitted,false);
 const switched=await analyze(c,"Amar babar matha betha.",{sessionId:winner.sessionId,expectedRevision:winner.revision});assert.ok(switched.mentions.some((m:any)=>m.subject==="father"));assert.ok(switched.mentions.every((m:any)=>m.subject!=="self"));assert.equal(switched.clinicalEvaluation,"not_performed");
});

test("RC mutation quota accounted once and cached prior version invalidated by release status",async()=>{
 const p=port(),c=new StagingController(p,flags);await analyze(c,"I have a headache.");assert.equal(c.releaseStatus(actor,{activeVersionId:p.active!.version.id}).cache.index,"loaded");
 p.active=snapshot();c.reserveRelease(actor);const r=c.releaseStatus(actor,{activeVersionId:p.active.version.id});assert.equal(r.cache.index,"empty");assert.equal(r.metrics.releaseRequests,1);
 assert.ok("medianMs" in r.metrics&&"p99Ms" in r.metrics&&"timeouts" in r.metrics);
});
