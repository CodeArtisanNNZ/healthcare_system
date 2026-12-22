-- Phase 3: isolated knowledge repository. Do not run against production.
BEGIN;
CREATE SCHEMA brain;
REVOKE ALL ON SCHEMA brain FROM PUBLIC;
DO $$ BEGIN
IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='brain_editor') THEN CREATE ROLE brain_editor NOLOGIN; END IF;
IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='brain_clinician') THEN CREATE ROLE brain_clinician NOLOGIN; END IF;
IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='brain_publisher') THEN CREATE ROLE brain_publisher NOLOGIN; END IF;
IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='brain_reader') THEN CREATE ROLE brain_reader NOLOGIN; END IF;
END $$;
GRANT USAGE ON SCHEMA brain TO brain_editor,brain_clinician,brain_publisher,brain_reader;
CREATE DOMAIN brain.locale AS text CHECK (VALUE IN ('en','bn','banglish','mixed'));
CREATE DOMAIN brain.code AS text CHECK (VALUE ~ '^[a-z0-9][a-z0-9_-]{0,95}$');
CREATE DOMAIN brain.review_state AS text CHECK (VALUE IN ('draft','in_review','approved','rejected'));
CREATE DOMAIN brain.label AS text CHECK(length(trim(VALUE)) BETWEEN 1 AND 200);
CREATE TABLE brain.knowledge_versions(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','in_review','approved','published','archived')),
 scope text NOT NULL DEFAULT 'development' CHECK(scope IN ('development','clinical')),
 content_hash text CHECK(content_hash ~ '^[0-9a-f]{64}$'),replaces_version_id uuid REFERENCES brain.knowledge_versions(id),
 description text NOT NULL DEFAULT '',created_at timestamptz NOT NULL DEFAULT now(),approved_at timestamptz,published_at timestamptz,approved_by name,published_by name,
 CHECK(replaces_version_id IS DISTINCT FROM id),
 CHECK((status IN ('draft','in_review') AND content_hash IS NULL AND approved_at IS NULL AND published_at IS NULL AND approved_by IS NULL AND published_by IS NULL)
 OR (status='approved' AND content_hash IS NOT NULL AND approved_at IS NOT NULL AND approved_by IS NOT NULL AND published_at IS NULL AND published_by IS NULL)
 OR (status IN ('published','archived') AND content_hash IS NOT NULL AND approved_at IS NOT NULL AND approved_by IS NOT NULL AND published_at IS NOT NULL AND published_by IS NOT NULL AND approved_by<>published_by))
);
CREATE INDEX ON brain.knowledge_versions(replaces_version_id);
CREATE INDEX ON brain.knowledge_versions(scope,status);
CREATE TABLE brain.concept_identities(id uuid PRIMARY KEY,code brain.code NOT NULL UNIQUE,UNIQUE(id,code));
CREATE TABLE brain.knowledge_sources(
 version_id uuid NOT NULL REFERENCES brain.knowledge_versions(id),
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 code brain.code NOT NULL,title brain.label NOT NULL,
 uri text CHECK(uri IS NULL OR uri ~ '^https://[^[:space:]]+$'),license brain.label NOT NULL,
 verification_status text NOT NULL DEFAULT 'unreviewed' CHECK(verification_status IN ('unreviewed','verified','rejected')),
 notes text NOT NULL DEFAULT '',
 author text,
 publication_date date,
 category text,
 accessed_at timestamptz,
 source_version text,UNIQUE(version_id,code),
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(version_id,id)
);
CREATE TABLE brain.symptoms(
 version_id uuid NOT NULL REFERENCES brain.knowledge_versions(id),
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 code brain.code NOT NULL,name_en brain.label NOT NULL,name_bn brain.label NOT NULL,
 description_en text NOT NULL DEFAULT '',
 description_bn text NOT NULL DEFAULT '',category brain.label NOT NULL,body_system brain.label,
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','active','retired')),review_status brain.review_state NOT NULL DEFAULT 'draft',UNIQUE(version_id,code),FOREIGN KEY(id,code) REFERENCES brain.concept_identities(id,code),
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(version_id,id),source_id uuid NOT NULL, FOREIGN KEY(version_id,source_id) REFERENCES brain.knowledge_sources(version_id,id)
);
CREATE INDEX ON brain.symptoms(version_id,source_id);
CREATE TABLE brain.aliases(
 version_id uuid NOT NULL REFERENCES brain.knowledge_versions(id),
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 symptom_id uuid NOT NULL,locale brain.locale NOT NULL,expression brain.label NOT NULL,normalized_expression brain.label NOT NULL,
 kind text NOT NULL CHECK(kind IN ('canonical','synonym','spelling','regional','colloquial','transliteration','abbreviation')),
 status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')),review_status brain.review_state NOT NULL DEFAULT 'draft',UNIQUE(version_id,symptom_id,locale,normalized_expression),FOREIGN KEY(version_id,symptom_id) REFERENCES brain.symptoms(version_id,id),
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(version_id,id),source_id uuid NOT NULL, FOREIGN KEY(version_id,source_id) REFERENCES brain.knowledge_sources(version_id,id)
);
CREATE INDEX ON brain.aliases(version_id,source_id);
CREATE TABLE brain.language_expressions(
 version_id uuid NOT NULL REFERENCES brain.knowledge_versions(id),
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 locale brain.locale NOT NULL,expression brain.label NOT NULL,normalized_expression brain.label NOT NULL,kind brain.label NOT NULL,review_status brain.review_state NOT NULL DEFAULT 'draft',UNIQUE(version_id,locale,normalized_expression,kind),
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(version_id,id),source_id uuid NOT NULL, FOREIGN KEY(version_id,source_id) REFERENCES brain.knowledge_sources(version_id,id)
);
CREATE INDEX ON brain.language_expressions(version_id,source_id);
CREATE TABLE brain.medical_terminology(
 version_id uuid NOT NULL REFERENCES brain.knowledge_versions(id),
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 locale brain.locale NOT NULL,term brain.label NOT NULL,
 definition text NOT NULL,canonical_en brain.label,canonical_bn brain.label,
 banglish_aliases text[] NOT NULL DEFAULT '{}',
 category text,
 external_ids jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(external_ids)='object'),review_status brain.review_state NOT NULL DEFAULT 'draft',UNIQUE(version_id,locale,term),
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(version_id,id),source_id uuid NOT NULL, FOREIGN KEY(version_id,source_id) REFERENCES brain.knowledge_sources(version_id,id)
);
CREATE INDEX ON brain.medical_terminology(version_id,source_id);
CREATE TABLE brain.symptom_relationships(
 version_id uuid NOT NULL REFERENCES brain.knowledge_versions(id),
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 from_symptom_id uuid NOT NULL,
 to_symptom_id uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('related','broader','narrower')),review_status brain.review_state NOT NULL DEFAULT 'draft',UNIQUE(version_id,from_symptom_id,to_symptom_id,kind),CHECK(from_symptom_id<>to_symptom_id),FOREIGN KEY(version_id,from_symptom_id) REFERENCES brain.symptoms(version_id,id),FOREIGN KEY(version_id,to_symptom_id) REFERENCES brain.symptoms(version_id,id),
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(version_id,id),source_id uuid NOT NULL, FOREIGN KEY(version_id,source_id) REFERENCES brain.knowledge_sources(version_id,id)
);
CREATE INDEX ON brain.symptom_relationships(version_id,source_id);
CREATE TABLE brain.specialty_mappings(
 version_id uuid NOT NULL REFERENCES brain.knowledge_versions(id),
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 symptom_id uuid NOT NULL,
 specialty_id uuid NOT NULL REFERENCES public.specialties(id),
 context jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(context)='object'),
 conditions jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(conditions)='object'),
 priority integer NOT NULL DEFAULT 0 CHECK(priority BETWEEN 0 AND 10000),publication_status brain.review_state NOT NULL DEFAULT 'draft',review_status brain.review_state NOT NULL DEFAULT 'draft',UNIQUE(version_id,symptom_id,specialty_id),FOREIGN KEY(version_id,symptom_id) REFERENCES brain.symptoms(version_id,id),
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(version_id,id),source_id uuid NOT NULL, FOREIGN KEY(version_id,source_id) REFERENCES brain.knowledge_sources(version_id,id)
);
CREATE INDEX ON brain.specialty_mappings(version_id,source_id);
CREATE TABLE brain.medicine_aliases(
 version_id uuid NOT NULL REFERENCES brain.knowledge_versions(id),
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 medicine_id uuid NOT NULL REFERENCES public.medicines(id),locale brain.locale NOT NULL,expression brain.label NOT NULL,normalized_expression brain.label NOT NULL,
 kind text NOT NULL DEFAULT 'spelling' CHECK(kind IN ('brand','generic','spelling','transliteration','synonym')),review_status brain.review_state NOT NULL DEFAULT 'draft',UNIQUE(version_id,medicine_id,locale,normalized_expression),
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(version_id,id),source_id uuid NOT NULL, FOREIGN KEY(version_id,source_id) REFERENCES brain.knowledge_sources(version_id,id)
);
CREATE INDEX ON brain.medicine_aliases(version_id,source_id);
CREATE TABLE brain.clinical_rules(
 version_id uuid NOT NULL REFERENCES brain.knowledge_versions(id),
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 code brain.code NOT NULL,
 rule_version integer NOT NULL CHECK(rule_version>0),name brain.label NOT NULL DEFAULT 'Unreviewed draft',
 description text,
 definition jsonb NOT NULL CHECK(jsonb_typeof(definition)='object' AND octet_length(definition::text)<=50000),
 population jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(population)='object'),
 context jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(context)='object'),
 exclusions jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(exclusions)='array'),
 reviewer name,
 effective_at timestamptz,
 review_due_at timestamptz,publication_status brain.review_state NOT NULL DEFAULT 'draft',review_status brain.review_state NOT NULL DEFAULT 'draft',UNIQUE(version_id,code,rule_version),
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(version_id,id),source_id uuid NOT NULL, FOREIGN KEY(version_id,source_id) REFERENCES brain.knowledge_sources(version_id,id)
);
CREATE INDEX ON brain.clinical_rules(version_id,source_id);
CREATE TABLE brain.follow_up_questions(
 version_id uuid NOT NULL REFERENCES brain.knowledge_versions(id),
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 symptom_id uuid NOT NULL,locale brain.locale NOT NULL,
 text text NOT NULL CHECK(length(trim(text)) BETWEEN 1 AND 200),
 text_en text,
 text_bn text,
 response_type text NOT NULL DEFAULT 'text' CHECK(response_type IN ('text','boolean','choice','number','duration')),
 options jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(options)='array'),
 category text,
 sort_order integer NOT NULL DEFAULT 0,review_status brain.review_state NOT NULL DEFAULT 'draft',FOREIGN KEY(version_id,symptom_id) REFERENCES brain.symptoms(version_id,id),
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(version_id,id),source_id uuid NOT NULL, FOREIGN KEY(version_id,source_id) REFERENCES brain.knowledge_sources(version_id,id)
);
CREATE INDEX ON brain.follow_up_questions(version_id,source_id);
CREATE TABLE brain.response_templates(
 version_id uuid NOT NULL REFERENCES brain.knowledge_versions(id),
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 locale brain.locale NOT NULL CHECK(locale IN ('en','bn')),
 kind text NOT NULL CHECK(kind IN ('match','clarify','unsupported','unavailable','uncertainty','medical-guidance')),
 text text NOT NULL CHECK(length(trim(text)) BETWEEN 1 AND 400 AND text !~ '[<>]'),
 allowed_variables text[] NOT NULL DEFAULT '{}' CHECK(allowed_variables <@ ARRAY['request_id','language','processing_status']::text[]),
 safe_markup text NOT NULL DEFAULT 'plain' CHECK(safe_markup='plain'),review_status brain.review_state NOT NULL DEFAULT 'draft',UNIQUE(version_id,locale,kind),
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(version_id,id),source_id uuid NOT NULL, FOREIGN KEY(version_id,source_id) REFERENCES brain.knowledge_sources(version_id,id)
);
CREATE INDEX ON brain.response_templates(version_id,source_id);
CREATE TABLE brain.symptom_term_links(
 version_id uuid NOT NULL REFERENCES brain.knowledge_versions(id),
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 symptom_id uuid NOT NULL,
 terminology_id uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('body-system','category','vocabulary')),review_status brain.review_state NOT NULL DEFAULT 'draft',UNIQUE(version_id,symptom_id,terminology_id,kind),FOREIGN KEY(version_id,symptom_id) REFERENCES brain.symptoms(version_id,id),FOREIGN KEY(version_id,terminology_id) REFERENCES brain.medical_terminology(version_id,id),
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(version_id,id),source_id uuid NOT NULL, FOREIGN KEY(version_id,source_id) REFERENCES brain.knowledge_sources(version_id,id)
);
CREATE INDEX ON brain.symptom_term_links(version_id,source_id);
CREATE INDEX ON brain.aliases(version_id,locale,normalized_expression);
CREATE INDEX ON brain.specialty_mappings(specialty_id);
CREATE INDEX ON brain.medicine_aliases(medicine_id);
CREATE INDEX ON brain.medicine_aliases(version_id,locale,normalized_expression);
CREATE TABLE brain.review_submissions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),version_id uuid NOT NULL REFERENCES brain.knowledge_versions(id),reviewer name NOT NULL,decision text NOT NULL CHECK(decision IN ('approve-development','reject-development')),note text NOT NULL CHECK(length(trim(note)) BETWEEN 1 AND 2000),content_hash text CHECK(content_hash ~ '^[0-9a-f]{64}$'),created_at timestamptz NOT NULL DEFAULT now(),CHECK((decision='approve-development' AND content_hash IS NOT NULL) OR (decision='reject-development' AND content_hash IS NULL)));
CREATE INDEX ON brain.review_submissions(version_id);
CREATE TABLE brain.release_pointer(scope text PRIMARY KEY CHECK(scope='development'),version_id uuid REFERENCES brain.knowledge_versions(id),updated_at timestamptz NOT NULL DEFAULT now());
INSERT INTO brain.release_pointer(scope) VALUES('development');
CREATE TABLE brain.audit_events(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),version_id uuid NOT NULL REFERENCES brain.knowledge_versions(id),actor name NOT NULL,action text NOT NULL,entity text NOT NULL,entity_id uuid,created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX ON brain.audit_events(version_id,created_at);
-- Fixed search_path and explicit privileges; session_user is distinct from the SET ROLE privilege group.
CREATE FUNCTION brain.require_role(wanted name) RETURNS void LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
BEGIN IF (CASE WHEN current_setting('role',true) IS NULL OR current_setting('role',true)='none' THEN session_user::name ELSE current_setting('role',true)::name END)<>wanted THEN RAISE EXCEPTION 'explicit brain role required' USING ERRCODE='42501'; END IF; END $$;
CREATE FUNCTION brain.guard_draft() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v uuid;s text;BEGIN
 v:=CASE WHEN TG_OP='DELETE' THEN OLD.version_id ELSE NEW.version_id END;
 IF TG_OP='UPDATE' AND (NEW.version_id<>OLD.version_id OR NEW.id<>OLD.id) THEN RAISE EXCEPTION 'identity/version cannot change';END IF;
 SELECT status INTO s FROM brain.knowledge_versions WHERE id=v FOR UPDATE;
 IF s IS DISTINCT FROM 'draft' THEN RAISE EXCEPTION 'knowledge snapshot immutable outside draft' USING ERRCODE='55000';END IF;
 IF TG_OP='DELETE' THEN RETURN OLD;END IF;
 IF TG_OP='UPDATE' THEN NEW.updated_at:=now();END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION brain.symptom_identity_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN INSERT INTO brain.concept_identities(id,code) VALUES(NEW.id,NEW.code) ON CONFLICT DO NOTHING;
 IF NOT EXISTS(SELECT 1 FROM brain.concept_identities WHERE id=NEW.id AND code=NEW.code) THEN RAISE EXCEPTION 'stable concept code/ID mismatch' USING ERRCODE='23514';END IF;RETURN NEW;END $$;
