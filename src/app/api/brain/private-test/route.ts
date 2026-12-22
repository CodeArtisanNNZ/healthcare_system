import {NextRequest,NextResponse} from "next/server";
import { privateBrainOwnerClient } from "@/lib/private-brain-access";
import { analyzeBundledSeed } from "@/lib/hcc-brain/pilot/bundled-seed";
import { selectionInputSchema,resolveSelection } from "@/lib/hcc-brain/pilot/selection";
import { pilotAnalyzeSchema } from "@/lib/hcc-brain/pilot/lexical";

export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=10;
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex, nofollow"};
const fail=(error:string,status:number)=>NextResponse.json({ok:false,error},{status,headers});
const productionOrigin="https://healthcare-system-m5q5.vercel.app";
const maxBytes=4096;

function sameOrigin(request:NextRequest){
 const origin=request.headers.get("origin"),site=request.headers.get("sec-fetch-site");
 if(!origin||(site&&site!=="same-origin"))return false;
 if(process.env.NODE_ENV==="production")return origin===productionOrigin;
 try{
  const u=new URL(origin),r=new URL(request.url);
  return ["localhost","127.0.0.1"].includes(u.hostname)&&["localhost","127.0.0.1"].includes(r.hostname)&&u.protocol===r.protocol&&u.port===r.port&&u.origin===origin;
 }catch{return false;}
}
async function limitedJson(request:NextRequest):Promise<unknown>{
 if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type")||""))throw new SyntaxError();
 const length=request.headers.get("content-length");
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>maxBytes))throw new RangeError();
 const reader=request.body?.getReader();if(!reader)throw new SyntaxError();
 const decoder=new TextDecoder("utf-8",{fatal:true});let count=0,text="",expired=false;
 const timer=setTimeout(()=>{expired=true;void reader.cancel().catch(()=>{});},2000);
 try{for(;;){const item=await reader.read();if(expired)throw Error("request timeout");if(item.done)break;count+=item.value.byteLength;if(count>maxBytes){await reader.cancel();throw new RangeError();}text+=decoder.decode(item.value,{stream:true});}
 return JSON.parse(text+decoder.decode());}finally{clearTimeout(timer);reader.releaseLock();}
}
async function bounded<T>(work:Promise<T>,ms:number):Promise<T>{
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{return await Promise.race([work,new Promise<T>((_,reject)=>{timer=setTimeout(()=>reject(Error("request timeout")),ms);})]);}
 finally{clearTimeout(timer);}
}
export async function POST(request:NextRequest){
 if(!sameOrigin(request))return fail("Same-origin private test required.",403);
 try{
  const db=await bounded(privateBrainOwnerClient(),4000);
  if(!db)return fail("Verified owner patient required.",403);
  let input:ReturnType<typeof pilotAnalyzeSchema.parse>|undefined;
  let selection:ReturnType<typeof resolveSelection>|undefined;
  try{const raw=await limitedJson(request);
   if(raw&&typeof raw==="object"&&"mode" in raw&&raw.mode==="selection"){
    const parsed=selectionInputSchema.parse(raw);
    try{selection=resolveSelection(parsed);}catch{return fail("Unknown or unavailable lexical option.",400);}
   }else input=pilotAnalyzeSchema.parse(raw);
  }
  catch(error){return error instanceof RangeError?fail("Synthetic request too large.",413):fail("Confirm synthetic test text (up to 500 characters).",400);}
  // Existing authenticated cross-instance quota: 5/minute technical search
  // count only. No user text, billing, SMS, or clinical data are passed.
  const quota=await bounded(Promise.resolve(db.rpc("consume_search_quota").abortSignal(AbortSignal.timeout(2500))),3000);
  if(quota.error)return fail("Private test temporarily unavailable.",503);
  if(quota.data!==true)return fail("Test/search limit reached. Wait a minute.",429);
  return NextResponse.json({ok:true,data:selection??analyzeBundledSeed(input)},{headers});
 }catch{return fail("Private test temporarily unavailable.",503);}
}
