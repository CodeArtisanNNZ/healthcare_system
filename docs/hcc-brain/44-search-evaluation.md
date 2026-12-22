# Phase 8 — Independent search evaluation

**Status: not ready for patient-facing symptom recognition.** This measures synthetic linguistic retrieval, not clinical accuracy, diagnosis, triage, or medical safety. No real data, production change, clinical rule activation or clinical validation occurred.

## Independent frozen corpus and process

Requested strata total exactly 1,000 independently authored text cases (not 1,050): EN 150, BN 150, Banglish 150, mixed 100, typo 100, negation 75, temporal/duration 75, multi 50, ambiguity 50, negative 50, subject/context 50. The English, Bangla and Banglish corpora were authored independently by separate contributors who did not inspect the tuning implementation. The supplemental strata were separately hand-authored before any evaluation. Each line has explicit lexical labels, including uncertainty, negative examples and alternate interpretations; no templates were multiplied into test cases. This is a small project-authored synthetic corpus, not a representative population sample or independently clinically reviewed data.

Frozen holdout SHA-256: e3474e2b43c5fe07df807459d3d667c05d18a05032619d7e3b2fbf9a4b754619. Exactly 1,000 case IDs and distinct normalized text. Separate 30-case tuning set SHA-256: 01df97aa634e4f45232b5aa9b0d260f857da85cef4bc5e06be38f5838cc65d48. No shared normalized utterance between tuning and holdout. Corpus parser and tests assert these invariants. Corpus files phase8-en.ts, phase8-bn.ts, phase8-bl.ts, phase8-supplemental.ts, phase8-tuning.ts, phase8.ts under evaluation/datasets.

1. Freeze both sets and their SHA-256 before running any metrics.
2. Measure original Phase 7 implementation (commit 43ccbd5) on separate tuning labels; launch baseline heldout measurement without inspecting results.
3. Implement limited fixes motivated only by observed tuning failures. Evaluate tuning again. Freeze the algorithm; do not tune using heldout failures.
4. Measure updated implementation on identical holdout and compare. Correct a reporting-only intent grouping key collision by rerunning both exact algorithms, not changing labels or tuning. Both use actual isolated PGlite development vocabulary version and content hash; 65 concepts and 325 aliases, no new medical dataset.

Runner scripts/hcc-brain-phase8-evaluate.ts, with --tuning or default holdout, and --baseline/--updated labelling. For reproducible baseline use the exact Phase 7 code commit while copying only the new dataset and runner into a disposable checkout. Final results are saved in evaluation/benchmarks/phase8-baseline.json and phase8-updated.json; separate tuning reports phase8-tuning-baseline.json and phase8-tuning-updated.json include original synthetic failures.

## Changes justified by tuning only

- Existing bounded exact, alias, reviewed development transliteration, compact spelling and Damerau-Levenshtein fuzzy stages remain. Added a small explicit lexical inflection/orthography list that must resolve to an exact existing versioned alias (e.g. coughed→cough, মাথায় ব্যথা→মাথাব্যথা, jwar→jor). No unconstrained stemming, phonetic replacement or inferred diagnosis.
- Added guarded abstention for explicit metalinguistic requests such as spelling/definition/translation of the word or phrase, including Bengali/Banglish markers. A clear accompanying symptom report is not blanket-suppressed. Unknown remains identifiable and does not imply symptom absence.
- Contracted negation cues, standalone family experiencers with local pronoun agreement, and present-perfect temporal distinctions corrected. No duration/negation/subject inference beyond explicit lexical evidence.
- Fuzzy thresholds and short-word limits preserved; tested prior insert/delete/swap, alias conflicts, short restrictions, punctuation, offsets, ambiguity refusal and production gates. Do not widen fuzzy acceptance to improve recall at expense of false positives.

Separate tuning P/R/F1 improved 68.18%/68.18%/68.18% to 100%/95.45%/97.67%; assertion 63.64%→95.45%, subject 54.55%→95.45%. The tuning set is deliberately targeted and this improvement is **not** evidence of generalization; fresh heldout below is controlling.


## Actual heldout results

The corrected final reports (same 1,000 text cases; expected 953 mentions) use knowledge projection SHA-256 59a064bc09a5c083ebbaa0671182925f1bbe4148bc4c49d567b6c0dffa1ab29c.

| Metric | Phase 7 baseline | Phase 8 update |
|---|---:|---:|
| Precision | 91.26% | 91.51% |
| Recall | 41.66% | 41.87% |
| F1 | 57.20% | 57.45% |
| Top-1 lexical candidate recall | 41.66% | 41.87% |
| Top-3 lexical candidate recall | 41.66% | 41.87% |
| Assertion accuracy | 40.19% | 40.82% |
| Exact duration accuracy | 63.16% | 63.16% |
| Subject accuracy | 38.93% | 39.35% |
| Temporal accuracy | 39.98% | 40.50% |
| Negative-case false-positive rate | 16.25% | 13.75% |
| Mention false-negative rate | 58.34% | 58.13% |
| Clarification frequency | 61.90% | 61.70% |
| Labeled clarification accuracy | 95.31% | 95.31% |
| Labeled unknown handling | 100.00% | 100.00% |
| Labeled alternative preservation | 0.00% | 0.00% |
| Language classification accuracy | 96.20% | 96.20% |
| Intent accuracy | 42.60% | 43.10% |
| Mean latency (ms) | 0.95 | 1.41 |
| p95 latency (ms) | 2.85 | 3.58 |
| True positive mentions | 397 | 399 |
| False positive mentions | 38 | 37 |
| Missed expected mentions | 556 | 554 |
| Negative cases with false positives | 13 | 11 |
| Negative cases | 80 | 80 |
| Positive cases missing at least one mention | 528 | 526 |
| Positive cases | 866 | 866 |
| Duration labels | 38 | 38 |
| Unknown labels | 10 | 10 |
| Ambiguity labels | 54 | 54 |
| Cases with one or more evaluation issues | 643 | 632 |

