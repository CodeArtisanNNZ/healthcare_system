# HCC Brain · Phase 2 — Processing pipeline

The isolated development BrainEngine coordinates structured module ports. One deadline/AbortSignal across all stages, logs only fixed operational stage events (debug or errors). Each stage executes through Pipeline.run and maps failures to explicit categories. Tests verify stage order and short circuits; no live HCCBD endpoint uses this.

~~~mermaid
flowchart TD
 A[process raw input and trusted audience] --> G{Isolated development caller and NODE_ENV not production?}
 G -- no --> X[System unavailable / no fixtures]
 G -- yes --> C{Valid enabled dev config and provider selection?}
 C -- no --> X2[Unavailable or configuration error]
 C -- yes --> V[1 Validate input]
 V --> N[2 Normalize NFC and whitespace; preserve original]
 N --> L[3 Language script hint]
 L --> U{Supported input and language?}
 U -- no --> R0[Unsupported; clinical status not evaluated]
 U -- yes --> EX[4 Complete expression placeholder]
 EX --> K[Resolve versioned synthetic knowledge snapshot]
 K --> M[5 Exact phrase/alias match]
 M --> CT[6 Context presence flags, no interpretation]
 CT --> SA[7 Independently evaluate safety placeholder]
 SA --> S{Safety unavailable or reserved urgent?}
 S -- yes --> F[Blocked unavailable; no clinical guidance]
 S -- no --> Q{Unique exact fixture result?}
 Q -- no --> CL[Ambiguous; developer clarification only]
 Q -- yes --> RU[8 Synthetic declarative rule evaluation]
 RU --> CAT[9 Care mapper unavailable and empty]
 CAT --> RESP[10 Fixed developer response]
 F --> RESP
 CL --> RESP
 RESP --> OUT[Strict BrainOutput with uncertainty and no clinical permission]
 V -. validation failure .-> E[Fixed safe error / unavailable]
 N -. error .-> E
 K -. error .-> E
 M -. error .-> E
 SA -. error .-> E
 RU -. error .-> E
 RESP -. error .-> E
~~~

### Stage contract table

| Stage | Input → output | Current implementation or reserved |
|---|---|---|
| validate | unknown → validated BrainInput | Zod strict validation, nonblank, sizes, IDs, role text history not trusted clinical data |
| normalize | string → original and NFC/whitespace normalized text | no punctuation removal, no spelling/digit substitution, no clinical interpretation |
| language | normalized + preference → script hint | Latin→en unless explicit Banglish, Bengali→bn, both→mixed, another letter script or no matching script unknown; no true language inference; config support check |
| extract | normalized text → single full expression | placeholder, not symptom extraction or semantic processing |
| knowledge | configured UUID + provider → deep-frozen valid draft synthetic snapshot | version schema, content hash, uniqueness/references, no source calls outside port |
| match | complete expression + snapshot + limit → exact candidates, ambiguity flags | exact/alias equality only, score 1 text-only, distinct IDs; strict candidate validation |
| context | validated input + candidate list → presence flags | ignored optional context/structured symptoms/location, warns; no negation, history, duration, clinical state |
| safety | typed candidate/language/context → blocked-unvalidated or blocked-unavailable/reserved future urgent | independent interface, no medical rules; permission always false; unknown/unmatched doesn't mean safe |
| rules | unique synthetic candidate + draft rules → synthetic marker IDs, zero clinical rules | evaluated only for unique synthetic match; declarative bounded AND/OR/NOT; otherwise short circuit |
| care-category | synthetic rule output and candidate → unavailable/empty IDs | no doctor/hospital/medicine mapping, no service call |
| response | outcome + locale preference → fixed template plan validated, fixed EN/BN developer text | no model, no action or clinical guidance, fixed synthetic question if ambiguous |

Pipeline order in exported PIPELINE_STAGES includes explicit knowledge substage between extract/match. For early unsupported/invalid requests no further stage runs. For no match or ambiguity, context and independent safety are still evaluated, rules/care skipped, clarification returned. For unavailable safety/reserved future urgent disposition, no rules/care, candidates discarded and response unavailable. Reserved future urgent **does not** assert urgency or produce advice from an unvalidated Phase 2 port. Safety exceptions abort all downstream work and return unavailable. Error handling always clears candidates; a verified reference version is retained if known (except production gate never sees one).

Deadline check before and after every stage and race against abort; port can cooperate with signal; if a noncooperative asynchronous port continues after timeout, caller still receives bounded failure and no result, no side effects intended. Synchronous long-running future code can block event loop; avoid unbounded operations, enforce resource isolation for future untrusted plugins. No actual external IO at this phase.

### Synthetic example

Input: requestId cc000000-0000-4000-8000-000000000099, message "fixture alpha", languagePreference "en". Expected output: processingStatus success-text, detectedLanguage en, candidate fixture-alpha "Fixture Alpha (not a symptom)", exact textSimilarityScore 1, negation/context unknown, duration absent, knowledgeVersion cc000000-0000-4000-8000-000000000001, safety unvalidated/recommendationsPermitted false, uncertainty true clinical-unvalidated, careCategoryIds empty, development-only response. This is not a symptom diagnosis or assurance.

Request "fixture shared" produces ambiguity with two fixture IDs and fixed synthetic clarification. "fixture alph" never auto-corrects (no fuzzy implemented). Any actual symptom-like input is unmatched or unsupported by these invented fixture labels; no treatment or diagnosis. Default process(rawInput) without explicit isolated development audience yields unavailable, zero candidates/knowledge; production NODE_ENV blocks even explicit dev flag.

Future phases should attach source spans, versioned clinical facts and candidate calibration, reviewed safety/rules and response mapping. Do not hook into live Assistant until authorized and validated.