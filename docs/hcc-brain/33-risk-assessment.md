# Phase 6 — Risk assessment

This is an engineering and governance risk assessment, **not a clinical risk scoring system**. The implementation does not grade patient risk or urgency.

| Risk | Engineering mitigation | Residual / required review |
|---|---|---|
| Lexical match treated as confirmed finding | Validate Phase 4 original offsets, language status, subject, ambiguity, actual source expression; lexical reports marked unverified; verified findings always empty | Lexical recognition remains imperfect. Clinical reviewer must separately establish qualified use; no diagnostic inference. |
| Conflicting patient reports or mixed subjects | Isolate by subject/lexical ID/time; conflicting current assertions and unresolved subject boundaries suppress derived facts | Nested discourse/coreference can be ambiguous; do not merge family member information with user records. |
| Historical absence treated as current positive | Preserve temporal tag/current-absence transition; no historical report promoted to current | Independent validation of future clinical pathways required. |
| Approximate timing treated as exact | Only exact, positive, explicit original duration value/unit enters neutral fact contract; ambiguous/relative durations omitted | Do not infer ages, timing ranges or urgency. |
| Follow-up loop or stale answer | Bounded registry, dependency cycle detection, deterministic priority, optimistic revision, descendant invalidation and explicit reset; refused/unknown unresolved | Future real conversation flow requires qualified review, accessibility testing, privacy retention policy. |
| Unreviewed clinical action or route | Synthetic markers only; care/navigation references restricted to fixture-nav IDs and known synthetic route kinds; external calls zero | Real directory routing, recommendation, clinical urgency and patient-facing use remain disabled/reserved. |
| Missing/expired/withdrawn source, incorrect release, conflict | Response validates version match, allowed marker/navigation IDs, source presence/activity/expiry, conflict flag; invalid output replaced with fixed unavailable message | Future clinical source governance must be independently verified against trustworthy external records, not supplied by client. |
| Unsafe patient-facing content, mistranslation/executable template | Exact fixed bilingual nonclinical messages, strict allowlist of template IDs and metadata, reject arbitrary text or instructions, no executable templates | Actual clinical language and professional translation validation are absent. |
| Misinterpreted completion or synthetic pass | All outputs retain clinicalEvaluation not_performed and recommendationsPermitted false; no medical clearance | Software tests only; synthetic fixtures have no clinical validity. |
| Public/production access | Isolated audience plus NODE_ENV production block, no patient-facing route wiring | Real deployment must undergo separate authentication/security, clinical, and regulatory review. |

## Actual engineering evidence

`tests/hcc-brain-phase6-boundaries.test.ts` exercises context validation, conflicting assertions, subject isolation, invalid evidence offsets, exact versus approximate duration, dependency-driven questions, correction/reset/stale revision, refusal handling, synthetic-only bilingual response validation, source withdrawal/expiry, wrong version and blocked real navigation or unsafe templates. Test results are software evidence only; no medical claims. The broader Phase 6 test report records independent pipeline and governance coverage.

## Escalation and response caveats

Safety always takes priority over neutral follow-up. No synthetic rule marker, no matching rule, completed questions, or missing clinical data is evidence of clinical safety. A blocked or unresolved engine cannot silently produce routine care guidance. No new medical rules, triage recommendations, medication recommendations, disease probability or diagnosis are provided. Existing HCCBD emergency features are not changed or invoked by the isolated synthetic navigation adapter.

The response authority must come from the authorized engine, not a caller asserting approval. Its source expiry clock is server-controlled; deterministic tests may supply a synthetic clock. The shape validator is not itself a trust establishment mechanism. The future clinical governance/activation phase must independently verify source authority and qualifications and enforce least-privilege access before any real patient pathway is possible.
