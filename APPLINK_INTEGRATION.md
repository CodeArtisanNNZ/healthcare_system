# Healthcare Central BD: AppLink integration and release runbook

## Current release status

- Use the approved AppLink application **HCC_BD**. Match the app name and ID in the signed-in **API → Applications** screen and the approval record before saving any Vercel environment settings. Do not reuse credentials for the similarly named HCCBD app.
- App and SP approval are confirmed. The test number was submitted to AppLink; **whitelist activation, whether the test is unbilled, test charging and tax treatment, separately enabled APIs, and the production callback/egress configuration remain unverified**.
- No real SMS, OTP verification, subscription, cancellation, database migration, or production deployment is authorized by a dry-run result. Read-only status calls also stay off until the correct ID and test-number activation are confirmed.
- The contest submission has already been received and locked. Preserve any submitted repo, demo, and site links; use a replacement link only if the organizer accepts it.

## Portal verification — 21 December 2026

HCC_BD is APP_019329; the server rejects any other application ID, including the earlier HCCBD app. Portal screenshots confirm mobile-originated and mobile-terminated SMS are enabled, short code 21213, keyword hcc_bd, 5 messages/second and 20,000/day. Incoming SMS charging is disabled; outgoing SMS is configured at BDT 2 per SMS, payable by the subscriber. Optional booking SMS consent explicitly discloses this tariff. Confirm any taxes and OTP-specific charging before enablement.

The configured incoming SMS URL is https://healthcare-system-m5q5.vercel.app/api/applink/sms/receive. This branch does not yet implement incoming SMS ingestion: AppLink must confirm a trusted callback authentication mechanism and payload for this app before accepting incoming traffic. Do not create a publicly accessible route that trusts a caller-supplied application ID alone. Do not enable automated SMS replies or paid operations during this verification.

Subscription portal screenshots confirm charging is enabled for the subscriber at BDT 1/day, with free trial disabled. The owner confirmed retaining BDT 1/day instead of the originally planned BDT 70/month tariff. Preview variables are APPLINK_TARIFF_BDT=1.00 and APPLINK_BILLING_CYCLE=daily; the server rejects other tariff/cycle configurations. Applicable taxes and test charging still need confirmation. Subscription notifications are enabled and point to https://healthcare-system-m5q5.vercel.app/api/applink/subscription. OTP API-based subscription requests are explicitly disabled in the portal, as is USSD subscription. APPLINK_OTP_APPROVED=false independently blocks OTP request and verification until operator enablement is confirmed; status and cancellation remain independent of this flag. Request operator enablement of OTP subscriptions before using the existing OTP enrollment flow; do not bypass this restriction with direct paid subscription requests. API password, authorized test-number operation, provider egress-IP acceptance and isolated staging database remain required. Vercel preview feature switches remain off until verified.

## Official references

