import "server-only";
import {resolve,isAbsolute} from "node:path";
import {studioActor} from "../studio/server-access";
import {getStudioStore} from "../studio/server-store";
import {StagingReleaseStore,bundleFromStudioRecords} from "./release";
import {StagingController} from "./controller";
import {authorizeStagingActor,stagingFlags,stagingPrincipals} from "./policy";
import {z} from "zod";
const root=globalThis as typeof globalThis & {__hccBrainStaging?:{key:string,pending:Promise<{release:StagingReleaseStore,controller:StagingController}>},__hccBrainStagingDisabled?:boolean};
export function disableStagingRuntime(){if(root.__hccBrainStaging)root.__hccBrainStagingDisabled=true;}
export async function stagingServer(){
 const flags=stagingFlags(process.env);if(!flags.integration)throw Error("staging disabled");
 const directory=process.env.HCC_BRAIN_STAGING_DIR!;if(!isAbsolute(directory)||resolve(directory)===resolve(process.env.HCC_BRAIN_STUDIO_DEV_DIR!))throw Error("separate local directory required");
 const principals=stagingPrincipals(process.env),key=JSON.stringify({directory:resolve(directory),studio:resolve(process.env.HCC_BRAIN_STUDIO_DEV_DIR!),flags,principals});
 if(root.__hccBrainStagingDisabled||root.__hccBrainStaging&&root.__hccBrainStaging.key!==key){disableStagingRuntime();throw Error("Restart isolated staging after configuration change");}
 if(!root.__hccBrainStaging){const pending=StagingReleaseStore.open(directory,principals).then(release=>({release,controller:new StagingController(release,flags,1500)}));root.__hccBrainStaging={key,pending};pending.catch(()=>{if(root.__hccBrainStaging?.pending===pending)delete root.__hccBrainStaging;});}
 return root.__hccBrainStaging.pending;
}
const releaseSchema=z.object({operation:z.enum(["create-draft","submit","approve","publish","rollback"]),versionId:z.string().uuid().optional(),studioVersionId:z.string().uuid().optional(),synthetic:z.literal(true)}).strict();
export async function getStagingActor(){const studio=await studioActor();const actor=authorizeStagingActor(studio,process.env);return actor&&studio?{actor,studio}:null;}
export async function releaseOperation(auth:NonNullable<Awaited<ReturnType<typeof getStagingActor>>>,raw:unknown){
 const p=releaseSchema.parse(raw),{release,controller}=await stagingServer();const actor=auth.actor;
 controller.reserveRelease(actor);
 if(p.operation==="create-draft"){
  if(actor.role!=="editor"||!p.studioVersionId)throw Error("editor and Studio draft required");
  const store=await getStudioStore(),state=await store.read(auth.studio,p.studioVersionId);const selected=state.versions.find((v:{id:string;status:string})=>v.id===p.studioVersionId);
  if(!selected||!["draft","in_review"].includes(selected.status))throw Error("Studio draft required");
  const {bundle,excluded}=bundleFromStudioRecords(state.records);const created=await release.createDraft(actor,{bundle,description:"Synthetic lexical projection from isolated Studio draft"});return {...controller.releaseStatus(actor,created),excluded,createdVersionId:created.createdVersionId};
 }
 if(!p.versionId)throw Error("version required");const state=p.operation==="submit"?await release.submit(actor,p.versionId):p.operation==="approve"?await release.approveTechnical(actor,p.versionId):p.operation==="publish"?await release.publish(actor,p.versionId):await release.rollback(actor,p.versionId);return controller.releaseStatus(actor,state);
}
