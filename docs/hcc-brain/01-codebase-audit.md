# HCC Brain · Phase 1 — Codebase audit

**Audit date:** 2026-12-22. **Status:** documentation only; not a clinical validation or certification.

## 1. Verified repository and scope

- Repository: [CodeArtisanNNZ/healthcare_system](https://github.com/CodeArtisanNNZ/healthcare_system), public, default branch main, GitHub primary language TypeScript.
- Production baseline: [e602dea2146467f01bb9acde64b2977cc5c71732](https://github.com/CodeArtisanNNZ/healthcare_system/commit/e602dea2146467f01bb9acde64b2977cc5c71732), “Refine HCCBD surfaces with matte ceramic elevation”, 2026-12-22 21:20:47 +06.
- [Production](https://healthcare-system-m5q5.vercel.app/) verified via Vercel connector: project healthcare-system-m5q5, deployment dpl_ZVSwD8GQ7ieLfESGom3bmFchxNX5, target production, state READY, source Git main, exact same SHA. No work in this audit changes that deployment.
- Separate UI preview branch ui/cohesive-matte-workspace-preview (acfa8d7ea8f8e6ff2eeceb0306a90bef6a87f530) is not production. Do not adopt its layout or change the design as part of Brain Phase 1.
- Audit branch requested: hcc-brain/phase-1-audit. No application logic, production configuration, dependencies, records, migrations, engine or Studio changed.

Branch inventory from GitHub (heads observed, not proof of merge/readiness):

| Branch | Head (prefix) | Scope inferred from branch name |
|---|---|---|
| main | e602dea2 | published baseline |
| CodeArtisanNNZ-patch-1 | 6860784b | patch |
| codex/hcc-bd-applink-appointment-sms | 0b0a0e89 | AppLink SMS work |
| codex/hcc-bd-applink-complete-draft | 2d805bff | AppLink draft |
| cse470/mvc-architecture | ddd22ab5 | architecture work |
| docs/applink-release-runbook | 54077220 | AppLink docs |
| feature/applink-membership | 94b86cfb | membership |
| feature/email-otp-auth | aed8a3b6 | auth |
| fix/symptom-search-safety-ecc-review-20261101 | cda53a61 | symptom review branch (name alone does not establish clinical review) |
| refactor/hccbd-modular-architecture | e934576e | refactor |
| ui/cohesive-matte-workspace-preview | acfa8d7e | preview only |
| ui/hcc-applink-surfaces | b65e2501 | UI |
| ui/hccbd-microinteractions | d1ea06e5 | UI |
| ui/healthcare-motion-polish | fbd08559 | UI |
| ui/homepage-tactile-actions | ebf65798 | UI |

Method: inspect the tracked production tree, source and 46 SQL migration files; separate source findings from production runtime. Pure TypeScript language functions and existing tests run in a local environment (Node v24.24.0), without credentials, patient data, remote healthcare searches, remote model requests or transactions. Tested source files' Git blob hashes match the production commit. Existing tests include an ephemeral in-memory PGlite fixture only. No query to the production DB: its actual schema, data quality, migration state, env flags, RLS enforcement, vendor availability and network timing remain unverified. No historical private contact values reproduced.

## 2. Stack and build

Package package.json and package-lock.json; Node >=22; npm ci then npm run build (next build --webpack), npm run typecheck, npm test (node --import tsx --test tests/*.test.ts), next dev/start, Prettier. vercel.json sets nextjs framework, npm ci and npm run build. next.config.ts controls legacy PHP redirects and security headers; tsconfig.json resolves @/* to src; src/proxy.ts refreshes Supabase cookies and sets private/no-store. Build runs on Vercel; no separate backend service is required. No CI or clinical test gate was identified in the tracked baseline tree. This audit did not run a new build because no runtime code changed (baseline passed production build).

| Dependency | Locked version | Purpose |
|---|---:|---|
| next | 16.3.4 | App Router, Server Components/actions, API routes, proxy |
| react / react-dom | 19.2.8 / 19.2.8 | UI |
| @supabase/ssr | 0.7.0 | cookie-backed server session |
| @supabase/supabase-js | 2.115.0 | Auth, PostgREST/RPC, Storage, service-role client |
| zod | 4.5.4 | input and LLM schema validation |
| server-only | 0.0.1 | restrict privileged modules to server |
| TypeScript | 5.9.3 | types |
| tsx | 4.23.13 | TS tests |
| @electric-sql/pglite | 0.5.8 | isolated database tests |
| @types/node / react / react-dom | 22.20.1 / 19.2.18 / 19.2.7 | typings |
| prettier | 3.9.6 | formatting |

No standalone NLP, JS fuzzy-search, LLM SDK or vector library. PostgreSQL pg_trgm is used in migrations. Optional LLM uses ordinary fetch (src/lib/clinical-llm.ts). No obvious package removal is justified by audit: all direct runtime dependencies have clear roles; optional LLM configuration and legacy documentation warrant review, not dependency upgrades. Existing README describes SERPER_API_KEY as optional but no live Serper call in current src medicine path. README has stale claims about appointments/direct contact and pharmacy count. Code/migrations are evidence over README.

## 3. Architecture, directories and responsibilities

~~~mermaid
flowchart LR
 U[Browser] --> P[Next.js App Router / React]
 P --> A[Server actions]
 P --> R[HTTP route handlers]
 P --> L[Server data helpers]
 R --> C[TS clinical / medicine helpers]
 A --> S[Supabase cookie client]
 R --> S
 C --> R
 R --> X[Server-only admin client]
 S --> D[(PostgreSQL + RLS/RPC)]
 X --> D
 S --> AUTH[Supabase Auth]
 S --> FILE[Supabase Storage]
 R -. optional bounded extraction .-> O[OpenAI Responses API]
 R -. medicine names .-> M[External pharmacy pages]
~~~

99 files under src; 49 files under supabase (46 migrations + 3 seed files); 25 public assets; 5 test files; scripts and docs/CLINICAL_LLM_SETUP.md. Application structure is layered/modular Next.js monolith, not strict MVC: App Router pages/controllers and views colocated; server actions act as controllers, lib contains business/data services, Supabase SQL contains data/RLS/routing. Clinical route is a large orchestration, state, domain, presentation and storage hybrid, making a pure domain extraction valuable. UI styles, JSX, client state and form errors should remain separate from Brain core.

| Location | Responsibilities/evidence |
|---|---|
| src/app/layout.tsx, page.tsx, globals.css, interaction-effects.css | shared shell, public landing and styling; root auth/language read |
| src/components/healthcare-assistant.tsx, live-medicines.tsx | useState/useRef local chat and medicine list; POST API; no external client state library |
| src/app/api/assistant/route.ts | POST controller plus logic (1,825 lines) combines auth/validation, matching, episode lifecycle, evidence, urgent routing, directory queries, localized reply, audit persistence |
| src/lib/symptom-language.ts, clinical-reasoning.ts, clinical-llm.ts | pattern normalization, concept polarity/evidence/question selection, optional structured extraction |
| src/lib/data.ts, locations.ts, entities.ts, medicine-search.ts, medicine-utils.ts | directory access/ranking adapters, static area selector, admin CRUD model, pharmacy retrieval/parsing |
| src/app/actions.ts, auth-actions.ts, patient/health-details-actions.ts | server action handlers, validation and state mutation, role gates; duplicated domain/UI concerns in large actions.ts |
| src/lib/auth.ts, public-registration.ts, supabase/server.ts, supabase/admin.ts, storage.ts | identity, roles, signup quota, session clients, service-role boundary, file constraints |
| supabase/migrations; seeds; scripts | schema, RLS, procedural RPCs, seed/provider data; not live migration history |
| src/components/admin/admin-shell.tsx, ui.tsx, action-form.tsx | admin nav, shared listing card, feedback/busy form |
| src/app/patient/page.tsx, my-health-space.tsx | patient dashboard/Assistant, personal health UI/life clock/body; not an existing clinical data consent integration |

### Route inventory (33 page.tsx files, dynamic route segments may serve several logical pages)

| Route group | Files / guards |
|---|---|
| /, /about, /[service], /services/[service] | app/page.tsx, about/page.tsx, [service]/page.tsx, services/[service]/page.tsx; marketing/service pages and redirects |
| /doctors, /doctors/[id], /hospitals, /hospitals/[id], /lab-tests | directory/profile pages, data helper; confirm guard per page, SQL dedicated RPCs require active auth |
| /caregivers, /caregivers/[id], /caregivers/request | provider info and requested service; patient request action gate |
| /emergency | emergency public route, emergency ambulance RPC, hospitals |
| /appointments/request | appointment request, patient-only write |
| /medicines, /medicines/[id] | seller compare (requireUser), medicine catalog detail |
| /login, /register, /forgot-password, /reset-password, /logout | localized auth; reset/update actions; session logout |
| /dashboard | role redirect: patient /patient, doctor /doctor, admin /admin |
| /patient, /patient/[section], /patient/ambulances, /patient/appointments, /patient/caregiver-requests | patient layout requires patient; sections include profile/prescriptions/reports/directory redirects; assistant and health space |
| /doctor | requireUser('doctor'), shows linked doctors.user_id listing; appointment management/access to patient records not part of this portal |
| /admin, /admin/[entity], /admin/appointments, /admin/caregiver-requests, /admin/chats | admin layout and pages requireUser('admin'); CRUD, queues and transcript review |
| API POST /api/assistant | active patient/admin only, request schema, private no-store |
| API POST /api/medicines/search | auth user required; missing active-profile/quota check noted |
| /auth/callback | auth callback handler, not a feature page |
| /sitemap.xml | sitemap script |

Auth (lib/auth.ts:18–43): verify auth.getUser then profile id, active status, role; requireUser redirects to role dashboard. Supabase row policies are additional enforcement. Auth callback, registration, reset, profile/email/password, file upload/download and deletion remain existing. No AppLink API, subscription schema or verified entitlement gate was found in production src or migrations. Feature branches exist, but are not evidence of current deployment; integration remains separate. Do not implement gating or charge, change AppLink ID, or access records for this audit.

### Admin portal and future Brain Studio

src/app/admin/layout.tsx: requires active admin; AdminShell links /admin/users, specialties, symptom_rules, directory entities, chats and request queues; dynamic admin/[entity]/page.tsx uses lib/entities.ts field descriptions, actions.ts saveEntity/deleteEntity require admin, validation via entitySchema (entities.ts:211). Dashboard shows counts/status badges. User management via manageUser (actions.ts:355). Appointment request events exist (013), but no versioned medical-rule change history, clinical role/reviewer, draft/publish, import provenance or rollback found. /admin/chats uses assistant_messages with joined patient identity and displays raw transcripts: privacy-sensitive, not training data. Future /admin/brain/* under existing admin shell with separate capability/reviewer policy, draft edits, review queue, publication history and isolated synthetic playground; do not directly extend generic active-rule CRUD to publication. No Studio implemented.

## 4. Dependency/performance conclusions

Use TypeScript module inside current HCCBD server plus existing PostgreSQL reference lookup and RLS. Current route can call multiple RPCs, sequential evidence writes/reads, question fetch, safety triage, location fallback and directory search; DB latencies and optional external model cost dominate. Match concepts SQL evaluates functions over candidates; GIN index does not guarantee an indexed OR expression using position, token overlap and word_similarity. Repeated normalized string scans/ranking and broad result JSON scans are likely hotspots; no production EXPLAIN or timings executed. Doctor indexes added migration 20261216221725; use exact specialty ID where possible. Seller lookup maximum 10 queries x 3 live sellers (30 external requests concurrently) is independent of Brain planning. Cache only versioned reference KB in server memory (not user data); constrain input, candidates, total time and concurrent requests; measure on synthetic datasets. No third-party AI required for deterministic search. Optional LLM stays feature-flagged and never the authority.

Standalone service would add auth boundary, latency, hosting, operational burden and separate deployment; no current reason until independent scale or multiple products demand it. A pure core with ports/adapters and stable contracts permits later service extraction without moving patient data. See 05-proposed-architecture.md and 06-development-roadmap.md.

## 5. Audit status

Code/route/schema review and synthetic evaluation complete; no guarantee of installed migration state or clinical safety. Use 02 for observed flow and actual language test output, 03 for schema, 04 priorities, 05 design, 06 roadmap. Stop at Phase 1; owner must approve Phase 2 and clinical/privacy review must gate patient-facing release.
