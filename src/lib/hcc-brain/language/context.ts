/** Linguistic annotation only; no diagnosis, triage, medical severity or patient record access. */
export interface MentionInput {
  start: number; end: number; originalExpression: string; canonicalName: string; id?: string; code?: string;
}
export type Assertion = "present" | "negated" | "unknown";
export type Temporal = "current" | "previous" | "resolved" | "recurring" | "hypothetical" | "unknown";
export type Subject = "self" | "father" | "mother" | "sister" | "brother" | "other" | "multiple" | "unknown";
export type Intent = "symptom_description" | "doctor_search" | "hospital_search" | "medicine_information_search" |
  "appointment_request" | "caregiver_search" | "ambulance_information" |
  "general_healthcare_information" | "greeting" | "unknown";
export interface LinguisticDuration {
  kind: "exact" | "approximate" | "relative";
  value?: number;
  unit?: "seconds" | "minutes" | "hours" | "days" | "weeks" | "months" | "years";
  originalExpression: string;
}
export interface ContextEvidence {
  kind: "negation" | "affirmation" | "temporal" | "duration" | "intensity" | "subject" | "uncertainty" | "connective";
  expression: string;
  start: number; end: number;
}
export interface RecognizedMentionContext {
  assertion: Assertion; temporal: Temporal; duration?: LinguisticDuration; intensity?: string;
  subject: Subject; evidence: ContextEvidence[]; uncertain: boolean;
  currentAssertion?: Assertion;
  transitions?: { assertion: Assertion; temporal: Temporal; evidence: ContextEvidence[] }[];
}
export interface ContextRecognition<T extends MentionInput> {
  mentions: Array<T & RecognizedMentionContext>;
  subject: Subject; intents: Intent[]; uncertainty: boolean;
}
type Span = { text: string; start: number; end: number };
const cue = (pattern: string) => new RegExp("(?<![\\p{L}\\p{M}\\p{N}])(?:" + pattern + ")(?![\\p{L}\\p{M}\\p{N}])", "giu");
const conjunction = cue("but|however|although|yet|whereas|and|or|nor|except|then|kintu|tobe|tobu|ar|ebong|othoba|tarpor|কিন্তু|তবে|তবু|আর|এবং|অথবা|তারপর");
const hardBoundary = /[.!?।;\n]+/gu;
const prefixNegative = cue("do not have|does not have|did not have|don['’]t have|doesn['’]t have|didn['’]t have|haven['’]t been|hasn['’]t been|haven['’]t had|hasn['’]t had|haven['’]t|hasn['’]t|isn['’]t|aren['’]t|wasn['’]t|weren['’]t|no longer|no|not|never|without|neither|nor|নেই|নাই|না|nai|nei|na");
const suffixNegative = cue("নেই|নাই|হচ্ছে না|হয়নি|হয়নি|ছিল না|নয়|নয়|না|nai|nei|hocche na|hochhe na|hoy nai|hoi nai|chilo na|chilona|hoyni|na|not present|not anymore|not now|no longer|never|isn['’]t present|aren['’]t present");
const affirmative = cue("have|has|am having|having|had|ache|ase|achhe|hocche|hochhe|hoise|hoiche|asche|হচ্ছে|আছে|হয়েছে|হয়েছে|ছিল");
const past = cue("previously|before|yesterday|last night|used to|had|earlier|ago|age|aage|chilo|goto rate|gotokal rate|ছিল|আগে|গতকাল|গত রাতে|পূর্বে|ager din");
const current = cue("now|currently|today|right now|still|ekhon|akhon|ekhono|aj|aaj|এখন|এখনও|এখনো|আজ|বর্তমানে");
const resolved = cue("no longer|not anymore|went away|gone|resolved|recovered|shere geche|sere geche|chole geche|সেরে গেছে|চলে গেছে|আর নেই|আর নাই");
const recurring = cue("sometimes|occasionally|often|keeps coming back|recurrent|on and off|every day|every morning|majhe majhe|majhemoddhe|bar bar|protidin|মাঝে মাঝে|মাঝেমধ্যে|বারবার|প্রতিদিন|প্রতি সকালে");
const hypothetical = cue("if|suppose|imagine|what if|would|could|might|jodi|যদি|ধরো|হলে");
const unsure = cue("maybe|perhaps|not sure|unsure|possibly|might|mone hoy|mone hoi|hoito|hoyto|মনে হয়|মনে হয়|হয়তো|হয়তো|বুঝতে পারছি না");
const intensityCue = cue("very severe|very mild|quite severe|slightly|a little|a bit|very|mild|moderate|severe|extreme|intense|extremely|ektu|olpo|alpo|onek|khub beshi|khub|beshi|অল্প|একটু|অনেক|খুব বেশি|খুব|বেশি|তীব্র|মৃদু");
const SUBJECT_PATTERNS: [Subject, string][] = [
  ["multiple", "we both|both of us|we|আমরা দুজন|আমরা|amra dujon|amra|dujoneri|দুজনেরই"],
  ["father", "my father|my dad|father['’]s|father|dad|my baba|amar baba(?:r)?|amar abbu(?:r)?|babar|abbur|আমার বাবার|আমার বাবা|আমার আব্বুর|বাবার|আব্বুর"],
  ["mother", "my mother|my mom|my mum|mother['’]s|mother|mom|mum|amar ma(?:yer)?|amar ammu(?:r)?|mayer|ammur|আমার মায়ের|আমার মায়ের|আমার মা|আমার আম্মুর|মায়ের|মায়ের|আম্মুর"],
  ["sister", "my sister|sister['’]s|sister|amar bon(?:er)?|amar apu(?:r)?|boner|apur|আমার বোনের|আমার বোন|আমার আপুর|বোনের|আপুর"],
  ["brother", "my brother|brother['’]s|brother|amar bhai(?:er)?|amar vai(?:er)?|bhaier|vaier|আমার ভাইয়ের|আমার ভাইয়ের|আমার ভাই|ভাইয়ের|ভাইয়ের"],
  ["other", "my friend|my child|my son|my daughter|my husband|my wife|another person|he|she|they|his|her|their|tar|or|amar bondhu(?:r)?|amar baccha(?:r)?|আমার বন্ধুর|আমার সন্তানের|তার|তাঁর|ওর|সে"],
  ["self", "myself|my|i|me|amar|ami|amr|আমার|আমি"],
];
const subjectCue = SUBJECT_PATTERNS.map(([subject, pattern]) => [subject, cue(pattern)] as const);
const numberWords: Record<string, number> = {
  a: 1,an: 1,one: 1,two: 2,three: 3,four: 4,five: 5,six: 6,seven: 7,eight: 8,nine: 9,ten: 10,eleven: 11,twelve: 12,
  ek: 1,dui: 2,du: 2,tin: 3,char: 4,pach: 5,choy: 6,shat: 7,aat: 8,noy: 9,dosh: 10,
  "এক":1,"দুই":2,"দু":2,"তিন":3,"চার":4,"পাঁচ":5,"ছয়":6,"ছয়":6,"সাত":7,"আট":8,"নয়":9,"নয়":9,"দশ":10,
};
const unitWords: Record<LinguisticDuration["unit"] & string, string> = {
  seconds: "seconds?|secs?|second|sekend|সেকেন্ড|সেকেণ্ড",
  minutes: "minutes?|mins?|minit|মিনিট",
  hours: "hours?|hrs?|ghonta|ghontay|ghanta|ঘণ্টা|ঘন্টা",
  days: "days?|din|din dhore|দিন",
  weeks: "weeks?|shoptaho|soptaho|soptah|সপ্তাহ",
  months: "months?|mash|mas|মাস",
  years: "years?|bochor|bosor|bocor|বছর",
};
const numberPattern = "[0-9০-৯]+(?:[.][0-9০-৯]+)?|" + Object.keys(numberWords).sort((a,b)=>b.length-a.length).join("|");
const durationRe = cue("(?:about|around|approximately|roughly|almost|proy|praye|প্রায়|প্রায়|মোটামুটি)?\\s*(?:" + numberPattern + ")\\s*(?:টি|টা)?\\s*(?:" +
  Object.values(unitWords).join("|") + ")(?:\\s*(?:dhore|dore|theke|আগে|ধরে|থেকে|ago))?");
