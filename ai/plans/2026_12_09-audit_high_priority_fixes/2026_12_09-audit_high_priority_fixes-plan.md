# Audit remediation: high priority fixes

## 🎯 Goal

Close the high-priority findings of the 2026-12-09 audit:

- external HTTP calls without timeouts
- suppressed type checks in the composition root
- a shared rate-limit bucket behind the Fly proxy
- operator mail flooding
- unverified Google account binding
- develop environment exposure
- reachable unsupported capabilities

This is plan 2 of 3. Plan 1 ([critical fixes](../2026_12_09-audit_critical_fixes/2026_12_09-audit_critical_fixes-plan.md)) should be merged first.

## 👀 Context

Audit findings covered by this plan (priority P1):

**HTTP timeouts.** `fetch` calls have no `signal` in these adapters:

- [GoogleSheetsAdapter.ts](../../../src/infrastructure/adapters/sheets/GoogleSheetsAdapter.ts) (9 calls)
- [ExcelOnlineAdapter.ts](../../../src/infrastructure/adapters/sheets/ExcelOnlineAdapter.ts) (6 calls)
- [GoogleDriveFileDiscoveryAdapter.ts](../../../src/infrastructure/adapters/drive/GoogleDriveFileDiscoveryAdapter.ts)
- [TelegramMessengerAdapter.ts](../../../src/infrastructure/adapters/telegram/TelegramMessengerAdapter.ts)
- [TelegramWebhookConfigurator.ts](../../../src/infrastructure/adapters/telegram/TelegramWebhookConfigurator.ts)
- [GoogleDriveOAuthAdapter.ts](../../../src/infrastructure/adapters/oauth/GoogleDriveOAuthAdapter.ts) (except revoke)

A hung provider blocks a BullMQ worker slot.

**Suppressed type checks.** 23 `@ts-expect-error` in [buildDependencies.ts](../../../src/bootstrap/buildDependencies.ts). The cause is `DrizzleDatabase = ReturnType<typeof drizzle>` in [types.ts](../../../src/bootstrap/types.ts), which lacks the schema generic.

**Shared rate-limit bucket.** [securityAdmission.ts](../../../src/interfaces/http/middleware/securityAdmission.ts) keys the limiter on `req.raw.socket.remoteAddress`. Behind fly-proxy every client shares one bucket, so about 60 req/min to `/auth/google/callback` blocks every user's OAuth.

**Operator mail flooding.** Each new email from an unapproved user creates a new access request and an operator email. See [message.worker.ts](../../../src/interfaces/workers/message.worker.ts) lines 919-1003 and [DrizzleAccessRequestRepository.ts](../../../src/infrastructure/db/repositories/DrizzleAccessRequestRepository.ts).

**Google account binding.** [HandleOAuthCallback.ts](../../../src/application/use-cases/spreadsheet/HandleOAuthCallback.ts) never checks which Google account authorized. Scopes are `drive.readonly` plus `spreadsheets`. A forwarded authorization link can bind a victim's Drive to the attacker's account.

**Develop environment exposure.** [fly.develop.toml](../../../fly.develop.toml) runs `NODE_ENV=development`, which exposes Swagger UI through [createFastify.ts](../../../src/bootstrap/createFastify.ts). `message.worker.ts:1818` enables account deletion by default outside production using `process.env`.

**Unsupported capabilities.**

- [registerWorkers.ts](../../../src/bootstrap/registerWorkers.ts) wires `whatsapp` to the Telegram adapter.
- `ExcelOnlineAdapter.appendRow` and `deleteRow` are not implemented, but the `microsoft` provider is selectable.
- `adapters/whatsapp` and `adapters/excel` are empty folders.

Documentation to follow:

- [AGENTS.md](../../../AGENTS.md)
- [docs/engineering/quality-rules.md](../../../docs/engineering/quality-rules.md)
- [docs/architecture/config-env.md](../../../docs/architecture/config-env.md)
- [docs/architecture/data-model.md](../../../docs/architecture/data-model.md)
- [docs/testing/guidelines.md](../../../docs/testing/guidelines.md)
- [docs/adr/adr.md](../../../docs/adr/adr.md)

## 🪜 Phases

### Phase 1: HTTP timeouts on external calls

Rules: EFFECT-01, ERROR-01.

Every outbound HTTP call gets a bounded timeout, and an abort maps to the adapter's existing network error.

Public contracts:

