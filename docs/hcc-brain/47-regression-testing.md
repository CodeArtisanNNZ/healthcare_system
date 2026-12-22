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

## Observed Phase8 actual legacy-route run

Final local production-build smoke (the running build was hosted only on loopback and configured with the synthetic mock): **91/91 checks passed, 0 failed, process exit 0.** The fixture observed 86 read-only requests, **0 attempted mutations** and 0 unknown fixture endpoints. All raw inputs and users were invented. This count is independent of the `npm test` count.

- 13 public-route checks including home/about/auth forms, emergency EN/BN, six service pages; 23 anonymous protected route denials.
- 15 active patient GETs including patient Assistant entry, Bangla setting, profile/records, appointment/caregiver requests, doctors/hospitals/medicine/lab/caregiver, reset-password; two extra home anatomy and patient profile life-clock/anatomy render checks; appointment GET required form fields and invalid doctor identifier; four invalid directory detail checks.
- Three role dashboard redirects, inactive patient deny, cross-role patient/admin and doctor/patient denial; doctor portal synthetic empty state; 14 admin pages including production-mode isolated Brain workspace refusal.
- 11 API rejection/gate checks: legacy Assistant unauthenticated 401, doctor/inactive 403, invalid payload/location 400, invalid origin 403; medicine unauthenticated 401, **inactive 403 after fix**, invalid input 400, invalid origin 403; production-mode Brain API 503. No successful legacy medical/seller response requested. Final fixture assertion zero writes.
- Initial harness run counted 62/91 passed and 29 redirect assertions failed because it expected HTTP 307 exclusively. Actual Next App Router streamed the redirect after headers had been sent (HTTP 200 with a Next redirect digest/meta). The harness was fixed to require an exact expected redirect destination from the 307/308 Location or a real Next redirect digest/meta tag, never accept generic status 200. The complete rerun passed 91/91. This was a test assertion correction, not a change to legacy routing.
- One earlier attempt started before Next generated the prerender manifest and exited before checks; rerun was only after full manifest existed.

Observed focused legacy guard 3/3 plus actual route harness 91/91 demonstrate isolated software route/form/guard behavior. They do not prove actual external auth, real provider availability, private-data storage, production migration/RLS, appointment confirmation or live subscription/SMS. Date guard unit/source ordering verified; actual date-submitting server action was deliberately not invoked: no service mutation path run.

## Final RC integrated software QA
Actual isolated 54-request authenticated Next.js workflow (scripts/brain-studio-phase8-http-demo.mjs) passed all assertions: Studio EN/BN/Banglish draft aliases, old/new Playground comparison, separate technical staging review/release, stage-only visibility, neutral rule TRUE/FALSE/UNKNOWN and safety failure, clinical approval denied, multilingual response, neutral clarification correction, explicit directory info only, provider/timeout fallback, competing same-session replacements one 200/one 409, three independent concurrent version-pinned calls, unauthorized/CSRF/oversize denial, rollback and stale 409, protected preview HTTP 200. No live or chargeable service calls. Measured latency in 45.

Actual Chromium Assistant browser rendered lexical and explicit fixture doctor result. All ten requested viewports measured: 360×800, 390×844, 412×915, 800×1280, 960×1536, 1280×800, 1536×960, 1366×768, 1440×900, 1920×1080; scrollWidth matched viewport in all, prefers-reduced-motion true in all. Keyboard focus on the Assistant textarea showed solid outline. Desktop and tablet RC screenshots captured; phone viewport measured but screenshot timed out. Actual Studio browser saved invented concept and three EN/BN/Banglish alias tags in atomic write; UI reload succeeded but subsequent search field locator timed out, so full browser persistence gesture not counted. Actual isolated DB persistence/recovery tests verify stored versions and records independently. No physical device, exhaustive screen-reader/contrast audit, complete gesture-level import/autosave/review demo or shared protected staging URL verified.

Final local RC production build exit 0 (83s compilation, 39.6s build TypeScript, 5 generated pages); separate full typecheck passed. Initial complete suite at high concurrent system load: 204/206 passed; two prior fuzzy semantics tests exceeded the bounded runtime budget and failed (Amar matha batha, hedache); serial targeted rerun 17/17 passed. Final bounded-concurrency full repository suite: **206/206 passed, zero failures/skips/cancellations, 110.35 seconds** (node --import tsx --test --test-concurrency=2 tests/*.test.ts). CI uses same test concurrency, no change to runtime deadline. Hosted CI not run. Lint script absent. No medical validation or live patient readiness implied.

Persistence follow-up after the UI search locator timeout: closed the actual browser-test server, reopened its actual isolated Studio PGlite directory and read back the exact browser-created `rc-browser-fixture` record. Found all three stored alias locales bn/en/banglish in the saved draft. PASS; the browser write genuinely persisted across server close/database reopen. No real user data.
