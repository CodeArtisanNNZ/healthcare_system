# HCC Brain · Phase 3 — Relational knowledge schema

Migration: supabase/migrations/20261222230000_hcc_brain_knowledge_foundation.sql. 17 private tables plus the alias_conflicts security-invoker view. PostgreSQL UUID primary keys; versioned records generally have composite primary key (version_id,id), foreign keys to the same version, and a required same-version source. This prevents a record accidentally joining a different release. The SQL file is the canonical executable specification. Production was not migrated.

~~~mermaid
erDiagram
 KNOWLEDGE_VERSIONS ||--o{ KNOWLEDGE_VERSIONS : replaces
 KNOWLEDGE_VERSIONS ||--o{ KNOWLEDGE_SOURCES : contains
 KNOWLEDGE_VERSIONS ||--o{ SYMPTOMS : snapshots
 CONCEPT_IDENTITIES ||--o{ SYMPTOMS : stable_identity
 KNOWLEDGE_SOURCES ||--o{ SYMPTOMS : provenance
 KNOWLEDGE_SOURCES ||--o{ ALIASES : provenance
 SYMPTOMS ||--o{ ALIASES : multilingual
 KNOWLEDGE_SOURCES ||--o{ LANGUAGE_EXPRESSIONS : provenance
 KNOWLEDGE_SOURCES ||--o{ MEDICAL_TERMINOLOGY : provenance
 SYMPTOMS ||--o{ SYMPTOM_RELATIONSHIPS : from
 SYMPTOMS ||--o{ SYMPTOM_RELATIONSHIPS : to
 SYMPTOMS ||--o{ SYMPTOM_TERM_LINKS : vocabulary_link
 MEDICAL_TERMINOLOGY ||--o{ SYMPTOM_TERM_LINKS : target
 SYMPTOMS ||--o{ SPECIALTY_MAPPINGS : draft_mapping
 PUBLIC_SPECIALTIES ||--o{ SPECIALTY_MAPPINGS : existing_id
 PUBLIC_MEDICINES ||--o{ MEDICINE_ALIASES : existing_id
 KNOWLEDGE_SOURCES ||--o{ CLINICAL_RULES : provenance
 SYMPTOMS ||--o{ FOLLOW_UP_QUESTIONS : possible_question
 KNOWLEDGE_SOURCES ||--o{ RESPONSE_TEMPLATES : provenance
 KNOWLEDGE_VERSIONS ||--o{ REVIEW_SUBMISSIONS : review
 KNOWLEDGE_VERSIONS ||--o{ AUDIT_EVENTS : tracks
 KNOWLEDGE_VERSIONS |o--o| RELEASE_POINTER : active_dev
~~~

| Entity | Core data and integrity |
|---|---|
| knowledge_versions | UUID, scope, lifecycle status, content hash, predecessor FK, reviewer/publisher timestamps and identities; immutable after draft; version release pointer separate. |
| concept_identities | Stable symptom UUID and unique stable code, enforced across versions. |
| knowledge_sources | Code/title, optional reference URL, author, publication/access metadata, license, verification, notes, version timestamps. Unreviewed only in this phase. |
| symptoms | Stable UUID/code, canonical EN/BN, descriptions, category and body system, record/review status, source, version, timestamps. |
| aliases | UUID, symptom FK, original/normalized text, locale, type, activity/review, source and version. Unique per concept + locale + normalized expression; different concepts may share an expression, retaining ambiguity deliberately. |
| language_expressions | Locale, text, normalized text and expression kind; storage only, not interpretation of negation/duration/intensity. |
| medical_terminology | Localized term and definition, canonical labels, transliterations, category and external IDs; no proprietary database. |
| symptom_relationships / symptom_term_links | Version-pinned typed concept-to-concept and concept-to-term links; no self-relationship or unvalidated diagnosis inference. |
| specialty_mappings | Existing public.specialties UUID, context, conditions, priority/review/publication; draft only. |
| medicine_aliases | Existing public.medicines UUID, locale and search text/type; not linked to treatment rules. |
| clinical_rules | Typed declarative JSON definition, metadata, population/context/exclusions, priority within definition, reviewer/review dates; draft only, no evaluator integration. |
| follow_up_questions | Symptom FK, language, question, response type/options, category and order; no approved clinical question sequence. |
| response_templates | Locale/kind/plain text, allowlisted variables and review metadata; uncertainty and medical-guidance draft categories supported, medical-guidance blocks release; no patient-facing implementation. |
| review_submissions | Durable review decision and actor, note, review version and timestamp. |
| audit_events | Version, actor, action, entity/type/id and timestamp; append-only from controlled operations, no patient contents. |
| release_pointer | Current development release version only; rollback changes pointer, never historic records. |

All knowledge-library tables reference a source; reviewer and audit records are governance metadata rather than clinical source records. Foreign keys enforce the public directory references. RLS is enabled for private schema defense in depth. Direct table updates are restricted to drafts, version and identity changes blocked. No role used by current HCCBD is granted Brain access. See the migration for exact CHECK/UNIQUE/foreign-key/index definitions and 15-knowledge-governance.md for permissions.
