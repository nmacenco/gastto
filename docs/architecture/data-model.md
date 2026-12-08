# Data Model

## Redis restore detection (migrations 0021–0022)

`redis_recovery_epoch` is a single-row, non-identifying table. Migration `0021_dark_adam_destine` creates its `id = 1` primary key and nonnegative bigint `epoch`; migration `0022_glamorous_sprite` adds the Valkey server `run_id`. The application initializes it at epoch zero after checking the active Redis server. After verified account Redis cleanup, it increments the PostgreSQL epoch while the deletion operation remains pending, then advances a mirrored Redis marker before notification. A restored older snapshot has a missing or older marker; a restarted Valkey process has a different `run_id`. When the restore guard is enabled, either condition quarantines ingress and workers. The offline reconciliation command can rebaseline the row after proving a clean restored state. The epoch is not a record of deleted users and does not erase Aiven's provider-held backup. Recovery and restart behavior still require an operator rehearsal before production activation.

## Telegram start replay receipts (migration 0019)

Migration `0019_tricky_leo` adds `account_start_replays` with a keyed HMAC digest primary key and `expires_at` timestamp with time zone. Its expiry index supports pruning at worker startup and hourly. The table has no account foreign key and stores no raw chat ID or message ID, so account deletion does not erase a receipt needed to reject a delayed `/start`. A receipt is created before identity resolution, remains valid for 48 hours, and is physically removed by the next hourly sweep; a fresh `/start` uses a different message ID. Operators must apply this additive migration before deploying the PostgreSQL-backed webhook guard.

## Account deletion operation schema (migration 0018)

Migration `0018_foamy_sersi` adds `account_deletion_operations` and `account_deletion_identities` for a temporary, durable deletion barrier and recovery record. The operation row uses the account UUID as its key and has no foreign key to `users`, so account data can be removed before final cleanup. Its stage is constrained to `blocked`, `revoking`, `cleaning`, or `notifying`; a Boolean records whether remote revocation could not be confirmed. A stage index supports recovery scans.

The identity table stores the channel and external ID temporarily for ingress fencing and targeted queue/cache cleanup. It has a unique `(channel, external_id)` lookup index, an owner index, and a cascade FK to the operation. Removing the operation removes its identity rows. These tables do not implement account deletion by themselves; the lifecycle barrier and cleanup workflow must be complete before activating the action.

Migration `0020_bizarre_adam_destine` adds `users.active_external_work_count` with a zero default and a nonnegative check. Each fenced external operation increments it before starting and decrements it only after its external effect and local work settle. The deletion barrier may be recorded while the count is positive, but credential revocation and account erasure wait for zero. A lost connection or process crash can leave a positive count, which conservatively blocks erasure until an operator verifies the work has stopped and reconciles it in quarantine.

## Telegram access approval additions (migrations 0016–0017)

`access_requests` stores a UUID, owner `user_id` (cascade FK), normalized email, `kind` (`initial` or `replacement`), `status` (`pending`, `approved`, `superseded`), creation and decision metadata, `activated_at`, and Gmail/Telegram notice timestamps. The `(user_id, status)` index serves current lookups. Partial unique indexes allow one pending request and one active approved request per user. An approved replacement has `activated_at = NULL` until cutover, so the old approved request remains the active association. Request submission and approval lock the user row and run in transactions.

`candidate_oauth_tokens` stores one encrypted OAuth credential per replacement request, with a primary-key cascade FK to `access_requests`, a cascade FK to `users`, and an index on `user_id`. It keeps encrypted access and refresh tokens, separate IVs, expiry, scopes, grant/refresh timestamps and revocation state. The active credential remains in `oauth_tokens`. Final settings activation promotes the candidate token, request and new spreadsheet configuration in one transaction and deletes the candidate row. Both tables are additive; existing rows are not backfilled. See [Telegram access approval](../features/telegram-access-approval.md).

The schema groups user identity, conversational state, OAuth tokens, spreadsheet configuration, vocabulary catalogs, and expense records plus audit logs. Tables use UUID primary keys with `gen_random_uuid()` defaults and timestamps. PostgreSQL `TEXT` with `CHECK` constraints is preferred over native `ENUM` types to simplify future migrations.

## Entity Graph

`users` is the anchor table. Every other table references it directly or indirectly via `ON DELETE CASCADE`.

```
users
├── messaging_identities        (1:N — channel identity lookup)
├── conversation_states         (1:1 — FSM state per user)
├── expense_queue               (1:N — pending expense FIFO)
├── oauth_tokens                (1:N — one row per provider)
├── spreadsheet_configs         (1:N — one active destination plus historical versions)
│     ├── column_mappings       (1:N — field-to-column map)
│     ├── user_payment_methods  (1:N — payment catalog)
│     └── user_categories       (1:N — category vocabulary)
│           └── user_subcategories (1:N — linked subcategory vocabulary)
├── expense_records             (1:N — saved expenses, soft delete)
└── operation_logs              (1:N — immutable audit trail)
```

## Tables

### users

Anchor entity for every user in the system.

| Column                       | Type          | Constraints                             | Description                                                                                  |
| ---------------------------- | ------------- | --------------------------------------- | -------------------------------------------------------------------------------------------- |
| `user_id`                    | `UUID`        | PK, default `gen_random_uuid()`         | Internal stable identifier. Never exposed to end users.                                      |
| `status`                     | `TEXT`        | NOT NULL, default `'onboarding'`, CHECK | `'onboarding'`, `'active'`, or `'suspended'`.                                                |
| `default_currency`           | `TEXT`        | NULL, CHECK                             | Fallback currency. NULL until configured. Allowed: `ARS`, `EUR`, `USD`, `MXN`, `GBP`, `BRL`. |
| `active_external_work_count` | `INTEGER`     | NOT NULL, default `0`, CHECK `>= 0`     | Durable number of fenced external operations still in progress; erasure requires zero.       |
| `created_at`                 | `TIMESTAMPTZ` | NOT NULL, default `now()`               | Record creation timestamp.                                                                   |
| `updated_at`                 | `TIMESTAMPTZ` | NOT NULL, default `now()`               | Last mutation timestamp.                                                                     |

