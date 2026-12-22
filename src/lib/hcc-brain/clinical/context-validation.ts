/** Phase 6 validates language evidence, never confirms a clinical finding. */
import { z } from "zod";
import type { DevelopmentAnalysis } from "../language/development-analyzer";
import type { ClinicalFacts } from "./rule-engine";

const subject=z.enum(["self","father","mother","sister","brother","other","multiple","unknown"]);
const assertion=z.enum(["present","negated","unknown"]);
const temporal=z.enum(["current","previous","resolved","recurring","hypothetical","unknown"]);
const language=z.enum(["en","bn","banglish","mixed","unknown"]);
const unit=z.enum(["seconds","minutes","hours","days","weeks","months","years"]);
const mention=z.object({
 symptomId:z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/),
 start:z.number().int().nonnegative(),end:z.number().int().positive(),
 originalExpression:z.string().min(1).max(500),
 assertion,temporal,subject,ambiguity:z.boolean(),uncertain:z.boolean(),
 duration:z.object({kind:z.enum(["exact","approximate","relative"]),value:z.number().finite().positive().optional(),unit:unit.optional(),originalExpression:z.string().min(1).max(150)}).optional(),
 currentAssertion:assertion.optional(),
 evidence:z.array(z.object({expression:z.string().min(1).max(500),start:z.number().int().nonnegative(),end:z.number().int().positive()})).max(100).optional(),
});
const inputSchema=z.object({
 language, languageUncertain:z.boolean(),subject,mentions:z.array(mention).max(200),
 uncertainty:z.boolean(),clarificationRequired:z.boolean(),unknownExpression:z.boolean(),
 knowledgeVersion:z.string().uuid(),clinicalEvaluation:z.literal("not_performed"),
 safety:z.object({recommendationsPermitted:z.literal(false),status:z.literal("unvalidated")}),
 explanation:z.object({original:z.string().min(1).max(500),budgetExceeded:z.boolean()}),
});
export type ClinicalContextStatus="validated-linguistic-only"|"unresolved"|"conflict"|"unsupported";
export interface LinguisticSelfReport {
 symptomId:string; assertion:z.infer<typeof assertion>;temporal:z.infer<typeof temporal>;subject:z.infer<typeof subject>;
 start:number;end:number;status:"self-reported-unverified";reportedBy:"self"|"third-party"|"unknown";uncertain:boolean;currentAssertion?:z.infer<typeof assertion>;
}
export interface ClinicalContextResult {
 status:ClinicalContextStatus;facts:ClinicalFacts;subject:z.infer<typeof subject>;unresolved:boolean;conflict:boolean;unsupported:boolean;
 reasons:string[];reports:LinguisticSelfReport[];clinicalEvaluation:"not_performed";verifiedFindings:never[];
}
function fail(reason:string):ClinicalContextResult{
 return {status:"unsupported",facts:{uncertainty:true},subject:"unknown",unresolved:true,conflict:false,unsupported:true,reasons:[reason],reports:[],clinicalEvaluation:"not_performed",verifiedFindings:[]};
}
/** Source offsets and subjects must agree. Metadata only is passed to synthetic rule engine.
 * Assertion/temporal describe lexical reports, not medical truth. No clinical population is inferred. */
export function validateClinicalContext(analysis:DevelopmentAnalysis|unknown,requestedSubject?:z.infer<typeof subject>):ClinicalContextResult{
 const validated=inputSchema.safeParse(analysis);
 if(!validated.success)return fail("invalid-language-evidence");
 const a=validated.data;
 const s=subject.safeParse(requestedSubject??a.subject);if(!s.success)return fail("invalid-subject");
 const target=s.data;
 if(a.mentions.some(m=>m.start>=m.end||a.explanation.original.slice(m.start,m.end)!==m.originalExpression||m.evidence?.some(e=>e.end<=e.start||a.explanation.original.slice(e.start,e.end)!==e.expression)||m.duration&&!a.explanation.original.includes(m.duration.originalExpression)))return fail("invalid-mention-offset-or-source");
 if(a.language==="unknown"||a.explanation.budgetExceeded)return fail("unsupported-or-incomplete-language");
 const reports=a.mentions.map(m=>({symptomId:m.symptomId,assertion:m.assertion,temporal:m.temporal,subject:m.subject,start:m.start,end:m.end,status:"self-reported-unverified" as const,reportedBy:(m.subject==="self"?"self":m.subject==="unknown"?"unknown":"third-party") as "self"|"unknown"|"third-party",uncertain:m.ambiguity||m.uncertain,...(m.currentAssertion?{currentAssertion:m.currentAssertion}:{})}));
 const reasons:string[]=[];
 const subjects=new Set(a.mentions.map(m=>m.subject));
 const mismatch=target==="multiple"||a.subject==="multiple"||subjects.size>1||a.mentions.some(m=>m.subject!==target);
 if(mismatch)reasons.push("subject-boundary-unresolved");
 const hasUnknown=a.uncertainty||a.clarificationRequired||a.unknownExpression||a.languageUncertain||!a.mentions.length||target==="unknown"||a.mentions.some(m=>m.uncertain||m.ambiguity||m.assertion==="unknown"||m.temporal==="unknown"||m.temporal==="hypothetical");
 if(hasUnknown)reasons.push("uncertain-language-evidence");
 const grouped=new Map<string,Set<string>>();
 for(const m of a.mentions){const key=m.subject+"|"+m.symptomId+"|"+m.temporal;const assertions=grouped.get(key)??new Set();assertions.add(m.assertion);grouped.set(key,assertions);}
 const conflict=[...grouped.values()].some(v=>v.has("present")&&v.has("negated"));
 if(conflict)reasons.push("conflicting-reports");
 const unresolved=hasUnknown||mismatch||conflict;
 const facts:ClinicalFacts={language:a.language,subject:target,mentionCount:a.mentions.length,uncertainty:unresolved};
 // Candidate lexical IDs only; omit mixed, ambiguous, unsupported or contradictory evidence.
 if(!unresolved){
  facts.symptomIds=[...new Set(a.mentions.map(m=>m.symptomId))];
  const assertions=new Set(a.mentions.map(m=>m.assertion)),temporals=new Set(a.mentions.map(m=>m.temporal));
  if(assertions.size===1)facts.assertion=a.mentions[0].assertion;
  if(temporals.size===1)facts.temporal=a.mentions[0].temporal;
  if(a.mentions.length===1){
   const d=a.mentions[0].duration;
   if(d?.kind==="exact"&&d.value!==undefined&&d.unit){facts.durationValue=d.value;facts.durationUnit=d.unit;}
  }
 }
 return {status:conflict?"conflict":unresolved?"unresolved":"validated-linguistic-only",facts,subject:target,unresolved,conflict,unsupported:false,reasons,reports,clinicalEvaluation:"not_performed",verifiedFindings:[]};
}
