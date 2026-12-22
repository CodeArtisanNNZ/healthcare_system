# HCC Brain · Phase 2 — Testing and completion

**Scope:** technical development-only software tests; no clinical validation, patient testing, production API/database/vendor traffic, OpenAI calls, actual emergency outcome or medical accuracy asserted. No production behavior changed. Approved Phase 1 branch/commit 690655bcd319b94664957ab7714b6d23621c4a62 used as parent; existing main e602dea2146467f01bb9acde64b2977cc5c71732 and Vercel production verified before work.

## 1. Environment, commands and actual results

Isolated local copy of Phase 1 branch, Node v24.24.0, npm ci using existing lockfile and no dependency/config edits. Commands were run from that checkout without real patient data, database credentials or a third-party AI API.

| Command | Actual outcome |
|---|---|
| npm ci --cache /tmp/brain-p2-npm --no-audit --no-fund | succeeded using repository lockfile; npm reported existing proxy/config and install-script warnings; no dependencies added |
| npm run typecheck | Initial run failed on 3 test-only TypeScript errors (Next's readonly NODE_ENV typing, assignment/deletion). Fixed test by scoped Record view and restoration; rerun succeeded with no type errors; runtime and dependencies unchanged. |
| node --import tsx --test tests/hcc-brain-phase2.test.ts | 38 tests, 38 pass, 0 fail, 0 skipped (~4.76s) |
| npm test | 65 tests, 65 pass, 0 fail, 0 skipped (~23.54s): 27 existing + 38 new |
| node --experimental-test-coverage --import tsx --test tests/hcc-brain-phase2.test.ts | 38 pass, zero fail; V8 measured new imported hcc-brain modules: lines 98.80%, branches 91.70%, functions 94.27% |
| NODE_ENV=development node --import tsx scripts/hcc-brain-phase2-demo.ts | success exit; exact actual JSON summarized below |
| npm run build | PASS (exit 0), Next 16.3.4 webpack compiled in 45s; TypeScript 23.7s, five static pages generated, traces finalized; existing /api/assistant and /api/medicines/search routes present, no Brain API route. A string scan of compiled app/static/chunk assets found no fixture-alpha or HCC_BRAIN_ENABLED marker. |

Coverage limited to the isolated new module test import tree; not all HCCBD, integration, clinical rules or DB code. Uncovered branches include some fallback/malformed-input paths, which should be expanded before later phases. Source tree verification confirms existing HCCBD files unchanged. Existing PGlite test builds only an ephemeral synthetic schema; migrated production grants and live schema still unknown. No production functional smoke test was run because UI and API not touched and owner prohibited production activation.

## 2. Tested acceptance cases

| Test group | Actual checked behavior |
|---|---|
| Strict valid/invalid/empty | exact fixture returns one valid candidate with score 1, no context/negation inferred; unknown patient ID key rejected; malformed raw ID not echoed; empty/blank/oversized message rejected |
| Unicode and scripts | NFC Cafe + combining accent, tab/whitespace; punctuation preserved; whitespace-normalized full fixture matches, punctuation changes no match; Bangla fixture alias, Banglish explicit preference, mixed-script fixture; unsupported script and configured languages fail explicitly |
| Exact lookup and ambiguity | exact/alias separate, no approximate matching ("fixture alph"), no substring or real symptom matches ("I have a headache", "no fixture alpha"); shared alias two candidates, candidate cap does not convert ambiguity to unique success; fixed clarification only |
| Context/structured/location | flags only; previous/structured inputs aren't interpreted or carried into results; raw prior text not emitted |
| Knowledge | injected replacement provider with new UUID accepted; snapshot deep-frozen and SHA-256 contentHash verified; missing version rejects; changed content under same UUID in instance rejects even with recomputed hash; published status, reserved clinical scope, invalid checksum rejects |
| Pipeline | exact recorded sequence validate → normalize → language → extract → knowledge → match → context → safety → rules → care-category → response; ambiguity skips rules/care; unique synthetic only reaches nonclinical evaluator; no actual care mapping |
| Failures | provider exception fixed category not raw text, search exception and fabricated/non-exact output rejected; safety exception yields unavailable with no candidates/permission and no later stages; unavailable and reserved urgent block; rule error stops; response injection extra text rejected; noncooperative provider timeout bounded caller and no partial result |
| Declarative logical rules | schema-valid OR/NOT and existing AND fixture, synthetic marker and zero clinical rule results; rejects arbitrary eval, extra code field, cycles and over-depth tree; no executable external expressions |
| Configuration | disabled defaults, exact env booleans/ranges/mode only; malformed flags/unknown keys/fuzzy setting/duplicate language rejected; config error standardized |
| Production and privacy | default process() patient audience denied even development enabled; explicit production-patient denied; NODE_ENV=production with isolated flag denied; provider getter call count zero; no fixture candidates/questions/version; logs field allowlist and raw private-test-marker exclusion; throwing logger noninfluential |
| Output schema | unsafe safety status or true permission invalid; out-of-range score, nonempty care categories, production unavailable payload with fixture candidates and invalid nested context role rejected |

The full suite's 27 prior tests still passed, including symptom-language, existing negated/symptom recognition regression, doctor autofill, medicine utility and early DB/RLS/storage security fixture. No new assertions claim medical truth or replace existing symptom rules.

## 3. Actual synthetic execution

Actual immutable fixture request returned by the executable runner:

~~~json
{
  "input": {
    "requestId": "cc000000-0000-4000-8000-000000000099",
    "message": "fixture alpha",
    "languagePreference": "en"
  },
  "output": {
    "requestId": "cc000000-0000-4000-8000-000000000099",
    "processingStatus": "success-text",
    "detectedLanguage": "en",
    "candidates": [
      {
        "symptomId": "fixture-alpha",
        "canonicalName": "Fixture Alpha (not a symptom)",
        "matchedExpression": "fixture alpha",
        "method": "exact",
        "textSimilarityScore": 1,
        "negationStatus": "unknown",
        "contextStatus": "unknown"
      }
    ],
    "followUpQuestions": [],
    "safety": {"status": "unvalidated", "recommendationsPermitted": false},
    "careCategoryIds": [],
    "uncertainty": {"present": true, "reasons": ["clinical-unvalidated"]},
    "knowledgeVersion": "cc000000-0000-4000-8000-000000000001",
    "warnings": [
      "development-only", "synthetic-knowledge", "language-script-hint-only",
      "safety-unvalidated", "no-clinical-rule-evaluation", "no-care-category-mapping",
      "synthetic-rule-evaluated"
    ],
    "response": {
      "audience": "development-only",
      "language": "en",
      "text": "Development-only: one synthetic fixture text matched. This is not a medical finding or clinical clearance."
    }
  }
}
~~~

No reliable duration was inferred, no real symptom matched, no actual medical rule executed and no care-category identifier selected. "success-text" is purely lexical fixture success. The nonclinical rule marker doesn't create a medical finding. This runner takes no real message arguments and performs no network IO.

## 4. Unresolved issues / next phase (only after approval)

Production activation is disabled and intentionally not connected to current Assistant. Phase 2 safety placeholder cannot clinically classify patients. Banglish is a locale hint, not accurate NLP; no real multilingual dictionaries, negation/duration/temporal understanding, fuzzy/semantic search, real medicine selection, approved clinical rule or published KB, no real specialty mappings, no Brain Studio or live adapters. Source historical schema drift (doctor hospital_name), migration ordering and production RLS, clinical provenance and privacy remain Phase 1 unverified issues. Content hash consistency and per-instance ID reuse guard are not durable governance or signed content; future persistent storage must enforce atomic approval and immutable rollback. No full clinical or real-patient E2E testing, production log scan, load test or proof of medical accuracy. No new dependencies/infrastructure required yet.

Phase 3 recommended after owner approves: design isolated versioned KB/schema and reference-only repository, reconcile staging schema metadata & migrations with synthetic data, durable draft/approved/published lifecycle, source provenance and reviewer permissions, version-pinned immutable snapshots/rollback readiness; preserve current code and production permissions. Advanced multilingual/fuzzy and clinical rule/safety phases require separately approved scope and clinician/privacy signoff (latest Phase 2 prompt allocates advanced language Phase 4 and full clinical/safety evaluation Phase 6).

## 5. Acceptance and Git

Completed: modular core and interface files, testable pipeline, replaceable provider, synthetic fixture execution, validated configuration, failure categories, conservative safety, metadata-only log tests, 65 passing automated tests, existing source/config unchanged, production gating, these 07–11 docs. No code merged or deployed, no production modifications; Git branch hcc-brain/phase-2-core requested. Version/ref and any automatic preview cancellation results provided in completion handoff (Git commit's own hash cannot be embedded in its contents). Existing Git-integrated Vercel may automatically start a preview on branch publish; monitor/cancel before readiness, verify main prod remains unchanged; do not change project settings. Stop at Phase 2 awaiting owner approval.