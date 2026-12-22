# HCC Brain · Phase 1 — Existing Assistant and search flow

Baseline main e602dea2146467f01bb9acde64b2977cc5c71732. All line references refer to this commit. Observations are software/language audit, **not medical validation**. No live symptom submission, medical record, OpenAI request or vendor fetch was made.

## 1. End-to-end execution

~~~mermaid
sequenceDiagram
 participant U as Browser
 participant H as HealthcareAssistant
 participant API as POST /api/assistant
 participant PG as Supabase user RPC/RLS
 participant S as Privileged episode service
 participant L as Optional extraction API
 U->>H: Submit symptom/category/location
 H->>API: message + conversationId + last 8 messages
 API->>API: origin, currentUser, Active role, Zod, canonical location
 par concepts + triage
 API->>PG: match_symptom_concepts + resolve_doctor_triage_multi
 and direct concepts/episode
 API->>S: active dictionary and own active episode
 end
 opt unfamiliar doctor description and model enabled
 API->>L: current message + bounded context
 L-->>API: structured source-anchored extraction
 API->>PG: rematch revised text
 end
 API->>S: create/continue episode + upsert typed evidence
 API->>API: safety / clarification / decision
 alt urgent
 API->>PG: hospital+ambulance directory, area fallback
 else needs guidance
 API->>API: local follow-up template
 else routine search
 API->>PG: search_directory_filtered
 end
 API-->>H: reply, category, structured results, clinicalState, follow-up, urgent
 API-)S: after() save raw user/assistant messages and metadata
 H-->>U: render bubble/cards, emergency contacts or follow-up
~~~

| Stage | Verified production source | Input → output |
|---|---|---|
| UI entry | src/app/patient/page.tsx and src/components/healthcare-assistant.tsx:116–240 | React state, query, categories, location; sendMessage() appends user bubble, clears field, sets busy, generates UUID useRef, sends last 8 messages; no cross-tab durable client state |
| Auth + validation | src/app/api/assistant/route.ts:34–58,839–891 | origin must agree if supplied; currentUser() verifies auth/profile; rejects missing session 401 and inactive/non-patient/admin 403; strict Zod message trim 1–500 characters; six allowed categories; location <=100, whitelist healthcareLocations; optional UUID; history <=10 items, each +/- role 1–900; bad payload 400. Missing Origin still permitted. |
| Normalize | src/lib/symptom-language.ts:3–78 | NFC/lower, zero-width removals, curly quote conversion, Bengali digits to Latin, limited embedded alphanumeric substitutions, whitespace normalize, alias replace, one-edit English correction; detectLanguage(originalQuery) bn (any Bengali characters), Banglish (word regex), else en |
| Initial concepts | route.ts:525–561,900–956 | recognizeKnownSymptoms(normalizedCurrent), private service-role query active symptom_concepts by codes, specialty names, direct scores .95; concurrent user RPC match_symptom_concepts (1800ms timeout) returns up to 8; direct entries precede RPC, de-dup by code; error on RPC yields direct-only; direct missing rows omitted |
| Initial specialty/episode | route.ts:563–598,900–956 | user RPC resolve_doctor_triage_multi last 500 chars, 2200ms; optional active episode fetched by user+conversation and pending question; empty triage on error |
| Optional language extraction | route.ts:274–310,958–1012,1028–1041; lib/clinical-llm.ts:165–396 | enabled unless HCC_LLM_ENABLED false and API key present. Skip when likely pending follow-up, confident local score >=.9 plus specialty, raw emergency pattern, input outside 4–500. At most one OpenAI Responses call; strict JSON schema, Zod validation; text from original message source substrings; compact last 3 history messages <=240 each, episode context <=600, previous question. store:false, timeout 400–1500ms default1200. Model default in source gpt-5.6-luna; availability/config not tested. Extracts facts not direct user reply, fallback on failure. |
| Polarity | clinical-reasoning.ts:53–159; route.ts:1043–1050 | split clauses on but/and/etc. and punctuation; pick first containing matched alias; bounded pre/post negation or uncertainty; default present (no historical/experiencer class); confidence clamp .45–.99, >=1 maps .97, heuristic not clinical probability. |
| Episode continuity | route.ts:1052–1243 | likely follow-up if pending question and no strong different concept; LLM previous answer interpretation optional; new episode for explicit new problem, >=.78 LLM flag, different concept >=.82; close prior active; persist context up to last 1800 characters; user+conversation ownership when reading/updating; primary concept retained unless new episode |
| Evidence | clinical-reasoning.ts:162–296,418–477; route.ts:1244–1404 | select primary current/episode; extract first duration, generic severity/injury_timing/pain_location; concept evidence and LLM hints/duration/etc; follow-up answers; de-dupe by key; upsert episode_id,evidence_key with original source_text; retrieve existing evidence; get active questions for primary concept; one pending question from chooseNextQuestion. |
| Non-doctor history | route.ts:257–271,1405–1419 | heuristic only carries last 2 user messages for short follow-up phrasing; last 500 chars context; no doctor episode state |
| Safety | route.ts:312–361,1421–1542 | raw emergency-regex list EN/BN/Banglish; for doctor, remove absent aliases from normalized safety text, rerun triage if needed, combine optional model source-anchored signals, rule emergency notices, positive red-flag question answer; urgent closes episode, no follow-up, emergencyNumber=999. Otherwise choose required/priority questions or clarification. |
| Care category and search | route.ts:133–153,1544–1629 | urgent forces hospital/ambulance; questions/clarification => no rows; else triage specialty name becomes q (Medicine Specialist override for 11 common-coded concepts when not urgent), then directory. Search by selected location, nonmedicine only; nearby metadata from doctor RPC. Up to 6 rows; emergency up to 4 hospitals + 4 ambulances. |
| Directory adapter | route.ts:239–247,363–523; lib/data.ts:24–92 | filtered RPC, fallback legacy search + local location filtering, emergency fallback canonical nearby areas (up to 4) and all-area if no rows. Separate /doctors page uses typed directory filters directly. |
| Template + render | route.ts:600–837,1633–1666,1743–1810; component:95–218 and rendering sections 240–657 | resultFor, local naturalFollowUp/humanReply/unclearSymptomReply; typed response contains category, location, language, reply/triage, clinicalState, follow-up, results, urgent/999/resource links and directory URL. Client displays bilingual/Banglish reply, cards/buttons, emergency, disclaimer; never treats model text as end-user reply. Cache-Control private, no-store. |
| Log + error | route.ts:1668–1741,1815–1825 | Next after() service-role inserts raw originalQuery/reply, user id, conversation/episode, location, concepts, evidence, model configured/used metadata. Errors console.error + 503 generic text. After() failure only logs, not clinical outcome marker. |

