import "server-only";
import {createHash} from "node:crypto";
import {createNeonAuth} from "@neon/auth/next/server";
import {pilotRuntimeConfig as config,verifiedOwnerEmail} from "./runtime-policy";
export function pilotRuntimeConfig(){return config(process.env);}
export function pilotAuth(){const c=pilotRuntimeConfig();if(!c)throw Error("Pilot unavailable");return createNeonAuth({baseUrl:c.authBaseUrl,cookies:{secret:c.cookieSecret}});}
export async function getHostedPilotOwner(){
 const c=pilotRuntimeConfig();if(!c)return null;
 try{const session=await pilotAuth().getSession();const user=session?.data?.user;if(!verifiedOwnerEmail(user,c.ownerEmail))return null;
 return {id:createHash("sha256").update("hcc-brain-pilot-owner:"+c.ownerEmail).digest("hex")};
 }catch{return null;}
}
