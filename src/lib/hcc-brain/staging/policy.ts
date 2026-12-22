import {z} from "zod";
import {localStudioEnabled,type StudioActor} from "../studio/access";
const distinct=z.object({editorId:z.string().uuid(),reviewerId:z.string().uuid(),publisherId:z.string().uuid(),readerId:z.string().uuid()}).strict().refine(x=>new Set(Object.values(x)).size===4);
export type StagingPrincipals=z.infer<typeof distinct>;
export const stagingFlags=(env:Record<string,string|undefined>)=>({
 integration:localStudioEnabled(env)&&env.HCC_BRAIN_STAGING_ENABLED==="1"&&!!env.HCC_BRAIN_STAGING_DIR,
 multilingual:env.HCC_BRAIN_STAGING_LANGUAGE==="1",fuzzy:env.HCC_BRAIN_STAGING_FUZZY==="1",knowledge:env.HCC_BRAIN_STAGING_KNOWLEDGE==="1",clinical:false as const,debug:false as const
});
export type StagingFlags=ReturnType<typeof stagingFlags>;
export type StagingActor={id:string,role:"editor"|"reviewer"|"publisher"|"reader"};
export function stagingPrincipals(env:Record<string,string|undefined>):StagingPrincipals{
 if(!stagingFlags(env).integration)throw Error("staging disabled");
 return distinct.parse(JSON.parse(env.HCC_BRAIN_STAGING_PRINCIPALS??"{}"));
}
export function authorizeStagingActor(actor:StudioActor|null,env:Record<string,string|undefined>):StagingActor|null{
 try{if(!actor)return null;const ids=stagingPrincipals(env);const role=actor.role==="viewer"?"reader":actor.role;if(role==="administrator")return null;return ids[role+"Id" as keyof StagingPrincipals]===actor.id?{id:actor.id,role}:null;}catch{return null;}
}
export function allowedOrigin(origin:string|null,host:string|null):boolean{
 try{const o=new URL(origin??"");const h=new URL("http://"+host);return o.protocol==="http:"&&["localhost","127.0.0.1","[::1]"].includes(o.hostname)&&["localhost","127.0.0.1","[::1]"].includes(h.hostname)&&o.hostname===h.hostname&&o.port===h.port&&!o.username&&!o.password;}catch{return false;}
}
