# Backup and recovery — Phase 8 local RC only

## Scope and operator

This recovery procedure is for isolated synthetic Brain Studio and technical staging databases only. It uses PGlite's official `dumpDataDir("gzip")` and `loadDataDir` mechanisms, within the same installed package/database version. These archives are not general PostgreSQL/Supabase backups; no production database was backed up or restored.

Offline code-only API:
- `StudioStore.backupLocal(actor,key)`: editor or technical administrator only, under serialized local store lock.
- `StagingReleaseStore.backupLocal(actor,key)`: distinct configured publisher only, under serialized staging store lock.
- `writeLocalBackup(directory,backup,key)`, `readLocalBackup(directory,key)`, `restoreLocalBackup({backup,key,targetDirectory,expectedKind})`: offline operator functions in `src/lib/hcc-brain/recovery/backup.ts`. No HTTP API or client upload.
- Use an independently generated cryptographic 32-byte operator key, retained securely outside the repository and backup directory. Never log or commit this key.

## Procedure

1. Pause local Studio/staging edits and release operations for a coordinated two-store checkpoint. Confirm isolated synthetic directories and operator roles. Note the pinned source branch/commit and package lock.
2. Read the current revision and published version IDs, verify source pointer and expected vocabulary/config. Acquire each store's role-authorized backup under its lock; archives hold the physical DB (knowledge, version/source records, role metadata, audit and Studio config artifacts).
3. Write each archive to a **new unique** owner-only directory. The manifest records format, kind, creation time, database version, length, SHA-256 digest and HMAC authentication. Files owner-only (0600); directory owner-only (0700). This does not encrypt the contents. Protect backups and key separately.
4. Verify by reading each persisted backup with key. A wrong key, altered manifest, altered archive bytes, size mismatch or wrong store kind is rejected.
5. Restore each to a brand-new target directory, never the current active directory or another existing file/directory. Reopen with the same installed PGlite package and staging principal mapping. Verify revision, knowledge records, search-config and active version hash, then test rollback to a prior published ancestor without altering historical content.
6. If any check fails, quarantine the newly created recovery directory; do not point the application at it. Original source DB is untouched. Never restore an untrusted third-party archive.
7. Reconnecting a verified isolated restored store requires explicitly changing local operator configuration after disabling current local server/store; no automatic deployment or pointer switch into production exists.

## Configuration and rollback distinctions

- Database artifacts (including Studio search-config) are backed up; environment variables, auth credentials, server secrets, clinical reviewer qualification, production connections and OS configuration are **not**. Preserve them separately under an approved security policy.
- Application disable flags remain separate from DB backup; a backup cannot enable a production gate. Restore does not activate clinical rules.
- Technical staging rollback is the existing native ancestor release-pointer operation, not file restoration. Published snapshots remain immutable.
- Physical recovery and rollback serve different purposes. Recovery is for isolated DB loss; rollback selects an earlier verified release while retaining later history.
- This implementation is single-process and role-coordinated; backup locks are per store, not a distributed/global transaction. Coordinated backups require paused writes. No automatic backup scheduling, remote storage, rotation, encryption-at-rest or production disaster recovery is claimed.

## Reproduction and results

```sh
node --import tsx --test tests/hcc-brain-phase8-recovery.test.ts
```

The test creates temporary local databases; edits vocabulary/config, publishes two technical releases, creates authenticated snapshots, rejects wrong roles/keys/kind/tampering and overwrites, restores into new directories, checks persisted vocabulary/config/revision and active digest, and rolls back to the original digest. All generated archives and database directories are temporary and removed after the drill. Observed 6/6 passed, 0 failures, 28.70s. Studio gzip backup 5,030,623 bytes; staging 5,135,788 bytes. Combined dump time 4,963.6ms; combined restore+reopen 8,680.4ms. These are single local synthetic drill observations, not production RPO/RTO. Real record edits, config artifact, revision, two published staging snapshots, active digest and ancestor rollback verified. No clinical or production recovery was exercised.

Official PGlite API reference: https://pglite.dev/docs/api (dumpDataDir/loadDataDir, local-only compatibility).

