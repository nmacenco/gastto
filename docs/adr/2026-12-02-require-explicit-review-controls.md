# Require Explicit Controls for Normal Telegram Expense Review

**Date**: 2026-12-02
**Status**: Accepted
**Deciders**: Product owner (approved phase 2a contracts and implementation request)

## Context

ADR-023 permitted exact written confirmation and validated semantic cancellation. The approved contextual-conversation master changes that contract incrementally: normal Telegram review is the first slice, followed by zero/high-amount review. Words such as `sí`, `cancelar` and `configuración` previously bypassed semantic interpretation. A presenter returning `void` also hid a failed `SendResult`, allowing an unconfirmed delivery to acquire a presentation timestamp.

## Considered Options

1. Retain written authorization as a fallback whenever the model or keyboard is unavailable.
2. Move financial authority into the semantic decision.
3. Keep callback authorization in the application, interpret conversational requests separately, and provide exact recovery commands.

## Decision

Choose option 3 for Telegram `EXPENSE_REVIEW/default` with a normal nonzero amount and no pending zero/high-amount confirmation. This supersedes ADR-023's written save/discard and semantic-cancellation authority only in that scope. Zero/high reviews, other states and WhatsApp remain explicit compatibility scopes for later delivery.

- Ordinary admitted text reaches the existing router in enabled mode. `request_review_controls` selects `confirm | cancel | show`; it cannot execute save/discard. Reversible draft corrections retain their application validation. Information/action mixtures clarify.
- A current `er1` callback remains the save/discard authority. Validate the owned persisted operation/revision, successfully presented binding, future deadline, current state and claim barriers. Downstream guards also reject direct legacy text or semantic discard of a migrated review. Missing channel context cannot select WhatsApp compatibility.
- `/cancelar` and `/revisar` are exact whole-token recovery commands after trim and case folding, without arguments or bot suffixes. They run after identity/access/deletion/claim/lease barriers and before OAuth. The first discards only the observed cancellable review; the second explicitly replaces controls without extending expiry. Neither grants financial authority. Existing `/start` and `/eliminar_cuenta` protocol entries retain their bounded contracts.
- Action-bearing presenters return `SendResult`. Persist an unpresented binding before sending and mark only the same successfully delivered revision presented through a guarded write. Failed/uncertain delivery or a newer review never acquires presentation authority. Re-presentation supersedes controls; an informational response does not.
- Check the live Redis token through `IUserProcessingLock.isOwned` across relevant processing awaits and application writes/effects. Keep one invalidatable execution context across the worker/OAuth handoff. The check neither renews nor releases another token. ADR-024's state revisions, financial claims and external-work fences remain authoritative; this does not create an atomic transaction across Redis, PostgreSQL and the provider.
- Router off/shadow/cohort rollback does not restore withdrawn text authorization. Current callbacks and formal recovery remain available under their ordinary dependencies, with zero router calls. A coordinated binary rollback must preserve the same financial barriers.

When a save succeeds, notification failure remains a delivery outcome; it cannot reclassify the append or cause a replay. FIFO advancement transfers the exact queued item into the committed active successor. If its buttons fail delivery, that active unpresented draft remains recoverable through `/revisar`; do not reinterpret the same queue item as a new expense.

Payment selection/clear follow validated correction rather than a pre-router shortcut. Catalog addition retains its separate exact consent to the displayed unresolved name and guarded catalog commit; the model cannot invent that consent. Other catalog controls remain explicitly deferred.

## Rationale

The model can understand a request without acquiring authority over a financial or discard effect. Explicit controls survive model outages, and delivery receipts plus revision checks prevent obsolete or unseen controls from authorizing a replacement review. Exact recovery gives users an exit when presentation is unavailable.

## Consequences

### Positive

- Questions, negations and mixed replies cannot save or discard through lexical bypasses.
- The application distinguishes requests, successful presentation, authorization, execution and delivery.
- Existing claims, review bindings, primary-provider composition and FIFO ownership are reused.

### Negative

- Written `guardalo` requires a subsequent deliberate click.
- Off/shadow no longer provide the retired written financial fallback in the migrated scope.
- A failed/uncertain presentation needs explicit recovery, and a lost lease prevents further work.
- Phase 1 alone does not close master 2a: zero/high stages, PostgreSQL/Redis acceptance and live chat remain separately tracked. No production rollout is approved by this ADR.

## References

- [ADR-023](./ADR-023-constrained-llm-semantic-router.md)
- [ADR-024](./ADR-024-guard-conversation-writes-and-financial-effects.md)
- [Review controls](../features/review-action-controls.md)
- [Implementation plan](../../ai/plans/2026_12_01-review_routing_and_explicit_controls/2026_12_01-review_routing_and_explicit_controls-plan.md)
