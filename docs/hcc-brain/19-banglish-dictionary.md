# Banglish vocabulary and explicit variation rules

## Existing vocabulary
Phase 3 introduced 65 original development symptom concepts and 325 aliases: each concept has one English canonical alias, one Bangla canonical alias, one Banglish transliteration, one English synonym, and one Banglish spelling example. Consequently the original alias dataset comprises 130 English, 65 Bangla and 130 Banglish aliases. These are unreviewed original lexical examples, not medically validated terminology or a clinically approved dataset. Phase 4 does not add medical rules, change database rows, or approve sources.

Examples in the existing bundle:
| Concept | Banglish terms |
| --- | --- |
| headache | matha betha; matha byatha |
| cough | kashi; kasi |
| fever | jor; jvor |
| blocked nose | nak bondho; nak bondo |
| dry cough | shukna kashi; sukna kasi |
| toothache | dat betha; daat byatha |

The search builds a version-keyed index from the verified KnowledgeSnapshot (including active aliases, with retired concepts excluded by the published database provider). All languages remain searchable: language detection supplies descriptive evidence, not a blocking language filter.

## Phase 4 explicit variants
`src/lib/hcc-brain/language/banglish-processor.ts` holds a development-only list, supplied as the default `transliterations` setting to `multilingualSearchConfigSchema`. Each rule is a complete phrase expression, its target exact Banglish dictionary expression, and optional stable symptom ID. The target is looked up exactly in the versioned knowledge index; an absent target creates no candidate. There are no unrestricted consonant/vowel substitutions, phonetic class expansions, or learned language model.

| Input | Existing target |
| --- | --- |
| matha batha | matha betha |
| mathay betha | matha betha |
| kaashi | kashi |
| jhor | jor |

These four variants came from the requested development examples, not clinical review. They must not be described as reviewed or safe medical rules. A user-configured list is schema validated (max 100 exact mappings, 120 chars per expression, optional ID up to 80 chars). A mapping that targets multiple existing concepts preserves alternatives and requires ambiguity handling; an optional valid symptom ID can narrow a lexical mapping. The configuration is injectable for future Brain Studio testing but no Studio UI, approval workflow change, or permanent DB write occurs in Phase 4.

## Context, spelling and ambiguity

- `jor hoise` and `jor asche` match the existing `jor` term; the suffix stays in the original sentence for independent context processing.
- `matha betah`, `matha bethaa` and `kasii` are candidate lexical corrections from bounded adjacent transposition/insertion/deletion search, not additional rules.
- `mathabetha` and Bengali `মাথা ব্যথা` can match a dictionary phrase through identical compact spelling, without stripping Bengali marks or changing meaningful characters.
- Exact alias conflicts are retained; fuzzy alternatives near the best text score are reported, not replaced by a diagnosis or probability.
- No term is automatically written back to the knowledge base from user input. Unknown expressions remain unknown, and future dictionary edits would go through Phase 3 version/review governance.

Banglish spellings vary greatly by speaker and informal typing. The curated list is narrow and intentionally incomplete. Regional lexical review, ambiguous-vocabulary testing, independent annotator agreement and approved version publication are future prerequisites. None of these lexical matches establishes a symptom as present, confirms a condition, or permits treatment.