CREATE FUNCTION brain.draft_status_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_TABLE_NAME='knowledge_sources' THEN
  IF NEW.verification_status<>'unreviewed' THEN RAISE EXCEPTION 'source verification unavailable in Phase 3';END IF;
 ELSE
  IF NEW.review_status<>'draft' THEN RAISE EXCEPTION 'clinical approval unavailable in Phase 3';END IF;
  IF TG_TABLE_NAME IN ('clinical_rules','specialty_mappings') THEN
    IF NEW.publication_status<>'draft' THEN RAISE EXCEPTION 'clinical publication unavailable in Phase 3';END IF;
  END IF;
  IF TG_TABLE_NAME='clinical_rules' THEN
    IF NEW.reviewer IS NOT NULL OR NEW.effective_at IS NOT NULL THEN RAISE EXCEPTION 'clinical rule signoff unavailable in Phase 3';END IF;
  END IF;
 END IF;RETURN NEW;
END $$;
CREATE FUNCTION brain.entity_audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP='DELETE' THEN INSERT INTO brain.audit_events(version_id,actor,action,entity,entity_id) VALUES(OLD.version_id,session_user,TG_OP,TG_TABLE_NAME,OLD.id);RETURN OLD;
 ELSE INSERT INTO brain.audit_events(version_id,actor,action,entity,entity_id) VALUES(NEW.version_id,session_user,TG_OP,TG_TABLE_NAME,NEW.id);RETURN NEW;END IF;