const durationRangeRe = cue("(?:[0-9০-৯]+)\\s*(?:-|–|to|থেকে)\\s*(?:[0-9০-৯]+)\\s*(?:" + Object.values(unitWords).join("|") + ")");
const relativeRe = cue("since yesterday|since last night|since morning|last month|last week|last year|a few days|few days|several days|some days|kal theke|gotokal theke|sokal theke|গতকাল থেকে|কাল থেকে|সকাল থেকে|গত মাস|গত সপ্তাহ|গত বছর|কয়েক দিন|কয়েক দিন|কিছুদিন|koyek din|kichu din");
const approxRe = cue("about|around|approximately|roughly|almost|proy|praye|প্রায়|প্রায়|মোটামুটি");
const INTENTS: [Intent,string][] = [
  ["doctor_search","doctor|doctors|physician|ডাক্তার|চিকিৎসক|daktar|doctor khujchi"],
  ["hospital_search","hospital|hospitals|clinic|হাসপাতাল|ক্লিনিক|hashpatal|hospital kothay"],
  ["medicine_information_search","medicine|medication|drug|medicines|oshudh|osudh|ঔষধ|ওষুধ|medicine info"],
  ["appointment_request","appointment|book a visit|booking|serial|sirial|অ্যাপয়েন্টমেন্ট|অ্যাপয়েন্টমেন্ট|সিরিয়াল|সিরিয়াল"],
  ["caregiver_search","caregiver|home care|nurse|নার্স|সেবিকা|সেবক|কেয়ারগিভার|কেয়ারগিভার"],
  ["ambulance_information","ambulance|অ্যাম্বুলেন্স|ambulens"],
  ["general_healthcare_information","healthcare|health information|health service|health tips|স্বাস্থ্য|স্বাস্থ্যসেবা|shastho"],
  ["greeting","hello|hi|hey|assalamu alaikum|salam|হ্যালো|আসসালামু আলাইকুম|সালাম"],
];
function spans(source: string, re: RegExp, from=0, to=source.length): Span[] {
  const slice=source.slice(from,to); re.lastIndex=0;
  return Array.from(slice.matchAll(re), m=>({text:m[0],start:from+(m.index??0),end:from+(m.index??0)+m[0].length}));
}
function evidence(kind:ContextEvidence["kind"], s:Span): ContextEvidence {
  return {kind,expression:s.text,start:s.start,end:s.end};
}
function nearestSubject(text:string,start:number,end:number):{subject:Subject;span?:Span} {
  const options=subjectCue.flatMap(([subject,re])=>spans(text,re,start,end).map(span=>({subject,span})));
  options.sort((a,b)=>b.span.end-a.span.end || (b.span.end-b.span.start)-(a.span.end-a.span.start));
  const first=options[0];
  if(first?.subject==="other"&&/^(?:he|she|his|her)$/iu.test(first.span.text)){
    const relation=options.find(o=>["mother","father","brother","sister"].includes(o.subject));
    if(relation)return relation;
  }
  return first ?? {subject:"unknown"};
}
function parseDuration(s:Span):LinguisticDuration {
  const normalized=s.text.toLowerCase().replace(/[০-৯]/g,ch=>String("০১২৩৪৫৬৭৮৯".indexOf(ch))).trim();
  let value:number|undefined;
  const match=normalized.match(new RegExp("(?<![\\p{L}\\p{M}\\p{N}])("+numberPattern+")(?![\\p{L}\\p{M}\\p{N}])","u"));
  if(match){value=numberWords[match[1]]??Number(match[1]);if(!Number.isFinite(value)||value<=0)value=undefined;}
  const unit=(Object.entries(unitWords).find(([,p])=>cue(p).test(normalized))?.[0]) as LinguisticDuration["unit"]|undefined;
  const approximate=spans(normalized,approxRe).length>0;
  if(spans(s.text,durationRangeRe).length>0)return {kind:"approximate",...(unit?{unit}:{}),originalExpression:s.text};
  if(value===undefined||unit===undefined)return {kind:"relative",originalExpression:s.text};
  return {kind:approximate?"approximate":"exact",value,unit,originalExpression:s.text};
}
function durationSpans(text:string,start:number,end:number):Span[]{
  return [...spans(text,durationRangeRe,start,end),...spans(text,durationRe,start,end),...spans(text,relativeRe,start,end)].sort((a,b)=>a.start-b.start).filter((s,i,all)=>!all.slice(0,i).some(prior=>prior.end>s.start));
}
function sameHardClause(source:string,from:number,to:number):boolean { return spans(source,hardBoundary,from,to).length===0; }

