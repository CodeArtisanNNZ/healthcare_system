# HCC Brain · Phase 1 — Development roadmap (Phases 2–8)

**Phase 1 is audit/documentation only. Do not commence Phase 2 until Nusaiba approves the audit.** No application modifications, engine, Studio, clinical-rule changes, prod DB queries/migrations or deployment. Targets are recommended milestones, not promises of a clinical product release or estimates without stakeholder review. All future medical-facing rules, safety/wording and expected clinical cases require qualified reviewer approval; privacy/security authorization separate. No real patient records in development/test corpora.

~~~mermaid
flowchart TD
 A[Phase 1 audit / owner decision] --> B[Phase 2 foundations + contracts]
 B --> C[Phase 3 versioned KB + multilingual processing]
 C --> D[Phase 4 retrieval / fuzzy search calibration]
 D --> E[Phase 5 reviewed rule and safety core]
 E --> F[Phase 6 Brain Studio + governance]
 F --> G[Phase 7 isolated HCCBD integration]
 G --> H[Phase 8 qualification and separately authorized rollout]
 H --> I[Monitored review / rollback]
~~~

## Phase 2 — Foundations and current behavior characterization

**Dependencies:** owner approves these six docs; choose scope and qualified clinical/privacy reviewers; confirm production baseline and preserve separate UI/AppLink branches. Obtain authorized non-production schema metadata and isolated fixture DB. No real patient records.
- Establish pure contracts and folder structure (core, contracts, language, matching, safety, rules, knowledge, response, server). Choose deterministic legacy adapter, stable concept IDs and output adapter. Record ADR on modular monolith vs service. Do not change production route behavior.
- Create synthetic multilingual baseline fixtures reproducing 24 observed cases and 4 isolated answer helper cases; existing 27 tests. Define explicit expected **software** behavior vs clinician-approved future labels. Test acceptance cases for no-match, malformed inputs, mixed locales, history, temporal/negation, multiple mentions and conflict.
- Reconcile migration lineage in isolated staging: exact DDL/FK/index/role/RPC metadata, duplicate prefixes, doctors.hospital_name gap; replay only synthetic migrations and schema metadata under approval; no production SQL writes. Inventory reference data provenance and IDs only, no patient data export.
- Deliver contracts, architecture ADR, reproducible fixture runner/legacy outputs and schema-drift report. Acceptance: tests 27 existing pass + new fixtures, schema-only replay results and explicit unknowns, no public endpoint or clinical behavior change. Owner sign-off before next milestone.

## Phase 3 — Versioned knowledge and language processor

**Depends on:** Phase 2 contracts, staging schema approval, source/provenance policy, locale reviewers.
- Design additive isolated schema or module with knowledge releases, immutable concept/alias/question revisions, normalization config, rule source/review records, specialty catalog mapping. Read existing reference-only tables as legacy imports with origin and review-state metadata, not automatically approved. Create draft revisions, enforce stable keys and unique locale/normalized alias constraints/explicit collisions.
- Implement deterministic source spans, Unicode NFC policy, script-aware tokenization, Bangla digits and unit extraction, transliteration candidate handling; exact alias matching; per-mention temporality/experiencer/polarity/attributes, conflicts explicit, unknown preserved; do not invent clinical rules. Review linguistics and canonical mapping including medical terms.
- Repository read adapter for published release; privilege-separated draft operations; schema RLS tests for anonymous/patient/admin/editor/reviewer on synthetic data. Keep patient-private schemas separate and no real data import.
- Deliver versioned schema proposals/migrations **only for isolated environment after authorization**, validation schemas, candidate lexicon, normalizer and unit tests. Acceptance: owner+reviewer approve reference mappings, spans round-trip, duplicate/conflict handling, stable old codes, draft never used at runtime, no production changes.

## Phase 4 — Controlled fuzzy matching and multilingual retrieval

**Depends on:** stable reference schema, Phase 3 processor, labeled synthetic language test corpus.
- Exact canonical and normalized aliases first; candidate generation using existing pg_trgm and bounded token/one-edit approaches; evaluate Banglish transpositions/multiword variants and Bangla orthographic cases, avoid aggressive normalization. Candidate rankings explain match method, lexical score, top alternatives and ambiguity margin; separate clinical interpretation from text matching.
- Build time-limited retrieval across large synthetic vocab; compare direct TS/SQL legacy scores against new approach. Avoid new package unless measured need; test PostgreSQL query/index plans by synthetic records, not production.
- Distinct user intent medicine vs direct doctor name vs symptom. Medicine names/generic/strength/form candidates require confirmation if ambiguous; no medication selection by symptom, prescribing, dosage/substitution; preserve vendor search.
- Deliver Fuzzy Search module, matching profiles/versioned threshold config in draft, benchmark report and evaluation tables by locale/error categories. Acceptance: exact matches unchanged, ambiguous/no-match abstains, no unsafe promotion by score, reviewer-approved linguistic threshold outcomes, measured p50/p95/candidate limits with reproducible synthetic corpora. No clinical decision changes yet.