Important: UI exposes only selected modes (other category enum values still accepted); modes should not be relied on as security boundaries. Assistant accepts client history as conversational context rather than verified medical record. Patient health_details / uploads are not passed into current clinical route; do not add automatic ingestion.

## 2. Inventory of current symptom/search implementations

| File/function | Input and method | Output / dependencies / limitation |
|---|---|---|
| src/lib/symptom-language.ts:normalizeConversationalText, recognizeKnownSymptoms, detectLanguage | hardcoded multilingual 20 concept entries with alias sets sorted longest first; Unicode letter/mark/number boundaries, regex replacements, 11 English one-edit fuzzy tokens, common-word exclusions | canonical text + concept codes; no numeric score except adapter assigns .95; English only edit fallback, no Damerau transpositions, multiword typo gaps; hardcoded, no admin edit |
| src/lib/clinical-reasoning.ts:classifyConceptMatches, conceptEvidence, extractGenericEvidence | direct/DB matches + text; clause regex polarity and generic attributes | mentions/evidence; repeated/conjoined/current vs historical and negated attribute risks, positions absent; not semantic diagnosis |
| same: isYes/isNo/isNotSure, isLikelyFollowUpAnswer, answerEvidence, isExplicitNewProblem, redFlagAnswerIsPositive, chooseNextQuestion, dedupeEvidence | pending question and reply; regex, options, length, latest keyed facts | heuristic answer/next-question; no multi-clause reconciliation, general text reply easily consumed as answer, negative token can suppress positive red flag |
| route.ts:matchClinicalConcepts | direct TS aliases mapped to DB code + pg_trgm RPC | blended uncalibrated scores; direct entries outrank richer DB concept results, known codes depend on DB row presence |
| SQL 031→032→033 match_symptom_concepts (latest checked file 033:7–109) | normalized aliases positional substring, token ratio, trigram | 8 distinct concepts, best alias each, score threshold .58; no word-boundary for substring; SQL runtime unverified |
| SQL 023/030/timestamped normalization variants normalize_symptom_phrase | Bengali spelling replacements, punctuation, spacing, regex transliteration variants | DB normalized strings; multiple successive definitions, latest filename 20260917202935 (introduced comments and patterns), actual production order unknown |
| SQL 011→013→20260917191116 resolve_doctor_triage_multi | rule/keyword + normalized/raw text; priority + matching strength group per specialty | up to 3 specialties, primary specialty, emergency_notice, patient_guidance; no polarity/temporal logic inside SQL |
| SQL 005→020 resolve_doctor_intent | exact specialty or keyword containment/fuzzy | one specialty, confidence, emergency notice; used by doctor search v3 except exact specialty. Legacy search can reintroduce term ambiguity |
| SQL 004 resolve_assistant_query, assistant_search_directory; search_aliases | category + alias/fuzzy and legacy keyword mapping | category canonical term and directory results; no current TS references found to these functions (retained legacy SQL surface, not asserted active) |
| SQL 001 search_directory, 002/006/007→018 search_directory_filtered, SQL 007/008/012/018/202612... dedicated directories | whitelisted entity, q/location/page and specialty/category | 24 rows/page; JSON substring fallback and doctor specialty/symptom rule lookup, fuzzy directory; current assistant explicitly calls filtered then legacy on error |
| route.ts:hasEmergencySignals, applyMedicineFirstRoute, humanReply, medicineFirstGuidance, redFlagNotice in lib/clinical-reasoning.ts | code-side regex red flags, concept code set, routing and template text | urgent or local guidance; overlaps DB emergency_notice and patient_guidance; clinical provenance needs review |
| lib/clinical-llm.ts:extractClinicalMessage, validatedLlmFacts | optional external extraction with strict schema + source substring check | symptom descriptors/polarity/attributes/safety and language/follow-up; source anchoring cannot prove truth, safety signal interpretation needs governance; no runtime call tested |

