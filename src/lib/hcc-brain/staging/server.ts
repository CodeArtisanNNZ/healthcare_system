import "server-only";
import {resolve,isAbsolute} from "node:path";
import {studioActor} from "../studio/server-access";
import {getStudioStore} from "../studio/server-store";
import {StagingReleaseStore,bundleFromStudioRecords} from "./release";
import {StagingController} from "./controller";
import {authorizeStagingActor,stagingFlags,stagingPrincipals} from "./policy";
import {z} from "zod";
const root=globalThis as typeof globalThis & {__hccBrainStaging?:Promise<{release:StagingReleaseStore,controller:StagingController}>};
export async function stagingServer(){
 const flags=stagingFlags(process.env);if(!flags.integration)throw Error("staging disabled");
 const directory=process.env.HCC_BRAIN_STAGING_DIR!;if(!isAbsolute(directory)||resolve(directory)===resolve(process.env.HCC_BRAIN_STUDIO_DEV_DIR!))throw Error("separate local directory required");
 if(!root.__hccBrainStaging){root.__hccBrainStaging=StagingReleaseStore.open(directory,stagingPrincipals(process.env)).then(release=>({release,controller:new StagingController(release,flags,1500)}));root.__hccBrainStaging.catch(()=>{delete root.__hccBrainStaging;});}
 return root.__hccBrainStaging;
}
const releaseSchema=z.object({operation:z.enum(["create-draft","submit","approve","publish","rollback"]),versionId:z.string().uuid().optional(),studioVersionId:z.string().uuid().optional(),synthetic:z.literal(true)}).strict();
export async function getStagingActor(){const studio=await studioActor();const actor=authorizeStagingActor(studio,process.env);return actor&&studio?{actor,studio}:null;}
export async function releaseOperation(auth:NonNullable<Awaited<ReturnType<typeof getStagingActor>>>,raw:unknown){
 const p=releaseSchema.parse(raw),{release,controller}=await stagingServer();const actor=auth.actor;
 await controller.handle(actor,"status",{synthetic:true});
 if(p.operation==="create-draft"){
  if(actor.role!=="editor"||!p.studioVersionId)throw Error("editor and Studio draft required");
  const store=await getStudioStore(),state=await store.read(auth.studio,p.studioVersionId);const selected=state.versions.find((v:{id:string;status:string})=>v.id===p.studioVersionId);
  if(!selected||!["draft","in_review"].includes(selected.status))throw Error("Studio draft required");
  const {bundle,excluded}=bundleFromStudioRecords(state.records);const created=await release.createDraft(actor,{bundle,description:"Synthetic lexical projection from isolated Studio draft"});const result=await controller.handle(actor,"status",{synthetic:true});return {...result,excluded,createdVersionId:created.createdVersionId};
 }
 if(!p.versionId)throw Error("version required");if(p.operation==="submit")await release.submit(actor,p.versionId);else if(p.operation==="approve")await release.approveTechnical(actor,p.versionId);else if(p.operation==="publish")await release.publish(actor,p.versionId);else if(p.operation==="rollback")await release.rollback(actor,p.versionId);return controller.handle(actor,"status",{synthetic:true});
}
