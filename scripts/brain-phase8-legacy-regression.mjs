/** Local synthetic read-only legacy regression; no production I/O, no mutations. */
import assert from "node:assert/strict";
import http from "node:http";
import {createHmac,randomBytes,timingSafeEqual} from "node:crypto";
import {spawn} from "node:child_process";
import {existsSync} from "node:fs";
import {resolve} from "node:path";
import {createServerClient} from "@supabase/ssr";
const dir=resolve(process.env.HCC_RC_ROUTE_BUILD_DIR??".");
assert.ok(existsSync(resolve(dir,".next/BUILD_ID")),"Build isolated checkout first");
const appPort=Number(process.env.HCC_RC_ROUTE_PORT??3107),authPort=Number(process.env.HCC_RC_FIXTURE_PORT??54422);
assert.ok([appPort,authPort].every(x=>Number.isInteger(x)&&x>=1024&&x<=65535)&&appPort!==authPort);
const app="http://127.0.0.1:"+appPort,auth="http://127.0.0.1:"+authPort,secret=randomBytes(32);
const people=Object.fromEntries(["patient","doctor","admin","inactive"].map((n,i)=>[n,{id:"55000000-0000-4000-8000-00000000800"+(i+1),role:n==="inactive"?"patient":n,status:n==="inactive"?"Inactive":"Active"}]));
const stats={readRequests:0,blockedWrites:0,unknownRequests:0};
const b64=x=>Buffer.from(JSON.stringify(x)).toString("base64url"),sign=x=>createHmac("sha256",secret).update(x).digest("base64url");
function user(n){return {id:people[n].id,aud:"authenticated",role:"authenticated",email:n+"@fixture.invalid",app_metadata:{provider:"email"},user_metadata:{},created_at:"2026-01-01T00:00:00Z",updated_at:"2026-01-01T00:00:00Z",email_confirmed_at:"2026-01-01T00:00:00Z",is_anonymous:false};}
function token(n){const now=Math.floor(Date.now()/1000),s=b64({alg:"HS256",typ:"JWT"})+"."+b64({sub:people[n].id,aud:"authenticated",role:"authenticated",iat:now,exp:now+3600});return s+"."+sign(s);}
function principal(req){try{const [h,p,s]=(req.headers.authorization??"").replace(/^Bearer /,"").split(".");if(!s)return null;const expected=sign(h+"."+p);if(s.length!==expected.length||!timingSafeEqual(Buffer.from(s),Buffer.from(expected)))return null;const j=JSON.parse(Buffer.from(p,"base64url"));return j.exp>Date.now()/1000?Object.keys(people).find(k=>people[k].id===j.sub):null;}catch{return null;}}
function profile(n){return {...people[n],full_name:"Synthetic "+n,email:n+"@fixture.invalid",phone:null,address:null,date_of_birth:null,gender:null,blood_group:null,avatar_path:null,created_at:"2026-01-01T00:00:00Z"};}
function json(res,status,value,extra={}){res.writeHead(status,{"Content-Type":"application/json","Cache-Control":"no-store",...extra});res.end(JSON.stringify(value));}
const readRpcs=new Set(["search_doctors_directory_v3","search_hospitals_directory_v2","search_caregivers_directory_v2","search_directory_filtered","search_directory","search_public_ambulances"]);
const fixture=http.createServer(async(req,res)=>{
 const u=new URL(req.url,auth),m=req.method;
 if(u.pathname==="/auth/v1/token"&&m==="POST"){let b="";for await(const c of req){b+=c;if(b.length>4096)return json(res,413,{message:"invalid"});}try{const x=JSON.parse(b),n=String(x.email??"").replace(/@fixture\.invalid$/,"");if(!people[n]||x.password!=="only-synthetic")return json(res,401,{message:"invalid"});return json(res,200,{access_token:token(n),refresh_token:"fixture-"+n,token_type:"bearer",expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,user:user(n)});}catch{return json(res,400,{message:"invalid"});}}
 const n=principal(req);
 if(u.pathname==="/auth/v1/user")return n?json(res,200,user(n)):json(res,401,{message:"No synthetic session"});
 if(u.pathname.startsWith("/rest/v1/rpc/")&&m==="POST"&&readRpcs.has(u.pathname.split("/").at(-1))){stats.readRequests++;req.resume();return json(res,200,[]);}
 if(!["GET","HEAD"].includes(m)){stats.blockedWrites++;req.resume();return json(res,405,{message:"Writes disabled in regression fixture"});}
 if(!u.pathname.startsWith("/rest/v1/")){stats.unknownRequests++;return json(res,404,{message:"unavailable"});}
 if(!n)return json(res,401,{message:"No synthetic session"});
 stats.readRequests++;if(m==="HEAD"){res.writeHead(200,{"Content-Range":"*/0","Cache-Control":"no-store"});return res.end();}
 if(u.pathname==="/rest/v1/profiles"&&u.searchParams.get("id")==="eq."+people[n].id)return json(res,200,profile(n));
 return json(res,200,[],{"Content-Range":"*/0"});
});
await new Promise((r,j)=>{fixture.once("error",j);fixture.listen(authPort,"127.0.0.1",r);});
const env={PATH:process.env.PATH,HOME:process.env.HOME,NODE_ENV:"production",NEXT_TELEMETRY_DISABLED:"1",NEXT_PUBLIC_SUPABASE_URL:auth,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"local-fixture-key"};
const child=spawn(process.execPath,[resolve(dir,"node_modules/next/dist/bin/next"),"start","-H","127.0.0.1","-p",String(appPort)],{cwd:dir,env,stdio:["ignore","pipe","pipe"]});
let log="";for(const s of [child.stdout,child.stderr])s.on("data",d=>log=(log+d).slice(-4000));
let checks=0,passed=0;const failures=[];
async function session(n){const jar=new Map();const c=createServerClient(auth,"local-fixture-key",{cookies:{getAll:()=>[...jar].map(([name,value])=>({name,value})),setAll:values=>values.forEach(({name,value})=>jar.set(name,value))}});const {error}=await c.auth.signInWithPassword({email:n+"@fixture.invalid",password:"only-synthetic"});assert.ifError(error);return [...jar].map(([name,value])=>name+"="+encodeURIComponent(value)).join("; ");}
async function check(label,fn){checks++;try{await fn();passed++;console.log("PASS",label);}catch(e){failures.push({label,error:String(e.message)});console.log("FAIL",label,e.message);}}
async function get(path,cookie="",lang="en"){const r=await fetch(app+path,{headers:{Cookie:[cookie,"hc_lang="+lang].filter(Boolean).join("; ")},redirect:"manual",signal:AbortSignal.timeout(15000)});return {status:r.status,location:r.headers.get("location"),body:await r.text()};}
async function post(path,body,cookie="",origin){const r=await fetch(app+path,{method:"POST",headers:{"Content-Type":"application/json",Cookie:cookie,...(origin?{Origin:origin}:{})},body:JSON.stringify(body),redirect:"manual",signal:AbortSignal.timeout(15000)});return {status:r.status,body:await r.text()};}
function status(r,w){assert.equal(r.status,w,JSON.stringify({status:r.status,location:r.location,body:r.body.slice(0,100)}));}
function heading(r,p){status(r,200);assert.match(r.body,p);}
function redirect(r,path){
 if([307,308].includes(r.status)){assert.ok(r.location&&new URL(r.location,app).pathname===path,String(r.location));return;}
 assert.equal(r.status,200,"Unexpected redirect status");
 // App Router may stream its redirect after HTTP headers were sent. Require an
 // actual Next redirect digest or its page-redirect meta, never a generic 200.
 const d=r.body.match(/NEXT_REDIRECT;[^;]+;([^;]+);(?:307|308);/);
 const meta=r.body.match(/<meta\b[^>]*id="__next-page-redirect"[^>]*content="[^"]*?url=([^"]+)"/i);
 const target=d?.[1]??meta?.[1];
 assert.ok(target,"Missing streamed redirect marker; found "+(r.body.match(/.{0,30}NEXT_REDIRECT.{0,150}/)?.[0]??"none"));
 assert.equal(new URL(target.replace(/&amp;/g,"&"),app).pathname,path);
}
try{
 for(let i=0;i<60;i++){if(child.exitCode!==null)throw Error("Local app stopped: "+log);try{await fetch(app,{signal:AbortSignal.timeout(1000)});break;}catch{await new Promise(r=>setTimeout(r,250));}}
 const patient=await session("patient"),doctor=await session("doctor"),admin=await session("admin"),inactive=await session("inactive");
 for(const [path,pattern] of [["/",/Healthcare Central/],["/about",/Healthcare Central/],["/login",/Sign in|Log in|Login/i],["/register",/account/i],["/forgot-password",/Reset your password/],["/emergency",/Need urgent help/],["/emergency?lang=bn",/জরুরি সহায়তা প্রয়োজন/],["/services/doctor",/Doctor/i],["/services/medicine",/Medicine/i],["/services/hospital",/Hospital/i],["/services/lab-test",/Lab/i],["/services/caregiver",/Caregiver/i],["/services/ambulance",/Ambulance/i]])await check("public "+path,async()=>heading(await get(path),pattern));
 for(const path of ["/patient","/patient/profile","/patient/prescriptions","/patient/reports","/patient/appointments","/patient/caregiver-requests","/doctors","/hospitals","/medicines","/lab-tests","/caregivers","/caregivers/request","/appointments/request","/doctor","/admin","/admin/appointments","/admin/caregiver-requests","/admin/chats","/admin/users","/admin/brain-studio","/admin/brain-studio/assistant-preview","/reset-password","/dashboard"])await check("anonymous "+path,async()=>redirect(await get(path),"/login"));
 for(const [path,pattern] of [["/patient",/Healthcare|Assistant/],["/patient?lang=bn",/সহকারী/],["/patient/profile",/My profile/],["/patient/prescriptions",/Prescription/i],["/patient/reports",/Report/i],["/patient/appointments",/Appointment/i],["/patient/caregiver-requests",/Caregiver/i],["/doctors?q=fixture&location=Dhaka",/Doctors/i],["/hospitals?q=fixture",/Hospitals/i],["/medicines?q=fixture",/Medicine/i],["/lab-tests",/Lab/i],["/caregivers",/Caregiver/i],["/caregivers/request",/Caregiver/i],["/appointments/request?doctor=not-a-uuid",/Request an appointment/],["/reset-password",/Choose a new password/]])await check("patient "+path,async()=>heading(await get(path,patient),pattern));
 await check("public anatomy entry renders",async()=>heading(await get("/"),/Explore the human body/));
 await check("patient profile contains life clock and anatomy",async()=>{const r=await get("/patient/profile",patient);heading(r,/LIFE CLOCK|Life Clock/);assert.match(r.body,/Explore your body/);});
 await check("appointment GET invalid doctor, required form fields, no write",async()=>{const r=await get("/appointments/request?doctor=not-a-uuid",patient);status(r,200);assert.doesNotMatch(r.body,/name="doctor_id" value="not-a-uuid"/);for(const n of ["concern_summary","area","preferred_date","time_period","budget"])assert.match(r.body,new RegExp('name="'+n+'"'));assert.match(r.body,/required/);});
 for(const path of ["/doctors/invalid","/hospitals/invalid","/medicines/invalid","/caregivers/invalid"])await check("invalid detail "+path,async()=>{const r=await get(path,patient);assert.ok(r.status===404||r.status===200&&/not found|404/i.test(r.body),String(r.status));});
 for(const [n,sessionCookie,destination] of [["patient",patient,"/patient"],["doctor",doctor,"/doctor"],["admin",admin,"/admin"]])await check(n+" dashboard",async()=>redirect(await get("/dashboard",sessionCookie),destination));
 await check("inactive denied",async()=>redirect(await get("/patient",inactive),"/login"));
 await check("patient denied admin",async()=>redirect(await get("/admin",patient),"/dashboard"));
 await check("doctor denied patient",async()=>redirect(await get("/doctors",doctor),"/dashboard"));
 await check("doctor portal empty fixture",async()=>heading(await get("/doctor",doctor),/professional directory profile/));
 for(const [path,pattern] of [["/admin",/Admin workspace|Overview/],["/admin/appointments",/Appointments/i],["/admin/caregiver-requests",/Caregiver/i],["/admin/chats",/Chat/i],["/admin/users",/User accounts/],["/admin/doctors",/Doctors/i],["/admin/hospitals",/Hospitals/i],["/admin/medicines",/Medicines/i],["/admin/caregivers",/Caregivers/i],["/admin/lab_tests",/Lab/i],["/admin/specialties",/Specialties/i],["/admin/ambulances",/Ambulances/i],["/admin/brain-studio",/unavailable/i],["/admin/brain-studio/assistant-preview",/unavailable/i]])await check("admin "+path,async()=>heading(await get(path,admin),pattern));
 for(const [label,path,body,cookie,origin,expected] of [
 ["assistant login","/api/assistant",{message:"Synthetic test"},undefined,undefined,401],
 ["assistant doctor deny","/api/assistant",{message:"Synthetic test"},doctor,undefined,403],
 ["assistant inactive deny","/api/assistant",{message:"Synthetic test"},inactive,undefined,403],
 ["assistant invalid input","/api/assistant",{message:""},patient,undefined,400],
 ["assistant invalid location","/api/assistant",{message:"Synthetic test",location:"INVALID-FIXTURE-LOCATION"},patient,undefined,400],
 ["assistant origin","/api/assistant",{message:"Synthetic test"},patient,"http://example.invalid",403],
 ["medicine login","/api/medicines/search",{q:""},undefined,undefined,401],
 ["medicine inactive deny","/api/medicines/search",{q:""},inactive,undefined,403],
 ["medicine invalid before lookup","/api/medicines/search",{q:""},patient,undefined,400],
 ["medicine origin","/api/medicines/search",{q:""},patient,"http://example.invalid",403],
 ["production-mode Brain disabled","/api/brain/analyze",{text:"Synthetic test",synthetic:true},admin,undefined,503],
 ])await check(label,async()=>status(await post(path,body,cookie,origin),expected));
 await check("zero mutations attempted",async()=>assert.equal(stats.blockedWrites,0));
 console.log("RESULT",JSON.stringify({checks,passed,failed:failures.length,failures,...stats,scope:"local production build, synthetic fixture only"}));if(failures.length)process.exitCode=1;
}finally{child.kill("SIGTERM");fixture.closeAllConnections();await new Promise(r=>fixture.close(r));}
