# Preserve Correction Hierarchy and Bind Catalog Consent

**Date**: 2026-12-05
**Status**: Accepted
**Deciders**: Product owner (approved contracts and explicit full-plan execution instruction)

## Context

Choosing a replacement parent discarded an explicitly corrected child. Returning an intermediate parent-only review could lose other edits or expose save controls prematurely. Catalog creation also used exact text consent independently of delivered controls.

## Considered Options

1. Reinterpret the original message after each selection, risking changed intent and extra provider calls.
2. Return an intermediate review, requiring the user to repeat the child correction.
3. Persist bounded child intent and commit one validated review or child-choice successor; bind each catalog addition to its own delivered question.

## Decision

Choose option 3. Store optional strict `pendingHierarchy` version 1 with only the requested child name. Keep other edits in `proposed` and the root review in `original`. Resolve only a unique exact normalized active child of the selected parent. Otherwise issue a fresh child choice, including an empty list. Consume the pending metadata when its name becomes the child choice target.

The application prepares a discriminated successor. The transaction independently reconstructs and checks it against the locked choice, configuration and catalog before committing either `EXPENSE_CORRECTING` or `EXPENSE_REVIEW`. Catalog mutations and successors share that transaction. Selection and presentation preserve the original expiry, queue and correction count; a new originating correction is counted once. Legacy counts are retained without inferred increments. Returned reviews require their actual amount stage and independent save confirmation.

Phase 1 retained exact catalog consent temporarily. The delivered phase 2 replaces Telegram consent with separately delivered `eca1` controls; WhatsApp lexical compatibility remains assigned to master phase 7. Missing or invalid delivery evidence grants no creation authority. Each target, including a child after parent creation, needs its own fresh deliberate confirmation. Router proposals remain request-only.

## Rationale

- Durable child intent survives restart without another correction-provider call.
- Independent transaction validation prevents partial or forged successors.
- A catalog addition cannot authorize financial execution or a second catalog target.
- Back restores the root draft; it does not reverse catalog changes already committed.

## Consequences

### Positive

- Multi-field corrections can finish through parent and child resolution without losing edits.
- Failed successor delivery is recoverable from committed state without replaying selection or creation.
- No SQL migration is required; metadata is additive JSONB.

### Negative

- Malformed intent requires guarded recovery instead of silently discarding the child.
- Binary rollback requires pausing incompatible workers and resolving active payload/callback compatibility. Do not restore binaries that drop pending intent or restore retired consent.
- Spanish chat, independent provider evaluation, budgets and promotion remain separate acceptance gates. Full-plan execution continues implementation with the prerequisite limitations recorded in the plan; it does not close those gates or authorize deployment.

## References

- [Implementation plan](../../ai/plans/2026_12_05-multi_turn_correction_recovery/2026_12_05-multi_turn_correction_recovery-plan.md)
- [Delivered category choices](./2026-12-05-bind-natural-category-choices-to-delivered-controls.md)
- [Parent-bound child choices](./2026-12-05-bind-natural-subcategory-choices-to-parent-controls.md)
- [ADR-022 hierarchy](./ADR-022-linked-subcategory-hierarchy.md)
- [ADR-023 proposals](./ADR-023-constrained-llm-semantic-router.md)
- [ADR-024 guarded effects](./ADR-024-guard-conversation-writes-and-financial-effects.md)
