import type { KnowledgeSnapshot } from "../contracts/knowledge-provider";
import type { LanguageHint, NormalizedMultilingual, TextToken } from "./normalizer";
import { normalizeMultilingual } from "./normalizer";

/** Linguistic evidence only. Latin scripts are not automatically English. */
const EN = new Set("i my me we our he she his her they their you your am is are was were have has had feel feeling feels no not never without now yesterday today tomorrow since for ago days day hours hour minutes minute seconds second weeks week months month year years sometimes before after currently previous previously but and or then also if about what which where when how can could find search doctor hospital medicine appointment caregiver ambulance information hello hi help please book need very mild severe moderate pain body head father mother sister brother child son daughter friend the a an in on with from just do does did it this that last longer more only much again time".split(" "));
const BL = new Set("ami amar amr amake amader tumi apni tomar or tar tarar baba babar ma mayer bon boner bhai bhaier chele meye baccha ache achhe ase asche hoise hoiche hoy hocche hocchey hoche hoye chilo silo age ekhon aj kal gotokal dhore din ghonta minute shoptaho soptaho mash bochor ar aar ebong kintu nai nei na ektu onek khub beshi majhe majhe kokhono kemon kothay kivabe ki keno chai khuje dekhao dorkar doctor daktar oshudh haspatal".split(" "));
export type LanguageObservation4 = {
  language: LanguageHint;
  uncertain: boolean;
  evidence: Readonly<Record<LanguageHint,number>>;
  tokens: readonly TextToken[];
};
const lexCache = new WeakMap<KnowledgeSnapshot, Record<"en"|"banglish",Set<string>>>();
function lexicalEvidence(knowledge: KnowledgeSnapshot) {
  const cached=lexCache.get(knowledge); if(cached) return cached;
  const lex: Record<"en"|"banglish",Set<string>> = {en:new Set(EN),banglish:new Set(BL)};
  for (const a of [...knowledge.symptoms,...knowledge.aliases]) {
    if(a.locale !== "en" && a.locale !== "banglish") continue;
    for(const t of normalizeMultilingual(a.expression).tokens) if(t.kind==="word") lex[a.locale].add(t.normalized);
  }
  lexCache.set(knowledge,lex); return lex;
}
export function detectMultilingual(input: NormalizedMultilingual, knowledge: KnowledgeSnapshot): LanguageObservation4 {
  const lex=lexicalEvidence(knowledge);
  const counts: Record<LanguageHint,number> = {en:0,bn:0,banglish:0,mixed:0,unknown:0};
  const tokens = input.tokens.map(t => {
    let language: LanguageHint = "unknown";
    if(t.kind==="word"){
      if(t.script==="bengali") language="bn";
      else if(t.script==="mixed") language="mixed";
      else if(t.script==="latin"){
        const en=lex.en.has(t.normalized), bl=lex.banglish.has(t.normalized);
        if(en!==bl) language=en?"en":"banglish";
      }
      counts[language]++;
    }
    return {...t,language};
  });
  const n = counts.en+counts.banglish+counts.bn+counts.mixed;
  let language:LanguageHint="unknown";
  if(counts.mixed || (counts.bn>0 && counts.en+counts.banglish>0) || (counts.en>0 && counts.banglish>0)) language="mixed";
  else if(counts.bn) language="bn";
  else if(counts.en) language="en";
  else if(counts.banglish) language="banglish";
  // An isolated lexical cue is only a hint; unknown Latin/foreign script remains uncertain.
  return {language,uncertain:n===0 || counts.unknown>n || language==="mixed",evidence:counts,tokens};
}
