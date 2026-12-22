# Phase 4 — Explainable multilingual search

## Boundaries
Language retrieval only. The engine is a new isolated developer module, never imported by the live Healthcare Assistant. It consumes an already verified immutable KnowledgeSnapshot; no database query, AI API, medical probability, clinical interpretation, advice, or action is produced. Unreviewed development vocabulary remains unreviewed. Fuzzy alternatives require human/contextual review. Context evidence is explicitly `not-evaluated` at the matching stage; the independent language context processor supplies interpretation.

## Pipeline and implementation

- `search/multilingual-search.ts`: validates configurable limits, builds canonical/alias, compact whitespace and fuzzy buckets from the snapshot. Cache key is version UUID plus content hash. The cache is a single-entry per-engine cache; loading a new key replaces the old index.
- `language/banglish-processor.ts`: four explicitly authored development-only phrase mappings. Each must point to an existing entire Banglish dictionary expression; no substring phonetic rewriting.
- `search/fuzzy-matcher.ts`: Unicode code-point Levenshtein, restricted Damerau-Levenshtein / Optimal String Alignment (OSA), and trigram Dice similarity for calibration.
- `evaluation/benchmarks/fuzzy-calibration.ts`: separate 36 labeled lexical comparison pairs and reproducible timings. They are not additional dictionary entries.

Given original UTF-16 offsets and normalized word tokens, form contiguous phrases within punctuation boundaries. Match canonical terms and exact aliases first, preserving conflicts even if canonical and alias names coincide. Complete longer exact phrases win over nested shorter phrases. Then try identical compact Unicode strings, controlled repeated Latin letter runs of >=3 only (one/two copies and exact dictionary match), explicitly configured transliterations, and finally OSA fuzzy matching in unmatched spans. Conjunctions/number/punctuation are never removed. Span matching includes individual tokens and contiguous multi-token phrases.

Rank each span by text similarity, then exact/alias priority, then stable ID. Preserve unique candidate IDs; near-tied candidates require clarification. Whole exact matches lock related token positions: no fuzzy pass revisits an exact span. Repeated identical phrases remain distinct UTF-16 offsets until context-aware downstream deduplication. An unambiguous exact match is not run through fuzzy matching. Unknown inputs are not medical clearance.

The fuzzy search requires a same-script, same-token-count candidate, first character match, only one altered token for multiword phrases, and up to two edits. Short queries of 4–6 characters require at least 5 characters in the target, same leading two code points, at most one edit; 1–3-character words do not fuzzy match. Ordinary connective stopwords do not initiate fuzzy searches. These gates avoid some confusable ordinary words but are not a universal lexical classifier. Score = 1 - OSA distance/max Unicode code-point length for fuzzy. Exact and deterministic normalization/explicit aliases receive lexical equivalence score 1; separate evidence lists actual character similarity, token overlap, word-count completeness, dictionary locale, and explicitly unassessed context. No score is clinical confidence or disease likelihood.

## Default config (schema-validated)
| Setting | Default |
| --- | --- |
| Fuzzy enabled | true in isolated development only |
| Fuzzy threshold | 0.78; per-language overrides may only make it stricter |
| Short threshold | 0.75 with additional short-word gates |
| Minimum fuzzy length | 4 Unicode code points |
| Max edits | 2 (short 1) |
| Compact phrase minimum | 5 chars |
| Max phrase window | 6 tokens |
| Max candidates per span | 5; ambiguity gap 0.05 |
| Max mentions | 20 |
| Max comparisons | 15,000 |
| Max input | 1,200 UTF-16 units; 128 tokens |
| Timeout | 250ms, cooperative check |
| Canonical / alias priority | 5 / 4 |
| Transliteration | explicit phrase map, max 100 entries |

AbortSignal is checked in each stage and comparison loop. Input limits reject instead of silently truncating; malformed offsets are rejected. If budget expires during a fuzzy span, that partial ranking is discarded, and the report explicitly flags budget exhaustion; earlier exact matches are retained but not characterized as complete. The config does not enable any clinical stage. Search report is internal only and must not be logged, persisted or exposed via a public route.

## Algorithm comparison and calibration

Compared the same independent 36 pairs (18 positive lexical typos, 18 negatives, across English, Bangla and Banglish) for Levenshtein, OSA Damerau and trigram Dice. These are deliberately small calibration data, not held-out performance evidence. Each timing used 1,000 iterations over all 36 pairs on the isolated development computer, measured with performance.now(); raw pair comparison only, not end-to-end latency.

| Algorithm | Threshold | TP | FP | FN | TN | F1 | Avg ms/pair |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Levenshtein | .75 | 18 | 3 | 0 | 15 | .9231 | .00481 |
| Levenshtein | .78 | 14 | 2 | 4 | 16 | .8235 | .00481 |
| Levenshtein | .85 | 10 | 0 | 8 | 18 | .7143 | .00481 |
| OSA Damerau | .75 | 18 | 3 | 0 | 15 | .9231 | .00693 |
| OSA Damerau | .78 | 16 | 2 | 2 | 16 | .8889 | .00693 |
| OSA Damerau | .85 | 14 | 0 | 4 | 18 | .8750 | .00693 |
| Trigram | .75 | 8 | 0 | 10 | 18 | .6154 | .00606 |
| Trigram | .78 | 5 | 0 | 13 | 18 | .4348 | .00606 |
| Trigram | .85 | 0 | 0 | 18 | 18 | .0000 | .00606 |

Selected OSA for adjacent transpositions (e.g. betah), with calibrated .78 threshold and additional conservative runtime restrictions. .75 short threshold retained because fevr and kasii require one edit and short-word safeguards; raw scores alone permit false positives. Fuse.js would add a dependency and uses different scoring; not implemented/benchmarked. pg_trgm is database-specific, not currently required by Phase 3, and would require DB access/migration; not installed/benchmarked. Token overlap alone cannot recover many one-word typos and is evidence, not a standalone acceptance rule. The comparison is not a clinical, production, or independent external evaluation. Full held-out evaluation is documented separately.

Reproduce:
```sh
node --import tsx --input-type=module -e 'import {calibrate} from "./src/lib/hcc-brain/evaluation/benchmarks/fuzzy-calibration.ts"; console.log(JSON.stringify(calibrate(),null,2))'
node --import tsx --test tests/hcc-brain-phase4-search.test.ts
```

Focused tests: 7/7 passed in observed isolated run (~1.84s), canonical and alias evidence, multiple offsets, Bangla whitespace, explicit Banglish variants, missing/add/swapped chars, short ordinary-word rejection, punctuation barrier, ambiguity alternatives, version-index invalidation, validation, disable switch and abort. This is a partial focused search suite, not the aggregate Phase 4 test report.

Known limitations: lexical vocabulary is small, English/Bangla/Banglish aliases not independently reviewed; same leading-character typo cannot fuzzy match, multiword errors in multiple tokens are intentionally rejected, lexical matches in quoted/hypothetical instructions still require independent context assessment, script compatibility cannot distinguish all Latin-script languages, and ambiguity ranking does not resolve medical meaning. Unicode code points preserve vowel marks but are not always linguistically equivalent grapheme units; no deletion of Bengali vowel signs is applied.
