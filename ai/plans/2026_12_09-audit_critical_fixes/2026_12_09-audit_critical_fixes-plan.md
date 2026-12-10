# Audit remediation: critical fixes

## 🎯 Goal

Restore a green CI (integration tests, test typecheck and dependency audit), bound LLM abuse and cost per user, and make undo unable to delete the wrong spreadsheet row. This is plan 1 of 3 produced from the 2026-12-09 security and quality audit.

## 👀 Context

Audit findings covered by this plan (priority P0):

- The dependency audit gate fails: `pnpm audit --prod` reports 1 high and 4 moderate advisories through `@fastify/swagger-ui > @fastify/static > glob@14.0.3 > minimatch@11.0.3`. The override `'@fastify/static>glob': '^14.0.2'` resolves to a vulnerable version.
- The test suite is red: 10 failures in one integration spec (5 timeouts, 5 "webhook did not enqueue"). The same spec has 15 type errors.
- `tests/**` is excluded from both `tsc` and `eslint`, which hides 40 type errors in 6 integration specs.
- `ACCESS_APPROVAL_ENABLED` defaults to `false`, and there is no per-user rate limit or daily quota. Anyone can `/start` the bot and generate unbounded LLM cost. The incoming queue runs with `concurrency: 1` by design (ADR-011 FIFO), so one flooding user delays everyone.
- Undo deletes the stored `rowIndex` without reading the row first. If the sheet was sorted or rows were inserted, a different expense is deleted silently.

Decisions taken with the user:

- Vulnerable dependencies: bump overrides and patch versions. `@fastify/swagger-ui` stays a dependency.
- LLM abuse: both controls. Fail fast in production when approval is disabled, and add a per-user burst limit plus daily quota before enqueue.
- Undo: verify the row content before deleting. No change to the user's sheet layout.

Files and folders:

- [pnpm-workspace.yaml](../../../pnpm-workspace.yaml), [package.json](../../../package.json), [scripts/security/audit.mjs](../../../scripts/security/audit.mjs).
- [.github/workflows/ci.yml](../../../.github/workflows/ci.yml), [tsconfig.json](../../../tsconfig.json), [eslint.config.js](../../../eslint.config.js), [vitest.config.ts](../../../vitest.config.ts).
- [tests/integration/semantic-router-expense-flows.integration.spec.ts](../../../tests/integration/semantic-router-expense-flows.integration.spec.ts) and the other specs under [tests/integration/](../../../tests/integration/).
- [src/interfaces/http/routes/telegram.webhook.ts](../../../src/interfaces/http/routes/telegram.webhook.ts).
- [src/config/env.schema.ts](../../../src/config/env.schema.ts), [.env.example](../../../.env.example).
- [src/application/use-cases/conversation/RouteIncomingMessage.ts](../../../src/application/use-cases/conversation/RouteIncomingMessage.ts), [src/interfaces/workers/incomingMessage.worker.ts](../../../src/interfaces/workers/incomingMessage.worker.ts).
- [src/infrastructure/redis/RedisSecurityLimiter.ts](../../../src/infrastructure/redis/RedisSecurityLimiter.ts): reference for the atomic Redis counter pattern.
- [src/application/ports/](../../../src/application/ports/), [src/bootstrap/buildDependencies.ts](../../../src/bootstrap/buildDependencies.ts).
- [src/application/copies/access.copies.ts](../../../src/application/copies/access.copies.ts), [src/application/copies/expense.copies.ts](../../../src/application/copies/expense.copies.ts).
- [src/application/use-cases/expense/UndoLastExpense.ts](../../../src/application/use-cases/expense/UndoLastExpense.ts), [src/application/use-cases/expense/RegisterExpense.ts](../../../src/application/use-cases/expense/RegisterExpense.ts) (`buildRow` and column mappings), [src/domain/ports/services.ts](../../../src/domain/ports/services.ts) (`SpreadsheetPort.readRows`).

Documentation to follow:

- [AGENTS.md](../../../AGENTS.md), [docs/engineering/quality-rules.md](../../../docs/engineering/quality-rules.md), [docs/testing/guidelines.md](../../../docs/testing/guidelines.md), [docs/architecture/config-env.md](../../../docs/architecture/config-env.md), [docs/adr/adr.md](../../../docs/adr/adr.md) (ADR-004, ADR-006, ADR-011).

## 🪜 Phases

### Phase 1: Patch vulnerable production dependencies

Rules: SCOPE-01, TEST-02, ROLL-01.

Bump the vulnerable transitive dependencies so the existing `security:audit` CI gate passes again. This needs no code change.

