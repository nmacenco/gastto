# Audit remediation: medium and low priority improvements

## 🎯 Goal

Harden data handling and encryption, tighten workflow integrity, pay down architecture debt in the message worker, and raise the CI and hygiene baseline. This is plan 3 of 3 produced from the 2026-12-09 audit. Plans 1 ([critical](../2026_12_09-audit_critical_fixes/2026_12_09-audit_critical_fixes-plan.md)) and 2 ([high](../2026_12_09-audit_high_priority_fixes/2026_12_09-audit_high_priority_fixes-plan.md)) come first.

## 👀 Context

Audit findings covered by this plan (priority P2 and P3):

- Amount validation: the amount only has to be finite. This happens in [expenseExtraction.ts](../../../src/infrastructure/adapters/llm/expenseExtraction.ts) and [expense-review-payload.ts](../../../src/domain/value-objects/expense-review-payload.ts).
- Message deduplication is `exists` -> `add` -> `mark`, which is not atomic. Jobs are enqueued without a `jobId`. See [RouteIncomingMessage.ts](../../../src/application/use-cases/conversation/RouteIncomingMessage.ts) and [telegram.webhook.ts](../../../src/interfaces/http/routes/telegram.webhook.ts).
- Suspended status is not enforced in the main flow, and nothing sets `suspended` (no revoke CLI). See [approveAccessRequest.ts](../../../src/interfaces/cli/approveAccessRequest.ts).
- Retention:
  - BullMQ keeps jobs by count, not age (`removeOnComplete: 100`, `removeOnFail: 500`) in [buildDependencies.ts](../../../src/bootstrap/buildDependencies.ts).
  - Jobs carry `rawPayload` and `rawMessage`.
  - Postgres keeps `raw_message` and `operation_logs.payload` forever. See [schema/index.ts](../../../src/infrastructure/db/schema/index.ts).
- Encryption in [aes256gcm.ts](../../../src/infrastructure/security/aes256gcm.ts) and [TokenEncryptionAdapter.ts](../../../src/infrastructure/security/TokenEncryptionAdapter.ts):
  - there is a single key and no rotation.
  - there is no AAD.
  - the GCM IV is 16 bytes.
- Errors:
  - There are 31 `throw new Error` in domain and application.
  - Silent `.catch(() => undefined)` calls appear in [SettingsVocabularyFlow.ts](../../../src/application/use-cases/spreadsheet/SettingsVocabularyFlow.ts) and others.
  - There is a business invariant inside [DrizzleSpreadsheetConfigRepository.ts](../../../src/infrastructure/db/repositories/DrizzleSpreadsheetConfigRepository.ts).
- Application depends on `ioredis` and `bullmq` in 7 use-cases (for example `InitiateCloudConnection`, `HandleOAuthCallback`, `SendOAuthReminder`, `RouteIncomingMessage`). The `oauth:state:` key is hard-coded in 10 places.
- [message.worker.ts](../../../src/interfaces/workers/message.worker.ts) is 4497 lines:
  - `routeByState` alone is about 940 lines.
  - legacy and migrated branches coexist behind `migrated*` flags.
  - the lease renewal duplicates [UserProcessingLease.ts](../../../src/application/services/UserProcessingLease.ts).
- CI and tests:
  - no coverage thresholds in [vitest.config.ts](../../../vitest.config.ts).
  - no `format:check` in [ci.yml](../../../.github/workflows/ci.yml).
  - the [pre-commit](../../../.husky/pre-commit) hook rewrites files without re-staging them and runs the full suite.
  - integration tests are skipped silently, through two different flags.
  - several modules have no tests (inventory produced by the audit).
- Low security hygiene:
  - non-constant-time secret comparison in [telegramAuth.ts](../../../src/interfaces/http/middleware/telegramAuth.ts).
  - 4xx responses expose Zod details.
  - URL env variables are not validated.
  - OAuth has no PKCE.
  - mutating queries do not filter by `userId` in [DrizzleExpenseRecordRepository.ts](../../../src/infrastructure/db/repositories/DrizzleExpenseRecordRepository.ts) and others.
  - `chatId` appears in logs.
  - sheet names are unquoted in A1 ranges in [GoogleSheetsAdapter.ts](../../../src/infrastructure/adapters/sheets/GoogleSheetsAdapter.ts).
  - TLS is not enforced for DB and Redis.
  - local Redis is published on all interfaces in [docker-compose.yml](../../../docker-compose.yml).
