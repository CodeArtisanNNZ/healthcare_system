# Phase 7 synthetic conversation management
```mermaid
flowchart TD
 A[Loopback authorized synthetic turn] --> B[Published vocabulary pin]
 B --> C[Phase4 lexical analyzer and Phase6 context validation]
 C --> D[Redacted summary only]
 D --> E[Ephemeral owner-scoped session and revision]
 E --> F[Neutral answer / correction / reset]
 F --> G[Version and revision rechecked]
 G --> E
 G -. changed or expired .-> H[409 start a fresh invented turn]
```
The session registry holds only bounded lexical summary (canonical synthetic vocabulary IDs/names, assertion/temporal/subject labels and uncertainty), neutral fixture answers, opaque session ID, revision, owner staging actor identity and expiry; not original text or real patient identity. Max 200 in-memory sessions per controller, TTL 15 minutes, one feedback value per current session. Login still uses existing admin auth. A new analysis replaces the old turn; no automatic symptom accumulation across people. Mixed/contradictory subjects remain uncertain, no inference of patient attributes. Phase6 applyAnswer/resetFollowUp tracks explicitly corrected answers and invalidates dependent answers; this preview has one neutral clarification question only. Confirmation does not clear uncertainty or provide medical advice. A stale revision or another actor's ID, knowledge pointer change or expired session fails closed. User may explicitly reset and enter another invented example. No conversation data persist across process restart. Distributed concurrency, cross-device sessions and clinically validated questions are intentionally not implemented.
