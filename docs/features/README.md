# Features

- [`review-action-controls.md`](./review-action-controls.md): Normal Telegram review with request-only semantic controls, callback authorization, preservation of current controls after obsolete clicks, truthful delivery, live lock checks and exact `/revisar` / `/cancelar` recovery; zero/high migration remains pending.

Canonical documentation for product features. **No `docs/features/<feature>.md` = the feature does not exist.**

Use [`TEMPLATE.md`](./TEMPLATE.md) to create new feature documentation.

## Index

- [`natural-option-selection.md`](./natural-option-selection.md): Delivered Telegram category and parent-scoped child snapshots, with linked Groq correction-failure recovery, capability-aware examples, typed controls and recovery, preserving lexical WhatsApp compatibility and independent catalog/financial consent; live acceptance remains pending.

- [`contextual-help.md`](./contextual-help.md): Reviewed procedural help during expense review and from idle, incomplete setup and reconnection, protected drafts and consumed previous-save undo grants, lease-safe informational admission, whole-message cancellation, honest generation-failure continuation and release gates.

- [`account-deletion.md`](./account-deletion.md): Telegram confirmation and separate cancellation hint, generic `/start` guidance after deletion, durable replay protection, deletion worker and work counting, verified queue and Redis cleanup, restore detection, conservative offline reconciliation, explicit production flag, privacy status, remaining release gates, and fresh onboarding regression after deletion.

- [`conversational-message-formatting.md`](./conversational-message-formatting.md): Explicit paragraphs, list preservation, and separate cancellation guidance for file/sheet selection and recovery.

- [`telegram-access-approval.md`](./telegram-access-approval.md): First-contact welcome, explicit invalid-email and persistence-failure feedback, Telegram email requests and request-ID lookup, database and Gmail diagnostic logs, manual CLI approval and resend with deletion-fenced notices, guarded cancellation and continuation during OAuth admission, and safe account replacement.

- [`chat-spreadsheet-settings.md`](./chat-spreadsheet-settings.md): Chat settings menu, setup-completion guidance for option 5, safe file and sheet changes, category and payment drafts with listed editing examples, and guarded cancellation and expiry.
- [`payment-methods.md`](./payment-methods.md): Configuration-scoped payment catalogs, settings drafts, destination column readiness and complete delivery-bounded review recovery, detection during setup, exact onboarding confirmation, mapping-loss recovery and category acceptance checks before atomic activation, expense review resolution, and legacy compatibility.

- [`semantic-router-evaluation.md`](./semantic-router-evaluation.md): Standalone proposal evaluator plus checksum-pinned, fail-closed release reports, aggregate-safe rollout evidence, guarded enabled dispatch, explicit provenance for candidate-observed development regressions, and migration-free rollback boundaries.