- Supply chain and typing:
  - no `minimumReleaseAge` or `strictDepBuilds` in [pnpm-workspace.yaml](../../../pnpm-workspace.yaml).
  - no dependabot.
  - outdated dependencies.
  - ESLint lacks `switch-exhaustiveness-check`.
  - CLIs call `void cli().then()` without `.catch`.
  - 11 `as unknown as Record` casts on the state payload.
  - dead code in [InMemoryMappingCorrectionStateRepository.ts](../../../src/application/services/InMemoryMappingCorrectionStateRepository.ts).

Documentation to follow:

- [AGENTS.md](../../../AGENTS.md)
- [docs/engineering/quality-rules.md](../../../docs/engineering/quality-rules.md)
- [docs/architecture/config-env.md](../../../docs/architecture/config-env.md)
- [docs/architecture/data-model.md](../../../docs/architecture/data-model.md)
- [docs/testing/guidelines.md](../../../docs/testing/guidelines.md)
- [docs/adr/adr.md](../../../docs/adr/adr.md)
- [docs/typescript/](../../../docs/typescript/)

## 🪜 Phases

### Phase 1: Validate expense amount

Rules: CONTRACT-01, TEST-01.

Reject non-positive or absurd amounts from both the LLM and user corrections.

- [ ] Add env `MAX_EXPENSE_AMOUNT` (default 1000000000).
- [ ] Require `monto > 0` and `monto <= MAX_EXPENSE_AMOUNT` in the extraction schema and in the domain review payload value object.
- [ ] Add the copy `invalidAmount` to `expense.copies.ts`: "El monto tiene que ser mayor a 0 y razonable. ¿Me lo pasás de nuevo?"
- [ ] Add spec cases for the domain value object and the extraction schema:
  - 0 is rejected.
  - a negative amount is rejected.
  - an amount over the maximum is rejected.
  - a valid amount is accepted.
- [ ] Add a spec case to the correction flow: an invalid corrected amount triggers the copy.
- [ ] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### Phase 2: Atomic message deduplication and deterministic job ids

Rules: EFFECT-01, STATE-02.

A retried webhook or incoming job never enqueues the same message twice.

- [ ] Add `claim(channel, chatId, externalMessageId, ttlSeconds): Promise<boolean>` (atomic `SET NX EX`) to the processed message repository port and its Redis implementation.
- [ ] Use `claim` before enqueueing in `RouteIncomingMessage`. If the enqueue fails, release the claim so retries can proceed.
- [ ] Pass the deterministic `jobId` `{channel}:{chatId}:{externalMessageId}` to the `incoming-message` and `process-message` queue adds.
- [ ] Add spec cases:
  - concurrent duplicates enqueue once.
  - a retry after `markAsProcessed` fails does not re-enqueue.
  - an enqueue failure releases the claim.
- [ ] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### Phase 3: Enforce suspended users and add a revoke CLI

Rules: AUTH-01, DOC-01.

Operators can revoke access, and suspended users cannot use the bot.

- [ ] Check user status at the start of routing (`RouteIncomingMessage`). Suspended users get the copy `accountSuspended` ("Tu acceso a Gastto está suspendido. Si creés que es un error, contactanos.") and nothing is enqueued.
- [ ] Add the CLI `src/interfaces/cli/revokeAccess.ts` (UUID-validated, transactional) that sets `suspended`, and a `reactivate` option. Build it with `tsup` like the existing CLIs.
- [ ] Add specs for the routing check and the CLI use-case.
- [ ] Document the operator procedure in the access approval feature doc.
- [ ] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### Phase 4: Data retention for queues and raw messages

Rules: DATA-01, LOG-01, DOC-01.

Personal financial text does not live forever in Redis or Postgres.

- [ ] Change the BullMQ defaults to `removeOnComplete: { age: 3600, count: 100 }` and `removeOnFail: { age: 604800, count: 500 }`.
- [ ] Remove `rawPayload` from the incoming job payload if unused (verify consumers first). Keep only the fields the workers read.
- [ ] Add env `RAW_MESSAGE_RETENTION_DAYS` (default 90).
- [ ] Add a retention purge (CLI plus an optional repeatable BullMQ job) that nulls `raw_message` on soft-deleted `expense_records` and on records older than the retention period, and that prunes or redacts `operation_logs.payload` older than the retention period.
- [ ] Add a migration only if columns must become nullable. Take a manual `pg_dump` before running the first purge in production.
- [ ] Add specs for the purge repository (integration) and the queue options.
- [ ] Document the retention policy in `docs/architecture/data-model.md`.
- [ ] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### Phase 5: Encryption hardening with key rotation