### Per-language metrics

Each cell is original → updated; strata split is independent of language totals. N/A = zero denominator.

| Language (n) | Precision | Recall | F1 | Top1/Top3 | Assertion | Duration | Subject | Intent | FP rate | FN rate | Clarification | Mean/p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| en (355) | 94.08%→94.74% | 42.31%→42.60% | 58.37%→58.78% | 42.31% / 42.31%→42.60% / 42.60% | 39.94%→41.42% | 40.00%→40.00% | 37.57%→38.46% | 43.38%→43.94% | 28.00%→24.00% | 57.69%→57.40% | 59.44%→59.44% | 1.03/3.14→1.46/2.80 |
| bn (265) | 88.29%→87.61% | 40.00%→40.41% | 55.06%→55.31% | 40.00% / 40.00%→40.41% / 40.41% | 39.59%→40.00% | 80.00%→80.00% | 37.55%→37.96% | 38.49%→39.25% | 16.00%→16.00% | 60.00%→59.59% | 66.04%→65.28% | 0.98/1.87→1.40/3.58 |
| banglish (280) | 91.30%→91.97% | 47.19%→47.19% | 62.22%→62.38% | 47.19% / 47.19%→47.19% / 47.19% | 46.07%→46.07% | 81.82%→81.82% | 45.69%→45.69% | 46.79%→47.14% | 10.00%→5.00% | 52.81%→52.81% | 58.57%→58.57% | 0.89/3.18→1.31/3.83 |
| mixed (100) | 88.24%→88.24% | 29.13%→29.13% | 43.80%→43.80% | 29.13% / 29.13%→29.13% / 29.13% | 27.18%→27.18% | 50.00%→50.00% | 29.13%→29.13% | 39.00%→39.00% | 0.00%→0.00% | 70.87%→70.87% | 69.00%→69.00% | 0.71/1.61→1.54/5.29 |

### Stratum-level counts and extraction

| Stratum | Cases | Baseline TP/FP/FN | Updated TP/FP/FN | Updated F1 |
|---|---:|---:|---:|---:|
| en | 150 | 37/1/113 | 37/1/113 | 39.36% |
| bn | 150 | 20/4/120 | 20/5/120 | 24.24% |
| banglish | 150 | 17/8/123 | 17/8/123 | 20.61% |
| mixed | 100 | 30/4/73 | 30/4/73 | 43.80% |
| typo | 100 | 78/1/22 | 78/1/22 | 87.15% |
| negation | 75 | 55/3/31 | 56/3/30 | 77.24% |
| temporal | 75 | 55/0/20 | 56/0/19 | 85.50% |
| multiple | 50 | 68/0/35 | 68/0/35 | 79.53% |
| ambiguity | 50 | 0/3/0 | 0/3/0 | N/A |
| negative | 50 | 0/13/0 | 0/11/0 | N/A |
| subject | 50 | 37/1/19 | 37/1/19 | 78.72% |

### Representative failures (unaltered heldout examples)

- en: “The headache is bothering me.” — expected ['headache'], observed ['headache']; issues subject:headache.
- bn: “কম্পিউটারের সামনে বসতেই আমার মাথাটা ধরেছে।” — expected ['headache'], observed []; issues miss:headache, assertion:headache, temporal:headache, subject:headache.
- banglish: “Laptop ta bondho korlam, amar mathata dhore geche.” — expected ['headache'], observed []; issues miss:headache, assertion:headache, temporal:headache, subject:headache.
- mixed: “Amar head এ ব্যথা, screen বন্ধ করেও আছে।” — expected ['headache'], observed []; issues miss:headache, assertion:headache, temporal:headache, subject:headache.

Remaining issues include sparse paraphrase coverage (dictionary 65 concepts), informal inflections and mixed-language phrases, mention boundary and subject attachment, residual metalinguistic false positives, unresolved vague ambiguity and partial temporal interpretation. The 54 ambiguity cases mostly require contextual clarification beyond a literal alias collision; 0 preserved all independently labeled alternatives. Do not invent alternatives or choose a highest-score candidate to inflate metrics. The unknown success rate is only 10/10 explicitly labeled unknown examples. No follow-up on these newly exposed examples was used to retune the implementation.

## Metric interpretation and readiness

Precision and recall use expected/observed lexical mention multisets, with ambiguous selected mentions excluded. Top-1/top-3 are retrieval recall over expected mentions and ranked candidate lists with a one-to-one mention constraint; these are not diagnosis accuracy or model confidence. Assertion/temporal/subject and exact duration metrics include missed mentions in denominators. Negative false-positive rate is per case with no expected mentions and no explicit alternatives, whereas false-negative rate is per expected mention. Clarification frequency is not accuracy; separate explicitly labeled clarification accuracy uses a smaller denominator. Intent accuracy checks whether the independently labeled intent is included in the output intent set, not exclusive classification. Latency is single-process actual measured analyzer time on local cloud PGlite-backed fixed snapshot; runtime variance and overhead differ from production. No medical validation, patient cohort, independent clinical assessment or true service integration. Prior Phase 4/context suite plus new tests 34/34 passed; these targeted tests are not the same as the independent holdout.

**Patient recognition readiness: FAIL.** Slight generalization improvement (F1 57.20%→57.45%) does not compensate for 58.13% missed expected mentions and 0% complete ambiguity preservation. Leave production disabled. Future work needs independently authored vocabulary expansions and contextual examples, then a new untouched holdout, stronger multilingual review, and separately qualified clinical validation before any patient use. No release or clinical activation recommended.
