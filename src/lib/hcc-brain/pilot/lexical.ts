/** Isolated hosted draft text matching. Never changes the Phase4 engine's production gate. */
import {randomUUID} from "node:crypto";
import {z} from "zod";
import {knowledgeContentSchema,knowledgeVersionSchema,type KnowledgeSnapshot} from "../contracts/knowledge-provider";
import {contentHash,deepFreeze} from "../utils/immutable";
import {aliasDefinitionSchema,symptomDefinitionSchema} from "../contracts/symptom";
import {normalizeMultilingual} from "../language/normalizer";
import {detectMultilingual} from "../language/language-detector";
import {recognizeContext} from "../language/context";
import {MultilingualSearchEngine} from "../search/multilingual-search";
export const pilotAnalyzeSchema=z.object({text:z.string().trim().min(1).max(500),synthetic:z.literal(true)}).strict();
// Large limits are strictly isolated to the immutable bundled owner vocabulary. Other knowledge contracts remain unchanged.
export const expandedPilotContentSchema=knowledgeContentSchema.extend({
 symptoms:z.array(symptomDefinitionSchema).min(1).max(1200),
 aliases:z.array(aliasDefinitionSchema).max(5500),
}).strict();
export function preparePilotAnalyzer(snapshot:KnowledgeSnapshot,options:{expanded?:boolean;newSymptomIds?:ReadonlySet<string>}={}){
 const {version,...rest}=snapshot;
 const v=knowledgeVersionSchema.parse(version),c=(options.expanded?expandedPilotContentSchema:knowledgeContentSchema).parse(rest);
 if(v.status!=="draft"||v.provenance!=="studio-development-draft"||c.rules.length||c.specialtyMappings.length||c.followUpQuestions.length||c.responseTemplates.length||contentHash(c)!==v.contentHash)throw Error("Synthetic draft unavailable");
 const ids=new Set(c.symptoms.map(s=>s.id)),aliasIds=new Set(c.aliases.map(a=>a.id));
 if(ids.size!==c.symptoms.length||aliasIds.size!==c.aliases.length||c.aliases.some(a=>!ids.has(a.symptomId)))throw Error("Invalid or duplicate lexical rows");
 const frozen=deepFreeze({...c,version:v});
 const floor=options.newSymptomIds?new Map([...options.newSymptomIds].map(id=>[id,.90])):undefined;
 const engine=new MultilingualSearchEngine({timeoutMs:250,...(options.expanded?{maxPhraseTokens:8,maxComparisons:30000}:{})},floor);
 // Build both immutable version-pinned indexes once; no user input or request cache.
 const empty=normalizeMultilingual("");const emptyLanguage=detectMultilingual(empty,frozen);engine.search("",emptyLanguage.tokens,frozen,new AbortController().signal);
 return (input:unknown)=>{
 const p=pilotAnalyzeSchema.parse(input);
 const normalized=normalizeMultilingual(p.text),language=detectMultilingual(normalized,frozen);
 const r=engine.search(normalized.original,language.tokens,frozen,new AbortController().signal);
 const a=recognizeContext(normalized.original,r.mentions.map(({evidence,...m})=>({...m,matchEvidence:evidence})));
 // The unspecific phrase may mean a delayed, missed, or stopped menstrual period, or a nonmedical period.
 // Do not map it to a medical condition; request wording clarification and keep other independent mentions.
 const ambiguousPeriod=/(?<![\p{L}\p{M}])(?:period\s+(?:is\s+)?(?:off|bondho|bondo|stopped)|(?:mashik|masik)\s+(?:bondho|bondo|off)|(?:মাসিক|পিরিয়ড|পিরিয়ড)\s*(?:বন্ধ|অফ))(?![\p{L}\p{M}])/iu.test(p.text);
 const uncertain=ambiguousPeriod||r.budgetExceeded||r.candidateLimitExceeded||a.uncertainty||!a.mentions.length||a.mentions.some(m=>m.ambiguity);
 return {requestId:randomUUID(),knowledgeVersion:v.id,language:language.language,status:uncertain?"clarification":"recognized",mentions:a.mentions.map(m=>({id:m.symptomId,name:m.canonicalName,assertion:m.assertion,temporal:m.temporal,subject:m.subject,uncertain:m.uncertain||m.ambiguity||r.budgetExceeded||r.candidateLimitExceeded,...(m.duration?{duration:m.duration}:{}),...(m.ambiguity?{alternatives:m.candidates.filter(c=>m.textSimilarityScore-c.textSimilarityScore<=.05).map(c=>({id:c.symptomId,name:c.canonicalName}))}: {})})),...(ambiguousPeriod?{clarificationReason:"ambiguous-period-wording" as const}:{}),searchDiagnostics:{comparisons:r.comparisons,budgetExceeded:r.budgetExceeded,candidateLimitExceeded:r.candidateLimitExceeded},clinicalEvaluation:"not_performed" as const,recommendationsPermitted:false as const};
 };
}
export function analyzePilotDraft(snapshot:KnowledgeSnapshot,input:unknown){return preparePilotAnalyzer(snapshot)(input);}
