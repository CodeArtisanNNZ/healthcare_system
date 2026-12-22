# HCC Brain · Phase 3 — Governance and release boundaries

The initial vocabulary is original development material, linguistically and medically unreviewed. Source records explicitly say so, with no fabricated citations. Publication in the development scope means a frozen technical vocabulary snapshot only. It is not medical approval. No clinical release, medical rule evaluation, emergency classification, treatment, medication selection or dosage is authorized.

## Permission model
| Database role | Responsibility | Explicit exclusions |
|---|---|---|
| brain_editor | Create drafts, import, change draft records, read review/audit | Cannot approve, publish, set clinical approval or edit immutable versions |
| brain_clinician | Separate review authority; record development approve/reject | Cannot modify draft content through editor permission or publish alone; real credential vetting is future work |
| brain_publisher | Release approved development version and roll pointer back | Cannot approve clinical content or review own publication |
| brain_reader | Read published development versions and approved delivery projection | No draft writes, review actions, publication, patient data or clinical decisions |
| ordinary Supabase anon/authenticated/service_role | Existing HCCBD behavior | No Brain schema/table/function access |

Role groups are NOLOGIN, are not granted to app identities and require separately provisioned authorized accounts. Deployment/operator must not grant a broad bypass role or expose the schema through a Data API. Session identity, rather than caller-supplied reviewer IDs, is captured for audit. Explicit role membership, fixed function search paths and no PUBLIC execute keep the controlled lifecycle narrow. RLS plus privileges and draft triggers restrict data; owners/superusers remain trusted infrastructure principals, not runtime credentials.

## Lifecycle
~~~mermaid
stateDiagram-v2
 [*] --> Draft
 Draft --> InReview: editor submits and freezes
 InReview --> Draft: corrections or rejected review
 InReview --> Approved: separate development review
 Approved --> Published: independent publisher
 Published --> Published: retained immutable historic snapshot
 Published --> Archived: inactive branch only
 Published --> Draft: new version with predecessor
 note right of Published
   Development scope only.
   No clinical approval.
   Rollback repoints to ancestor.
 end note
~~~

The release pointer selects a published development version, preserves historical version IDs and allows rollback to an ancestor without overwriting either version. A new draft references a published predecessor; a publication must descend from the active release. Content updates are only allowed while draft. The editor submits the version with brain.submit_development_version; this freezes it before computeDraftProjectionHash reads it as in_review. The reviewer calls approve_development_version with that digest or reject_development_version to return it to draft. An independent publisher calls publish_development_version, or rollback_development_version/ archive_development_version for eligible historical releases. Hash and review/publisher metadata are retained. The SHA-256 hash covers the Phase 2-compatible projection, not every admin-only metadata field; SQL constraints and immutable-row triggers protect the rest. A bad reviewer-provided hash causes subsequent provider reads to fail closed, not clinical clearance. The provider independently validates the projected snapshot hash and refuses corrupted or incompatible data. Clinical source verification and active mappings/rules are blocked in this phase.

Audit events keep version ID, actor, action, entity and timestamp, not packet contents, patient records, private conversations or raw medical text. Reviewer comments should describe editorial changes, with no patient data. Clinical review requires a future credential verification/moderation process, applicable licensed authoritative references, documented uncertainty/urgent-case governance, test evidence, and explicit owner-approved phases before any patient integration. No clinician was represented as having reviewed this work.
