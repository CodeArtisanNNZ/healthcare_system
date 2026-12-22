/**
 * Loopback-only synthetic Supabase Auth/Profile fixture for Phase 5 browser verification.
 * It does not call Supabase, contain real credentials/users, or get imported by the app.
 * The real app still invokes currentUser()/requireUser() and its normal profile checks.
 */
import http from "node:http";
import { createHmac,randomBytes,timingSafeEqual } from "node:crypto";
if(process.env.NODE_ENV==="production"||process.env.HCC_STUDIO_AUTH_FIXTURE!=="1")throw Error("Local auth fixture requires explicit development opt-in");
const port=Number(process.env.HCC_STUDIO_AUTH_PORT??54421);
if(!Number.isInteger(port)||port<1024||port>65535)throw Error("Invalid fixture port");
const secret=randomBytes(32);
const now=()=>Math.floor(Date.now()/1000);
const profiles={
 editor:{id:"55000000-0000-4000-8000-000000000001",role:"admin"},
 reviewer:{id:"55000000-0000-4000-8000-000000000002",role:"admin"},
 viewer:{id:"55000000-0000-4000-8000-000000000003",role:"admin"},
 patient:{id:"55000000-0000-4000-8000-000000000004",role:"patient"},
 publisher:{id:"55000000-0000-4000-8000-000000000005",role:"admin"},
};
const b64=o=>Buffer.from(JSON.stringify(o)).toString("base64url");
const sig=s=>createHmac("sha256",secret).update(s).digest("base64url");
function user(name){const p=profiles[name];return {id:p.id,aud:"authenticated",role:"authenticated",email:name+"@studio.invalid",app_metadata:{provider:"email"},user_metadata:{},created_at:"2026-01-01T00:00:00Z",updated_at:"2026-01-01T00:00:00Z",email_confirmed_at:"2026-01-01T00:00:00Z",is_anonymous:false};}
function sign(name){const payload=b64({sub:profiles[name].id,aud:"authenticated",role:"authenticated",iat:now(),exp:now()+3600,email:name+"@studio.invalid"});const head=b64({alg:"HS256",typ:"JWT"});const s=head+"."+payload;return s+"."+sig(s);}
function principal(req){try{const token=(req.headers.authorization??"").replace(/^Bearer /,"");const [head,payload,signature]=token.split(".");if(!signature)return null;const expected=sig(head+"."+payload);if(signature.length!==expected.length||!timingSafeEqual(Buffer.from(expected),Buffer.from(signature)))return null;const j=JSON.parse(Buffer.from(payload,"base64url"));if(j.exp<now())return null;return Object.keys(profiles).find(k=>profiles[k].id===j.sub)??null;}catch{return null;}}
function json(res,status,value){res.writeHead(status,{"Content-Type":"application/json","Cache-Control":"no-store"});res.end(JSON.stringify(value));}
const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,"http://127.0.0.1:"+port);
 if(url.pathname==="/health")return json(res,200,{fixture:true});
 if(req.method==="POST"&&url.pathname==="/auth/v1/token"){
   let body="";for await(const part of req){body+=part;if(body.length>4000)return json(res,413,{message:"invalid"});}
   try{
     const j=JSON.parse(body),name=String(j.email??"").replace(/@studio\.invalid$/,"");
     if(!profiles[name]||j.password!=="local-only-synthetic")return json(res,401,{message:"Invalid synthetic account"});
     return json(res,200,{access_token:sign(name),refresh_token:"fixture-refresh-"+name,token_type:"bearer",expires_in:3600,expires_at:now()+3600,user:user(name)});
   }catch{return json(res,400,{message:"Invalid fixture request"});}
 }
 const name=principal(req);
 if(!name)return json(res,401,{message:"No synthetic session"});
 if(url.pathname==="/auth/v1/user")return json(res,200,user(name));
 if(url.pathname==="/rest/v1/profiles"){
   const p=profiles[name];if(url.searchParams.get("id")!=="eq."+p.id)return json(res,403,{message:"Fixture profile mismatch"});
   return json(res,200,{id:p.id,full_name:"Synthetic "+name,email:name+"@studio.invalid",role:p.role,status:"Active",phone:null,address:null,date_of_birth:null,gender:null,blood_group:null,avatar_path:null,created_at:"2026-01-01T00:00:00Z"});
 }
 if(req.method==="HEAD"&&url.pathname.startsWith("/rest/v1/")){res.writeHead(200,{"Content-Range":"0-0/0"});return res.end();}
 return json(res,404,{message:"No fixture data for this route"});
});
server.listen(port,"127.0.0.1",()=>console.log("Synthetic auth fixture listening on loopback "+port));
