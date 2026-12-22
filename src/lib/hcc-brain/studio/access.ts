/** Server policy for the isolated local Studio. No credentials or clinical authority inferred from admin role. */
import { z } from "zod";
export const studioRoleSchema=z.enum(["editor","reviewer","publisher","viewer","administrator"]);
export type StudioRole=z.infer<typeof studioRoleSchema>;
const rolesSchema=z.record(z.string().uuid(),studioRoleSchema);
export type StudioActor={id:string;role:StudioRole};
export function localStudioEnabled(env:Record<string,string|undefined>):boolean{
  if(env.NODE_ENV!=="development"||!env.HCC_BRAIN_STUDIO_DEV_DIR||!env.NEXT_PUBLIC_SUPABASE_URL)return false;
  // A local preview/test auth source is required; never connect this Phase 5 store to production Supabase.
  try{
    const url=new URL(env.NEXT_PUBLIC_SUPABASE_URL);
    return ["127.0.0.1","localhost","[::1]"].includes(url.hostname)&&url.protocol==="http:"&&!url.username&&!url.password;
  }catch{return false;}
}
export function authorizeStudioProfile(profile:{id:string;role:string;status:string}|null,env:Record<string,string|undefined>):StudioActor|null{
  if(!localStudioEnabled(env)||!profile||profile.role!=="admin"||profile.status!=="Active")return null;
  try{
    const roles=rolesSchema.parse(JSON.parse(env.HCC_BRAIN_STUDIO_ROLES??"{}"));
    const role=roles[profile.id];
    return role?{id:profile.id,role}:null;
  }catch{return null;}
}