### messaging_identities

Maps external channel identifiers to the internal `user_id`.

| Column        | Type          | Constraints                     | Description                                  |
| ------------- | ------------- | ------------------------------- | -------------------------------------------- |
| `id`          | `UUID`        | PK, default `gen_random_uuid()` | Row identifier.                              |
| `user_id`     | `UUID`        | FK → `users(user_id)`, CASCADE  | Reference to the internal user.              |
| `channel`     | `TEXT`        | NOT NULL, CHECK                 | `'telegram'` or `'whatsapp'`.                |
| `external_id` | `TEXT`        | NOT NULL                        | Telegram `chat_id` or WhatsApp E.164 number. |
| `linked_at`   | `TIMESTAMPTZ` | NOT NULL, default `now()`       | When the identity was linked.                |
| **UNIQUE**    | —             | `(channel, external_id)`        | One external identity per channel.           |

### conversation_states

Persisted finite-state machine (FSM) state for each user. One row per user.

During initial Telegram access, `state_payload.accessWelcomeShown` records whether the introductory reply was delivered. It is stored alongside onboarding context such as `promptShown` and needs no schema migration.

| Column          | Type          | Constraints                        | Description                                                                                |
| --------------- | ------------- | ---------------------------------- | ------------------------------------------------------------------------------------------ |
| `user_id`       | `UUID`        | PK, FK → `users(user_id)`, CASCADE | 1:1 with the user.                                                                         |
| `current_state` | `TEXT`        | NOT NULL, default `'IDLE'`, CHECK  | One of 21 FSM states, including settings file, sheet, mapping, and category review states. |
| `revision`      | `BIGINT`      | NOT NULL, default `0`              | Monotonic optimistic-concurrency token; exposed as decimal text.                           |
| `state_payload` | `JSONB`       | NULL                               | State context: expense in progress, onboarding data, etc.                                  |
| `entered_at`    | `TIMESTAMPTZ` | NOT NULL, default `now()`          | When the current state was entered.                                                        |
| `expires_at`    | `TIMESTAMPTZ` | NULL                               | Absolute expiration for timed states (e.g., `EXPENSE_REVIEW`).                             |
| `updated_at`    | `TIMESTAMPTZ` | NOT NULL, default `now()`          | Last state mutation.                                                                       |

`SETTINGS_MENU` stores a unique `flowId` in `state_payload` and a 30-minute inactivity deadline in `expires_at`. Deploy migration `0010_add_settings_menu_state` before starting workers that write this state. The migration was generated as a Drizzle custom migration because this Drizzle Kit version does not detect CHECK expression changes.

An unknown-category or unknown-subcategory correction may keep the conversation in `EXPENSE_CORRECTING` with an `ExpenseCategoryChoice` payload. It stores the choice kind, original and proposed normalized expense reviews, choice ID and stage, source configuration ID, full vocabulary baseline, attempted and suggested names, and correction count. Child choices also store the exact active parent ID and name plus whether a confirmed child column is mapped. `expires_at` retains the existing review deadline. Confirming creation compares the persisted payload and baseline under a transaction, writes one category or parent-scoped child, and atomically commits a child choice or `EXPENSE_REVIEW` with an advanced binding. No schema migration is required.

Migrated Telegram category and subcategory `choose` payloads optionally include `sourceConfigVersion` (SHA-256 of relevant owned destination values/version) and strict `presentation`: `{ version: 1, presentationId, revision, kind, parentCategoryId, page, pageCount, options: [{ position, id, label }], presentedAt }`. Page is zero-based; positions are contiguous one-based, at most 20 per page. Ordering freezes the full active baseline by name/ID. The opaque 22-character base64url reference changes on navigation/re-presentation; its revision is independent of the conversation row revision. `presentedAt` remains null until actual delivery plus a matching guarded write. Missing/malformed optional metadata leaves the base choice recoverable but cannot select. Configuration and vocabulary are rechecked before delivery and by the selection transaction; existing-option selection writes no catalog/expense record. See [natural selection](../features/natural-option-selection.md) for guards, compatibility and amount-stage boundaries. The configuration digest does not determine migration scope: the commit uses the trusted input channel and choice kind, so both Telegram kinds require delivered presentation while WhatsApp choices retain configuration-version checks without requiring presentation. Child snapshots additionally bind the exact active reviewed parent ID/name and only its active children; parent changes cannot be adopted by re-presentation. The returned review optionally retains `correctionCycles` for subsequent correction re-entry. This remains additive JSONB without a SQL migration.


`SETTINGS_OAUTH` retains the settings flow ID, source configuration ID, file and sheet identity, current OAuth nonce, and reminder job ID. Its `expires_at` remains fixed through reminder rotations. Deploy generated custom migration `0011_add_settings_oauth_state` before starting Phase 2 workers or accepting OAuth callbacks that write this state. The encrypted `oauth_tokens` replacement and transition to `IDLE` commit together in one PostgreSQL transaction after provider validation; a failure rolls both back. Migration `0011` must precede the coordinated worker release because older workers cannot recognize the new state.

`SETTINGS_SHEET`, `SETTINGS_MAPPING`, and `SETTINGS_CATEGORIES` hold the owned destination candidate, including flow/proposal identity, header row, confirmed mapping and category hierarchy. Migration `0012_friendly_omega_flight` adds version columns and the active-only unique index; custom generated migration `0013_add_settings_sheet_states` extends the CHECK. Stop old workers using `ON CONFLICT (user_id)` before applying `0012`, then apply both migrations before starting Phase 3 workers. No historical configuration rows are removed.

