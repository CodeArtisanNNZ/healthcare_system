-- Dedicated hcc_brain_pilot DB only. First create managed role brain_pilot_runtime
-- via Neon with read_write scoped to this schema (not admin); then narrow privileges.
BEGIN;
REVOKE UPDATE,DELETE ON brain_pilot.versions,brain_pilot.audit FROM brain_pilot_runtime;
REVOKE INSERT,UPDATE,DELETE ON brain_pilot.workspace FROM brain_pilot_runtime;
GRANT UPDATE(owner_id,revision,draft_version_id) ON brain_pilot.workspace TO brain_pilot_runtime;
ALTER DEFAULT PRIVILEGES FOR ROLE hcc_brain_pilot_owner IN SCHEMA brain_pilot REVOKE ALL ON TABLES FROM brain_pilot_runtime;
ALTER DEFAULT PRIVILEGES FOR ROLE hcc_brain_pilot_owner IN SCHEMA brain_pilot REVOKE ALL ON SEQUENCES FROM brain_pilot_runtime;
CREATE POLICY runtime_read_versions ON brain_pilot.versions FOR SELECT TO brain_pilot_runtime USING (true);
CREATE POLICY runtime_append_versions ON brain_pilot.versions FOR INSERT TO brain_pilot_runtime WITH CHECK (true);
CREATE POLICY runtime_read_workspace ON brain_pilot.workspace FOR SELECT TO brain_pilot_runtime USING (id=1);
CREATE POLICY runtime_cas_workspace ON brain_pilot.workspace FOR UPDATE TO brain_pilot_runtime USING (id=1) WITH CHECK (id=1 AND published_version_id IS NULL);
CREATE POLICY runtime_read_audit ON brain_pilot.audit FOR SELECT TO brain_pilot_runtime USING (true);
CREATE POLICY runtime_append_audit ON brain_pilot.audit FOR INSERT TO brain_pilot_runtime WITH CHECK (true);
COMMIT;

