# HCC Brain · Phase 4 — Verification and next-phase readiness

## Reproduce in isolated development
- Node >=22, npm ci (existing lockfile and dependencies unchanged).
- npm run typecheck; npm test; npm run build. Build is local compilation only, never deploy.
- NODE_ENV=development node --import tsx scripts/hcc-brain-phase4-demo.ts: isolated actual published development DB + sample outputs.
- NODE_ENV=development node --import tsx scripts/hcc-brain-phase4-evaluate.ts: independent 554-case evaluation.
- Run the standalone lexical algorithm calibration as specified in 18-fuzzy-search.md; no held-out feedback used for tuning.

## Test results
Full automated suite passed **126/126**, no failures, skips or cancellations, duration 15.85s: 95 Phase 1–3/existing app regression tests plus 31 new (13 context, 7 search, 10 analyzer integration/normalization/gate, 1 held-out integrity). Typecheck passed. Local Next production build passed exit 0 (webpack compilation 7.5 sec, TypeScript 8.9 sec, static route generation and traces complete; existing routes preserved).

- Context: explicit negation scopes, uncertainty, prior/current resolved transitions, mixed durations, Bangla digits and number words, family/other subject, multiple intents, punctuation/scope and original evidence offsets.
- Search: exact canonical and alias evidence, phrase order/longest overlap, curated transliteration, swapped/omitted/extra letter, compact spacing, short-word gates, no crossing punctuation, cache version invalidation, configurable bounds, abort, repeated distinct spans, competing aliases retain both candidates.
- Analyzer: normalized NFC/grapheme UTF-16 map, Bangla script/sign preservation, no raw counters, English/Bangla/Banglish/mixed/unknown, invalid inputs, content hash pin, production/default audience disabled; end-to-end prompt examples including ৩ দিন, current denied after earlier headache, spelling variations, multiple symptoms and father/sister/mother; no selected legacy match when genuinely ambiguous.
- Integrity: 554 unique authored texts and IDs, valid independently annotated codes, language/category and label checks. Evaluation accuracy is separate from passing tests; see 21-search-evaluation.md for measured 54.95% recall and important deficiencies.

## Actual standalone developer demo output
Published development knowledge version 33000000-0000-4000-8000-000000000001.
- "Amar 3 din dhore matha betha but jor nai." → mixed (English connector but alongside Banglish words), self, symptom_description; headache span [17,28) present/current, alias, exact reported 3 days; fever span [33,36) negated/current, alias. Both text scores 1, not medical confidence.
- "আগে মাথা ব্যথা ছিল, এখন নেই।" → BN; historical headache, present in previous time, separate currentAssertion negated, normalized match span [4,14), subject unknown (no person supplied).
- "Amar babar matha betah ar kashi hocche." → Banglish, father; headache fuzzy score 0.9091, span [11,22), cough alias score 1, both present/current. Never attached to the patient's profile.
All return clinicalEvaluation:not_performed and safety unvalidated/recommendationsPermitted:false. The first prompt's desired language was Banglish; the implementation reports mixed because it observes the English connector, while still extracting correctly. A single lexical utterance with no experiencer remains explicitly unknown; richer subject clarification is still needed before live use.

## Safety and limitations
No live route imports the new code, no production activation, deployment, database access or migration, dependency or app/UI/auth/AppLink changes. Both development snapshot and analyzer refuse production mode. No clinical inference, treatments, prescriptions, medical clearance, medical confidence, triage recommendations, clinical rule changes or patient records. Development-only data are original unreviewed vocabulary. Hard limits protect processing from large inputs; conservative fallback is unknown/clarification. Fuzzy match and context evidence are linguistic only.

Phase 5 may proceed with Brain Studio/editable knowledge configuration and synthetic testing tooling, but not live healthcare usage. Low recall, false-positive contexts, ambiguity coverage, subject accuracy, and clinically reviewed language quality are explicit blockers to patient use. Future review with qualified clinicians, local language experts, licensed sources, independent test sets and additional safety phases is essential; no accuracy score constitutes medical validation. No threshold tuning against held-out results.
