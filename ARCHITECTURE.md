# Healthcare Central architecture

HCCBD is a modular Next.js application. App Router pages and route handlers are entry points; feature modules own business logic, and server-side repositories own database access. Existing public URLs, server action import paths, Supabase tables, authorization checks and response contracts are retained.

## Directory layout

```text
src/
  app/                         # Next.js pages, layouts and HTTP routes
    actions.ts                 # Stable exports for existing forms
    api/assistant/route.ts     # Thin HTTP adapter
  components/                  # Shared UI
  features/
    assistant/
      contracts.ts             # Request validation and data contracts
      service.ts               # Request orchestration
      episode-service.ts       # Clinical episodes, follow-ups and evidence
      clinical-repository.ts   # Clinical dictionary and triage queries
      directory-repository.ts  # Provider and emergency resource queries
      conversation.ts         # Conversation and model fallback policies
      emergency-signals.ts    # Deterministic emergency recognition
      triage.ts                # Specialty routing policy
      replies.ts              # Localized conversational response rendering
      format.ts               # Shared formatting and location helpers
    actions/
      account.ts              # Auth and profile changes
      appointments.ts         # Appointment requests and reviews
      caregivers.ts           # Caregiver requests and reviews
      directory-admin.ts      # Administrative directory CRUD
      medical-records.ts      # Record uploads and removal
      user-admin.ts           # Administrative user management
      shared.ts               # Server action helpers
  lib/                        # Shared auth, clinical language, data and storage
supabase/
  migrations/                 # Versioned database schema and search changes
  seeds/                      # Traceable reference-data imports
tests/                        # Regression and integration tests
```

## Dependency direction

- HTTP adapters and forms call feature services or server actions.
- Services orchestrate clinical policies and repositories; repositories do not import the UI or route handlers.
- Clinical language matching, emergency detection and reply rendering remain separately testable.
- Privileged clients remain server-only. Existing user- and role-scoped filters must be preserved. Never move service-role credentials into a browser module.
- Do not combine schema migration, clinical policy changes and structural refactoring in the same review when avoidable.

## Development workflow

Use a feature branch and a focused pull request. Run `npm ci`, `npm run typecheck`, `npm test` and `npm run build` before merging. For changes to patient workflows, test valid access and rejection of another account. Verify English, Bangla and Banglish symptoms, negation, urgent routing, follow-up memory, provider search, appointment and caregiver flows using synthetic data on a safe preview environment. A green build does not establish clinical validity.

## Provider booking contacts

Public migrations create the provider directory and the private contact tables. On a fresh database, an authorized administrator must populate booking numbers and email addresses separately in `doctor_private_contacts` and `caregiver_private_contacts`, using matching provider IDs. Keep private import files under the ignored `migration-input/` directory. Existing databases retain their stored contacts. Never commit patient exports or uploaded medical records.
