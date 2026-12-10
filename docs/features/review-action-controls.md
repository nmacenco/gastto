# Feature: Explicit review action controls

## Purpose

Let Telegram users ask questions and request controls during normal expense review while keeping save and draft discard under current application-issued buttons.

## Implemented scope

Phase 1 of [master 2a](../../ai/plans/2026_12_01-review_routing_and_explicit_controls/2026_12_01-review_routing_and_explicit_controls-plan.md) migrates normal Telegram `EXPENSE_REVIEW/default`. Null substeps are default. Zero-amount and pending high-amount reviews retain their legacy behavior until phase 2; other states and WhatsApp are not migrated by this feature.

The authorization rule is independent of router enabled/shadow/off/cohort/sample selection. In the migrated scope:

- Conversational text reaches the existing router before intent selection in enabled mode. `sí`, `guardalo`, `cancelar`, `configuración`, undo-looking text and payment commands cannot create a pre-router bypass.
- `request_review_controls` has exactly one `intent`: `confirm`, `cancel` or `show`. A confirm/cancel request points to an already presented current control; a show request re-presents under current application validation. No request can save or discard.
- Reversible expense/payment correction and new-expense queue admission retain their existing validated application paths. A question mixed with an action needs clarification. Catalog creation still needs its separate exact consent; no proposal grants it.
- Save requires a matching presented `er1:c` callback and a future deadline. Discard requires matching `er1:x`, or the exact formal escape described below. Old, duplicate, malformed, unbound, expired or replaced controls cannot execute an effect. Written financial authority is also rejected at application boundaries.
- Rejecting an obsolete or invalid control preserves an already presented current normal review, including its binding, presentation timestamp and deadline. It points back to the current summary rather than replacing its buttons. A review without presented controls can still use guarded re-presentation; explicit `/revisar` recovery supersedes the earlier controls.
- Help and category replies preserve draft, stage, binding, presentation timestamp, expiry and FIFO contents. Existing guarded one-message undo housekeeping can consume only that grant before the snapshot; it does not refresh the financial binding/deadline.
- In shadow/off or during a model outage, text receives bounded guidance. Valid current callbacks still bypass the router. No written save/discard fallback is restored.

### Formal recovery

| Complete input | Scope and effect |
| --- | --- |
| `/revisar` | Current migrated review without a financial claim: re-present the owned review with a fresh binding and unchanged deadline. The response is not financial consent. |
| `/cancelar` | Current migrated cancellable review without a claim: discard only the observed draft through a guarded write and follow normal FIFO continuation. No append, deletion, retry or uncertain-claim cleanup. |

These commands allow outer whitespace and case folding only. Arguments, punctuation, quotes, prefixes and `@bot` suffixes do not inherit formal authority. Identity, access/deletion barriers and current execution ownership precede them; OAuth refresh is unnecessary for these local recovery operations. A save still needs ordinary provider admission. The existing help-only informational exception remains separate from future current-data queries.

Existing `/start` and exact `/eliminar_cuenta` remain protocol/account entries with their existing replay, availability and confirmation barriers; neither confirms a review. Legacy setup/settings/undo/retry vocabulary is retained only in its original non-migrated states. The plan contains the full compatibility inventory and later owners.

### Presentation and execution ownership

The existing callback format is `er1:<c|e|x>:<operationId>:<revision-base36>`. The application persists a new unpresented binding before sending. `ExpenseSummaryPresenter` action methods return `SendResult`; only successful delivery followed by a guarded write for that same revision sets `presentedAt`. A resolved failed send, uncertain result, failed persistence or concurrent correction cannot authorize its controls. An explicit recovery supersedes older controls; it does not extend expiry or reset reminders.

`IUserProcessingLock.isOwned` reads the current Redis token without renewing/releasing it. The processing context checks actual ownership across relevant awaits, mutations and financial handoffs. Lease loss invalidates nested same-user execution and cached proposals. State compare-and-swap, claims, account-work fences, bounded retries and uncertain-provider outcomes retain their existing contracts.

Execution and response delivery stay separate. A failed success notice never replays an append. A committed FIFO successor owns the exact transferred item even if button delivery fails; its unpresented draft remains active for explicit recovery instead of reinterpreting that item as another expense.

## Application interfaces

- `RequestExpenseReviewControls.execute({ userId, externalId, channel, expected, intent, sourceMessageId })` checks messaging identity and a current allowed snapshot. Results distinguish `current_controls`, `presented`, stale/expired/invalid/claimed context, unavailable capability and delivery failure. It has no financial/cancellation ports.
- `GenerateExpenseSummaryUseCase.execute` returns a discriminated presentation outcome rather than assuming delivery from a returned payload.
- `ExpenseReviewAuthorizationEvidence` separates callbacks, legacy text and snapshot-bound reversible draft correction. Draft-correction evidence can never authorize confirm/cancel.
- `CancelExpenseRegistrationUseCase` accepts revision-bound formal evidence only for the exact escape; normal-review semantic/text cancellation is rejected.

Runtime versions are `semantic-contract-v5`, `semantic-policy-v6`, runtime `semantic-router-v8` and isolated evaluator `semantic-openai-v7`. Primary AI provider/model selection and rollout flags are unchanged. Metadata observations distinguish requested controls, dispatch/result and delivery; action resolution records authorization source/outcome. Logs exclude raw messages, financial details, callback tokens and complete payloads.

## Verification and limits

Application tests use real state/context/authorization logic with repository, provider and messaging boundaries controlled. They cover direct text rejection, exact recovery, current/obsolete/duplicate buttons, failed sends, persistence-after-send races, concurrent review changes, live-ownership loss and nested-context invalidation. Worker tests exercise the real projector/resolver for conversational text and zero-model callback dispatch.

The PostgreSQL/Redis expense webhook suite includes current callback confirmation, explicit recovery, queued work/mode compatibility and live Redis-token replacement. On 2026-12-04 all 45 cases passed together with the worker's 310 tests after fixing obsolete-click re-presentation and completing the OAuth lease-loss test's lock double. The regression asserts unchanged persisted state after an old click, then one append through the still-current recovered controls with the router unavailable. Local manual smoke acceptance is user-reported; complete Spanish scripts and release budgets remain separately tracked in the plan.

Corpus v10 / labels v10 adds eleven request-controls scope cases and six Spanish development cases (280 development, 59 held-out). Old labels and held-out examples are preserved, including legacy allowlists without the new capability. Replay tests protocol agreement; there is no new held-out language acceptance or model-accuracy claim for this scope.

## Deferred behavior

- Zero/high-amount review controls and complete phase 2a acceptance: phase 2 of the implementation plan.
- Idle data queries: master phase 3, after 2a acceptance.
- Natural option selection, correction recovery and settings entry: master phases 4/5/6.
- Undo and save-retry controls: implemented on Telegram by [undo last expense](./undo-last-expense.md#telegram-typed-controls-2026-12-08) (2026-12-08). Onboarding and catalog controls and WhatsApp expansion: master phase 7.

See the [authorization ADR](../adr/2026-12-02-require-explicit-review-controls.md) for the decision and coordinated rollout/rollback boundary.

## Save-retry controls (2026-12-08)

A failed save on Telegram presents `Reintentar` and `Reconfigurar` buttons, bound to the failed-save authorization and checked against the presented revision, expiry and financial claim. Written `reintentar` and `reconfigurar` on Telegram never act; they resend the current controls without changing state or deadline. See [undo last expense](./undo-last-expense.md#save-retry-controls-2026-12-08) and the [ADR](../adr/2026-12-08-bind-undo-and-retry-controls.md).
