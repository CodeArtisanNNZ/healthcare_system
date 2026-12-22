import {NextResponse,type NextRequest} from "next/server";
import {randomUUID} from "node:crypto";
import {z} from "zod";
import {stagingFlags,allowedOrigin} from "@/lib/hcc-brain/staging/policy";
import {getStagingActor,releaseOperation,stagingServer,disableStagingRuntime} from "@/lib/hcc-brain/staging/server";
import {RateLimitError,requestSchemas} from "@/lib/hcc-brain/staging/controller";
import {SessionConflict} from "@/lib/hcc-brain/staging/session";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
const reply=(data:unknown,status=200)=>NextResponse.json(data,{status,headers});
async function boundedBody(request:NextRequest){
 const declared=Number(request.headers.get("content-length")??0);if(!Number.isFinite(declared)||declared>8000)throw new RangeError();
 const reader=request.body?.getReader();if(!reader)throw new SyntaxError();
 const decoder=new TextDecoder("utf-8",{fatal:true});let size=0,text="";
 try{for(;;){const x=await reader.read();if(x.done)break;size+=x.value.length;if(size>8000){await reader.cancel();throw new RangeError();}text+=decoder.decode(x.value,{stream:true});}text+=decoder.decode();return JSON.parse(text);}finally{reader.releaseLock();}
}
export async function POST(request:NextRequest,context:{params:Promise<{operation:string}>}){
 const requestId=randomUUID();const fail=(error:string,status:number)=>reply({ok:false,error,requestId},status);
 if(!stagingFlags(process.env).integration){disableStagingRuntime();return fail("Isolated staging unavailable.",503);}
 if(!allowedOrigin(request.headers.get("origin"),request.headers.get("host")))return fail("Same-origin request required.",403);
 if(!request.headers.get("content-type")?.toLowerCase().startsWith("application/json"))return fail("JSON request required.",415);
 const auth=await getStagingActor().catch(()=>null);if(!auth)return fail("Authorized synthetic staging role required.",403);
 try{const {operation}=await context.params;if(operation!=="release"&&!Object.hasOwn(requestSchemas,operation))return fail("Unsupported operation.",404);const body=await boundedBody(request);const data=operation==="release"?await releaseOperation(auth,body):await (await stagingServer()).controller.handle(auth.actor,operation as keyof typeof requestSchemas,body);return reply({ok:true,data});}
 catch(e){if(e instanceof RangeError)return fail("Request too large.",413);if(e instanceof z.ZodError||e instanceof SyntaxError)return fail("Invalid synthetic request.",400);if(e instanceof RateLimitError||(e instanceof Error&&e.name==="RateLimitError"))return fail("Staging request limit reached.",429);if(e instanceof SessionConflict||(e instanceof Error&&e.name==="SessionConflict"))return fail("Session unavailable or stale. Start a new synthetic turn.",409);return fail("Staging operation unavailable or not authorized.",403);}
}
