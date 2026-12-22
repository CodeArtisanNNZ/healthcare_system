import {test} from "node:test";
import assert from "node:assert/strict";
import {analyzeBundledSeed,bundledSeedInfo} from "../src/lib/hcc-brain/pilot/bundled-seed";

test("expanded seed recognizes Banglish negation and positive lexical labels",()=>{
 const a=analyzeBundledSeed({text:"amar jor nai kintu matha betha",synthetic:true});
 assert.equal(a.mentions.find(x=>x.name==="fever")?.assertion,"negated");
 assert.equal(a.mentions.find(x=>x.name==="headache")?.assertion,"present");
 assert.equal(a.clinicalEvaluation,"not_performed");assert.equal(a.recommendationsPermitted,false);
 assert.deepEqual([bundledSeedInfo.concepts,bundledSeedInfo.aliases],[824,3202]);
 assert.equal(a.knowledge.persistedCustomKnowledge,false);
});
test("unknown period wording stays uncertain and cannot give medical reassurance",()=>{
 const a=analyzeBundledSeed({text:"period off",synthetic:true});
 assert.equal(a.status,"clarification");assert.equal(a.mentions.length,0);assert.equal(a.clarificationReason,"ambiguous-period-wording");
 assert.equal(a.recommendationsPermitted,false);assert.equal(a.clinicalEvaluation,"not_performed");
});
test("synthetic confirmation and input limits are fail closed",()=>{
 assert.throws(()=>analyzeBundledSeed({text:"jor",synthetic:false}));
 assert.throws(()=>analyzeBundledSeed({text:"x".repeat(501),synthetic:true}));
 assert.throws(()=>analyzeBundledSeed({text:"jor",synthetic:true,patientId:"not-permitted"}));
});

test("explicit invented menstrual wording and no inferred medical evaluation",()=>{
 const a=analyzeBundledSeed({text:"Amar period late",synthetic:true});
 assert.ok(a.mentions.some(m=>m.name==="late period"));
 assert.equal(a.clinicalEvaluation,"not_performed");assert.equal(a.recommendationsPermitted,false);
 for(const text of ["our class period is off","period off","আমার মাসিক বন্ধ","Amar period off kintu matha betha"]){const x=analyzeBundledSeed({text,synthetic:true});assert.equal(x.status,"clarification");assert.ok(!x.mentions.some(m=>/period|menstrual/.test(m.name)));}
});
test("multilingual expanded phrases and context remain neutral",()=>{
 for(const [text,name] of [["My stomach hurts","abdominal pain"],["আমার শ্বাস নিতে কষ্ট","breathlessness"],["Amar pete betha","abdominal pain"],["My father has difficulty breathing","breathlessness"],["amar matha ghuray","dizziness"]]){const x=analyzeBundledSeed({text,synthetic:true});assert.ok(x.mentions.some(m=>m.name===name),text);assert.equal(x.clinicalEvaluation,"not_performed");}
 const negative=analyzeBundledSeed({text:"No chest pain but my tooth hurts",synthetic:true});assert.equal(negative.mentions.find(m=>m.name==="chest pain")?.assertion,"negated");assert.equal(negative.mentions.find(m=>m.name==="toothache")?.assertion,"present");
});

test("ambiguous wording preserves both unreviewed lexical labels and abstains",()=>{const a=analyzeBundledSeed({text:"I have a heavy head",synthetic:true});assert.equal(a.status,"clarification");const m=a.mentions.find(m=>m.alternatives);assert.deepEqual(new Set(m?.alternatives?.map(x=>x.name)),new Set(["headache","head pressure"]));assert.equal(a.recommendationsPermitted,false);});
test("new temporal wording is annotated without clinical evaluation",()=>{for(const [text,temporal] of [["My father had cough last night","previous"],["আমার কাশি প্রতিদিন","recurring"],["I have cough still","current"]]){const a=analyzeBundledSeed({text,synthetic:true});assert.equal(a.mentions.find(m=>m.name==="cough")?.temporal,temporal);assert.equal(a.clinicalEvaluation,"not_performed");}});

