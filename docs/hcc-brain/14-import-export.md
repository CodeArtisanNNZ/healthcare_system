# HCC Brain · Phase 3 — Administrative import/export

## Scope
Offline or authorized development management only, no public endpoint. Import service lives in src/lib/hcc-brain/knowledge/database/import-export.ts, and the original development vocabulary in development-vocabulary.ts beside it. All payloads are reference knowledge, not patient data. No clinical data is marked approved.

## Formats
JSON uses one named array per supported knowledge entity. Rows have stable UUIDs, source ID (except source rows), relevant typed fields, no raw SQL or version/clinical approval spoofing. Every referenced source and symptom must be present in the batch; specialty and medicine identifiers are verified against existing directory tables in the isolated DB. Imported version ID is supplied separately by the authorized editor, so the payload cannot publish itself.

CSV uses two columns: entity,row_json. A version manifest may appear in a version row and is informational, never import authorization. JSON stored-export wraps version metadata and records. The second column is a CSV-quoted JSON object, permitting multilingual strings, arrays and a declarative condition tree without lossy conversion. Double quotes are escaped per CSV. Example (identifiers illustrative only):
~~~
entity,row_json
symptoms,"{""id"":""11111111-1111-4111-8111-111111111111"",""code"":""example""}"
~~~
This partial illustrative row is intentionally invalid without names, metadata and source.

The parser limits input to two MB and 5,000 records, rejects unknown fields/entity types, malformed JSON/CSV, invalid UUIDs/locales, wrong normalization, duplicate identifiers and natural keys, missing references and malformed rule definitions. Same normalized expression in the same locale pointing to different symptoms is a reported ambiguity rather than silently overwritten. Exact duplicate relation is rejected. No clinical rule publication or arbitrary JavaScript.

## Operations
- dryRunKnowledge(input, 'json' | 'csv') returns validation outcome, per-entity counts, sanitized errors and conflicts. summarizeDryRun provides aggregate counts; dryRunStoredKnowledge checks narrow directory-existence references and is read-only. DB FK checks are repeated during import.
- importDraftKnowledge(db, versionId, input, format) uses an editor-only connection and one transaction. It revalidates, checks allowed target state and directory IDs, inserts using parameterized values, and rolls back if any insert or constraint fails. There is no partial successful import or implicit publishing.
- exportKnowledge(bundle,format) serializes a strict import-shaped vocabulary bundle with stable IDs and source metadata.
- exportStoredKnowledge(db,versionId,format) uses an authorized DB transaction and a whitelist projection; includes version manifest and stored reference data, not account identities, audit logs, private conversations, credentials or patient data.

Use a fresh isolated local DB and actual SQL migration as described in 16-phase-3-testing.md. Inspect conflicts before approval, retain distinct potential meanings, and manually check spelling and source licensing. Do not use this service on production, or place identifiable patient text in descriptions or notes. Clinical vocabulary remains unreviewed; future qualified review and language QA are required.
