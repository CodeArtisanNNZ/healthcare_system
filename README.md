# Healthcare Central Bangladesh

**Aware Minds · AppQuest 2.0 · Community & Industry**

A Bangla and English web app for finding care in Bangladesh. Patients can search by location and specialty, send an appointment request and return to their own reports. A clinic or administrator confirms a request before it becomes a booking.

[Browse the live directory](https://healthcare-system-m5q5.vercel.app/doctors) · [Review the architecture](ARCHITECTURE.md) · [AppLink setup](docs/applink-membership.md)

## Jury walkthrough

| Step | What to inspect | Source |
| --- | --- | --- |
| Find care | Browse doctors by area and specialty as a guest. | [Directory](src/app/doctors/page.tsx) |
| Review the price | A signed-in patient sees the recurring charge and must consent before requesting a code. | [Membership](src/app/membership/page.tsx) |
| Verify enrollment | The server checks the code and queries the matching subscriber’s current status. | [Actions](src/app/membership/actions.ts) · [AppLink client](src/lib/applink.ts) |
| Request a visit | The server checks membership before accepting a new request. | [Appointments](src/controllers/appointments.ts) |
| Cancel | Cancellation blocks new member actions. Patients retain access to their existing reports. | [Patient records](src/app/patient/%5Bsection%5D/page.tsx) |

The live site runs separately from this branch. Operator approval and live AppLink verification remain unconfirmed. No patient account or operator credentials are included.

## Try the membership logic offline

Run **Node.js 24** from the repository root. The test uses synthetic data and needs no installation, API key or phone.

```sh
node scripts/check-applink.mjs
```

The script exercises the real server actions with simulated authentication, database and HTTP responses. It checks consent, price changes, code reuse, active membership, outages and cancellation. It cannot verify SMS delivery, billing or live database policies.

## Run locally

1. Install Node.js 24 and run `npm ci`.
2. Copy `.env.example` to `.env.local`. Use an isolated Supabase project with synthetic data. Configure the project URL, publishable key, site URL and server-only service key.
3. Review the [database scripts](supabase/migrations) before applying them. Start with the initial schema, then apply feature migrations in dependency order. Several files share numeric prefixes. Use full filenames and review optional directory seeds separately.
4. Leave billing and external AI disabled for local exploration. Follow the [membership rollout](docs/applink-membership.md) before any operator test.
5. Run `npm run dev` and open [localhost](http://localhost:3000). For release checks run `npm run typecheck`, `npm test` and `npm run build`.

## Privacy and scope

Use synthetic records for demonstrations. Keep secrets, uploaded documents and database exports outside Git. Read [security guidance](SECURITY.md) before reporting a concern. The assistant supports care navigation. It does not confirm a diagnosis.

The existing healthcare platform was extended for AppQuest with membership and lab requests. AI assistance was used for development, testing and documentation.
