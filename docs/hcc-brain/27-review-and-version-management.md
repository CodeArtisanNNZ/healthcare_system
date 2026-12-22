# Review and version management

## Local store and actor boundaries

`src/lib/hcc-brain/studio/store.ts` explicitly opens a local absolute PGlite directory under a development-only server guard. It refuses production NODE_ENV before directory creation. It applies the existing Phase 3 knowledge schema only to the isolated database, initializes a single synthetic draft, and persists that database across restarts. Public directory stubs contain only named synthetic UUID references. No production records, credentials, or connector access are required.

Application actor is server-supplied and validated as editor, administrator, reviewer, publisher or viewer. Editor/administrator can write knowledge drafts, create/fork, import, archive/restore and submit. Reviewer can read and request editorial changes to a submitted draft; cannot write ordinary knowledge or publish. Publisher may prepare a rollback draft; cannot change the live pointer. Viewer may read authorized workspace data but cannot write. No clinical reviewer qualification or publication privilege is implied by these local roles. Direct actor fields are never accepted from ordinary mutation payloads by the store.

Knowledge writes run as native `brain_editor`; request changes calls the Phase 3 rejection routine as `brain_clinician` only after the separate Studio actor authorization. The native local DB principal is the development service identity; the Studio audit table independently records the trusted application actor, revision, action, version and record UUID. Neither table is exposed publicly. This is not a production clinical identity system.

## Lifecycle
- **Create draft**: empty new knowledge version. Original seed is a separate draft.
- **Fork**: duplicates a selected version's knowledge rows, preserves stable concept IDs/codes, source refs and relationship IDs, records fork origin in isolated Studio metadata. This does not rewrite Phase 3's strict published-predecessor lineage.
- **Edit**: draft-only native constraints, version locks, strict table schemas, metadata revision. Every successful mutation increments workspace revision; conflicts require refreshing/reapplying.
- **Submit review**: transitions draft to in_review with the existing Phase 3 function. Database enforces freeze.
- **Request changes**: authorized reviewer moves submitted version back to draft by audited Phase 3 rejection with note. No clinical approval.
- **Rollback preparation**: copies a selected version into a new editable draft and records the fork origin. This is deliberately not a live pointer rollback.
- **Publication**: intentionally unavailable; no actual release has been published by Studio. Future approved governance must establish verified clinician roles, reviewed source provenance, authorized publication and a production deployment review.

The local version history retains separate fork snapshots and native knowledge record timestamps. Studio audit records identify edits rather than storing arbitrary full previous-row content; exact earlier values can be compared via separately maintained version forks, not guaranteed for every in-place draft edit. No automatic version-history deletion is provided. Native and Studio audit events do not include raw patient text.

## Concurrency and import integrity

Every operation shares a serialized local connection. Mutation begins a PostgreSQL transaction, locks the singleton workspace revision, validates the expected version/revision and actor, then runs native knowledge changes. Increment revision and write audit metadata in the same transaction; failure rolls back everything. PGlite's local filesystem persists history across closing/reopening. This is not a tested distributed/multi-process lock design; do not share the directory between simultaneous Node processes.

The same existing Phase 3 bounded JSON/CSV validators and import/export logic are retained. Dry run uses real isolated directory-reference existence checks; import commits through the outer Store transaction, with no nested partial commits. Invalid/duplicate references cause rollback.

## Verification
`node --import tsx --test tests/hcc-brain-phase5-store.test.ts`: observed 7/7 tests passed, including native DB creation, role denial, stale revisions, archive/restore and close/reopen persistence, duplicate/FK atomicity, fork and freeze, reviewer request changes, export/dry-run/import roundtrip, artifact revision and no clinical rules/mappings in draft snapshot. No production tests or clinical approval were attempted.
