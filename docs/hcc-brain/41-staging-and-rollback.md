# Phase 7 — Local technical staging and rollback

## Isolation and authority

The new `src/lib/hcc-brain/staging/release.ts` opens a separate, explicit absolute PGlite directory using the existing Phase 3 PostgreSQL schema and lifecycle. It refuses NODE_ENV production and any directory containing another Brain schema (including the Studio database), and never accesses production Supabase, patient records, AppLink or the live Assistant. Local public directory stubs are empty. This is lexical test staging alone, not an actual deployment or approved clinical content.

The server configures four distinct principal IDs, editor, technical reviewer, publisher and reader. The mapping is persisted at initialization and inconsistent subsequent configuration is rejected. Application IDs are checked on every operation; separate DB login principals assume the existing Phase 3 roles. A caller cannot self-promote by changing its role label. Reader and preview requests run through native published-only reader role, including staff preview. Reader listings hide drafts and editorial audit entries. Production patient auth/clinician qualification are not established by this mechanism.

## Studio to technical release

`bundleFromStudioRecords` receives the explicitly selected local Studio draft's rows, projects source/symptom/alias/language-expression/terminology/typed-relationship tables only, removes version/timestamps and other unsupported metadata, and excludes retired concepts, inactive aliases, associated orphan relationships and unreferenced sources. It preserves stable concept IDs and actual edited vocabulary. Clinical rules, specialty mappings, medicine aliases, followups and response templates are omitted and counted; a direct staging import containing any of those is rejected. Unreviewed source metadata remains unreviewed; unexpected approved/reviewed lexical records are not silently relabeled. Full portable bundle validation and ambiguous-alias conflict rejection are required before a new staging draft.

1. Editor creates a new technical vocabulary draft, deriving current active published predecessor.
2. Editor submits; native Phase 3 version rules freeze draft.
3. Distinct technical reviewer computes the projection hash from submitted data and approves only that technical lexical snapshot; this is not clinician approval.
4. Independent publisher publishes the immutable version and its release pointer. Native Phase 3 validates lineage, source constraints and allowed content.
5. A rollback can select a published ancestor. Native release pointer changes without mutating the historical payload. Staging records audit metadata in the same transaction as each transition.

No draft contents are selected by a runtime reader, even if an authorized editor initiates a preview. In-flight requests retain their original immutable snapshot rather than observing partially changed values.

## Version pin and bounded cache

Each `pinActive` checks the current pointer and published version digest through native `brain_reader`. New/mismatched version performs a hash-checked atomic provider projection, frozen in memory. Warm requests with same ID/digest return the cached snapshot. Publish and rollback clear the single-entry cache; the next request reloads the newly active version. Old pinned objects remain unchanged. `pinVersion` provides explicitly selected **published** historical snapshots only; it never returns draft data. Versioned search indexing in the language engine consumes these snapshots separately.

Cache metrics count actual pointer/projection SQL calls via provider query wrapper; opening, role switching, metadata listings and publication statements are excluded from that query-count scope. A cold successful pin uses two queries (pointer and projection), warm pin one (pointer). `lastPinMs` measures role acquisition, pin and reset; clock measurements vary between runs and are not production performance claims.

This is single-process local staging. Native PostgreSQL locks and application serialization control the local workspace; distributed cache invalidation and deployment-level rollback require later independent integration testing. A privileged database owner tampering with a published version is outside the access model; no direct database write paths are exposed. Clinical activation is prohibited independently of cache or publication state.

## Reproduce

```sh
node --import tsx --test tests/hcc-brain-phase7-release.test.ts
```

Isolated PGlite tests exercise editor/reviewer/publisher identity separation, draft isolation, actual published-only provider snapshots, Studio vocabulary projection, forbidden clinical data, rollback, cache query counts and immutable historical pins. Observed final run: 8/8 tests passed, 0 failures, 38.10s. Cold/warm pin latencies were 36.042ms and 1.868ms, respectively; cold 2 / warm 1 native provider queries. Actual local Studio DB editing, archive, publication and rollback were included. Local technical tests do not establish clinical validity, production readiness or a medical recommendation.