## Phase 5 — Rule Engine, Safety Engine, response logic

**Depends on:** Phase 4 typed evidence/matching, clinically reviewed source catalog and expected outcomes. Safety review is a hard dependency.
- Define reviewed declarative predicates, precedence, urgency and clarification contracts, independent safety first pass and context-aware follow-up. No executable arbitrary scripts in rules. Reconcile legacy hardcoded regex, SQL rules and overrides; migrate only with per-rule provenance and reviewer decision. Preserve original rule behavior pending parity or explicit approved correction.
- Build conflict/uncertainty/historical policy, separate multi-symptom evidence and durations, abstention. Validate source/time/revision of each fired rule. Safe degraded output for unknown/model/DB failures; emergency access cannot depend on successful provider search, quota, animation or model. Model disabled by default until privacy-approved; optional adapter extracts facts only, never diagnosis/treatment/decision.
- Local approved EN/BN/Banglish reply template IDs, user-visible uncertainty and links, no diagnosis/medication/dose claims. Review language/clinical meaning and emergency usability.
- Deliver pure rule/safety/response modules, provenance report, clinical-review artifacts, synthetic replay and failure suite. Acceptance: qualified reviewers approve rule IDs, precedence/collision/uncertainty, mixed positive/negative, historical/resolved cases, failure paths, reviewed language. No release until critical test gates pass; no unsourced rule auto-promoted.

## Phase 6 — Brain Studio and governance workflow

**Depends on:** Phase 3 reference/release schema, Phase 4 matcher, Phase 5 reviewed rule/action model and role design. 
- Under existing /admin/brain proposal, build draft concept/alias/language management, fuzzy profiles, medical rule editor with safe typed predicates, evidence/source attachments metadata, review queue and dual approval for high-risk, synthetic playground, import/export validation, release diff/history and rollback.
- Authorization: admin shell plus capability-specific editor/reviewer/publisher boundaries, independent clinical reviewer, explicit RLS and server-side action checks, audit events with actor/version/date/diff. No privilege from UI alone; no access to patient chat required. Imports bounded, schema validation, no script execution or patient data; exports only approved non-sensitive KB fields.
- Immutable published snapshots, release version and checksums, transaction updates one pointer, rollback previous version without deleting history. Publish gate requires source/clinical approval, test and privacy status, incompatibility checks.
- Deliver admin Studio preview and tests for draft/publish/role/rollback/import errors, no changes to existing patient UI/layout. Acceptance: unauthorized/ordinary patient/editor cannot publish, reviewer cannot accidentally expose records, old release reproducible, drafts excluded and rollback tested with synthetic content.

## Phase 7 — Safe integration into HCCBD (staging/preview only)

**Depends on:** phases 2–6 acceptance, security/privacy and clinical approvals for intended behavior, separately authorized preview setup. No auto-deploy production.
- Wrap old flow in compatible adapter, add versioned new module behind explicit feature flag default off; route retains origin/auth Active patient/admin, bounded schema, role+quota, per-request ownership and idempotency. Test in isolated fixture accounts, staging DB only. Preserve exact UI response shape, existing doctor/hospital/ambulance/lab/caregiver directory and appointment flows, medicine retrieval and file/records permissions. No changes to AppLink plans, entitlement or SMS; no real booking/charges or seller/LLM transfers.
- Bridge specialty route via approved specialty UUID mapping and explicit server filter, user-selected location and existing nearby directory. Do not promise availability. Route safe emergency separately. Confirm public emergency entry point preserved.
- Preserve private state ownership and RLS; document version pin for episode and compatibility after rollover, transaction/rollback behavior. Feature flag fallback remains reviewed, not silent change to routine. No real patient shadow logging. 
- Run comparative synthetic legacy/new responses, end-to-end route tests with mock PG and staging metadata, roles/negative tests, duplicate requests, timeout/network/model tests, privacy/redacted logs; responsive UI display without redesign.
- Deliver preview link or local fixtures, diff/test matrix, dependency budget, migration and rollback plan. Acceptance: owner sees reviewable preview, unchanged existing behavior where intended, clinical reviewers approve differences, no production changes; successful candidate parity is not clinical certification.

