# HCC Brain private lexical expansion v2

Source baseline: production 99342440a808e96375823e5b2de205425d112260; eight relevant source files verified against GitHub blob hashes. This is deterministic multilingual lexical matching, not machine learning training, medical diagnosis, a clinically reviewed knowledge base or patient release. The owner asked for approximately 1,000 meaningful concepts, 1,000 English, Bangla and Banglish expressions each, and no invented information.

## What is included, and what is not

824 total distinct coded lexical concepts; 766 are symptom/observable finding labels and 58 are separately identified **explicitly reported laboratory findings, not symptoms**. The 80 existing core labels preserve IDs and provenance; 285 new subjective symptoms and 401 new observable findings are distinct author-drafted linguistic labels, not clinically verified ontology concepts. No diagnosis, threshold, medical decision rule, safety clearance, specialty mapping, medication, dosage, or clinical interpretation. Unreviewed translations and semantic categories require human review.

Five separate author shards: head/ENT 180, trunk 180, skin/limbs 175, cognition/functional/reproductive 150, reproductive/breast 70; an additional 58 reported-result terms based on ordinary analyte names. Total 813 candidate rows; 744 new concepts after consolidating 69 overlapping rows into aliases, including six initially overlong expressions shortened for format without changing meaning. 103 natural equivalent-wording triples were added as aliases, never counted as new concepts. All accepted rows passed format, IDs, and exact functional checks; no remaining rejected rows. Separate counts do not imply professional terminology validation.

| Measure | V1 → V2 |
|---|---:|
| Total lexical concepts | 80 → 824 |
| Symptom/observable concepts | 80 → 766 |
| Explicitly reported test findings (not symptoms) | 0 → 58 |
| Alias rows | 499 → 3,202 |
| Unique normalized English expressions | 1,071 |
| Unique normalized Bangla expressions | 1,031 |
| Unique normalized Banglish expressions | 1,099 |

The 3,201 unique language-specific surfaces differ from 3,202 mappings because "heavy head" deliberately has two possible labels. No duplicate aliases counted as additional unique expressions. Original project-authored Bangla and Banglish translations remain unreviewed. Source data, consolidation decisions, generated catalog and reproducible ingestion provided; no external copyrighted terminology dataset was copied.

