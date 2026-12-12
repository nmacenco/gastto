# Contextual undo and retry controls

## Goal

Migrate the Telegram undo and save-retry controls to application-issued buttons so that written `deshacer`, `sí`, and `reintentar` requests can no longer authorize a deletion or a provider replay. Deliver in two vertical slices: undo first, then retry, preserving the one-message immediate-undo window, the five-minute confirmation window, and the single-retry limit.

## Context

### Approval and baseline

- On 2026-12-08 the owner selected master phase 7 item "Migrate remaining undo/retry controls" with **two implementation phases** (intermediate granularity). This document is the planning deliverable. Its approval does not authorize implementation, staging, commits, deployment or rollout.
- The master roadmap requires the [phase 2a contract](../2026_11_28-contextual_conversation_master/2026_11_28-contextual_conversation_master-plan.md#2a-shared-routing-and-explicit-action-controls) for each migrated flow: natural text through the router, typed controls, failed-delivery and outage recovery, and removal of temporary written bypasses.
- Source baseline: `08f0613` on `feat/contextual-help`. Recheck `git status` before implementation and preserve every staged and unstaged change.

### Observed current behavior (source evidence, not live trial evidence)

- Immediate undo: a successful save stores `immediateUndoExpenseId` in the `IDLE` payload. The next inbound message consumes it; `deshacer` before that deletes immediately through `UndoLastExpenseUseCase`. The worker strips the grant before ordinary routing, except for undo messages ([message.worker.ts](../../../src/interfaces/workers/message.worker.ts), around lines 402 and 1931).
- Delayed undo: `deshacer` after the window enters `EXPENSE_UNDO_CONFIRMING` through `PresentUndoConfirmation`, which persists a binding before sending a text prompt. The prompt asks for written confirmation. `sí` is accepted only when its channel timestamp is later than `presentedAt` ([PresentUndoConfirmation](../../../src/application/use-cases/expense/PresentUndoConfirmation.ts), [undo payload](../../../src/domain/value-objects/expense-undo-payload.ts)).
- Retry: after a failed save the state is `EXPENSE_SAVING_RETRY`. Written `reintentar` runs the single retry only when the binding has `presentedAt`. Otherwise the worker re-presents the authorization and sends the network-failure copy. Written `reconfigurar` starts settings reconfiguration ([handleExpenseSavingRetry](../../../src/interfaces/workers/message.worker.ts), [RetryExpenseSaveUseCase](../../../src/application/use-cases/expense/RetryExpenseSaveUseCase.ts), [retry payload](../../../src/domain/value-objects/expense-save-retry-payload.ts)).
- Lexical routing: [deterministic-routing.ts](../../../src/application/services/semantic-router/deterministic-routing.ts) maps `isUndoIntent`, `isConfirmIntent` in `EXPENSE_UNDO_CONFIRMING`, and exact `reintentar`/`reconfigurar` in `EXPENSE_SAVING_RETRY` to sensitive commands before semantic interpretation. This is the bypass the target contract removes for migrated scopes.
- Capabilities: [control-capabilities.ts](../../../src/application/services/semantic-router/control-capabilities.ts) grants `undo_last_expense` in `IDLE`, `request_save_retry` and `request_reconfiguration` in `EXPENSE_SAVING_RETRY`, and nothing in `EXPENSE_UNDO_CONFIRMING`.
- Existing button pattern: review callbacks `er1:<c|e|x>:<operationId>:<revision-base36>` ([expense-review-callback.ts](../../../src/domain/value-objects/expense-review-callback.ts)) and the [inline keyboard port](../../../src/application/ports/output/inline-keyboard.port.ts). Telegram limits `callback_data` to 64 bytes.

### Reusable components

- `advanceExpenseReviewBinding` and `FinancialActionBinding` for operation, revision and `presentedAt`.
- `UndoLastExpenseUseCase` claim, account-work fence, historical-configuration and `outcome_unknown` logic (unchanged).
- `RetryExpenseSaveUseCase` single-attempt execution and claim handling (unchanged).
- `PresentUndoConfirmation` and `representRetryAuthorization` for the persist-before-send and set-`presentedAt`-after-success sequence.
- The `er1` presenter and callback parser as the reference for opaque callback data.

### Normative references

- [Undo last expense](../../../docs/features/undo-last-expense.md), [expense confirmation](../../../docs/features/expense-confirmation.md), [review action controls](../../../docs/features/review-action-controls.md), [incoming message routing](../../../docs/features/incoming-message-routing.md).
- [ADR-023](../../../docs/adr/ADR-023-constrained-llm-semantic-router.md) and the [explicit review controls ADR](../../../docs/adr/2026-12-02-require-explicit-review-controls.md). A follow-up ADR is required in phase 1 before the authorization contract changes.
- [Quality policy](../../../docs/engineering/quality-rules.md), [testing guidelines](../../../docs/testing/guidelines.md), [plan conventions](../../../docs/plans/plan-conventions.md).

### Scope decisions

- Telegram only. WhatsApp and unmarked legacy states keep their written grammar as documented temporary compatibility. Account replacement, onboarding and catalog editors remain separate phase 7 items.
- Undo: the typed `Deshacer` control appears only with a current immediate grant. Delayed undo presents typed confirm and cancel controls. Written confirmation becomes guidance that points to the current control.
- Retry: typed `Reintentar` and `Reconfigurar` controls appear on the failure message bound to the current retry binding. Written `reintentar` becomes guidance. The single-retry limit does not change.
- Inferred undo from the router still follows the delayed path only. An inferred request never deletes in the request turn.
- No new persistence tables are expected. Bindings remain in the existing state payloads.
- The formal `/cancelar` escape may cancel a pending undo confirmation or a retry authorization. It never deletes, never retries, and respects any financial claim.
- `reconfigurar` is not a financial effect, but it still requires a current control because it leaves the failed-save state.

### Open implementation questions (to resolve in phase 1 and record in the ADR)

1. A button tap is an inbound message. The worker clears the immediate-undo grant on any non-undo inbound message, so the typed `Deshacer` callback must be classified as the undo action before that consumption step.
2. Callback references must map to the application binding server-side, not carry the expense ID or raw binding in `callback_data`, to fit the 64-byte limit and avoid exposing identifiers.
3. Whether a superseded delayed-undo prompt should be edited or left in place with a stale-control response. The default is to leave the message and answer with the current-control guidance.

## Phases

### Phase 1: Undo controls with current typed buttons

**Description:** After a save, the confirmation message offers a `Deshacer` button valid only while the immediate grant is current. A delayed undo prompt offers `Eliminar último` and `Cancelar` bound to the current binding and expiry. Written `deshacer`, `sí` and `cancelar` in migrated Telegram `EXPENSE_UNDO_CONFIRMING` and `IDLE` scopes route through the semantic router and can only offer or point to a control. Valid clicks reach the handler with zero router calls. Stale, expired, duplicated or failed-delivery controls have no effect.

#### Public contracts

1. Callback data `ud1:<d|e|c>:<opaqueReference>` where `d` is immediate undo, `e` confirms the delayed deletion, and `c` cancels. `opaqueReference` resolves server-side to the grant or binding. Parsing rejects any other shape.
2. Telegram presenter method `presentUndoControls(chatId, text, controls)` returning `SendResult`. Only a successful send followed by a guarded write sets `presentedAt`.
3. `UndoLastExpenseUseCase` input gains `authorization: 'typed_control' | 'semantic_request' | 'deterministic_command'`. Outcomes are unchanged, except an additional `control_superseded` status if a stale control is rejected.
4. Copies: undo confirmation with buttons (replaces the written `sí` instruction), a guidance reply for written `sí` and `deshacer` in migrated scope, and the `/cancelar` confirmation text.
5. Control capabilities: `EXPENSE_UNDO_CONFIRMING` grants `confirm_undo` and `cancel_undo` as typed-control guidance only. `IDLE` keeps `undo_last_expense` as an inferred request that still needs the delayed path.
6. Formal escape: exact `/cancelar` in `EXPENSE_UNDO_CONFIRMING` returns the state to `IDLE` without deletion. Arguments, prefixes and `@bot` suffixes are rejected.

#### Requirement, boundary and acceptance mapping

| Requirement | Implementation boundary | Acceptance evidence | Policy IDs |
| --- | --- | --- | --- |
| Typed controls never authorize through text | Deterministic routing, control capabilities, worker undo branch | Written `sí`, `deshacer` and `cancelar` in migrated scope reach the router and cannot delete; unit tests with zero router calls for valid clicks | AUTH-01, CONTRACT-01, ARCH-02 |
| Immediate grant survives only its intended message | Immediate-undo consumption ordering in the worker | A click on `Deshacer` deletes exactly the granted expense once; any other message clears the grant; the existing one-message rule is unchanged | STATE-01, EFFECT-02, TEST-01 |
| Stale, repeated and failed controls have no effect | Callback resolution, binding revision, `presentedAt` guard | Old revision, expired window, repeated click, replaced latest expense and failed send each produce no provider call | AUTH-01, STATE-02, EFFECT-01 |
| Claims, fences and historical files preserved | Unchanged `UndoLastExpenseUseCase` execution | Existing financial-action-context integration cases pass without modification; `outcome_unknown` still blocks replay | EFFECT-02, ROLL-01 |

#### To-do

- [x] Write the follow-up ADR that supersedes the written-confirmation contract for migrated undo scopes, and update the [undo feature](../../../docs/features/undo-last-expense.md), [review action controls](../../../docs/features/review-action-controls.md) and their indexes. Done: [ADR 2026-12-08](../../../docs/adr/2026-12-08-bind-undo-and-retry-controls.md) indexed in `docs/adr/README.md`.
- [x] Resolve the callback classification and consumption ordering in the worker, and record the decision in the ADR. Typed undo callbacks are dispatched before review, choice and grant-consumption steps; the ADR records this.
- [x] Implement callback parsing, the server-side reference resolver and the Telegram undo presenter with the existing `SendResult` contract. Deviation: there is no separate resolver table. The immediate control carries the expense UUID and is validated against the persisted grant; delayed controls carry the binding operation and revision and are validated against the persisted binding.
- [ ] Route migrated written undo, confirm and cancel requests through the semantic router with guidance-only capabilities; keep legacy grammar for WhatsApp and unmigrated scopes. Deviation: Telegram written replies in `EXPENSE_UNDO_CONFIRMING` and review return deterministic guidance without a router call, because no action is permitted there. Written `deshacer` in IDLE reaches the deterministic delayed-offer path, which only offers a control. WhatsApp keeps its legacy text path. Re-evaluate in the master closure audit.
- [x] Implement exact `/cancelar` for `EXPENSE_UNDO_CONFIRMING` with claim and lease checks. Deviation: the existing exact cancel words (`cancelar`, `salir`, `cancel`, `exit`) are the formal escape; `/cancelar` itself is not in that list. Financial claims are checked before routing.
- [x] Add unit tests for callback parsing, stale/expired/duplicate controls, failed send and claim ownership; add worker tests asserting zero router calls on valid clicks. Zero-router is asserted by the `typed_callback` deterministic decision path; the observe wrapper still runs.
- [ ] Extend the PostgreSQL/Redis integration suite for single deletion through the button, cancel without deletion, and replacement of the latest expense. Not done as new PostgreSQL cases: the in-memory e2e lifecycle covers the typed immediate control, read-failure recovery and claim outcomes; the existing PostgreSQL financial-action suite passed unchanged.
- [ ] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### Phase 2: Save-retry controls with current typed buttons

**Description:** The failed-save message offers `Reintentar` and `Reconfigurar` bound to the current retry binding. The retry still executes once. Written `reintentar` and `reconfigurar` become guidance in migrated Telegram scope. A failed presentation or send cannot authorize a retry, and an effect is never replayed automatically.

#### Public contracts

1. Callback data `rt1:<r|g>:<opaqueReference>` where `r` is retry and `g` is reconfigure. Same parsing and server-side resolution rules as phase 1.
2. Telegram presenter method `presentRetryControls(chatId, text, controls)` returning `SendResult`.
3. `RetryExpenseSaveUseCase` execution is unchanged. The input gains an `authorization` discriminator (`typed_control` only for migrated scope).
4. Copies: the failure message with buttons, and guidance for written `reintentar` and `reconfigurar` in migrated scope. The `outcome_unknown` copy keeps directing the user to an administrator.
5. Control capabilities: `EXPENSE_SAVING_RETRY` changes `request_save_retry` to guidance-only in migrated scope.
6. Formal escape: exact `/cancelar` in `EXPENSE_SAVING_RETRY` discards the retry authorization to `IDLE`. It never retries and respects any `outcome_unknown` claim.

#### Requirement, boundary and acceptance mapping

| Requirement | Implementation boundary | Acceptance evidence | Policy IDs |
| --- | --- | --- | --- |
| Single retry preserved | `RetryExpenseSaveUseCase`, retry payload attempt count | A valid click executes exactly one `save`; a second click is rejected as stale; `attemptCount` never exceeds the current limit | EFFECT-02, STATE-02 |
| Written retry cannot replay | Deterministic routing and capabilities | Written `reintentar` in migrated scope yields guidance and no `save` call, verified in worker and integration tests | AUTH-01, CONTRACT-01 |
| Failed presentation blocks authority | `representRetryAuthorization` with success-only `presentedAt` | Failed or uncertain send leaves `presentedAt` null; a later click re-presents instead of retrying | EFFECT-01, ERROR-01 |
| Outage recovery | Exact escape and typed controls independent of router availability | With the router disabled or failing, valid callbacks and exact `/cancelar` work; no written financial fallback | ROLL-01, TEST-02 |

#### To-do

- [ ] Record the retry-control decision in a follow-up ADR section and update the [expense confirmation](../../../docs/features/expense-confirmation.md) and [review action controls](../../../docs/features/review-action-controls.md) documents.
- [ ] Implement the retry callback format, the server-side reference resolver and the Telegram retry presenter.
- [ ] Change written `reintentar` and `reconfigurar` in migrated scope to guidance, keeping legacy grammar for WhatsApp and unmigrated scopes.
- [ ] Implement exact `/cancelar` for `EXPENSE_SAVING_RETRY` without a retry.
- [x] Add unit tests for single-retry enforcement, failed-send re-presentation and stale or repeated clicks; add worker tests asserting zero router calls on valid clicks. Covered by retry use-case, worker, presenter and parser specs.
- [ ] Extend the PostgreSQL/Redis integration suite for one retry through the button, failure to `outcome_unknown` without replay, and cancellation without a save. Not done as new PostgreSQL cases; the e2e lifecycle drives the typed retry through the real use case with in-memory boundaries.
- [ ] Run a Spanish manual script in Telegram: undo immediately after a save, delayed undo with `Eliminar último`, stale undo button after a new save, failed retry, and `/cancelar` with the router unavailable. Record observed results in the feature documents. Pending: no live Telegram or provider trial was run by the agent.
- [ ] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

## Next step

Execution record (2026-12-08): both phases implemented under the owner's full-plan instruction. Automated checks are recorded above. Remaining gates: the Spanish Telegram script, PostgreSQL cases for the new controls, a live provider trial for the router-facing text, and owner review before any commit or rollout.

Incident record (2026-12-12): enabling the router in the default `EXPENSE_CORRECTING` substep (commit `091bdb3`) preempted written corrections.
- That substep's policy has no correction action, so the model returned `request_clarification`, and the worker re-sent "¿Qué querés corregir?" instead of applying the correction.
- Fixed in the [contextual onboarding controls plan](../2026_12_12-contextual_onboarding_controls/2026_12_12-contextual_onboarding_controls-plan.md), phase 1: clarifications other than `stale_context` in that substep fall through to the deterministic correction handler (`deferred_to_deterministic`).
- Temporary mitigation before deploy: remove `EXPENSE_CORRECTING` from `SEMANTIC_ROUTER_STATE_MODES`. This also disables routing for category choice.
