# Phase 6 — Follow-up question engine

## Scope

This phase prepares a bounded, deterministic question and answer state machine. Only synthetic question IDs and neutral fixture answers are supported. It never asks a real patient medical questions or uses answers to choose diagnosis, medication, dosage, urgency, or care advice. The live Assistant is unchanged.

`src/lib/hcc-brain/clinical/follow-up.ts` exports the validated question schema, state operations, selection and neutral fact projection.

### Question contract

A question has a unique `fixture-...` ID, a unique neutral field, integer priority, required flag, a bounded list of choices, explicit conditional dependencies, a source ID and language. The only answer values are fixture-a, fixture-b, fixture-yes, fixture-no, unknown and refused. No executable template, clinical text or freeform patient answer is accepted. The output question has one fixed English or Bangla development-only prompt. Source and question identifiers are evidence handles, not medical approval.

### Selection and state

- State is minimal: revision number and up to 30 explicit answer records, each linked to its question ID and recorded revision. There is no personal ID, message history, or production storage.
- Validate registry, unique fields, dependencies, choices and acyclic dependency graph before selecting. Invalid structures and contradictory answer states are rejected; a missing dependency never automatically becomes true.
- Eligible unanswered required questions outrank optional ones; priority then stable ID break ties. Already answered questions are not repeated automatically.
- Unknown or refusal remains unresolved instead of being treated as no. Such answers are not automatically asked again. Explicit correction is allowed and must use the current revision.
- A corrected answer invalidates all descendant answers recursively. Reset increments revision and removes all answers. Stale state mutation is rejected.
- Only the two neutral fixture fields can become interpreter facts: fixture-flag → yes/no boolean, fixture-label → fixture-a/b. The question state never changes symptom, subject, duration, urgency or any medical fact.

```mermaid
flowchart TD
  A[Validate synthetic question registry and state] --> B{Eligible unanswered question?}
  B -- Yes --> Q[Return fixed nonclinical question]
  Q --> R[Validate explicit answer and expected revision]
  R --> I[Invalidate dependent answers on revision]
  I --> A
  B -- No --> U{Unknown or refused required answer?}
  U -- Yes --> X[Unresolved; do not repeat automatically]
  U -- No --> C[Complete synthetic fixture state]
```

### Synthetic scenario

Question A fixture-flag asks for fixture-yes/no/unknown/refused. Question B fixture-label is eligible only after A fixture-yes. Answering A yes makes B eligible; answering B fixture-a sets a neutral label. Correcting A to no removes B's prior answer and suppresses its fact. Refusing A leaves state unresolved. This scenario does not represent medical information.

### Prefix and integration limits

Safety decisions are separate, higher priority than routine follow-up selection. Neither neutral state nor a completed synthetic question sequence can indicate clinical safety or clearance. Clinical question content, qualified clinical review and real conversation persistence remain future work. The synthetic state operations do not perform network requests, bookings or account actions. Any future patient-facing deployment would require authorization, reviewed question content, privacy/retention governance and independent clinical validation.
