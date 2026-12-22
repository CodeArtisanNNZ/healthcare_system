import type { HeldoutCase } from "../datasets/heldout";
import type { DevelopmentAnalysis } from "../../language/development-analyzer";

type Raw = {
  cases:number; tp:number; fp:number; fn:number; expected:number; top1:number; top3:number;
  negationCorrect:number; negationTotal:number; matchedContextTotal:number; temporalCorrect:number; temporalTotal:number;
  durationCorrect:number; durationTotal:number; matchedDurationTotal:number; subjectCorrect:number; subjectTotal:number;
  negativeCases:number; falsePositiveCases:number; positiveCases:number; falseNegativeCases:number;
  clarifications:number; clarificationCorrect:number; clarificationTotal:number; unknownCorrect:number; unknownTotal:number;
  ambiguousCorrect:number; ambiguousTotal:number; languageCorrect:number; times:number[];
};
const empty=():Raw=>({cases:0,tp:0,fp:0,fn:0,expected:0,top1:0,top3:0,negationCorrect:0,negationTotal:0,matchedContextTotal:0,temporalCorrect:0,temporalTotal:0,durationCorrect:0,durationTotal:0,matchedDurationTotal:0,subjectCorrect:0,subjectTotal:0,negativeCases:0,falsePositiveCases:0,positiveCases:0,falseNegativeCases:0,clarifications:0,clarificationCorrect:0,clarificationTotal:0,unknownCorrect:0,unknownTotal:0,ambiguousCorrect:0,ambiguousTotal:0,languageCorrect:0,times:[]});
const ratio=(a:number,b:number)=>b===0?null:a/b;
function summarize(r:Raw){
  const p=ratio(r.tp,r.tp+r.fp),rec=ratio(r.tp,r.tp+r.fn);
  const sorted=[...r.times].sort((a,b)=>a-b);
  return {...r,times:undefined,precision:p,recall:rec,f1:p===null||rec===null||p+rec===0?null:2*p*rec/(p+rec),
    top1Accuracy:ratio(r.top1,r.expected),top3Accuracy:ratio(r.top3,r.expected),
    negationAccuracy:ratio(r.negationCorrect,r.negationTotal),temporalAccuracy:ratio(r.temporalCorrect,r.temporalTotal),
    durationAccuracy:ratio(r.durationCorrect,r.durationTotal),subjectAccuracy:ratio(r.subjectCorrect,r.subjectTotal),
    conditionalNegationAccuracy:ratio(r.negationCorrect,r.matchedContextTotal),conditionalTemporalAccuracy:ratio(r.temporalCorrect,r.matchedContextTotal),conditionalSubjectAccuracy:ratio(r.subjectCorrect,r.matchedContextTotal),conditionalDurationAccuracy:ratio(r.durationCorrect,r.matchedDurationTotal),
    falsePositiveRate:ratio(r.falsePositiveCases,r.negativeCases),falseNegativeRate:ratio(r.fn,r.tp+r.fn),
    positiveCaseMissRate:ratio(r.falseNegativeCases,r.positiveCases),clarificationRate:ratio(r.clarifications,r.cases),
    clarificationAccuracy:ratio(r.clarificationCorrect,r.clarificationTotal),unknownHandling:ratio(r.unknownCorrect,r.unknownTotal),
    ambiguityAccuracy:ratio(r.ambiguousCorrect,r.ambiguousTotal),languageAccuracy:ratio(r.languageCorrect,r.cases),
    averageMs:ratio(sorted.reduce((a,b)=>a+b,0),sorted.length),p95Ms:sorted[Math.max(0,Math.ceil(sorted.length*.95)-1)]??null};
}
export type EvaluationFailure={id:string;language:string;category:string;text:string;expected:string[];actual:string[];issues:string[]};
export class HeldoutMetrics {
  private readonly groups=new Map<string,Raw>([["all",empty()]]);
  private readonly errors:EvaluationFailure[]=[];
  private readonly codeById:ReadonlyMap<string,string>;
  constructor(codes:ReadonlyMap<string,string>){this.codeById=codes;}
  private group(key:string){if(!this.groups.has(key))this.groups.set(key,empty());return this.groups.get(key)!;}
  add(c:HeldoutCase,a:DevelopmentAnalysis){
    const code=(id:string)=>this.codeById.get(id)??id;
    const actual=a.mentions.filter(m=>!m.ambiguity);
    const used=new Set<number>();
    const top1Used=new Set<number>(),top3Used=new Set<number>();
    const issues:string[]=[];
    const r=empty();
    r.cases=1;r.times=[a.explanation.elapsedMs];r.languageCorrect=Number(c.language===a.language);
    r.expected=c.expectedMentions.length;r.clarifications=Number(a.clarificationRequired);
    for(const e of c.expectedMentions){
      // Multiset extraction: each selected text mention can satisfy at most one independently labeled mention.
      const idx=actual.findIndex((m,i)=>!used.has(i)&&code(m.symptomId)===e.code);
      const selected=idx>=0?actual[idx]:undefined;
      if(selected){used.add(idx);r.tp++;}else{r.fn++;issues.push("miss:"+e.code);}
      // Retrieval-only ranked evidence: alternatives remain visible without selecting them.
      const candidates=a.mentions;
      const i1=candidates.findIndex((m,i)=>!top1Used.has(i)&&code(m.candidates[0]?.symptomId??m.symptomId)===e.code);
      const i3=candidates.findIndex((m,i)=>!top3Used.has(i)&&m.candidates.slice(0,3).some(k=>code(k.symptomId)===e.code));
      if(i1>=0){top1Used.add(i1);r.top1++;} if(i3>=0){top3Used.add(i3);r.top3++;}
      const assertion=e.assertion==="absent"?"negated":e.assertion==="uncertain"?"unknown":e.assertion;
      r.negationTotal++;r.matchedContextTotal+=Number(!!selected);if(selected?.assertion===assertion)r.negationCorrect++;else issues.push("assertion:"+e.code);
      const temporal=e.temporal==="historical"?"previous":e.temporal==="uncertain"?"unknown":e.temporal;
      r.temporalTotal++;if(selected?.temporal===temporal)r.temporalCorrect++;else issues.push("temporal:"+e.code);
      const subject=selected?.subject==="self"?"self":selected?.subject==="unknown"||!selected?"unknown":"other";
      r.subjectTotal++;if(selected&&subject===e.subject&&(!e.subjectDetail||selected.subject===e.subjectDetail))r.subjectCorrect++;else issues.push("subject:"+e.code);
      if(e.duration){r.durationTotal++;r.matchedDurationTotal+=Number(!!selected);if(selected?.duration?.value===e.duration.value&&selected?.duration?.unit===e.duration.unit+"s")r.durationCorrect++;else issues.push("duration:"+e.code);}
    }
    r.fp=actual.length-used.size;
    for(const [i,m] of actual.entries())if(!used.has(i))issues.push("extra:"+code(m.symptomId));
    if(c.expectedMentions.length){r.positiveCases++;r.falseNegativeCases=Number(r.fn>0);}else if(!c.ambiguityAlternatives?.length){r.negativeCases++;r.falsePositiveCases=Number(actual.length>0);}
    if(c.clarification!==undefined){r.clarificationTotal++;r.clarificationCorrect=Number(c.clarification===a.clarificationRequired);if(!r.clarificationCorrect)issues.push("clarification");}
    if(c.unknown!==undefined){r.unknownTotal++;r.unknownCorrect=Number(c.unknown===a.unknownExpression&&(!c.unknown||a.clarificationRequired));if(!r.unknownCorrect)issues.push("unknown");}
    if(c.ambiguityAlternatives?.length){
      const alternatives=c.ambiguityAlternatives.flat();
      r.ambiguousTotal++;
      const found=a.mentions.some(m=>m.ambiguity&&alternatives.every(k=>m.candidates.some(v=>code(v.symptomId)===k)));
      r.ambiguousCorrect+=Number(found);if(!found)issues.push("ambiguity");
    }
    if(issues.length)this.errors.push({id:c.id,language:c.language,category:c.category,text:c.text,expected:c.expectedMentions.map(x=>x.code),actual:actual.map(m=>code(m.symptomId)),issues});
    for(const key of ["all",c.language]){
      const g=this.group(key);
      for(const k of Object.keys(r) as (keyof Raw)[])if(k==="times")g.times.push(...r.times);else g[k]+=r[k];
    }
  }
  report(){return {metrics:Object.fromEntries([...this.groups].map(([k,v])=>[k,summarize(v)])),failures:[...this.errors]};}
}
