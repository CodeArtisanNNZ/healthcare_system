/** Isolated Phase 4 developer evaluator; deliberately NOT the live BrainEngine pipeline. */
import { performance } from "node:perf_hooks";
import { brainInputSchema, type BrainInput } from "../contracts/input";
import { symptomMatchSchema, type SymptomMatch } from "../contracts/symptom";
import { knowledgeContentSchema, knowledgeVersionSchema, type KnowledgeSnapshot } from "../contracts/knowledge-provider";
import { contentHash, deepFreeze } from "../utils/immutable";
import { normalizeMultilingual } from "./normalizer";
import { detectMultilingual } from "./language-detector";
import { recognizeContext } from "./context";
import { MultilingualSearchEngine, multilingualSearchConfigSchema } from "../search/multilingual-search";
import { z } from "zod";

export type SearchSettings = z.input<typeof multilingualSearchConfigSchema>;
export type AnalyticsCounters = { requests:number; invalid:number; unknown:number; ambiguous:number; clarification:number; unsupportedLanguage:number; budgetExceeded:number; unmatchedTokenCount:number; comparisons:number; durationMs:number };
const emptyCounters=():AnalyticsCounters=>({requests:0,invalid:0,unknown:0,ambiguous:0,clarification:0,unsupportedLanguage:0,budgetExceeded:0,unmatchedTokenCount:0,comparisons:0,durationMs:0});

/** Strictly version/hash pinned to development DB snapshot; no clinical rules or mappings allowed. */
function assertSnapshot(snapshot: KnowledgeSnapshot,audience:string):KnowledgeSnapshot {
  const {version,...rest}=snapshot;
  const v=knowledgeVersionSchema.parse(version), content=knowledgeContentSchema.parse(rest);
  const permitted=audience==="isolated-synthetic-development"&&v.status==="published"&&v.provenance==="development-database"
    || audience==="isolated-synthetic-draft-development"&&(v.status==="draft"||v.status==="in_review")&&v.provenance==="studio-development-draft";
  if(!permitted || content.rules.length || content.specialtyMappings.length || contentHash(content)!==v.contentHash){
    throw Error("development knowledge unavailable");
  }
  return deepFreeze({version:v,...content});
}
const gate = (audience:string)=> {
  if(!["isolated-synthetic-development","isolated-synthetic-draft-development"].includes(audience)||process.env.NODE_ENV==="production") throw Error("Phase 4 development analysis disabled");
};
const compatible = (m:ReturnType<typeof recognizeContext>[ "mentions" ][number] & {symptomId:string;matchMethod:string;textSimilarityScore:number}):SymptomMatch=>{
  const unit = m.duration?.unit?.replace(/s$/u,"");
  const duration = m.duration?.kind==="exact" && m.duration.value && unit && ["hour","day","week","month","year"].includes(unit) ? {
    value:m.duration.value,unit,sourceExpression:m.duration.originalExpression
  }:undefined;
  return symptomMatchSchema.parse({symptomId:m.symptomId,canonicalName:m.canonicalName,matchedExpression:m.originalExpression,
    method:m.matchMethod==="fuzzy"?"fuzzy":m.matchMethod==="exact"?"exact":"alias",textSimilarityScore:m.textSimilarityScore,
    negationStatus:m.assertion==="negated"?"absent":m.assertion==="present"?"present":"unknown",
    contextStatus:m.temporal==="previous"?"historical":m.temporal==="current"||m.temporal==="resolved"?m.temporal:m.temporal==="unknown"?"unknown":"uncertain",
    ...(duration?{duration}:{})
  });
};

export class MultilingualDevelopmentAnalyzer {
  private readonly snapshot:KnowledgeSnapshot;
  private readonly search:MultilingualSearchEngine;
  private readonly audience:string;
  private counters=emptyCounters();
  constructor(snapshot:KnowledgeSnapshot,settings:SearchSettings={},audience="disabled"){
    gate(audience);
    this.audience=audience;
    this.snapshot=assertSnapshot(snapshot,audience);
    this.search=new MultilingualSearchEngine(settings);
  }
  getMetrics():Readonly<AnalyticsCounters>{return {...this.counters};}
  /** Only caller-controlled synthetic inputs may be passed. No debug/dictionary or raw message logging. */
  analyze(raw:BrainInput,audience="disabled",signal=new AbortController().signal){
    gate(audience);
    if(audience!==this.audience) throw Error("Development analysis audience mismatch");
    const start=performance.now();
    const input=brainInputSchema.safeParse(raw);
    this.counters.requests++;
    if(!input.success){this.counters.invalid++;throw Error("invalid development input");}
    signal.throwIfAborted();
    // Phase 4 uses text only; never links any subject to account, history or location.
    const normalized=normalizeMultilingual(input.data.message);
    const language=detectMultilingual(normalized,this.snapshot);
    const result=this.search.search(normalized.original,language.tokens,this.snapshot,signal);
    const annotated=recognizeContext(normalized.original,result.mentions.map(({evidence,...mention})=>({...mention,matchEvidence:evidence})));
    const ambiguous=annotated.mentions.some(m=>m.ambiguity);
    const unknown=annotated.mentions.length===0;
    const exhausted=result.budgetExceeded||result.candidateLimitExceeded||result.rejected.some(r=>r.reason==="input-limit"||r.reason==="invalid-offset");
    const clarification=ambiguous||annotated.uncertainty||exhausted||unknown;
    const elapsedMs=performance.now()-start;
    const matchedTokens=language.tokens.filter(t=>t.kind==="word"&&annotated.mentions.some(m=>m.start<t.end&&m.end>t.start)).length;
    const wordTokens=language.tokens.filter(t=>t.kind==="word").length;
    this.counters.ambiguous+=Number(ambiguous);this.counters.unknown+=Number(unknown);this.counters.clarification+=Number(clarification);
    this.counters.unsupportedLanguage+=Number(language.language==="unknown");this.counters.budgetExceeded+=Number(exhausted);
    this.counters.unmatchedTokenCount+=wordTokens-matchedTokens;this.counters.comparisons+=result.comparisons;this.counters.durationMs+=elapsedMs;
    // Never project ambiguous or uncertain positive/denied interpretations into a legacy positive match.
    const phase2Matches=exhausted?[]:annotated.mentions.filter(m=>!m.ambiguity&&!m.uncertain).map(compatible);
    return {requestId:input.data.requestId,knowledgeVersion:this.snapshot.version.id,language:language.language,
      languageUncertain:language.uncertain,intents:annotated.intents,subject:annotated.subject,mentions:annotated.mentions,phase2Matches,
      uncertainty:clarification,clarificationRequired:clarification,unknownExpression:unknown,
      clarificationText:clarification?"Development-only: language interpretation is incomplete or uncertain; clarification required.":null,
      clinicalEvaluation:"not_performed" as const,safety:{status:"unvalidated" as const,recommendationsPermitted:false as const},
      explanation:{original:normalized.original,normalized:normalized.normalized,offsets:normalized.offsets,tokens:language.tokens,
        languageEvidence:language.evidence,rejected:result.rejected,comparisons:result.comparisons,elapsedMs,indexVersion:result.indexVersion,
        budgetExceeded:exhausted,
      }};
  }
}
export type DevelopmentAnalysis = ReturnType<MultilingualDevelopmentAnalyzer["analyze"]>;
