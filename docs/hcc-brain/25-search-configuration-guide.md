# Phase 5 — Search configuration guide

Brain Studio → Intelligence → Search Configuration, Fuzzy Search Rules or Language Processing Rules. This is an isolated development control panel, not a live patient assistant configuration.

## Configuration and revision workflow

1. Open the authorized admin workspace in its local-development environment.
2. Review controls and edit only the desired settings.
3. Save configuration revision. The server uses the Phase 4 strict Zod search configuration schema and the isolated PostgreSQL Studio artifact store. Missing or stale optimistic revision prevents overwriting concurrent edits.
4. Select a saved revision in Brain Playground or Batch Testing. Unselected uses latest saved revision or Phase 4 defaults.
5. Review differences by comparing current and earlier configuration revisions on the same synthetic input. Choose an available prior draft version to compare vocabulary separately.
6. To restore defaults or an older configuration, load it in the configuration form and save as a new immutable revision. Up to 20 recent revisions retained.

| Control | Meaning / bounds |
|---|---|
| Canonical / alias priority | 4–9 / 3–8; canonical strictly greater; ranking tie behavior only |
| Candidate / mention limits | 2–12 / 1–50 |
| Input / token limits | 20–3000 / 5–250; the Studio input form independently limits synthetic text to 500 characters |
| Search timeout / comparison budget | 10–2000 ms / 100–50000 comparisons |
| Fuzzy enabled | Toggle approximate spelling matching; exact matching remains available |
| General / short-term thresholds | .70–1 / .75–1; text similarity only, not probabilities or medical confidence |
| Language thresholds | .75–1 for EN, BN, Banglish, mixed; blank inherits general settings |
| Minimum fuzzy characters / compact characters | 4–20 / 5–30 |
| Maximum edits / phrase token limit | 1–2 / 1–8 |
| Ambiguity gap | .02–.20; preserves alternatives |
| Controlled transliterations | Up to 100 explicit source → exact target lexical variants; optional stable concept ID |

No arbitrary code, regex execution, plugins or clinical flags. Clinical decision-making cannot be activated through any configuration. Only Phase 4 fields that have a real effect in its implementation are shown. Context cue grammar remains implemented in reviewed TypeScript; the panel does not offer fake switches for negation/subject/duration interpretation. Knowledge editor language-expressions records are managed separately and not assumed to automatically alter that grammar.

API: `get-intelligence`, `save-search-config`; strict input and expectedRevision required on writes. No browser-side database connection, configuration credentials or production changes.
