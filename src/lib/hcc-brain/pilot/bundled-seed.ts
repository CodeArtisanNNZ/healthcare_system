import { trainingVocabulary } from "../knowledge/database/training-vocabulary";
import { knowledgeContentSchema, type KnowledgeSnapshot } from "../contracts/knowledge-provider";
import { contentHash, deepFreeze } from "../utils/immutable";
import { analyzePilotDraft } from "./lexical";

// Expanded original unreviewed training vocabulary, not a database, reviewed medical
// knowledge or the owner's editable Brain Studio draft.
const bundle=trainingVocabulary();
const content=knowledgeContentSchema.parse({
 symptoms:bundle.symptoms.map(s=>({id:s.id,canonicalName:s.name_en,expression:s.name_en,locale:"en"})),
 aliases:bundle.aliases.filter(a=>a.status!=="inactive").map(a=>({id:a.id,symptomId:a.symptom_id,expression:a.expression,locale:a.locale})),
 dictionaries:bundle.language_expressions.map(d=>({id:d.id,locale:d.locale,expression:d.expression,normalizedExpression:d.normalized_expression})),
 rules:[],specialtyMappings:[],followUpQuestions:[],responseTemplates:[]
});
const snapshot:KnowledgeSnapshot=deepFreeze({...content,version:{
 id:"b8131a23-0a6a-4e45-8679-5565a07f3bc0",status:"draft",provenance:"studio-development-draft",
 contentHash:contentHash(content),replacesVersionId:"61b4a25a-5487-46ca-8b98-30e931e33af6"
}});
export const bundledSeedInfo=Object.freeze({
 source:"bundled-development-seed" as const,sourceRevision:"hcc-brain-lexical-training-v1",
 engineRevision:"lexical-training-v1",baseRevision:"c29651b4b2ec93356c89ab348ee748a5b8dbd819",trainingVersion:"lexical-v1",persistedCustomKnowledge:false as const,
 concepts:content.symptoms.length,aliases:content.aliases.length
});
export function analyzeBundledSeed(input:unknown){
 // The original hosted analyzer validates the hash and excludes clinical
 // rules/specialties/templates. No patient identifiers or raw text returned.
 return {...analyzePilotDraft(snapshot,input),knowledge:bundledSeedInfo};
}

const catalogAliases = new Map<string,{locale:string;expression:string}[]>();
for(const a of bundle.aliases){if(a.status==='inactive')continue;const rows=catalogAliases.get(a.symptom_id)??[];rows.push({locale:a.locale,expression:a.expression});catalogAliases.set(a.symptom_id,rows);}
const lexicalCatalog=deepFreeze(bundle.symptoms.map(s=>({id:s.id,code:s.code,name_en:s.name_en,name_bn:s.name_bn,category:s.category,aliases:catalogAliases.get(s.id)??[]})));
export function getBundledLexicalCatalog(){return lexicalCatalog;}
