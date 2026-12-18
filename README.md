# Healthcare Central Bangladesh | AppQuest 2.0

**Aware Minds · Community & Industry**

Patients can browse care options, request services and manage their own records. This branch adds an AppLink membership check for new requests and uploads. A request still needs provider confirmation. Existing documents remain accessible after cancellation.

## Review the integration

Run `node scripts/check-applink.mjs` with Node 24 from the repository root. No credentials or package installation are required for this check. It runs the server actions and provider client with synthetic authentication, database and HTTP responses. It never contacts the operator. This checks application logic only. Live provisioning, Next.js rendering and database policies require separate staging tests.

1. [Membership screen](src/app/membership/page.tsx) displays the recurring tariff and collects explicit consent.
2. [Server actions](src/app/membership/actions.ts) request and verify an OTP, refresh status and handle cancellation.
3. [Provider client](src/lib/applink.ts) checks for a matching subscriber and REGISTERED status. Provider errors deny access.
4. [Migration 037](supabase/migrations/037_applink_membership.sql) restricts writes. Read the [staging instructions](docs/applink-membership.md) before enabling billing.

The public site runs separately from this review branch. Operator approval and a live transaction remain unverified.

## Core platform
The application uses **Next.js App Router + TypeScript**, **Supabase PostgreSQL**, **Supabase Auth**, **Supabase Storage**, and a **Vercel deployment configuration**. Open this folder in VS Code.

## What is included

- Responsive teal public website using the original logo and supplied illustrations.
- Registration, email confirmation, login, logout, password recovery and confirmed email changes.
- Separate patient, doctor and administrator access with server-side guards and database policies.
- Searchable directories for doctors, hospitals, caregivers, ambulances and lab tests.
- Specialty and symptom keyword matching, including administrator-entered emergency notices.
- Patient profiles, profile photos, prescriptions and lab report uploads/downloads/deletion.
- Administrator create/edit/delete pages for directories, specialties, symptom rules, medicines and offers.
- Administrator user profile, role, status, password and deletion controls.
- Medicine catalog comparisons and optional live listings from the four pharmacy domains used in the PHP application.
- Private records and avatars; public directory images; short-lived private download URLs.
- Legacy PHP URL redirects, SQL migration, data-import preparation scripts and automated tests.


**Existing data:** the uploaded ZIP contained no MySQL database export. No real users, directory records or medical files were invented. The schema is reconstructed from the PHP queries. The old hardcoded medicine prices were demonstration values and are not represented as verified/current prices in the new catalog.

## 1. Install and open locally

Use Node.js 22 or later and npm. In the VS Code terminal:

```bash
npm ci
```

Copy `.env.example` to `.env.local` (in Windows PowerShell: `Copy-Item .env.example .env.local`).

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_OR_LEGACY_ANON_KEY
NEXT_PUBLIC_SITE_URL=http://localhost:3000
SUPABASE_SERVICE_ROLE_KEY=YOUR_SERVER_ONLY_SERVICE_ROLE_KEY
SERPER_API_KEY=OPTIONAL_LIVE_SEARCH_KEY

# Optional Clinical AI v4
HCC_LLM_ENABLED=true
OPENAI_API_KEY=YOUR_SERVER_ONLY_OPENAI_API_KEY
OPENAI_CLINICAL_MODEL=gpt-5.6-luna
```

The service-role key and OpenAI key are server-only secrets. Do not prefix either with `NEXT_PUBLIC_`, commit them, or put them into client components. Leave `SERPER_API_KEY` empty if you only need catalog comparisons. If `OPENAI_API_KEY` is missing or `HCC_LLM_ENABLED=false`, the assistant automatically falls back to the deterministic Clinical Reasoning v3 engine. No credentials from the PHP archive were carried over.

## Clinical AI v4

The patient assistant can optionally use an LLM as a **language-understanding and conversation layer** while keeping the deterministic Healthcare Central safety and routing logic in control.

Flow:

```text
Patient free text
  -> LLM structured extraction
  -> validated symptom facts / negation / context
  -> HCC clinical episode + emergency + triage engine
  -> doctor/hospital/ambulance database
  -> localized patient response
