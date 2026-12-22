# Phase 8 security and privacy review

## Scope and verified boundaries

This is a **source-level and isolated synthetic database** review of the Phase 1–7 HCC Brain RC, not an attestation of HCCBD production security, clinical approval, or live healthcare-data handling. No patient records, production Supabase credentials, external medical service, or real transaction were accessed.

| Threat / control | Code evidence and result |
|---|---|
| Production activation | `studio/access.ts` localStudioEnabled requires NODE_ENV development, explicit directory and loopback Supabase authentication URL; staging policy also requires opt-in flag and separate data directory. Studio/staging stores and recovery refuse production. Patient Assistant remains unchanged. |
| Role spoofing / unauthorized read-write | Studio server derives actor from active admin profile and explicit role mapping, not request payload. Staging verifies distinct configured principal IDs and roles, persists mapping and uses native separate login principals/editor/reviewer/publisher/reader for publication. Reader pins are through native published-only RLS. Root's guarded endpoints must remain disabled except explicit synthetic local testing. |
| Database access | Phase 3 migration keeps knowledge in unexposed brain schema, RLS enabled, no grants to public/anon/authenticated/service_role, raw clinical rules/mappings not granted to reader, editor draft-only native constraints, distinct technical review and publisher procedures. Existing Phase 3 tests exercise these actual DB privileges with isolated synthetic tables. |
| Input / injection | Strict Zod entity/action schemas, allow-listed table and column names, parameter values, bounded JSON/CSV text and rule AST. Clinical rule interpreter never executes stored JS/SQL or medication/diagnosis actions. Phase 8 compound symptom/alias save uses one transaction and validates each alias target/context; no partial save. |
| Stale state | Studio revision lock + expectedRevision rejects stale writes; staging release native row locks + serialized transaction + version hash; active pointer checked per pin. In-memory preview session ownership/expiry handled separately. |
| Draft leakage | Native unpublished data inaccessible to staging reader; Studio synthetic draft analyzer explicitly separate and cannot fabricate published metadata. Staging receives sanitized lexical-only bundle excluding clinical rules, mappings, followups/templates and medicine aliases. |
| Privacy/audit | Native and Studio lifecycle logs record technical metadata and actor IDs; no actual patient tests, no patient ID required. Synthetic playground text is caller-attested; users must not enter PHI. Audit metadata and synthetic local database are not considered public. |
| Backup tampering / overwrite | Offline-only role-gated backup API, authenticated HMAC+SHA-256 manifest, size/kind/version checks, new owner-only directory and files, restore refuses any existing target. No HTTP backup/upload endpoint. HMAC verifies integrity/authenticity, not encryption. |
| HTTP request perimeter | `/api/brain/[operation]` uses local staging gate, loopback origin/host guard, JSON with streaming 8KB cap, role authorization, Zod, safe errors, rate limit and no-store. Existing Studio API uses server role and strict action schemas. Verify same-origin policy after RC hardening; no claim of external penetration-test coverage. |
| Secrets | Production tokens/endpoint records were not read. Local recovery requires operator-provided 32-byte key; no backup key, real records or archive bytes committed. Deployment variables and production secret inventory outside this review. |

## Phase 8 hardening

- Added atomic `save-symptom-with-aliases` to prevent partially saved knowledge when alias validation or duplicate/FK insertion fails. Existing aliases from other concepts cannot be silently reassigned.
- Added offline authenticated PGlite backup and restore for isolated Studio and staging DBs, restricted to appropriate editor/administrator or publisher scope. Restoring a fresh target preserves config artifacts, versions, stable IDs, role maps and audit history, never changes active source directory.
- Separate RC controller/server hardening handles stale flags, timeouts and disable behavior; see the Phase 8 testing and deployment documents for measured results.

## Observed regression security tests

Re-ran Phase 3 native PostgreSQL/RLS governance and Studio access policy suites sequentially: **17/17 passed, 0 failures, 47.05s**. Specifically verified anon/authenticated/service_role cannot reach private schema, editor cannot self-approve/publish or set clinical review/source validation, reader cannot see drafts/raw rules, invalid declarative syntax and unsafe template blocked, FK integrity, submitted freeze and distinct actor, published immutable/rollback, clinical scope and medical-guidance publication denied; Studio local-only gate, active admin + explicit mapping and administrator not inheriting reviewer privilege. Phase 8 own recovery/compound edit suite passed **6/6, 0 failures, 28.70s**. These are isolated technical tests, not a live security test or clinical validation.

## Remaining blockers

Independent production infrastructure security assessment, real Supabase schema/access-policy reconciliation, multi-process/distributed deployment tests, environment/secret review, incident response/key management, external penetration testing, medical data governance, qualified clinical reviewer authorization, clinical validation and separate production go-live approval are all unverified. Application technical tests are not evidence of clinical efficacy or safe autonomous triage.

Source references: existing Phase 1 architecture audit, Phase 3 migrations/tests, Phase 5 Studio store/access, Phase 6 clinical contracts, Phase 7 staging policy/controller/release, and Phase 8 recovery implementation. PostgreSQL RLS privilege requirements: https://www.postgresql.org/docs/current/ddl-rowsecurity.html ; Supabase private schema protection: https://supabase.com/docs/guides/database/postgres/row-level-security .

