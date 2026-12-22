# Phase 4 — Context recognition

Status: isolated development-language module, not medical interpretation. No new clinical rules, patient records, healthcare actions or deployed routes.

## Pipeline boundary

`src/lib/hcc-brain/language/context.ts` accepts original text and lexical search mentions with exact UTF-16 `start` and `end` offsets and `originalExpression`. Invalid spans throw instead of shifting or silently assigning context. Generic input properties (e.g. stable concept IDs, ranking evidence and alternative candidates) remain intact in the output. Context processing does not turn an uncertain lexical candidate into a verified medical fact.

```mermaid
flowchart LR
  S[Original text + matched mention spans] --> B[Clause boundaries and adjacent spans]
  B --> N[Scoped assertion and temporal cues]
  B --> D[Duration and intensity cues]
  B --> E[Experiencer cues]
  S --> I[Multi-intent lexical classifier]
  N --> O[Structured linguistic evidence and uncertainty]
  D --> O
  E --> O
  I --> O
  O --> X[Development output; no clinical evaluation]
```

## Strategies and outputs

- Unicode-aware cue boundaries use letter, mark and number character classes; Bengali vowel signs are not treated as word separators. English matching is case-insensitive. Original cue strings and offsets are returned; no cue text is rewritten.
- Negation: nearby prefix/postfix cues are limited by punctuation, conjunctions and adjacent mentions. Examples include English no/not/without, Bangla নেই/নাই/হচ্ছে না, Banglish nai/nei/hocche na. A prefix denial can carry through an explicit OR/NOR list; uncertain AND or comma scope marks the other mention unknown, not automatically present. Contrast/affirmation separates denials. "Not only" is not a denial.
- Temporal values: `current`, `previous`, `resolved`, `recurring`, `hypothetical`, `unknown`. Previous symptoms are not made current by reusing the same lexical ID. When a historical report is followed by a clear statement of current absence, preserve historical assertion/temporal values and add a separate `currentAssertion: negated` with a resolved transition and cue evidence. A vague or contradictory clause retains uncertainty. Hypotheticals without explicit denial and bare interrogatives have unknown assertion.
- Duration: digit conversion is a parsing-only operation; original Bengali/Latin digits and text are preserved. Recognized units are seconds, minutes, hours, days, weeks, months, years. Common number words are supported in English, Bangla and Banglish; ranges produce approximate duration without pretending a single number is known. Exact/approximate durations include positive numeric value and unit when supported; relative phrases such as kal theke, গতকাল থেকে and last month retain the source phrase without inventing a value. Competing durations are marked uncertain. Durations are assigned to the local clause/mention and never dropped into every mention automatically.
- Intensity: literal expressions such as খুব বেশি, ektu, mild, moderate and severe are copied from user input. They are not medical severity ratings, risk labels or urgency decisions. Multiple conflicting intensity cues yield uncertainty.
- Experiencer: family-specific possessive phrases outrank self markers, with explicit self/father/mother/sister/brother/other/multiple/unknown values. Subject can carry over within a soft conjunction but resets after a sentence break without new evidence. Multiple distinct explicit subjects produce overall multiple; no patient-profile write occurs.
- Intents: independent, explainable lexical signals for symptom description, doctor/hospital search, medicine information, appointment, caregiver, ambulance, general healthcare information, greeting and unknown. Multiple signals are returned without selecting or performing actions. Merely mentioning a service name is not permission to access it or book anything.
- Output carries assertion, temporal context, optional duration/intensity, experiencer, original evidence spans, uncertainty, and optional historical-to-current transition for each mention. A lexical match remains separate from clinical truth.

## Synthetic test examples

| Input | Linguistic context |
| --- | --- |
| Amar jor nai but kashi ache. | self; fever mentioned/negated; cough mentioned/present |
| আগে মাথা ব্যথা ছিল, এখন নেই। | headache previous/present, explicit current denial via resolved transition |
| আমার ৩ দিন ধরে মাথা ব্যথা আর কাশি 2 hours. | respective durations 3 days and 2 hours |
| দুই সপ্তাহ কাশি, kal theke jor | cough 2 weeks; fever relative duration kal theke |
| Amar babar matha betha ar kashi ache but amar boner jor nai. | father/father/sister; overall multiple |
| no fever and cough | fever negated; cough unknown, unclear scope |
| fever and cough nai | fever unknown; cough negated, unclear scope |
| if fever or cough? | hypothetical mentions, unknown assertion |
| cough for 3–4 days | approximate days range, no fabricated single numeric value |

Focused test file: `tests/hcc-brain-context.test.ts`. Verified 13 pass / 0 fail on isolated Node/tsx run. Overall language metrics and cross-language holdout examples are evaluated separately in Phase 4's evaluation suite; these tests are focused behavioral regression cases, not statistical accuracy claims.

## Known limitations and future governance

These are lightweight, language-specific lexical patterns, not full syntactic or discourse parsing. Longer unpunctuated clauses, nested negation, sarcasm, unusual dialects, spelling variations in cue words, compound relatives, pronoun/coreference across sentences and complex duration-to-mention attachment may remain uncertain or be interpreted incorrectly. Bengali spelling variants are explicitly enumerated; no unchecked transliteration of contextual cues. Temporal and duration evidence is bounded by clause separators, so implicit ellipsis can be missed. Bare lexical labels are treated as mentions, with default current/present only in ordinary declarative fragments; downstream safety must not interpret such flags as clinical verification. Context patterns are code-level configuration for the isolated development module; future Brain Studio can expose reviewed cue dictionaries after governance design. Never extend these lexical outputs into diagnosis, medication selection or triage without independent approved clinical logic and validated tests. No production change or medical validation is implied.
