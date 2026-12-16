import type { ConversationLanguage } from "./clinical-reasoning";

const symptomAliases = [
  ["fever", "fever", "feaver|fevr|fiver|jor|jwr|jore|জ্বর|জর"],
  ["headache", "headache", "head ache|hedache|headach|matha betha|matha beta|matha byatha|mathabetha|মাথা ব্যথা|মাথাব্যথা"],
  ["dizziness", "dizziness", "dizzy|dizzyness|matha ghora|matha ghurtese|matha ghurtesey|matha ghurche|matha ghuray|মাথা ঘোরে|মাথা ঘুরছে|মাথা ঘোরা"],
  ["nausea", "nausea", "nauseous|bomi bomi|bomi bomi bhab|বমি বমি ভাব|বমি বমি"],
  ["vomiting", "vomiting", "vomit|bomi|বমি"],
  ["cough", "cough", "kashi|kasi|কাশি"],
  ["sore_throat", "sore throat", "sorethroat|sore throt|gola betha|gola beta|golabetha|গলা ব্যথা|গলাব্যথা"],
  ["nasal_congestion", "blocked nose", "stuffy nose|nak bondho|nak bondo|নাক বন্ধ"],
  ["runny_nose", "runny nose", "nak diye pani|নাক দিয়ে পানি|নাক দিয়ে পানি"],
  ["abdominal_pain", "abdominal pain", "stomach pain|stomach ache|pet betha|pet beta|pet byatha|petbetha|পেট ব্যথা|পেটে ব্যথা|পেটব্যথা"],
  ["diarrhea", "diarrhea", "diarrhoea|loose stool|patla paykhana|patla paikhana|পাতলা পায়খানা|পাতলা পায়খানা"],
  ["constipation", "constipation", "koshthokathinno|কোষ্ঠকাঠিন্য"],
  ["chest_pain", "chest pain", "buk betha|buke betha|buk beta|buk byatha|bukbetha|বুকে ব্যথা|বুক ব্যথা"],
  ["breathing_difficulty", "difficulty breathing", "shortness of breath|breathing difficulty|shash kosto|shash koshto|shashkosto|shashkoshto|sas kosto|dom nite koshto|dom nite kosto|শ্বাসকষ্ট|শ্বাস নিতে কষ্ট"],
  ["palpitations", "palpitations", "heart racing|racing heartbeat|buk dhorfor|buk dhor phor|বুক ধড়ফড়|বুক ধড়ফড়"],
  ["general_weakness", "weakness", "durbolota|durbol lagche|দুর্বল লাগছে|দুর্বলতা"],
  ["back_pain", "back pain", "pith betha|pithe betha|komor betha|পিঠে ব্যথা|কোমর ব্যথা"],
  ["rash", "rash", "skin rash|র‍্যাশ|র্যাশ"],
  ["skin_itching", "itching", "chulkani|চুলকানি"],
  ["urinary_burning", "burning urination", "prosab e jala|prosabe jala|প্রস্রাবে জ্বালা"],
] as const;

type Alias = { code: string; canonical: string; phrase: string };
const aliases: Alias[] = symptomAliases.flatMap(([code, canonical, variants]) =>
  [canonical, ...variants.split("|")].map(phrase => ({ code, canonical, phrase })),
).sort((a, b) => b.phrase.length - a.phrase.length);

const escapeRegex = (value: string) => value.replace(/[.*+?^$()|[\]\\{}]/g, "\\$&");
const boundary = (phrase: string) =>
  new RegExp("(?<![\\p{L}\\p{M}\\p{N}])" + escapeRegex(phrase) + "(?![\\p{L}\\p{M}\\p{N}])", "giu");
const aliasByPhrase = new Map(aliases.map(alias => [alias.phrase, alias]));
const phrasePattern = new RegExp("(?<![\\p{L}\\p{M}\\p{N}])(?:" + aliases.map(alias => escapeRegex(alias.phrase)).join("|") + ")(?![\\p{L}\\p{M}\\p{N}])", "giu");

const fuzzyWords = ["fever", "headache", "dizziness", "nausea", "vomiting", "cough", "diarrhea", "constipation", "palpitations", "itching", "weakness"];
const commonWords = new Set(["never", "cover", "lever", "sever", "feverish", "lover", "power", "rough", "tough", "though", "thought", "coach", "couch"]);
function oneEditAway(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1 || a[0] !== b[0]) return false;
  if (a.length > b.length) return oneEditAway(b, a);
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length === b.length) i++;
    j++;
  }
  return edits + (b.length - j) === 1;
}

export function normalizeConversationalText(value: string) {
  const cleaned = value.normalize("NFC").toLowerCase()
    .replace(/[\u200B\uFEFF]/g, "")
    .replace(/[’‘]/g, "'")
    .replace(/[০-৯]/g, digit => String("০১২৩৪৫৬৭৮৯".indexOf(digit)))
    .replace(/(?<=[a-z])[09](?=[a-z])/g, "o")
    .replace(/\s+/g, " ").trim();
  const exact = cleaned.replace(phrasePattern, phrase => aliasByPhrase.get(phrase.toLowerCase())?.canonical || phrase);
  return exact.replace(/\b[a-z]{5,}\b/g, word => {
    if (commonWords.has(word) || fuzzyWords.includes(word)) return word;
    const matches = fuzzyWords.filter(candidate => oneEditAway(word, candidate));
    return matches.length === 1 ? matches[0] : word;
  });
}

export function recognizeKnownSymptoms(value: string) {
  const normalized = normalizeConversationalText(value);
  return symptomAliases.flatMap(([code, canonical]) =>
    boundary(canonical).test(normalized) ? [{ code, alias: canonical }] : [],
  );
}

export function detectLanguage(value: string): ConversationLanguage {
  if (/[\u0980-\u09FF]/.test(value)) return "bn";
  if (/\b(?:amar|ami|amr|jor|jwr|betha|beta|matha|ghurtese|ghurche|kashi|bomi|gola|buk|pet|shash|dom|koshto|kosto|dhorfor|nak|paykhana|durbolota|chulkani|hocche|hoitese|kortese|lagtese|lagche|nai|nei|ache|hya|ji|na|din|ghonta|theke|ki korbo|kon doctor)\b/i.test(value)) return "banglish";
  return "en";
}
