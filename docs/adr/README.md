# Architecture Decision Records (ADRs)

One architectural or process decision = one file. Format: `ADR-NNN-kebab-case-title.md` using the template in [`../templates/adr.md`](../templates/adr.md). Never edit a merged ADR — to revise it, create a new one that supersedes it.

## Index

Accepted on 2026-12-08: [Validate Contextual Settings Column Assignments](./2026-12-08-validate-contextual-settings-column-assignments.md), the settings-only typed assignment proposal, literal column resolution, occupied-column rejection and independent delivered consent.

Accepted on 2026-12-05: [Bound and Validate Groq Expense Correction Output](./2026-12-05-bound-groq-correction-output.md), the correction-specific GPT-OSS request profile, bounded diagnostics and truthful failure recovery after the local child trial.

Accepted on 2026-12-05: [Bind Natural Subcategory Choices to Current Parent Controls](./2026-12-05-bind-natural-subcategory-choices-to-parent-controls.md), extending the delivered-list contract to parent-scoped Telegram children with independent catalog/financial consent and pending live acceptance.

Accepted on 2026-12-05: [Bind Natural Category Choices to Delivered Controls](./2026-12-05-bind-natural-category-choices-to-delivered-controls.md), the category-only routing, delivery-bound callback and request-only control contract, retaining independent catalog consent and pending prerequisite acceptance.

Accepted on 2026-12-02: [Require Explicit Controls for Normal Telegram Expense Review](./2026-12-02-require-explicit-review-controls.md), the scoped ADR-023 follow-up covering request-only semantics, callback authorization, truthful presentation, live ownership, exact recovery and mode-independent authorization. Zero/high migration and release acceptance remain pending.

Accepted on 2026-11-30: [Bound Groq Semantic Reasoning Within the Configured Completion Budget](./2026-11-30-bound-groq-semantic-reasoning.md), covering the model-specific protocol profile, explicit local trial cap, generation-error separation and preserved review/queue on failure.

Accepted on 2026-11-29: [Answer Contextual Help Through Reviewed Application Content](./2026-11-29-documentation-backed-contextual-help.md), covering closed topics, read-only guidance and informational admission before OAuth, with the 2026-11-30 lease, undo-grant, cancellation and reconnection safety follow-up.

| ADR                                                                     | Title                                                                    | Status   |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------ | -------- |
| [ADR-001](./ADR-001-modular-monolith.md)                                | Adopt Modular Monolith Topology                                          | Accepted |
| [ADR-002](./ADR-002-llm-extraction.md)                                  | Use LLM with Structured Extraction via Abstracted Port                   | Accepted |
| [ADR-003](./ADR-003-fsm-postgresql.md)                                  | Persist Conversational FSM in PostgreSQL                                 | Accepted |
| [ADR-004](./ADR-004-spreadsheet-adapter.md)                             | Spreadsheet adapters and provider-neutral A1 row reading                 | Accepted |
| [ADR-005](./ADR-005-bullmq-redis.md)                                    | Decouple Latency with BullMQ over Redis                                  | Accepted |
| [ADR-006](./ADR-006-write-confirmation.md)                              | Implement Write-with-Confirmation and Retry for Save Reliability         | Accepted |
| [ADR-007](./ADR-007-oauth-aes256.md)                                    | Encrypt OAuth Tokens at Rest with AES-256                                | Accepted |
| [ADR-008](./ADR-008-user-identity.md)                                   | Use Local User Registration with Internal UUID                           | Accepted |
| [ADR-009](./ADR-009-fastify-persistent.md)                              | Use Persistent Node.js Server with Fastify                               | Accepted |
| [ADR-010](./ADR-010-multi-environment-flyio.md)                         | Multi-Environment Fly.io Deployment After CI Gates                       | Accepted |
| [ADR-011](./ADR-011-two-stage-pipeline.md)                              | Two-Queue Pipeline for FIFO Message Ordering                             | Accepted |
| [ADR-012](./ADR-012-user-facing-text-copies.md)                         | Centralize User-Facing Text in Application Copy Modules                  | Accepted |
| [ADR-013](./2026-06-10-structured-logging.md)                           | Adopt Pino as the Single Structured Logger                               | Accepted |
| [ADR-014](./ADR-014-fsm-eager-advance.md)                               | Auto-trigger next use case on deterministic FSM transitions              | Proposed |
| [ADR-015](./ADR-015-upsert-spreadsheet-config-on-reonboarding.md)       | Spreadsheet config idempotencia en re-onboarding                         | Accepted |
| [ADR-016](./ADR-016-bootstrap-decomposition.md)                         | Decompose `src/main.ts` Bootstrap into Optional Feature Bundles          | Accepted |
| [ADR-017](./ADR-017-undo-confirmation-fsm.md)                           | Require Confirmation for Delayed Expense Undo                            | Accepted |
| [ADR-018](./ADR-018-user-initiated-save-retry.md)                       | Limit Unconfirmed Spreadsheet Save Retries to One User-Initiated Attempt | Accepted |
| [ADR-019](./ADR-019-private-telegram-chats.md)                          | Restrict Telegram Ingestion to Private Chats                             | Accepted |
| [ADR-020](./ADR-020-persistent-fly-worker-lifecycle.md)                 | Keep Fly Worker Machines Persistent                                      | Accepted |
| [ADR-021](./ADR-021-use-aiven-valkey-for-development-bullmq.md)         | Use Aiven Valkey for Development BullMQ                                  | Accepted |
| [ADR-022](./ADR-022-linked-subcategory-hierarchy.md)                    | Store Linked Subcategories with Stable References and Snapshots          | Accepted |
| [ADR-023](./ADR-023-constrained-llm-semantic-router.md)                 | Introduce a Constrained LLM Semantic Router for Conversational Decisions | Accepted |
| [ADR-024](./ADR-024-guard-conversation-writes-and-financial-effects.md) | Guard Conversation Writes, Presented Actions, and Financial Effects      | Accepted |
| [ADR-025](./ADR-025-process-message-lock-contention.md)                 | Extend process-message lock-contention retries                           | Accepted |