Rules: DATA-01, ROLL-01.

Support key rotation, bind each ciphertext to its row, and use the standard GCM IV size.

- [ ] Add env `ENCRYPTION_KEYS` (an id-to-key map), keeping `ENCRYPTION_KEY` as the legacy key id `v1`.
- [ ] Add a migration with a `key_id` column (default `v1`) on `oauth_tokens` and `candidate_oauth_tokens`.
- [ ] New ciphertexts use a 12-byte IV, AAD `userId|provider|field` and the current key id. Decryption accepts legacy rows (16-byte IV, no AAD) based on the key id or format version.
- [ ] Add the CLI `reencryptTokens.ts` to rotate rows to the current key.
- [ ] Add specs:
  - new and legacy round-trip.
  - an AAD mismatch fails.
  - a wrong key id fails.
  - re-encryption is idempotent.
- [ ] Document the rotation procedure and rollback (old keys stay in the keyring until re-encryption completes).
- [ ] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### Phase 6: Error taxonomy and swallowed errors

Rules: ERROR-01, ARCH-02.

Inner layers throw typed errors, and no failure that changes the outcome is swallowed.

- [ ] Add typed errors in `src/domain/errors/`, for example `AccountDeletionLockError` (with `reason`) and `InvariantViolationError`. Replace the 31 `throw new Error` in domain and application.
- [ ] Move the "destination changes require settings activation" invariant from `DrizzleSpreadsheetConfigRepository` into the settings activation use-case or a domain policy, raising a typed error.
- [ ] Replace the silent `.catch(() => undefined)` in `SettingsVocabularyFlow.ts`, `SendOAuthReminder.ts` and `StartSettingsReauthorization.ts` with logged handling. Only send the reset copy when the transition succeeded.
- [ ] Add an ESLint `no-restricted-syntax` rule banning `new Error(` in `src/domain/**` and `src/application/**`.
- [ ] Update the affected specs.
- [ ] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### Phase 7: Ports for OAuth state and queues

Rules: ARCH-01.

Application no longer imports `ioredis` or `bullmq`.

Ports to add in `src/application/ports/`:

- `OAuthStateStore`: `save(state, payload, ttlSeconds)`, `load(state)` and `delete(state)`.
- `MessageQueuePort`: `enqueueProcessMessage(job, opts)`.
- `ReminderScheduler`: `schedule(job, delayMs)` and `cancel(jobId)`.

To-do:

- [ ] Add the three ports above.
- [ ] Implement them in `src/infrastructure/redis/`. Centralize the `oauth:state:` prefix in one module that is also used by `RedisRestoreReconciler`, `RedisRestoreInventory` and `AccountOperationalCleanup`.
- [ ] Refactor the 7 use-cases and their specs to depend on the ports.
- [ ] Confirm `rg "from 'ioredis'|from 'bullmq'" src/application` returns no results.
- [ ] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### Phase 8: Extract the message routing policy

Rules: ARCH-02, STATE-02, TEST-01.

Move the state-based routing decision out of the worker into application.

- [ ] Create `MessageRoutingPolicy.decide(input: { state, payload, message, scopes }): RouteDecision` in `src/application/services/`. `RouteDecision` is a discriminated union naming the target handler and its parsed payload.
- [ ] Parse the state payload once at the top, removing the repeated `parseExpenseCategoryChoice` calls.
- [ ] Replace the inline lease renewal in `message.worker.ts` (around lines 322-340) with `UserProcessingLease`.
- [ ] Add `MessageRoutingPolicy.spec.ts` with table-driven cases per FSM state, following the FSM checklist in `docs/testing/guidelines.md`.
- [ ] Keep `message.worker.spec.ts` green without behavior changes.
- [ ] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### Phase 9: Split message worker handlers per flow

Rules: ARCH-02, MAINT-01.

Turn the 4497-line worker into a thin pipeline plus per-flow modules.

- [ ] Move the handlers into `src/interfaces/workers/message/{onboarding,expense-review,undo,settings,clarification,access}.ts`, each exporting a handler keyed by `RouteDecision`.
- [ ] Leave `processMessageJob` as the pipeline: lease, load state, decide, dispatch.
- [ ] Remove the `migrated*` legacy branches whose migrated scope covers every channel, with explicit exit criteria in the PR.
- [ ] Split `message.worker.spec.ts` to follow the new modules.
- [ ] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### Phase 10: CI and test quality gates