test("expanded immutable catalog retains prior identifiers, provenance, and >1k unique expressions per language",async()=>{
 const {getBundledLexicalCatalog}=await import("../src/lib/hcc-brain/pilot/bundled-seed");
 const {trainingVocabulary}=await import("../src/lib/hcc-brain/knowledge/database/training-vocabulary");
 const {trainingVocabularyV2}=await import("../src/lib/hcc-brain/knowledge/database/training-vocabulary-v2");
 const prior=trainingVocabulary(),{bundle}=trainingVocabularyV2(),catalog=getBundledLexicalCatalog();
 assert.equal(catalog.length,824);assert.equal(new Set(catalog.map(c=>c.id)).size,824);
 assert.ok(Object.isFrozen(catalog)&&Object.isFrozen(catalog[0])&&Object.isFrozen(catalog[0].aliases));
 for(const s of prior.symptoms)assert.equal(catalog.find(c=>c.code===s.code)?.id,s.id);
 assert.equal(catalog.filter(c=>c.category==="reported-test-finding").length,58);
 assert.deepEqual(bundledSeedInfo.expressionsByLanguage,{en:1071,bn:1031,banglish:1099});
 assert.ok(!bundle.clinical_rules.length&&!bundle.specialty_mappings.length&&!bundle.follow_up_questions.length&&!bundle.response_templates.length);
 assert.ok(bundle.knowledge_sources.every(s=>s.verification_status==="unreviewed"));
});
test("actual catalog tail is indexed in all languages, and eligible near-tail fuzzy query remains bounded",async()=>{
 const {getBundledLexicalCatalog}=await import("../src/lib/hcc-brain/pilot/bundled-seed");
 const tail=getBundledLexicalCatalog().at(-1)!;assert.equal(tail.code,"reported-urine-bacteria");
 for(const alias of tail.aliases){const a=analyzeBundledSeed({text:alias.expression,synthetic:true});assert.ok(a.mentions.some(m=>m.id===tail.id));assert.equal(a.searchDiagnostics.budgetExceeded,false);}
 const probe=analyzeBundledSeed({text:"reported high CRPP",synthetic:true});
 assert.ok(probe.mentions.some(m=>m.name==="reported high CRP"));
 assert.ok(probe.searchDiagnostics.comparisons<=30000);assert.equal(probe.searchDiagnostics.budgetExceeded,false);
 assert.equal(probe.recommendationsPermitted,false);
});
test("expanded analyzer validates immutable draft, rejects clinical mappings, duplicate identifiers and oversized content",async()=>{
 const {preparePilotAnalyzer}=await import("../src/lib/hcc-brain/pilot/lexical");
 const {contentHash}=await import("../src/lib/hcc-brain/utils/immutable");
 const c={symptoms:[{id:"x",canonicalName:"probe label",expression:"probe label",locale:"en" as const}],aliases:[],dictionaries:[],rules:[],specialtyMappings:[],followUpQuestions:[],responseTemplates:[]};
 const version={id:"698d9fd7-5c1b-4b30-b303-849af71733cb",status:"draft" as const,provenance:"studio-development-draft" as const,contentHash:contentHash(c),replacesVersionId:null};
 const snapshot={...c,version};assert.ok(preparePilotAnalyzer(snapshot,{expanded:true})({text:"probe label",synthetic:true}).mentions.length);
 assert.throws(()=>preparePilotAnalyzer({...snapshot,version:{...version,status:"published"}},{expanded:true}));
 const withMapping={...c,specialtyMappings:[{id:"mapping",symptomId:"x",specialtyId:"synthetic"}]};assert.throws(()=>preparePilotAnalyzer({...withMapping,version:{...version,contentHash:contentHash(withMapping)}},{expanded:true}));
 const duplicate={...c,symptoms:[c.symptoms[0],c.symptoms[0]]};assert.throws(()=>preparePilotAnalyzer({...duplicate,version:{...version,contentHash:contentHash(duplicate)}},{expanded:true}));
 const huge={...c,symptoms:Array.from({length:1201},(_,i)=>({...c.symptoms[0],id:"probe-"+i}))};assert.throws(()=>preparePilotAnalyzer({...huge,version:{...version,contentHash:contentHash(huge)}},{expanded:true}));
});
