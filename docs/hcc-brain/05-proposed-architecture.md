# HCC Brain · Phase 1 — Proposed architecture (not implemented)

Baseline e602dea2146467f01bb9acde64b2977cc5c71732. Goal: editable multilingual symptom and medical-reference retrieval module for safe care navigation inside HCCBD, **not a diagnosis, prescribing, dosing or independent clinical decision maker**. This architecture is a recommendation for owner and clinical/privacy review. No engine code, new APIs, database migrations, Studio pages or production flags were added.

## 1. Architectural decision

Prefer modular TypeScript in the current Next.js monolith, with pure domain core, typed ports and existing Supabase PostgreSQL + RLS. Reuse the deterministic pieces (not their current inconsistencies blindly), clinical concept/alias/rule metadata as read-only migration inputs, existing server auth, directories, forms, roles, Vercel project. No new repository, separate hosting, vector DB or compulsory third-party AI API. Source data becomes independently editable and versioned via a future admin interface. A separate service now would add a network hop, authentication boundary, data transfer and operational cost and complicate rollback; extract later only for measured scale needs. Optional language model only a fact-extraction adapter gated by approved policy, bounded, source-validated, not authority. PostgreSQL trigram candidate search may remain behind an adapter; pure core should not depend on SQL/client/UI/Next.

~~~mermaid
flowchart LR
 UI[Existing Healthcare Assistant] --> API["Existing /api/assistant controller"]
 API --> AUTH[Auth role + consent/scope + limits]
 AUTH --> ORCH[Brain Core orchestration]
 KB[(Published knowledge release)] --> PORT[Knowledge repository]
 PORT --> ORCH
 ORCH --> LANG[Language Processor]
 LANG --> MATCH[Fuzzy Search Engine]
 MATCH --> FACTS[Typed mentions and evidence]
 FACTS --> SAFE[Safety Engine]
 FACTS --> RULE[Rule Engine]
 SAFE --> DEC[Reviewed intent / clarification]
 RULE --> DEC
 DEC --> DIR[Existing directory adapter]
 DIR --> RESP[Response Engine]
 DEC --> RESP
 RESP --> API
 API --> UI
 ORCH -. scoped state .-> PATIENT[(Existing private episodes/evidence)]
 ADMIN[Existing admin shell / Brain Studio] --> EDIT[Draft authoring]
 EDIT --> REVIEW[Clinical + privacy review and tests]
 REVIEW --> PUB[Immutable publish/rollback pointer]
 PUB --> KB
 TEST[Synthetic testing system] --> ORCH
 TEST --> REVIEW
~~~

Safety is logically independent and first-pass constrained before expensive dependencies; final safety re-evaluates all structured evidence, not blindly concatenated text. The diagram's paths are proposed, not proof of current capabilities. Search must never dictate urgency or therapy solely from similarity. Prevent the generation of unverified medical advice; clinical reviewers specify safe clarification, escalation and route mapping.

## 2. Proposed package map

