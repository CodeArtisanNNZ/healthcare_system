# Phase 6 — clinical governance and synthetic Studio review

## Boundary
This branch is an isolated development implementation, not an approved clinical decision-support device. There are no clinically validated rules, diagnosis, triage, prescribing, medication selection, clearance, or referral. Phase 6 must not activate the live Assistant, migrate production, or claim clinical approval. Every displayed result is a synthetic infrastructure result; clinical evaluation was not performed.

## Draft rule workflow
The protected Brain Studio Clinical Rule Builder and Clinical Evaluation panels use explicitly invented neutral fields (`fixtureFlag`, `fixtureNumber`, `fixtureLabel`). Rules are stored as schema-validated JSON restricted to synthetic-only population, draft publication, inert fixture-marker action and an unreviewed source from the selected local knowledge snapshot. A user must save an associated synthetic case before creating a rule. The visual builder supports IF, AND, OR, NOT, equals, not equals, exists, in, numeric greater/less, required fields and an optional exclusion. It is not an arbitrary expression editor or clinical authoring authorization.

Rule revisions have stable IDs plus increasing immutable version numbers, knowledge-version references, original source metadata, author identity, creation timestamp, submission timestamp, and linked synthetic test case IDs. The isolated local database stores revision history via CAS-checked administrative artifacts; an update creates a new revision rather than replacing rule content. The rule evaluator reads the latest revision of the selected version, not other versions. This is a **development artifact repository**, not a qualified clinical release registry.

Synthetic cases retain original neutral inputs, expected logical results, version lineage and actual evaluation comparison on save/retest. A corrected case is a new record linked to the preceding case. Follow-up questions use a fixed neutral fixture registry, no medical questions. Changing an earlier answer invalidates dependent answers; stale conversation revisions and knowledge-version mismatches reject. Uncertainty never turns into clearance.

## Roles and authority
- Editor / administrator: create a synthetic draft, save regression cases, submit the latest draft revision for review.
- Reviewer: may request changes on a submitted synthetic revision, cannot write rules or clinical approval; reviewer identity must differ from the author.
- Viewer / publisher: read and inspect synthetic records but neither can publish clinical rules here.
- Server role checks and optimistic workspace revision validation apply to all mutation operations. Review events are recorded independently and audited. A reviewer decision is editorial feedback, not credential verification or medical sign-off.
- No approval, publication, activation, or rollback-to-live operation is exposed.

## Clinical governance still required
Before any patient-facing release, an accountable qualified clinician must validate rule scope, population, sources, applicable context, exclusions, safety implications, translations, escalation wording and contraindications; record verifiable licensing/provenance and review dates; and separately review every proposed test pathway. Independent editorial and clinical reviewers must be credentialed and their authority separately verified, with conflicts of interest addressed. Human review and release management need immutable clinical versions, accountable sign-off, review expiry, withdrawal, rollback, operational monitoring, incident handling and privacy controls. Existing unreviewed vocabulary and synthetic outcomes are not clinical evidence. Clinical risk and local regulatory/legal obligations must be separately assessed.

## Testing vs clinical validation
Boolean truth, three-valued uncertainty, source/role restrictions, deterministic ordering, fallback and regression tests validate software behavior only. No actual medical rule, urgent-care decision or healthcare recommendation is derived or validated. Unknown inputs, conflicting rules, missing safety metadata and unavailable sources fail closed. No patient-identifiable information should be entered in Studio. The controlled fault selector exercises safety failure, unavailable provider, timeout, withdrawn/expired/corrupt knowledge, missing template and invalid translation. It performs no clinical action or knowledge write.
