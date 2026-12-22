# HCC Brain · Phase 3 — Test evidence and limitations

## Reproduce
Use a clean checkout of this branch, Node >=22 and npm ci. No .env file or production database access. Run npm run typecheck; npm test; npm run build. The isolated database tests create ephemeral PGlite instances and minimal empty public.specialties and public.medicines schema stubs with UUID primary keys matching existing migration 001. They execute the actual new migration unchanged, create separate test logins and set their role groups, and close each DB. Directory IDs in tests are synthetic.

Standalone version lifecycle: NODE_ENV=development node --import tsx scripts/hcc-brain-phase3-demo.ts. This runner imports full vocabulary into an ephemeral database, submits draft for review, reads the frozen projection hash, publishes development-only, reads active snapshot, creates and publishes a successor with one changed lexical label, rolls pointer back, verifies the second release is retained. It cannot connect to production.

## Observed results
- Original app and Phase 2: 65 baseline tests (27 existing application + 38 Phase 2).
- Provider: 10 unit tests plus one real database integration test. Published-only read, role denial, phase2 runtime loader refusal, active pointer, hash drift, incident-safe errors, production disabled.
- Import/export: five tests, including real migration, editor-restricted import, reference existence/missing UUID, CSV/JSON round trips, version metadata and transaction rollback.
- Schema: 14 test events (parent plus 13 subtests) execute actual SQL lifecycle, ordinary role denial, cross-version foreign keys, duplicate vs ambiguous alias, direct SQL declarative rules/template checks, clinical approval blocked, immutable published snapshots, independent reviewer/publisher, version identity, rollback and archive; draft medical-guidance storage rejected at publication, and reject returns to draft.
- Final full integrated suite: **95 passed, 0 failures, 0 skips** (65 baseline + 30 new, 23.94 seconds). TypeScript typecheck PASS. Final exact-code Next.js production build PASS (exit 0; compile 18.3 seconds, TypeScript 7.5 seconds, 5 static pages, route manifest retains existing Assistant/medicine routes; no Brain route). Scan of compiled app and static chunks found no development-database, original-phase3-development or brain.knowledge_versions strings.

## Actual development demo output
Dry-run: 391 valid records, 0 invalid, 0 duplicates, 0 conflicts, 0 writes. Dataset: 65 concepts + 325 aliases (EN 130, BN 65, Banglish 130) + one unreviewed source. Imported and fetched successfully; no rules or specialty mappings. No medical claim.
- Initial version 33000000-0000-4000-8000-000000000001.
- SHA-256 59a064bc09a5c083ebbaa0671182925f1bbe4148bc4c49d567b6c0dffa1ab29c.
- Successor 33000000-0000-4000-8000-000000000002.
- SHA-256 3bcdfbb5401ffe86783ff9fb76e2f016a5ffdc62fbfddfa5c949b34ea06d6abd.
- Rollback points to initial version; successor still available as immutable historic snapshot.

## Limitations and next-phase readiness
No migrations against production, no actual HCCBD production schema/RLS introspection, Supabase exposed-schema/role-creation privileges or runtime connection pool verified. PGlite is real local PostgreSQL-compatible execution, not proof of live Supabase provisioning. No patient records or real clinical testing. The seed uses original unreviewed vocabulary and spelling samples, not clinical data or a comprehensive vocabulary. Future linguist/clinician oversight, staging migration rehearsal, source licensing, qualified reviewer provisioning, privacy review, and clinical approval remain required. Phase 4 can build language interpretation using this isolated vocabulary; Phase 2 safety gate remains closed. No deployment, engine replacement or feature/UI changes.
