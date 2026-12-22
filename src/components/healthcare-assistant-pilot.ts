// Client-side boundary for the isolated administrator Assistant pilot.
// Never fall back to the patient API, retain real action links or interpret clinical status.
export type AssistantPilotMode="local"|"hosted";
type Row=Record<string,unknown>;
const object=(v:unknown):Row|null=>v!==null&&typeof v==="object"&&!Array.isArray(v)?v as Row:null;
const bounded=(v:unknown,max=150)=>typeof v==="string"&&v.length>0&&v.length<=max?v:"";
const one=(v:unknown,values:readonly string[],fallback="unknown")=>typeof v==="string"&&values.includes(v)?v:fallback;
export type AssistantPilotMention={id:string;name:string;assertion:string;temporal:string;subject:string;uncertain:boolean};
export type AssistantPilotResult={requestId:string;sessionId?:string;knowledgeVersion:string|null;language:string;status:"recognized"|"clarification"|"unavailable"|"unsupported"|"directory";mentions:AssistantPilotMention[];clinicalEvaluation:"not_performed";recommendationsPermitted:false};
const validStatuses=["recognized","clarification","unavailable","unsupported","directory"] as const;
export function projectAssistantPilotResult(raw:unknown):AssistantPilotResult{
 const result=object(raw);
 if(!result||result.clinicalEvaluation!=="not_performed"||result.recommendationsPermitted!==false)throw Error("Synthetic safety boundary not verified.");
 const status=one(result.status,validStatuses,"unavailable") as AssistantPilotResult["status"];
 const requestId=bounded(result.requestId,100);
 if(!requestId)throw Error("Synthetic request identifier unavailable.");
 const mentions=Array.isArray(result.mentions)?result.mentions.slice(0,50).flatMap(x=>{const m=object(x);if(!m)return [];const id=bounded(m.id,100),name=bounded(m.name);
  if(!id||!name)return [];return [{id,name,assertion:one(m.assertion,["present","negated","absent","unknown","uncertain"]),temporal:one(m.temporal,["current","previous","historical","resolved","recurring","hypothetical","unknown"]),subject:one(m.subject,["self","father","mother","sister","brother","other","multiple","unknown"]),uncertain:m.uncertain!==false}];}):[];
 return {requestId,sessionId:bounded(result.sessionId,100)||undefined,knowledgeVersion:bounded(result.knowledgeVersion,100)||null,language:one(result.language,["en","bn","banglish","mixed","unknown"]),status,mentions:status==="unavailable"||status==="unsupported"?[]:mentions,clinicalEvaluation:"not_performed",recommendationsPermitted:false};
}
export function pilotReply(result:AssistantPilotResult,language:"en"|"bn"){
 const bn=language==="bn";
 if(result.status==="unavailable")return bn?"পরীক্ষামূলক শব্দভাণ্ডার এখন পাওয়া যাচ্ছে না। কোনো চিকিৎসা মূল্যায়ন করা হয়নি।":"Synthetic knowledge unavailable. No medical evaluation was performed.";
 if(result.status==="unsupported")return bn?"পরীক্ষামূলক বাক্যটি সমর্থিত নয়।":"This synthetic expression was not supported.";
 if(result.status==="clarification")return bn?"শব্দের অর্থ অনিশ্চিত। আরেকটি স্পষ্ট পরীক্ষামূলক বাক্য দিন।":"Synthetic wording is uncertain. Try a clearer invented phrase.";
 if(result.status==="directory")return bn?"পরীক্ষামূলক ডিরেক্টরি অনুরোধ চিহ্নিত হয়েছে। বাস্তব সেবা চালু নেই।":"Synthetic directory intent detected. Real service actions are disabled.";
 return bn?"পরীক্ষামূলক শব্দ শনাক্ত হয়েছে। এটি রোগ নির্ণয় নয়।":"Synthetic vocabulary recognized. This is text recognition, not a diagnosis.";
}
export async function requestAssistantPilot(mode:AssistantPilotMode,text:string,consent:boolean,_sessionId?:string,fetcher:typeof fetch=fetch):Promise<AssistantPilotResult>{
 if(!consent||!text.trim()||text.length>500)throw Error("Confirm invented synthetic input before sending.");
 const endpoint=mode==="local"?"/api/brain/analyze":mode==="hosted"?"/api/brain-pilot/analyze":null;
 if(!endpoint)throw Error("Unsupported pilot mode.");
 const response=await fetcher(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",cache:"no-store",body:JSON.stringify({text:text.trim(),synthetic:true})});
 const body=object(await response.json());if(!response.ok||body?.ok!==true)throw Error("Synthetic Assistant request unavailable.");
 return projectAssistantPilotResult(body.data);
}