END $$;
CREATE FUNCTION brain.version_insert_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.status<>'draft' THEN RAISE EXCEPTION 'new version must be draft';END IF;
 IF NEW.replaces_version_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM brain.knowledge_versions WHERE id=NEW.replaces_version_id AND status='published' AND scope=NEW.scope) THEN RAISE EXCEPTION 'lineage requires published predecessor of same scope';END IF;
 INSERT INTO brain.audit_events(version_id,actor,action,entity,entity_id) VALUES(NEW.id,session_user,'create-version','knowledge_versions',NEW.id);RETURN NEW;
END $$;
CREATE TRIGGER a_guard_identity BEFORE INSERT OR UPDATE ON brain.symptoms FOR EACH ROW EXECUTE FUNCTION brain.symptom_identity_guard();
CREATE TRIGGER version_insert_audit AFTER INSERT ON brain.knowledge_versions FOR EACH ROW EXECUTE FUNCTION brain.version_insert_guard();
ALTER TABLE brain.knowledge_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY version_staff_read ON brain.knowledge_versions FOR SELECT TO brain_editor,brain_clinician,brain_publisher USING(true);
CREATE POLICY version_reader_read ON brain.knowledge_versions FOR SELECT TO brain_reader USING(scope='development' AND status='published');
CREATE POLICY version_editor_create ON brain.knowledge_versions FOR INSERT TO brain_editor WITH CHECK(status='draft');
GRANT SELECT ON brain.knowledge_versions TO brain_editor,brain_clinician,brain_publisher,brain_reader;
GRANT INSERT(id,scope,replaces_version_id,description) ON brain.knowledge_versions TO brain_editor;
ALTER TABLE brain.knowledge_sources ENABLE ROW LEVEL SECURITY;
CREATE POLICY staff_read ON brain.knowledge_sources FOR SELECT TO brain_editor,brain_clinician,brain_publisher USING(true);
CREATE POLICY reader_read ON brain.knowledge_sources FOR SELECT TO brain_reader USING(EXISTS(SELECT 1 FROM brain.knowledge_versions v WHERE v.id=version_id AND v.scope='development' AND v.status='published'));
CREATE POLICY editor_draft ON brain.knowledge_sources FOR ALL TO brain_editor USING(EXISTS(SELECT 1 FROM brain.knowledge_versions v WHERE v.id=version_id AND v.status='draft')) WITH CHECK(EXISTS(SELECT 1 FROM brain.knowledge_versions v WHERE v.id=version_id AND v.status='draft'));
GRANT SELECT ON brain.knowledge_sources TO brain_editor,brain_clinician,brain_publisher,brain_reader;
GRANT INSERT,UPDATE,DELETE ON brain.knowledge_sources TO brain_editor;
CREATE TRIGGER z_guard_draft BEFORE INSERT OR UPDATE OR DELETE ON brain.knowledge_sources FOR EACH ROW EXECUTE FUNCTION brain.guard_draft();
CREATE TRIGGER z_entity_audit AFTER INSERT OR UPDATE OR DELETE ON brain.knowledge_sources FOR EACH ROW EXECUTE FUNCTION brain.entity_audit();
CREATE TRIGGER y_draft_status BEFORE INSERT OR UPDATE ON brain.knowledge_sources FOR EACH ROW EXECUTE FUNCTION brain.draft_status_guard();
ALTER TABLE brain.symptoms ENABLE ROW LEVEL SECURITY;
CREATE POLICY staff_read ON brain.symptoms FOR SELECT TO brain_editor,brain_clinician,brain_publisher USING(true);
CREATE POLICY reader_read ON brain.symptoms FOR SELECT TO brain_reader USING(EXISTS(SELECT 1 FROM brain.knowledge_versions v WHERE v.id=version_id AND v.scope='development' AND v.status='published'));
CREATE POLICY editor_draft ON brain.symptoms FOR ALL TO brain_editor USING(EXISTS(SELECT 1 FROM brain.knowledge_versions v WHERE v.id=version_id AND v.status='draft')) WITH CHECK(EXISTS(SELECT 1 FROM brain.knowledge_versions v WHERE v.id=version_id AND v.status='draft'));
GRANT SELECT ON brain.symptoms TO brain_editor,brain_clinician,brain_publisher,brain_reader;
GRANT INSERT,UPDATE,DELETE ON brain.symptoms TO brain_editor;
CREATE TRIGGER z_guard_draft BEFORE INSERT OR UPDATE OR DELETE ON brain.symptoms FOR EACH ROW EXECUTE FUNCTION brain.guard_draft();
CREATE TRIGGER z_entity_audit AFTER INSERT OR UPDATE OR DELETE ON brain.symptoms FOR EACH ROW EXECUTE FUNCTION brain.entity_audit();
CREATE TRIGGER y_draft_status BEFORE INSERT OR UPDATE ON brain.symptoms FOR EACH ROW EXECUTE FUNCTION brain.draft_status_guard();
ALTER TABLE brain.aliases ENABLE ROW LEVEL SECURITY;
CREATE POLICY staff_read ON brain.aliases FOR SELECT TO brain_editor,brain_clinician,brain_publisher USING(true);
CREATE POLICY reader_read ON brain.aliases FOR SELECT TO brain_reader USING(EXISTS(SELECT 1 FROM brain.knowledge_versions v WHERE v.id=version_id AND v.scope='development' AND v.status='published'));
CREATE POLICY editor_draft ON brain.aliases FOR ALL TO brain_editor USING(EXISTS(SELECT 1 FROM brain.knowledge_versions v WHERE v.id=version_id AND v.status='draft')) WITH CHECK(EXISTS(SELECT 1 FROM brain.knowledge_versions v WHERE v.id=version_id AND v.status='draft'));
GRANT SELECT ON brain.aliases TO brain_editor,brain_clinician,brain_publisher,brain_reader;
GRANT INSERT,UPDATE,DELETE ON brain.aliases TO brain_editor;
CREATE TRIGGER z_guard_draft BEFORE INSERT OR UPDATE OR DELETE ON brain.aliases FOR EACH ROW EXECUTE FUNCTION brain.guard_draft();
CREATE TRIGGER z_entity_audit AFTER INSERT OR UPDATE OR DELETE ON brain.aliases FOR EACH ROW EXECUTE FUNCTION brain.entity_audit();
CREATE TRIGGER y_draft_status BEFORE INSERT OR UPDATE ON brain.aliases FOR EACH ROW EXECUTE FUNCTION brain.draft_status_guard();
ALTER TABLE brain.language_expressions ENABLE ROW LEVEL SECURITY;
CREATE POLICY staff_read ON brain.language_expressions FOR SELECT TO brain_editor,brain_clinician,brain_publisher USING(true);
CREATE POLICY reader_read ON brain.language_expressions FOR SELECT TO brain_reader USING(EXISTS(SELECT 1 FROM brain.knowledge_versions v WHERE v.id=version_id AND v.scope='development' AND v.status='published'));
CREATE POLICY editor_draft ON brain.language_expressions FOR ALL TO brain_editor USING(EXISTS(SELECT 1 FROM brain.knowledge_versions v WHERE v.id=version_id AND v.status='draft')) WITH CHECK(EXISTS(SELECT 1 FROM brain.knowledge_versions v WHERE v.id=version_id AND v.status='draft'));
GRANT SELECT ON brain.language_expressions TO brain_editor,brain_clinician,brain_publisher,brain_reader;
GRANT INSERT,UPDATE,DELETE ON brain.language_expressions TO brain_editor;
CREATE TRIGGER z_guard_draft BEFORE INSERT OR UPDATE OR DELETE ON brain.language_expressions FOR EACH ROW EXECUTE FUNCTION brain.guard_draft();
CREATE TRIGGER z_entity_audit AFTER INSERT OR UPDATE OR DELETE ON brain.language_expressions FOR EACH ROW EXECUTE FUNCTION brain.entity_audit();
CREATE TRIGGER y_draft_status BEFORE INSERT OR UPDATE ON brain.language_expressions FOR EACH ROW EXECUTE FUNCTION brain.draft_status_guard();
ALTER TABLE brain.medical_terminology ENABLE ROW LEVEL SECURITY;
CREATE POLICY staff_read ON brain.medical_terminology FOR SELECT TO brain_editor,brain_clinician,brain_publisher USING(true);
CREATE POLICY reader_read ON brain.medical_terminology FOR SELECT TO brain_reader USING(EXISTS(SELECT 1 FROM brain.knowledge_versions v WHERE v.id=version_id AND v.scope='development' AND v.status='published'));
CREATE POLICY editor_draft ON brain.medical_terminology FOR ALL TO brain_editor USING(EXISTS(SELECT 1 FROM brain.knowledge_versions v WHERE v.id=version_id AND v.status='draft')) WITH CHECK(EXISTS(SELECT 1 FROM brain.knowledge_versions v WHERE v.id=version_id AND v.status='draft'));
GRANT SELECT ON brain.medical_terminology TO brain_editor,brain_clinician,brain_publisher,brain_reader;
GRANT INSERT,UPDATE,DELETE ON brain.medical_terminology TO brain_editor;
CREATE TRIGGER z_guard_draft BEFORE INSERT OR UPDATE OR DELETE ON brain.medical_terminology FOR EACH ROW EXECUTE FUNCTION brain.guard_draft();
CREATE TRIGGER z_entity_audit AFTER INSERT OR UPDATE OR DELETE ON brain.medical_terminology FOR EACH ROW EXECUTE FUNCTION brain.entity_audit();
CREATE TRIGGER y_draft_status BEFORE INSERT OR UPDATE ON brain.medical_terminology FOR EACH ROW EXECUTE FUNCTION brain.draft_status_guard();
ALTER TABLE brain.symptom_relationships ENABLE ROW LEVEL SECURITY;
CREATE POLICY staff_read ON brain.symptom_relationships FOR SELECT TO brain_editor,brain_clinician,brain_publisher USING(true);
CREATE POLICY reader_read ON brain.symptom_relationships FOR SELECT TO brain_reader USING(EXISTS(SELECT 1 FROM brain.knowledge_versions v WHERE v.id=version_id AND v.scope='development' AND v.status='published'));
CREATE POLICY editor_draft ON brain.symptom_relationships FOR ALL TO brain_editor USING(EXISTS(SELECT 1 FROM brain.knowledge_versions v WHERE v.id=version_id AND v.status='draft')) WITH CHECK(EXISTS(SELECT 1 FROM brain.knowledge_versions v WHERE v.id=version_id AND v.status='draft'));
GRANT SELECT ON brain.symptom_relationships TO brain_editor,brain_clinician,brain_publisher,brain_reader;
GRANT INSERT,UPDATE,DELETE ON brain.symptom_relationships TO brain_editor;
CREATE TRIGGER z_guard_draft BEFORE INSERT OR UPDATE OR DELETE ON brain.symptom_relationships FOR EACH ROW EXECUTE FUNCTION brain.guard_draft();
CREATE TRIGGER z_entity_audit AFTER INSERT OR UPDATE OR DELETE ON brain.symptom_relationships FOR EACH ROW EXECUTE FUNCTION brain.entity_audit();
CREATE TRIGGER y_draft_status BEFORE INSERT OR UPDATE ON brain.symptom_relationships FOR EACH ROW EXECUTE FUNCTION brain.draft_status_guard();