## Phase 8 — Qualification, release approval and monitoring

**Depends on:** full staged release readiness and explicit owner authorization. Qualified reviewer approves clinical corpus, rule/provenance coverage and safety behavior; privacy/legal/security signoff; production schema/migration plan authorized separately.
- Verify deterministic reproducibility by release ID; load/stress and p50/p95 latency under fixed synthetic corpus, fault injection for DB/LLM unavailable, test stable state, no inappropriate leakage; RLS/roles, search quota/abuse, privacy and incident response. Include multilingual + ambiguous, mixed temporal/negation, contradictory inputs, safety escalation and unknown cases with clinician-written expected outcomes; no self-invented clinical labels.
- Audit release checklist, approved environment flags, least-privilege configuration; no secrets in Git, no public patient records, no new charges. Compare intended release and branch. If authorized, apply reviewed migration and deploy in explicit controlled release with tested rollback pointer and application rollback. Monitor aggregated privacy-safe metrics only, reviewed incident escalation, pause/rollback if clinical or privacy quality issues. Human review cadence and version expiry.
- Deliver approved release notes, exact commit/version, tested rollback/runbook, risk register and sign-offs. No real deployment or claim of clinical validation until these gates actually pass and owner approves. Do not infer that Phase 1 or automated passing tests prove clinical correctness.

## Phase 1 completion report and evidence

| Acceptance criterion | Outcome |
|---|---|
| Correct repo + current production | GitHub CodeArtisanNNZ/healthcare_system default main, e602dea; Vercel READY prod dpl_ZVSwD8GQ7ieLfESGom3bmFchxNX5 same SHA, verified separately from UI preview |
| Architecture audit | 01: 99 src files, 33 pages, 46 migrations, 5 test files; Next App Router/TypeScript/Supabase layered modular monolith, route 1825 lines combines responsibilities |
| Full Assistant flow | 02: component/POST auth, pure TS, DB RPC, optional model, episode/evidence, safety, routing, directory/result/templates, message storage and UI documented with line references |
| Fuzzy and language behavior | 02: limited JS one-edit English, multilingual aliases, pg_trgm concept/single/multi triage and directory; 24 synthetic observations, 4 redflag helper calls; explicit limits and unknown DB/LLM outcomes |
| Database | 03: migration-derived table/column/type/PK/FK/index/constraints, access policies, records/privacy, schema gap and isolation plan |
| Safety/privacy/admin | 04 risk table; qualified review not established, conflicting/historical symptoms, emergency dependency order, raw text logs, admin review, quota and role gaps; 01/05 Studio location and role design |
| Architecture and roadmap | 05 core/KB/language/fuzzy/rule/safety/response/Studio/API/testing contracts and exact integration points, 06 Phases 2–8 |
| Existing tests | Ran npm test with existing dependencies Node24: 27 tests, 27 passed, 0 failures; PGlite uses in-memory 001 only. Language test functions match production source blob hashes. No clinical validation, full endpoint or production DB tests. |
| Unverified | hosted schema/grant/RLS migration state, provider accuracy/availability, real LLM configured state/cost/policy, clinical source approval, actual latency/match quality, end-to-end AppLink subscription. No production patient data accessed. |
| Git | Dedicated hcc-brain/phase-1-audit branch requested; commit docs only; no merge, no direct deployment. Vercel Git integration may automatically schedule branch previews; no manual deployment, verify/cancel any automatic branch build without touching production or project settings. |
| Phase 2 readiness | Ready for owner to read findings and specify Phase 2 prompt only. Critical safety/privacy and staging schema verification gates still required. Do not start Phase 2 until explicitly approved. |

### Files delivered

01-codebase-audit.md, 02-existing-assistant-flow.md, 03-database-assessment.md, 04-gap-and-risk-analysis.md, 05-proposed-architecture.md, 06-development-roadmap.md in docs/hcc-brain/. No runtime code, dependency, flags, config or production branch changes. The eventual audit commit identifier is supplied in completion handoff (cannot include its own hash within the immutable commit content).

### References (operational, not clinical validation)

- Baseline commit: https://github.com/CodeArtisanNNZ/healthcare_system/commit/e602dea2146467f01bb9acde64b2977cc5c71732
- Production: https://healthcare-system-m5q5.vercel.app/
- Vercel Git automatic preview behavior: https://vercel.com/docs/git and https://vercel.com/docs/project-configuration/project-settings
- Source paths/line references in 01–05 are pinned to baseline. Existing migration comments cite some medical references; clinical source applicability and qualified review were not independently verified.
