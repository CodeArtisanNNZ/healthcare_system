# HCC Brain · Phase 3 — Knowledge database

## Scope and baseline
Approved Phase 2 commit 29d8584a1ff65d3341ac8d393c2faac3b160c2ee. Phase 1 identified Supabase/PostgreSQL with TypeScript/Next.js, public symptom concepts, aliases, specialty and medicine directories, and separate patient clinical episodes/conversations. See 03-database-assessment.md and 07-core-architecture.md. Production schema drift and clinical validation remain unresolved; no production SQL, credentials or private patient records were used.

Migration 001 declares public.specialties.id and public.medicines.id as UUID primary keys. The Brain schema references these identifiers without copying those directories. Existing Assistant tables and app behavior are untouched.

## Architecture
One PostgreSQL infrastructure, private brain schema, no browser role access or exposed Data API schema, no new backend. Existing PGlite dev dependency runs SQL locally in an ephemeral PostgreSQL-compatible database, not mocked constraints.

~~~mermaid
flowchart LR
 Author[Offline knowledge authoring] --> Validation[Strict CSV or JSON validation]
 Validation --> Import[Atomic draft import]
 Import --> DB[(Private brain schema)]
 Editor --> Import
 Reviewer[Separate reviewer] --> DB
 Publisher[Separate publisher] --> DB
 DB --> Provider[Published development provider]
 Provider -. future only .-> Core[Phase 2-compatible contracts]
 Core -. gate closed .-> Assistant[Patient Assistant unchanged]
 DB -. UUID references only .-> Specialties[Public specialties]
 DB -. UUID references only .-> Medicines[Public medicines]
~~~

Phase 3 supplies a database-backed provider conforming to Phase 2's interface; existing synthetic provider and synthetic-only loader gate remain intact. Development publication is technical vocabulary release, NOT clinical endorsement. The database provider is standalone, refuses production execution, and never exposes medical mappings or rules. No live route imports it.

Use parameterized queries and a read-only least-privilege connection, explicit version/status filtering plus RLS, no patient tables. Version-local unique and FK constraints enforce references. Aliases indexed by version, language and normalized expression support future search; deterministic version hashes use stable-ID ordering. Published snapshot caching could be keyed by version ID and verified hash; no fuzzy search infrastructure, production query benchmark or separate search service yet.

## Official references
- [PostgreSQL constraints](https://www.postgresql.org/docs/current/ddl-constraints.html), [privileges](https://www.postgresql.org/docs/current/ddl-priv.html), [row security](https://www.postgresql.org/docs/current/ddl-rowsecurity.html)
- [Supabase custom schemas](https://supabase.com/docs/guides/api/using-custom-schemas), [Data API security](https://supabase.com/docs/guides/api/securing-your-api), [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)
