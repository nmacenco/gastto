# Feature: Conversation State Management

## Purpose

Persist and manage the finite-state machine (FSM) that governs each user's conversational flow. The FSM determines how the system responds to incoming messages based on the user's current context — whether they are onboarding, entering an expense, reviewing a draft, or idle. Persisting state in PostgreSQL (not in memory) guarantees that multi-turn conversations survive process restarts and can be audited.

## Behavior (Implemented)

- Approved Telegram chats may cancel an active flow despite a missing Google credential. The ordinary guarded cancellation path protects financial claims and cleans up an OAuth nonce after a committed exit. Pending OAuth can renew its link through the valid `ONBOARDING_DRIVE` self-transition; other active flows are not reset implicitly.
- A confirmed retry save finalizes its financial claim before queue advancement. The retry authorization is consumed by the successful save, and the next queued expense inherits the incremented batch count and immediate-undo expense reference. A downstream presentation failure cannot turn the confirmed save into a second append attempt.

- `ONBOARDING_CATEGORIES` and `SETTINGS_CATEGORIES` now carry a payment-review stage after category review. Legacy payloads without a stage enter category review first. Final database commits validate the reviewed stage and revision before clearing the conversation.
- In `ONBOARDING_CATEGORIES`, exact `confirmar` confirms either the category proposal or the final payment proposal. Payment editing stays in the same state until final commit succeeds; only then does the conversation reach `IDLE`. This onboarding-specific command does not expand expense confirmation intent.
- Payment resolution during `EXPENSE_REVIEW` updates the catalog and review in one transaction, advances the binding, and updates the handler's in-memory observed state before the summary is presented again.

