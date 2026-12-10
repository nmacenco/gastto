# Bind Undo and Save-Retry Authority to Presented Telegram Controls

**Date**: 2026-12-08
**Status**: Accepted
**Deciders**: Product owner (approved the undo/retry controls plan and requested full execution)

## Context

Telegram undo and save retry still accepted written commands as financial authority: `deshacer` deleted the just-saved expense within the immediate-undo window, written `sí` confirmed a delayed deletion, and `reintentar` replayed a failed append. The [contextual conversation master plan](../../ai/plans/2026_11_28-contextual_conversation_master/2026_11_28-contextual_conversation_master-plan.md) calls for typed, application-issued controls for deletion and financial retry in migrated scopes. [ADR-023](./ADR-023-constrained-llm-semantic-router.md) constrains model proposals so they never authorize financial effects, and the [explicit review controls ADR](./2026-12-02-require-explicit-review-controls.md) requires explicit controls for normal Telegram expense review.

Constraints: the one-message immediate-undo boundary, the five-minute delayed confirmation, the single-retry limit, financial claims, account fences and `outcome_unknown` handling must not change. WhatsApp has no inline controls and keeps its written contract as temporary compatibility.

## Considered Options

1. **Keep written commands and add buttons beside them** - Pros: no behavior removal. Cons: written text still deletes or replays, which the master contract forbids.
2. **Route written undo and retry through the semantic router** - Pros: natural language. Cons: a model proposal would still be one step from a deletion or replay; the router has no capability that could safely grant these actions.
3. **Typed controls only on Telegram; written text becomes guidance; WhatsApp unchanged** - Pros: removes written authority on the channel that can present controls; reuses existing bindings and claims. Cons: one extra tap for undo after a save; WhatsApp keeps legacy text authority until migrated.

## Decision

We chose **Option 3**.

- Immediate undo is a typed control `ud1:i:<expenseId>` on the saved-expense message. It deletes only while the persisted immediate grant names that expense. Written `deshacer` on Telegram requests the delayed path instead of deleting.
- Delayed undo presents `ud1:e|x:<operationId>:<revision>` controls bound to the presented action binding. A confirm control must match the exact operation and revision and an existing `presentedAt`; superseded revisions are stale.
- Save retry presents `rt1:r|g:<operationId>:<revision>` controls bound to the failed-save authorization. Retry remains single-use; reconfigure leaves the failed state.
- Written `sí`, `reintentar` and `reconfigurar` on Telegram never execute. In `EXPENSE_UNDO_CONFIRMING` a written reply returns guidance only, because re-presenting would refresh the deletion deadline. In `EXPENSE_SAVING_RETRY` a written reply resends the controls of the already-presented binding without changing state, so lost buttons and text-only offers presented before this change stay recoverable; an unpresented binding is re-presented under a new revision with the same deadline. Exact cancel words in `EXPENSE_UNDO_CONFIRMING` keep their existing non-consequential cancellation.
- Callback data carries an expense UUID only for the immediate control, which is validated against the current grant. Delayed and retry controls carry the opaque binding reference.
- Presentation writes `presentedAt` only after successful delivery. Failed delivery leaves the binding unpresented and unauthorized.

## Rationale

- Deletion and replay become reachable only through application-issued controls, consistent with [AUTH-01](../engineering/quality-rules.md) and [EFFECT-01](../engineering/quality-rules.md).
- Existing bindings, claims, fences and outcome handling are reused; only the authorization input changed.
- Inline keyboards already power expense review; channel adapters render buttons and never validate authority.
- A deterministic guidance reply does not call the model because no action is permitted in these states; the router would only restate the same guidance.

## Consequences

### Positive
+ Written undo, confirmation and retry no longer delete or replay on Telegram.
+ Stale, superseded and duplicate controls have no effect; a repeated immediate control becomes stale after the grant is consumed.

### Negative
- Undo after a save requires a delayed confirmation tap when the immediate control is not used.
- WhatsApp keeps written undo and retry until its migration; this is a documented temporary compatibility path.
- Written messages on Telegram now receive guidance without a router call. This departs from the master's "route through the router" wording for these two states and must be re-evaluated during the master closure audit.

## References

- [Undo last expense](../features/undo-last-expense.md)
- [Review action controls](../features/review-action-controls.md)
- [Undo and retry controls plan](../../ai/plans/2026_12_08-contextual_undo_retry_controls/2026_12_08-contextual_undo_retry_controls-plan.md)
- [Bind Contextual Settings Entry and Sheet Consent](./2026-12-06-bind-contextual-settings-entry-and-sheet-consent.md)