- [x] Update overrides in `pnpm-workspace.yaml`: `glob` to `^14.0.6` or later and `minimatch` to `^11.0.8` or later (patched versions). Added `'glob>minimatch': '^11.0.8'` and raised the dev-only `minimatch`/`glob` overrides to the same floors. The lockfile resolves `glob@14.0.9` and `minimatch@11.0.12`.
- [x] Update `@fastify/swagger-ui` and `@fastify/static` to their latest patch versions in `package.json`. Exception: `@fastify/static` is not a direct dependency. `@fastify/swagger-ui` is now `^6.1.5`, and the lockfile refreshes its transitive `@fastify/static` to `10.1.12` (latest 10.x; 11.0.0 is a major outside swagger-ui's `^10.1.0` range).
- [x] Run `pnpm install` and confirm `pnpm audit --prod` reports no advisories. Result: "No known vulnerabilities found".
- [x] Run `pnpm security:audit` and `pnpm security:audit:all` and record the results. Both report "0 dependency paths; 0 without exception"; `pnpm security:test` passes 6/6. `security:audit:all` was also failing on a dev-only path (`eslint>cross-spawn@7.0.6`: 1 critical, 2 high). The lockfile now resolves `cross-spawn@7.1.2` inside eslint's declared `^7.0.6` range, with no override.
- [x] Start the app in development and confirm `/documentation` still renders (swagger-ui is unchanged in behavior). Exception: `pnpm dev` could not start without a local Redis. Instead, `createFastify` with `NODE_ENV=development` and `inject` returned 200 for `/documentation`, `/documentation/json`, `swagger-ui.css` and `swagger-ui-bundle.js`, and 302 for `/documentation/static/index.html` (the plugin's redirect). The browser render was not checked manually.
- [x] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any. Both exit 0.
- [x] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase. The user asked to continue.

### Phase 2: Repair the semantic router expense flows integration spec

Rules: TEST-01, TEST-02, CONTRACT-01.

Bring `semantic-router-expense-flows.integration.spec.ts` back in line with current contracts and confirm the failures are harness drift, not a production regression.

- [x] Reproduce the 10 failures with `pnpm vitest run tests/integration/semantic-router-expense-flows.integration.spec.ts` and record them. On 2026-12-10, at `2bf6e36`, the spec passed alone (99 cases). The full `pnpm test` had 4 failures, all `Test timed out in 5000ms` (5.7–7.9 s): payment mapping (file, sheet), file link commit, and local-only payment review (file). A fifth failure, `scripts/quality/file-size-ratchet.test.mjs` ("No test suite found"), came from vitest collecting a `node --test` file.
- [x] Investigate the 5 "expected [] to have a length of 1" failures in `deliverWebhook`. Compare the harness wiring with the current dependencies of `telegram.webhook.ts` (for example the missing `messaging` dependency). If the route itself regressed, fix the route and add a focused regression test in its unit spec. These failures no longer reproduce. The route uses `messaging` only when `accountDeletionGate` returns `unknown`, and the harness does not wire that gate. The missing dependency was type drift, not a route regression, so the route and its unit spec are unchanged.
- [x] Update the harness to the current contracts: the webhook deps, the interpret and corrector contracts (the missing `registerExpenseInterpret`), and the `changedFields` and `monto` types. Changes: the harness mocks are typed from `SemanticRouterPort['decide']`, `LLMPort['extractExpense']` and `LLMPort['interpretCorrection']`; the settings decision is typed `ConversationDecision`; the OAuth admission stub uses a local spy instead of `as never`; and the webhook deps include `messaging`. The spec now has 0 type errors (15 before). The `registerExpenseInterpret` error is in `semantic-router-shadow-pipeline`, which Phase 3 covers.
- [x] Set an explicit `testTimeout` on the slow `describe` blocks so they no longer hit the 5000 ms default. The suite's single `describe` uses `{ timeout: 20_000 }`. `vitest.config.ts` also excludes `scripts/quality/**`, the same way it already excludes `scripts/security/**`.
- [x] Run the full `pnpm test` with Docker available and confirm 0 failures. Results:
  - `pnpm test` locally: 225 files passed and 13 skipped; 3643 tests passed and 139 skipped.
  - Integration specs alone (`pnpm vitest run tests/integration`): 17 files, 202 tests passed.
  - The CI configuration (`RUN_POSTGRES_INTEGRATION=true pnpm test --maxWorkers=4`): 238 files and 3782 tests passed, 0 skipped.
  - Remaining risk: without `RUN_POSTGRES_INTEGRATION`, `isDockerAvailable()` silently skips Docker suites when `docker info` fails under local load. CI is unaffected, because the flag turns that into a failure.
- [x] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any. Both exit 0, and `prettier --check` passes on the changed files.
- [x] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase. The user asked to continue.

### Phase 3: Typecheck and lint the tests folder

Rules: TS-01, TEST-02.

Stop `tests/**` from drifting away from production contracts without anyone noticing.

- [x] Add `tsconfig.test.json` extending `tsconfig.json` and including `src/**/*` and `tests/**/*` with `noEmit`. It also sets `rootDir: "."`, because the base `rootDir` is `./src`.
- [x] Add the script `typecheck:tests` (`tsc -p tsconfig.test.json --noEmit`) to `package.json`.
- [x] Remove the `tests/**` ignore from `eslint.config.js` and extend the `lint` script glob to `tests/**/*.ts`. Also: `parserOptions.project` points to `tsconfig.test.json`; `tests/**/*.ts` gets the project rules and the test-file `ban-ts-comment` override; and `lint:fix` uses the same globs.
- [x] Fix the remaining type errors (about 40 before phase 2) in `shadow-pipeline`, `DrizzleOAuthTokenRepository`, `financial-action-context`, `control-flows` and `option-selection` integration specs, without `@ts-expect-error` or `as any`. The 25 errors were fixed as follows:
  - Legacy undo/retry authorizations now pass `kind: 'text'`. Runtime behavior is unchanged: a missing `kind` already took the text branch.
  - Mocks are typed from their ports, and the shadow harness exposes `registerExpenseInterpret`.
  - The removed `CloudStoragePort.getFileById` is dropped from the fixture.
  - The raw OAuth row is typed through the `postgres` generic and narrowed with a guard.
  - The webhook deps include `messaging`.
- [x] Fix any new lint errors reported in `tests/**`. All 51 errors were fixed in code, following the `src/` spec conventions, with no rule relaxed and no `eslint-disable`:
  - Promise-returning functions replace `async` functions without `await`.
  - Assertions use local spies instead of unbound port methods.
  - Asymmetric matchers are typed (`expect.any(String) as string`).
  - Queue and worker job data is typed.
  - The `await` on the synchronous `Worker.isPaused()` is removed.
  - Unused imports are removed.
- [x] Add a `pnpm typecheck:tests` step to `.github/workflows/ci.yml` next to `pnpm typecheck`.
- [x] Document the new script in the commands section of `AGENTS.md`. The `pnpm lint` description now names `tests/`, and the TS-01 enforcement text in `quality-rules.md` no longer lists the tests typecheck as planned. TS-01 stays `partial`, because casts remain a review concern.
- [x] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any. `lint`, `typecheck` and `typecheck:tests` exit 0. `RUN_POSTGRES_INTEGRATION=true pnpm test --maxWorkers=4`: 238 files and 3782 tests passed. `prettier --check` passes on the changed test and config files. `AGENTS.md` and `quality-rules.md` were already unformatted at HEAD and are outside `format:check` (`src/**` only).
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### Phase 4: Fail fast without access approval in production

Rules: AUTH-01, CONTRACT-01, ROLL-01, DOC-01.

Production must not start with open self-registration.

- [ ] In `src/config/env.schema.ts`, add a refinement: when `NODE_ENV` is `production`, `ACCESS_APPROVAL_ENABLED` must be `true`. The startup error lists only the field name, consistent with existing env errors.
- [ ] Add env schema spec cases:
  - `production` with approval `false` is rejected.
  - `production` with approval `true` (and the required admin credentials) is accepted.
  - `development` with approval `false` is accepted.
  - `test` with approval `false` is accepted.
- [ ] Update `.env.example` comments and `docs/architecture/config-env.md` to state the production requirement.
- [ ] Add a release note to the PR description: the Fly secrets of every environment with `NODE_ENV=production` must set `ACCESS_APPROVAL_ENABLED=true` and the admin credentials before deploying. This is a pending manual release step.
- [ ] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### Phase 5: Per-user message rate limit and daily quota

Rules: ARCH-01, EFFECT-02, LOG-01, TEST-01, DOC-01.

Limit how many messages each user can push into the LLM pipeline. The check happens before `process-message` is enqueued, so blocked messages never reach the LLM.

Public contracts:

- Application port `UserMessageRateLimiter` in `src/application/ports/UserMessageRateLimiter.ts`:
  - `admit(userId: string): Promise<UserMessageAdmission>`
  - `type UserMessageAdmission = { allowed: true } | { allowed: false; reason: 'burst' | 'daily_quota'; retryAfterSeconds: number; firstRejectionInWindow: boolean }`
- Infrastructure `RedisUserMessageRateLimiter` in `src/infrastructure/redis/`:
  - Atomic Lua `INCR` + `EXPIRE` on the keys `ratelimit:user:{userId}:burst` and `ratelimit:user:{userId}:day:{YYYYMMDD}`.
  - A `SET NX` notice marker per window drives `firstRejectionInWindow`.
- Env:
  - `USER_MESSAGE_BURST_LIMIT` (default 20).
  - `USER_MESSAGE_BURST_WINDOW_SECONDS` (default 60).
  - `USER_DAILY_MESSAGE_QUOTA` (default 500).
- Copies in `access.copies.ts`:
  - `rateLimitedBurst`: "Estás enviando mensajes muy rápido. Esperá un momento y volvé a intentarlo."
  - `dailyQuotaReached`: "Llegaste al límite diario de mensajes. Podés seguir mañana."
- Test suites:
  - `RedisUserMessageRateLimiter.spec.ts`:
    - allows under the limit.
    - blocks at the burst limit.
    - blocks at the daily quota.
    - the window expires.
    - `firstRejectionInWindow` is true only once.
  - `RouteIncomingMessage.spec.ts` (new cases):
    - allowed message is enqueued.
    - burst-blocked message is not enqueued and a notice is sent once.
    - quota-blocked message is not enqueued.
    - a limiter error fails open with a warn log and the message is enqueued.
    - `/start` and callback replies follow the same policy.

To-do:

- [ ] Add the port and export it from `src/application/ports/index.ts`.
- [ ] Implement `RedisUserMessageRateLimiter` reusing the Lua and key conventions of `RedisSecurityLimiter`.
- [ ] Add the env variables to `env.schema.ts` and `.env.example`, with positive-integer validation.
- [ ] Inject the limiter into `RouteIncomingMessage` from `buildDependencies.ts` and call `admit` after identity resolution and before enqueueing.
- [ ] When blocked, send the copy only when `firstRejectionInWindow` is true. Log `USER_RATE_LIMITED` with `userId` and `reason` only, never message text.
- [ ] Include the new Redis keys in `AccountOperationalCleanup` and the Redis restore inventory, if they enumerate key prefixes.
- [ ] Add the test suites listed above.
- [ ] Document the limits in `docs/architecture/config-env.md` and in the relevant feature doc under `docs/features/`.
- [ ] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### Phase 6: Verify row content before undo deletion

Rules: EFFECT-01, READ-01, STATE-01, TEST-01.

Undo must only delete the row if it still contains the expense being undone.

Public contracts:

- `UndoLastExpenseOutput` gains the error type `'ROW_MISMATCH'` in the existing `{ status: 'deletion_failed', errorType }` outcome.
- Copy in `expense.copies.ts`:
  - `undoRowMismatch`: "No pude deshacer el gasto porque la fila de la planilla cambió (puede que la hayas ordenado o editado). Revisala y borralo manualmente si hace falta."
- Test suite `UndoLastExpense.spec.ts` (new cases):
  - Matching row: deletes the row and soft-deletes the record.
  - Mismatched amount: does not call `deleteRow`, finalizes the claim and returns `ROW_MISMATCH`.
  - Empty row: does not call `deleteRow` and returns `ROW_MISMATCH`.
  - Row read failure: does not call `deleteRow` and returns the existing retryable error path.
  - A date or concept column that is not mapped is ignored in the comparison.

To-do:

- [ ] Inject the column mappings repository into `UndoLastExpense`. It is already used by `RegisterExpense`.
- [ ] Before `assertCanStartFinancialEffect`, read the target row with `SpreadsheetPort.readRows(fileId, "'<sheet>'!A{row}:{lastCol}{row}")`, quoting the sheet name and escaping `'`.
- [ ] Compare the mapped amount cell (and the date and concept cells when mapped) with the expense record, normalizing numbers and locale formatting with the same helpers `buildRow` uses.
- [ ] On mismatch or empty row, finalize the claim to `IDLE`, log `UNDO_ROW_MISMATCH` (ids only) and return `ROW_MISMATCH`.
- [ ] Map `ROW_MISMATCH` to `undoRowMismatch` in the presenter or worker that renders undo outcomes.
- [ ] Add the test cases listed above.
- [ ] Update the undo feature doc under `docs/features/` with the new safety check.
- [ ] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

## ⏭️ Next step

Phases 1–3 are implemented. After the user's review, continue with Phase 4: add the production refinement for `ACCESS_APPROVAL_ENABLED` in `env.schema.ts`.
