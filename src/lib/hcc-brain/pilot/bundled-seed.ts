import { developmentVocabulary } from "../knowledge/database/development-vocabulary";
import { knowledgeContentSchema, type KnowledgeSnapshot } from "../contracts/knowledge-provider";
import { contentHash, deepFreeze } from "../utils/immutable";
import { analyzePilotDraft } from "./lexical";

// Actual Phase 8 development vocabulary, not a database, reviewed medical
// knowledge or the owner's editable Brain Studio draft.
const bundle=developmentVocabulary();
const content=knowledgeContentSchema.parse({
 symptoms:bundle.symptoms.map(s=>({id:s.id,canonicalName:s.name_en,expression:s.name_en,locale:"en"})),
 aliases:bundle.aliases.filter(a=>a.status!=="inactive").map(a=>({id:a.id,symptomId:a.symptom_id,expression:a.expression,locale:a.locale})),
 dictionaries:bundle.language_expressions.map(d=>({id:d.id,locale:d.locale,expression:d.expression,normalizedExpression:d.normalized_expression})),
 rules:[],specialtyMappings:[],followUpQuestions:[],responseTemplates:[]
});
const snapshot:KnowledgeSnapshot=deepFreeze({...content,version:{
 id:"61b4a25a-5487-46ca-8b98-30e931e33af6",status:"draft",provenance:"studio-development-draft",
 contentHash:contentHash(content),replacesVersionId:null
}});
export const bundledSeedInfo=Object.freeze({
 source:"bundled-development-seed" as const,sourceRevision:"79716ba2c8ff4aeb4602a43df07e107a8d6dccd6",
 engineRevision:"825d1c28fb084737908a498403178ae5fb035cac",persistedCustomKnowledge:false as const,
 concepts:content.symptoms.length,aliases:content.aliases.length
});
export function analyzeBundledSeed(input:unknown){
 // The original hosted analyzer validates the hash and excludes clinical
 // rules/specialties/templates. No patient identifiers or raw text returned.
 return {...analyzePilotDraft(snapshot,input),knowledge:bundledSeedInfo};
}