`SETTINGS_FILE` holds a revision-bound list of displayed file IDs and names, the source configuration ID, and the flow ID. Selection starts a new candidate for the chosen file; no active configuration is changed until guarded activation after sheet, mapping, and category review. Custom generated migration `0014_add_settings_file_state` extends the CHECK. Apply migrations `0012`, `0013`, and `0014` in order before starting Phase 4 workers; all three still require application in a credentialed environment.

### Confirmed onboarding mapping snapshot (2026-11-24)

New `ONBOARDING_CATEGORIES` JSONB payloads retain `spreadsheetId`, `proposalId`, provider, file, sheet, effective one-based `headerRowIndex`, and `confirmedMappings`. The snapshot array contains `{ gasttoField, columnIndex, columnHeader, confirmedAt }`, where columns are zero-based and `confirmedAt` is the ISO timestamp used to write the confirmed repository rows. It captures all mappings, so absent optional fields can be distinguished from subsequently lost rows. Category editing and payment review serialize this metadata unchanged. Reads validate configuration ownership/active destination and compare the full snapshot against current mappings before detection or advancement. No table change or migration is required. Older payloads without the snapshot are rebound to confirmed repository context or re-detected before acceptance.

### Category proposal presentation and acceptance (2026-11-24)

`ONBOARDING_CATEGORIES` also stores `categoryProposalId` (a fresh UUID for each presentation), nullable `categoryPresentation` (`{ proposalId, fingerprint, presentedAt }`), and nullable `categoryAcceptance` (`{ proposalId, fingerprint }`). The proposal IDs in these evidence objects refer to `categoryProposalId`, not the column mapping's `proposalId`. `presentedAt` is an ISO timestamp recorded only after adapter-reported successful delivery. The SHA-256 fingerprint binds normalized category nodes, orphan warnings, hierarchy capability, stable `categoryDraft` IDs and the confirmed configuration/mapping context. Object keys are canonicalized so PostgreSQL JSONB key order has no effect; array order remains significant.

The evidence write uses the exact revision returned by the initial unpresented-draft write and preserves expiry. Category edits generate a new identity and clear both evidence fields; serialization clears them when hierarchy content changes. Payment edits retain acceptance because payment names are outside the category fingerprint. The final atomic commit validates persisted category acceptance and locks/rechecks the active configuration and mapping rows before catalog writes. Missing legacy evidence is never inferred from names or an old payment-review flag. No schema migration is needed; all metadata remains in the existing JSONB payload and is cleared on cancellation or completion.

### expense_queue

FIFO queue of pending expense messages while a user is in a blocking conversational state.

| Column        | Type          | Constraints                       | Description                                        |
| ------------- | ------------- | --------------------------------- | -------------------------------------------------- |
| `id`          | `UUID`        | PK, default `gen_random_uuid()`   | Row identifier.                                    |
| `user_id`     | `UUID`        | FK → `users(user_id)`, CASCADE    | Queue owner.                                       |
| `position`    | `SMALLINT`    | NOT NULL, CHECK `BETWEEN 1 AND 2` | Queue position. Enforced limit of 2 pending items. |
| `raw_message` | `TEXT`        | NOT NULL                          | Original unprocessed message.                      |
| `received_at` | `TIMESTAMPTZ` | NOT NULL, default `now()`         | Reception timestamp.                               |
| `channel`     | `TEXT`        | NOT NULL, CHECK                   | `'telegram'` or `'whatsapp'`.                      |
| **UNIQUE**    | —             | `(user_id, position)`             | Optimistic lock against double enqueue.            |

`expense_queue` is independent from `conversation_states`: it stores at most two pending messages while the FSM stores exactly one active expense flow. Dequeueing compares the expected first item ID before deleting and shifts remaining positions in the same transaction, so a stale worker cannot remove a successor item.

Every conversation-state mutation compares `user_id`, `revision`, the observed state, and its expiry policy before incrementing `revision`. Financial execution ownership is stored inside `state_payload.executionClaim`; competing writers cannot replace the state until the same claim finalizes or an operator resolves an unknown outcome. No revision-only index is needed because `user_id` is the lookup key.

### oauth_tokens

Encrypted OAuth 2.0 tokens for Google Drive and OneDrive access.

| Column                    | Type          | Constraints                     | Description                                             |
| ------------------------- | ------------- | ------------------------------- | ------------------------------------------------------- |
| `id`                      | `UUID`        | PK, default `gen_random_uuid()` | Row identifier.                                         |
| `user_id`                 | `UUID`        | FK → `users(user_id)`, CASCADE  | Token owner.                                            |
| `provider`                | `TEXT`        | NOT NULL, CHECK                 | `'google'` or `'microsoft'`.                            |
| `access_token_enc`        | `BYTEA`       | NOT NULL                        | AES-256-GCM encrypted access token.                     |
| `refresh_token_enc`       | `BYTEA`       | NOT NULL                        | AES-256-GCM encrypted refresh token.                    |
| `iv`                      | `BYTEA`       | NOT NULL                        | Initialization vector for the access token ciphertext.  |
| `refresh_iv`              | `BYTEA`       | NOT NULL                        | Initialization vector for the refresh token ciphertext. |
| `access_token_expires_at` | `TIMESTAMPTZ` | NOT NULL                        | Plaintext expiry used for proactive refresh decisions.  |
| `scope`                   | `TEXT[]`      | NOT NULL, default `'{}'`        | Granted OAuth scopes.                                   |
| `granted_at`              | `TIMESTAMPTZ` | NOT NULL, default `now()`       | Consent timestamp.                                      |
| `last_refreshed_at`       | `TIMESTAMPTZ` | NULL                            | Last refresh timestamp.                                 |
| `revoked_at`              | `TIMESTAMPTZ` | NULL                            | NULL = active; set = revoked.                           |
| **UNIQUE**                | —             | `(user_id, provider)`           | One token set per provider.                             |