- Each user has exactly one row in `conversation_states`, referenced by `user_id` with `ON DELETE CASCADE`.
- The FSM defines **21 states** and valid transitions between them (see ADR-003, ADR-017, and [chat spreadsheet settings](./chat-spreadsheet-settings.md)).
- State transitions are atomic compare-and-swap writes over user ID, decimal-string `revision`, observed state, and database-time expiry. Each successful mutation increments the `BIGINT` revision, including self-transitions.
- `TransitionConversationState` requires an explicit observed precondition unless a shared async execution context owns the latest committed snapshot. Nested use cases reuse that context; it is invalidated if lease renewal fails.
- Per-user Redis leases are renewed every 30 seconds with token-safe comparison. Timeout, OAuth callback/reminder, recovery, onboarding, and message-processing entries share this ownership boundary.
- `HandleStartCommand` ensures every new user has a valid conversation state. If missing, it creates `IDLE`.
- An explicit `cancelar`, `salir`, `cancel`, or `exit` command leaves any cancellable flow through a revision-guarded transition to `IDLE`, clearing the payload and expiry before sending the response. Onboarding OAuth and matching mapping-correction state, and settings OAuth nonce/reminder, are cleaned only after that transition commits. `no` remains a contextual answer, including mapping rejection, rather than a global escape.
- Cancellation inventory: `IDLE` has no active flow; all seven `ONBOARDING_*` states and all six `SETTINGS_*` states use `CancelConversationFlow`; `EXPENSE_RECEIVING`, `EXPENSE_CLARIFYING`, `EXPENSE_REVIEW`, and `EXPENSE_CORRECTING` retain expense cancellation and FIFO advancement; `EXPENSE_SAVING_RETRY`, `EXPENSE_SAVING`, and `EXPENSE_UNDO_CONFIRMING` use guarded non-draft cancellation. A valid `executionClaim` in any state blocks clearing and receives bounded manual-resolution guidance. Review callbacks remain bound to the presented expense review.
- From `IDLE`, `empezar` starts onboarding when no completed destination exists. An expense-like message with a missing or incomplete destination moves to `ONBOARDING_START` and asks the user to finish setup instead of interpreting or saving the expense. A completed destination continues to use `configuración` for changes.
- `TransitionConversationState` validates transitions against `FSM_TRANSITIONS`. Invalid transitions throw `InvalidStateTransitionError`.
- `GetConversationState` reads the current state for a user, returning `null` only if the user has never interacted with the system.
- A terminal spreadsheet `AUTH_ERROR` while saving transitions directly from `EXPENSE_SAVING` to `ONBOARDING_START` with `promptShown: true`. The next contextual `empezar` message starts the existing Google OAuth flow without replaying the failed expense.
- Category confirmation and category modification recover from missing spreadsheet configuration by transitioning from `ONBOARDING_CATEGORIES` to `ONBOARDING_START` with `promptShown: true`, preserving strict transition validation while reconnecting the user contextually.
- Category confirmation always finalizes the persisted conversation as `IDLE` with `statePayload` and `expiresAt` cleared before sending completion copy. If categories were confirmed previously, only the redundant confirmation-timestamp write is skipped; user activation and the FSM transition are repeated idempotently.
- **Initial extraction/date recovery:** typed LLM failures (except cancellation) and explicit date-validation failures reset only the owned `EXPENSE_RECEIVING` revision for an initial, non-queued attempt. Recovery uses the observed revision and database-time unexpired precondition when applicable, and clears payload/expiry before messaging. A fresh read must still match the committed IDLE revision before the worker emits resend guidance. Stale ownership, lease loss, newer revisions, and financial claims suppress false recovery notices. Persistence failures propagate; clarification, correction, replacement, and queued interpretation retain their work. See [expense review](./expense-summary-review.md#initial-extraction-failures).
- **Session timeout:** `conversation_states.expires_at` stores an absolute expiration timestamp. `HandleExpiredSessions` (run by a periodic worker) finds all expired states via the partial index `idx_conversation_states_expires`, transitions them back to `IDLE`, and notifies the user via their messaging identities with the copy: `"Tu sesion expiro. Queres continuar o empezar de nuevo?"`.
- Every onboarding state (`ONBOARDING_START`, `ONBOARDING_DRIVE`, `ONBOARDING_FILE`, `ONBOARDING_SHEET`, `ONBOARDING_VALIDATING_ACCESS`, `ONBOARDING_MAPPING`, and `ONBOARDING_CATEGORIES`) explicitly permits that timeout transition to `IDLE`; the generic handler clears `statePayload` and `expiresAt` through the strict validator before notifying the user.
- **Corrupted-state recovery:** `RecoverCorruptedState` resets only the exact invalid state/revision it observed. If another writer already advanced the row, recovery has no effect and records no false recovery audit.
- Undo preparation failures release only the matching claim when no remote effect started and persistence is available. Failure-audit writes occur after cleanup; cleanup failure or stale ownership cannot produce a false recovery message. Uncertain effects remain protected and the user is directed to administrator assistance. See [undo recovery](./undo-last-expense.md#recovery-before-deletion).
- Save, retry, and undo reserve `state_payload.executionClaim` before starting a spreadsheet effect. Only the matching claim can finalize; unknown outcomes remain claimed for manual investigation and are not automatically replayed.
- Timeout reminders/cancellations are sent only after the expired snapshot transition commits. Queue advancement removes only the exact item used to create the committed successor.
- Clean Architecture boundary is enforced: HTTP routes and BullMQ workers delegate to use cases; use cases own the FSM logic and call repository ports. No infrastructure adapter is accessed directly from the interface layer.

## Behavior (TODO)

- Full onboarding FSM transitions: the current `/start` implementation creates `IDLE` directly. The complete onboarding chain (`ONBOARDING_START` → `ONBOARDING_DRIVE` → `ONBOARDING_FILE` → `ONBOARDING_SHEET` → `ONBOARDING_MAPPING` → `ONBOARDING_CATEGORIES` → `IDLE`) is pending a dedicated onboarding HU.
- TODO: Implement onboarding transition use cases and update `HandleStartCommand` to create `ONBOARDING_START` when the user has no linked spreadsheet.

## API / Interface

This feature is not exposed via public HTTP endpoints. It is driven internally by use cases consumed by webhook routes and background workers.

### Use Cases (Application Layer)

| Use Case                      | Input                                                      | Output                         | Responsibility                                                                                                 |
| ----------------------------- | ---------------------------------------------------------- | ------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `HandleStartCommand`          | `{ userId, chatId, username? }`                            | `{ replyText }`                | Send welcome message and ensure an `IDLE` state exists.                                                        |
| `GetConversationState`        | `{ userId }`                                               | `ConversationState \| null`    | Read current state from the repository.                                                                        |
| `TransitionConversationState` | `{ userId, targetState, payload?, expiresAt?, expected? }` | `{ status: 'updated', state }` | Validate and execute a CAS transition. `expected` may be omitted only inside an owned async execution context. |
| `RecoverCorruptedState`       | `{ userId, observedState, observedRevision }`              | `{ message, recovered }`       | Reset only the exact corrupted snapshot to `IDLE`.                                                             |
| `HandleExpiredSessions`       | —                                                          | `void`                         | Find expired states, transition to `IDLE`, notify users.                                                       |

### Ports (Domain / Application)

- `IConversationStateRepository` — `findByUserId`, `create`, `transition`, `findExpired`.
- `IUserRepository.findMessagingIdentitiesByUserId` — resolves channels for timeout notifications.
- `IOperationLogRepository.create` — persists anomaly logs.
- `IChatMessenger.sendWelcome` — sent during `/start`.
- `MessagingOutputPort.sendMessage` — sent during session timeout recovery.

## Data Model

Primary table: `conversation_states` (1:1 with `users`).

| Column          | Type          | Constraints                        | Description                              |
| --------------- | ------------- | ---------------------------------- | ---------------------------------------- |
| `user_id`       | `UUID`        | PK, FK → `users(user_id)`, CASCADE | Owner of the state.                      |
| `current_state` | `TEXT`        | NOT NULL, default `'IDLE'`, CHECK  | One of 17 FSM states.                    |
| `revision`      | `BIGINT`      | NOT NULL, default `0`              | Monotonic CAS token serialized as text.  |
| `state_payload` | `JSONB`       | NULL                               | Contextual data for the active flow.     |
| `entered_at`    | `TIMESTAMPTZ` | NOT NULL, default `now()`          | When the current state was entered.      |
| `expires_at`    | `TIMESTAMPTZ` | NULL                               | Absolute timeout; NULL means no timeout. |
| `updated_at`    | `TIMESTAMPTZ` | NOT NULL, default `now()`          | Last mutation timestamp.                 |

**Indexes**

- `idx_conversation_states_current` on `current_state` — operational lookups and monitoring.
- `idx_conversation_states_expires` on `expires_at` where `expires_at IS NOT NULL` — cleanup job for expired sessions.

See `docs/architecture/data-model.md` for the full schema, foreign keys, and related audit table `operation_logs`.

## FSM Reference

| State                          | Description                                                     | Valid Transitions                                                              |
| ------------------------------ | --------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `IDLE`                         | No active flow                                                  | `SETTINGS_MENU`, `ONBOARDING_START`, `EXPENSE_RECEIVING`                       |
| `SETTINGS_MENU`                | Chat spreadsheet settings with an inactivity deadline           | `SETTINGS_MENU`, `SETTINGS_OAUTH`, `IDLE`                                      |
| `SETTINGS_OAUTH`               | Voluntary Google reauthorization with a fixed deadline          | `SETTINGS_OAUTH`, `IDLE`                                                       |
| `ONBOARDING_START`             | First contact, no spreadsheet linked                            | `ONBOARDING_START`, `ONBOARDING_DRIVE`, `IDLE`                                 |
| `ONBOARDING_DRIVE`             | Waiting for OAuth connection                                    | `ONBOARDING_DRIVE`, `ONBOARDING_FILE`, `IDLE`                                  |
| `ONBOARDING_FILE`              | Waiting for file selection                                      | `ONBOARDING_FILE`, `ONBOARDING_SHEET`, `ONBOARDING_START`, `IDLE`              |
| `ONBOARDING_SHEET`             | Waiting for sheet selection                                     | `ONBOARDING_SHEET`, `ONBOARDING_VALIDATING_ACCESS`, `ONBOARDING_START`, `IDLE` |
| `ONBOARDING_VALIDATING_ACCESS` | Validating spreadsheet access                                   | `ONBOARDING_MAPPING`, `ONBOARDING_SHEET`, `ONBOARDING_START`, `IDLE`           |
| `ONBOARDING_MAPPING`           | Waiting for column mapping confirmation                         | `ONBOARDING_MAPPING`, `ONBOARDING_CATEGORIES`, `ONBOARDING_START`, `IDLE`      |
| `ONBOARDING_CATEGORIES`        | Waiting for category confirmation                               | `IDLE`, `ONBOARDING_CATEGORIES`, `ONBOARDING_START`                            |
| `EXPENSE_RECEIVING`            | Message received, NLP processing                                | `EXPENSE_CLARIFYING`, `EXPENSE_REVIEW`, `IDLE`                                 |
| `EXPENSE_CLARIFYING`           | Waiting for user clarification                                  | `EXPENSE_REVIEW`, `IDLE`                                                       |
| `EXPENSE_REVIEW`               | Summary sent, awaiting confirmation                             | `EXPENSE_SAVING`, `EXPENSE_CORRECTING`, `IDLE`                                 |
| `EXPENSE_CORRECTING`           | Applying user correction                                        | `EXPENSE_REVIEW`, `IDLE`                                                       |
| `EXPENSE_SAVING`               | Writing to spreadsheet or retaining an unresolved save claim    | `EXPENSE_SAVING`, `IDLE`, `EXPENSE_SAVING_RETRY`, `ONBOARDING_START`           |
| `EXPENSE_SAVING_RETRY`         | Retry failed save (TTL: 10 min)                                 | `EXPENSE_SAVING_RETRY`, `IDLE`, `ONBOARDING_VALIDATING_ACCESS`                 |
| `EXPENSE_UNDO_CONFIRMING`      | Waiting for a bound delayed-undo confirmation (five-minute TTL) | `EXPENSE_UNDO_CONFIRMING`, `IDLE`                                              |

## Tests

- [x] `ConversationState.integration.spec.ts` — 5 Gherkin scenarios against a real PostgreSQL database:
  1. New user initialization via `/start` creates `IDLE` state.
  2. Valid transition to `EXPENSE_RECEIVING` with payload and expiration is persisted and readable.
  3. Session survives a simulated application restart (new DB connection).
  4. Corrupted state recovery logs `CORRUPTED_STATE` anomaly and resets to `IDLE`.
  5. Expired session transitions to `IDLE` and sends the timeout prompt.

## Related User Stories

- `docs/user-stories/01-mvp/00-Infraestructura conversacional MVP/HU-0.04-manage-conversation-state-per-user/HU-0.04 — Manage Conversation State per User.md`

## Notes

- The `operation_logs` table captures anomalies via `RecoverCorruptedState` with `operation = 'STATE_CORRUPTED'` and `error_type = 'CORRUPTED_STATE'`. This links the conversational FSM to the audit trail.
- `HandleExpiredSessions` iterates over all expired states and processes each user independently; a per-user failure is caught and logged without aborting the batch.
- [`expense-cancellation.md`](./expense-cancellation.md) defines global cancellation for active expense states. It clears `statePayload` and `expiresAt` when returning to `IDLE`.
- [`undo-last-expense.md`](./undo-last-expense.md) defines one-message immediate undo eligibility and the confirmation-safe `EXPENSE_UNDO_CONFIRMING` state.
- Redis is used only for identity caching (ADR-008) and BullMQ broker (ADR-005). The conversation state itself is never stored in Redis.
- When an `EXPENSE_REVIEW` has pending rows in `expense_queue`, the first expiry keeps the review active for one further timeout and includes the pending count in its reminder. The second expiry removes only the active draft, then advances the oldest queued expense through the normal interpretation and review flow.
- `EXPENSE_REVIEW` payloads bind authorization to an opaque operation ID, a review revision, and a nullable successful-presentation timestamp. Corrections, zero/high-amount stage changes, grace reminders, replacements, and safe re-presentations invalidate older evidence by advancing the binding.
- Enabled semantic actions are available in the delivered expense states, `ONBOARDING_FILE/default`, and `ONBOARDING_SHEET/default|idk` for revision-bound displayed-option selection. Phase 2 additionally enables natural cancellation in the four active expense-draft states and inferred undo in `IDLE`. Each control dispatcher revalidates revision, state, substep, expiry, execution ownership, and the state-specific payload before one typed path. Exact cancellation/undo commands, callbacks, numeric selection, file search, direct URLs, sheet IDK/header descriptions, single-sheet auto-selection, empty-sheet confirmation, undo confirmation, and retry remain deterministic.
- PostgreSQL/Redis integration covers stale revision while routing/extraction is pending, renewable-lease loss, lock contention, duplicate webhook delivery, active clarification/review rollback, queue advancement, and corrected-binding replacement without a state or queue migration.
- Clarification completion and replacement preserve `queueRegisteredCount`; successful review correction spreads the same review payload metadata; save increments it before FIFO advancement, while cancellation advances without incrementing it.
- `EXPENSE_UNDO_CONFIRMING` and `EXPENSE_SAVING_RETRY` use the same strict operation ID/revision/presentation shape as a separate action binding. Their self-transitions persist successful delivery or safe legacy re-presentation; only a later channel timestamp can be consumed into the matching financial claim.
- Natural undo never consumes `IDLE.immediateUndoExpenseId`: it creates a new five-minute, initially unpresented undo binding and sets `presentedAt` only after delivery succeeds. A failed or raced delivery remains unbound and cannot authorize deletion.
- Natural retry preserves the exact `EXPENSE_SAVING_RETRY` row and binding until a later exact command. Semantic reconfiguration supplies the captured revision/state/expiry precondition to the existing transition. Off/shadow rollback therefore leaves active review, retry, undo-confirming, queue, expiry, and financial-claim data usable by deterministic handlers without payload rewrites.
- Expiry is checked during action resolution, not only by the periodic sweep. An expired action cannot revive the review; the first-expiry path creates a new binding and the second expiry clears only the matching active draft.
- All queue-aware user feedback is emitted in Spanish, including capacity rejection, pending-count notices, unrelated-reply reminders, expiration advances, and final batch summaries. Count-aware copies use singular and plural forms as appropriate.
- The timeout prompt copy (`"Tu sesion expiro. Queres continuar o empezar de nuevo?"`) is owned by the Application layer (`HandleExpiredSessions`), not by the Telegram adapter.

## Recovery guidance (2026-11-15)

Recovery presentation uses the effective persisted state and existing financial-claim guard. Expired/unknown states do not advertise cancellation; `IDLE` receives no cancellation suffix. This presentation contract adds no state or transition and does not clear claims.

## Onboarding prerequisite recovery (2026-11-24)

`ONBOARDING_CATEGORIES` can transition to `ONBOARDING_MAPPING` when the category column is missing or captured destination/mapping context is inconsistent. Recovery persists only the active destination and header context, then asks for `revisar` or cancellation. The next mapping message generates a new proposal; the previous category/payment draft cannot be accepted. Missing configuration retains the existing `ONBOARDING_START` reconnection transition. Recovery writes use the observed revision and expiry preconditions, so stale or expired execution cannot overwrite a newer draft or announce recovery after a failed transition.

## Category presentation revisions (2026-11-24)

Category detection, editing and re-presentation perform two guarded writes: a new unpresented proposal before sending, then presentation evidence only after adapter-reported success, using the saved draft revision. The observed expiry is retained for both writes. A stale or expired evidence write leaves no eligible marker on the newer state. Confirmation checks the category proposal and context; a legacy/unpresented proposal consumes the reply only to recover or re-present, then waits. Category acceptance evidence survives payment editing until the atomic final commit. Cancellation clears this metadata with the rest of the payload.

## Delivered category and child choice snapshots (2026-12-05)

[Natural option selection](./natural-option-selection.md) adds optional strict presentation metadata and a configuration-version digest to the existing category/child-choice JSONB. Child presentations bind the exact active parent ID/name and reviewed parent, with pages restricted to that parent. Explicit refresh may adopt a changed child baseline but cannot adopt a renamed, removed or inactive parent. Persist an unpresented page before sending, then mark the exact successfully delivered page under its saved row revision. Presentation revision is distinct from row revision; marking delivery cannot invalidate that same reference. Navigation/re-presentation issues a fresh reference while retaining the original review deadline. Missing/malformed presentation preserves the recoverable base choice but grants no selection authority. Old callbacks preserve valid current controls. Text/callback selection converges on one guarded existing-option commit and returns an advanced unpresented review binding; failed subsequent summary delivery recovers that persisted review without replaying selection. Catalog confirmation remains independently scoped, and financial claims cannot be cleared by choice recovery/cancellation.


## Multi-turn correction continuation (2026-12-05)

Strict optional `pendingHierarchy` preserves requested-child intent in parent choices. A unique exact active child resolves under the selected parent; otherwise one transaction advances to a fresh child choice with the root original and validated proposed review. No intermediate parent-only review is exposed. Malformed present intent cannot be silently dropped: recovery preserves it and offers guarded root-back/cancel controls. Originating unresolved corrections increment the count once; continuation/presentation retain the count, original expiry and FIFO progress. Legacy counts are not inferred. See [correction recovery](./expense-correction.md#multi-turn-correction-continuation-2026-12-05).

## Independent catalog consent (2026-12-05)

Telegram confirm uses strict optional catalog-presentation evidence bound to the exact operation/target/configuration/baseline and successful delivery. Persist unpresented before sending and mark only the matching saved revision. Missing/invalid/unseen/expired evidence cannot create. Catalog mutation and child/review successor commit atomically; failed successor delivery recovers persisted work without replaying creation. Old `ec1`/`eca1` controls preserve valid current presentations. Claims, execution ownership and original deadlines remain protected; formal cancellation retains FIFO. See the [payload model](../architecture/data-model.md#independent-catalog-consent-2026-12-05) and [controls](./natural-option-selection.md#independent-catalog-consent-2026-12-05).

## Settings presentations and committed receipts (2026-12-06)

[Settings interaction evidence](./contextual-settings-entry.md#presentation-and-callbacks) lives in existing JSONB. Unpresented evidence is persisted before send and marked only for matching successful delivery. Idle entry has a ten-minute binding validity without a flow; settings keep their current inactivity deadline for informational/recovery turns. The activation transaction checks delivered final consent and live ownership and atomically records an idle receipt. Back adds guarded candidate transitions from mapping to sheet and catalogs to mapping; no new FSM state is introduced.

## File candidate evidence (2026-12-07)

Ordinary Telegram file candidates retain strict version-2 file-change evidence, source fingerprint, discovery list/source and delivered presentation in existing JSONB. Selection and material edits remove prior authority. Guarded back supports `SETTINGS_SHEET -> SETTINGS_FILE -> SETTINGS_MENU` and search-input -> file list, clearing downstream review data. Old unmarked payloads recover before another turn; malformed marked payloads fail closed. Transactional activation returns committed idle state plus the bounded receipt. See [file scope](./contextual-settings-entry.md#file-destination-interaction-2026-12-07); no new state/table/migration is introduced.
