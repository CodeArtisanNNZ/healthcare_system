import { createHash } from 'node:crypto';
import { emptyBundle, type KnowledgeBundle } from './import-export';

// Original lexical examples only, not medically reviewed definitions.
const entries = `
headache|headache|মাথাব্যথা|matha betha|head pain|matha byatha|head
head-pressure|head pressure|মাথায় চাপ|mathay chap|pressure in head|mathay sap|head
dizziness|dizziness|মাথা ঘোরা|matha ghora|dizzy feeling|matha gora|head
lightheadedness|lightheadedness|মাথা হালকা লাগা|matha halka laga|light headed|matha halka lage|head
eye-itch|itchy eyes|চোখ চুলকানো|chokh chulkano|eye itching|cokh chulkay|eyes
eye-redness|red eyes|চোখ লাল|chokh lal|eye redness|cokh lal|eyes
watery-eyes|watery eyes|চোখ দিয়ে পানি পড়া|chokh diye pani pora|eyes watering|chok diye pani pore|eyes
blurred-vision|blurred vision|ঝাপসা দেখা|jhapsha dekha|blurry vision|jhapsa dekhi|eyes
eye-pain|eye pain|চোখে ব্যথা|chokhe betha|pain in eye|cokhe byatha|eyes
ear-pain|ear pain|কানে ব্যথা|kane betha|earache|kane byatha|ears
ear-ringing|ringing in ears|কানে শব্দ|kane shobdo|ear ringing|kane sobdo|ears
ear-itch|itchy ear|কান চুলকানো|kan chulkano|ear itching|kan culkay|ears
runny-nose|runny nose|নাক দিয়ে পানি পড়া|nak diye pani pora|watery nose|nak dia pani pore|nose
blocked-nose|blocked nose|নাক বন্ধ|nak bondho|stuffy nose|nak bondo|nose
sneezing|sneezing|হাঁচি|hachi|sneezes|hanci|nose
nose-itch|itchy nose|নাক চুলকানো|nak chulkano|nose itching|nak culkay|nose
sore-throat|sore throat|গলা ব্যথা|gola betha|throat soreness|gola byatha|throat
dry-throat|dry throat|গলা শুকানো|gola shukano|throat dryness|gola sukay|throat
hoarse-voice|hoarse voice|কণ্ঠস্বর ভাঙা|konthoshor bhanga|voice hoarse|gola vanga|throat
cough|cough|কাশি|kashi|coughing|kasi|breathing
dry-cough|dry cough|শুকনা কাশি|shukna kashi|dry coughing|sukna kasi|breathing
chest-tightness|chest tightness|বুকে চাপ|buke chap|tight chest|buke cap|chest
chest-pain|chest pain|বুকে ব্যথা|buke betha|pain in chest|buke byatha|chest
breathlessness|breathlessness|শ্বাসকষ্ট|shashkoshto|shortness of breath|sas kosto|breathing
palpitations|palpitations|বুক ধড়ফড় করা|buk dhorfor kora|heart pounding|buk dhor phor|chest
fever|fever|জ্বর|jor|feverish|jvor|general
chills|chills|ঠান্ডা লাগা|thanda laga|shivering|tanda lage|general
sweating|sweating|ঘাম হওয়া|gham howa|perspiration|gham hoa|general
fatigue|fatigue|ক্লান্তি|klanti|tiredness|klanti lage|general
weakness|weakness|দুর্বলতা|durbolota|feeling weak|durbol lage|general
nausea|nausea|বমিভাব|bomi bhab|queasy|bomi vab|abdomen
vomiting|vomiting|বমি|bomi|throwing up|vomi|abdomen
abdominal-pain|abdominal pain|পেট ব্যথা|pet betha|belly ache|pet byatha|abdomen
bloating|bloating|পেট ফাঁপা|pet fapa|bloated belly|pet phapa|abdomen
heartburn|heartburn|বুক জ্বালাপোড়া|buk jwalapora|burning chest|buk jolapora|chest
hiccups|hiccups|হেঁচকি|hechki|hiccuping|hechki utha|general
diarrhea|diarrhea|পাতলা পায়খানা|patla paykhana|loose stools|patla paikhana|bowel
constipation|constipation|কোষ্ঠকাঠিন্য|koshthokathinno|hard stools|kosthokathinno|bowel
appetite-loss|loss of appetite|ক্ষুধা না লাগা|khudha na laga|poor appetite|khida lage na|general
thirst|thirst|তৃষ্ণা|trishna|feeling thirsty|trishna lage|general
dry-mouth|dry mouth|মুখ শুকানো|mukh shukano|mouth dryness|mukh sukay|mouth
toothache|toothache|দাঁত ব্যথা|dat betha|tooth pain|daat byatha|mouth
gum-pain|gum pain|মাড়িতে ব্যথা|marite betha|painful gums|mari te byatha|mouth
mouth-ulcer|mouth ulcer|মুখে ঘা|mukhe gha|mouth sore|mukhe ga|mouth
skin-itch|itchy skin|ত্বক চুলকানো|tok chulkano|skin itching|twok culkay|skin
skin-rash|skin rash|ত্বকে ফুসকুড়ি|toke fushkuri|rash on skin|tok e fuskuri|skin
dry-skin|dry skin|শুষ্ক ত্বক|shushko tok|skin dryness|susko twok|skin
skin-swelling|skin swelling|ত্বক ফুলে যাওয়া|tok fule jawa|swollen skin|twok phule jawa|skin
bruising|bruising|কালশিটে|kalshite|bruise|kalsite|skin
back-pain|back pain|পিঠ ব্যথা|pith betha|backache|pith byatha|back
neck-pain|neck pain|ঘাড় ব্যথা|ghar betha|neck ache|ghar byatha|neck
shoulder-pain|shoulder pain|কাঁধে ব্যথা|kadhe betha|aching shoulder|kandhe byatha|limb
knee-pain|knee pain|হাঁটু ব্যথা|hatu betha|aching knee|hantu byatha|limb
joint-stiffness|joint stiffness|জয়েন্ট শক্ত লাগা|joint shokto laga|stiff joints|joint sokto lage|joints
muscle-ache|muscle ache|পেশিতে ব্যথা|peshite betha|muscle pain|peshi te byatha|muscles
muscle-cramp|muscle cramp|পেশিতে টান|peshite tan|muscle cramps|peshi te tan|muscles
tingling|tingling|ঝিনঝিন করা|jhinjhin kora|pins and needles|jin jin kora|general
numbness|numbness|অবশ লাগা|obosh laga|feeling numb|obos lage|general
hand-swelling|hand swelling|হাত ফুলে যাওয়া|hat fule jawa|swollen hand|haat phule jay|limb
foot-swelling|foot swelling|পা ফুলে যাওয়া|pa fule jawa|swollen foot|paa phule jay|limb
urinary-burning|burning urination|প্রস্রাবে জ্বালা|prosrabe jwala|painful urination|posrabe jala|urinary
frequent-urination|frequent urination|ঘনঘন প্রস্রাব|ghonoghono prosrab|urinating often|ghono ghono posrab|urinary
sleep-difficulty|difficulty sleeping|ঘুমাতে অসুবিধা|ghumate oshubidha|trouble sleeping|ghumate osubidha|sleep
sleepiness|sleepiness|ঘুম ঘুম ভাব|ghum ghum bhab|drowsiness|ghum ghum vab|sleep
restlessness|restlessness|অস্থির লাগা|osthir laga|feeling restless|osthir lage|general
`.trim().split('\n').map(row=>row.split('|'));

