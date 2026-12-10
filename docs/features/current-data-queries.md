# Feature: Current data queries

## Purpose

Answer questions about the authenticated user's active local configuration from Telegram idle or a presented expense review, without starting another process.

## Implemented behavior

`list_expense_categories` and `get_current_destination` are strict, parameterless semantic proposals. One `query_action` handoff invokes `ListExpenseCategories` or `GetCurrentSpreadsheetDestination` before OAuth admission and automatic setup handling. It has a single dispatch owner, separate from expense mutations. Identity, access/deletion barriers, message deduplication and user execution ownership precede observation. No credential lookup, token refresh or spreadsheet-provider request is needed to read the stored catalog.

Eligible scopes are Telegram `IDLE/default` without another screen and valid, unexpired, presented `EXPENSE_REVIEW/default`, including pending zero/high stages. Other states, unknown substeps, financial claims and WhatsApp receive no query capability. The operation re-resolves messaging identity and validates the durable snapshot and active configuration before and after the read. Configuration identity, provider, file/sheet values and version must remain current. Two active-catalog projections detect observed concurrent category edits. Foreign/inactive rows never appear in the response.

Results distinguish `available`, `empty`, `missing_configuration`, `stale_context`, `invalid_state_context` and `unavailable`. Spanish copies render exact stored labels as plain text using the existing sender chunking. Destination results include the exact stored file/sheet names and provider, with an explicit statement that live access was not checked. No labels, destination results or trusted identifiers are returned to the router. A configured empty catalog differs from a failed read. Missing setup produces informational guidance without entering onboarding/settings.

Queries preserve the draft, pending stage, operation binding, presentation, deadline, reminders, queue and configuration. Existing one-message immediate-undo housekeeping runs once before capturing the snapshot; only that grant may be removed through its guarded transition. Query replies neither refresh controls nor authorize save, discard, retry, deletion or catalog changes. Corrections still invalidate old review controls.

During `awaitingZeroConfirmation`, category and destination replies retain the existing written continuation: `Respondé sí` accepts the zero amount and continues expense review. That stage's question is text-only; query guidance does not refer to buttons or controls that have not been presented.

Mixed queries/actions and combined personal-data questions require one clarification, with no operation dispatch. Procedural help remains `request_contextual_help`; an instruction to change settings is not a data query. Schema/provider failures use bounded recovery. A failed or partial message delivery is recorded separately from read success and never replays an effect.

## Compatibility and acceptance

Enabled mode permits the validated read. Shadow records a proposal without dispatch; off skips semantic query dispatch. Mode is resolved under the existing user lock. Existing callbacks bypass the model. The exact normal-review `/revisar` and `/cancelar` recovery grammar remains in [review controls](./review-action-controls.md), without arguments or bot suffixes. Idle setup/settings/undo and zero/high authorization remain their documented compatibility scopes; this query implementation does not complete master 2a or restore retired normal-review text consent.

Runtime observations separate proposal, dispatch/result and delivery. They contain no raw messages, catalog/destination names, credentials or payloads. Fixture agreement does not establish model accuracy or authorize rollout. Live Spanish chat, independent labels and release budgets remain separately tracked in the [implementation plan](../../ai/plans/2026_12_01-current_data_queries/2026_12_01-current_data_queries-plan.md).

## Interfaces and verification

`ListExpenseCategories.execute(CurrentDataQueryInput)` and `GetCurrentSpreadsheetDestination.execute(CurrentDataQueryInput)` accept application-owned identity and `expected` state/revision/expiry. Shared `CurrentDataQueryContext` owns identity, scope and configuration freshness checks; the operation has read-only repositories and snapshot/ownership validation. No schema, migration or deferred intention is added.

Operation tests use the real validator with controlled repositories/lease boundaries. Worker/observer and PostgreSQL/Redis webhook tests cover idle/review preservation, OAuth bypass, catalog isolation, failed delivery, stale context, subsequent correction and explicit confirmation. Actual results belong to the implementation plan.

Runtime contract/policy/prompt versions are `semantic-contract-v6`, `semantic-policy-v7` and `semantic-router-v9`; the isolated OpenAI evaluator uses `semantic-openai-v8`. Corpus/labels v11 adds 28 development cases (308 development, 59 held-out). Earlier cases and their decisions/splits are preserved apart from datasetVersion. These fixtures are protocol replay, not live model acceptance.