- `fetchWithTimeout(input: string | URL, init: RequestInit, timeoutMs: number): Promise<Response>` in `src/infrastructure/http/fetchWithTimeout.ts`. It combines a caller `signal` with `AbortSignal.timeout`.
- Env `EXTERNAL_HTTP_TIMEOUT_MS` (default 15000).
- Test suites:
  - `fetchWithTimeout.spec.ts`:
    - resolves before the timeout.
    - aborts after the timeout with a typed timeout error.
    - respects the caller signal.
  - Adapter specs (one case per adapter family):
    - Sheets: a timeout maps to `SpreadsheetError` with code `network`.
    - Drive discovery: a timeout maps to its network error.
    - Telegram: a timeout maps to its send error.
    - OAuth: a timeout maps to its token exchange error.

To-do:

- [ ] Create the helper and its spec.
- [ ] Replace raw `fetch` in the 6 adapters listed in Context, passing the configured timeout.
- [ ] Map abort and timeout errors to each adapter's existing network or uncertain-outcome error, so callers keep their current retry semantics. Treat a timed-out `appendRow` as an uncertain outcome per EFFECT-01, not as a definite failure.
- [ ] Add the env variable to `env.schema.ts`, `.env.example` and `docs/architecture/config-env.md`.
- [ ] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### Phase 2: Remove type suppressions in the composition root

Rules: TS-01.

Re-enable type checking of repository wiring.

- [ ] Type `DrizzleDatabase` in `src/bootstrap/types.ts` as `PostgresJsDatabase<typeof schema>` (the type repositories already expect).
- [ ] Remove the 23 `@ts-expect-error` comments in `buildDependencies.ts`, and fix any real mismatch that surfaces.
- [ ] Confirm `rg "@ts-expect-error" src` returns no results.
- [ ] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### Phase 3: Real client IP for HTTP security admission

Rules: CONTRACT-01, ARCH-01, ROLL-01.

Rate limiting must count per real client, without trusting arbitrary forwarding headers.

Public contracts:

- Env `TRUSTED_CLIENT_IP_HEADER` (optional, for example `fly-client-ip`). When unset, the behavior is unchanged (socket address).
- `resolveClientIp(req: FastifyRequest, trustedHeader: string | undefined): string` in `src/interfaces/http/middleware/`.
- Interface `SecurityLimiter` (`admit(route, key, limit, windowMs)`). `securityAdmission` depends on it instead of `RedisSecurityLimiter`.
- Test suites:
  - `resolveClientIp.spec.ts`:
    - the header is used when configured.
    - the header is ignored when not configured.
    - a malformed or multi-value header falls back to the socket address.
  - `securityAdmission.spec.ts`: two different client IPs get independent buckets.

To-do:

- [ ] Add the resolver, the interface and the env variable.
- [ ] Update `securityAdmission` and `registerRoutes.ts` wiring.
- [ ] Set `TRUSTED_CLIENT_IP_HEADER = "fly-client-ip"` in the `[env]` of `fly.toml` and `fly.develop.toml`.
- [ ] Document it in `docs/architecture/config-env.md`. Add the pending manual check to the PR: after deploy, verify that Redis limiter keys show distinct client keys.
- [ ] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### Phase 4: Throttle access requests and operator mail

Rules: AUTH-01, EFFECT-01, LOG-01.

An unapproved user cannot generate unbounded access requests or operator emails.

Public contracts:

- Env:
  - `ACCESS_REQUEST_DAILY_LIMIT` (default 3).
  - `OPERATOR_NOTICE_MIN_INTERVAL_SECONDS` (default 300, global).
- Copy in `access.copies.ts`:
  - `accessRequestThrottled`: "Ya recibimos tu solicitud de acceso. Te avisaremos cuando sea revisada."
- Test suite for the access request flow (in the use-case spec or `message.worker.spec.ts`):
  - the first request creates a request and notifies the operator.
  - requests over the daily limit reply with the copy, create no request and send no mail.
  - a second notice inside the minimum interval is not mailed, but the request is still stored.

To-do:

- [ ] Reuse the Redis counter from plan 1 (`RedisUserMessageRateLimiter` pattern), or a small dedicated limiter port, for per-user request counts and the global notice interval.
- [ ] Apply the limits in the access-request handling path, before `operatorMail.sendAccessRequestNotice`.
- [ ] Log `ACCESS_REQUEST_THROTTLED` with `userId` only.
- [ ] Add the env variables and the docs.
- [ ] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### Phase 5: Bind the Google account on OAuth callback

