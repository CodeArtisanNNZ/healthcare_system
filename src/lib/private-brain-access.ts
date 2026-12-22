import "server-only";
import { currentUser, type Profile } from "./auth";
import { supabase } from "./supabase/server";
import { isOwnerBrainPilotIdentity } from "./brain-pilot-identity";

/** Server-only authenticated client for the exact verified active patient owner. */
export async function privateBrainOwnerClient(profile?:Profile|null){
 const owner=process.env.HCC_BRAIN_PILOT_OWNER_EMAIL;
 if(!owner?.trim())return null;
 try{
  const actual=profile===undefined?await currentUser():profile;
  if(!actual||actual.role!=="patient"||actual.status!=="Active")return null;
  const db=await supabase();
  const {data:{user:verified},error}=await db.auth.getUser();
  return !error&&isOwnerBrainPilotIdentity(actual,verified,owner)?db:null;
 }catch{return null;}
}