- [`cloud-storage-connection.md`](./cloud-storage-connection.md) — OAuth2 flow, required product-user client configuration, token lifecycle, guarded onboarding cancellation and pending-link renewal, durable deletion-aware callback and refresh fencing, and reminder-based reconnection that reuses a configured sheet and columns.
- [`select-spreadsheet-file.md`](./select-spreadsheet-file.md) — File discovery with persistent empty-result search, deterministic supported-link handling, revision-bound selection, and initial setup cancellation.
- [`select-sheet.md`](./select-sheet.md) — Revision-bound sheet selection, empty-sheet and no-header return paths, IDK guidance, cancellation before destination-change settings, and eager access validation.
- [`validate-spreadsheet-access.md`](./validate-spreadsheet-access.md) — Proactive read/write validation, blank-preview classification, and one OAuth refresh/replay for provider authorization failures.
- [`infer-and-propose-column-mapping.md`](./infer-and-propose-column-mapping.md) — Rule-based + LLM hybrid inference, nonempty no-header recovery with sheet choice or cancellation, proposal identity, untrusted-data boundaries, and optional multilingual subcategory mapping.
- [`confirm-or-correct-column-mapping.md`](./confirm-or-correct-column-mapping.md) — Proposal-bound onboarding confirmation and settings file or sheet candidate mapping, with header checks, isolated corrections, downstream confirmed mapping snapshots, and category presentation handoff.
- [`category-confirmation.md`](./category-confirmation.md) — Reviews category vocabulary before payment methods in onboarding and destination changes, including the exact `confirmar` command, cancellable onboarding, legacy layout support, captured mapping context, typed prerequisite recovery, successful presentation evidence and safe legacy re-presentation.
- [`category-vocabulary.md`](./category-vocabulary.md) — Category vocabulary foundation introduced on `main`; the active confirmation flow is documented in `category-confirmation.md`.
- [`subcategory-hierarchy.md`](./subcategory-hierarchy.md) — Detects, drafts, classifies, reviews, saves, retries, and undoes parent-scoped subcategories with stable references, explicit parent commands, immutable snapshots, confirmed parent and child creation during expense correction, linked onboarding mapping validation, and hierarchy delivery evidence.
- [`incoming-message-routing.md`](./incoming-message-routing.md) — Strict BullMQ ingestion, durable `/start` replay receipts, access-aware processing acknowledgments and OAuth recovery precedence, deterministic file-link and search routing, bounded lock-contention retries with final best-effort resend guidance, snapshot-bound expense, option, cancellation, undo, and recovery dispatch, read-only category queries during presented expense review, shared AI provider/model selection, bounded Groq reasoning with explicit generation-failure feedback, and durable queue-admission acknowledgments.
- [`clarification-request.md`](./clarification-request.md) — Single-question clarification flow with retained-source semantic completion, safe replacement, and queued-batch continuity.
- [`expense-summary-review.md`](./expense-summary-review.md) — Bounded expense extraction, structured summaries with payment resolution, and version-bound confirm, correct, and cancel actions.
- [`expense-cancellation.md`](./expense-cancellation.md) — Whole-message text/callback and revision-bound natural draft cancellation, safe procedural questions beginning with Para, plus current-button/formal-only discard for Telegram category/child choose and guarded retry, saving, and undo exits.
- [`expense-correction.md`](./expense-correction.md) — Contextual corrections of amount, category hierarchy, date, and payment method, including confirmed addition of an unknown parent or parent-scoped child while preserving the reviewed expense and its expiration when entering correction.
- [`expense-confirmation.md`](./expense-confirmation.md) — Exact save and retry authorization, mapped-column append, payment-selection checks, account-work fencing, guarded claims, FIFO continuation after successful retry, post-help correction/queue regression coverage, accepted-queue feedback and accurate FIFO counts, generation-failure continuation, stale/expired rejection, and administrator guidance for unresolved outcomes.
- [`undo-last-expense.md`](./undo-last-expense.md) — One-record Google Sheets undo using the expense's historical configuration, account-work fencing, exact-target claims, bound delayed confirmation, and safe recovery from pre-deletion failures.
- [`send-responses-to-user.md`](./send-responses-to-user.md) — Channel-agnostic message delivery with retry, chunking, failure classification, and best-effort contention notices.
- [`conversation-state-management.md`](./conversation-state-management.md) — PostgreSQL-backed revisioned FSM with cancellation across active flows, guarded pending OAuth renewal, category-to-mapping prerequisite recovery and guarded category presentation revisions, exact onboarding confirmation, incomplete-destination protection, renewable ownership, retry-to-queue continuation, guarded timeout/queue effects, and financial claims with administrator guidance for unresolved operations.
- [`deployment.md`](./deployment.md) — Merge-protected Fly.io deployment, explicit account-deletion migration, restore, and activation-flag gates, Aiven production and development Redis brokers, persistent workers, rollback, graceful shutdown, and Telegram bot isolation.
- [Observability](../architecture/observability.md) — Structured Pino logging across all layers (ADR-013).

- [Security hardening](security-hardening.md): HTTP budgets, secret validation, production/development audit gates, package-manager-free runtime, telemetry, operational runbook and hosted technical validation.

- Payment methods persistence: JSONB snapshot comparison is independent of object key order (see [payment methods](payment-methods.md)).

- Candidate account activation renews expired credentials before cutover (see [Telegram access approval](telegram-access-approval.md)).

## Recovery update (2026-11-15)