Rules: TEST-01, TEST-02.

Enforce the documented coverage targets and make local hooks fast and correct.

- [ ] Add `coverage.thresholds` per glob in `vitest.config.ts`, using the TEST-02 targets:
  - domain 90
  - application 85
  - adapters 75
  - interfaces 70
- [ ] Switch CI to `pnpm test:coverage`.
- [ ] Add `pnpm format:check` to CI.
- [ ] Replace the pre-commit hook with `lint-staged` (`eslint --fix` and `prettier --write` on staged files). Move the full test run to `pre-push` or CI only.
- [ ] Unify the integration skip flags (`RUN_POSTGRES_INTEGRATION` and `isDockerAvailable`) into one helper that logs a visible warning when skipping. Move `src/**/*.integration.spec.ts` under `tests/integration/` where practical.
- [ ] Add tests for `spreadsheetRange.ts`, `categoryVocabularyPersistence.ts`, `current-data-query.ts` and `nvidiaStream.ts` (stream parsing and cancellation).
- [ ] Replace real waits with fake timers in `security-admission.integration.spec.ts` and `account-deletion-repository.integration.spec.ts`.
- [ ] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### Phase 11: Low-priority security hygiene

Rules: CONTRACT-01, AUTH-01, LOG-01, DOC-01.

Small hardening items, each with a focused spec.

- [ ] Compare the Telegram webhook secret with `crypto.timingSafeEqual` over SHA-256 digests.
- [ ] Map Fastify 4xx validation errors to `{ error: 'Bad Request' }`, logging the details server-side only.
- [ ] Validate `WEBHOOK_BASE_URL` and `GOOGLE_REDIRECT_URI` with `z.url()`, requiring `https:` in production.
- [ ] Require TLS in production: `rediss://` for `REDIS_URL`, and `sslmode=require` or `verify-full` for `DATABASE_URL`.
- [ ] Add PKCE (S256) to the Google OAuth flow, storing the `code_verifier` in the OAuth state payload.
- [ ] Add a `userId` filter to the mutating queries that already receive it (`DrizzleExpenseRecordRepository.softDeleteWithAudit`, `DrizzleUserCategoryRepository`, `DrizzleUserSubcategoryRepository`, `DrizzleSettingsVocabularyCommit`).
- [ ] Log hashed or internal user ids instead of raw Telegram `chatId` in `TelegramMessengerAdapter`.
- [ ] Quote sheet names in every A1 range in `GoogleSheetsAdapter`, using one shared helper.
- [ ] Bind local Redis to `127.0.0.1` in `docker-compose.yml` and pin the ngrok image version.
- [ ] Write an ADR evaluating the `drive.file` scope with Google Picker versus the current `drive.readonly`.
- [ ] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### Phase 12: Supply chain, typing and repository hygiene

Rules: TS-01, MAINT-01.

Raise the static analysis and dependency baseline and remove leftovers.

- [ ] Add `minimumReleaseAge: 1440` and `strictDepBuilds: true` to `pnpm-workspace.yaml`. Review whether `ssh2` and `cpu-features` builds are needed.
- [ ] Add `.github/dependabot.yml` for npm and GitHub Actions.
- [ ] Apply patch and minor updates: `@sentry/node`, `fastify`, `openai`, `@anthropic-ai/sdk` and the `@fastify/*` packages. Plan major upgrades (`bullmq`, `ioredis`, `postgres`, `dotenv`) separately.
- [ ] In ESLint, enable `@typescript-eslint/switch-exhaustiveness-check` as an error and `no-non-null-assertion` as a warning. Rename the config to `eslint.config.mjs`.
- [ ] Add `.catch` handlers with a non-zero exit to the CLI entry points.
- [ ] Type the conversation state payload as a discriminated union per FSM state, removing the 11 `as unknown as Record<string, unknown>` casts.
- [ ] Delete `InMemoryMappingCorrectionStateRepository.ts`. Add `knip` and a CI step for unused exports.
- [ ] Locally remove the stray untracked `--version/` and `tsconfig.node.tsbuildinfo` from the repository root. This is not a repository change.
- [ ] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

## ⏭️ Next step

After plans 1 and 2 are merged, start with Phase 1: validate the expense amount.
