import {createHash} from "node:crypto";
import {developmentVocabulary} from "./development-vocabulary";
import {tables,type KnowledgeBundle} from "./import-export";
// Original linguistic development examples, not medical definitions, guidance or a clinical dataset.
// These distinct observed wording labels add coverage without implying causes or diagnoses.
const newConcepts = `
late-period|late period|মাসিক দেরি|period late|delayed period|mashik deri|menstrual
missed-period|missed period|মাসিক হয়নি|period hoyni|missed menstrual period|mashik hoy nai|menstrual
menstrual-cramps|menstrual cramps|মাসিকের ব্যথা|period er betha|period cramps|mashiker betha|menstrual
heavy-menstrual-flow|heavy menstrual flow|মাসিকে বেশি রক্তপাত|period e beshi roktopat|heavy period bleeding|mashike beshi bleeding|menstrual
menstrual-spotting|menstrual spotting|মাসিকের সময় অল্প রক্তপাত|period e halka bleeding|spotting during period|mashike olpo roktopat|menstrual
irregular-period|irregular period|অনিয়মিত মাসিক|oniyomito mashik|irregular periods|period irregular|menstrual
pelvic-pain|pelvic pain|তলপেটে ব্যথা|tolpete betha|lower abdominal pain|tol pete byatha|abdomen
painful-swallowing|painful swallowing|গিলতে ব্যথা|gilte betha|pain when swallowing|gilte byatha|throat
wheezing|wheezing|শ্বাসে শোঁ শোঁ শব্দ|shashe sho sho shobdo|wheezing sound|shase so so shobdo|breathing
nosebleed|nosebleed|নাক দিয়ে রক্ত পড়া|nak diye rokto pora|bleeding from nose|nak diye rokto pore|nose
itchy-throat|itchy throat|গলা চুলকানো|gola chulkano|throat itching|gola chulkay|throat
leg-pain|leg pain|পায়ে ব্যথা|paye betha|aching leg|pa e byatha|limb
arm-pain|arm pain|বাহুতে ব্যথা|bahute betha|aching arm|bahu te byatha|limb
loss-of-smell|loss of smell|গন্ধ না পাওয়া|gondho na pawa|cannot smell|gondho pai na|nose
loss-of-taste|loss of taste|স্বাদ না পাওয়া|shad na pawa|cannot taste|shad pai na|mouth
`.trim().split("\n").map(x=>x.split("|"));
// Phrases were authored from the concepts, never extracted from a holdout.
// One short but ordinary-word alias is intentionally avoided (e.g. 'cold', 'period', 'off').
const additions = `
headache|en|head hurts
headache|bn|মাথা ধরে
headache|banglish|matha dhore
headache|en|heavy head
head-pressure|en|heavy head
head-pressure|bn|মাথা ভার
head-pressure|banglish|matha vari
dizziness|en|feeling dizzy
dizziness|bn|মাথা ঘুরছে
dizziness|banglish|matha ghuray
lightheadedness|banglish|matha halka
eye-itch|bn|চোখ চুলকায়
eye-itch|banglish|chokh chulkay
eye-redness|bn|চোখ লাল হয়ে গেছে
watery-eyes|bn|চোখে পানি
blurred-vision|bn|ঝাপসা দেখছি
blurred-vision|banglish|ghola dekhi
eye-pain|en|eyes hurt
ear-pain|bn|কান ব্যথা
ear-pain|banglish|kan betha
runny-nose|bn|নাক দিয়ে পানি
runny-nose|banglish|nak diye pani
blocked-nose|en|congested nose
blocked-nose|banglish|nak jam
sneezing|bn|হাঁচি হচ্ছে
sore-throat|en|throat hurts
sore-throat|bn|গলায় ব্যথা
sore-throat|banglish|golay betha
hoarse-voice|bn|গলা বসে গেছে
hoarse-voice|banglish|gola boshe geche
cough|bn|কাশি হচ্ছে
cough|banglish|khasi
dry-cough|bn|শুকনো কাশি
dry-cough|banglish|shukno kashi
chest-tightness|en|chest feels tight
chest-pain|en|chest hurts
chest-pain|banglish|buk betha
breathlessness|en|difficulty breathing
breathlessness|bn|শ্বাস নিতে কষ্ট
breathlessness|banglish|shash nite kosto
palpitations|bn|বুক ধড়ফড়
palpitations|banglish|buk dhorfor
fever|bn|জর
fever|banglish|jhor
chills|bn|কাঁপুনি
chills|banglish|kapuni
sweating|bn|ঘাম হচ্ছে
fatigue|en|feeling tired
fatigue|bn|ক্লান্ত লাগছে
fatigue|banglish|klanto lage
weakness|bn|দুর্বল লাগছে
nausea|bn|বমি বমি ভাব
nausea|banglish|bomi bomi lage
vomiting|bn|বমি হচ্ছে
vomiting|banglish|bomi hocche
abdominal-pain|en|stomach hurts
abdominal-pain|bn|পেটে ব্যথা
abdominal-pain|banglish|pete betha
bloating|bn|পেট ফুলে আছে
bloating|banglish|pet fule ache
heartburn|bn|বুক জ্বালা
diarrhea|en|watery stool
diarrhea|bn|পাতলা পায়খানা হচ্ছে
diarrhea|banglish|patla potty
constipation|bn|পায়খানা শক্ত
constipation|banglish|paykhana kothin
appetite-loss|en|no appetite
appetite-loss|bn|খিদে নেই
appetite-loss|banglish|khida nai
thirst|bn|পিপাসা লাগছে
dry-mouth|bn|মুখ শুকিয়ে যায়
toothache|en|tooth hurts
toothache|bn|দাঁতে ব্যথা
gum-pain|banglish|marir betha
skin-itch|bn|শরীর চুলকায়
skin-itch|banglish|shorir chulkay
dry-skin|bn|চামড়া শুষ্ক
back-pain|en|back hurts
back-pain|bn|পিঠে ব্যথা
back-pain|banglish|pithe betha
neck-pain|bn|ঘাড়ে ব্যথা
neck-pain|banglish|ghare betha
shoulder-pain|bn|কাঁধ ব্যথা
knee-pain|bn|হাঁটুতে ব্যথা
knee-pain|banglish|hatute betha
muscle-ache|bn|মাংসপেশিতে ব্যথা
tingling|bn|ঝিন ঝিন
numbness|bn|অবশ হয়ে গেছে
hand-swelling|bn|হাত ফুলে গেছে
foot-swelling|bn|পা ফুলে গেছে
urinary-burning|bn|প্রস্রাবের সময় জ্বালা
urinary-burning|banglish|prosrab e jala
frequent-urination|bn|বারবার প্রস্রাব
frequent-urination|banglish|bar bar prosrab
sleep-difficulty|en|cannot sleep
sleep-difficulty|bn|ঘুম আসে না
sleep-difficulty|banglish|ghum ashe na
sleepiness|bn|ঘুম ঘুম লাগে
restlessness|bn|অস্থিরতা
`.trim().split("\n").map(x=>x.split("|"));
function id(code:string){const h=createHash("sha256").update("hcc-brain-training-v1:"+code).digest("hex");return h.slice(0,8)+"-"+h.slice(8,12)+"-8"+h.slice(13,16)+"-a"+h.slice(17,20)+"-"+h.slice(20,32);}
const norm=(s:string)=>s.normalize("NFC").trim().replace(/\s+/gu," ").toLowerCase();
export function trainingVocabulary():KnowledgeBundle{
 const bundle=developmentVocabulary(),source_id=id("source");
 bundle.knowledge_sources.push(tables.knowledge_sources.parse({id:source_id,code:"original-training-v1",title:"Original HCC Brain lexical expansion v1",uri:null,license:"Original project-authored synthetic wording examples",verification_status:"unreviewed",notes:"Lexical recognition only; no clinical review, validation, rules or advice."}));
 const aliases=new Set(bundle.aliases.map(a=>a.symptom_id+"|"+a.locale+"|"+norm(a.expression)));
 function append(symptom_id:string,locale:string,expression:string,kind="synonym"){
  const key=symptom_id+"|"+locale+"|"+norm(expression);if(aliases.has(key))return;aliases.add(key);
  bundle.aliases.push(tables.aliases.parse({id:id("alias:"+key),symptom_id,locale,expression,normalized_expression:norm(expression),kind,source_id}));
 }
 for(const [code,name_en,name_bn,bl,enAlt,blAlt,body_system] of newConcepts){
  const symptom_id=id("symptom:"+code);
  bundle.symptoms.push(tables.symptoms.parse({id:symptom_id,code,name_en,name_bn,description_en:"Synthetic lexical label: "+name_en,description_bn:"কাল্পনিক শব্দভাণ্ডারের নাম: "+name_bn,category:"lexical-observation",body_system,status:"draft",source_id}));
  append(symptom_id,"en",name_en,"canonical");append(symptom_id,"bn",name_bn,"canonical");append(symptom_id,"banglish",bl,"transliteration");append(symptom_id,"en",enAlt);append(symptom_id,"banglish",blAlt,"spelling");
 }
 const byCode=new Map(bundle.symptoms.map(s=>[s.code,s.id]));
 for(const [code,locale,expression] of additions){const symptom_id=byCode.get(code);if(!symptom_id)throw Error("Unrecognized training code");append(symptom_id,locale,expression);}
 if(bundle.aliases.length>500||bundle.clinical_rules.length||bundle.specialty_mappings.length)throw Error("Training vocabulary limits exceeded");
 return bundle;
}