- [Application provisioning](https://dev.applink.com.bd/docs/provisioning)
- [Authentication and provisioned outbound IP](https://dev.applink.com.bd/docs/authentication)
- [OTP request and verify](https://dev.applink.com.bd/docs/otp)
- [Subscription, charging details, cancellation, and notify](https://dev.applink.com.bd/docs/subscription)
- [SMS and delivery reports](https://dev.applink.com.bd/docs/sms)
- [Operation-specific status codes](https://dev.applink.com.bd/docs/status-codes)
- [AppLink support](https://dev.applink.com.bd/contact)

## Architecture and trust boundaries

```
Public HCCBD routes ──────────── browse, search, emergency (unchanged)
Authenticated account ───────── membership UI / explicit billing consent
Server membership service ───── AppLink HTTPS transport + durable operation state
Verified membership ─────────── server access check + database row access
Subscription callback ───────── authenticated event intake + provider recheck
Booking events ───────────────── opt-in SMS outbox + verified DLR when configured
Restricted admin ─────────────── aggregate status / masked events / last sync
```

- Treat HTTP status, AppLink `statusCode`, and each matching subscriber row separately. HTTP 200 is not success. Even a successful OTP verification is not an entitlement; the server must verify the correct subscriber against the subscription endpoint.
- Preserve the provider-returned subscriber identifier exactly, including masking. Do not substitute the phone number when querying, cancelling, or correlating an event if AppLink returned a different identifier. Do not treat a masked identifier as a routable SMS destination unless provider documentation for this app explicitly supports it.
- Keep directory/search, public service information and emergency routes outside membership gating. Check access to records, bookings, and patient actions on the server and at the data boundary; UI hiding alone is insufficient. Avoid logging raw subscriber IDs, phone numbers, OTPs, credentials, request bodies, or medical details.
- Provider call limits, allowlists and failures do not authorize a retry of an operation that might already have billed. Reconcile unknown outcomes before retrying.

## Configuration

Use the active PR's `.env.example` as the exact list of implemented variable names. Copy placeholders into your local environment only. Never use any API secret prefixed with `NEXT_PUBLIC_`, include it in frontend requests, upload it to chat, or commit local dotenv files.

| Setting | Source / action |
| --- | --- |
| AppLink app ID | Sign in and open HCC_BD; match the approved ID. Do not use a value from old HCCBD configuration. |
| AppLink password/API key | Find the app-specific message sent to the registered account after approval, or request reissue through official support. The owner enters it directly into the server-side Vercel environment UI. |
| Approved price, currency and billing frequency | Confirm the values for this exact app in its **Charging** settings or with AppLink support. Do not use a public pricing range as a tariff. Confirm applicable tax and final amount displayed before consent. |
| Approved API entitlements | Confirm Subscription and OTP for the approved flow; confirm SMS sending, approved sender/short code if needed, delivery reports, and any notification charging separately. |
| Testing whitelist | Obtain direct confirmation the previously submitted test number is active on **this** app and whether each intended operation is unbilled. Keep the number in private staging configuration only. |
| Egress/HTTPS ingress | Confirm outbound IP accepted by AppLink; dynamic Vercel addresses may not satisfy provisioning. Confirm the provider's inbound callback authentication and HTTPS URL settings independently. |
| Feature switches | Keep billing and SMS disabled by default and in unverified deployments. Preview/staging and production settings are separate. |

### Subscription keys in this implementation

| Server-only key | Staging configuration and availability |
| --- | --- |
| `APPLINK_MODE` | `staging` initially. Use a separate, reviewed production configuration only after the release gate. |
| `APPLINK_APP_NAME` | `HCC_BD` for this project. |
| `APPLINK_EXPECTED_APP_ID` | Enter the independent private approval ID for comparison; leave blank until verified. |
| `APPLINK_APP_ID` | Enter the ID shown for the approved app in the intended environment after checking the approved dashboard entry. Leave examples unpopulated. |
| `APPLINK_PASSWORD` | App-specific API password sent to the registered address by AppLink. In the [HCCBD Vercel project settings](https://vercel.com/healthcarecentral/healthcare-system-m5q5/settings/environment-variables), add as a **Secret** scoped to the intended environment. Never copy a different app's password. [Vercel Secret variables](https://vercel.com/docs/environment-variables/sensitive-environment-variables) |
| `APPLINK_STAGING_NUMBERS` | Owner-entered, provider-activated and authorized test numbers only. No real test number in the repository. |
| `APPLINK_TARIFF_BDT`, `APPLINK_BILLING_CYCLE` | Exact approved price/period for HCC_BD. Do not infer from the public pricing page. Confirm whether tax is included and what the user will actually be billed. |
| `APPLINK_BILLING_ENABLED` | `false` by default. Turn on only in the scoped environment after the named prerequisites are met. |
| `APPLINK_SMS_WORKER_ENABLED` | `false`, pending approved staging and trusted scheduler setup. |
| `APPLINK_SMS_WORKER_TOKEN` | Separate 32–256 character server-only base64url worker secret; never reuse AppLink credentials. |
| `APPLINK_SUBSCRIPTION_WEBHOOK_ENABLED` | `false` until the operator confirms notification provisioning, app/password validation, HTTPS URL and staging tests. The receiving endpoint is `/api/applink/subscription`. |

The app considers a linked, server-verified `REGISTERED` response current for 30 seconds. Other provider states and stale or unavailable status do not automatically grant paid access. AppLink requires a provisioned outbound IP; default Vercel egress is dynamic. Confirm a supported egress plan with AppLink before spending money or changing networking. [Vercel outbound networking](https://vercel.com/docs/networking/static-ips)

## Subscription workflow

1. Normalize and validate the Bangladesh mobile input. Render the approved recurring total and period and require explicit consent before starting the provider flow.
2. If OTP enrollment is enabled for this app, request one challenge and store its reference with an expiry. Provider OTP verification can activate the subscription: it is not a generic login OTP, and do not issue another subscribe action after verification.
3. Verify server-side charging/subscriber status using the exact enrolled provider ID and only matching response data. Grant normal paid access only on verified `REGISTERED`. Keep initial, pending, temporarily blocked, unregistered, unrecognized and failed states non-entitling. Do not assume a trial grants access unless it is explicitly supported and intentionally configured.
4. Use the documented cancellation action with the enrolled provider ID (the subscription send operation with action `"0"`). Reconcile the result before representing the subscription as cancelled. Do not hide an uncertain outcome behind a local success screen.
5. Keep price-consent receipts, activation and expiry data when provided, verification time and an auditable operation state, without duplicating write attempts.

## Callbacks and SMS

- Treat subscription notify as a hint to reconcile with provider status; it is not an authority to grant access. Verify the documented app/password only if support confirms this route/payload for the approved app. Reject invalid requests, deduplicate durable events, recheck provider status, and avoid out-of-order regressions.
- The public SMS delivery report example contains no independently verifiable embedded signature. Do not accept arbitrary reports as proof of delivery. Configure it only after AppLink confirms a verifiable authentication/ingress mechanism and how the report correlates to the request/message ID. Retain each provider ID actually returned; do not guess.
- Send generic opt-in notifications without names of symptoms, diagnoses, prescriptions, labs, or other clinical data. A provider accepting an SMS is not equivalent to a handset delivery. Never send to a broadcast recipient. Reminders require a genuinely scheduled job, idempotency, eligible recipients and consent; a UI label alone does not schedule anything.

### SMS implementation and remaining gates

- `APPLINK_SMS_ENABLED=false` and `APPLINK_SMS_APPROVED=false` are independent server-side gates. The subscription configuration and staging number restrictions must also pass. Do not turn either on without provider SMS entitlement, approved billing/consent and test verification.
- The appointment outbox permits three intent types: confirmation, reminder and status update. Each job uses a fixed no-medical-detail template. Before dispatch, recheck consent, active membership, appointment ownership and the business state. A stale or ambiguous send attempt becomes unknown without an automatic resend.
- A trusted scheduler can call `POST /api/applink/sms/drain` over HTTPS using `Authorization: Bearer <worker-token>` after enabling worker and SMS gates. One job is claimed per attempt. No schedule, trusted delivery report handler, or live subscription, lab, and caregiver SMS was provisioned.
- SMS migration: `supabase/migrations/20261221121000_applink_sms_outbox.sql`, after the membership migration. More detail: [appointment SMS outbox](docs/applink-appointment-sms.md).

## Database, tests and deployment

- The core schema lives in `supabase/migrations/20261221120000_applink_membership.sql`. Review the new forward-only migration against the current database and a private staging database. Never drop, reset, or backfill production data unsafely. Validate private records and new provider tables with RLS (including direct API attempts) and redact or aggregate admin information.
- Run lint (where the repo provides a script), type checking, unit/integration suites and production build. Staging tests must include public paths, active and inactive access, invalid number, duplicate requests, unknown/transport failures, cancellation, callback auth/replay, disabled SMS and SMS pending vs delivered. Use synthetic accounts and fixture data.
- **Live gate:** require exact app confirmation, activated test number, approved test mode, supported APIs, tariff, HTTPS callback config, authenticated ingress, and provisioned egress; obtain explicit authorization for chargeable operations rather than testing against a normal subscriber.
- Run a controlled staging session with the confirmed test number, then a provider check for the same subscriber; verify one authorized booking, outcome and cleanup. Verify SMS delivery only when enabled and proven beyond acceptance. Log redacted results without phone numbers or OTPs.
- Deploy reviewed source to the existing HCCBD Vercel project only when tests and provisioning gates pass. Do not promote another app, expose credentials, alter ordinary users' billing, or activate incomplete public flows. Verify the final production URL, public paths, protected gate and HTTPS callbacks without real patient data.

## Troubleshooting

- `E1303`: check the deployment's outbound IP against the approved provider allowlist.
- `E1313`: check the provider's application status and the app-specific ID/password in the secure Vercel environment; do not switch apps.
- `E1343`: confirm the specific test number was activated for HCC_BD; do not retry against unapproved numbers.
- Pending or temporarily blocked: show the truthful current state and wait for verification; never unlock protected features based on an OTP or an optimistic banner.
- An accepted SMS without a trusted delivery report remains accepted or unknown. A missing/ambiguous callback should be investigated without logging the original body.