function stableId(code: string): string {
  const h=createHash('sha256').update('hcc-brain-phase3:vocabulary:'+code).digest('hex');
  return h.slice(0,8)+'-'+h.slice(8,12)+'-8'+h.slice(13,16)+'-a'+h.slice(17,20)+'-'+h.slice(20,32);
}
export const developmentVocabulary = (): KnowledgeBundle => {
  const bundle=emptyBundle(), source_id=stableId('source');
  bundle.knowledge_sources.push({id:source_id,code:'original-phase3-development',title:'Original Phase 3 bilingual development vocabulary',uri:null,license:'Original project-authored development examples; no external dataset',verification_status:'unreviewed',notes:'No clinical review, medical source validation, or approval. Lexical examples only; development and matching tests only.'});
  for(const [code,name_en,name_bn,bl,enVariant,blVariant,body_system] of entries) {
    const id=stableId('symptom:'+code);
    bundle.symptoms.push({id,code,name_en,name_bn,description_en:'Development vocabulary label: '+name_en+'.',description_bn:'পরীক্ষামূলক শব্দভাণ্ডারের নাম: '+name_bn+'।',category:'lexical-observation',body_system,status:'draft',source_id});
    for(const [locale,expression,kind] of [['en',name_en,'canonical'],['bn',name_bn,'canonical'],['banglish',bl,'transliteration'],['en',enVariant,'synonym'],['banglish',blVariant,'spelling']] as const) {
      bundle.aliases.push({id:stableId('alias:'+code+':'+locale+':'+kind),symptom_id:id,locale,expression,normalized_expression:expression.normalize('NFC').trim().replace(/\s+/gu,' ').toLowerCase(),kind,source_id});
    }
  }
  return bundle;
};
