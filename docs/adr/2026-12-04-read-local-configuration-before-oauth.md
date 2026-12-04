# Read Local Configuration Before OAuth Admission

**Date**: 2026-12-04
**Status**: Accepted
**Deciders**: Product owner (approved current-data query contracts and renewed full execution)

## Context

The contextual-help admission exception permits one semantic observation before OAuth for an approved identity. Users also need to inspect their stored catalog and destination without starting an expense or refreshing provider access. The old category query belonged to expense dispatch and required a pending review.

## Considered Options

1. Keep all personal-data questions behind OAuth and expense review.
2. Read spreadsheet data through a second model/tool orchestrator.
3. Extend the existing informational handoff to guarded local configuration reads.

## Decision

Choose option 3. Use one strict parameterless proposal and one `query_action` handoff in Telegram idle and eligible presented review. Resolve identity, access/deletion barriers, deduplication and continuous user execution ownership before observation. Validated informational queries and bounded clarification/failure replies can respond before OAuth without effects; non-query proposals retain ordinary admission and fresh dispatch checks with no second model call.

Application read operations validate identity, state/revision/expiry/claims and active configuration before and after lookup. Detect observed same-ID destination/catalog changes. No credentials, token refresh, live provider read/write or model-generated personal data are involved. Replies describe stored configuration without claiming live access.

Preserve draft/stage/binding/deadline/queue/configuration and the existing narrow immediate-undo housekeeping exception. Failed delivery is separate from lookup success. Existing authorization and recovery contracts remain authoritative; this extends informational admission, not financial authority. Zero/high authorization migration and earlier live acceptance remain master 2a work.

## Rationale

Stored configuration can be read independently of provider access. A single query owner and read-only dependencies keep informational questions from starting setup or acquiring financial consent.

## Consequences

### Positive

- Queries work from idle and during review even when provider credentials are absent.
- Current local data and actual workflow state determine the response.
- The existing router, execution context, snapshots and telemetry are reused.

### Negative

- Consistency validation adds local reads and rejects observed concurrent edits.
- Queries report stored configuration, not verified live spreadsheet access.
- Manual/provider acceptance and existing authorization compatibility remain explicit limits.

## References

- [Contextual-help admission](./2026-11-29-documentation-backed-contextual-help.md)
- [Constrained router](./ADR-023-constrained-llm-semantic-router.md)
- [Review controls](./2026-12-02-require-explicit-review-controls.md)
- [Current data queries](../features/current-data-queries.md)
- [Implementation plan](../../ai/plans/2026_12_01-current_data_queries/2026_12_01-current_data_queries-plan.md)
