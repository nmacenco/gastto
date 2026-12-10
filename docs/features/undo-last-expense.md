# Feature: Undo Last Expense

## Purpose

Allow a user to remove only their most recently saved expense from a Google Sheet. An undo immediately following the save is performed directly; after any other inbound message, the user must explicitly confirm the proposed deletion.

## Behavior (Implemented)

- In `IDLE`, normalized `deshacer`, `undo`, and `borrar el último` request an undo.
- A successful save stores the saved expense ID as one-message immediate-undo eligibility in the `IDLE` payload. Any other inbound message clears that eligibility before normal routing.
- Immediate undo retrieves the latest non-deleted expense, deletes its referenced Google Sheets row, then atomically soft-deletes the local record and writes an `EXPENSE_DELETED` audit event.
- The undo execution holds an account-work fence in PostgreSQL through the external row deletion and local finalization. An account deletion confirmation waits for an in-flight undo; once the barrier exists, a new undo cannot call Sheets.
- A later undo never deletes immediately. It enters `EXPENSE_UNDO_CONFIRMING` with the offered expense ID, an opaque action operation ID/revision, a nullable successful-presentation timestamp, and a five-minute expiry.
- In enabled semantic mode, an unambiguous inferred undo is allowed only from `IDLE` and always follows the delayed-confirmation path. Application-created `semantic_request` provenance cannot carry an immediate expense ID, so valid one-message immediate eligibility remains untouched as authorization and no row is deleted in the inferred request turn.
- The action binding is persisted before the prompt is sent and `presentedAt` is committed only after successful delivery. Legacy or failed-delivery prompts are re-presented with a new revision; the message that triggered re-presentation never deletes.
- Text confirmation is accepted only when its channel timestamp is strictly later than the persisted `presentedAt`. Missing, malformed, expired, superseded, or already claimed context produces no provider deletion.
- Confirmation deletes only the offered record if it remains the current latest non-deleted expense. Cancellation and expiry return safely to `IDLE` without a deletion.
- If no undoable record exists, or deletion cannot be completed, the user receives a safe response without provider details. A failed external deletion leaves the local expense active and records no successful deletion audit event.
- Undo loads the configuration by the expense's stored `spreadsheet_id`, including an inactive historical version. It deletes from that version's file and the expense's saved sheet and row. If the historical file is no longer accessible, undo fails safely; it never falls back to the active destination.
- The scope excludes repeated or batch undo. Only the latest non-deleted expense can be selected.
- Before external deletion, undo atomically consumes the exact action binding into a unique execution claim bound to the latest expense ID, sheet, and row. It then reloads the latest non-deleted record under that claim and rejects a replacement before calling the provider. The delete begins only while that claim and the user lease remain owned. Only the same claim can finalize the local soft delete/audit; an ambiguous provider failure remains `outcome_unknown` for manual resolution and blocks automatic replay.

### Recovery before deletion

- A failure while rereading the claimed expense or loading its historical configuration is handled before any provider deletion. The matching claim is finalized to `IDLE` with cleared payload and expiry before failure audit persistence is attempted.
- Successful cleanup returns `preparation_failed` and sends `No llegué a eliminar el registro. Podés seguir usando el chat o escribir deshacer para solicitarlo de nuevo.` The consumed immediate eligibility or delayed confirmation is not restored; a new undo request goes through normal confirmation rules.
- A failure to persist the failure audit cannot block claim cleanup. The injected Pino logger records `UNDO_FAILURE_AUDIT_FAILED` with bounded operation context.
- Cleanup checks the exact claim and current revision. A replaced claim or lost execution ownership is preserved. If cleanup itself is unavailable, the use case returns `operation_in_progress`, records `UNDO_CLAIM_FINALIZATION_FAILED`, and does not tell the user that recovery succeeded.
- Ambiguous provider failures, unexpected errors after deletion starts, and local persistence failures after successful remote deletion retain `outcome_unknown` and return the corresponding typed outcome. The chat requests administrator assistance instead of suggesting that another message can retry the operation. No automatic replay or age-based claim clearing is introduced.
- This recovery applies to newly handled failures. Existing unresolved claims require investigation; they are not cleared by this change.

## API / Interface

No public HTTP route is added. `message.worker` delegates undo decisions to `UndoLastExpenseUseCase`. `PresentUndoConfirmation` owns the shared binding-before-delivery and successful-presentation sequence used by deterministic delayed and semantic requests. `UndoLastExpenseUseCase` receives the internal user ID, action (`request` or `confirm`), explicit-versus-semantic request provenance, immediate eligibility only for explicit commands, and the pending expense ID for a confirmation.

The spreadsheet integration remains behind `SpreadsheetPortFactory` and `SpreadsheetPort.deleteRow`; no provider SDK types enter the Application layer.

`UndoLastExpenseUseCase` receives the application Pino logger through constructor injection. Its output distinguishes `preparation_failed` after safe pre-effect cleanup, `outcome_unknown` after an uncertain effect, and `operation_in_progress` when cleanup cannot be confirmed. The worker renders the corresponding application-owned response.

## Data Model

- `EXPENSE_UNDO_CONFIRMING` permits a guarded self-transition for presentation completion/re-presentation and `IDLE` after cancellation, expiry, or claimed completion.
- The confirming-state payload contains `pendingExpenseId`; its `expires_at` enforces the short confirmation window.
- `expense_records` continues to use the existing soft-delete fields. Latest lookup filters `is_deleted = false` and orders by `saved_at DESC`.
- Successful local completion uses one transaction for the soft delete and `operation_logs` entry with `operation = 'EXPENSE_DELETED'`.

