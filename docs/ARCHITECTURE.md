# HCCBD software architecture

HCCBD uses Model–View–Controller within a single Next.js application. Pages and endpoints keep the file-based layout that Next.js expects. Controllers handle form submissions and HTTP requests, and models expose reusable queries and schemas.

| Responsibility | Location | Examples |
| --- | --- | --- |
| Route entry points | `src/app/` | Public directories, patient and admin pages, API routes, auth callback |
| Views | `src/app/**/page.tsx`, `src/views/components/` | Appointment form, patient request history, admin review queue |
| Controllers | `src/controllers/` | Appointment, caregiver, patient and admin actions, auth flows, assistant and medicine endpoints |
| Models | `src/models/` | Directory entity schemas, appointment queries and private record listings |
| Infrastructure | `src/lib/`, `supabase/migrations/` | Supabase clients, session checks, Storage, external services and PostgreSQL policies |

Server-rendered views call models to load their data. Server actions validate inputs, check permissions, coordinate writes and refresh affected pages. Existing workflows that coordinate multiple writes use the session-scoped Supabase client directly from those actions. HTTP route files delegate to controllers and retain framework configuration such as the assistant's Node.js runtime.

## Appointment request flow

```mermaid
sequenceDiagram
    actor Patient
    participant View as Appointment page
    participant Controller as Appointment action
    participant DB as Supabase
    Patient->>View: Submit preferences
    View->>Controller: Send form data
    Controller->>Controller: Check patient role and validate form
    Controller->>DB: Save request, candidates and status event
    DB-->>Controller: Return write result
    Controller-->>View: Return form result and refresh request history
```

The administrator review page loads its queue through `src/models/appointments.ts` after checking the administrator role. The review action validates the new status and requires a doctor, confirmed time and contact information to confirm an appointment. The patient history shows the updated request status.

## Data access

- Patient pages and actions verify the current session and role. Patient appointment and health-record listings filter by the authenticated patient's ID, with PostgreSQL row-level security enforcing access.
- Patients receive short-lived signed links to files in private Storage. Server-only modules handle Supabase and external service credentials.
- Administrator-only fields, including doctors' private contact details, are loaded in the administrator workflow.

## AppQuest integration status

AppLink SMS acknowledgments and appointment status updates are planned. The appointment workflow currently displays status in the patient portal. This architecture guide and repository structure do not establish that AppLink SMS or subscription callbacks are deployed or tested.

## Verification

Run `npm run typecheck`, `npm test` and `npm run build`. Use [the README](../README.md) for local setup and `MIGRATION.md` for integration checks.