### spreadsheet_configs

Versioned spreadsheet configuration per user. Only one row per user may be active; historical rows remain addressable by ID.

| Column                         | Type          | Constraints                     | Description                                                                                    |
| ------------------------------ | ------------- | ------------------------------- | ---------------------------------------------------------------------------------------------- |
| `id`                           | `UUID`        | PK, default `gen_random_uuid()` | Row identifier.                                                                                |
| `user_id`                      | `UUID`        | FK → `users(user_id)`, CASCADE  | Owner; indexed for active lookup.                                                              |
| `provider`                     | `TEXT`        | NOT NULL, CHECK                 | `'google'` or `'microsoft'`.                                                                   |
| `file_id`                      | `TEXT`        | NOT NULL                        | External file identifier.                                                                      |
| `file_name`                    | `TEXT`        | NOT NULL                        | Human-readable file name for display.                                                          |
| `sheet_name`                   | `TEXT`        | NOT NULL                        | Target sheet within the file.                                                                  |
| `is_active`                    | `BOOLEAN`     | NOT NULL, default `true`        | Exactly one active row at most per user; old rows remain false.                                |
| `header_row_index`             | `INTEGER`     | NULL                            | Confirmed one-based header row; NULL on older rows, requiring remapping.                       |
| `access_verified_at`           | `TIMESTAMPTZ` | NOT NULL                        | Last read/write permission check.                                                              |
| `categories_confirmed_at`      | `TIMESTAMPTZ` | NULL                            | Timestamp when the user confirmed their category vocabulary. NULL until confirmation.          |
| `payment_methods_confirmed_at` | `TIMESTAMPTZ` | NULL                            | NULL retains legacy free-text behavior; a timestamp also represents a confirmed empty catalog. |
| `created_at`                   | `TIMESTAMPTZ` | NOT NULL, default `now()`       | Creation timestamp.                                                                            |
| `updated_at`                   | `TIMESTAMPTZ` | NOT NULL, default `now()`       | Last update timestamp.                                                                         |

### column_mappings

Maps canonical Gastto fields to real spreadsheet column indices.

| Column           | Type          | Constraints                             | Description                                                                                         |
| ---------------- | ------------- | --------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `id`             | `UUID`        | PK, default `gen_random_uuid()`         | Row identifier.                                                                                     |
| `spreadsheet_id` | `UUID`        | FK → `spreadsheet_configs(id)`, CASCADE | Parent spreadsheet.                                                                                 |
| `gastto_field`   | `TEXT`        | NOT NULL, CHECK                         | Canonical field: `monto`, `moneda`, `categoria`, `fecha`, `concepto`, `medio_pago`, `subcategoria`. |
| `column_index`   | `SMALLINT`    | NOT NULL                                | Zero-based column index in the sheet.                                                               |
| `column_header`  | `TEXT`        | NOT NULL                                | Detected header name for display and debugging.                                                     |
| `inferred`       | `BOOLEAN`     | NOT NULL, default `true`                | `true` = LLM inferred; `false` = user corrected.                                                    |
| `confirmed_at`   | `TIMESTAMPTZ` | NULL                                    | NULL = pending confirmation.                                                                        |
| **UNIQUE**       | —             | `(spreadsheet_id, gastto_field)`        | One mapping per field.                                                                              |
| **UNIQUE**       | —             | `(spreadsheet_id, column_index)`        | One field per column index.                                                                         |

Migration `0008_add_subcategory_mapping_field.sql` additively replaces only `chk_gastto_field` so it admits optional `subcategoria`; existing category-only mappings remain valid. The migration was generated with Drizzle's custom-migration scaffold because the pinned Drizzle Kit version does not diff PostgreSQL `CHECK` expressions, and its snapshot and journal entry remain part of the generated migration history.

Inference and confirmation write this table as a complete spreadsheet-scoped set through `replaceBySpreadsheetId`. The repository validates duplicate fields and columns before opening a transaction, then deletes and inserts within that transaction. This permits column exchanges without intermediate unique-index conflicts, removes obsolete rows from earlier proposals, isolates other spreadsheets, and preserves the prior set if insertion fails.

### user_categories

Per-spreadsheet category vocabulary used for semantic mapping.

| Column             | Type          | Constraints                             | Description                               |
| ------------------ | ------------- | --------------------------------------- | ----------------------------------------- |
| `id`               | `UUID`        | PK, default `gen_random_uuid()`         | Row identifier.                           |
| `spreadsheet_id`   | `UUID`        | FK → `spreadsheet_configs(id)`, CASCADE | Parent spreadsheet.                       |
| `raw_value`        | `TEXT`        | NOT NULL                                | Exact cell value written to the sheet.    |
| `normalized_value` | `TEXT`        | NOT NULL                                | Lowercase, unaccented value for matching. |
| `usage_count`      | `INTEGER`     | NOT NULL, default `0`                   | Usage counter for ranking.                |
| `is_active`        | `BOOLEAN`     | NOT NULL, default `true`                | Soft-disable without deleting history.    |
| `created_at`       | `TIMESTAMPTZ` | NOT NULL, default `now()`               | Creation timestamp.                       |
| **UNIQUE**         | —             | `(spreadsheet_id, normalized_value)`    | One normalized entry per spreadsheet.     |

### user_subcategories

Per-category subcategory vocabulary. Every configured subcategory belongs to exactly one category.

