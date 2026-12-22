import { z } from "zod";
import type { KnowledgeSnapshot } from "../contracts/knowledge-provider";
import { developmentTransliterations } from "../language/banglish-processor";
import { editDistance, editSimilarity } from "./fuzzy-matcher";

export interface SearchToken { text:string; start:number;end:number; normalized?:string;language?:string;kind?:string }
export type SearchMethod="exact"|"alias"|"normalized"|"transliteration"|"fuzzy";
export interface SearchEvidence { stage:SearchMethod; dictionaryExpression:string; normalizedExpression:string; dictionaryLocale:string; characterSimilarity:number; tokenOverlap:number; phraseCompleteness:number; languageCompatibility:"compatible"|"unknown"; editDistance?:number; contextCompatibility:"not-evaluated" }
export interface SearchCandidate { symptomId:string;canonicalName:string;matchMethod:SearchMethod;textSimilarityScore:number;evidence:SearchEvidence }
export interface SearchMention extends SearchCandidate {start:number;end:number;originalExpression:string;ambiguity:boolean;candidates:readonly SearchCandidate[]}
export interface SearchRejection {start:number;end:number;reason:"metalinguistic"|"overlap"|"below-threshold"|"short-restriction"|"candidate-limit"|"input-limit"|"budget"|"invalid-offset"; candidateId?:string}
export interface SearchReport {mentions:readonly SearchMention[]; rejected:readonly SearchRejection[];candidateLimitExceeded:boolean;budgetExceeded:boolean;indexVersion:string;comparisons:number}
export const multilingualSearchConfigSchema=z.object({
 fuzzy:z.boolean().default(true),
 fuzzyThreshold:z.number().min(.70).max(1).default(.78),
 shortFuzzyThreshold:z.number().min(.75).max(1).default(.75),
 languageThresholds:z.object({en:z.number().min(.75).max(1).optional(),bn:z.number().min(.75).max(1).optional(),banglish:z.number().min(.75).max(1).optional(),mixed:z.number().min(.75).max(1).optional()}).strict().default({}),
 minFuzzyChars:z.number().int().min(4).max(20).default(4),
 maxEdits:z.number().int().min(1).max(2).default(2),
 minCompactChars:z.number().int().min(5).max(30).default(5),
 maxPhraseTokens:z.number().int().min(1).max(8).default(6),
 maxCandidates:z.number().int().min(2).max(12).default(5),
 maxMentions:z.number().int().min(1).max(50).default(20),
 ambiguityGap:z.number().min(.02).max(.20).default(.05),
 maxComparisons:z.number().int().min(100).max(50000).default(15000),
 maxInputLength:z.number().int().min(20).max(3000).default(1200),
 maxTokens:z.number().int().min(5).max(250).default(128),
 timeoutMs:z.number().int().min(10).max(2000).default(250),
 exactPriority:z.number().int().min(4).max(9).default(5),
 aliasPriority:z.number().int().min(3).max(8).default(4),
 transliterations:z.array(z.object({expression:z.string().min(1).max(120),targetExpression:z.string().min(1).max(120),symptomId:z.string().min(1).max(80).optional()}).strict()).max(100).default([...developmentTransliterations])
}).strict().refine(x=>x.exactPriority>x.aliasPriority,"Canonical priority must exceed alias priority");
export type MultilingualSearchConfig=z.output<typeof multilingualSearchConfigSchema>;

const normalize=(s:string)=>s.normalize("NFC").toLowerCase().replace(/\s+/gu," ").trim();
// Phase 8: bounded exact lexical alternatives from a separate 30-case tuning set.
const lexicalVariants:Readonly<Record<string,string>>=Object.freeze({
 "coughed":"cough","coughs":"cough","sneezed":"sneezing","vomited":"vomiting","vomits":"vomiting",
 "মাথায় ব্যথা":"মাথাব্যথা","মাথায় ব্যথা":"মাথাব্যথা","কাশিটা":"কাশি","কাশিতে":"কাশি","জ্বরটা":"জ্বর",
 "kaashii":"kashi","mathaye betha":"matha betha","jwar":"jor"
});
const languageDiscussion=(s:string)=>(
 /\b(?:spell|define|translate)\b[^.!?]{0,100}\b(?:word|phrase|term|expression)\b/iu.test(s)||
 /\b(?:word|phrase|term|expression)\b[^.!?]{0,100}\b(?:meaning|spelling|definition)\b/iu.test(s)||
 /\b(?:article|story|poem|rhyme|magazine|title)\b[^.!?]{0,100}\b(?:named|titled|word|phrase)\b/iu.test(s)||
 /(?:শব্দের|শব্দটি|শব্দটা)\s*(?:অর্থ|বানান|উচ্চারণ)|\bshobder\s+(?:meaning|spelling)\b/iu.test(s)
)&&!/\b(?:i have|i feel|i am having|i am feeling|my [a-z ]{1,30} (?:hurts|aches))\b|(?:আমার|amar)\s+[^।.!?]{1,60}(?:হচ্ছে|আছে|লাগছে|hocche|ache|lage)/iu.test(s);