Explicit lab-result labels only refer to what a test reportedly says; no numerical ranges or interpretations. Generic analyte names were checked against NLM MedlinePlus: [understanding lab results](https://medlineplus.gov/lab-tests/how-to-understand-your-lab-results/), [CMP](https://medlineplus.gov/lab-tests/comprehensive-metabolic-panel-cmp/), [CBC](https://medlineplus.gov/lab-tests/complete-blood-count-cbc/), [differential](https://medlineplus.gov/lab-tests/blood-differential/), [urinalysis](https://medlineplus.gov/urinalysis.html), [lipid tests](https://medlineplus.gov/lab-tests/cholesterol-levels/), [TSH](https://medlineplus.gov/ency/article/003684.htm) and [CRP](https://medlineplus.gov/lab-tests/c-reactive-protein-crp-test/). These links support the existence of test/analyte terms, not the draft translations or any diagnosis.

## Technical changes

Only the explicit immutable bundled owner corpus uses a 1,200-concept / 5,500-alias validated snapshot schema. Original Phase2/3 smaller clinical knowledge contracts are unchanged; no production database or editable hosted pilot migrations. Referential checks, version/hash, duplicate identifiers and published/clinical mapping rejection enforced. Prebuilt version-pinned exact/compact and fuzzy length-bucket indexes, language hint cache, no cached user messages. Full index covers entries globally; no first-N truncation. Fuzzy comparison budget 30,000 and time target 250ms; 8-word maximal phrase. Newly drafted concepts use more conservative .90 text-similarity floor, old threshold unchanged. Fuzzy still intentionally rejects neutral connectives, very short/unsafe matches and ambiguous wording. A budget-limited result is clarification, never a clinical conclusion. Private endpoint authorization, verified owner, synthetic consent, quota and origin unchanged. Explicit clinicalEvaluation=not_performed and recommendationsPermitted=false. Standard patient Assistant unchanged; no production activation performed here. Immutable lexical catalog accessor supports separately scoped owner selector integration.

## Test evidence
Exact functional tests are not independent natural-language/medical accuracy.

| Mechanical unique expression coverage | Passed / tested |
|---|---:|
| EN | 1,071 / 1,071 |
| BN | 1,031 / 1,031 |
| Banglish | 1,099 / 1,099 |
| Total | 3,201 / 3,201 |

All intended IDs/ambiguity alternatives preserved for the exact indexed phrases; zero extra labels, budget overruns, or clinical outputs. Local warm exact analyzer p95 approximately 0.42 EN, 0.51 BN, 0.43 Banglish ms. Real actual last catalog concept ("reported bacteria in urine") exact matches all 3 languages; its intentionally ineligible typo fails due to neutral-word fuzzy restrictions. Eligible near-tail typo "reported high CRPP" matches within eight comparisons. 99/100 mechanical near-tail typos, p95 0.72ms, max 14 edit comparisons, no budgets exceeded or clinical outputs. Separate artificial 1,000 nonmedical scale-token fixture verifies the 1,000th ID without pretending there are 1,000 medical concepts; cold preparation ~105ms. No HTTP latency or clinical performance implied by local analyzer timing.

### Independent natural-language accuracy

No holdout failure was used to tune this expansion. 1,000 prior and 64 prior fresh heldouts byte-preserved, exact hashes confirmed against V1. Additional 156 new author-independent synthetic cases (52 each EN, BN, Banglish) used independent labels written without implementation or other author shards; reconcile exact canonical/code/alias before first call, 21 unmapped distinct labels/30 expected occurrences counted as misses (never dropped).

| Test corpus | Precision V1→V2 | Recall V1→V2 | F1 V1→V2 |
|---|---:|---:|---:|
| Prior 1,000 | 91.28→91.39% | 45.02→45.65% | 60.30→60.88% |
| Prior 64 | 87.10→87.10% | 42.19→42.19% | 56.84→56.84% |
| New 156 | 82.05→83.33% | 19.75→21.60% | 31.84→34.31% |

New independent V2 counts 35 TP / 7 FP / 127 FN; ordinary negative FP 2/12 unchanged, explicit clarification 8/8, ambiguity alternative coverage 0/3 unchanged, matched subject 20/35 (57.14%), temporal 33/35 (94.29%), assertion 34/35 (97.14%). EN recall 9.43%, BN 28.85%, Banglish 26.32% on new corpus. Prior 1,000 negative false-positive rate 13.75% unchanged; labeled clarification 95.31→93.75%; ambiguity alternative preservation remains 0. Prior64 unchanged. No clinical output in any corpus. Low recall remains severe and demonstrates why vocabulary coverage cannot be called clinical or general natural-language accuracy.

Actual loopback private API: 4 fictional successful requests (late period BL; new Bangla double image; final English reported urine bacteria; ambiguous period off clarification) plus anonymous/cross-origin/non-synthetic denied, expected quota calls 4 and zero unexpected fixture requests. No real credentials, patient records, bookings, SMS, AppLink or write to actual database. 10 focused tests verified preserved IDs, catalog immutability, count/category, tail index, schema caps, duplicate IDs, published/clinical rule/mapping rejection; full regression/build result reported separately.

## Reproduce and review

- `python scripts/brain-v2-ingest.py` from repository root with dependencies installed generates v2-catalog.ts and consolidation JSON.
- `node --import tsx scripts/brain-v2-coverage.ts` exact/typo and artificial capacity checks.
- `node --import tsx scripts/brain-v2-prior-evaluate.ts` old heldout comparison.
- `node --import tsx scripts/brain-v2-independent-evaluate.ts` independently authored new cases; compare V1 frozen knowledge to V2.
- `node scripts/brain-v2-api-fixture.mjs` actual loopback verified-fictional owner API.
- `npm run typecheck`, `npm test`, `npm run build`.

Reports JSON alongside this document, all synthetic. Never deploy to ordinary patients or infer clinical safety from these tests. Only a separate owner-private synthetic rollout is eligible for review. Hosted Neon pilot/editable workspace remains unchanged.
