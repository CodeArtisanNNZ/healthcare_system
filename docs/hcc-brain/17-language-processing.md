# HCC Brain · Phase 4 — Multilingual language-processing architecture

Verified base: Phase 3 HEAD 51986d7f55502b4df0557bcf38ad03f4b0ce9929. Existing Phase 1 audit, Phase 2 contracts/pipeline and Phase 3 provider/schema/65-concept vocabulary retained. No UI, Assistant route, auth/subscription, AppLink, production DB, paid API or clinical-rule changes. The Phase 2 patient gate and synthetic-only KnowledgeLoader are unchanged; the new developer analyzer is not a production engine.

~~~mermaid
flowchart TD
 A[Explicit isolated synthetic developer caller] --> B[Phase 2 strict BrainInput validation]
 B --> C[NFC grapheme normalization + original offset map]
 C --> D[Token and sentence language evidence]
 D --> E[Versioned exact / alias / normalized / transliteration / bounded fuzzy index]
 E --> F[Ranking and ambiguity]
 F --> G[Context per mention]
 G --> H[Structured lexical output, uncertainty, no clinical evaluation]
 H --> I[Conservative Phase 2 compatible projection]
 H --> J[Aggregate numeric counters]
 K[Phase 3 published development DB provider snapshot + verified hash] --> D
 K --> E
~~~

## Normalization
`src/lib/hcc-brain/language/normalizer.ts`: uses Intl.Segmenter grapheme clusters and NFC; lowercase Latin, Bengali digits ০–৯ to ASCII, collapse whitespace (original span retained), punctuation kept as explicit tokens. Original text and a UTF-16 span map for every normalized UTF-16 code unit are preserved. Example input "  AMAR  ৩ দিন ধরে মাথা ব্যথা।" normalizes to "amar 3 দিন ধরে মাথা ব্যথা।"; each token maps back to original slice. Do not strip Bangla vowel signs or joiners. Mixed adjacent scripts are retained and classified mixed. A Latin triple-or-longer repeated-character variant is merely an optional cue; actual search only uses bounded dictionary-supported alternatives (see 18). The old Phase 2 normalization remains unchanged.

## Language evidence
`language-detector.ts` combines token script, EN/romanized-Bangla cue vocabulary, and exact dictionary tokens from Phase 3. Token-level language en/bn/banglish/mixed/unknown. Sentence detection derives a hint from aggregate evidence; Latin text with no distinctive cue stays unknown, both EN/Banglish evidence or Bengali plus Latin meaning is mixed. Ambiguous/unknown words are not forced. Detection never blocks cross-language search. Lexical evidence cached in a WeakMap keyed on immutable snapshot; search index separately invalidates on version + digest. A script hint is not proficiency or medical meaning.

## Structured result
`development-analyzer.ts` requires explicit isolated-synthetic-development audience, denies NODE_ENV=production and requires a hash-verified published development database snapshot without rules or mappings. It accepts Phase 2 BrainInput (message max 500) and ignores identity, location and conversation-history processing; no access to patient profiles. Search settings have validated upper bounds; the effective input limit is the stricter of Phase 2 and configured search limits. Returns request/version IDs, language evidence, intents, subject, original span, text similarity/evidence, alternatives, assertion, temporal state, duration, intensity, uncertainty and clarification. Output is always clinicalEvaluation:not_performed, safety:unvalidated, recommendationsPermitted:false. Unknown expressions never imply nothing is wrong. The compatibility projection uses symptomMatchSchema, excludes ambiguous/uncertain matches and drops new duration types (seconds/minutes, approximate/relative) that Phase 2 does not support; full lexical representation retains them. No clinical decisions are made.

The explainable structure (original input, normalized text, token and negation offsets, candidate scores and rejected evidence, elapsed time) is developer-only and synthetic-only. No public endpoint, persistent logging, raw text analytics or automatic dictionary promotion. Counters are numeric aggregates: requests, invalid, unknown, ambiguity, clarification, unknown-language, budget exceedance, unmatched token count, comparisons and total processing time. A future Studio can present only authorized, sanitized synthetic diagnostics.

## Known limitations
Rule-based lexical recognition cannot infer arbitrary paraphrases, semantic intent, subtle negation, mixed-language context or unstated subject reliably. Bangla spelling normalization retains meaning rather than conflating letters. Evaluation is independent, not clinical validation. See 21 for measured limitations and 20 for context details. Phase 5 can improve knowledge management and review tooling; patient-facing activation is out of scope.