```

The LLM is intentionally **not** allowed to independently diagnose disease, prescribe treatment, change the emergency level, or invent a specialty. Structured extraction is constrained with JSON Schema and source-text validation. HCC sends only the recent chat/clinical context needed for interpretation; it does not include the patient's account name or email in the LLM prompt. OpenAI Responses requests are sent with `store: false`.

The default language extraction model is `gpt-5.6-luna`.

For a strict low-budget deployment, configure an enforced OpenAI project hard spend limit in the OpenAI Platform. A target of roughly USD 3.50–3.75/month leaves some exchange-rate/tax headroom under a ৳500/month ceiling. Terra can still be enabled manually by changing `OPENAI_CLINICAL_MODEL` when testing difficult cases.

Set `OPENAI_CLINICAL_MODEL` to override the language extraction model. For production healthcare use, review your provider agreement, privacy requirements, clinical validation process, monitoring, and local regulatory obligations before enabling the LLM for real patient traffic.

## 2. Create the Supabase database and buckets

1. Create a new, empty Supabase project.
2. Open **SQL Editor**.
3. Run the entire `supabase/migrations/001_initial.sql` file once.
4. This creates the tables, Auth profile triggers, permissions, search functions and three Storage buckets. Do not create duplicate buckets manually first.
5. Copy the project URL and publishable/anon key into `.env.local`. Add the server-only service-role key if you want user account administration.

The migration is intended for a fresh project. It is deliberately not a destructive reset script and will fail if its tables already exist. Do not run it on an unrelated populated project.

## 3. Configure authentication

In Supabase Authentication:

- Enable the Email provider and email/password signups.
- Set the Site URL to `http://localhost:3000` for local development.
- Allow `http://localhost:3000/auth/callback` and `http://localhost:3000/auth/callback?next=/reset-password` as redirect destinations (or a local callback wildcard matching both).
- Use the standard PKCE confirmation/recovery links that return an authorization code to the callback. The callback exchanges the code for a cookie session.
- For a public launch, configure your email delivery settings and test confirmation, recovery and email-change delivery using your own project.

Start the application:

```bash
npm run dev
```

Open **http://localhost:3000**. Register a patient account and confirm its email if confirmation is enabled. Use the same browser when following a PKCE confirmation or recovery email started in that browser.

Without environment variables, public pages show a setup message and directories remain empty. Authentication and data operations require a configured Supabase project.

## 4. Make the first administrator

After creating and confirming your own account, run the following in the Supabase SQL Editor. Replace the email with your account email:

```sql
update public.profiles
set role = 'admin'
where email = 'YOUR_EMAIL_ADDRESS';
```

Sign in and open `/dashboard`; it routes you to `/admin`.

Public registration always creates a patient. Sending `role: admin` in signup metadata does not grant administrator access. Role, account-status and email columns are not writable with the public client key.

### Create a doctor account

1. Register/confirm an account for the doctor using their chosen email.
2. In **Admin → Users**, set its role to `doctor`.
3. Copy that account's UUID displayed in the user editor.
4. Add a specialty under **Admin → Specialties**.
5. Add/edit the doctor directory entry, select the specialty, and enter that UUID in **Linked doctor account UUID**.
6. The doctor can now sign in to `/doctor` and view the linked active listing.

### Populate the directories

Create specialties before doctors and symptom rules. Add medicines before medicine offers. Enter actual directory details and source-checked medicine prices. No sample clinical routing rules are seeded.

## 5. Deploy to Vercel

1. Put this project in your own Git repository. Keep `.env.local`, personal import inputs, `node_modules` and `.next` out of Git.
2. Import that repository into Vercel. If it contains the enclosing ZIP folder, select `healthcare-next` as the project root.
3. Choose the Next.js framework preset. The included `vercel.json` uses `npm ci` and `npm run build`.
4. Add the same environment variable names in Vercel. Set `NEXT_PUBLIC_SITE_URL` to the exact production HTTPS domain.
5. Deploy.
6. Add the production callback URLs to Supabase Auth's redirect allowlist, and set the production Site URL there.
7. Test registration, email confirmation, recovery, admin access and private-file uploads on that deployment.

