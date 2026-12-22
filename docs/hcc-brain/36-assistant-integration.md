# Phase 7 — Assistant integration architecture and isolated preview

## Architecture and deployment boundary

The existing public HCCBD Assistant remains unchanged. The authorized internal preview is /admin/brain-studio/assistant-preview, within the existing admin shell. It uses the current green/matte brand without changing patient-facing UI, AppLink, authentication, appointments, doctor portal or production data. The route checks the existing server-side Brain Studio actor and development gate; every API request independently checks authorization. A separate isolated staging directory and explicit principals are required. This is a synthetic staging integration, not production activation or medical validation.

```mermaid
flowchart LR
    P[Authorized isolated Assistant preview] --> A[Authenticated Brain API]
    A --> C[Integration controller]
    C --> V[Pin active immutable staging version]
    V --> L[Multilingual recognition and fuzzy evidence]
    L --> S[Context and fail-closed safety]
    S --> R[Restricted response validation]
    R --> P
    C --> D[Existing-service adapter boundary / synthetic directory]
    M[Brain Studio release monitoring] --> G[Independent technical release actors]
    G --> V
    E[Live HCCBD Assistant] -. unchanged .- P
```

## API interface

The preview calls authenticated same-origin /api/brain/analyze, /api/brain/follow-up, /api/brain/search, /api/brain/status, /api/brain/feedback, and the release panel calls /api/brain/release. This branch uses POST for all six endpoints. Bodies are explicitly marked synthetic. The server, not the client, pins the active knowledge version, validates each input, manages session revision and enforces safety. The UI handles structured failures as unavailable and never invents medical guidance.

The Assistant preview displays a synthetic language example, recognized candidate names/contexts, detected language, request ID, knowledge version, clarification choices, synthetic directory results and feedback. A session revision is passed when answering/resetting clarification; the server validates ownership and stale revisions. The UI neither executes nor trusts raw rule content. It has explicit provider-failure and timeout demonstrations. Emergency information is accessible through the existing public emergency link without invoking synthetic processing.

## Release and monitoring

Brain Studio exposes System Status, Staging Assistant and Staging Releases. It reads observed backend counts/cache/state instead of invented figures. Creating a staging draft copies the currently selected Studio version; technical review, staging publish and rollback are independent authorized server operations, not direct client database edits. Only configured editor/reviewer/publisher principals receive their corresponding controls. Version hash, lifecycle, current pointer and release audit events are visible; activating or rolling back the synthetic staging pointer never deploys or activates the public Assistant.

## Privacy and safety

Use invented expressions only; no patient records, clinic contact lists, credentials or actual medical data. Synthetic lexical recognition is not clinical evaluation. No autonomous triage, medication recommendation, dosage, condition diagnosis, clearance or real care recommendation is authorized. No protected booking or AppLink call is made from the preview. User feedback is a boolean against the current synthetic session, not unsolicited medical history. Clinical approval, production activation and live service writes remain forbidden. Future production transition requires verified clinical governance, authorization and a separate owner-approved rollout.