ALTER TABLE brain.specialty_mappings ENABLE ROW LEVEL SECURITY;
CREATE POLICY staff_read ON brain.specialty_mappings FOR SELECT TO brain_editor,brain_clinician,brain_publisher USING(true);
CREATE POLICY editor_draft ON brain.specialty_mappings FOR ALL TO brain_editor USING(EXISTS(SELECT 1 FROM brain.knowledge_versions v WHERE v.id=version_id AND v.status='draft')) WITH CHECK(EXISTS(SELECT 1 FROM brain.knowledge_versions v WHERE v.id=version_id AND v.status='draft'));
GRANT SELECT ON brain.specialty_mappings TO brain_editor,brain_clinician,brain_publisher;
GRANT INSERT,UPDATE,DELETE ON brain.specialty_mappings TO brain_editor;
CREATE TRIGGER z_guard_draft BEFORE INSERT OR UPDATE OR DELETE ON brain.specialty_mappings FOR EACH ROW EXECUTE FUNCTION brain.guard_draft();
CREATE TRIGGER z_entity_audit AFTER INSERT OR UPDATE OR DELETE ON brain.specialty_mappings FOR EACH ROW EXECUTE FUNCTION brain.entity_audit();
CREATE TRIGGER y_draft_status BEFORE INSERT OR UPDATE ON brain.specialty_mappings FOR EACH ROW EXECUTE FUNCTION brain.draft_status_guard();
ALTER TABLE brain.medicine_aliases ENABLE ROW LEVEL SECURITY;
CREATE POLICY staff_read ON brain.medicine_aliases FOR SELECT TO brain_editor,brain_clinician,brain_publisher USING(true);
CREATE POLICY reader_read ON brain.medicine_aliases FOR SELECT TO brain_reader USING(EXISTS(SELECT 1 FROM brain.knowledge_versions v WHERE v.id=version_id AND v.scope='development' AND v.status='published'));
CREATE POLICY editor_draft ON brain.medicine_aliases FOR ALL TO brain_editor USING(EXISTS(SELECT 1 FROM brain.knowledge_versions v WHERE v.id=version_id AND v.status='draft')) WITH CHECK(EXISTS(SELECT 1 FROM brain.knowledge_versions v WHERE v.id=version_id AND v.status='draft'));
GRANT SELECT ON brain.medicine_aliases TO brain_editor,brain_clinician,brain_publisher,brain_reader;
GRANT INSERT,UPDATE,DELETE ON brain.medicine_aliases TO brain_editor;
CREATE TRIGGER z_guard_draft BEFORE INSERT OR UPDATE OR DELETE ON brain.medicine_aliases FOR EACH ROW EXECUTE FUNCTION brain.guard_draft();
CREATE TRIGGER z_entity_audit AFTER INSERT OR UPDATE OR DELETE ON brain.medicine_aliases FOR EACH ROW EXECUTE FUNCTION brain.entity_audit();
CREATE TRIGGER y_draft_status BEFORE INSERT OR UPDATE ON brain.medicine_aliases FOR EACH ROW EXECUTE FUNCTION brain.draft_status_guard();
ALTER TABLE brain.clinical_rules ENABLE ROW LEVEL SECURITY;
CREATE POLICY staff_read ON brain.clinical_rules FOR SELECT TO brain_editor,brain_clinician,brain_publisher USING(true);
CREATE POLICY editor_draft ON brain.clinical_rules FOR ALL TO brain_editor USING(EXISTS(SELECT 1 FROM brain.knowledge_versions v WHERE v.id=version_id AND v.status='draft')) WITH CHECK(EXISTS(SELECT 1 FROM brain.knowledge_versions v WHERE v.id=version_id AND v.status='draft'));
GRANT SELECT ON brain.clinical_rules TO brain_editor,brain_clinician,brain_publisher;
GRANT INSERT,UPDATE,DELETE ON brain.clinical_rules TO brain_editor;
CREATE TRIGGER z_guard_draft BEFORE INSERT OR UPDATE OR DELETE ON brain.clinical_rules FOR EACH ROW EXECUTE FUNCTION brain.guard_draft();
CREATE TRIGGER z_entity_audit AFTER INSERT OR UPDATE OR DELETE ON brain.clinical_rules FOR EACH ROW EXECUTE FUNCTION brain.entity_audit();
CREATE TRIGGER y_draft_status BEFORE INSERT OR UPDATE ON brain.clinical_rules FOR EACH ROW EXECUTE FUNCTION brain.draft_status_guard();
ALTER TABLE brain.follow_up_questions ENABLE ROW LEVEL SECURITY;
CREATE POLICY staff_read ON brain.follow_up_questions FOR SELECT TO brain_editor,brain_clinician,brain_publisher USING(true);
CREATE POLICY reader_read ON brain.follow_up_questions FOR SELECT TO brain_reader USING(EXISTS(SELECT 1 FROM brain.knowledge_versions v WHERE v.id=version_id AND v.scope='development' AND v.status='published'));
CREATE POLICY editor_draft ON brain.follow_up_questions FOR ALL TO brain_editor USING(EXISTS(SELECT 1 FROM brain.knowledge_versions v WHERE v.id=version_id AND v.status='draft')) WITH CHECK(EXISTS(SELECT 1 FROM brain.knowledge_versions v WHERE v.id=version_id AND v.status='draft'));
GRANT SELECT ON brain.follow_up_questions TO brain_editor,brain_clinician,brain_publisher,brain_reader;
GRANT INSERT,UPDATE,DELETE ON brain.follow_up_questions TO brain_editor;
CREATE TRIGGER z_guard_draft BEFORE INSERT OR UPDATE OR DELETE ON brain.follow_up_questions FOR EACH ROW EXECUTE FUNCTION brain.guard_draft();
CREATE TRIGGER z_entity_audit AFTER INSERT OR UPDATE OR DELETE ON brain.follow_up_questions FOR EACH ROW EXECUTE FUNCTION brain.entity_audit();
CREATE TRIGGER y_draft_status BEFORE INSERT OR UPDATE ON brain.follow_up_questions FOR EACH ROW EXECUTE FUNCTION brain.draft_status_guard();
ALTER TABLE brain.response_templates ENABLE ROW LEVEL SECURITY;
CREATE POLICY staff_read ON brain.response_templates FOR SELECT TO brain_editor,brain_clinician,brain_publisher USING(true);
CREATE POLICY reader_read ON brain.response_templates FOR SELECT TO brain_reader USING(EXISTS(SELECT 1 FROM brain.knowledge_versions v WHERE v.id=version_id AND v.scope='development' AND v.status='published'));
CREATE POLICY editor_draft ON brain.response_templates FOR ALL TO brain_editor USING(EXISTS(SELECT 1 FROM brain.knowledge_versions v WHERE v.id=version_id AND v.status='draft')) WITH CHECK(EXISTS(SELECT 1 FROM brain.knowledge_versions v WHERE v.id=version_id AND v.status='draft'));
GRANT SELECT ON brain.response_templates TO brain_editor,brain_clinician,brain_publisher,brain_reader;
GRANT INSERT,UPDATE,DELETE ON brain.response_templates TO brain_editor;
CREATE TRIGGER z_guard_draft BEFORE INSERT OR UPDATE OR DELETE ON brain.response_templates FOR EACH ROW EXECUTE FUNCTION brain.guard_draft();
CREATE TRIGGER z_entity_audit AFTER INSERT OR UPDATE OR DELETE ON brain.response_templates FOR EACH ROW EXECUTE FUNCTION brain.entity_audit();
CREATE TRIGGER y_draft_status BEFORE INSERT OR UPDATE ON brain.response_templates FOR EACH ROW EXECUTE FUNCTION brain.draft_status_guard();
ALTER TABLE brain.symptom_term_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY staff_read ON brain.symptom_term_links FOR SELECT TO brain_editor,brain_clinician,brain_publisher USING(true);
CREATE POLICY reader_read ON brain.symptom_term_links FOR SELECT TO brain_reader USING(EXISTS(SELECT 1 FROM brain.knowledge_versions v WHERE v.id=version_id AND v.scope='development' AND v.status='published'));
CREATE POLICY editor_draft ON brain.symptom_term_links FOR ALL TO brain_editor USING(EXISTS(SELECT 1 FROM brain.knowledge_versions v WHERE v.id=version_id AND v.status='draft')) WITH CHECK(EXISTS(SELECT 1 FROM brain.knowledge_versions v WHERE v.id=version_id AND v.status='draft'));
GRANT SELECT ON brain.symptom_term_links TO brain_editor,brain_clinician,brain_publisher,brain_reader;
GRANT INSERT,UPDATE,DELETE ON brain.symptom_term_links TO brain_editor;
CREATE TRIGGER z_guard_draft BEFORE INSERT OR UPDATE OR DELETE ON brain.symptom_term_links FOR EACH ROW EXECUTE FUNCTION brain.guard_draft();
CREATE TRIGGER z_entity_audit AFTER INSERT OR UPDATE OR DELETE ON brain.symptom_term_links FOR EACH ROW EXECUTE FUNCTION brain.entity_audit();
CREATE TRIGGER y_draft_status BEFORE INSERT OR UPDATE ON brain.symptom_term_links FOR EACH ROW EXECUTE FUNCTION brain.draft_status_guard();