| Component / suggested path | Responsibility & dependencies | Input → output | Existing integration / reuse | Risk and safeguard |
|---|---|---|---|---|
| Brain Core src/lib/hcc-brain/core/ | Pure TypeScript orchestrator; calls ports for knowledge, parser, matcher, safety, rule; no Next/DB/LLM dependencies | BrainInput, immutable release, optional sanitized episode facts → BrainDecision | Replace selected orchestration region in route.ts:892–1567 via feature flag after parity; retain auth/post response contract | Avoid giant rewrite; adapters, golden tests, no clinical defaults on error |
| Contracts src/lib/hcc-brain/contracts/ | typed schemas for language, mention spans, polarity, time, source, match, care intent and failure; Zod at boundaries | validated request, explicit unknowns, typed result | existing requestSchema and ClinicalConceptMatch/Mention/Evidence types in lib/clinical-reasoning.ts | schema-compatible versioning; reject malformed/range data, don't trust model/clients |
| Knowledge Base src/lib/hcc-brain/knowledge/ | immutable publication versions and reference reader; Supabase SQL adapter in server-only infrastructure; legacy migration import read-only | releaseId, locale and candidate query → validated concept/alias/questions/predicates/sources/mappings | symptom_concepts, symptom_aliases, symptom_followup_questions, symptom_rules, search_aliases; preserve source IDs; new logically isolated knowledge schema | draft/published segregation, per-rule provenance, no real queries imported, audit releases, validate specialty IDs and duplicate aliases |
| Language Processor src/lib/hcc-brain/language/ | Unicode normalization, tokenizer, EN/BN/Banglish exact aliases, controlled transliteration, spell candidates, original spans and script mix; attributes per mention, negation/uncertainty/temporal/experiencer/context | original text + locale hint + release → normalized tokens + mentions & attributes (unknown if unclear) | symptom-language.ts:3–78 and clinical-reasoning.ts:53–296, 023/030/timestamped normalization as legacy fixtures | avoid destructive replacement losing source positions; don't force locale; review linguistic variants, ambiguous duration, past vs present |
| Fuzzy Search src/lib/hcc-brain/matching/ | deterministic ranking, exact alias > normalized alias > token/fuzzy candidate, confidence margin, reasons, configurable thresholds per locale/type, capped candidate counts | tokens, locale profile, KB candidate set → ranked suggestions, reasons, ambiguous/unknown | oneEditAway, 033 match_symptom_concepts read-only as legacy candidates; pg_trgm candidate provider; directory fuzzy remains separate | no diagnosis, urgency inference or auto-correct strong medicine name solely on similarity; review thresholds; avoid transliteration collisions, no new dependency justified yet |
| Rule Engine src/lib/hcc-brain/rules/ | evaluate versioned reviewed predicates over positive, temporal, uncertain facts, rule priority and provenance; explicit conflict/clarification | typed facts, published rules, existing specialty mapping → care intent or clarification + fired rule IDs | resolve_doctor_triage_multi, resolve_doctor_intent, applyMedicineFirstRoute, chooseNextQuestion templates as baseline fixtures | review before semantic changes; no raw-eval/code execution; no unreviewed rules; false confidence and unsupported specialty guard |
| Safety Engine src/lib/hcc-brain/safety/ | reviewed first-pass independent safety signals, scoped negation/conflicts, resource-independent fallback, final safety precedence; emits reason/provenance and unresolved caution | raw bounded text + structured mentions/answers + released safety rules → safety status (review-defined), escalation/clarification template ID | hasEmergencySignals(), redFlagAnswerIsPositive(), redFlagNotice(), SQL emergency_notice, existing /emergency and emergencyResources | no clinical rules authored here; independent qualified review; never lower urgency based solely on fuzzy/model; preserve access even DB/model timeout, no new safety action until review |
| Response Engine src/lib/hcc-brain/response/ | local approved EN/BN/Banglish templates, render typed facts/uncertainty, question options, directory results and emergency link; client retains accessibility | BrainDecision, selected locale, public directory results → existing reply + response shape | naturalFollowUp(), humanReply(), unclearSymptomReply(), resultFor() route.ts:600–837; current HealthcareAssistant response schema/UI | no free text unsupported advice, no disclosure of medical history/contacts; no prescribing/dose/diagnosis; templates reviewed |
| Brain Studio src/app/admin/brain/ + components/brain-studio/ | future UI under existing role-gated AdminShell; draft CRUD, aliases/dictionaries, fuzzy profiles, version comparisons, sources, clinical review queue, synthetic playground, import/export, history rollback | validated draft actions / reviewer decisions / test fixtures → immutable release candidate and audit events | admin/layout.tsx requireUser('admin'), admin-shell nav, action-form.tsx, entities schema pattern, admin role; next dedicated reviewer capabilities | generic admin is insufficient clinical authority; draft and approval separation, no production chat import, no runtime rule eval |
| API Layer src/lib/hcc-brain/server/ + existing route | controller auth, active status/role, input bounds, quota/idempotency, consent, adapter for existing JSON, db transaction boundaries; dedicated private server client where justified | POST message/category/location/conversation and authorized session → versioned safe response, no raw traces | route.ts:839–891 and output 1743–1814; currentUser, Supabase cookie client, existing proxy, existing /api/medicines/search kept independent | no new public patient-data endpoint, no bypass RLS or AppLink policy, validate history and owner, generic error handling |
| Testing System tests/hcc-brain/ (future) | synthetic corpus of languages, aliases, negation/time, ambiguity, safety and failure cases; fixture PG/repository/LLM; CI gates and versioned expected results | synthetic case ID, release, expected labels approved → pass/fail reason, aggregated metrics | Node test runner + tsx/PGlite; existing tests 27; fixture design from docs/02; no real patients | privacy, independent clinician gold labels, adversarial/no-match and regressions, no clinical claim from tests alone |

