# Phase 5 — Brain Playground and synthetic testing

## Playground

1. Enter invented synthetic text (never patient information) and explicitly confirm the synthetic-input checkbox.
2. Select a saved search configuration or leave the latest/default selected.
3. Analyze. The authorized server loads an actual isolated database draft/in-review snapshot, retains its version status and computes its projection hash. The Phase 4 analyzer accepts a dedicated `studio-development-draft` provenance only under the explicit isolated synthetic-draft audience. Published developer snapshots retain a separate gate. Clinical rules and specialty mappings are excluded; draft status is never represented as published.
4. Inspect recognized concept(s), original text, method, similarity, assertion, temporal evidence, subjects, intensity and duration. Expand matching details to see alternatives, rejected candidates, normalized tokens, offsets, latency and reason for ambiguity. Export synthetic JSON only.
5. Compare against another saved configuration or isolated draft/in-review knowledge version. Added/removed mention IDs and clarification changes are returned alongside both independent analyses.

Example: `Amar 3 din dhore matha betha but jor nai.` Expected language-only interpretation: headache present with three-day duration, fever explicitly denied. Actual analyzer can still produce errors; inspect its evidence rather than assuming desired labels constitute actual metrics.

## Regression cases and batch testing

Save named synthetic case with expected stable concept IDs (empty for a negative example), optional per-concept assertion labels and optional expected clarification. Labels are entered independently of returned analysis. The cap is 100 cases; no real patient text should be entered or persisted. Run the saved cases against selected configuration and knowledge version. The analyzer is reused within the batch, not mocked.

Metrics: case pass/fail (missing/extra concept multiset, optional assertion/clarification mismatch), precision, recall, F1, assertion accuracy, ambiguous/clarification counts, mean and p95 measured latency. Null denominators are reported not measured. Uncertain/ambiguous mentions are not silently counted as selected positives. Results include knowledge version ID, content hash, configuration ID and reasons for failures. Up to 10 historical runs are persisted; latest run visible in Batch Testing. Export JSON for reproducible synthetic analysis.

Failed Matches and Ambiguous Expressions display cases from the latest real batch, with review/needs-work status and optional non-patient review note. Review status does not promote aliases, change clinical validation or modify release pointers.

## Privacy, limitations, and controls

- Explicit synthetic marker required by API for playground, comparison, test-case creation and batch running. This is an attestation, not automatic de-identification; never enter private data.
- Browser uses existing authenticated admin API; protected role checks and optimistic revisions are server-side. Production environment blocked, no patient route uses this analysis audience.
- No live clinical rules, medication decisions, booking, database production mutations or medical safety claims. Phase 2 BrainEngine runtime gate still rejects this provenance.
- Search settings use Phase 4 bounds, max Studio input 500 chars, batch 100 synthetic cases. These user-labeled tests are exploratory; evaluation is not clinical validation, and labels entered by editors are not held-out clinical ground truth.
- Context rules are not rewritten from arbitrary user text; language vocabulary changes require proper knowledge workflow. Review is editorial only.
