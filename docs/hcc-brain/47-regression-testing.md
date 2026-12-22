# HCC Brain Phase 8 — regression testing

## Scope, legacy guard fixes, and reproducibility

All tests use invented lexical/role fixtures and a local database; no production credentials, patient data, external clinical models, pharmacy seller searches, appointment submissions, AppLink, charges or SMS. The initial production source tree and all Phase7 baseline ancestry were established in 43. Clinical authorization always remains off.

Two narrow defects were found by source inspection in otherwise unchanged legacy app paths:

1. `src/app/api/medicines/search/route.ts`: page access used active-profile `requireUser`, whereas API checked only raw auth user and did not deny inactive profiles. RC uses `currentUser()` with explicit inactive 403 before parsing/searching. Existing anonymous 401, invalid input 400, same-origin guard and active account behavior retained. No live pharmacy/vendor fetch is needed or allowed. A missing profile fails unavailable instead of permitting a search.
2. `src/app/actions.ts` and `src/app/appointments/request/page.tsx`: HTML set date minimum tomorrow but API/server action previously accepted any syntactically valid ISO date. RC uses `src/lib/appointment-date.ts` for shared Bangladesh calendar-day minimum, validating before `supabase()`/insert in the server action. The UI also uses the same minimum; today/past rejected, tomorrow or future retained. This is input validation only, not availability or booking confirmation. No migration or real write.

Focused test: `node --import tsx --test tests/hcc-brain-phase8-legacy-guards.test.ts`. Tests below include timezone/month/year/leap rollover, malformed/past-date rejection and source ordering guards. The latter is a code integration assertion, not itself a server-action HTTP submission test.

## Read-only actual route harness

`scripts/brain-phase8-legacy-regression.mjs` starts a loopback Next production build **locally** with ephemeral, signed synthetic auth profiles (active patient/doctor/admin and inactive patient), zero real DB connections, empty synthetic directory responses and read-only RPC allowlist. Any unexpected mutation request to fixture is blocked and counted. Only rejected inputs are posted to the original APIs, before external services or persistence. Production-mode Brain API should be disabled even with an authenticated admin. Run in a built isolated checkout:

```sh
npm ci --no-audit --no-fund
npm run build
node scripts/brain-phase8-legacy-regression.mjs
```

Optional `HCC_RC_ROUTE_BUILD_DIR` points to a local isolated build; default ports /127.0.0.1:3107 and synthetic auth 127.0.0.1:54422. No live hostname or secrets accepted. Harness verifies public routes and auth redirections, active synthetic role pages, invalid detail route responses, patient profile/record/appointment and caregiver GET pages, doctor portal empty fixture, admin entity pages, EN/BN public messages, legacy rejected POST API input, production Brain refusal, and no writes. A fixture 200 only proves route rendering/guard behavior with synthetic empty data; not actual provider search, real signed storage, live RLS or availability. Unauthorized/invalid API requests are intentionally short-circuited.

## Prior verified regression evidence (cumulative, not new Phase8 numbers)

- Phase2: 65/65 (27 pre-existing + 38 Phase2). Existing assistant-language, medicine utility, doctor-autofill, RLS/security tests.
- Phase3: 95/95 with actual isolated schema/roles, import/export/rollback and provider tests.
- Phase5: 138/138, real isolated Studio/API persistence and browser steps 1–13; complete gesture-level UI suite partially verified, not 100%.
- Phase6: 166/166, persistent neutral rule evaluation and correction, fail-closed safety, no medical approval. Browser capture had known gaps.
- Phase7: 187/187; 21 new events (8 actual PGlite release tests, 7 explicit directory adapters, 6 controller), local 51-request authenticated HTTP workflow passed; actual lexical and synthetic directory result browser test + screenshots; physical devices and live service not tested.
- The legacy `tests/security.test.ts` executes actual initial SQL migration on PGlite with synthetic profiles/records: signup metadata cannot elevate, cross-user read/write/storage isolation, unauthorized profile updates denied, active directory visibility, limited anonymous access, quota, inactive-user denial. This test is not current production migration/RLS verification.

## Explicitly not verified by these tests

External AppLink application/whitelist/password/charges/subscriptions/SMS, real vendor search, public staging deployment, live production Supabase auth or migrations, actual record upload/delete, service availability, confirmation or billing, full legacy Assistant clinical message success, real patient history/clinical outcomes, physical tablets/phones. Original `/api/assistant` remains separate from the staging controller and may write conversation/episode state if invoked normally; no real clinical message success-path executed. User-facing medical accuracy/clinical safety is not established.

## Phase8 results

The final RC full suite/typecheck/build, fresh held-out corpus, actual isolated API and viewport results are summarized in 44–51 and parent completion report. Tests not run are not counted as passes. 

Focused Phase8 guard run observed 3/3 passing, 0 failures/skips (11.87 s). Harness syntax check `node --check scripts/brain-phase8-legacy-regression.mjs` passed. This is separate from the eventual full route harness run; a prepared harness is not evidence of execution.

## RC actual integrated rehearsal
The actual isolated 54-request authenticated Next.js workflow in scripts/brain-studio-phase8-http-demo.mjs completed all assertions: Studio data edits with EN/BN/Banglish aliases persisted; old/new Playground comparison; separate editorial-only staging submit/approve/publish; new alias only in published staged projection; synthetic neutral Studio rule truth TRUE/FALSE/UNKNOWN, independent safety failure and actual clinical approval denied; multilingual response, clarification and correction without medical inference, explicit directory only, provider failure/timeout and stable emergency path, concurrent three version-pinned requests and competing same-session replacement 200/409, unauthorized/CSRF/oversize/invalid denial, rollback and stale 409, protected preview route HTTP 200. No live calls or chargeable actions. See 45 for exact measurements. Browser actual lexical plus directory results passed; first responsive run timed out reloading status at first viewport with concurrent build/test work. Responsive retry on same loaded browser page required. Initial full suite at high concurrent system load: 204/206 pass, two lexical prior fuzzy tests failed (Amar matha batha, hedache). Targeted search/context suite before that was 34/34. Diagnose and retest serial/bounded concurrency without modifying production deadline or suppressing failures. No overall suite pass claimed until rerun.
