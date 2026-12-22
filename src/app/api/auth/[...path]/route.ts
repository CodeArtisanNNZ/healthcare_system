import {NextRequest,NextResponse} from "next/server";
import {pilotAuth,pilotRuntimeConfig} from "@/lib/hcc-brain/pilot/server-auth";
export const dynamic="force-dynamic";
type Context={params:Promise<{path:string[]}>};
const cfgRelative=(origin:string)=>origin+"/brain-pilot";
const allowed=new Set(["POST sign-in/social","GET callback/google","GET get-session","POST get-session","POST sign-out"]);
async function forward(request:NextRequest,context:Context){
 const c=pilotRuntimeConfig(),path=(await context.params).path.join("/");
 if(!c||!allowed.has(request.method+" "+path))return NextResponse.json({error:"Pilot auth unavailable"},{status:404,headers:{"Cache-Control":"private, no-store"}});
 // No sign-up or email OTP API exposed by this app; only user-initiated verified Google login.
 if(request.method==="POST"&&request.headers.get("origin")!==c.origin)return NextResponse.json({error:"Same-origin required"},{status:403});
 if(path==="sign-in/social"){
  const parsed=await request.clone().json().catch(()=>null);
  if(!parsed||parsed.provider!=="google"||![cfgRelative(c.origin),"/brain-pilot"].includes(parsed.callbackURL))return NextResponse.json({error:"Only owner Google sign-in with the pilot callback is supported"},{status:400});
 }
 const handler=pilotAuth().handler();
 return request.method==="GET"?handler.GET(request,context):handler.POST(request,context);
}
export const GET=forward,POST=forward;
