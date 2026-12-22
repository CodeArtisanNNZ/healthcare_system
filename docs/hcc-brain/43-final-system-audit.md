# HCC Brain Phase 8 — final system audit and traceability

## Scope and source evidence

This is an **isolated software release-candidate review**, not a clinical-validation, privacy-compliance, live-production or patient-safety certification. No production database, patient records, AppLink calls, paid infrastructure, appointment/service writes or deployment was used. The RC software uses synthetic fixtures only. Current live HCCBD remains separate; clinical activation must stay false. A real qualified clinical governance process and medically validated content are prerequisites, not deliverables that software tests can replace.

On 22–23 Dec 2026, GitHub connector read the exact branch heads and compared each previous phase to the next. All seven comparisons reported status `ahead` and **behind_by=0**, confirming linear ancestry from the original approved main e602dea2146467f01bb9acde64b2977cc5c71732. The Phase7 baseline is 43ccbd5bc4dd96ea497b498f43ff20faa6e3f025. The original main tree contained 193 blobs; Phase7 contained 335. Only three existing paths changed through Phase7 (next.config.ts, src/app/admin/page.tsx, src/components/admin/admin-shell.tsx) and none were removed; every other original file, including patient pages and legacy Assistant/API, had the identical blob SHA. Phase8 adds the explicit narrow legacy guard changes listed below. Do not confuse branch ancestry with deployed functionality.

| Phase | Reviewed branch head | Ahead from previous phase / behind | Changed paths |
|---|---|---:|---:|
| 1 audit | 690655bcd319b94664957ab7714b6d23621c4a62 | 1 / 0 | 6 |
| 2 core | 29d8584a1ff65d3341ac8d393c2faac3b160c2ee | 2 / 0 | 27 |
| 3 knowledge DB | 51986d7f55502b4df0557bcf38ad03f4b0ce9929 | 2 / 0 | 15 |
| 4 multilingual lexical search | c2626ed37f9b7979698f2458f8f4fda0eed50e73 | 2 / 0 | 24 |
| 5 Brain Studio | 852c18a1a5e0981bb0e723365e217a8021839ee0 | 3 / 0 | 29 |
| 6 clinical safety infrastructure | e2601bf35b84dda66cca343fac04c609c05fa0a4 | 2 / 0 | 26 |
| 7 staging integration | 43ccbd5bc4dd96ea497b498f43ff20faa6e3f025 | 4 / 0 | 26 |

## Capability acceptance matrix

These status labels apply to the stated test scope only. VERIFIED means implemented and backed by documented repository/fixture evidence, not live clinical validation. PARTIALLY IMPLEMENTED means a known technical limitation or a narrower implementation than the original requested scope. MISSING means no implementation located. BROKEN means observed failing behavior or code-level defect with a concrete reproducer, not an assertion about production. BLOCKED means verification/activation cannot proceed without missing external infrastructure, authorization or reviewed data. REQUIRES CLINICAL REVIEW is a separate clinical gate. Phase8 results appear in 44–52 and must supersede earlier numerical benchmark values only on the fresh independent corpus.