Code evidence includes hardcoded dictionaries, DB-driven symptom lists/rules, regex, exact matches, substring, limited token overlap/NLP, multilingual variants, fuzzy search and optional external language model. It is not a single engine today. No vectors/embeddings or semantic search library observed. Admin edits legacy symptom_rules only; changes to one path do not automatically revise other dictionaries and emergency patterns.

## 3. Fuzzy search and ranking details

| Implementation | Actual matching and score | Risks |
|---|---|---|
| TS oneEditAway (symptom-language.ts:37–64) | Same first letter; insertion/deletion/substitution edit exactly 1, length difference <=1; only ASCII token >=5; unique candidate among 11 canonical words; skip listed ordinary words and already exact; then boundary-based known symptom recognition | no transposition, multiword phonetic corrections or BN/Banglish fuzzy; distinct from explicit alias fixes |
| pg_trgm concepts (033:37–105) | substring 1.0 + <=.25 length bonus, token match ratio >=.66 gives .72 + .20 ratio, trigram max(word_similarity,similarity)>=.58 for alias len>=4 multiplied .78; all add routing_priority/5000; final score >=.58; per-concept best score and longer alias, top8 | candidate threshold != final score threshold; direct TS .95 is incomparable; substring inside longer term, duplicate aliases/multiple scripts, false positives, low recall if longer multi-symptom query |
| Multi-triage (20260917191116:88–205) | raw exact 1.15, normalized exact 1.12, containment 1+ <=.10/.08 bonus; if any exact, only exact rules; fuzzy len>=5 BOTH word_similarity>=.68 and similarity>=.50; average times .92 (normalized) or .88 (raw); sum strength*(1+min(priority,140)/220), then top priority, matched count, specialty name; top3; urgent if matched emergency row | synonyms can overcount same clinical signal, raw substring, uncertain/historical/negated may influence, exact suppression changes candidate set |
| Single intent (020:23–80) | exact/substring specialty, else keyword exact 1, contained .98, inverse substring .90 (q>=5); fuzzy BOTH similarity and word_similarity >=.72; rank match class, phrase length, priority, max sim | one route, no multi-polarity |
| Legacy alias resolver (004:107–205) | category alias, substring or similarity>=.30 or word_similarity>=.42, best match; similar symptom rule fallback | permissive; not called in current TS path, possible legacy callers |
| Doctor v3 (20261216221725:94–143) | normalized full name exact/prefix/contains, similarity>=.32 or word_similarity>=.50; query fields specialization, qualification, hospital_name, specialty name substring or word_similarity>=.45; exact specialty skips intent; location rank first then name match class, intent match then fuzzy desc, alphabetic UUID; 24/page | name vs symptom collision, location rank first, no live appointment availability, broad query exact specialty may still return unrelated name/field hits if specialty filter not explicitly provided |
| Hospitals v2 (008:196–251) | normalized name similarity>=.30 or word_similarity>=.46; category/departments/loc/address fields containment, word_similarity>=.43; exact category filter or department/name text; location_matches; exact/prefix/contains first, then fuzzy and name | fuzzy directory not diagnosis; bounded result pages; district/area aliases not geospatial |
| Caregivers v2 (008:255–302) | name similarity>=.32 or word_similarity>=.48; qualification/services/availability fields substring or word_similarity>=.43; exact/prefix/contains first then fuzzy/name | no verified availability |
| Medicine utils:rankResult (medicine-utils.ts:22–32) | URL allowlist + title token substring overlap, whole query bonus +10, per term +2, /product/ or /medicine/ +4 | no edit distance; helper not called by main live seller path |

