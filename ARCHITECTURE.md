# Healthcare Central architecture

Next.js App Router serves public directories, patient services and administrative pages. A booking starts in the relevant service page and crosses into server-side code before it can be stored.

## Components

| Component | Source | Responsibility |
| --- | --- | --- |
| User experience | `src/app/`, `src/components/` | Service pages, patient dashboard and admin screens. |
| Request handling | `src/app/actions.ts`, `src/app/api/`, `src/lib/auth.ts` | Form actions, HTTP endpoints and identity checks. |
| Data and storage | `src/lib/supabase/`, `src/lib/storage.ts`, `supabase/migrations/` | Database clients, upload handling and schema changes. |
| Symptom routing | `src/lib/clinical-reasoning.ts`, `src/lib/clinical-llm.ts` | Clinical logic and model integration. |

## Maintenance

Keep patient exports, uploaded records and migration inputs outside Git and `public/`. For changes to a patient workflow, check both the patient’s access and rejection of another account’s request.

### Provider booking contacts

Public migrations create the provider directory and the private contact tables. On a fresh database, an authorized administrator must populate booking numbers and email addresses separately in `doctor_private_contacts` and `caregiver_private_contacts`, using the matching provider IDs. Keep private import files under the ignored `migration-input/` directory. Existing databases retain their stored contacts.