| Column             | Type          | Constraints                         | Description                                       |
| ------------------ | ------------- | ----------------------------------- | ------------------------------------------------- |
| `id`               | `UUID`        | PK, default `gen_random_uuid()`     | Stable subcategory identifier.                    |
| `category_id`      | `UUID`        | FK → `user_categories(id)`, CASCADE | Required parent category.                         |
| `raw_value`        | `TEXT`        | NOT NULL                            | Exact display and spreadsheet value.              |
| `normalized_value` | `TEXT`        | NOT NULL                            | Normalized value used for parent-scoped matching. |
| `usage_count`      | `INTEGER`     | NOT NULL, default `0`               | Usage counter for ranking.                        |
| `is_active`        | `BOOLEAN`     | NOT NULL, default `true`            | Soft-disable without deleting historical links.   |
| `created_at`       | `TIMESTAMPTZ` | NOT NULL, default `now()`           | Record creation timestamp.                        |
| **UNIQUE**         | —             | `(category_id, normalized_value)`   | One normalized child per parent category.         |

### user_payment_methods

Payment methods belong to one spreadsheet configuration. Deactivation retains the identity for future reactivation and historical expense references.

| Column            | Type          | Constraints                             | Description                                                  |
| ----------------- | ------------- | --------------------------------------- | ------------------------------------------------------------ |
| `id`              | `UUID`        | PK, default `gen_random_uuid()`         | Stable payment-method ID.                                    |
| `spreadsheet_id`  | `UUID`        | FK → `spreadsheet_configs(id)`, CASCADE | Catalog owner.                                               |
| `display_name`    | `TEXT`        | NOT NULL                                | User-confirmed spelling.                                     |
| `normalized_name` | `TEXT`        | NOT NULL                                | Trimmed lowercase identity key.                              |
| `is_active`       | `BOOLEAN`     | NOT NULL, default `true`                | Soft deactivation.                                           |
| `created_at`      | `TIMESTAMPTZ` | NOT NULL, default `now()`               | Creation time.                                               |
| **UNIQUE**        | —             | `(spreadsheet_id, normalized_name)`     | Reserves active and inactive names within the configuration. |

### expense_records

Immutable record of every successfully saved expense. Enables undo and future query features.

| Column                 | Type            | Constraints                                     | Description                                                            |
| ---------------------- | --------------- | ----------------------------------------------- | ---------------------------------------------------------------------- |
| `id`                   | `UUID`          | PK, default `gen_random_uuid()`                 | Row identifier.                                                        |
| `user_id`              | `UUID`          | FK → `users(user_id)`, CASCADE                  | Expense owner.                                                         |
| `spreadsheet_id`       | `UUID`          | FK → `spreadsheet_configs(id)`, NO ACTION       | Preserves history if the spreadsheet is unlinked.                      |
| `concepto`             | `TEXT`          | NOT NULL                                        | Expense description.                                                   |
| `monto`                | `NUMERIC(14,2)` | NOT NULL, CHECK `>= 0`                          | Expense amount.                                                        |
| `moneda`               | `TEXT`          | NOT NULL, CHECK                                 | `ARS`, `EUR`, `USD`, `MXN`, `GBP`, `BRL`.                              |
| `categoria`            | `TEXT`          | NULL                                            | Category text snapshot at save time.                                   |
| `category_id`          | `UUID`          | NULL, FK → `user_categories(id)`, SET NULL      | Stable category reference when available.                              |
| `subcategory_id`       | `UUID`          | NULL, FK → `user_subcategories(id)`, SET NULL   | Stable subcategory reference when available.                           |
| `subcategoria`         | `TEXT`          | NULL                                            | Subcategory text snapshot at save time.                                |
| `fecha_gasto`          | `DATE`          | NOT NULL                                        | User-facing expense date.                                              |
| `medio_pago`           | `TEXT`          | NULL                                            | Immutable confirmed payment-name snapshot.                             |
| `payment_method_id`    | `UUID`          | NULL, FK → `user_payment_methods(id)`, SET NULL | Catalog reference when a configured method was selected.               |
| `sheet_name`           | `TEXT`          | NOT NULL                                        | Target sheet at save time.                                             |
| `row_index`            | `INTEGER`       | NULL                                            | Sheet row index returned by `appendRow`, when the provider exposes it. |
| `categoria_confidence` | `TEXT`          | NULL, CHECK                                     | `alta`, `baja`, `nula`, or NULL.                                       |
| `raw_message`          | `TEXT`          | NOT NULL                                        | Original user message for audit.                                       |
| `is_deleted`           | `BOOLEAN`       | NOT NULL, default `false`                       | Soft delete flag.                                                      |
| `deleted_at`           | `TIMESTAMPTZ`   | NULL                                            | Undo timestamp.                                                        |
| `created_at`           | `TIMESTAMPTZ`   | NOT NULL, default `now()`                       | Internal creation timestamp.                                           |
| `saved_at`             | `TIMESTAMPTZ`   | NOT NULL, default `now()`                       | Successful sheet append timestamp.                                     |

#### Expense hierarchy lifecycle

1. Interpretation and correction carry nullable stable category/subcategory IDs, display names, independent statuses, and the hierarchy capability in the canonical review payload.
2. Confirmation builds the spreadsheet row from confirmed mappings. `subcategoria` is written only when that optional mapping exists; otherwise the row shape is unchanged.
3. The provider-confirmed append happens before local persistence. A failed append writes no `expense_records` row and establishes no immediate-undo identity.
4. A successful append creates one local row with the reviewed IDs and immutable `categoria`/`subcategoria` snapshots, then records the returned sheet and optional row index for deterministic undo.
5. Vocabulary rename, move, or deactivation does not rewrite expense history. Hard deletion clears nullable references through `ON DELETE SET NULL`; snapshots remain the save-time text.
6. Rows created before migration `0007_material_eternals.sql` remain null in `category_id`, `subcategory_id`, and `subcategoria`. No display-text inference or backfill is performed.