### Conceptual data contracts (illustrative; no code added)

- BrainInput: requestId (server-generated/idempotency), bounded message, requestedIntent (existing category plus separate navigation intent), locale hint, approved user-selected area, safe context reference (not arbitrary record export); ownership validated outside core.
- Mention: stable concept/revision ID, matched text span indices from original message, language/script and normalized term, match method (exact/alias/token/fuzzy/optional extraction), lexical score and margin/reason (not medical probability), time status/current-past-resolved/unknown, assertion/present-absent-uncertain/conflict, experiencer and typed attributes with units and source span. Do not turn absent, historical or uncertain into present. Multiple mentions of same code may coexist.
- BrainDecision: releaseId, intent category, clarificationRequired, safety status/reason IDs and rule source IDs as review-defined, primary specialty identifier only when approved/appropriate, alternatives with reason, question template ID, search parameters based on explicit user intent. Unknown/unavailable is first-class, no unsupported routine decision because of dependency error. Public output avoids internal rule details or patient private record content where unnecessary.
- Directory port: validated specialty UUID/name and user-selected location, no search of patient records, no implied real-time scheduling. Preserve existing search_doctors_directory_v3 and directory category functions. Use explicit specialty_filter once a specialty ID maps to a validated name; preserve q for direct person search. A doctor profile choice and appointment remain user-driven existing workflows.
- Medicine lookup port: user explicitly asks for information about a named product. Exact catalog name/generic/strength first, then ambiguity-aware suggestions; confirm exact medicine/strength/form/pack before seller lookup. No drug selection by symptom, substitutions, treatment, prescribing or dose. Reuse current /api/medicines/search and LiveMedicines; do not send arbitrary symptom history to pharmacies.

## 3. Integration sequence and separation

Use an adapter named, for example, LegacyBrainPort implementing the current deterministic behavior as test oracle. Keep current production route unchanged until isolated tests and parity review. Import existing curated reference definitions into drafts with source migration/file and review status (unknown if undocumented); preserve stable codes/IDs and provenance but not raw patient text. Version bundles with content hash and explicit compatibility; pin a single published release per decision and episode where needed; review compatibility when an episode spans release rollback. New tables suggested in 03, names illustrative, with unique release+key, stable version pointers, FK/specialty mapping and validation. Runtime role reads published immutable KB only. Draft editor cannot self-publish high-risk rule. Reviewer may not require general patient record access. Use transactions for release selection/publication, audit actor/time and diff. Separate restore from deleting versions. Store synthetic examples in KB fixture/test_case only; not patient conversations.

Maintain existing frontend response fields category/requestedCategory/language/conversationId/episodeId/results/reply/urgent/directoryUrl/followUp/emergency resources; no UI redesign. Controller handles active profile authorization and rate/quota, not pure engine. Role-specific rules/entitlement unchanged; main does not include AppLink subscription implementation. Future AppLink protection should be an external contract, separate phase of work.

Proposed private episode adapter initially continues existing clinical_episodes and evidence storage semantics; future work can version facts and preserve history only with clinical/privacy sign-off. Do not read patient_health_details or health-records automatically. Use service-role only for explicit scoped reference/state operations, otherwise user auth/RLS. Production data never used as fixture or imported into Studio. No cross-user patient context. No new third-party API needed; LLM if approved remains optional, bounded and redacted, no logic or output authority. No model calls in test.

## 4. Operational plan

Server-only immutable reference snapshot cache keyed by release ID with controlled invalidation. Use bounded input/token/candidate limit, local exact maps, indexed candidate retrieval where warranted, timeouts and concurrency controls; no cache of user input. Keep safety fast independently of remote calls; no unsafe failure masquerading as routine. Measure retrieval p50/p95 and end-to-end time with synthetic corpus size increments; benchmark SQL candidate query on isolated dataset, query plan check, no production telemetry unless privacy-approved. Maintain safe logs/metrics without symptom text or IDs. Evaluate costs with actual deployment usage only after approved staging. Default no new infrastructure.

Every decision for patient-facing release must be grounded in reviewer-approved versioned reference/rules, uncertainty, provenance and regression tests. Isolated feature flag, canary/shadow comparison with **synthetic** messages first. No automatic patient shadow logging or external transfer. Future activation only after explicit owner and clinical/privacy approval, safe rollback of pointer and app deployment. Phase 1 stops at this design.
