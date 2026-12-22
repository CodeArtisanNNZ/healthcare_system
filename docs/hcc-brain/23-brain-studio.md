# Brain Studio — Phase 5 isolated administrative workspace

Verified Phase 4 baseline c2626ed37f9b7979698f2458f8f4fda0eed50e73. Existing app auth and admin workspace retained. Phase 5 adds /admin/brain-studio to admin shell/navigation and /api/admin/brain-studio for server-side operations. No patient Assistant route, business logic, AppLink, color palette, production database or Vercel/project configuration changed. Next.js server build config externalizes the existing PGlite package to preserve native Node/WASM file loading; no dependency added.

~~~mermaid
flowchart LR
 UI[Existing admin layout + Brain Studio] --> API[Same-origin server API]
 API --> Auth[Existing HCCBD active admin profile]
 Auth --> Roles[Separate Studio role allowlist]
 Roles --> Store[Persistent isolated local PGlite]
 Store --> Brain[Phase 3 private schema and constraints]
 Store --> Sandbox[Phase 4 synthetic draft analyzer]
 Sandbox --> UI
 Store --> Audit[Metadata-only audit + revision lock]
 Live[Production / patient Assistant] -. blocked .-> API
~~~

## Capability map
- Overview: dashboard reads actual knowledge and alias counts, unresolved conflicts, draft rules/review versions, audit and saved tests where present; unavailable results are labeled, quick actions; system status and category overview.
- Knowledge: symptom and alias CRUD, status search/filter, archive/restore, English/Bangla/Banglish alias tags, source selection and typed relational editors. Medical/language/Banglish dictionaries, body-system grouping, synthetic specialty/medicine reference IDs (not production directory copies), relationships.
- Intelligence: editable versioned thresholds, bounds, exact/alias priority, fuzzy toggle, per-language thresholds and curated transliterations. Draft-only marker condition builder (no clinical evaluation), follow-up forms and plain-text draft templates; no published medical guidance.
- Testing: actual Phase 4 lexical analysis on a hash-pinned development draft or review snapshot; synthetic-only confirmation, original/normalized, context evidence, candidates, version and scores; compare saved configuration/draft versions, save labeled synthetic regression cases, real batch metrics, review failed/ambiguous cases and export results.
- Management: manual and structured paste knowledge entry, validated JSON / entity,row_json CSV export/import, source metadata, review freeze and changes-requested, version fork and rollback preparation (not activation), audit events and configuration/status. Version selector uses persistent DB.
- All editor writes submit expectedRevision; concurrent/stale updates fail closed, user refreshes before retry. Publication/clinical approval are intentionally absent.

## Security
The actual route is protected by the existing admin layout's requireUser('admin'), plus studioActor verifies an active admin profile and an explicit separate server-side role allowlist before exposing workspace. The API requires local development config, same-origin loopback Host/Origin, server-derived role, bounded strict request validation and safe generic errors. No frontend role is trusted; no patient or doctor role is authorized. Technical administrator does not automatically gain clinical privileges. Store writes use serialized local PGlite transactions and native Phase 3 roles/constraints/RLS. The local metadata tables track revision, artifact history and knowledge audit; no patient data. Only explicitly synthetic inputs should be supplied.

Default environment: disabled. The Phase 5 store is permitted only NODE_ENV=development, explicitly configured HCC_BRAIN_STUDIO_DEV_DIR, and a loopback HTTP Supabase URL. Production API returns unavailable before any auth or DB call. No ordinary production Supabase credentials or external network are read by the Studio. Browser-test authentication fixture listens only on 127.0.0.1 and is a test script, not an application auth bypass or public route. It serves invented admin/doctor/patient fixtures to the existing Supabase SSR auth/profile code. No fake production sign-in or credentials.

## Local reproduction (synthetic fixtures only)
1. npm ci; run npm test and npm run typecheck.
2. Start the separate loopback auth fixture: HCC_STUDIO_AUTH_FIXTURE=1 NODE_ENV=development node scripts/brain-studio-local-auth.mjs.
3. Start Next development bound to 127.0.0.1, set NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54421, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=local-fixture-key, HCC_BRAIN_STUDIO_DEV_DIR to a fresh absolute local directory, HCC_BRAIN_STUDIO_ROLES mapping synthetic IDs 55000000-0000-4000-8000-000000000001 to editor, ...0002 reviewer, ...0003 viewer; NODE_ENV=development. Never copy these settings to production. Use port 3105.
4. scripts/brain-studio-http-demo.mjs and scripts/brain-studio-browser-demo.mjs target loopback; use a different fresh local directory for each; browser demo needs Playwright and a local headless Chromium installation. This is not an internet-accessible preview.
5. Stop both local services after verification. Local database survives process restart, not ephemeral browser state. No publishing or provider migration outside development.

## Boundaries and implementation gaps
The workspace is functional development software, not clinical knowledge approval or live patient service. Manual save/revision checks rather than background autosave; multi-tag edits are separate validated transactions (a failed later alias write does not undo earlier saves; CSV/JSON bulk import is atomic). No advanced arbitrary-column mapping beyond the typed CSV/JSON format; source verification/actual clinician role vetting not implemented; history/audit is metadata and version forks, not complete per-field historical diff; clinical and safety approval/publication disabled; no arbitrary executable rules allowed. Typed synthetic marker builder supports limited nonclinical conditions, not a complete general clinical rule authoring language. Test batch case management uses synthetic cases only and existing Phase4 limitations persist. Advanced review workflow, richer no-code configuration toggles and actual production/staging Supabase role provisioning require future approved phases. No production deployment permitted now.