PostgreSQL pg_trgm extension installed by migration 004/005/007 in extensions schema. Current runtime versions, collation and installed functions unverified. Candidate scans with positional/token/fuzzy OR and normalize each row can be expensive; no prod timings or threshold tuning here. Phase 2 should keep retrieval separate from confidence and safety, calibrate per language/candidate type from labeled synthetic set; don't repurpose directory thresholds as clinical confidence.

## 4. Controlled language tests (actual outputs)

Ran Node v24.24.0 native TS strip import of pure production functions, verified blob hashes for symptom-language.ts and clinical-reasoning.ts against baseline. For each synthetic input: normalizeConversationalText(), recognizeKnownSymptoms(), detectLanguage(); build fabricated match records from known codes (score 0.95; normalized_query set to normalized text; no real DB IDs or records), call classifyConceptMatches(); extractGenericEvidence(raw input), matching route's raw-input evidence call (1327–1332). This isolates the deterministic JS path. **No full endpoint, SQL RPC, optional model or medical correctness implied**. Additional DB alias matching could recover misses. Repro instructions below; no external accounts.

| Synthetic input | Detected language | Known codes / polarity | Generic evidence |
|---|---|---|---|
| I have a headache. | en | headache present | — |
| Amar matha betha. | banglish | headache present | — |
| আমার মাথা ব্যথা। | bn | headache present | — |
| Matha betah. | banglish | none | — |
| Amar jor nai. | banglish | fever absent | — |
| Amar age kashi chilo. | banglish | cough present (!) | — |
| 3 din dhore matha betha. | banglish | headache present | duration 3 day(s) |
| Amar matha betha ar kashi hocche. | banglish | headache present; cough present | — |
| No fever but chest pain | en | fever absent; chest_pain present | — |
| ৩ দিন ধরে মাথা ব্যথা | bn | headache present | none (!) |
| Maybe fever | en | fever uncertain | — |
| No cough and fever | en | fever present; cough absent | — (ambiguous scope) |
| No fever yesterday but fever today | en | fever absent (!) | duration Today; injury_timing Today |
| I have a sore throt. | en | sore_throat present | — |
| I have feveer | en | fever present | — |
| I have a couch | en | none | — |
| I am painting | en | none | — |
| My head hurts | en | none | — |
| headache for 2 days and cough for 3 weeks | en | headache present; cough present | only duration 2 day(s) (!) |
| no weakness but severe breathing difficulty | en | breathing_difficulty present; general_weakness absent | severity Severe |
| My cough is gone | en | cough present (!) | — |
| I had a cough yesterday | en | cough present (!) | duration Since yesterday |
| very good today | en | none | duration Today, injury_timing Today (!) |
| Amar matha beta and jor nai | banglish | fever absent; headache present | — |

24 observations; not pass/fail clinical labels. Red-flag answer helper additional 4 synthetic calls: Yes→true, No→false, Not sure→false, “No weakness but severe breathing difficulty”→false. That last result is an isolated helper outcome and does not prove endpoint outcome (route also runs independent emergency regex and RPC). Flag for clinical reviewer and future mixed-positive/negative regression fixtures. “Matha betah” remains normalized unchanged; Bengali digits normalize correctly into "3 দিন ধরে headache" but duration extractor receives original text and lacks Bengali numeric unit handling; historical/resolved symptoms currently can look present; repeated conflicting symptom same code uses first clause. Not all variants missing TS are missing DB. No accuracy percentage claim.