| [ADR-026](./2026-09-23-bound-expense-extraction.md) | Bound expense extraction and recover owned initial attempts | Accepted |
| [ADR-027](./2026-10-09-stream-nvidia-expense-extraction.md) | Stream NVIDIA GLM expense extraction | Accepted |
| [ADR-028](./ADR-028-bound-expense-extraction-fallback.md) | Bound expense extraction fallback across providers | Accepted |
| [ADR-029](./ADR-029-version-spreadsheet-destinations.md) | Version spreadsheet destinations for safe settings changes | Accepted |
| [ADR-030](./ADR-030-transactional-settings-vocabulary-drafts.md) | Commit settings hierarchy drafts transactionally | Accepted |
| [ADR-031](./ADR-031-configuration-scoped-payment-catalog.md) | Scope payment catalogs to spreadsheet configurations | Accepted |
| [ADR-032](./ADR-032-separate-operator-gmail-authorization.md) | Separate operator Gmail authorization from product OAuth | Proposed |

## Template

For new ADRs, use [`docs/templates/adr.md`](../templates/adr.md).

- [HTTP security boundaries and dependency evidence](2026-11-01-http-security-boundaries.md): limiter budgets, outage policy, runtime and release gates.
- [ADR-033: Require native Google spreadsheet destinations](2026-11-15-native-google-spreadsheet-destinations.md): MIME validation, explicit user conversion and safe recovery.
- [ADR-034: Use a durable barrier for account deletion](2026-11-17-durable-account-deletion.md): temporary progress, durable external-work counting, bounded `/start` replay receipts, account-scoped cleanup, Aiven Redis restore detection, conservative offline reconciliation, and gated production activation.

- [Share primary AI provider selection across runtime capabilities](2026-11-29-shared-llm-provider-selection.md): one primary provider/model/credential with task-specific ports, strict proposal validation and vendor protocol adapters.

- [Read local configuration before OAuth](./2026-12-04-read-local-configuration-before-oauth.md): guarded informational admission for current-data questions.

- [Preserve Correction Hierarchy and Bind Catalog Consent](./2026-12-05-preserve-correction-hierarchy-and-bind-catalog-consent.md): atomic continuation and independent catalog consent.

- [Bind Contextual Settings Entry and Sheet Consent](./2026-12-06-bind-contextual-settings-entry-and-sheet-consent.md): scoped Telegram settings migration, independent final consent and committed-result recovery.

- [Bind contextual file destination consent](./2026-12-07-bind-contextual-file-destination-consent.md): v2 file scope, grounded discovery and independent transactional consent with v1 compatibility.

- [Bind Undo and Save-Retry Authority to Presented Telegram Controls](./2026-12-08-bind-undo-and-retry-controls.md): typed Telegram undo and retry controls; written commands are guidance on Telegram; WhatsApp compatibility.

- [Bind Onboarding Controls to the Delivered Prompt](./2026-12-12-bind-onboarding-controls.md): bound Telegram buttons for provider, file, sheet, mapping, categories and payment methods; typed replies kept; WhatsApp text.