Apply migration `0006_add_undo_confirming_state.sql` with `pnpm db:migrate` to every target database before deploying this feature.

## Tests

- Application tests cover immediate deletion ordering, confirmation safety, not-found behavior, and external deletion failure preservation.
- Google Sheets adapter tests cover resolving the numeric sheet ID and deleting the exact row through `batchUpdate`.
- Worker and application tests cover recognized commands, one-message eligibility consumption, bound/re-presented delayed confirmation, strict received-time ordering, cancellation, expiry-before-sweep, replacement of the latest target, concurrent confirmation, and zero unauthorized deletion.
- `tests/integration/financial-action-context.integration.spec.ts` uses PostgreSQL and Redis to cover expiry predicates, single claim consumption, unresolved-claim restart behavior, competing timeout/OAuth-style writers, and stale deferred proposals.
- PostgreSQL integration tests cover latest non-deleted lookup and transactional local undo persistence.
- `semantic-router-control-flows.integration.spec.ts` passes PostgreSQL/Redis inferred-offer, no-premature-deletion, exact immediate undo, and concurrent later-confirmation coverage alongside the complete recovery control slice.

- Worker lifecycle tests cover both post-claim read failures, failed audit persistence, unavailable cleanup, competing ownership, uncertain provider results, and failed local persistence. They use real use cases and transition logic with mocked persistence/provider boundaries.
- `tests/integration/financial-action-context.integration.spec.ts` additionally verifies durable claim release, revision advancement, rejection of consumed confirmation, and a fresh confirmation requirement after both read failures.

## Related User Stories

- `docs/user-stories/01-mvp/02-Registro de Gastos/E1-US-11-undo-the-last-registered-expense/E1-US-11 — Undo the last registered expense.md`

## Expense message formatting (2026-11-16)

Undo confirmation separates the record identity/time, the `sí` instruction, and optional cancellation footer. Failure guidance separates the outcome from the next action. Operation claims, confirmation binding, deletion rules, and timestamp/amount formatting are unchanged. See [conversational message formatting](./conversational-message-formatting.md).


## Informational messages after a save

An accepted [contextual-help](./contextual-help.md) question counts as the next inbound non-undo message. The worker consumes the one-message immediate-undo marker before the help snapshot in both idle and a queued expense review. A guarded self-transition removes only that field and increments the conversation row revision; review data, confirmation binding, expiry and pending queue are preserved. A later `deshacer` cannot delete the previous saved expense through the consumed grant. During another review, its normal active-flow restrictions still apply.

## Current-data queries (2026-12-04)

[Current data queries](./current-data-queries.md), like help, consume existing one-message immediate-undo eligibility through the guarded housekeeping step before snapshot capture. Only that grant is removed; an active review binding, deadline and queue remain unchanged. Reading data never authorizes deletion.

## Telegram typed controls (2026-12-08)

On Telegram, undo authority comes only from application-issued inline controls. Written `deshacer`, `sí` and `reintentar` do not delete or replay. WhatsApp keeps the written contract described above as temporary compatibility.

- **Immediate undo.** A successful save on Telegram attaches a `Deshacer` control (`ud1:i:<expenseId>`). It deletes the latest expense only while the persisted immediate grant names that expense, and it is consumed by the next inbound message. The control is handled before grant consumption. A review that is open keeps its draft, binding, deadline and queue; only the grant is removed.
- **Written undo on Telegram.** `deshacer` requests the delayed path. The application presents `Eliminar último` and `Cancelar` controls (`ud1:e|x:<operationId>:<revision>`) bound to the presented action binding. The text reply points to those controls and never deletes.
- **Delayed confirmation.** The confirm control must match the exact presented operation and revision and must have a persisted `presentedAt`. Superseded or repeated controls are stale and have no effect. A valid confirm reaches the same claim, fence and `outcome_unknown` rules as before. Cancel returns to `IDLE` without a deletion.
- **Written replies.** Written `sí` or other replies in `EXPENSE_UNDO_CONFIRMING` return guidance pointing to the pending controls, without deleting and without refreshing the deadline. Exact cancel words (`cancelar`, `salir`, `cancel`, `exit`) still cancel the pending confirmation without any deletion.
- **Inferred requests.** A semantic undo request still follows the delayed, control-confirmed path.
- **Failed delivery.** The delayed binding is `presentedAt` only after the controls are delivered. Without delivery, controls cannot authorize a deletion.

Implementation: `src/domain/value-objects/financial-control-callback.ts`, `src/application/use-cases/expense/UndoLastExpense.ts` (`provenance: 'typed_control'` and `authorization.kind`), `src/application/use-cases/expense/PresentUndoConfirmation.ts`, `src/application/services/present-saved-expense.ts`, `src/infrastructure/adapters/telegram/TelegramFinancialControlPresenter.ts` and the undo handlers in `src/interfaces/workers/message.worker.ts`.

Decision record: [ADR 2026-12-08](../adr/2026-12-08-bind-undo-and-retry-controls.md). Retry controls are described in [review action controls](./review-action-controls.md#save-retry-controls-2026-12-08).

## Save-retry controls (2026-12-08)

A failed save on Telegram presents `Reintentar` and `Reconfigurar` controls (`rt1:r|g:<operationId>:<revision>`) bound to the failed-save authorization. A valid `Reintentar` executes exactly one retry and cannot be repeated; `Reconfigurar` starts settings and leaves the failed state. On Telegram, written `reintentar`, `reconfigurar` or any other reply never retries: it resends the controls of the current presented authorization without changing state, revision or deadline. An authorization that was never delivered is re-presented under a new revision with the same deadline. WhatsApp keeps its written retry contract. Expired or stale controls have no effect.
