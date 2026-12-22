/** Frozen separately authored Phase 8 lexical holdout. No real patient data or clinical labels. */
import type { HeldoutCase } from "./heldout";
import { phase8En } from "./phase8-en";
import { phase8Bn } from "./phase8-bn";
import { phase8Bl } from "./phase8-bl";
import { phase8Supplemental } from "./phase8-supplemental";
import { phase8TuningRaw } from "./phase8-tuning";
type Lang=HeldoutCase["language"];
const expectedCounts={en:150,bn:150,banglish:150,mixed:100,typo:100,negation:75,temporal:75,multiple:50,ambiguity:50,negative:50,subject:50};
function parse(content:string,initialCategory:string,initialLanguage:Lang):HeldoutCase[]{
 let category=initialCategory,language=initialLanguage;
 const cases:HeldoutCase[]=[];
 for(const raw of content.trim().split("\n")){
  const row=raw.trim();if(!row)continue;
  if(row.startsWith("#")){const [c,l]=row.slice(1).split(":");category=c;if(l)language=l as Lang;continue;}
  const pieces=row.split("|");if(pieces.length!==2||!pieces[0]||!pieces[1])throw Error("Malformed holdout row "+row);
  const [annotated,text]=pieces;const [labels,explicitIntent]=annotated.split("@");
  const item:HeldoutCase={id:"pending",language,category,text,expectedMentions:[],intent:explicitIntent??(labels==="-"?"unknown":"symptom_description")};
  if(labels==="!"){item.unknown=true;item.clarification=true;}
  else if(labels.startsWith("?")){item.ambiguityAlternatives=labels.slice(1).split("+").map(c=>[c]);item.clarification=true;}
  else if(labels!=="-"){
    item.expectedMentions=labels.split(";").map(annotation=>{
      const [code,assertion="present",temporal="current",subject="self",duration,intensity,subjectDetail]=annotation.split("~");
      if(!/^[a-z][a-z0-9-]+$/u.test(code)||!["present","absent","uncertain"].includes(assertion)||!["current","historical","resolved","recurring","hypothetical","uncertain"].includes(temporal)||!["self","other","unknown"].includes(subject))throw Error("Invalid heldout label "+annotation);
      const m:HeldoutCase["expectedMentions"][number]={code,assertion:assertion as HeldoutCase["expectedMentions"][number]["assertion"],temporal:temporal as HeldoutCase["expectedMentions"][number]["temporal"],subject:subject as HeldoutCase["expectedMentions"][number]["subject"]};
      if(duration&&duration!=="_"){
       const [digits,unit]=duration.split(":");const value=Number(digits.replace(/[০-৯]/gu,c=>String("০১২৩৪৫৬৭৮৯".indexOf(c))));
       if(!Number.isFinite(value)||value<=0||!["second","minute","hour","day","week","month","year"].includes(unit))throw Error("Invalid duration label "+duration);
       m.duration={value,unit:unit as NonNullable<typeof m.duration>["unit"]};
      }
      if(intensity&&intensity!=="_")m.intensity=intensity;if(subjectDetail&&subjectDetail!=="_")m.subjectDetail=subjectDetail;
      return m;
    });
  }
  cases.push(item);
 }
 return cases;
}
function freeze(cases:HeldoutCase[],prefix:string){
 const seen=new Set<string>();return Object.freeze(cases.map((c,i)=>{
  const canonical=c.text.normalize("NFC").replace(/\s+/gu," ").toLowerCase().trim();
  if(seen.has(canonical))throw Error("Duplicate "+c.text);seen.add(canonical);
  return Object.freeze({...c,id:prefix+"-"+String(i+1).padStart(4,"0")});
 }));
}
export const phase8Heldout=freeze([...parse(phase8En,"en","en"),...parse(phase8Bn,"bn","bn"),...parse(phase8Bl,"banglish","banglish"),...parse(phase8Supplemental,"mixed","mixed")],"phase8-heldout");
export const phase8Tuning=freeze(parse(phase8TuningRaw,"tuning","en"),"phase8-tuning");
const counts:Record<string,number>={};for(const item of phase8Heldout)counts[item.category]=(counts[item.category]??0)+1;
for(const [stratum,n] of Object.entries(expectedCounts))if(counts[stratum]!==n)throw Error("Stratum "+stratum+" expected "+n+" got "+counts[stratum]);
if(phase8Heldout.length!==1000)throw Error("Holdout count mismatch");
const norm=(s:string)=>s.normalize("NFC").trim().replace(/\s+/gu," ").toLowerCase();
const seen=new Set(phase8Heldout.map(x=>norm(x.text)));if(phase8Tuning.some(x=>seen.has(norm(x.text))))throw Error("Holdout/tuning leakage");
export const phase8StratumCounts=Object.freeze(counts);

