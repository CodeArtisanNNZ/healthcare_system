import {createServer} from 'node:http';
import {createServerClient} from '@supabase/ssr';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const app='http://127.0.0.1:3127',auth='http://127.0.0.1:54527',key='synthetic-fixture-only';
const id='55000000-0000-4000-8000-000000000001',email='owner@example.invalid';
const user={id,email,email_confirmed_at:'2026-01-01T00:00:00Z',aud:'authenticated',role:'authenticated',created_at:'2026-01-01T00:00:00Z',app_metadata:{},user_metadata:{}};
const payload=Buffer.from(JSON.stringify({sub:id,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000)})).toString('base64url');
const token='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.'+payload+'.fixture';
let quota=0,unexpected=0;
const mock=createServer((req,res)=>{
 const url=new URL(req.url,auth);res.setHeader('Content-Type','application/json');
 const reply=(value,status=200)=>{res.statusCode=status;res.end(JSON.stringify(value));};
 if(req.method==='POST'&&url.pathname==='/auth/v1/token')return reply({access_token:token,refresh_token:'fixture-refresh',expires_in:3600,token_type:'bearer',user});
 if(req.method==='GET'&&url.pathname==='/auth/v1/user')return req.headers.authorization==='Bearer '+token?reply(user):reply({message:'unauthorized'},401);
 if(req.method==='GET'&&url.pathname==='/rest/v1/profiles')return reply({id,email,full_name:'Synthetic owner',role:'patient',status:'Active'});
 if(req.method==='POST'&&url.pathname==='/rest/v1/rpc/consume_search_quota'){quota++;return reply(true);}
 unexpected++;return reply({message:'Read-only synthetic fixture rejected unexpected route'},403);
});
await new Promise(r=>mock.listen(54527,'127.0.0.1',r));
const env={...process.env,NODE_ENV:'development',NEXT_PUBLIC_SUPABASE_URL:auth,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:key,HCC_BRAIN_PILOT_OWNER_EMAIL:email,NEXT_TELEMETRY_DISABLED:'1'};
for(const k of Object.keys(env))if(k.includes('SERVICE_ROLE')||k.startsWith('APPLINK_'))delete env[k];
const child=spawn('./node_modules/.bin/next',['dev','--webpack','-H','127.0.0.1','-p','3127'],{env,stdio:['ignore','pipe','pipe']});
let logs='';for(const stream of [child.stdout,child.stderr])stream.on('data',d=>{logs=(logs+d).slice(-8000);});
try{
 for(let i=0;i<80;i++){if(logs.includes('Ready'))break;await new Promise(r=>setTimeout(r,500));}
 const jar=new Map();const client=createServerClient(auth,key,{cookies:{getAll:()=>[...jar].map(([name,value])=>({name,value})),setAll:xs=>xs.forEach(c=>jar.set(c.name,c.value))}});
 const signin=await client.auth.signInWithPassword({email,password:'fake-only'});assert.ok(signin.data.session);
 const cookie=[...jar].map(([k,v])=>k+'='+v).join('; ');
 const request=(data,authorized=true,origin=app)=>fetch(app+'/api/brain/private-test',{method:'POST',headers:{'Content-Type':'application/json',origin,...(authorized?{cookie}:{})},body:JSON.stringify(data),signal:AbortSignal.timeout(60000)});
 for(const [text,name] of [['Amar period late','late period'],['একটি জিনিস দুটি দেখা','Seeing two images of one object'],['reported bacteria in urine','reported bacteria in urine']]){
  const r=await request({text,synthetic:true});assert.equal(r.status,200);const j=await r.json();assert.ok(j.ok&&j.data.mentions.some(m=>m.name===name));assert.equal(j.data.clinicalEvaluation,'not_performed');assert.equal(j.data.recommendationsPermitted,false);assert.equal(j.data.knowledge.concepts,824);assert.ok(Object.values(j.data.knowledge.expressionsByLanguage).every(n=>n>=1000));assert.equal(j.data.searchDiagnostics.budgetExceeded,false);console.log('PASS lexical request',name);
 }
 const r=await request({text:'period off',synthetic:true});assert.equal(r.status,200);const j=await r.json();assert.equal(j.data.status,'clarification');assert.equal(j.data.mentions.length,0);assert.equal(j.data.clarificationReason,'ambiguous-period-wording');console.log('PASS ambiguous period clarification');
 const unauth=await request({text:'jor',synthetic:true},false);assert.equal(unauth.status,403);
 const cross=await request({text:'jor',synthetic:true},true,'http://invalid.example');assert.equal(cross.status,403);
 const nonsynthetic=await request({text:'jor',synthetic:false});assert.equal(nonsynthetic.status,400);
 assert.equal(quota,4);assert.equal(unexpected,0);console.log('PASS denied anonymous/cross-origin/non-synthetic; 4 quota calls; no unexpected requests');
}catch(e){console.error(e.message);console.error(logs.slice(-2000));process.exitCode=1;}
finally{child.kill('SIGTERM');mock.close();}
