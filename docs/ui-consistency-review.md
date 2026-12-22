# Healthcare Central — cohesive matte workspace preview

Base: production commit e602dea2146467f01bb9acde64b2977cc5c71732. This is a presentation-only preview; production release requires owner review.

## Route audit
- Public home, about, emergency, and dynamic service information: retain original content, navigation and urgent links; align surfaces, glass icon treatments and spacing. Emergency remains immediately available without the patient shell.
- Login, registration, forgotten password, reset password, logout: existing form validation, server actions, redirects and authentication rules remain; shared card/page presentation and native file input styling do not alter form fields.
- Patient assistant, doctor and hospital listings/detail, lab tests, caregiver listings/detail, medication list/detail, appointment request, caregiver request, history, prescriptions, lab reports, health profile, Life Clock and body exploration: persist the same patient workspace header, profile link, active navigation, desktop sidebar and compact mobile navigation. Existing page-specific content and actions remain.
- /patient/ambulances and /services/[service] preserve redirects; /dashboard preserves its role-specific redirect.
- Doctor dashboard, admin dashboard, admin entity pages, appointments, caregiver requests and chat: retain role-specific layouts and permission checks, adopt shared tokens and semantic icons.
- No AppLink subscription interface occurs in this main branch. The AppLink integration, APIs, schema, routes, auth guards and data policies have not been altered.

## Design contract
The central design-system stylesheet defines inherited brand surfaces, typography including Bengali fallback, spacing, sizes, radii, borders, accessible focus styles, controls, and motion. PageContainer, PageHeader, Card, Button, Badge and GlassIcon are composable primitives; existing form actions and field restrictions remain. A client-side presentation frame sits below the server-validated active patient role. It never grants access. Page-specific arrangements, diagrams, feature controls, logo and existing brand colors remain. No new dependencies or features.

## Verification
Local npm run typecheck: passed; npm test: all 27 existing tests passed, including role and data isolation tests; npm run build: passed. No lint script is defined. Browser evaluation uses separate local-only synthetic fixtures, not production data, and screenshots are identified as such. See the supplied preview review evidence for exact browser outcomes. Production release and checks with real accounts are out of scope; no actual bookings/subscriptions/records were created or modified.

## Production integration
The reviewed unified patient workspace was integrated with the later production changes, preserving the sculpted tactile material, fine grain asset, removal of the duplicate homepage CTA, and server-gated Brain Studio link in the existing administrator portal. The pilot remains a separate protected test-only deployment; no patient-facing Brain feature or clinical integration was added.
