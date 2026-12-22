# HCC Brain · Phase 2 — Configuration, safety and privacy

## Default disabled by design

No changes to .env.example, package.json, Next configuration, Vercel setup, HCCBD routes or database. There is no public Brain API. BrainEngine config={} defaults disabled and developmentMode=false. Even enabled + developmentMode is insufficient: process(rawInput) defaults production-patient, explicitly requires isolated-development caller, and NODE_ENV=production always refuses even that marker. Caller audience is a separate trusted invocation parameter, never a user input field. No live HCCBD route imports Brain library.

Config from src/lib/hcc-brain/config/config.ts strict schema or brainConfigFromEnvironment(env). Explicit read only; no dotenv, credentials, remote APIs. No environment changes made.

| Field | Optional environment setting | Validation / default |
|---|---|---|
| enabled | HCC_BRAIN_ENABLED | exact true/false; false |
| developmentMode | HCC_BRAIN_DEVELOPMENT_MODE | exact true/false; false |
| providerId | HCC_BRAIN_PROVIDER | reference ID; synthetic-fixture; must match injected provider id |
| supportedLanguages | HCC_BRAIN_LANGUAGES | comma-separated en,bn,banglish,mixed, 1..4 distinct; all four |
| search.mode | HCC_BRAIN_SEARCH_MODE | exact only; exact |
| search.maxCandidates | HCC_BRAIN_MAX_CANDIDATES | integer 1..20; 8 |
| knowledgeVersionId | HCC_BRAIN_KNOWLEDGE_VERSION | UUID; synthetic-development cc000000-0000-4000-8000-000000000001 |
| debug | HCC_BRAIN_DEBUG | exact true/false; false |
| timeoutMs | HCC_BRAIN_TIMEOUT_MS | integer 10..5000; 1000 (shared pipeline deadline) |

Invalid settings are rejected, no permissive coercion of arbitrary booleans, unknown config properties rejected. Engine catches malformed config and outputs fixed configuration-error in isolated development; production gate refuses before error disclosure. Provider mismatch and unknown version fail closed. Only synthetic draft reference snapshots allowed; approval/published statuses reserved. No new secret keys or production flags.

## Safety invariant (not clinical functionality)

The application currently has separate existing medical/urgent paths documented in Phase 1. Phase 2 does not alter, call, validate or replace them. UnvalidatedSafetyEngine evaluates no actual urgent-care rule. Returns blocked-unvalidated and recommendationsPermitted false for every candidate. Empty rules, missing knowledge, no match, fuzzy error, unknown status or incomplete context cannot return safe/cleared. Phase 2 output schema has no such status: not-evaluated/unvalidated/unavailable only. Rule engine executes nonclinical fixture markers through bounded typed predicates, never arbitrary code. All approved/published or medical-reserved rules and non-synthetic KBs rejected. Future approved-urgent disposition is a reserved short circuit, not a real evaluated emergency; suppress rules/mapping and return unavailable without medical claim. A safety component may never permit recommendations in Phase 2, runtime-validated literal false. Care mapping port always empty; engine validates empty result. Response templates fixed developer copy, English/Bangla; provider/injected text cannot affect output (only plan language). No medical recommendation, diagnosis, drug selection, dose, safety clearance, emergency assertion or genuine provider search from fixture data.

Future production safety/rules in Phase 6 per user prompt require qualified clinical reviewers, versioned provenance, medically reviewed expected outcomes and failure/uncertainty semantics; applicability, safety/medical accuracy and clinical sources remain unverified. Future multilingual Phase 4; persistent KB Phase 3; separate Studio publication and integration phases. No patient testing.

## Error handling

BrainError enum and stage wrappers map exceptions to fixed categories, preserve timeouts, never expose raw exception/stack or arbitrary payload:

| Category | Origin / safe disposition |
|---|---|
| invalid-input | strict validation fails → invalid-input, no candidates, safety not evaluated |
| unsupported-input | unsupported locale/unknown script or invalid language observation → unsupported; no assessment |
| knowledge-provider-failure | absent/malformed/changed version, checksum/reference/provenance violation, provider exception → unavailable; candidates none |
| search-failure | bad query port/candidate type/ID/score or exception → unavailable |
| safety-engine-failure | thrown or malformed safety result, permission true → unavailable safety; no downstream |
| rule-engine-failure | unsafe rule/evaluator or invalid output → unavailable |
| configuration-error | invalid config or provider selection → error, no provider calls |
| timeout | stage/shared budget exceeded → unavailable, AbortSignal cooperatively set, no partial result |
| internal-error | normalize/extract/context/care/response/internal exception → error/unavailable fallback, no clinical result |

Errors use fixed local copy and discard all candidates, questions and care IDs; a verified reference version retained if available in development. Request ID always UUID (generated when invalid), no raw input echo in logs/errors. Invalid/unsupported before safety are not evaluated, not clinically safe. Production block returns system-unavailable generic fixed text, no fixture fields, null version.

## Logging/privacy

StageEvent fields only requestId (UUID), stage (fixed enum), durationMs, engineVersion, verified knowledgeVersion UUID/null, errorCategory fixed enum. Logger no-op by default; optional injected developer logger. Debug logs all stages; failure events logged even when debug false, provided logger exists. Logs frozen and transport errors swallowed safely. No raw message, normalized text, expression, patient identifiers, history, source evidence, error message, credentials, metadata objects or response texts. Tests use fake private markers to verify absence. Demo prints its explicitly hardcoded synthetic input/output on local console (not a runtime logger or real healthcare use). No database, network, logs upload or records accessed. Config accepts no secret field. 
- Optional conversation/structured/location fields are bounded but not used beyond presence warnings; do not process real patient text.
- Immutable fixture version UUID/content hash and per-instance reuse reject drift; release metadata models draft/approved/published + predecessor, only synthetic draft loaded. Persistent DB version/rollback and reviewer audit deferred; no guarantee across engine restarts until durable Phase 3 store, no actual clinical publication.
- Production safety still depends on existing HCCBD, unchanged. Phase 1 issues unresolved. Future privacy review, least privilege RLS, consent/deletion/retention, redaction and synthetic review remain required. No production deployment or UI change.