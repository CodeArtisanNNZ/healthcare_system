import {createHash} from "node:crypto";
import {trainingVocabulary} from "./training-vocabulary";
import {v2Catalog,v2MergedAliases} from "./v2-catalog";
import {tables,type KnowledgeBundle} from "./import-export";
import {normalizeMultilingual} from "../../language/normalizer";
export type V2Row=readonly [code:string,en:string,bn:string,banglish:string,bodySystem:string,category:"subjective-symptom"|"observable-finding"|"reported-test-finding"];
const norm=(s:string)=>s.normalize("NFC").trim().replace(/\s+/gu," ").toLowerCase();
const id=(key:string)=>{const h=createHash("sha256").update("hcc-brain-training-v2:"+key).digest("hex");return h.slice(0,8)+"-"+h.slice(8,12)+"-8"+h.slice(13,16)+"-a"+h.slice(17,20)+"-"+h.slice(20,32);};
function checkExpression(s:string){
 const n=norm(s),tokens=normalizeMultilingual(s).tokens;
 if(!n||n.length>120||!/^[\p{L}\p{M} ]+$/u.test(n)||tokens.length===0||tokens.length>8||tokens.some(t=>t.kind!=="word"))throw Error("Unsearchable training expression");
 return n;
}
export function trainingVocabularyV2():{bundle:KnowledgeBundle;newIds:ReadonlySet<string>;codeAliases:ReadonlyMap<string,string>}{
 const bundle=trainingVocabulary(),newIds=new Set<string>(),source_id=id("source"),labSource=id("lab-source"),codeAliases=new Map<string,string>();
 bundle.knowledge_sources.push(tables.knowledge_sources.parse({id:source_id,code:"original-training-v2",title:"Original multilingual observable finding vocabulary v2",uri:null,license:"Original project-authored synthetic linguistic observations",verification_status:"unreviewed",notes:"Not a medical terminology authority, diagnosis, clinical rule or reviewed translation. Private synthetic text matching only."}));
 bundle.knowledge_sources.push(tables.knowledge_sources.parse({id:labSource,code:"original-reported-lab-v2",title:"Original reported lab result wording using NLM MedlinePlus analyte references",uri:"https://medlineplus.gov/lab-tests/how-to-understand-your-lab-results/",license:"Original wording only; generic test/analyte names; no copied explanatory text",verification_status:"unreviewed",notes:"Explicit reported result labels only. Never interprets values, ranges, diagnoses or clinical actions. Translations unreviewed."}));
 const byCode=new Map(bundle.symptoms.map(s=>[s.code,s]));
 const aliasKeys=new Set(bundle.aliases.map(a=>a.symptom_id+"|"+a.locale+"|"+norm(a.expression)));
 const seenEnglish=new Set(bundle.symptoms.map(s=>norm(s.name_en))),seenBangla=new Set(bundle.symptoms.map(s=>norm(s.name_bn)));
 function append(symptom_id:string,locale:string,expression:string,kind:string,src=source_id){
  const n=checkExpression(expression),key=symptom_id+"|"+locale+"|"+n;
  if(aliasKeys.has(key))return;aliasKeys.add(key);
  bundle.aliases.push(tables.aliases.parse({id:id("alias:"+key),symptom_id,locale,expression,normalized_expression:n,kind,source_id:src}));
 }
 for(const row of v2Catalog as readonly V2Row[]){
  const [code,en,bn,bl,body_system,category]=row;
  if(byCode.has(code)||seenEnglish.has(norm(en))||seenBangla.has(norm(bn)))throw Error("Duplicate V2 concept; consolidate aliases before import");
  const symptom_id=id("symptom:"+code);
  const concept=tables.symptoms.parse({id:symptom_id,code,name_en:en,name_bn:bn,description_en:"Unreviewed lexical observation: "+en,description_bn:"অযাচাইকৃত শব্দভাণ্ডারের নাম: "+bn,category,body_system,status:"draft",source_id});
  bundle.symptoms.push(concept);byCode.set(code,concept);seenEnglish.add(norm(en));seenBangla.add(norm(bn));newIds.add(symptom_id);
  const src=category==="reported-test-finding"?labSource:source_id;append(symptom_id,"en",en,"canonical",src);append(symptom_id,"bn",bn,"canonical",src);append(symptom_id,"banglish",bl,"transliteration",src);
 }
 for(const [sourceCode,targetCode,en,bn,bl] of v2MergedAliases){
  const s=byCode.get(targetCode);if(!s||byCode.has(sourceCode)&&sourceCode!==targetCode)throw Error("Invalid consolidation target");
  codeAliases.set(sourceCode,targetCode);
  append(s.id,"en",en,"synonym");append(s.id,"bn",bn,"synonym");append(s.id,"banglish",bl,"transliteration");
 }
 if(bundle.symptoms.length>1200||bundle.aliases.length>5500||bundle.clinical_rules.length||bundle.specialty_mappings.length)throw Error("Expanded lexical vocabulary limit");
 return {bundle,newIds,codeAliases};
}
