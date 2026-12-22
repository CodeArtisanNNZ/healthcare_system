import {NextResponse,type NextRequest} from "next/server";
import {z} from "zod";
import {getHostedPilotOwner,pilotRuntimeConfig} from "@/lib/hcc-brain/pilot/server-auth";
import {getPilotStore} from "@/lib/hcc-brain/pilot/server-db";
import {analyzePilotDraft,pilotAnalyzeSchema} from "@/lib/hcc-brain/pilot/lexical";
import {pilotSaveSchema,pilotConceptActionSchema,pilotAliasActionSchema,PilotConflict,PilotForbidden} from "@/lib/hcc-brain/pilot/store";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex, nofollow"};
const fail=(error:string,status:number)=>NextResponse.json({ok:false,error},{status,headers});
const done=(data:unknown)=>NextResponse.json({ok:true,data},{headers});
const operations=z.discriminatedUnion("operation",[
 pilotSaveSchema.extend({operation:z.literal("save")}),
 pilotConceptActionSchema.extend({operation:z.literal("archive")}),
 pilotConceptActionSchema.extend({operation:z.literal("restore")}),
 pilotAliasActionSchema.extend({operation:z.literal("remove-alias")})
]);
async function body(request:NextRequest){
 if(!request.headers.get("content-type")?.toLowerCase().startsWith("application/json"))throw new SyntaxError();
 if(Number(request.headers.get("content-length")??0)>32000)throw new RangeError();const reader=request.body?.getReader();if(!reader)throw new SyntaxError();
 let bytes=0,text="";const decoder=new TextDecoder("utf-8",{fatal:true});
 try{for(;;){const part=await reader.read();if(part.done)break;bytes+=part.value.length;if(bytes>32000){await reader.cancel();throw new RangeError();}text+=decoder.decode(part.value,{stream:true});}return JSON.parse(text+decoder.decode());}finally{reader.releaseLock();}
}
export async function GET(_request:NextRequest,context:{params:Promise<{operation:string}>}){
 const cfg=pilotRuntimeConfig();if(!cfg)return fail("Pilot unavailable",503);
 const owner=await getHostedPilotOwner();if(!owner)return fail("Verified pilot owner required",403);
 if((await context.params).operation!=="knowledge")return fail("Unsupported operation",404);
 try{return done(await (await getPilotStore(owner.id)).initialize(owner));}catch{return fail("Synthetic knowledge unavailable",503);}
}
export async function POST(request:NextRequest,context:{params:Promise<{operation:string}>}){
 const cfg=pilotRuntimeConfig();if(!cfg)return fail("Pilot unavailable",503);
 if(request.headers.get("origin")!==cfg.origin)return fail("Same-origin required",403);
 const owner=await getHostedPilotOwner();if(!owner)return fail("Verified pilot owner required",403);
 try{
 const p=await body(request),store=await getPilotStore(owner.id),{operation}=await context.params;
 if(operation==="analyze"){const input=pilotAnalyzeSchema.parse(p);await store.initialize(owner);return done(analyzePilotDraft(await store.snapshot(owner),input));}
 if(operation!=="knowledge")return fail("Unsupported operation",404);
 const {operation:op,...args}=operations.parse(p);
 if(op==="save")return done(await store.saveSymptom(owner,args as z.infer<typeof pilotSaveSchema>));
 if(op==="archive")return done(await store.archiveSymptom(owner,args as z.infer<typeof pilotConceptActionSchema>));
 if(op==="restore")return done(await store.restoreSymptom(owner,args as z.infer<typeof pilotConceptActionSchema>));
 return done(await store.removeAlias(owner,args as z.infer<typeof pilotAliasActionSchema>));
 }catch(e){if(e instanceof RangeError)return fail("Request too large",413);if(e instanceof z.ZodError||e instanceof SyntaxError)return fail("Invalid synthetic request",400);if(e instanceof PilotConflict)return fail("Draft changed; refresh and retry",409);if(e instanceof PilotForbidden)return fail("Verified pilot owner required",403);return fail("Synthetic knowledge unavailable",503);}
}