ALTER TABLE brain.concept_identities ENABLE ROW LEVEL SECURITY;
ALTER TABLE brain.review_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE brain.audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE brain.release_pointer ENABLE ROW LEVEL SECURITY;
CREATE POLICY review_staff_read ON brain.review_submissions FOR SELECT TO brain_clinician,brain_publisher,brain_editor USING(true);
CREATE POLICY audit_staff_read ON brain.audit_events FOR SELECT TO brain_clinician,brain_publisher,brain_editor USING(true);
CREATE POLICY pointer_staff_read ON brain.release_pointer FOR SELECT TO brain_reader,brain_clinician,brain_publisher,brain_editor USING(true);
GRANT SELECT ON brain.review_submissions,brain.audit_events TO brain_clinician,brain_publisher,brain_editor;
GRANT SELECT ON brain.release_pointer TO brain_reader,brain_clinician,brain_publisher,brain_editor;
CREATE FUNCTION brain.approve_development_version(v uuid,digest text,note text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM brain.require_role('brain_clinician');
 PERFORM 1 FROM brain.knowledge_versions WHERE id=v AND status='in_review' AND scope='development' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'only submitted development versions can receive development review';END IF;
 IF digest IS NULL OR digest !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'content hash required';END IF;
 IF NOT EXISTS(SELECT 1 FROM brain.symptoms WHERE version_id=v) THEN RAISE EXCEPTION 'knowledge version must have vocabulary';END IF;
 IF EXISTS(SELECT 1 FROM brain.clinical_rules WHERE version_id=v) OR EXISTS(SELECT 1 FROM brain.specialty_mappings WHERE version_id=v) OR EXISTS(SELECT 1 FROM brain.response_templates WHERE version_id=v AND kind='medical-guidance') THEN RAISE EXCEPTION 'clinical rules, specialty mappings, and medical guidance cannot be published in Phase 3';END IF;
 INSERT INTO brain.review_submissions(version_id,reviewer,decision,note,content_hash) VALUES(v,session_user,'approve-development',note,digest);
 UPDATE brain.knowledge_versions SET status='approved',content_hash=digest,approved_at=now(),approved_by=session_user WHERE id=v;
 INSERT INTO brain.audit_events(version_id,actor,action,entity,entity_id) VALUES(v,session_user,'approve-development','knowledge_versions',v);
END $$;
CREATE FUNCTION brain.reject_development_version(v uuid,note text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN PERFORM brain.require_role('brain_clinician');PERFORM 1 FROM brain.knowledge_versions WHERE id=v AND status='in_review' AND scope='development' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'only submitted development versions can receive development review';END IF;
 INSERT INTO brain.review_submissions(version_id,reviewer,decision,note) VALUES(v,session_user,'reject-development',note);
 UPDATE brain.knowledge_versions SET status='draft' WHERE id=v;
 INSERT INTO brain.audit_events(version_id,actor,action,entity,entity_id) VALUES(v,session_user,'reject-development','knowledge_versions',v);
END $$;
CREATE FUNCTION brain.publish_development_version(v uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE predecessor uuid;active_id uuid;reviewer name;
BEGIN PERFORM brain.require_role('brain_publisher');
 SELECT version_id INTO active_id FROM brain.release_pointer WHERE scope='development' FOR UPDATE;
 SELECT replaces_version_id,approved_by INTO predecessor,reviewer FROM brain.knowledge_versions WHERE id=v AND scope='development' AND status='approved' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'only reviewed development versions may be published';END IF;
 IF reviewer=session_user THEN RAISE EXCEPTION 'reviewer cannot publish own approval' USING ERRCODE='42501';END IF;
 IF predecessor IS DISTINCT FROM active_id THEN RAISE EXCEPTION 'new publication must descend from active release';END IF;
 UPDATE brain.knowledge_versions SET status='published',published_at=now(),published_by=session_user WHERE id=v;
 UPDATE brain.release_pointer SET version_id=v,updated_at=now() WHERE scope='development';
 INSERT INTO brain.audit_events(version_id,actor,action,entity,entity_id) VALUES(v,session_user,'publish-development','knowledge_versions',v);
END $$;
CREATE FUNCTION brain.rollback_development_version(v uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE active_id uuid;BEGIN PERFORM brain.require_role('brain_publisher');
 SELECT version_id INTO active_id FROM brain.release_pointer WHERE scope='development' FOR UPDATE;
 IF v IS NULL OR v IS NOT DISTINCT FROM active_id OR NOT EXISTS(
 WITH RECURSIVE lineage AS (
 SELECT id,replaces_version_id FROM brain.knowledge_versions WHERE id=active_id AND status='published' AND scope='development'
 UNION ALL SELECT k.id,k.replaces_version_id FROM brain.knowledge_versions k JOIN lineage l ON k.id=l.replaces_version_id WHERE k.status='published' AND k.scope='development'
 ) SELECT 1 FROM lineage WHERE id=v) THEN RAISE EXCEPTION 'rollback requires published ancestor';END IF;
 UPDATE brain.release_pointer SET version_id=v,updated_at=now() WHERE scope='development';
 INSERT INTO brain.audit_events(version_id,actor,action,entity,entity_id) VALUES(v,session_user,'rollback-development','knowledge_versions',v);
END $$;

-- Declarative draft validation mirrors the bounded Phase 2 contract. No executable text.
CREATE FUNCTION brain.valid_condition(n jsonb, depth integer DEFAULT 0) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $$
DECLARE item jsonb; op text; BEGIN
 IF depth>8 OR jsonb_typeof(n) IS DISTINCT FROM 'object' THEN RETURN false; END IF;
 op:=n->>'op';
 CASE op
 WHEN 'candidate-id' THEN RETURN coalesce(n-ARRAY['op','value']='{}'::jsonb AND jsonb_typeof(n->'value')='string' AND n->>'value' ~ '^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$',false);
 WHEN 'language-is' THEN RETURN coalesce(n-ARRAY['op','value']='{}'::jsonb AND n->>'value' IN ('en','bn','banglish','mixed'),false);
 WHEN 'NOT' THEN RETURN coalesce(n-ARRAY['op','condition']='{}'::jsonb AND brain.valid_condition(n->'condition',depth+1),false);
 WHEN 'AND','OR' THEN
  IF n-ARRAY['op','conditions']<>'{}'::jsonb OR jsonb_typeof(n->'conditions') IS DISTINCT FROM 'array' THEN RETURN false; END IF;
  IF jsonb_array_length(n->'conditions') NOT BETWEEN 1 AND 8 THEN RETURN false; END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(n->'conditions') LOOP IF NOT brain.valid_condition(item,depth+1) THEN RETURN false; END IF; END LOOP;
  RETURN true;
 ELSE RETURN false;
 END CASE;
END $$;
CREATE FUNCTION brain.valid_rule(n jsonb) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $$
DECLARE a jsonb; k text; refs jsonb; item jsonb;
BEGIN
 IF jsonb_typeof(n) IS DISTINCT FROM 'object' OR n-ARRAY['id','version','scope','condition','priority','expectedContext','action','sourceReferences','reviewStatus','clinicalReviewer','publicationStatus']<>'{}'::jsonb THEN RETURN false; END IF;
 IF NOT coalesce(n->>'id' ~ '^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$' AND jsonb_typeof(n->'version')='number' AND n->>'version' ~ '^[1-9][0-9]*$' AND jsonb_typeof(n->'priority')='number' AND n->>'priority' ~ '^[0-9]{1,5}$' AND (n->>'priority')::int <= 10000
 AND n->>'scope' IN ('synthetic-nonclinical','clinical-reserved') AND n->>'expectedContext' IN ('synthetic-development','reviewed-context-reserved') AND n->>'reviewStatus'='draft' AND n->'clinicalReviewer'='null'::jsonb AND n->>'publicationStatus'='draft', false) THEN RETURN false; END IF;
 IF NOT brain.valid_condition(n->'condition') THEN RETURN false; END IF;
 a:=n->'action'; IF jsonb_typeof(a) IS DISTINCT FROM 'object' THEN RETURN false; END IF;
 k:=CASE a->>'kind' WHEN 'record-fixture-marker' THEN 'markerId' WHEN 'care-category-reserved' THEN 'categoryId' WHEN 'safety-guidance-reserved' THEN 'templateId' ELSE NULL END;
 IF k IS NULL OR NOT coalesce(a-ARRAY['kind',k]='{}'::jsonb AND a->>k ~ '^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$',false) THEN RETURN false; END IF;
 refs:=n->'sourceReferences'; IF jsonb_typeof(refs) IS DISTINCT FROM 'array' OR jsonb_array_length(refs) NOT BETWEEN 1 AND 10 THEN RETURN false; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(refs) LOOP IF jsonb_typeof(item)<>'string' OR length(item#>>'{}') NOT BETWEEN 1 AND 300 THEN RETURN false; END IF; END LOOP;
 RETURN true;
END $$;
ALTER TABLE brain.clinical_rules ADD CONSTRAINT declarative_draft_rule CHECK(brain.valid_rule(definition));
CREATE FUNCTION brain.valid_template(txt text, vars text[]) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $$
DECLARE v text; remaining text:=txt; BEGIN
 FOREACH v IN ARRAY vars LOOP remaining:=replace(remaining,'{{'||v||'}}',''); END LOOP;
 RETURN remaining !~ '[{}<>]';
END $$;
ALTER TABLE brain.response_templates ADD CONSTRAINT recognized_template_variables CHECK(brain.valid_template(text,allowed_variables));
CREATE VIEW brain.alias_conflicts WITH(security_invoker=true) AS
SELECT version_id,locale,normalized_expression,array_agg(DISTINCT symptom_id ORDER BY symptom_id) symptom_ids,count(DISTINCT symptom_id) concept_count
FROM brain.aliases WHERE status='active' GROUP BY version_id,locale,normalized_expression HAVING count(DISTINCT symptom_id)>1;
GRANT SELECT ON brain.alias_conflicts TO brain_editor,brain_clinician,brain_publisher,brain_reader;
CREATE FUNCTION brain.directory_reference_exists(kind text,id uuid) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN PERFORM brain.require_role('brain_editor');
 CASE kind WHEN 'specialty' THEN RETURN EXISTS(SELECT 1 FROM public.specialties s WHERE s.id=$2);
 WHEN 'medicine' THEN RETURN EXISTS(SELECT 1 FROM public.medicines m WHERE m.id=$2);
 ELSE RAISE EXCEPTION 'unsupported reference type'; END CASE;
END $$;
CREATE FUNCTION brain.submit_development_version(v uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN PERFORM brain.require_role('brain_editor');
 UPDATE brain.knowledge_versions SET status='in_review' WHERE id=v AND scope='development' AND status='draft';
 IF NOT FOUND THEN RAISE EXCEPTION 'only development drafts can be submitted'; END IF;
 INSERT INTO brain.audit_events(version_id,actor,action,entity,entity_id) VALUES(v,session_user,'submit-development','knowledge_versions',v);
END $$;
CREATE FUNCTION brain.archive_development_version(v uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE active_id uuid; BEGIN PERFORM brain.require_role('brain_publisher');
 SELECT version_id INTO active_id FROM brain.release_pointer WHERE scope='development' FOR UPDATE;
 IF EXISTS(WITH RECURSIVE lineage AS (SELECT id,replaces_version_id FROM brain.knowledge_versions WHERE id=active_id UNION ALL SELECT k.id,k.replaces_version_id FROM brain.knowledge_versions k JOIN lineage l ON k.id=l.replaces_version_id) SELECT 1 FROM lineage WHERE id=v) THEN RAISE EXCEPTION 'cannot archive active release or ancestor';END IF;
 UPDATE brain.knowledge_versions SET status='archived' WHERE id=v AND scope='development' AND status='published';
 IF NOT FOUND THEN RAISE EXCEPTION 'only inactive published versions can be archived';END IF;
 INSERT INTO brain.audit_events(version_id,actor,action,entity,entity_id) VALUES(v,session_user,'archive-development','knowledge_versions',v);
END $$;

REVOKE ALL ON ALL TABLES IN SCHEMA brain FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA brain FROM PUBLIC;
DO $$ DECLARE r text;BEGIN FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname=r) THEN
 EXECUTE format('REVOKE ALL ON SCHEMA brain FROM %I',r);
 EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA brain FROM %I',r);
 EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA brain FROM %I',r);
 END IF;
 END LOOP;END $$;
GRANT EXECUTE ON FUNCTION brain.approve_development_version(uuid,text,text),brain.reject_development_version(uuid,text) TO brain_clinician;
GRANT EXECUTE ON FUNCTION brain.publish_development_version(uuid),brain.rollback_development_version(uuid) TO brain_publisher;
GRANT EXECUTE ON FUNCTION brain.directory_reference_exists(text,uuid),brain.submit_development_version(uuid) TO brain_editor;
GRANT EXECUTE ON FUNCTION brain.archive_development_version(uuid) TO brain_publisher;
GRANT EXECUTE ON FUNCTION brain.valid_condition(jsonb,integer),brain.valid_rule(jsonb),brain.valid_template(text,text[]) TO brain_editor;
COMMIT;