| Phase / requirement | Status | Evidence, gap and release implication |
|---|---|---|
| 1 correct repository, baseline audit and six docs | VERIFIED | Compare API above; docs 01–06; original main preserved. |
| 1 production schema/credentials/clinical source verification | BLOCKED | Source/migrations inspected; no live schema or data queried. Real environment privileges, deployed config and privacy controls remain unverified. |
| 2 modular validation, normalized contracts, dependency interfaces, timeout/safe failure defaults | VERIFIED | docs 07–11, 38 focused tests/65 total in Phase2; no production activation; safe unavailable placeholders. |
| 2 actual live physician decision/recommendation capability | MISSING / REQUIRES CLINICAL REVIEW | Intentionally absent. Core isolated fixtures cannot authorize guidance, diagnosis or treatment. |
| 3 dedicated knowledge versioning, native SQL editor/reviewer/publisher/reader roles, constraints, import/export, published snapshots, rollback | VERIFIED (isolated) | docs 12–16; Phase3 95 total tests, real PGlite SQL, transaction rollback, 65 original symptom concepts and 325 aliases. No production migration. |
| 3 complete clinical sources/licensing/reviewer qualification | REQUIRES CLINICAL REVIEW | Original vocabulary unreviewed. No verified clinical reviewer credentials or real clinical evidence. |
| 3 production Supabase migration, native role provisioning/exposed-schema controls | BLOCKED | PGlite compatibility not proof of production Supabase permissions, connection pool, RLS/migration state or production privacy controls. |
| 4 English/Bangla/Banglish/mixed normalization, typo/fuzzy/text scoring, assertion/context, candidate gating | VERIFIED (technical) | docs 17–22; lexical scores are not medical confidence; Phase4 corpus 554 independently labeled synthetic inputs, 294/535 correct mentions. |
| 4 broad language coverage, ambiguity and negative-case safety | PARTIALLY IMPLEMENTED / REQUIRES CLINICAL REVIEW | Prior corpus 93.33% precision, 54.95% recall, 69.18% F1, 21 extra /241 missed, 7/63 negative false-positive cases, 0/26 vague ambiguity coverage. These prior metrics are a serious patient-use blocker. Phase8 evaluated separately in doc 44; improved technical extraction is not clinical validation. |
| 5 Brain Studio admin-only lexical editing, bilingual/romanized aliases, versions, dry-run imports, Playground, regression cases, comparison and review | VERIFIED (isolated/software) | docs 23–28: 138 total prior tests, persistent real local store, HTTP workflow, actual browser save/refresh/compare/review; viewer/stale/auth gate. |
| 5 complete generic schema editing, flexible import-column mapping, comprehensive autosave/diff and advanced authoring | PARTIALLY IMPLEMENTED | Baseline Phase5 browser steps 1–13 only; original broad autosave/import mapping/review completeness not met. Phase8 targeted improvements described in user manual and final tests; no clinical authoring claim. |
| 5 qualified clinical publish | MISSING / REQUIRES CLINICAL REVIEW | Deliberately disabled; technical reviewer cannot approve clinical use. |
| 6 typed declarative synthetic rules with three-valued logic, precedence, neutral follow-up, context conflicts, version binding, safety suppression | VERIFIED (synthetic) | docs 29–35; 166 total tests, actual local persistent fixture rules, TRUE/FALSE/UNKNOWN, conflict, correction, unavailable fallback. |
| 6 real clinical source validation, approvals, prescribing/triage/recommendations | MISSING / REQUIRES CLINICAL REVIEW | No medically reviewed rules, no verified clinical outcomes, no published version. All clinical authorization and evaluation remain false/not_performed. No clinical diagnosis or treatment decision. |
| 6 complete visual clinical-rule gesture test | PARTIALLY IMPLEMENTED | Earlier actual unaided browser UI created/saved neutral rule; screenshot/evaluation-locator timeout. API real isolated DB workflow passed; browser full coverage was not demonstrated then. Do not conflate simulated clinical fixtures with clinician review. |
| 7 source-isolated local admin Assistant preview and read-only explicit mock directory, authenticated API, published-only snapshot, request limits/ownership, cache invalidation | VERIFIED (isolated) | doc 42: 187 total tests, 51 actual authenticated loopback API requests; draft→technical publish→lookup→rollback; provider fault/timeout, stale/cross-owner denied, three concurrent version-pinned calls, no external calls. Actual browser lexical and synthetic directory result, desktop/tablet/phone screenshots. |
| 7 patient-facing live integration, live directory availability, subscription, AppLink, booking, SMS and billing | BLOCKED | Owner forbids external actions and production activation. Fixture results only; no protected hosted staging infrastructure configured. Existing legacy routes retained. AppLink actual authorization/charging not reverified. |
| 7 clinical output integration | MISSING / REQUIRES CLINICAL REVIEW | Intentional off gate: no recommendations or real clinical decisions. |
| 8 legacy medicine authorization parity | BROKEN (prior code) → narrow RC fix | Prior /api/medicines/search accepted raw auth user without Active profile check, vs page requireUser. RC uses existing currentUser and denies inactive before external seller lookup; actual local HTTP inactive 403 verified; no live lookup performed. See 47. |
| 8 server appointment future-date validation | BROKEN (prior code) → narrow RC fix | Previously UI min tomorrow, server validated ISO shape only; RC shares Asia/Dhaka tomorrow minimum and rejects past/today before database action. Focused tests passed 3/3; actual appointment GET/form smoke passed, no appointment submitted. See 47. |
| 8 readiness for public production/patient use | BLOCKED / REQUIRES CLINICAL REVIEW | Owner approval is separate; even future deployment must leave clinical gate off. Full production privacy/security/clinical and service integrations are explicitly unverified. See 46, 48, 49, 51. |

## Legacy surface inventory and isolation

Read-only source inspection found 40 page/API route files (dynamic segments also cover multiple views): home/about/services, login/register/reset/callback/logout/dashboard, patient shell/Assistant/profile/records/appointments/caregiver requests, doctor/caregiver/medicine/hospital directories and detail pages, lab tests, emergency, admin entities/appointments/requests/chats/Brain Studio, legacy Assistant API, medicine search API, isolated Brain APIs. Existing authorization uses `currentUser`/active profile and `requireUser(role)`; the original PGlite security test exercises user-owned records/storage, anti-role escalation, active-only directories and search quota against the initial schema. It is not proof of current production RLS or migrated data. Read-only HTTP smoke test harness lives in scripts/brain-phase8-legacy-regression.mjs; results in 47.

Anatomy and life-clock originate in patient profile components; rendering is software/UI, not validated medical interpretation. Existing legacy Assistant actually has symptom/clinical reasoning and possible database writes; this Phase8 review does not execute success-path legacy clinical messages or endorse those outputs. AppLink code/whitelist/charge, true SMS, actual authentication provider, medical records uploads/deletes, actual availability and appointment fulfillment cannot be certified under synthetic constraints.

## Code-level audit release cautions

- Preserve active server-side gates, never activate a real clinical rule through client configuration. Keep production staging refusal, clinical output disablement, real transaction prevention and separate roles immutable.
- Clinical quality and clinical sources remain independent blockers. Prior 54.95% recall and vague ambiguity coverage exclude any patient-release claim even if technical fixture tests are all green.
- More than one date/role check may exist across legacy services; narrow Phase8 fixes are deliberately not a general audit/rewrite of legacy medical workflows.
- AppLink and external infrastructure have not been authenticated or exercised in this RC; no claims about prices, billing, subscriptions or live service availability.
- See versioned evidence in 44–52 rather than claiming an overall completion percentage.

**Phase8 legacy acceptance:** final isolated local production-build HTTP harness passed 91/91, 86 synthetic read requests, zero writes and zero unknown fixture endpoints. All role/anonymous redirect targets checked even when Next streams redirects with HTTP 200, and production-mode Brain gate refused 503. No live service or clinical outcome tested. Details and initial harness correction in 47.