Rules: AUTH-01, CONTRACT-01, DATA-01, ROLL-01, DOC-01.

Know and show which Google account was linked, and reject accounts that do not match the approved email.

Public contracts:

- OAuth scopes add `openid` and `email`.
- `GoogleDriveOAuthAdapter.exchangeCode` returns `linkedAccountEmail: string | null`. The email comes from the `id_token` received directly from Google's token endpoint over TLS; only `email` and `email_verified` are decoded.
- Database: a new nullable column `linked_account_email` on `oauth_tokens` and `candidate_oauth_tokens`, added through a new Drizzle migration. Existing rows stay null.
- Copies in `onboarding.copies.ts` or `settings.copies.ts`:
  - `oauthLinkedAccount`: "Conectaste la cuenta de Google {email}."
  - `oauthAccountMismatch`: "La cuenta de Google {email} no coincide con el email aprobado para tu acceso. Volvé a conectar usando la cuenta correcta."
- Test suite `HandleOAuthCallback.spec.ts` (new cases):
  - the matching email links and the success copy includes the email.
  - with approval enabled, a mismatched email revokes the token, stores nothing and returns the mismatch outcome.
  - with approval disabled, any verified email links.
  - an `email_verified=false` account is rejected.
  - a missing `id_token` keeps the current behavior, with a warn log.

To-do:

- [ ] Generate the migration with `pnpm db:generate`. Do not edit merged migrations.
- [ ] Update the schema, the repositories and the data-model doc.
- [ ] Extend the adapter and the callback use-case. Look up the approved access request email through the existing access request repository.
- [ ] Revoke tokens on mismatch using the adapter's existing revoke.
- [ ] Update the copies and their specs.
- [ ] Document the flow change in the OAuth feature doc. Pending manual step: update the Google Cloud consent screen scopes before deploy.
- [ ] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### Phase 6: Harden the develop environment and feature flags

Rules: CONTRACT-01, CAP-01, DOC-01, ROLL-01.

Public environments run in production mode. Features are toggled through validated env flags, not `NODE_ENV` or `process.env`.

Public contracts:

- Env:
  - `ENABLE_API_DOCS` (boolean, default false) controls swagger-ui registration.
  - `ACCOUNT_DELETION_ENABLED` (boolean, default false) is passed from bootstrap to the message worker.
- Test suites:
  - `createFastify.spec.ts`: docs are registered only when `ENABLE_API_DOCS` is true.
  - Message worker: account deletion is disabled unless the flag is set.

To-do:

- [ ] Replace the `NODE_ENV !== 'production'` swagger-ui condition in `createFastify.ts` with `ENABLE_API_DOCS`.
- [ ] Remove the `process.env.NODE_ENV` fallback at `message.worker.ts:1818`. Make `accountDeletionEnabled` required and set it from env in bootstrap.
- [ ] Set `NODE_ENV = "production"` in `fly.develop.toml`. Pending manual step: the develop Fly secrets must set `ACCESS_APPROVAL_ENABLED=true` and the admin credentials (plan 1 phase 4), plus `ACCOUNT_DELETION_ENABLED` if develop needs it.
- [ ] Update `.env.example` and `docs/architecture/config-env.md`.
- [ ] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### Phase 7: Fail fast on unsupported capabilities

Rules: CAP-01, ERROR-01.

Unimplemented channels and providers must fail explicitly, never silently use another integration.

Public contracts:

- `UnsupportedMessengerAdapter` implementing the messenger port. It throws `UnsupportedChannelError` (a new class in `src/domain/errors/`).
- The Microsoft destination is blocked for expense registration and undo through a capability check that returns a typed outcome.
- Copy `providerNotSupportedYet`: "Todavía no podemos registrar gastos en Excel Online. Por ahora usá una planilla de Google Sheets."
- Test suites:
  - `registerWorkers`/bootstrap: the `whatsapp` channel resolves to the unsupported adapter.
  - Register/undo: the `microsoft` provider returns the unsupported outcome without calling the spreadsheet port.

To-do:

- [ ] Add the error class and the adapter, and wire them in `registerWorkers.ts` (remove the TODO).
- [ ] Add the capability check in the destination selection, registration and undo use-cases.
- [ ] Delete the empty `src/infrastructure/adapters/whatsapp/` and `src/infrastructure/adapters/excel/` folders.
- [ ] Update the feature docs that mention Excel or WhatsApp support.
- [ ] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

## ⏭️ Next step

After plan 1 is merged, start with Phase 1: add timeouts to every external HTTP call.