Retry envelopes preserve and normalize the complete reviewed hierarchy before replay, while the pending-expense queue stores raw messages only. Undo selects by the persisted expense ID and confirmed spreadsheet location, never by category/subcategory vocabulary or snapshots. These ordering and history rules remain aligned with ADR-006 and ADR-022.

### operation_logs

Immutable audit trail of critical operations.

| Column       | Type          | Constraints                     | Description                                                                                                                                                  |
| ------------ | ------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `id`         | `UUID`        | PK, default `gen_random_uuid()` | Row identifier.                                                                                                                                              |
| `user_id`    | `UUID`        | FK → `users(user_id)`, CASCADE  | Operation actor.                                                                                                                                             |
| `operation`  | `TEXT`        | NOT NULL, CHECK                 | `EXPENSE_SAVED`, `EXPENSE_DELETED`, `EXPENSE_SAVE_FAILED`, `TOKEN_REFRESHED`, `TOKEN_REVOKED`, `ONBOARDING_COMPLETED`, `MAPPING_UPDATED`, `STATE_CORRUPTED`. |
| `payload`    | `JSONB`       | NULL                            | Contextual operation data.                                                                                                                                   |
| `error_type` | `TEXT`        | NULL, CHECK                     | `NETWORK_ERROR`, `AUTH_ERROR`, `STRUCTURE_ERROR`, `CORRUPTED_STATE`. Only for failure operations.                                                            |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, default `now()`       | Operation timestamp.                                                                                                                                         |

## Indexes

### Full indexes

| Index                                | Table                  | Columns                                     | Purpose                                                 |
| ------------------------------------ | ---------------------- | ------------------------------------------- | ------------------------------------------------------- |
| `idx_users_status`                   | `users`                | `status`                                    | Maintenance and reporting queries.                      |
| `idx_messaging_identities_lookup`    | `messaging_identities` | `channel`, `external_id`                    | Gateway identity resolution on every inbound message.   |
| `idx_messaging_identities_user`      | `messaging_identities` | `user_id`                                   | Retrieve all identities of a user.                      |
| `idx_conversation_states_current`    | `conversation_states`  | `current_state`                             | Operational lookups and monitoring.                     |
| `idx_expense_queue_user_position`    | `expense_queue`        | `user_id`, `position`                       | Read a user's queue in order.                           |
| `idx_oauth_tokens_user_provider`     | `oauth_tokens`         | `user_id`, `provider`                       | Token lookup on every spreadsheet operation.            |
| `idx_spreadsheet_configs_user`       | `spreadsheet_configs`  | `user_id`                                   | Lookup user's linked spreadsheet.                       |
| `uq_user_active_spreadsheet`         | `spreadsheet_configs`  | `user_id` (`is_active = true`)              | Enforce one active destination while retaining history. |
| `idx_column_mappings_spreadsheet`    | `column_mappings`      | `spreadsheet_id`                            | Load all mappings for a spreadsheet.                    |
| `idx_expense_records_category`       | `expense_records`      | `category_id`                               | Historical expenses referencing a category.             |
| `idx_expense_records_subcategory`    | `expense_records`      | `subcategory_id`                            | Historical expenses referencing a subcategory.          |
| `idx_expense_records_payment_method` | `expense_records`      | `payment_method_id`                         | Historical expenses referencing a payment method.       |
| `idx_expense_records_sheet_row`      | `expense_records`      | `spreadsheet_id`, `sheet_name`, `row_index` | Deterministic row reference for undo.                   |
| `idx_operation_logs_user_created`    | `operation_logs`       | `user_id`, `created_at`                     | User audit history.                                     |

### Partial indexes

`idx_user_payment_methods_spreadsheet` covers active catalog lookup by `spreadsheet_id`; `uq_spreadsheet_payment_method` enforces configuration-scoped normalized-name uniqueness. Migration `0015_lethal_tyrannus` adds the catalog, confirmation marker, and nullable expense reference without backfilling historical expenses. Apply it before workers that read or write payment catalogs.

| Index                             | Table                 | Columns                   | `WHERE` clause                      | Purpose                              |
| --------------------------------- | --------------------- | ------------------------- | ----------------------------------- | ------------------------------------ |
| `idx_conversation_states_expires` | `conversation_states` | `expires_at`              | `expires_at IS NOT NULL`            | Cleanup job for expired states.      |
| `idx_oauth_tokens_expires`        | `oauth_tokens`        | `access_token_expires_at` | `revoked_at IS NULL`                | Proactive refresh detection.         |
| `idx_user_categories_spreadsheet` | `user_categories`     | `spreadsheet_id`          | `is_active = true`                  | Active category lookups.             |
| `idx_user_subcategories_category` | `user_subcategories`  | `category_id`             | `is_active = true`                  | Active children for one category.    |
| `idx_expense_records_user_latest` | `expense_records`     | `user_id`, `saved_at`     | `is_deleted = false`                | Undo: last non-deleted expense.      |
| `idx_expense_records_user_fecha`  | `expense_records`     | `user_id`, `fecha_gasto`  | `is_deleted = false`                | Future historical queries by period. |
| `idx_operation_logs_failures`     | `operation_logs`      | `created_at`              | `operation = 'EXPENSE_SAVE_FAILED'` | Failure alerting and monitoring.     |

## Foreign Keys and `ON DELETE` Behavior

