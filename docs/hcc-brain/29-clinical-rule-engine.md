# Phase 6 — Restricted declarative decision infrastructure

## Scope

Phase 6 implements software mechanisms only. No clinical rules, medical thresholds, diagnosis, treatment, dosage, autonomous triage, medical clearance or patient-facing activation are included. The Phase 2 placeholder remains unchanged, and the live Assistant does not call this engine. The synthetic marker result is never medical guidance. Real clinical rule execution is disabled in this implementation irrespective of a self-declared approved/published metadata flag.

## Contract and validation

`src/lib/hcc-brain/clinical/rule-engine.ts` exports:

- `clinicalFactsSchema`: strict, flat, partial allow-list of linguistic/context metadata and neutral synthetic fixture fields.
- `phase6ConditionSchema`: bounded declarative condition AST.
- `phase6RuleSchema`: rule identity, version-pinned knowledge UUID, name, description, category, population, required fields, exclusions, priority, permitted action descriptor, source/revision metadata, reviewer fields, publication state and associated test IDs.
- `evaluateCondition(condition, facts)`: pure TRUE/FALSE/UNKNOWN technical evaluation.
- `evaluateClinicalRules({rules,facts,knowledgeVersion,audience,stage,now,signal})`: isolated synthetic batch evaluation with evidence and precedence.

Allowed fields are language, subject, synthetic population, mentionCount, symptomIds (lexical identifiers only), assertion, temporal, durationValue, durationUnit, uncertainty, fixtureFlag, fixtureNumber, fixtureLabel. These are not medical facts verified by a practitioner; no identity or raw text field exists. Unknown enum values and absent fields are not coerced.

Operators:
| Operator | Semantics |
| --- | --- |
| AND | FALSE if any FALSE; else UNKNOWN if any UNKNOWN; otherwise TRUE |
| OR | TRUE if any TRUE; else UNKNOWN if any UNKNOWN; otherwise FALSE |
| NOT | inverts TRUE/FALSE; UNKNOWN remains UNKNOWN |
| EQUALS / NOT_EQUALS | typed scalar comparison; no JavaScript coercion |
| EXISTS | TRUE only when an explicit known field is present; missing/unknown remains UNKNOWN |
| IN | typed membership; for lexical identifier array, intersects explicit values |
| GREATER_THAN / LESS_THAN | only finite numeric whitelisted fields |
  
Condition nodes accept only declared keys. Structural checks reject cyclic, non-plain-object, accessor and over-limit payloads before recursive parsing (max 1,600 nodes / depth 20 per rule; branch fanout max 8; rule batch max 100; membership list max 20; source refs max 10; associated tests max 40). Reserved action descriptors are stored metadata only: never execute database SQL, scripts, JavaScript, dynamic expressions, service calls, medication or referral operations.

## Version and governance gate

Every rule in the loaded batch must pass schema, unique rule-ID, version match and eligibility before any stage filters. The evaluator accepts only explicit `isolated-synthetic-development` audience outside production, `population:'synthetic-only'`, `scope:'synthetic-nonclinical'`, active unreviewed source metadata, draft review/publication status with no reviewer ID or review date, optional nonexpired review due date, and `record-fixture-marker` action with a `fixture-` prefixed marker ID. No clinical source verification or qualified reviewer identity is inferred from metadata. The associated test IDs identify proposed development tests; their presence is not evidence those tests passed. Missing rule batch, absent safety group, duplicate IDs, invalid/corrupt payload, stale version, rejected/withdrawn/retired or falsely approved publication, unknown population and aborted evaluation all block valid action. No clinically approved publication is made possible by configuration.

Phase 3's existing knowledge source, rule storage, immutable version and review mechanisms are preserved. This richer Phase 6 contract is isolated from the old Phase 2 fixture contract; the Studio synthetic test artifacts can carry it without changing production migrations. Clinical release/storage integration and real qualified clinical oversight remain blocked pending separately authorized later phases.

## Evaluation and precedence

1. Validate all rules and metadata, facts, audience and knowledge version before evaluation.
2. Evaluate safety category before any ordinary category. An empty safety group yields unavailable, and cannot be bypassed by requesting the non-safety stage.
3. Required field absence and uncertain exclusion prevent marker acceptance. Explicit exclusion yields FALSE. An UNKNOWN in a group blocks marker selection from the group.
4. A true synthetic safety marker or uncertain safety evaluation interrupts downstream stages. A false safety marker means this synthetic condition did not match, not clinical clearance.
5. Non-safety precedence is clarification, clinical-support, specialty, general-information, admin-search; category priority dominates numeric priority. Stable rule ID orders tied entries deterministically, but contradictory marker IDs at highest equal category/priority produce uncertainty and no selected marker. Multiple identical marker IDs deduplicate.
6. Return rule ID/version, category, numeric priority, truth, reason and tree of field/operator evidence; no raw fact values or actual recommendations. Selected fixture markers are technical identifiers only. `executionPermitted:false` is invariant.

Every evaluation has status markers-only, uncertain, or unavailable; `safetyInterrupted` identifies interruption, and rule conflicts/uncertainty are explicit. Never interpret an empty selected marker list or false/unknown rule as a negative diagnosis or safe patient status.

## Tests

Run `node --import tsx --test tests/hcc-brain-phase6-rules.test.ts` against isolated synthetic data. Focused suite verifies eight typed operators, unknown logic, strict fields, malicious/cyclic/oversized syntax rejection, stale version/source/reviewer/publication metadata, missing required information, exclusions, safety priority & bypass rejection, empty safety set, deterministic category priority, tied conflict, disabled audience and cancellation. Observed final focused run 8/8 passed with explicit empty safety group and invalid marker identifier tests. Technical tests do not establish clinical effectiveness or medical safety.
