/** Fixed nonclinical response rendering with explicit version/source evidence. */
import { z } from "zod";
const identifier=z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/);
const marker=z.string().regex(/^fixture-[a-z0-9][a-z0-9-]{0,63}$/);
const template=z.enum(["fixture-marker","fixture-clarification","fixture-unavailable"]);
const lang=z.enum(["en","bn"]);
const candidateSchema=z.object({
 knowledgeVersion:z.string().uuid(),templateId:template,language:lang,markerIds:z.array(marker).max(30),
 navigationIds:z.array(z.string().regex(/^fixture-nav-[a-z0-9][a-z0-9-]{0,55}$/)).max(10).default([]),
 text:z.string().max(250).optional(),clinicalEvaluation:z.literal("not_performed"),recommendationsPermitted:z.literal(false),
}).strict();
export type SyntheticResponseCandidate=z.input<typeof candidateSchema>;
const sourceSchema=z.object({sourceId:identifier,version:z.union([identifier,z.number().int().positive()]),status:z.enum(["active","withdrawn"]),verificationStatus:z.enum(["unreviewed","verified"]),expiresAt:z.string().datetime().optional()}).strict();
const authoritySchema=z.object({
 knowledgeVersion:z.string().uuid(),allowedMarkerIds:z.array(marker).max(30),allowedNavigationIds:z.array(z.string().regex(/^fixture-nav-[a-z0-9][a-z0-9-]{0,55}$/)).max(10).default([]),
 sources:z.array(sourceSchema).max(100),conflicting:z.boolean().default(false),
 now:z.string().datetime().optional(),audience:z.literal("isolated-synthetic-development"),
}).strict();
export type SyntheticResponseAuthority=z.input<typeof authoritySchema>;
const fixed={
 "fixture-marker":{en:"Development-only: synthetic rule marker recorded. No clinical evaluation performed.",bn:"শুধু পরীক্ষামূলক ব্যবহারের জন্য: কৃত্রিম নিয়মের চিহ্ন সংরক্ষিত হয়েছে। কোনো চিকিৎসাগত মূল্যায়ন করা হয়নি।"},
 "fixture-clarification":{en:"Development-only: synthetic clarification is required. No clinical evaluation performed.",bn:"শুধু পরীক্ষামূলক ব্যবহারের জন্য: কৃত্রিম তথ্যের স্পষ্টতা প্রয়োজন। কোনো চিকিৎসাগত মূল্যায়ন করা হয়নি।"},
 "fixture-unavailable":{en:"Development-only: response unavailable. No clinical evaluation performed.",bn:"শুধু পরীক্ষামূলক ব্যবহারের জন্য: প্রতিক্রিয়া অনুপলব্ধ। কোনো চিকিৎসাগত মূল্যায়ন করা হয়নি।"},
} as const;
export function validateClinicalResponse(candidate:unknown,authority:unknown){
 const c=candidateSchema.safeParse(candidate),a=authoritySchema.safeParse(authority);
 const language=c.success?c.data.language:"en";
 const block=(reason:string)=>({valid:false as const,status:"blocked" as const,reason,language,text:fixed["fixture-unavailable"][language],markerIds:[] as string[],navigationIds:[] as string[],clinicalEvaluation:"not_performed" as const,recommendationsPermitted:false as const});
 if(process.env.NODE_ENV==="production")return block("production-disabled");
 if(!c.success||!a.success)return block("invalid-response-or-authority");
 const v=c.data,allowed=a.data;
 if(v.knowledgeVersion!==allowed.knowledgeVersion||allowed.conflicting)return block("version-or-conflict");
 if(v.markerIds.some(id=>!allowed.allowedMarkerIds.includes(id))||v.navigationIds.some(id=>!allowed.allowedNavigationIds.includes(id)))return block("unauthorized-reference");
 if(new Set(v.markerIds).size!==v.markerIds.length||new Set(v.navigationIds).size!==v.navigationIds.length)return block("duplicate-reference");
 if(v.templateId!=="fixture-marker"&&(v.markerIds.length||v.navigationIds.length))return block("unexpected-marker");
 if(v.templateId==="fixture-marker"){
  if(!v.markerIds.length||!allowed.sources.length)return block("missing-source-or-marker");
  const now=Date.parse(allowed.now??new Date().toISOString());
  if(allowed.sources.some(s=>s.status!=="active"||(s.expiresAt!==undefined&&Date.parse(s.expiresAt)<=now)))return block("withdrawn-or-expired-source");
 }
 const text=fixed[v.templateId][language];
 // Stored/injected text cannot supply instructions, diagnosis, treatment, translation or executable templates.
 if(v.text!==undefined&&v.text!==text)return block("invalid-rendering-or-translation");
 return {valid:true as const,status:"synthetic-only" as const,language,text,markerIds:v.markerIds,navigationIds:v.navigationIds,clinicalEvaluation:"not_performed" as const,recommendationsPermitted:false as const};
}
