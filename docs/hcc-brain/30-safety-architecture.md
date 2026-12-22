# HCC Brain Phase 6 — Safety architecture

## Scope
Verified Phase 5 HEAD 852c18a1a5e0981bb0e723365e217a8021839ee0. Phase 2 production/synthetic gates, Phase 3 opaque private knowledge schema, Phase 4 lexical analysis and Phase 5 local-only Studio preserved. No clinically authorized rules, no clinical decisions, no actual diagnosis, treatment, prescribing, doses, care clearance, triage, external search, location sharing or contact. No production database/config, existing emergency feature or Assistant route changes. Phase 6 is restricted to synthetic deterministic mathematical/software testing. It does not certify safety or determine urgency.

~~~mermaid
flowchart TD
 A[Explicit isolated synthetic developer audience] --> V[Validate input + pinned knowledge and conversation version]
 V --> L[Phase4 linguistic recognition]
 L --> C[Per-subject self-report / ambiguity validation]
 C --> F[Clinical-information validation: neutral fixture fields only]
 F --> S[Independent synthetic safety rule gate]
 S -->|missing, unknown, conflict, failure, marker| X[Interrupt routine rules and questions]
 S -->|complete synthetic test only| R[Restricted deterministic nonclinical rule interpretation]
 R --> Q[Conditional neutral question selection / unresolved state]
 Q --> N[Navigation ports disabled]
 N --> T[Validate fixed template, authority, source + version]
 T --> O[Structured synthetic-only result]
 X --> O
 O -. never activates .-> P[Live patient Assistant unchanged]
~~~

## Independent gate
`clinical/development-safety.ts` evaluates safety category first over the full validated rule batch. No rules, absent safety group, missing/unknown fact, contradictory equal-priority rules, version/source/review metadata ineligibility, unsupported population, provider/network failure or shared deadline can imply clearance. Synthetic marker causes an interruption, not a real escalation. A false safety condition merely allows the *synthetic rule test* to proceed; recommendationsPermitted and clinicalClearance remain false even when safety conditions are false. Rule-engine non-safety stage also rechecks safety so direct calls cannot bypass gate.

`clinical/development-pipeline.ts` validates version and conversation revision, separates language/symptom/context and explicit fixture information, records ordered stage identifiers, asks neutral follow-up only after safety gate permits, then validates fixed bilingual developer-only output. Every failure has safe fallback, no arbitrary advice or raw exception. Explicit fault simulation covers safety/provider failure, corrupt/withdrawn/expired knowledge, timeout, missing template and bad translation. Actual injectable provider timeout is separately tested using AbortSignal + Promise.race. Abort is cooperative; no real medical actions are reachable. Existing Phase 2 configured pipeline remains unchanged.

## Standardized technical status values
- NOT_EVALUATED: synthetic test completed or no active approved clinical evaluation.
- INSUFFICIENT_INFORMATION: unresolved technical condition/fixture answer.
- CLARIFICATION_REQUIRED: neutral question available, uncertainty or synthetic stopping marker; no actual urgency inference.
- UNSUPPORTED_INPUT: invalid/unsupported data, language or unconfirmed synthetic population.
- KNOWLEDGE_UNAVAILABLE: missing, withdrawn, expired, corrupt, source/reviewer invalid, or provider failure.
- RULE_CONFLICT: contradictory lexical report or competing equivalent-priority technical rule markers.
- SYSTEM_ERROR: processing/timeout/template validation failure.
- APPROVED_GUIDANCE_AVAILABLE and APPROVED_ESCALATION_REQUIRED: reserved for future independently verified approved clinical release; **never emitted or executable in Phase 6**.

The output always sets clinicalEvaluation:not_performed, clinicalClearance:false and recommendationsPermitted:false. Care-navigation returns disabled, no IDs, zero external calls. The independent synthetic adapter is restricted to fixture IDs; real doctor, hospital, specialty, caregiver, ambulance and medicine-information ports are not called. Medicine data cannot supply a prescription, dose, change/stop advice or medical treatment recommendation. Future approved safety guidance must not disappear merely because optional search/navigation fails; this cannot be medically implemented with zero approved guidance. Synthetic interrupt and fixed unavailable fallback are independent of optional service adapters.

## Emergency directory: reference only, not activated
Consulted 22 Dec 2026: [Bangladesh Police official hotline list](https://www.police.gov.bd/en/hot_line_number) (search index lists the national emergency number; direct open inaccessible) and [Jaintiapur Upazila official National Portal emergency directory](https://jaintiapur.sylhet.gov.bd/pages/static-pages/6a358d2850a67beec2126b1b), dated 20 June 2026, opened successfully. Both identify the national emergency service; this is documentary reference, not an availability guarantee, clinical rule, local directory import or executable contact action. No emergency number is newly embedded in this engine, no automatic call/contact/location disclosure. Existing HCCBD emergency resources are unchanged. Before any future integration the owner must recheck authoritative current directory, geography, availability, accessibility, service scope and local qualified clinical review. Only user-initiated actions, never automated contact.

## Release blockers
Phase 4 independent synthetic recall 54.95% and false positives remain substantial. Misrecognition, negation, omitted symptoms, language variants, uncertainty, subject conflict and contextual omissions must not be converted into reassurance or medical advice. Phase 5 actual Studio has local-only access and limited governance (no clinical approval/publish, no background autosave, incomplete full diffs/clinical rule management); this phase does not solve clinical validation or production access. See 33-risk-assessment.md and 34-clinical-validation-plan.md.
