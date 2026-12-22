"use client";
export type BrainEndpoint="analyze"|"follow-up"|"search"|"status"|"feedback"|"release";
export async function previewRequest<T>(endpoint:BrainEndpoint,body:Record<string,unknown>={}):Promise<T>{
 const response=await fetch("/api/brain/"+endpoint,{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",cache:"no-store",body:JSON.stringify({...body,synthetic:true})});
 const result=await response.json() as {ok:boolean;data?:T;error?:string;requestId?:string};
 if(!response.ok||!result.ok||result.data===undefined)throw Error(result.error||"Synthetic staging service unavailable.");return result.data;
}
export type ReleaseVersion={id:string;status:string;scope:string;description?:string;replaces_version_id?:string|null;content_hash?:string|null;created_at?:string;approved_at?:string|null;published_at?:string|null};
export type ReleaseState={versions:ReleaseVersion[];activeVersionId:string|null;audit:{actor?:string;action:string;version_id?:string;created_at?:string}[];cache?:Record<string,unknown>};
export type StagingStatus={activeVersionId:string|null;flags:Record<string,unknown>;clinicalActivation:"disabled";metrics:Record<string,unknown>;cache?:Record<string,unknown>;release:ReleaseState;actorRole:string};
export type Mention={id:string;name:string;assertion:string;temporal:string;subject:string;uncertain:boolean;alternatives?:string[];duration?:{kind:string;value?:number;unit?:string};currentAssertion?:string};
export type PreviewResult={requestId:string;sessionId:string;revision:number;knowledgeVersion:string|null;status:"recognized"|"clarification"|"unavailable"|"unsupported"|"directory";language:string;mentions:Mention[];clarification:{id:"confirm-meaning";prompt:string;choices:("yes"|"no"|"unknown")[]}|null;directory:unknown;clinicalEvaluation:"not_performed";recommendationsPermitted:false;emergencyPath:"/emergency";message:string};
