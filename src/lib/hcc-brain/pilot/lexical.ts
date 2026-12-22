/** Isolated hosted draft text matching. Never changes the Phase4 engine's production gate. */
import {randomUUID} from "node:crypto";
import {z} from "zod";
import {knowledgeContentSchema,knowledgeVersionSchema,type KnowledgeSnapshot} from "../contracts/knowledge-provider";
import {contentHash} from "../utils/immutable";
import {normalizeMultilingual} from "../language/normalizer";
import {detectMultilingual} from "../language/language-detector";
import {recognizeContext} from "../language/context";
import {MultilingualSearchEngine} from "../search/multilingual-search";
export const pilotAnalyzeSchema=z.object({text:z.string().trim().min(1).max(500),synthetic:z.literal(true)}).strict();
export function analyzePilotDraft(snapshot:KnowledgeSnapshot,input:unknown){
 const p=pilotAnalyzeSchema.parse(input),{version,...rest}=snapshot;
 const v=knowledgeVersionSchema.parse(version),c=knowledgeContentSchema.parse(rest);
 if(v.status!=="draft"||v.provenance!=="studio-development-draft"||c.rules.length||c.specialtyMappings.length||c.followUpQuestions.length||c.responseTemplates.length||contentHash(c)!==v.contentHash)throw Error("Synthetic draft unavailable");
 const normalized=normalizeMultilingual(p.text),language=detectMultilingual(normalized,snapshot);
 const r=new MultilingualSearchEngine({timeoutMs:250}).search(normalized.original,language.tokens,snapshot,new AbortController().signal);
 const a=recognizeContext(normalized.original,r.mentions.map(({evidence,...m})=>({...m,matchEvidence:evidence})));
 const uncertain=r.budgetExceeded||r.candidateLimitExceeded||a.uncertainty||!a.mentions.length||a.mentions.some(m=>m.ambiguity);
 return {requestId:randomUUID(),knowledgeVersion:v.id,language:language.language,status:uncertain?"clarification":"recognized",mentions:a.mentions.map(m=>({id:m.symptomId,name:m.canonicalName,assertion:m.assertion,temporal:m.temporal,subject:m.subject,uncertain:m.uncertain||m.ambiguity})),clinicalEvaluation:"not_performed" as const,recommendationsPermitted:false as const};
}