Reproduce from repository root (Node >=22 with TS stripping supported; ran Node24) as a local synthetic command only:

~~~js
import { normalizeConversationalText as norm, recognizeKnownSymptoms as rec, detectLanguage } from './src/lib/symptom-language.ts';
import { classifyConceptMatches as classify, extractGenericEvidence as evidence } from './src/lib/clinical-reasoning.ts';
const input = 'Amar jor nai.';
const normalized = norm(input);
const fixture = rec(input).map((x,i) => ({concept_id:'fixture-'+i,code:x.code,canonical_name:x.alias,canonical_bn:null,matched_alias:x.alias,normalized_query:normalized,score:0.95}));
console.log(detectLanguage(input), normalized, classify(normalized,fixture), evidence(input));
~~~

Separate existing npm test run: 27/27 pass, 0 fail, ~22.17s overall; includes 1 PGlite security test for 001_initial only, regression negation+follow-up test, symptom-language, autofill, medicine utility. 5 test files. No all-migrations or integration clinical test coverage. No remote API or production DB read. Exact full endpoint outputs, SQL thresholds on production data, LLM quality and documented qualified clinical review remain unknown.

## 5. Doctor vs medicine integration

Doctor discovery: src/app/doctors/page.tsx → lib/data.ts:queryParams caps q 160/location100/specialty120/page1..10000 → search_doctors_directory_v3(q,location_filter,specialty_filter,page). Specialty UUID in doctors.specialty_id references specialties.id, distinct from name/free text specialization. Doctor locations represent chambers and ordered area fallbacks; location dropdown static src/lib/locations.ts, SQL location_matches and area fallback. Only Active doctors returned, available_days/time are display strings not schedules/availability filtering. HCC Brain should return structured care intent (reviewed specialty UUID or null, confidence reason, urgency, location preference selected by user), use existing server directory adapter with explicit specialty filter; do not choose an individual physician or create bookings. Exact doctor name queries should remain a distinct directory intent, not treated as symptoms. Preserve appointment routes.

Medicine paths:
1. Assistant requested medicine uses normalizedCurrent (160 chars) and directory JSON substring: medicines.name, generic, strength/status are SQL fields; no confirmed medicine-specific spelling correction or brand/generic separate ranking in active path. Name likely brand/catalog display; no explicit separate brand column. If urgent wording matched even non-doctor category can switch to emergency. Legacy search_aliases category medicine is not invoked by active route.
2. /medicines page requiresUser, passes q<=1000 to LiveMedicines. POST /api/medicines/search route.ts:8–62 checks origin if present, auth.getUser only, q<=1000. parseMedicineQueries splits newline/comma/semicolon, whitespace, case de-dup, 2..100 char strings, max10. searchMedicineList (medicine-search.ts:31–90,254–372) fetches encoded searches for Arogga, MedEasy, ePharma; Osudpotro and Chaldal pharmacy handoff only, no invented live prices. Reads structured product metadata or matching listing text, timeout 4500ms per request, no-store, manual confirm pack/strength/stock, incomplete totals null, cart handoff false. found:true even if missing price/fetch failure means link availability assumption not confirmed availability. No separate generic lookup, brand disambiguation or fuzzy algorithm here. /medicines/[id] displays catalog and recorded offers; separate from external fetch. medicine-utils rankResult exists, no current call in seller search.
3. HCC Brain can propose a catalog name alias/candidate for **information retrieval** with confirmation for ambiguity, exact strength/form/pack kept, no inferred substitution, prescribing, selection from symptoms, diagnosis or dose guidance. User-entered medicine strings only in vendor search, prevent sending symptom narrative/history. Preserve existing price status, links and authoritative confirmation. See 04 and 05 for safeguards.

## 6. Existing clinical provenance

Clinical migrations explicitly say routing not diagnosis. Timestamped 20260917202935 includes WHO/CDC/NHS/provider source comments; 029 emergency migration comments refer to CDC stroke/emergency guidance. These are provenance hints, not per-rule versioned evidence or qualified clinical approval. Many hardcoded TS patterns, generic guidance templates and SQL seed rows have no documented reviewer/source at rule level. The audit did not verify these sources' clinical applicability or current patient-facing safety. Do not publish new rules, tune thresholds clinically or modify medical advice in Phase 1.