const chars=(s:string)=>Array.from(s).length;
const words=(s:string)=>s.split(" ");
const compact=(s:string)=>s.replace(/ /g,"");
const script=(s:string)=>/\p{Script=Bengali}/u.test(s)? /\p{Script=Latin}/u.test(s)?"mixed":"bn":/\p{Script=Latin}/u.test(s)?"latin":"unknown";
// Ordinary connectives and numerals must not become approximate symptoms.
const stop=new Set("a an the and or but not no never with without for from in on is am are was were be had has have my your his her our their it this that those these about after before now ago last sometimes often very get got can will should may maybe please just than then ever every over even cover feverishless amar ami amarer apnar tomar tumi se tar ache ase hoise hocche chilo nai nei na ar ebong kintu age ekhon din mash bochor ghonta khub onek ektu beshi majhe kal আজ আগে নেই নাই না এবং কিন্তু আমার আমি তার এখন হচ্ছে ছিল দিন খুব অনেক অল্প".split(" "));
const neutralWord=(x:string)=>stop.has(x)||!/[\p{L}]/u.test(x);
type Entry={id:string;name:string;expression:string;normalized:string;locale:string;canonical:boolean;wordCount:number;script:string};
type Index={key:string;exact:Map<string,Entry[]>;compact:Map<string,Entry[]>;fuzzy:Map<string,Entry[]>};
const push=(m:Map<string,Entry[]>,k:string,v:Entry)=>{const old=m.get(k);if(old)old.push(v);else m.set(k,[v]);};
const fuzzyKey=(wc:number,s:string,length=chars(s))=>wc+"|"+script(s)+"|"+Array.from(s)[0]+"|"+length;
function buildIndex(k:KnowledgeSnapshot):Index {
 const key=k.version.id+":"+k.version.contentHash;
 const exact=new Map<string,Entry[]>(),compactMap=new Map<string,Entry[]>(),fuzzy=new Map<string,Entry[]>();
 const symptoms=new Map(k.symptoms.map(s=>[s.id,s]));
 const seen=new Set<string>();
 const add=(e:Entry)=>{
  const sig=e.id+"|"+e.locale+"|"+e.normalized;
  if(seen.has(sig)||!e.normalized||!/^[\p{L}\p{M}\p{N} ]+$/u.test(e.normalized))return;
  seen.add(sig);push(exact,e.normalized,e);push(compactMap,compact(e.normalized),e);push(fuzzy,fuzzyKey(e.wordCount,e.normalized),e);
 };
 for(const s of k.symptoms){const n=normalize(s.expression);add({id:s.id,name:s.canonicalName,expression:s.expression,normalized:n,locale:s.locale,canonical:true,wordCount:words(n).length,script:script(n)});}
 for(const a of k.aliases){const s=symptoms.get(a.symptomId);if(!s)continue;const n=normalize(a.expression);add({id:s.id,name:s.canonicalName,expression:a.expression,normalized:n,locale:a.locale,canonical:false,wordCount:words(n).length,script:script(n)});}
 return {key,exact,compact:compactMap,fuzzy};
}
const scorePriority=(m:SearchMethod,c:MultilingualSearchConfig)=>({exact:c.exactPriority,alias:c.aliasPriority,normalized:2.9,transliteration:2.8,fuzzy:1}[m]);
function candidate(e:Entry,method:SearchMethod,query:string,score=1,distance?:number):SearchCandidate {
 const q=words(query),d=words(e.normalized), overlap=q.filter(w=>d.includes(w)).length/Math.max(q.length,d.length);
 return {symptomId:e.id,canonicalName:e.name,matchMethod:method,textSimilarityScore:score,evidence:{stage:method,dictionaryExpression:e.expression,normalizedExpression:query,dictionaryLocale:e.locale,characterSimilarity:method==="fuzzy"?score:editSimilarity(query,e.normalized,true),tokenOverlap:overlap,phraseCompleteness:Math.min(q.length,d.length)/Math.max(q.length,d.length),languageCompatibility:script(query)===e.script?"compatible":"unknown",contextCompatibility:"not-evaluated",...(distance===undefined?{}:{editDistance:distance})}};
}
type Span={start:number;end:number;startToken:number;endToken:number;raw:string;q:string;wordCount:number};
export class MultilingualSearchEngine {
 readonly config:MultilingualSearchConfig;
 private index?:Index;
 constructor(config: z.input<typeof multilingualSearchConfigSchema> = {},private readonly extraFuzzyFloor?:ReadonlyMap<string,number>){this.config=multilingualSearchConfigSchema.parse(config);}
 search(originalText:string,tokens:readonly SearchToken[],knowledge:KnowledgeSnapshot,signal:AbortSignal):SearchReport {
  signal.throwIfAborted();const c=this.config;
  // Version+projection digest cache: never reuse across a different published version.
  const indexVersion=knowledge.version.id+":"+knowledge.version.contentHash;
  let comparisons=0,budgetExceeded=false,candidateLimitExceeded=false;
  const mentions:SearchMention[]=[],rejected:SearchRejection[]=[];
  const report=():SearchReport=>({mentions,rejected,candidateLimitExceeded,budgetExceeded,indexVersion,comparisons});
  if(originalText.length>c.maxInputLength||tokens.length>c.maxTokens){rejected.push({start:0,end:originalText.length,reason:"input-limit"});return report();}
  if(tokens.some((t,i)=>t.start<0||t.end<=t.start||t.end>originalText.length||(i>0&&t.start<tokens[i-1].end)||originalText.slice(t.start,t.end)!==t.text)){rejected.push({start:0,end:originalText.length,reason:"invalid-offset"});return report();}
  if(languageDiscussion(originalText)){rejected.push({start:0,end:originalText.length,reason:"metalinguistic"});return report();}
  const deadline=performance.now()+c.timeoutMs;
  if(this.index?.key!==indexVersion)this.index=buildIndex(knowledge);
  const idx=this.index;
  const spans:Span[]=[];
  const isWord=(t:SearchToken)=>t.kind!=="punctuation"&&/^[\p{L}\p{M}]+$/u.test(t.normalized??t.text);
  for(let i=0;i<tokens.length;i++){
   if(!isWord(tokens[i]))continue;
   const terms:string[]=[];
   for(let j=i;j<Math.min(tokens.length,i+c.maxPhraseTokens);j++){
    if(!isWord(tokens[j])||(j>i&&!/^\s*$/u.test(originalText.slice(tokens[j-1].end,tokens[j].start))))break;
    terms.push(normalize(tokens[j].normalized??tokens[j].text));const start=tokens[i].start,end=tokens[j].end;
    spans.push({start,end,startToken:i,endToken:j,raw:originalText.slice(start,end),q:terms.join(" "),wordCount:terms.length});
   }
  }
  // Complete spans before subphrases; no overlap or punctuation crossing.
  spans.sort((a,b)=>b.wordCount-a.wordCount||(b.end-b.start)-(a.end-a.start)||a.start-b.start);
  const occupied=new Set<number>();
  const overlaps=(s:Span)=>{for(let i=s.startToken;i<=s.endToken;i++)if(occupied.has(i))return true;return false;};
  const select=(s:Span,list:SearchCandidate[])=>{
   const unique=new Map<string,SearchCandidate>();
   for(const item of list.sort((a,b)=>b.textSimilarityScore-a.textSimilarityScore||scorePriority(b.matchMethod,c)-scorePriority(a.matchMethod,c)||a.symptomId.localeCompare(b.symptomId)))if(!unique.has(item.symptomId))unique.set(item.symptomId,item);
   const ranked=[...unique.values()];
   if(!ranked.length)return;
   const top=ranked[0];const alternatives=ranked.filter(x=>top.textSimilarityScore-x.textSimilarityScore<=c.ambiguityGap);
   if(alternatives.length>c.maxCandidates){candidateLimitExceeded=true;rejected.push({start:s.start,end:s.end,reason:"candidate-limit"});}
   if(mentions.length>=c.maxMentions){candidateLimitExceeded=true;return;}
   for(let i=s.startToken;i<=s.endToken;i++)occupied.add(i);
   mentions.push({...top,start:s.start,end:s.end,originalExpression:s.raw,ambiguity:alternatives.length>1,candidates:ranked.slice(0,c.maxCandidates)});
  };
  const expired=()=>{signal.throwIfAborted();if(performance.now()>deadline||comparisons>=c.maxComparisons){budgetExceeded=true;return true;}return false;};
  // One exact pass protects both canonical and alias conflicts, regardless of canonical precedence.
  for(const s of spans){
   if(expired())break;if(overlaps(s))continue;
   const hits=idx.exact.get(s.q);
   if(hits?.length)select(s,hits.map(e=>candidate(e,e.canonical?"exact":"alias",s.q)));
  }
  // A limited, explicit inflection must resolve to an exact indexed lexical label.
  for(const s of spans){
   if(expired())break;if(overlaps(s))continue;
   const target=lexicalVariants[s.q];
   const hits=target?idx.exact.get(normalize(target)):undefined;
   if(hits?.length)select(s,hits.map(e=>candidate(e,"normalized",s.q)));
  }
  // Compact spelling only when the entire whitespace-stripped phrase is identical.
  for(const s of spans){
   if(expired())break;if(overlaps(s)||chars(compact(s.q))<c.minCompactChars)continue;
   const hits=idx.compact.get(compact(s.q));
   if(hits?.length){select(s,hits.map(e=>candidate(e,"normalized",s.q)));continue;}
   // Controlled Latin elongation only: >=3 repeated letters may collapse to one or two,
   // and only an exact dictionary lookup may support the result.
   if(script(s.q)==="latin"&&/([a-z])\1{2,}/u.test(s.q)){
    const options=[s.q.replace(/([a-z])\1{2,}/gu,"$1"),s.q.replace(/([a-z])\1{2,}/gu,"$1$1")];
    const found=options.flatMap(x=>idx.exact.get(x)??[]);if(found.length)select(s,found.map(e=>candidate(e,"normalized",s.q)));
   }
  }
  // Explicit (editable) lexical variants, targeting exact dictionary entries only.
  for(const s of spans){
   if(expired())break;if(overlaps(s))continue;
   const matches:SearchCandidate[]=[];
   for(const r of c.transliterations){if(normalize(r.expression)!==s.q)continue;
    for(const e of idx.exact.get(normalize(r.targetExpression))??[])if(e.locale==="banglish"&&(!r.symptomId||r.symptomId===e.id))matches.push(candidate(e,"transliteration",s.q));
   }
   if(matches.length)select(s,matches);
  }
  if(c.fuzzy&&!budgetExceeded)for(const s of spans){
   if(expired())break;if(overlaps(s))continue;
   const length=chars(s.q);if(length<c.minFuzzyChars||words(s.q).some(neutralWord)||script(s.q)==="unknown")continue;
   const list:SearchCandidate[]=[];
   const eligible:Entry[]=[];
   for(let l=Math.max(1,length-c.maxEdits);l<=length+c.maxEdits;l++)eligible.push(...(idx.fuzzy.get(fuzzyKey(s.wordCount,s.q,l))??[]));
   for(const e of eligible){
    if(expired())break;const targetLength=chars(e.normalized);
    if(Math.abs(length-targetLength)>c.maxEdits||targetLength<5)continue;
    const short=Math.min(length,targetLength)<=6;
    if(short&&Array.from(s.q).slice(0,2).join("")!==Array.from(e.normalized).slice(0,2).join(""))continue;
    const q=words(s.q),d=words(e.normalized);
    if(q.length>1&&q.filter((word,i)=>word!==d[i]).length>1)continue;
    comparisons++;const distance=editDistance(s.q,e.normalized,true);const score=1-distance/Math.max(length,targetLength);
    const threshold=Math.max(short?c.shortFuzzyThreshold:c.fuzzyThreshold,c.languageThresholds[e.locale as keyof typeof c.languageThresholds]??0,this.extraFuzzyFloor?.get(e.id)??0);
    if(distance===0||distance>(short?1:c.maxEdits)||score<threshold){if(rejected.length<50)rejected.push({start:s.start,end:s.end,reason:"below-threshold",candidateId:e.id});continue;}
    list.push(candidate(e,"fuzzy",s.q,score,distance));
   }
   // A timed-out partial fuzzy ranking is not reliable.
   if(!budgetExceeded&&list.length)select(s,list);
  }
  if(budgetExceeded)rejected.push({start:0,end:originalText.length,reason:"budget"});
  mentions.sort((a,b)=>a.start-b.start);
  return report();
 }
}