/** UTF-16 offsets are retained; matched terms are supplied by an independent lexical search. */
export function recognizeContext<T extends MentionInput>(text:string, input: readonly T[]):ContextRecognition<T> {
  const sorted=[...input].sort((a,b)=>a.start-b.start||b.end-a.end);
  for(const mention of sorted){
    if(!Number.isInteger(mention.start)||!Number.isInteger(mention.end)||mention.start<0||mention.end<=mention.start||mention.end>text.length||text.slice(mention.start,mention.end)!==mention.originalExpression)throw new RangeError("invalid mention offsets");
  }
  const breaks=[...spans(text,conjunction),...spans(text,/[,:，]/gu),...spans(text,hardBoundary)].sort((a,b)=>a.start-b.start);
  const result:Array<T & RecognizedMentionContext>=[];
  let inheritedSubject:Subject="unknown";
  for(let i=0;i<sorted.length;i++){
    const mention=sorted[i];const previous=sorted[i-1];const next=sorted[i+1];
    const priorBreak=breaks.filter(b=>b.end<=mention.start).at(-1);
    const afterBreak=breaks.find(b=>b.start>=mention.end);
    const left=Math.max(priorBreak?.end??0,previous?.end??0);
    const right=Math.min(afterBreak?.start??text.length,next?.start??text.length);
    const evidenceList:ContextEvidence[]=[];
    const before=(re:RegExp)=>spans(text,re,left,mention.start);
    const after=(re:RegExp)=>spans(text,re,mention.end,right);
    const nearby=(re:RegExp)=>[...before(re),...after(re)];
    const add=(kind:ContextEvidence["kind"], entries:Span[])=>entries.forEach(s=>evidenceList.push(evidence(kind,s)));
    const preNeg=before(prefixNegative).filter(n=>!/^not only\b/iu.test(text.slice(n.start,mention.start))),postNeg=after(suffixNegative),positive=nearby(affirmative);
    const priorGap=previous?text.slice(previous.end,mention.start):"";
    // "no A or B" can carry explicit prefix denial; never carry across contrast or ordinary 'and'.
    const listGap=!!previous&&/^(?:\s|,)*(?:(?:and|or|nor|ar|ebong|othoba|আর|এবং|অথবা)(?:\s|,)*)?$/iu.test(priorGap);
    const carryNeg=!!previous&&/^(?:\s|,)*(?:or|nor|অথবা|othoba)(?:\s|,)*$/iu.test(priorGap)&&result[i-1]?.assertion==="negated"&&
      result[i-1].evidence.some(e=>e.kind==="negation"&&e.end<=previous.start);
    const localNeg=[...preNeg,...postNeg];
    add("negation",localNeg);add("affirmation",positive);
    if(carryNeg&&priorBreak)add("connective",[priorBreak]);
    const hist=nearby(past).filter(h=>!(h.text.toLowerCase()==="had"&&/\b(?:i['’]ve|i have|we['’]ve|we have)\s+had$/iu.test(text.slice(left,h.end)))),now=nearby(current),endCues=nearby(resolved),repeat=nearby(recurring),hyp=nearby(hypothetical),doubt=nearby(unsure);
    add("temporal",[...hist,...now,...endCues,...repeat,...hyp]);add("uncertainty",doubt);
    const carryHyp=!!previous&&listGap&&result[i-1]?.temporal==="hypothetical";
    let uncertain=doubt.length>0||hyp.length>0||carryHyp;
    let assertion:Assertion=localNeg.length||carryNeg||endCues.length?"negated":"present";
    let temporal:Temporal="current";
    if(hyp.length||carryHyp){temporal="hypothetical";if(assertion!=="negated")assertion="unknown";}
    else if(endCues.length)temporal="resolved";
    else if(hist.length&&!now.length)temporal="previous";
    else if(repeat.length)temporal="recurring";
    else if(hist.length&&now.length){temporal="unknown";uncertain=true;}
    if(doubt.length&&assertion!=="negated")assertion="unknown";
    // Unclear coordinated scope is never silently upgraded to presence.
    if(listGap && result[i-1]?.assertion==="negated" && !localNeg.length && !carryNeg && !positive.length){
      assertion="unknown";uncertain=true;
      if(priorBreak)add("uncertainty",[priorBreak]);
    }
    if(listGap && postNeg.length && !preNeg.length && result[i-1]?.assertion==="present" &&
       !result[i-1].evidence.some(e=>e.kind==="affirmation")){
      const prior=result[i-1];
      prior.assertion="unknown";prior.uncertain=true;
      prior.evidence.push(...postNeg.map(s=>evidence("uncertainty",s)));
    }
    // Positive auxiliaries preceding a terminal denial ("hocche na") are not contradictory.
    // Distinguish a new direct denial from a genuine conflicting positive cue after denial.
    if(localNeg.some(n=>positive.some(p=>p.start>=n.end))&& !(preNeg.length&&postNeg.length===0)){
      assertion="unknown";uncertain=true;
    }
    const subjectFound=nearestSubject(text,left,mention.start);
    if(subjectFound.span){inheritedSubject=subjectFound.subject;add("subject",[subjectFound.span]);}
    else if(previous&&!sameHardClause(text,previous.end,mention.start))inheritedSubject="unknown";
    else if(i===0&&left>0) inheritedSubject=nearestSubject(text,0,mention.start).subject;
    const subject=subjectFound.span?subjectFound.subject:inheritedSubject;
    const d=durationSpans(text,left,right).filter(s=>s.end<=mention.start||s.start>=mention.end);
    let duration:LinguisticDuration|undefined;
    if(d.length===1){duration=parseDuration(d[0]);add("duration",d);}
    else if(d.length>1){uncertain=true;add("duration",d);}
    const intens=nearby(intensityCue);
    let intensity:string|undefined;
    if(intens.length===1){intensity=intens[0].text;add("intensity",[intens[0]]);}
    else if(intens.length>1){uncertain=true;add("intensity",intens);}
    // Recognize an explicit transition to current absence when no new symptom is mentioned:
    // "আগে মাথা ব্যথা ছিল, এখন নেই।" Keep historical presence separate.
    let currentAssertion:Assertion|undefined;
    let transitions:RecognizedMentionContext["transitions"];
    const directCurrentNow=hist.length>0&&now.some(n=>n.start>=mention.end)&&postNeg.some(n=>now.some(t=>n.start>=t.end));
    if(directCurrentNow){
      temporal="previous";assertion="present";currentAssertion="negated";
      transitions=[{assertion:"negated",temporal:"resolved",evidence:[...now.map(s=>evidence("temporal",s)),...postNeg.map(s=>evidence("negation",s))]}];
      uncertain=doubt.length>0;
    }
    if(!transitions&&temporal==="previous"&&assertion==="present"){
      const tailEnd=Math.min(next?.start??text.length,spans(text,hardBoundary,right,next?.start??text.length)[0]?.start??text.length);
      const tailNow=spans(text,current,right,tailEnd),tailNeg=spans(text,suffixNegative,right,tailEnd),tailResolved=spans(text,resolved,right,tailEnd);
      if((tailNow.length&&tailNeg.length)||tailResolved.length){
        currentAssertion="negated";transitions=[{assertion:"negated",temporal:"resolved",evidence:[...tailNow.map(s=>evidence("temporal",s)),...tailNeg.map(s=>evidence("negation",s)),...tailResolved.map(s=>evidence("temporal",s))]}];
      }
    }
    // An interrogative with no clear affirmative/negative statement remains unknown.
    const terminal=spans(text,hardBoundary,mention.end,next?.start??text.length)[0];
    if(terminal?.text.includes("?")&&!positive.length&&!localNeg.length&&assertion==="present"){
      assertion="unknown";temporal="unknown";uncertain=true;add("uncertainty",[terminal]);
    }
    result.push({...mention,assertion,temporal,subject,evidence:evidenceList.sort((a,b)=>a.start-b.start),uncertain,
      ...(duration?{duration}:{}),...(intensity?{intensity}:{}),...(currentAssertion?{currentAssertion}:{}),...(transitions?{transitions}:{})});
  }
  const subjects=new Set(result.map(m=>m.subject).filter(s=>s!=="unknown"));
  const overallSubject=subjects.size>1||subjects.has("multiple")?"multiple":subjects.size===1?[...subjects][0]:nearestSubject(text,0,text.length).subject;
  const intents:Intent[]=[];
  if(result.length)intents.push("symptom_description");
  for(const [intent,pattern] of INTENTS)if(spans(text,cue(pattern)).length)intents.push(intent);
  if(!intents.length)intents.push("unknown");
  return {mentions:result,subject:overallSubject,intents,uncertainty:result.some(m=>m.uncertain||m.assertion==="unknown")};
}