| Child Table            | Column           | Parent Table          | `ON DELETE` | Rationale                                                             |
| ---------------------- | ---------------- | --------------------- | ----------- | --------------------------------------------------------------------- |
| `messaging_identities` | `user_id`        | `users`               | `CASCADE`   | Remove channel identities when a user is deleted.                     |
| `conversation_states`  | `user_id`        | `users`               | `CASCADE`   | Remove FSM state when a user is deleted.                              |
| `expense_queue`        | `user_id`        | `users`               | `CASCADE`   | Drop queued items when a user is deleted.                             |
| `oauth_tokens`         | `user_id`        | `users`               | `CASCADE`   | Remove tokens when a user is deleted.                                 |
| `spreadsheet_configs`  | `user_id`        | `users`               | `CASCADE`   | Remove spreadsheet config when a user is deleted.                     |
| `column_mappings`      | `spreadsheet_id` | `spreadsheet_configs` | `CASCADE`   | Delete mappings with their spreadsheet.                               |
| `user_categories`      | `spreadsheet_id` | `spreadsheet_configs` | `CASCADE`   | Delete categories with their spreadsheet.                             |
| `user_subcategories`   | `category_id`    | `user_categories`     | `CASCADE`   | Delete configured children when their category is hard-deleted.       |
| `expense_records`      | `user_id`        | `users`               | `CASCADE`   | Remove expenses when a user is deleted.                               |
| `expense_records`      | `spreadsheet_id` | `spreadsheet_configs` | `NO ACTION` | Intentionally preserves expense history if a spreadsheet is unlinked. |
| `expense_records`      | `category_id`    | `user_categories`     | `SET NULL`  | Retain the category snapshot if its vocabulary row is deleted.        |
| `expense_records`      | `subcategory_id` | `user_subcategories`  | `SET NULL`  | Retain the subcategory snapshot if its vocabulary row is deleted.     |
| `operation_logs`       | `user_id`        | `users`               | `CASCADE`   | Remove audit trail when a user is deleted.                            |

## Domain Aggregates

### CategoryVocabulary

Aggregate root that encapsulates the complete category/subcategory hierarchy for one spreadsheet. Category names are unique after normalization across the spreadsheet. Subcategory names are unique only within their parent, so the same normalized child name may exist under different categories.

| Method              | Arguments                                | Behavior                                                                                      |
| ------------------- | ---------------------------------------- | --------------------------------------------------------------------------------------------- |
| `addCategory`       | `name: string`                           | Creates a category with a stable generated UUID after rejecting blank or duplicate names.     |
| `removeCategory`    | `id: string`                             | Removes the category and every child in its active branch.                                    |
| `renameCategory`    | `id: string`, `newName: string`          | Preserves the category UUID and applies the category-level name invariants.                   |
| `getSubcategories`  | `categoryId?: string`                    | Returns immutable copies of every child or only the children of one parent.                   |
| `findSubcategory`   | `categoryId: string`, `name: string`     | Performs an exact normalized lookup isolated to one parent.                                   |
| `addSubcategory`    | `categoryId: string`, `name: string`     | Requires an existing parent and creates a child with a stable generated UUID.                 |
| `renameSubcategory` | `id: string`, `newName: string`          | Preserves the child UUID and parent while enforcing uniqueness within that parent.            |
| `moveSubcategory`   | `id: string`, `targetCategoryId: string` | Preserves the child UUID and name, requires the target parent, and rejects target collisions. |
| `removeSubcategory` | `id: string`                             | Removes only the selected child from the active aggregate.                                    |

`ICategoryVocabularyRepository` loads only active parents and active children attached to those parents. Its `save` operation reads and mutates both tables inside one database transaction: parents are inserted, renamed, or reactivated before children; missing aggregate entries are soft-disabled; moves update the existing child row; and any child failure rolls back the complete hierarchy mutation.

The settings category editor stores a baseline and draft of active and inactive rows in `conversation_states.state_payload` while remaining in `SETTINGS_MENU`. Its commit locks the conversation and active configuration, compares the persisted hierarchy to the baseline, then writes parent and child changes and exits to `IDLE` in the same transaction. Stored category and subcategory UUIDs remain authoritative. Names held by inactive rows are reserved for explicit reactivation, and an inactive parent's children remain inactive when the parent is reactivated. No historical expense text or spreadsheet row is rewritten.

Aggregate-generated UUIDs are supplied explicitly for new category and subcategory rows. When a normalized natural key already exists, reactivation keeps the database row's established primary key instead of rewriting it. Parent IDs are resolved before child persistence, so a child created beneath a reactivated category always references the persisted parent UUID. Repeated saves are idempotent.

## Design Decisions

- **TEXT with CHECK over ENUM.** PostgreSQL `ENUM` types require `ALTER TYPE` to add values. A `CHECK` constraint can be updated with a simple `ALTER TABLE`, simplifying migrations when Release 2 introduces new states or operations.
- **Double validation on `expense_queue.position`.** The limit of 2 pending items is validated in Application logic and enforced by the database `CHECK (position BETWEEN 1 AND 2)` as a safety net.
- **Partial indexes for hot queries.** Indexes with `WHERE` clauses reduce index size and improve read performance for the most frequent access patterns: active categories, non-deleted expenses, and expired conversation states.
- **`expense_records.spreadsheet_id` uses `ON DELETE NO ACTION`.** This is the only non-cascading foreign key. It preserves the internal expense history even if the user unlinks or deletes a spreadsheet configuration, supporting future analytics and audit requirements.
- **AES-256-GCM token storage.** OAuth tokens are encrypted at rest with a per-row IV. The encryption key is a runtime secret; the database contains no plaintext credentials. See ADR-007.
- **Placeholder `access_verified_at` on first creation (Option A).** When `spreadsheet_configs` is first created during HU-4.03 sheet selection, `access_verified_at` is initialized to the current timestamp as a placeholder. The real read/write permission verification is performed later during HU-4.04 and the timestamp is updated to the actual verification time via `updateAccessVerified`. This allows the record to be persisted immediately while keeping the verification step separate.
- **Versioned configuration.** `findByUserId` loads only the active row; `findById` resolves historical expenses. First onboarding creates or resumes an incomplete initial row. Changing a completed destination uses guarded settings activation, which preserves its original ID, mappings, and categories. The partial unique index replaces the former full-user unique index; ADR-029 supersedes ADR-015's overwrite decision.
- **Optional spreadsheet row reference.** A confirmed spreadsheet write always records its destination sheet; `expense_records.row_index` is nullable only when the provider confirms the write but does not expose a row number. This preserves the successful-save audit while preventing an unverified row reference from being invented.
- **Aggregate-oriented category repository.** `ICategoryVocabularyRepository` provides aggregate-level operations (`findBySpreadsheetId`, `save`) while `IUserCategoryRepository` continues to expose row-level operations (`findActiveBySpreadsheetId`, `upsertMany`, `incrementUsage`). Both interfaces are implemented by separate Drizzle repository classes operating on the same `user_categories` table, keeping the Domain and Application layers clean of ORM details.
- **Linked subcategories use stable references plus immutable snapshots.** `user_subcategories` requires a parent category and scopes normalized-name uniqueness to that parent. Saved expenses keep nullable category/subcategory UUID references for traceability and separate `categoria`/`subcategoria` text snapshots for historical stability. Vocabulary deletion sets references to NULL without rewriting snapshots, and existing rows receive no inferred backfill. See ADR-022.

