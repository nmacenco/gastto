# Feature: Expense Cancellation

## Telegram category and child choice exception (2026-12-05)

Both migrated `ExpenseCategoryChoice` kinds at `stage: choose` require a current delivered `ec1:x` callback or exact guarded `/cancelar` to discard the expense. Ordinary text and semantic control requests cannot discard or advance FIFO. Claimed work, stale references, receipt time and live execution ownership retain their barriers. Catalog `stage: confirm` keeps its separately documented exact-text compatibility until master phase 5. WhatsApp keeps its existing contract. See [natural option selection](./natural-option-selection.md).

## Normal Telegram review exception (2026-12-02)

Normal Telegram review no longer accepts ordinary cancellation words or a semantic cancellation proposal as draft-discard authority. A matching current Cancelar callback or exact guarded `/cancelar` escape is required. `/revisar` only recovers controls. This overrides the text/semantic review-cancellation statements below for that migrated scope; zero/high stages and other state/channel contracts remain compatible until their planned migration. See [explicit review controls](./review-action-controls.md).


## Purpose

Let users safely abandon an in-progress expense registration from any active expense state, without saving an expense or retaining the draft context.

## Behavior (Implemented)

- Expense draft cancellation applies to `EXPENSE_RECEIVING`, `EXPENSE_CLARIFYING`, `EXPENSE_REVIEW`, and `EXPENSE_CORRECTING` and advances the pending expense queue as before. Exact cancellation in failed-save retry, saving without an active claim, and undo confirmation exits through the guarded conversation flow instead, without retrying, deleting, or advancing the queue.
- Supported text inputs require the entire normalized message to match a fixed command or legacy phrase. Prefixes never authorize cancellation. `Para cambiar de hoja, ¿qué tengo que hacer?`, conditions, and mixed cancellation/questions remain free text for semantic interpretation or clarification in every rollout mode. Inputs are normalized case-insensitively. Spanish commands are `no`, `cancelar`, `cancela`, `no registres`, `para`, `stop`, and `salir`; English aliases `cancel`, `cancel it`, `do not register`, and `exit` are also accepted, along with the exact legacy phrases `no quiero` and `cancelar todo`.
- A recognized cancellation moves the FSM to `IDLE`, clears `statePayload`, removes its expiration, and only then sends `Registro cancelado. No se guardó nada.`
- When no expense flow is active, the system leaves the state unchanged and sends `No hay ningún registro pendiente para cancelar.`
- Text commands are queued even from `IDLE`, bypassing generic non-financial guidance only for recognized cancellation commands.
- Telegram's **Cancelar** callback and review text replies reach the cancellation use case only after the application validates the current successfully presented review binding. An old, forged, malformed, unbound, or expired button cannot cancel a replacement draft, refresh its TTL, or cancel another FSM flow.
- A later expense starts with fresh state and cannot reuse the canceled payload.
- If pending expenses exist, cancellation clears only the active draft, delivers the cancellation copy, and then advances the oldest queued expense for review.
- In enabled semantic mode, an unambiguous natural cancellation may reach the same use case only from the four active expense states. The control dispatcher revalidates the captured state/revision, expiry, execution-claim absence, and state-specific payload before cleanup.
- Semantic review cancellation additionally requires the current review version to have been presented successfully. Stale, malformed, expired, mixed, unsupported, lease-lost, or financially claimed proposals send bounded guidance and cannot cancel or advance the queue.
- An unresolved save, retry, or undo `executionClaim` prevents cancellation from clearing state. The response asks the user to check the spreadsheet before another attempt; it does not claim an append or delete was rolled back. A cancelled failed-save retry likewise asks the user to verify the spreadsheet before registering the expense again.

## API / Interface

No HTTP route or queue contract is added. `CancelExpenseRegistrationUseCase` accepts the user and chat identifiers, current FSM state, and source (`text`, `callback`, or revision-bound `semantic`), then returns `cancelled` or `no_active_expense`.

## Data Model

The feature updates the existing `conversation_states` row only. It does not create or delete `expense_records`; confirmed expenses remain unchanged.

## Tests

- [x] Unit tests verify cleanup-before-response ordering, all active expense states, and the no-active-flow response.
- [x] Worker tests verify global text commands, callback cancellation, prevention of NLP/correction processing, and immediate subsequent expense handling.
- [x] PostgreSQL integration tests persist cancellation cleanup and prove a fresh subsequent expense payload does not reuse the canceled one.
- [x] Semantic dispatcher and worker tests cover all four active states, malformed/stale/claimed contexts, cleanup ordering, typed handoff, and zero unrelated extractor/correction/undo effects.
- [x] `semantic-router-control-flows.integration.spec.ts` passes PostgreSQL/Redis revision-bound cancellation and FIFO advancement coverage and remains green with the complete retry/reconfiguration control slice.

## Related User Stories

- [`E1-US-09 — Cancellation of the registration without consequences`](../user-stories/01-mvp/02-Registro%20de%20Gastos/E1-US-09-cancel-registration-without-consequences/E1-US-09%20%E2%80%94%20Cancellation%20of%20the%20registration%20without%20consequences.md)

## Notes

Cancelling an active draft does not remove already confirmed expense records. Other conversational flows have their own guarded cancellation response and cleanup.

## Recovery guidance (2026-11-15)

Recovery hints do not relax authorization: pending review bindings, financial claims, guarded cleanup and queue advancement remain enforced. Unknown current-state lookup does not promise an exit. Retry cancellation continues to instruct spreadsheet verification.

## Expense message formatting (2026-11-16)

Optional expense cancellation uses `Escribí cancelar si quieres salir.` in a separate final paragraph. Cancellation success acknowledgements remain concise. Save-retry cancellation/expiry messages separate the outcome from the instruction to verify the spreadsheet; they do not claim an uncertain write was rolled back. See [conversational message formatting](./conversational-message-formatting.md).