Use a separate Supabase project for development/staging if those environments should not access production data. If using a Vercel preview domain, explicitly configure the corresponding callback URL and site URL for that environment.

**Deployment status:** no Supabase project or Vercel deployment was created from this environment. Your account credentials and project choices were not provided. The source and deployment configuration are supplied; cloud integration must be connected and tested in your accounts.

## Validation

```bash
npm run typecheck
npm test
npm run build
```

The supplied code passed TypeScript checking, a Next.js production build, and automated tests for:

- Schema execution in embedded PostgreSQL with test Auth/Storage schemas.
- Signup role escalation protection and restricted profile-column updates.
- Patient record and Storage isolation, including attempted cross-user insert/deletion.
- Administrator directory access without blanket access to private medical files.
- Inactive-account access and database-backed medicine search limits.
- Symptom routing and active-only public doctor results.
- Seller URL restrictions, ambiguous-price handling and form validation.

These tests use PGlite to exercise SQL, not a live Supabase Auth or Storage service. They do not verify email delivery, a real Supabase API deployment, real pharmacy responses, Vercel deployment or browser interactions. See `MIGRATION.md` for the source-to-feature mapping and a live integration checklist.

## Project map

```text
src/app/                   Next.js pages, server actions and route handlers
src/components/            Shared forms, directory cards and navigation
src/lib/                   Auth, Supabase clients, validation and medicine search
src/proxy.ts               Cookie-session refresh
supabase/migrations/       PostgreSQL schema, RLS and Storage policies
scripts/                   Optional legacy data/file migration utilities
tests/                     Validation and PostgreSQL permission tests
public/images/             Original brand illustrations
```

## Implementation notes

- The frontend uses Server Components plus Client Components for forms and live search. Next.js Server Actions handle ordinary writes; `/api/medicines/search` handles live pharmacy search.
- Auth cookies use `@supabase/ssr`. Server-side access checks call `auth.getUser()` and read the current profile from PostgreSQL.
- Regular application operations use the signed-in user's Supabase session and are subject to RLS. Only administrator Auth operations use the server-side service key, after an administrator check.
- Files are limited to 3 MB each in the form handlers and bucket settings. Patient records accept PDF, PNG and JPEG; avatars/directory images accept PNG and JPEG. The server also checks file signatures on application uploads.
- Private links expire after five minutes. They are bearer links: anyone who receives a still-valid link can use it until expiry. Refresh the records page for a new link.
- Deleting an account removes its private files first. If any file deletion fails, the account is retained for retry; already-removed files are not restored automatically. Accounts owning shared directory images must be deactivated or have their image ownership handled separately before deletion.
- Storage and database writes are not a single transaction. New uploads are removed on metadata-save failure where possible. A cleanup failure requires administrator intervention; inspect Storage before deleting any suspected orphan.
- Live medicine search is limited to five requests per minute per active account in PostgreSQL. The search key stays on the server. Each seller is handled independently; missing prices stay unknown. Do not compare different packs as if they were equivalent units.
- Requests to pharmacy pages use fixed pharmacy hosts, HTTPS, checked redirects, timeouts and bounded response sizes. Structured product metadata is preferred; search-snippet prices are labelled unverified. Seller availability and scraping compatibility can change.
- Dependency versions resolved during this conversion are recorded in `package-lock.json`. Use `npm ci` for that exact dependency tree.

## Official references

- [Next.js installation and App Router](https://nextjs.org/docs/app/getting-started/installation)
- [Supabase SSR clients and cookies](https://supabase.com/docs/guides/auth/server-side/creating-a-client)
- [Supabase Storage access policies](https://supabase.com/docs/guides/storage/security/access-control)
- [Next.js deployment on Vercel](https://vercel.com/docs/frameworks/full-stack/nextjs)
