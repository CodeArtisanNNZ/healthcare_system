# HCC Brain · Phase 1 — Database assessment

Baseline e602dea2146467f01bb9acde64b2977cc5c71732, migration-derived schema only. PostgreSQL via Supabase Auth/Storage/PostgREST. No production credentials, private rows, schema-changing SQL, migrations or seeds used against production. Existing test creates an ephemeral PGlite database from migration 001 only. Migration file contents are development evidence, not proof of production state.

## 1. Relationship map

~~~mermaid
erDiagram
 AUTH_USERS ||--|| PROFILES : owns
 AUTH_USERS ||--o| PATIENT_HEALTH_DETAILS : owns
 PROFILES ||--o{ HEALTH_RECORDS : owns
 PROFILES ||--o{ ASSISTANT_MESSAGES : owns
 PROFILES ||--o{ CLINICAL_EPISODES : owns
 CLINICAL_EPISODES ||--o{ CLINICAL_EPISODE_EVIDENCE : collects
 CLINICAL_EPISODES |o--o{ ASSISTANT_MESSAGES : links
 SPECIALTIES ||--o{ DOCTORS : category
 SPECIALTIES ||--o{ SYMPTOM_RULES : routes
 SPECIALTIES |o--o{ SEARCH_ALIASES : maps
 SPECIALTIES |o--o{ SYMPTOM_CONCEPTS : defaults
 SYMPTOM_CONCEPTS ||--o{ SYMPTOM_ALIASES : labels
 SYMPTOM_CONCEPTS ||--o{ SYMPTOM_FOLLOWUP_QUESTIONS : questions
 SYMPTOM_CONCEPTS |o--o{ CLINICAL_EPISODES : primary
 SYMPTOM_CONCEPTS |o--o{ CLINICAL_EPISODE_EVIDENCE : explains
 SYMPTOM_FOLLOWUP_QUESTIONS |o--o{ CLINICAL_EPISODES : pending
 DOCTORS ||--o{ DOCTOR_LOCATIONS : chambers
 DOCTORS ||--o| DOCTOR_PRIVATE_CONTACTS : private
 MEDICINES ||--o{ MEDICINE_OFFERS : prices
 PROFILES ||--o{ APPOINTMENT_REQUESTS : requests
 APPOINTMENT_REQUESTS ||--o{ APPOINTMENT_REQUEST_CANDIDATES : preferences
 APPOINTMENT_REQUESTS ||--o{ APPOINTMENT_REQUEST_EVENTS : events
 DOCTORS ||--o{ APPOINTMENT_REQUEST_CANDIDATES : candidate
 PROFILES ||--o{ CAREGIVER_REQUESTS : requests
 CAREGIVERS ||--o| CAREGIVER_PRIVATE_CONTACTS : private
 CAREGIVERS |o--o{ CAREGIVER_REQUESTS : requested_or_assigned
~~~

Conventions below: text unless another type explicitly shown; UUID PKs id default gen_random_uuid() unless specified; created_at timestamptz NOT NULL default now() common where listed. NN means NOT NULL, UQ unique, nullable unless NN; FKs with delete behavior shown. Generic directory ACTIVE means status text NN default Active check Active/Inactive. All tables listed in public unless auth/storage marked. See exact referenced SQL for defaults where omitted in summaries.

## 2. Reference knowledge and clinical state tables

| Table / migration | Columns, types, constraints | Indexes / access |
|---|---|---|
| specialties (001:36) | id UUID PK, name text NN UQ nonempty, created_at | PK/UQ; initial anon/read then 002 private, admin CRUD |
| symptom_rules (001:37,013:3–4) | id UUID PK, keyword text NN nonempty, specialty_id UUID NN FK specialties RESTRICT, priority numeric NN default 0 >=0, emergency_notice text, patient_guidance text, created_at | symptom_specialty(specialty_id), 005 keyword_lower, specialty_priority; admin generic CRUD, active auth reads following 002 |
| search_aliases (004:7–32) | id UUID PK, alias NN, canonical_term NN, category NN enum doctor/medicine/hospital/lab-test/caregiver/ambulance, specialty_id UUID FK specialties SET NULL, language NN default English, created_at, UQ(alias,category) | PK/UQ; RLS active authenticated SELECT, admin writes |
| symptom_concepts (031:7–18) | id UUID PK, code NN UQ, canonical_name NN, canonical_bn, body_system, default_specialty_id UUID FK specialties SET NULL, routing_priority int NN default100, active bool NN true, created_at | PK/UQ; RLS active auth SELECT, no dedicated version/review tables |
| symptom_aliases (031:19–31) | id UUID PK, concept_id UUID NN FK symptom_concepts CASCADE, alias NN, language NN default mixed constraint en/bn/banglish/mixed, normalized_alias NN, created_at, UQ(concept_id,alias) | GIN(normalized_alias gin_trgm_ops), PK/UQ; RLS active auth read; duplicate normalized aliases across concepts possible |
| symptom_followup_questions (031:33–49) | id UUID PK, concept_id UUID NN FK CASCADE, attribute_key NN, question_en/bn/banglish NN, answer_type NN choice/text default choice, options jsonb NN [], priority int NN100, required bool NN true, active bool NN true, created_at, UQ(concept_id,attribute_key) | PK/UQ; active auth read |
| clinical_episodes (032:7–31) | id UUID PK, user_id UUID NN FK profiles CASCADE, conversation_id UUID NN, status NN active/closed, primary_concept_id UUID FK concepts SET NULL, primary_concept_code, primary_specialty_name, context_text NN default '', pending_question_id UUID FK followup_questions SET NULL, pending_attribute_key, urgency_level NN default unknown enum unknown/self_care/routine/soon/urgent/emergency, created_at, updated_at timestamptz NN now(), closed_at timestamptz | partial UQ(user_id,conversation_id) WHERE active; user_updated(user_id,updated_at DESC); owner active OR admin SELECT; service_role writes |
| clinical_episode_evidence (032:33–50) | id UUID PK, episode_id UUID NN FK episodes CASCADE, concept_id UUID FK concepts SET NULL, evidence_key NN, value NN, polarity NN default present enum present/absent/uncertain/answer, confidence numeric NN default .8 in [0,1], source_text, created_at, updated_at timestamptz NN now(), UQ(episode_id,evidence_key) | episode_updated, PK/UQ; read via owner active episode OR admin; service role writes; overwrite keyed facts, not immutable event history |
| assistant_messages (025:4–28;032:52–60) | id UUID PK, user_id UUID NN FK profiles CASCADE, role NN user/assistant, content NN trimmed 1..5000 chars, category/requested_category each optional category enum above, location, urgent bool NN false, metadata jsonb NN {}, created_at, conversation_id UUID optional, episode_id UUID FK episodes SET NULL | user_created descending, created descending, (user_id,conversation_id,created_at), (episode_id,created_at); RLS active owner OR admin SELECT; service_role all |

Clinical metadata presently has no required medical source citation, content version, reviewer identity/outcome, locale QA, release manifest, provenance trail, review state or rollback. symptom_rules and symptom_concepts/aliases independently influence results. No knowledge version recorded in episode or assistant message. Search aliases and symptom aliases are different tables. Do not combine by copying patient queries into knowledge.

## 3. Directories and lookup schema

| Table / migration | Columns (all data names only; no rows) | Constraints, indexes / access |
|---|---|---|
| doctors (001:38–44;014:1–5;017:4–21) | id UUID PK, user_id UUID UQ FK profiles SET NULL, full_name NN, registration_no, specialty_id UUID NN FK specialties RESTRICT, specialization, qualification, experience numeric, location, consultation_fee numeric(12,2), available_time, phone,email,image_path, ACTIVE,created_at; source_url, verified_on date, verification_status NN default Unverified; gender,sub_specialty,chamber_name,chamber_address,area,district,follow_up_fee numeric,available_days,consultation_type,conditions_treated | experience/fees >=0; verification Unverified/Needs review/Verified; gender Female/Male/Other or null; consultation Online/Chamber/Both or null; doctor_specialty, active district/area (017), active specialty/lower name/id + normalized name pattern (20261216). Private contact migration extracts contacts and clears public columns; code also references hospital_name **not created for doctors in checked SQL DDL**, see drift below. |
| doctor_private_contacts (014:7–25) | doctor_id UUID PK FK doctors CASCADE,phone,email,updated_at timestamptz NN now() | admin-only RLS, service_role; never include in Brain retrieval |
| doctor_locations (018:3–46) | id UUID PK, doctor_id UUID NN FK doctors CASCADE,chamber_name,address,area NN trim 2..120,district NN Dhaka,available_days,available_time,consultation_fee numeric >=0,source_url,verified_on date,verification_status NN default Needs review, is_primary bool NN false,created_at | verification 3 values above; doctor_id, lower(area)/doctor_id, 20261216 doctor/primary/created and normalized area/doctor; RLS doctor's Active or admin; admin CRUD |
| healthcare_area_fallbacks (018:49–69,021) | area text PK, canonical_area NN, nearby_areas text[] NN default {},created_at | PK, reference list; admin writes, read grants/policies refined in 021; verify actual current |
| hospitals (001:45;007:6–7) | id UUID PK,name NN,address,location,phone,email,emergency_phone,departments,description,image_path,ACTIVE,created_at,category | PK; admin updates, authenticated directory read; emergency/public access through dedicated routes varies |
| caregivers (001:46;027 workflow:83–101;029 organizations:3–18) | id UUID PK,full_name NN,gender,experience numeric,qualification,services,location,fee_per_day numeric(12,2),phone,email,availability,image_path,ACTIVE,created_at; patient_types,shift_types,languages,verification_status NN Needs review,source_or_agency,care_type,provider_type NN default Individual,provider_address,service_areas,supplied_genders,verified_on date | experience/fee>=0; provider_type Individual/Organization, verification Needs review/Directory checked/Verified; caregivers_gender_idx(gender), lower location; private contacts separate |
| caregiver_private_contacts (027 workflow:3–23;028) | caregiver_id UUID PK FK caregivers CASCADE,phone,email,internal_notes,updated_at timestamptz NN now() | admin-only RLS; no patient/Brain access |
| ambulances (001:47;010:3–11) | id UUID PK,service_name NN,driver_name,driver_phone,ambulance_type,vehicle_number,location,address,city,hospital_name,availability,rate numeric(12,2),image_path,ACTIVE,created_at; alternate_phone,coverage,source_url,verified_on date | rate>=0, lower location/city indexes; 003/010 dedicated public emergency RPC |
| lab_tests (001:48) | id UUID PK,test_name NN,laboratory_name,category,description,price numeric(12,2),location,address,contact,image_path,ACTIVE,created_at | price>=0; auth directory/admin writes |
| medicines (001:49) | id UUID PK,name NN,generic,strength,ACTIVE,created_at | PK; no dedicated brand, formulation identifier, manufacturer, alias, medicine trigram index or vocab provenance in baseline DDL |
| medicine_offers (001:50) | id UUID PK,medicine_id UUID NN FK medicines CASCADE,seller NN,price numeric(12,2) NN>=0,url NN HTTPS prefix,checked_on date NN,created_at | offer_medicine index; admin writes; separate from dynamic seller response |

Directory reads originally anon/authenticated (001); 002 revokes broad anon access and makes directory-images private; 003 and revised 010 expose selected verified ambulance fields via public RPC. 007/008/012 location precision and fuzzy filtering; 018 v3 chamber fallback; 020 symptom intent type fix; timestamped Dec v3 optimized exact specialty. Do not infer public browse from marketing UI; check DB grants and server guards. Availability strings are not a booking calendar. Brain should never read private provider contacts.

## 4. Identity, records and booking relations (isolated from Brain knowledge)

| Table / definitions | Columns | Constraints, indexes, access |
|---|---|---|
| auth.users (Supabase managed) | id UUID PK, auth-controlled email/metadata; full hosted schema not audited | provider-managed auth |
| profiles (001:4–35,022 trigger) | id UUID PK FK auth.users CASCADE,full_name NN '',email NN,role NN patient/doctor/admin default patient,status NN Active/Inactive,phone,address,date_of_birth date,gender,blood_group,avatar_path,created_at | owner/admin SELECT; limited mutable profile fields; role/status/email not writable from normal API; auth trigger rejects metadata role escalation |
| patient_health_details (037) | user_id UUID PK FK auth.users CASCADE; birth_time time, birth_offset_minutes int NN 360 [-720,840],height_cm numeric 20..300,weight_kg numeric .2..700,allergies/conditions/medications/family_history/vaccinations text NN '' each <=2000,body_notes jsonb NN {} object<=100000 bytes | owner-only RLS select/insert/update; no role-based active check in these policies, page/server action require patient; do not join to Brain by default |
| health_records (001:51–62) | id UUID PK,user_id UUID NN FK profiles CASCADE,kind NN prescription/report,file_name NN,path NN UQ,description,created_at; owner directory prefix constraint | records_owner_date; owner active row isolation select/insert/delete, even admin does not get blanket access |
| search_limits (001:173–192) | user_id UUID PK FK profiles CASCADE,window_start timestamptz NN,request_count int NN | RLS, direct grants revoked; consume_search_quota active user 5/min via guarded definer; no use in current src search path found |
| signup_limits (022:4–15) | key_hash text PK,window_start timestamptz NN now(),attempts int NN default0 >=0,updated_at timestamptz NN now() | service role only, guarded quota RPC |
| appointment_requests (013:6–32) | id UUID PK,patient_id UUID NN FK profiles CASCADE,specialty_id FK specialties SET NULL,requested_doctor_id/assigned_doctor_id UUID FK doctors SET NULL,preferred_date date NN,preferred_time_start/end time NN,alternate_date date,alternate_time_start/end time,budget_min/budget_max numeric NN,area NN,concern_summary,status NN Requested/Reviewing/Confirmed/Declined/Cancelled/Completed,confirmed_at/time timestamptz,contact_info,admin_note,created_at,updated_at timestamptz NN now() | min>=0 max>=min, area length2–120, concern<=1200, end>start, alternate fields consistency; patient+created, status+created, partial assigned/requested doctor and specialty indexes; own or admin SELECT, patient requested-only insert, admin update |
| appointment_request_candidates (013:34–40) | request_id UUID NN FK requests CASCADE,doctor_id UUID NN FK doctors CASCADE,preference_rank smallint NN 1–3; composite PK(request_id,doctor_id), UQ(request_id,preference_rank) | doctor index, scoped RLS |
| appointment_request_events (013:42–50) | id bigint identity PK,request_id UUID NN FK requests CASCADE,actor_id UUID FK profiles SET NULL,from_status,to_status NN,note,created_at | request+created, partial actor index; scoped RLS; not Brain knowledge audit |
| caregiver_requests (027:25–79,105–219) | id UUID PK,patient_id UUID NN FK profiles CASCADE,requested_caregiver_id/assigned_caregiver_id UUID FK caregivers SET NULL,care_type NN,area NN 2–120,preferred_date date NN,time_period NN,duration NN,budget_max numeric NN>=0,care_notes <=1200,status NN Requested,confirmed_time timestamptz,contact_info,admin_note,confirmed_at timestamptz,created_at,updated_at timestamptz NN now(),caregiver_gender_preference NN Any,patient_type,patient_age_group,mobility_level,service_address | CHECK enums care_type 11 types, time_period morning/afternoon/evening/overnight/24-hour/anytime, duration A few hours/1 day/3 days/1 week/2 weeks/1 month/Ongoing support, status Requested/Reviewing/Confirmed/Declined/Completed/Cancelled, gender Any/Female/Male; patient type/age/mobility enumerated 027:172–212. status+created desc, own/admin select, patient Requested insert, admin updates. |

Storage: managed storage.buckets and storage.objects referenced by 001; health-records and avatars private, directory-images initially public then 002 private. Bucket limit 3 MiB; health-records JPEG/PNG/PDF, avatars/images JPEG/PNG; upload verifies MIME, file signature, owner-prefix UUID and size in lib/storage.ts; signed URLs 300 seconds. No content ingestion, indexing or image/OCR in proposed Brain by default. Subscription/AppLink tables absent from audited main migration files; non-main feature branch schemas not production evidence.

## 5. Schema and migration gaps

- 46 migration files, including duplicate numeric prefixes 008, 027, 028, 029, 030 and 031, mixed date-based prefixes 20260917 and 20261216. Migration order/tracking on deployed Supabase not inspected. Multiple definitions of normalize_symptom_phrase, match_symptom_concepts and triage should be reconciled in a staging schema lineage, not assume latest lexical name was applied.
- pg_trgm extension configured schema extensions in 004/005/007; 031 uses unqualified gin_trgm_ops for index; verify extensions search_path when replaying in isolated staging. Actual extension version and plans not known.
- Source queries, 015+ and latest v3 reference doctors.hospital_name, but no DDL adding doctors.hospital_name was located in tracked baseline migrations (001 adds it only to ambulances). May exist via prior manual migration/import, remains schema drift risk. Similar legacy/import-only assumptions must be checked with metadata in staging; do not execute corrective migration during Phase 1.
- Existing unit security regression applies 001 only, not later private directory/clinical chat/episode/health details rules; does not demonstrate production RLS. Need staging metadata and full migration replay against synthetic fixture before Phase 2 migrations. Existing source adminClient uses service-role (RLS bypass intentionally); scope ownership checks and no privileges from client-supplied IDs. 
- No live counts, underlying indexes, installed functions, migrations actually applied, role grants, DB latency or clinical/reference completeness verified. Do not read production patient records to resolve.

## 6. Isolation recommendation

Create a dedicated logical knowledge module/schema (e.g. hcc_brain, not exposed to REST by default). Keep existing clinical_episodes, clinical_episode_evidence, assistant_messages separate as sensitive runtime state. New future tables proposed, not created: knowledge_release (version/status/checksum), concept_revision, alias_revision (locale/script/normalized form), followup_revision, rule_revision (typed predicate/action, source IDs), rule_source (reference/retrieved/review), review_event (editor/reviewer/decision/timestamp), publishing_event (version and rollback), test_case (synthetic only), match_profile_revision. Immutable versions; one validated active release pointer; reference existing specialties.id through a versioned mapping and stale-reference check; add minimal release ID to private episode metadata only after privacy review. Use dedicated server repository adapter with least privilege read of published content and separate reviewer-authorized writes; avoid service-role access for arbitrary browser requests. If exposed schema required, explicit grants + RLS; reviewer is separate from generic admin; no training import of health_records, assistant_messages, profile IDs/contact data or vendor history. No public exposure of patient data, no secrets in Git. Clinical knowledge source text and reviewer metadata require access review; retention/deletion of raw conversation data handled independently. See 05 for proposed architecture; no migration made.
