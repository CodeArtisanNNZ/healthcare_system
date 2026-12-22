import { NextResponse,type NextRequest } from "next/server";
import { z } from "zod";
import { studioActor } from "@/lib/hcc-brain/studio/server-access";
import { localStudioEnabled } from "@/lib/hcc-brain/studio/access";
import { getStudioStore } from "@/lib/hcc-brain/studio/server-store";
import { studioMutationSchema, StudioConflict, StudioForbidden } from "@/lib/hcc-brain/studio/store";
import { handleIntelligenceOperation } from "@/lib/hcc-brain/studio/intelligence";
import { handleClinicalStudioOperation, clinicalStudioOperations } from "@/lib/hcc-brain/studio/clinical-intelligence";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const operation = z.string().min(1).max(50);
const version=z.string().uuid().optional();
const format=z.enum(["json","csv"]);
const basic=z.object({operation,versionId:version,mutation:studioMutationSchema.optional(),input:z.string().max(2_000_000).optional(),format:format.optional()}).strict();
const noStore={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
const reply=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:noStore});
const clinicalOperations=new Set<string>(clinicalStudioOperations);
const intelligenceOperations=new Set(["get-intelligence","save-search-config","playground","save-test-case","batch-test","compare-analysis","case-review"]);
export async function POST(request:NextRequest){
 if(!localStudioEnabled(process.env))return reply({ok:false,error:"Isolated development workspace unavailable."},503);
 // Next can canonicalize a localhost listener to a different loopback spelling in nextUrl.
 // Compare the browser Origin with the actual Host and require an explicit loopback HTTP origin.
 let sameOrigin=false;try{const origin=new URL(request.headers.get("origin")??"");const local=["127.0.0.1","localhost","[::1]"]; const host=new URL("http://"+(request.headers.get("host")??"invalid")); sameOrigin=origin.protocol==="http:"&&local.includes(origin.hostname)&&((local.includes(host.hostname)&&origin.port===host.port)||(local.includes(request.nextUrl.hostname)&&origin.port===request.nextUrl.port)||request.headers.get("sec-fetch-site")==="same-origin");}catch{}
 if(!sameOrigin)return reply({ok:false,error:"Same-origin request required."},403);
 const actor=await studioActor().catch(()=>null);
 if(!actor)return reply({ok:false,error:"Authorized Brain Studio admin required."},403);
 try{
  const len=Number(request.headers.get("content-length")??"0");
  if(len>2_500_000)return reply({ok:false,error:"Request too large."},413);
  const raw=await request.text();
  if(raw.length>2_500_000)return reply({ok:false,error:"Request too large."},413);
  const body:unknown=JSON.parse(raw);
  const op=operation.parse((body as {operation?:unknown})?.operation);
  const store=await getStudioStore();
  let data:unknown;
  if(clinicalOperations.has(op))data=await handleClinicalStudioOperation(store,actor,body);
  else if(intelligenceOperations.has(op))data=await handleIntelligenceOperation(store,actor,body);
  else{
   const args=basic.parse(body);
   switch(args.operation){
    case "read":data={...await store.read(actor,args.versionId),actorRole:actor.role};break;
    case "mutate":if(!args.mutation)throw Error("Mutation required");data={...await store.mutate(actor,args.mutation),actorRole:actor.role};break;
    case "dryRun":if(args.input===undefined||!args.format)throw Error("Input and format required");data=await store.dryRun(actor,args.input,args.format,args.versionId);break;
    case "export":if(!args.versionId||!args.format)throw Error("Version and format required");data=await store.export(actor,args.versionId,args.format);break;
    default:return reply({ok:false,error:"Unsupported operation."},400);
   }
  }
  return reply({ok:true,data});
 }catch(e){
  if(e instanceof StudioConflict||(e instanceof Error&&e.name==="StudioConflict"))return reply({ok:false,error:"Workspace changed. Refresh the latest revision before saving again."},409);
  if(e instanceof StudioForbidden||(e instanceof Error&&e.name==="StudioForbidden"))return reply({ok:false,error:"Your Studio role is not allowed to perform this operation."},403);
  if(e instanceof z.ZodError||e instanceof SyntaxError)return reply({ok:false,error:"Invalid request or record fields. Check required values and data format."},400);
  // Never return DB errors, SQL, stack traces or raw source/user input. Friendly known validation state.
  return reply({ok:false,error:"Operation could not be completed. Check draft state, required fields, duplicate IDs and source references. No partial transaction was committed."},400);
 }
}
