# Private Assistant lexical training v1
Base c29651b4b2ec93356c89ab348ee748a5b8dbd819. The 8 relevant original private Assistant/API/engine/UI/test files were verified against the GitHub blob hashes. This is a deterministic linguistic vocabulary expansion and contextual matching improvement, not machine-learning model training, a clinically reviewed dataset or a clinical release.

## Change
- Original unreviewed lexical vocabulary extended from 65 concepts/325 aliases to 80/499: +15 concepts and +174 alias rows, preserving prior stable IDs, original provenance and all old labels. New source has original development-only translations, no clinical claims, no clinical rules, no mapping or advice. Schema limits ≤200 concepts / ≤500 aliases.
- New explicit menstrual wording labels are late, missed, irregular periods, menstrual cramps, heavy flow and spotting, plus other linguistic observations. Ambiguous “period off”/“মাসিক বন্ধ”/“mashik bondho” stays clarification rather than an inferred condition; independent mentions retained. No medical action or diagnosis. A deliberately conflicting “heavy head” alias returns the two lexical alternatives, marked uncertain. New temporal cues cover last night, still, recurring morning/daily wording. Existing fuzzy distance/threshold budgets unmodified.
- Actual owner-only test chat shows wording clarification, alternatives and explicit duration wording; consent, origin, user verification, quota, 500-character input limit, clinical gate, standard Assistant and production integration remain unchanged. The development seed version UUID changed; no private Neon workspace or editable knowledge connection was changed.

## Evaluation
Same private entry function analyzeBundledSeed on both versions, not a public API. Prior 1000-case Phase8 corpus copied unchanged; new separate 64-case hand-authored synthetic holdout was written independently before inspecting training changes, 16 per language, and verified no exact utterance overlap with old holdout. Labels are not clinical ground truth. No holdout failure examples were used for tuning. Vocabulary and development acceptance examples were authored separately from the holdouts. Original Phase8 labels were normalized for evaluation's assertion/temporal enums; matched-only context denominators differ from the full original Phase8 evaluation. Exact baseline/updated JSON in companion docs; latency local analyzer only, system load and cache state can affect timings.

| Corpus | Precision before → after | Recall before → after | F1 before → after | Negative-case FP rate |
|---|---|---|---|---|
| Prior 1000 | 91.51 → 91.28% | 41.87 → 45.02% | 57.45 → 60.30% | 13.75 → 13.75% |
| Fresh 64 | 85.71 → 87.10% | 37.50 → 42.19% | 52.17 → 56.84% | 10 → 10% |

Prior 429 true-positive, 41 false-positive, 524 missed mentions after versus 399/37/554 before. Fresh 27/4/37 after vs 24/4/40 before. Old overall recall +3.15 pp, fresh +4.69 pp. Old ambiguity alternative coverage remains 0 among the labeled ambiguous examples; separately authored exact-conflict development test passes. Fresh matched-only temporal and subject rates decreased (66.67→50.00%, 70.83→62.96%); more recognized terms do not guarantee accurate context. No clinical output in any of 1,064 examples on either version. This is not suitable for public patient symptom recognition, and certainly not for clinical recommendations. Preserve clinicalEvaluation not_performed and recommendationsPermitted false, standard patient Assistant behavior, private verified owner-only access. Clinical review still required.

## Reproduction
Run npm install, npm run typecheck, npm test, npm run build; node --import tsx scripts/brain-training-evaluate.ts (uses frozen prior and fresh fixtures); node scripts/brain-training-api-fixture.mjs (loopback-only fictional auth/DB, no actual user). Baseline reproduces by copying the evaluator/training vocab and fixture into a disposable exact c29651b source tree with old bundled-seed. Raw labels are synthetic and intentionally retained; no private data.

## Scope
No main merge, deployment, real patient record access, clinical logic, paid service, actual booking, SMS, billing, DB changes or Neon hosted pilot changes in this task. A private owner-only rollout can be reviewed separately if tests pass; clinically unsafe/general activation remains blocked.
