# Architecture

Healthcare Central uses a Model–View–Controller structure within Next.js App Router. The framework owns URL routing. Server actions handle submissions and server components render views.

| Responsibility | Location | Example |
| --- | --- | --- |
| Models | [src/models](src/models) and [Supabase](supabase/migrations) | Entity validation, guest column selection, directory queries and database policies |
| Views | [src/views](src/views), [components](src/components) and [pages](src/app) | Directory cards, forms and dashboards |
| Controllers | [src/controllers](src/controllers) and route-specific server actions | Validate input, check the caller, request a write and refresh the view |
| Services | [Assistant](src/services/assistant) and [AppLink](src/lib/applink.ts) | Route a query, compose a reply and check membership |
| Infrastructure | [Supabase clients](src/lib/supabase) and [storage](src/lib/storage.ts) | Sessions, privileged server operations and signed file URLs |

## Appointment request

1. The [request page](src/app/appointments/request/page.tsx) checks membership and displays active provider choices.
2. The [controller](src/controllers/appointments.ts) repeats the membership check before processing form input. It validates the requested time, area and provider.
3. The patient session writes the request under database access policies. An administrator reviews it through a separate action.
4. The patient can check the outcome in [appointment history](src/app/patient/appointments/page.tsx).

## Assistant

The [HTTP route](src/app/api/assistant/route.ts) delegates to the [controller](src/controllers/assistant.ts). The [request schema](src/models/assistant/contracts.ts) limits input. [Search](src/models/assistant/search.ts) retrieves results. [Routing](src/services/assistant/routing.ts) and [replies](src/services/assistant/replies.ts) separate clinical routing from wording.

## Maintenance

Keep page URLs and existing action imports stable. The [action index](src/app/actions.ts) forwards named exports. Use the relevant controller for new behavior. Keep framework entry points small. Test access rules with two separate patient accounts and an administrator in staging.
