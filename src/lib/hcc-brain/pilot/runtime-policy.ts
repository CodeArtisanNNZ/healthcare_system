/** Isolated owner pilot only. Never enable this on the existing HCCBD project. */
type Env=Record<string,string|undefined>;
const originalProject="prj_nHW2WOyuBuCH8vuYshKQTAxgEnif";
const expectedAuth="https://ep-delicate-rain-bi76bf45.neonauth.c-5.ap-southeast-1.aws.neon.tech/hcc_brain_pilot/auth";
export type PilotRuntimeConfig={origin:string;authBaseUrl:string;ownerEmail:string;cookieSecret:string};
export function isolatedPilotDeployment(env:Env){
 if(env.HCC_BRAIN_HOSTED_PILOT!=="1")return false;
 if(env.NODE_ENV==="development")return env.HCC_BRAIN_PILOT_LOCAL_AUTH==="1";
 return env.VERCEL_ENV==="preview"&&!!env.VERCEL_PROJECT_ID&&env.VERCEL_PROJECT_ID!==originalProject&&env.VERCEL_PROJECT_ID===env.HCC_BRAIN_PILOT_PROJECT_ID;
}
export function pilotRuntimeConfig(env:Env):PilotRuntimeConfig|null{
 if(!isolatedPilotDeployment(env))return null;
 if(env.NEXT_PUBLIC_SUPABASE_URL||env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||env.SUPABASE_SERVICE_ROLE_KEY||Object.keys(env).some(k=>k.startsWith("APPLINK_")&&!!env[k]))return null;
 try{
  const u=new URL(env.HCC_BRAIN_PILOT_ORIGIN??(env.NODE_ENV!=="development"&&env.VERCEL_URL?`https://${env.VERCEL_URL}`:""));
  if(u.pathname!=="/"||u.search||u.hash||u.username||u.password)return null;
  if(env.NODE_ENV==="development"?!((u.protocol==="http:")&&["localhost","127.0.0.1"].includes(u.hostname)):(u.protocol!=="https:"||!u.hostname.endsWith(".vercel.app")))return null;
  const ownerEmail=env.HCC_BRAIN_PILOT_OWNER_EMAIL?.trim().toLowerCase()??"",cookieSecret=env.NEON_AUTH_COOKIE_SECRET??"";
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)||cookieSecret.length<32||env.NEON_AUTH_BASE_URL!==expectedAuth)return null;
  return {origin:u.origin,authBaseUrl:expectedAuth,ownerEmail,cookieSecret};
 }catch{return null;}
}
export function isPilotPath(path:string){return path==="/brain-pilot"||path.startsWith("/brain-pilot/")||path.startsWith("/api/brain-pilot/")||path.startsWith("/api/auth/");}
export function exactPilotOrigin(origin:string|null,configured:string){return origin===configured;}
/** Only actual verified OAuth session identity is passed here; no caller-provided fields. */
export function verifiedOwnerEmail(user:unknown,expected:string):boolean{
 if(!user||typeof user!=="object")return false;const x=user as Record<string,unknown>;
 return typeof x.id==="string"&&x.id.length>0&&x.emailVerified===true&&typeof x.email==="string"&&x.email.trim().toLowerCase()===expected;
}