## Related ADRs

- [ADR-003: Conversational State — FSM Persisted in PostgreSQL](../adr/ADR-003-fsm-postgresql.md) and [ADR-017: Require Confirmation for Delayed Expense Undo](../adr/ADR-017-undo-confirmation-fsm.md) define the original states and undo confirmation. `SETTINGS_MENU` is documented in [chat spreadsheet settings](../features/chat-spreadsheet-settings.md).
- [ADR-004: Spreadsheet Integration — Adapter Pattern](../adr/adr.md#adr-004--integración-con-planillas-adapter-pattern) — Motivates `spreadsheet_configs`, `column_mappings`, and dynamic column mapping.
- [ADR-007: Security — OAuth Token Storage with AES-256](../adr/adr.md#adr-007--seguridad-almacenamiento-de-tokens-oauth-con-aes-256) — Describes the encryption strategy for `oauth_tokens`.
- [ADR-008: User Identity — Local Registration with Own userId](../adr/adr.md#adr-008--identidad-de-usuario-registro-local-con-userid-propio) — Explains the `users` / `messaging_identities` split and the internal `user_id` anchor.
- [ADR-022: Store Linked Subcategories with Stable References and Snapshots](../adr/ADR-022-linked-subcategory-hierarchy.md) — Defines the required parent hierarchy, parent-scoped uniqueness, nullable expense references, and immutable snapshots.


## Multi-turn correction continuation (2026-12-05)

Parent-choice JSONB optionally stores strict `pendingHierarchy: { version: 1, requestedSubcategory }`, with a trimmed nonempty child name of at most 120 characters. Other edits stay in `proposed`; `original` remains the root review. Missing intent is legacy/no child intent. Malformed/unsupported present intent blocks continuation and survives guarded recovery. Entering child choose consumes this metadata into its attempted name, generates a fresh choice ID and removes presentation evidence. The commit port accepts `{ kind: review, payload } | { kind: choice, payload }` and independently validates the complete successor in the transaction. No SQL migration is required. Count, expiry and batch semantics are defined in [correction recovery](../features/expense-correction.md#multi-turn-correction-continuation-2026-12-05).

## Independent catalog consent (2026-12-05)

Strict optional `catalogPresentation` version 1 stores opaque 22-character base64url `presentationId`, positive safe revision, choice ID, literal confirm stage, kind, exact attempted name, nullable parent ID/name, source configuration digest, validated full vocabulary baseline and nullable `presentedAt`. The parser requires these bindings to match the enclosing choice. Its deadline is the conversation expiry. Missing/invalid metadata grants no authority. Delivery marking compares the saved row revision; Telegram `add: true` also requires discriminated current catalog evidence inside the transaction. Configuration and existing parent/child rows are locked before baseline/member/successor checks; catalog mutation and state transition commit or roll back together. No new table/migration is introduced. See [catalog controls](../features/natural-option-selection.md#independent-catalog-consent-2026-12-05) for callback, recovery and rollback contracts.

## Settings interaction metadata (2026-12-06)

Existing conversation JSONB can contain strict version-1 `settingsPresentation`: reference, presentation revision/screen, source configuration ID/hash, canonical target hash, expiry, nullable presented time, allowed actions and bounded ordered options. `settingsInteractionVersion` marks delivered scopes. Idle entry does not start a flow; it has a separate ten-minute validity. Successful activation atomically writes `settingsActivationReceipt` with reference, flow ID, configuration ID and commit time in idle. No SQL migration is required. See [settings consent and recovery](../features/contextual-settings-entry.md#activation-and-failure-recovery).

Sheet migration scope also uses the validated execution channel passed through the application activation port. Unmarked persisted WhatsApp candidates retain legacy confirmation and activation. Presence of either interaction-version or presentation metadata prevents a channel change from downgrading an already migrated flow; absence of channel context requires the migrated checks. The channel context adds no persisted field or SQL migration.

## Contextual file destination JSONB (2026-12-07)

Ordinary file candidates persist `settingsInteractionVersion: 2`, `origin: file` and strict `settingsFileChange` evidence: version 2, kind `file-change`, source configuration ID and SHA-256 fingerprint. The presentation adds the same discriminator to reference/revision/screen/source/target/expiry/delivery/actions/options. Canonical full-target hashing excludes only presentation evidence. `files` and `fileDiscovery` preserve bounded discovery ownership for back; file/sheet changes supersede downstream mappings/previews/catalogs/proposals. Activation independently validates the different presented file, source fingerprint and final consent, then versions destination/mappings/catalogs and idle receipt atomically. Old configuration and expense foreign keys stay intact; credentials are not promoted. Existing JSONB needs no SQL migration. See [file consent](../features/contextual-settings-entry.md#file-destination-interaction-2026-12-07).
