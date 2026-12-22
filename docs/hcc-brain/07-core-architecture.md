# HCC Brain · Phase 2 — Core architecture

**Development foundation only. Not a clinically validated product.** Not imported by the production Assistant, no API route, UI, database migration, AppLink, auth, directory service, configuration or application dependency changes. No optional or mandatory AI API. Approved base [Phase 1 audit commit 690655b](https://github.com/CodeArtisanNNZ/healthcare_system/commit/690655bcd319b94664957ab7714b6d23621c4a62), parent main e602dea; production state independently verified READY on the same main SHA.

## 1. Decision and scope

Use a modular TypeScript core in src/lib/hcc-brain within the existing Next.js App Router app. Existing TypeScript strict config, Zod, node:test and tsx support this with no packages added. Constructor dependency injection and ports separate processing from knowledge retrieval, UI and data services. Runtime-only dependencies: Zod and Node crypto/process/AbortController; no Supabase/Next/web API client import. The future server adapter can replace in-memory fixtures with a least-privilege PostgreSQL/Supabase reader. No changes to existing src/app/api/assistant/route.ts (1,825 lines), healthcare-assistant component, auth (currentUser/requireUser), src/lib/data.ts directory and specialty helpers, medicine-search helpers, app-level middleware, booking, patient records or migrations. Separate AppLink branches are not merged.

Phase 1 evidence was reread: 03 migration-derived schema and unverified live state; 02 deterministic multilingual dictionary, DB triage, optional LLM and episode logging; 04 critical risk matrix; 05 integration design; 06 roadmap. Phase 2 does **not** reuse medically meaningful rules because they lack verified clinical approval. It processes invented fixture labels only; no medicine suggestion, diagnosis, guidance or clinical clearance even on exact match. A fixed development-only result is a software demonstration. Later phases must separate fuzzy candidates from evidence and approved safety decisions.

## 2. Module map (source under src/lib/hcc-brain)

| Path | Implemented responsibility |
|---|---|
| index.ts | development entry exports for engine, config, contracts and errors only |
| core/brain-engine.ts | isolated caller gate, config, injected interface composition, ordered stages, data validation, safe short circuits, strict output |
| core/pipeline.ts | one deadline, AbortSignal, stage-local failure mapping, metadata-only logging; BRAIN_ENGINE_VERSION=0.2.0-dev |
| core/processing-context.ts | replaceable context port; explicitly uninterpreted flags only (no negation/duration/history inference) |
| contracts/input.ts | strict bounds, request UUID, language preference, optional context and structured input |
| contracts/symptom.ts | validated candidate, reference symptom/alias schemas, reserved future methods and typed duration |
| contracts/output.ts | distinct processing outcomes, uncertainty, safety and literal no permission for care recommendations |
| contracts/clinical-rule.ts | bounded strict declarative AND/OR/NOT and predicates; source/reviewer/status/priority/version fields; clinical actions reserved only |
| contracts/knowledge-provider.ts | versioned provider interface and schemas for all required reference tables; no database access |
| knowledge/fixture-provider.ts | frozen fake Alpha/Beta development labels, aliases, dictionary, fake specialty mapping, clarification/template definitions, one draft nonclinical rule |
| knowledge/loader.ts | provider boundary validation, unique IDs/references, synthetic-only scope, immutable content hash, version drift detection |
| language/processor.ts | NFC + whitespace normalization preserving original and punctuation; script hint and explicit Banglish preference, not NLP |
| search/search-engine.ts | complete-expression extractor placeholder, exact normalized entire phrase/alias lookup, candidate cap/ambiguity; no fuzzy/semantic implementation |
| safety/safety-engine.ts | independent interface returning blocked/unvalidated by default; no clinical rules |
| rules/rule-engine.ts | synthetic predicate evaluation records internal marker only; rejects non-draft or reserved clinical scope |
| adapters/service-ports.ts | doctor, specialty, hospital, medicine information and location interfaces, care mapping placeholder always unavailable |
| responses/response-engine.ts | fixed English/Bangla developer-only templates; injected interface can only select a bounded plan |
| config/config.ts | Zod config, safe defaults and explicit env parsing (see 10) |
| errors/brain-error.ts | fixed safe error categories, no raw exception propagation |
| utils/immutable.ts | recursive freeze, deterministic key-sorted JSON SHA-256 reference content hash |
| scripts/hcc-brain-phase2-demo.ts | executable fixed synthetic request using actual BrainEngine; not an HTTP/production entry point |
| tests/hcc-brain-phase2.test.ts | isolated contract/engine/failure/security-oriented tests, npm test includes this file |

All clinically relevant fields are architectural interfaces; no published medical rules, linguistics dictionaries of real symptoms, clinical knowledge migration or diagnosis. The development provider exposes all required getters; dictionary, specialty, follow-up and response definitions are loaded/validated but **not** interpreted as clinical reference content. No generated user text is rendered from the provider or injected response planner. Care mappings never result in actual specialty search. Follow-ups only fixed synthetic clarification if ambiguous.

## 3. Dependency inversion and data lifecycle

~~~mermaid
flowchart LR
 Demo[Fixed synthetic demo / tests] --> Engine[BrainEngine]
 Engine --> Config[Validated configuration]
 Engine --> Ports[Injected ports]
 Ports --> Lang[Foundational language]
 Ports --> Search[Exact fixture search]
 Ports --> Knowledge[Versioned provider]
 Knowledge --> Fixture[Immutable synthetic fixture]
 Knowledge -. later Phase 3 .-> DB[Future Supabase reference reader]
 Ports --> Safety[Unvalidated safety]
 Ports --> Rules[Synthetic rule evaluator]
 Ports --> Response[Fixed developer response]
 Ports --> Care[Unavailable care mapper]
 Engine --> Output[Strict BrainOutput]
 HCCBD[Existing Assistant / app] -. not connected .-> Engine
~~~

Provider interface is replaceable; tests inject a different implementation with a new version. Content hash is computed over validated reference bundle with sorted object keys and stable array order; loader verifies hash, records observed immutable ID→hash per instance, rejects same ID mutation; snapshots deep-frozen after parse. Version status types draft/approved/published, immutable UUID, replacement pointer. Only synthetic draft accepted; no complete persistent version or rollback mechanism. A future durable release ledger must enforce immutability across process restarts, editor/publisher separation, references, authorization, audit and transactional active pointer/rollback. Phase 2's checksum is integrity consistency, not signature or clinical trust.

## 4. Existing integration points, reserved

- src/app/api/assistant/route.ts:839–891 authentication/validation and :1743–1814 JSON adapter; must remain unchanged now. Future feature flag and controller may call Brain only after independent clinical/privacy approval and preserving access. 
- src/lib/auth.ts currentUser/requireUser and src/lib/supabase/server.ts existing role/session; no user identity field in Brain input. Controller eventually binds authorized role; do not duplicate identity or store patient context in KB.
- src/lib/data.ts directory(entity,q,page,location,filters) for doctors/hospitals; lookups(table) for specialties and catalog. Future ports adapt to real functions without exposing private contacts, exact specialty filters and user-chosen location. Existing doctor ranking/search untouched.
- src/lib/medicine-search.ts parseMedicineQueries/searchMedicineList and source links/price checks remain independent; future MedicineInformationPort for *user-confirmed names* only. No clinical selection/prescribing/dose/substitution. No live adapter invocation or automatic booking.
- src/lib/locations.ts current static selector; future LocationFilterPort may validate explicit user choice. No inferred patient location.
- Brain Studio under existing /admin shell is reserved, not implemented. No migrations; do not read health_records, patient_health_details, chats or episode evidence for development.
- Advanced multilingual logic reserved Phase 4 per user's Phase 2 prompt; full safety/clinical rules Phase 6; Phase 3 is isolated persistent knowledge foundation, after separate approval.

## 5. Developer entry

From checked-out review branch with locked deps: node --import tsx scripts/hcc-brain-phase2-demo.ts. Fixed synthetic fixture input only, exit nonzero if text-match success with blocked clinical status not returned. No user text arguments, secrets, network, file records or patient access. npm test and npm run typecheck. Production NODE_ENV or omitted/production-patient caller always blocks even if HCC_BRAIN_ENABLED is true; library defaults disabled. See 08–11. Stop after Phase 2 review before Phase 3.