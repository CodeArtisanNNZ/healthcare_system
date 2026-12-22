-- Dedicated isolated pilot database only. NEVER apply to HCCBD production.
BEGIN;
CREATE SCHEMA brain_pilot;
REVOKE ALL ON SCHEMA brain_pilot FROM PUBLIC;
CREATE TABLE brain_pilot.versions (
 id uuid PRIMARY KEY,
 revision bigint NOT NULL UNIQUE CHECK(revision>0),
 content jsonb NOT NULL CHECK(jsonb_typeof(content)='object' AND octet_length(content::text)<=2000000),
 archived_ids uuid[] NOT NULL DEFAULT '{}',
 content_hash text NOT NULL CHECK(content_hash ~ '^[0-9a-f]{64}$'),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(revision,id),
 CHECK(content ?& ARRAY['knowledge_sources','symptoms','aliases','language_expressions','medical_terminology','symptom_relationships','specialty_mappings','medicine_aliases','clinical_rules','follow_up_questions','response_templates','symptom_term_links']),
 CHECK(content-ARRAY['knowledge_sources','symptoms','aliases','language_expressions','medical_terminology','symptom_relationships','specialty_mappings','medicine_aliases','clinical_rules','follow_up_questions','response_templates','symptom_term_links']='{}'::jsonb),
 CHECK(jsonb_typeof(content->'symptoms')='array' AND jsonb_array_length(content->'symptoms') BETWEEN 1 AND 200),
 CHECK(jsonb_typeof(content->'aliases')='array' AND jsonb_array_length(content->'aliases')<=500),
 CHECK(content->'specialty_mappings'='[]'::jsonb AND content->'medicine_aliases'='[]'::jsonb AND content->'clinical_rules'='[]'::jsonb AND content->'follow_up_questions'='[]'::jsonb AND content->'response_templates'='[]'::jsonb)
);
CREATE TABLE brain_pilot.workspace (
 id integer PRIMARY KEY CHECK(id=1),
 owner_id text CHECK(length(owner_id) BETWEEN 1 AND 254),
 revision bigint NOT NULL DEFAULT 0 CHECK(revision>=0),
 draft_version_id uuid,
 -- Explicitly forbidden: single-owner pilot does not provide release approval.
 published_version_id uuid CHECK(published_version_id IS NULL),
 CHECK((owner_id IS NULL AND revision=0 AND draft_version_id IS NULL) OR (owner_id IS NOT NULL AND revision>0 AND draft_version_id IS NOT NULL)),
 FOREIGN KEY(revision,draft_version_id) REFERENCES brain_pilot.versions(revision,id)
);
INSERT INTO brain_pilot.workspace(id) VALUES(1);
CREATE TABLE brain_pilot.audit (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 revision bigint NOT NULL REFERENCES brain_pilot.versions(revision),
 actor_id text NOT NULL CHECK(length(actor_id) BETWEEN 1 AND 254),
 action text NOT NULL CHECK(action IN ('initialize','save-symptom','archive-symptom','restore-symptom','remove-alias')),
 entity_id uuid,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON brain_pilot.audit(revision DESC);
CREATE FUNCTION brain_pilot.reject_history_change() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN RAISE EXCEPTION 'pilot history is append-only' USING ERRCODE='55000'; END $$;
CREATE TRIGGER versions_immutable BEFORE UPDATE OR DELETE ON brain_pilot.versions FOR EACH ROW EXECUTE FUNCTION brain_pilot.reject_history_change();
CREATE TRIGGER audit_immutable BEFORE UPDATE OR DELETE ON brain_pilot.audit FOR EACH ROW EXECUTE FUNCTION brain_pilot.reject_history_change();
CREATE FUNCTION brain_pilot.guard_workspace() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP='DELETE' OR (OLD.owner_id IS NOT NULL AND NEW.owner_id IS DISTINCT FROM OLD.owner_id) OR NEW.revision<>OLD.revision+1 THEN
 RAISE EXCEPTION 'invalid pilot workspace revision or ownership change' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER workspace_guard BEFORE UPDATE OR DELETE ON brain_pilot.workspace FOR EACH ROW EXECUTE FUNCTION brain_pilot.guard_workspace();
ALTER TABLE brain_pilot.versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE brain_pilot.workspace ENABLE ROW LEVEL SECURITY;
ALTER TABLE brain_pilot.audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA brain_pilot FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA brain_pilot FROM PUBLIC;
-- No public or browser roles. App connection is an isolated server-only DB principal;
-- if a least-privilege runtime role is provisioned separately, explicitly grant only
-- SELECT + INSERT on immutable tables, SELECT + UPDATE on singleton workspace, and
-- matching role-scoped RLS policies. Never reuse a production credential.
COMMIT;