Native-file validation and state-aware recovery are documented in [select-spreadsheet-file](./select-spreadsheet-file.md), [select-sheet](./select-sheet.md), [chat-spreadsheet-settings](./chat-spreadsheet-settings.md), [validate-spreadsheet-access](./validate-spreadsheet-access.md), [infer-and-propose-column-mapping](./infer-and-propose-column-mapping.md), [confirm-or-correct-column-mapping](./confirm-or-correct-column-mapping.md), [category-confirmation](./category-confirmation.md), [payment-methods](./payment-methods.md), [cloud-storage-connection](./cloud-storage-connection.md), [telegram-access-approval](./telegram-access-approval.md), [clarification-request](./clarification-request.md), [expense-correction](./expense-correction.md), [expense-summary-review](./expense-summary-review.md), [expense-confirmation](./expense-confirmation.md), [expense-cancellation](./expense-cancellation.md), [incoming-message-routing](./incoming-message-routing.md), [conversation-state-management](./conversation-state-management.md).

## Setup readability update (2026-11-16)

Paragraphs and cancellation guidance now cover [cloud connection](./cloud-storage-connection.md), [access validation](./validate-spreadsheet-access.md), [mapping inference](./infer-and-propose-column-mapping.md), [mapping correction](./confirm-or-correct-column-mapping.md), [categories](./category-confirmation.md), [payments](./payment-methods.md), [settings](./chat-spreadsheet-settings.md), and [access approval](./telegram-access-approval.md). Shared rules and OAuth HTML rendering are documented in [conversational message formatting](./conversational-message-formatting.md).

## Expense readability update (2026-11-16)

Formatting and explicit cancellation ownership now cover [clarification](./clarification-request.md), [correction](./expense-correction.md), [review](./expense-summary-review.md), [confirmation/retry](./expense-confirmation.md), [cancellation](./expense-cancellation.md), [undo](./undo-last-expense.md), [payments](./payment-methods.md), and [worker recovery](./incoming-message-routing.md). See [conversational message formatting](./conversational-message-formatting.md) for the block contract.

## Readability completion (2026-11-16)

The [formatting convention](./conversational-message-formatting.md) now documents the final audit and intentional exceptions. [Delivery](./send-responses-to-user.md) covers newline preservation, bounded Telegram fragments, and the WhatsApp placeholder limitation. Residual guidance is documented in [file selection](./select-spreadsheet-file.md), [sheet selection](./select-sheet.md), [cloud connection](./cloud-storage-connection.md), [settings](./chat-spreadsheet-settings.md), [access approval](./telegram-access-approval.md), [routing](./incoming-message-routing.md), and [expense review](./expense-summary-review.md).

## Receipt date validation (2026-11-25)

[Expense review](./expense-summary-review.md) documents explicit calendar parsing, validated receipt times, and owned initial-date-failure recovery with resend guidance. [Correction](./expense-correction.md) preserves the pending review on invalid dates; [clarification](./clarification-request.md) validates dates before replacing its retained context. [Conversation state management](./conversation-state-management.md) covers revision/expiry/lease guards and suppression of stale recovery notices. The PostgreSQL/Redis acceptance record is linked from the review feature.

- [Current data queries](./current-data-queries.md): read-only active catalog and configured-destination questions with stage-appropriate continuation.

Multi-turn correction recovery extends [expense correction](./expense-correction.md), [natural selection](./natural-option-selection.md), [hierarchy](./subcategory-hierarchy.md) and [conversation state](./conversation-state-management.md) with durable requested-child intent and atomic successors.

Independent Telegram catalog controls are documented in [routing](./incoming-message-routing.md), [natural selection](./natural-option-selection.md) and [evaluation](./semantic-router-evaluation.md).

- [Contextual settings entry](./contextual-settings-entry.md): Telegram idle entry, protected expenses, grounded file/search/link/sheet choices, validated contextual column assignments, header-aware payment examples and delivery-bounded reviews, payment-column readiness and presentation recovery, additive category/subcategory review, legacy draft recovery, delivered destination consent and trusted-channel WhatsApp compatibility.

Contextual column remapping development evidence and its runtime tuple are documented in [semantic router evaluation](./semantic-router-evaluation.md).
