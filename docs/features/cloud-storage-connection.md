# Cloud Storage Connection

When Telegram access approval is enabled, an approved local email association and exact `continuar` precede the initial Google OAuth link. The callback retains its existing state/nonce checks. Account replacement through settings uses a separate encrypted candidate credential and requires selecting a new destination before promotion. See [Telegram access approval](./telegram-access-approval.md).

The callback registers durable account work after its per-user lock is acquired and keeps that registration through code exchange, credential persistence, and flow finalization. Account deletion confirmation may open the barrier while an earlier callback is running, but erasure waits for its registration to clear. Once the deletion barrier exists, a later callback returns a controlled failure before exchanging an authorization code or writing a credential.

## Overview

The Cloud Storage Connection feature enables users to link their spreadsheet (Google Drive or OneDrive) during the conversational onboarding flow. For the MVP, only **Google Drive** is supported. Selecting OneDrive returns a friendly "coming soon" message.

## Scope

- **In scope:** Google Drive OAuth2 authorization, encrypted token lifecycle and transparent access-token refresh, CSRF state management, reminder scheduling, OAuth callback handling, user cancellation during the OAuth flow.
- **Out of scope:** OneDrive adapter, file/sheet/mapping selection.

During initial onboarding, the explicit `cancelar`, `salir`, `cancel`, and `exit` commands leave `ONBOARDING_START` or `ONBOARDING_DRIVE` through a guarded transition to `IDLE`. For an active OAuth nonce, reminder and nonce cleanup happen after the transition commits, so a stale callback cannot revive the canceled flow. `empezar` from `IDLE` restarts an incomplete setup.

With access approval enabled, exact `continuar` in `ONBOARDING_DRIVE` rotates the authorization nonce via a guarded self-transition and provides a new link. The previous nonce and reminder are cleaned up after the new revision commits. A denied or expired authorization can use this path; a callback for the old revision cannot complete the renewed or cancelled flow. If credentials disappear during another active flow, the user is instructed to cancel that flow explicitly before requesting a new link.

## FSM States

| State              | Description                                                         | Next                                                                                                 | Payload                                 |
| ------------------ | ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `ONBOARDING_START` | User is asked to choose a cloud provider                            | `ONBOARDING_DRIVE` (Google) or stays here (invalid / OneDrive), self-transition to set `promptShown` | `{ promptShown: boolean }`              |
| `ONBOARDING_DRIVE` | User has received the Google auth link and is expected to authorize | `ONBOARDING_FILE` (callback success), `IDLE` (cancel), self-transition (`SendOAuthReminder`)         | `{ provider: 'google', state: string }` |

## OAuth Flow Sequence

Voluntary reauthorization from chat settings uses `SETTINGS_OAUTH` and the same Google callback and reminder queue. Its nonce, flow ID, source configuration identity, revision, and deadline remain bound to the persisted settings state. An existing valid token does not suppress a settings reminder. The callback validates the candidate token's read/write access to the current file and sheet before a transaction replaces the encrypted credential and exits to `IDLE`. Provider denial, expiry, read-only or inaccessible destination, cancellation, and stale callbacks preserve the existing credential. The callback also accepts the provider's `error` plus required `state` variant; provider error text is never reflected into HTML. See [chat spreadsheet settings](./chat-spreadsheet-settings.md).

### Initiation (`InitiateCloudConnection`)

1. New users are created in `ONBOARDING_START` with `statePayload: { promptShown: false }` by `ResolveUserIdentity`.
2. The first time the message worker sees `ONBOARDING_START` with `promptShown: false`, it sends a welcome prompt (`onboardingCopies.welcomePrompt()`) that explains the bot and asks the user to choose a provider. It then self-transitions to `ONBOARDING_START` with `promptShown: true`.
3. Once the provider prompt has been shown, `InitiateCloudConnection` parses the provider choice.
4. For **Google Drive**:
   - Generates a cryptographically random `state` (32 bytes hex).
   - Builds the Google OAuth URL via `GoogleDriveOAuthAdapter.buildAuthUrl()`.
   - Schedules a BullMQ job on the `oauth-reminder` queue with a **10-minute delay**.
   - Transitions FSM to `ONBOARDING_DRIVE`.
   - Stores `oauth:state:{state}` with the committed revision in Redis with a **15-minute TTL**.
   - Sends the auth link to the user via `MessagingOutputPort` only after the transition commits.
5. For **OneDrive**: returns a "coming soon" message; state remains `ONBOARDING_START`.
6. For **invalid input**: returns a re-prompt; state remains `ONBOARDING_START`.

Reconnection paths for terminal authorization loss transition back to `ONBOARDING_START` with `promptShown: true` and `reauthorizationOnly: true`, so the user receives the standard re-prompt instead of the welcome message. Normal access-token expiration is refreshed silently and does not restart onboarding. The reconnect flag is carried through `ONBOARDING_DRIVE`. After a successful Google callback, an existing Google configuration with a selected file, sheet, and confirmed column mappings returns directly to `IDLE` and asks the user to resend the expense. It does not relist files or overwrite the saved configuration. If that configuration is incomplete, normal file selection continues.

### Callback (`HandleOAuthCallback`)

The Redis CSRF record includes the committed conversation revision. The callback acquires and renews the same per-user lease as message processing, then compares the persisted `ONBOARDING_DRIVE` nonce and revision before code exchange and again before token persistence. Lease invalidation is checked immediately before token persistence. It commits `ONBOARDING_FILE` before sending success copy; a callback stale before persistence stores no token, and any stale final transition sends no success copy or file-selection effect.

6. User completes Google authorization and the redirect delivers `code` + `state`.
7. `HandleOAuthCallback`:
   - Validates the `state` against Redis (`oauth:state:{state}`).
   - Exchanges the `code` for tokens via `GoogleDriveOAuthAdapter.exchangeCode()`.
   - Encrypts the access token and refresh token separately (AES-256-GCM), each with its own IV, and persists both ciphertexts plus both IVs via `IOAuthTokenRepository.upsert()`.
   - Cancels the pending BullMQ reminder job using the stored `reminderJobId`.
   - Removes the Redis CSRF key.
   - Transitions FSM to `ONBOARDING_FILE`.
   - Sends a success confirmation to the user only after that transition commits.

### Reminder (`SendOAuthReminder`)

The reminder owns the per-user lease, commits a guarded nonce/revision self-transition, and only then stores and sends the replacement authorization link. It preserves the validated `reauthorizationOnly` flag for the same provider while replacing the old nonce; unrelated or obsolete authorization metadata is discarded. A configured user who completes the reminder link therefore reuses the existing destination and confirmed mappings when still eligible. The old nonce/revision and reminders for cancelled or completed flows cannot revive the flow. A stale reminder has no state or message effect.

8. If the user has not completed authorization within **10 minutes**, the BullMQ job fires.
9. `SendOAuthReminder`:
   - Checks if tokens already exist; if so, silently skips.
   - Generates a fresh CSRF `state`.
   - Schedules a new BullMQ reminder job for +10 minutes.
   - Updates the FSM payload via self-transition `ONBOARDING_DRIVE` → `ONBOARDING_DRIVE`.
   - Stores the new state and committed revision in Redis (15-minute TTL).
   - Resends the auth link to the user only after the self-transition commits.

### Transparent access-token refresh (`OAuthAccessTokenService`)

- Every spreadsheet token consumer obtains plaintext access through the shared Application service. Use cases do not read token rows or decrypt credentials directly.
- A fresh access token is reused. A token that is expired or expires within five minutes is refreshed before the external operation starts.
- The refresh token is decrypted only for the provider exchange. The returned access token is encrypted with a fresh IV and persisted through `IOAuthTokenRepository.markRefreshed()`.
- Active and candidate refresh exchanges hold the account-work fence through the provider response and token update or revocation marker. A refresh reaching the fence after account deletion begins returns an authorization error without calling Google. A refresh already inside a fenced spreadsheet operation reuses that fence for the same account.
- If a spreadsheet or Drive operation returns HTTP 401/403 while using a token considered valid, that exact operation receives one forced-refresh replay. Writes such as append and delete are never retried more than once.
- A missing, revoked, undecryptable, or Google-rejected (`invalid_grant`) refresh credential is terminal. Provider rejection marks the stored credential revoked and the existing reconnection flow starts.
- Refresh timeouts, network failures, and provider 5xx responses are retryable `NETWORK_ERROR` outcomes. They do not revoke the credential or restart onboarding.
- Successful refresh preserves the user's FSM state, spreadsheet selection, mappings, categories, and user status.

> **TODO (future work):** HU-4.01 Scenario 4 specifies a **maximum of 3 reminder attempts**, after which the system should suggest reconnecting or aborting onboarding. The current `SendOAuthReminder` implementation reschedules indefinitely with no cap. Implement the attempt counter (e.g. in the FSM payload or Redis) and the cap-exceeded transition in `src/application/use-cases/spreadsheet/SendOAuthReminder.ts`.

### Cancellation (`CancelCloudConnection`)

10. If the user types a cancellation intent such as "cancelar" or "cancel" while in `ONBOARDING_DRIVE`:
    - `CancelCloudConnection` removes the Redis CSRF key and cancels the pending reminder job.
    - Transitions FSM to `IDLE`.
    - Sends a friendly cancellation message.

## Redis Key Patterns

| Key                   | Value                                                                      | TTL            |
| --------------------- | -------------------------------------------------------------------------- | -------------- |
| `oauth:state:{state}` | JSON: `{ userId, provider, externalId, channel, reminderJobId, revision }` | 15 min (900 s) |

## BullMQ Reminder Queue

- **Queue name:** `oauth-reminder`
- **Job delay:** 10 minutes (600 000 ms)
- **Job payload:** `{ userId, externalId, channel }`
- The `reminderJobId` stored in Redis allows future cancellation when the user completes the callback.

## Error Handling and Retry Behavior

| Scenario                                              | Behavior                                                                                                                                                                           |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| User denies authorization                             | `HandleOAuthCallback` catches `OAuthDeniedError`, logs `OAUTH_EXCHANGE_REJECTED`, returns `success: false` with `canRetry: true` and `oauthConnectionFailed`.                      |
| Network failure during token exchange                 | `HandleOAuthCallback` catches `OAuthNetworkError`, logs `OAUTH_EXCHANGE_REJECTED`, returns `success: false` with `canRetry: true`.                                                 |
| Expired or near-expiry access token                   | Refreshes silently through `OAuthAccessTokenService`; the current spreadsheet operation continues without an onboarding transition.                                                |
| Spreadsheet/Drive HTTP 401 or 403                     | Forces one refresh and replays the failed operation once; reconnects only if authorization still cannot be restored.                                                               |
| Refresh credential rejected                           | Calls `markRevoked`, returns terminal `AUTH_ERROR`, and uses the existing `ONBOARDING_START` reconnection flow.                                                                    |
| Transient refresh failure / HTTP 5xx                  | Returns retryable `NETWORK_ERROR`; the credential remains active and onboarding is not restarted.                                                                                  |
| Invalid / missing `state` on callback                 | `HandleOAuthCallback` logs `OAUTH_STATE_MISSING` / `OAUTH_STATE_INVALID`, returns `success: false` with `canRetry: true` and `oauthConnectionFailed`.                              |
| Callback lock unavailable or stale conversation state | Logs `OAUTH_LOCK_UNAVAILABLE`, `OAUTH_STATE_STALE`, or `OAUTH_STATE_STALE_BEFORE_PERSIST`; returns retryable failure without persisting a token.                                   |
| Provider returns an authorization error               | Logs `OAUTH_PROVIDER_REJECTED` with a bounded provider code; returns retryable failure without exchanging a code.                                                                  |
| Google rejects the token exchange                     | Logs `OAUTH_EXCHANGE_REJECTED` with the error type and a safe provider error code when available (for example, `invalid_client`); no credentials or authorization code are logged. |
| Token persistence failure                             | `HandleOAuthCallback` logs `OAUTH_EXCHANGE_UNEXPECTED_ERROR`, returns `success: false` with `canRetry: true`; no success message is sent.                                          |
| Reminder cancellation failure                         | Logged via `logger.error` but does not block callback success.                                                                                                                     |
| Invalid provider requested                            | `InitiateCloudConnection` throws `InvalidProviderError` (caught by caller).                                                                                                        |
| BullMQ reminder job failure                           | Retries with exponential backoff (3 attempts).                                                                                                                                     |
| Cancellation with missing Redis state                 | `CancelCloudConnection` still transitions to `IDLE` and sends the cancellation message.                                                                                            |

## Adapters

- `GoogleDriveOAuthAdapter` — direct `fetch` calls to Google OAuth endpoints, including provider-neutral access-token refresh. No `google-auth-library` dependency.
- `OAuthAccessTokenService` — Application service that owns proactive refresh, decryption/encryption, persistence, terminal revocation, and one controlled replay after `AUTH_ERROR`.
- `InitiateCloudConnection` — Application use case that starts the OAuth flow.
- `HandleOAuthCallback` — Application use case that completes the OAuth flow after redirect.
- `CancelCloudConnection` — Application use case that cancels an in-progress OAuth flow.
- `SendOAuthReminder` — Application use case that re-sends the auth link with a fresh CSRF state.

## Configuration

The following environment variables are required once the adapter is wired:

- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GOOGLE_REDIRECT_URI`

All three are required by the current `env.schema.ts`. Local Compose uses the
same product-user client for Telegram onboarding; see the
[local setup guide](../development/local-setup.md) for desktop and mobile
callback choices. Operator Gmail authorization is configured separately.

## Requested scopes

For Google Drive, the authorization URL requests the following space-separated OAuth scopes:

- `https://www.googleapis.com/auth/drive.readonly` — list and search spreadsheet files, read file metadata, and check `capabilities.canEdit`.
- `https://www.googleapis.com/auth/spreadsheets` — read from and write to the selected Google Sheet.

If the scope set changes, existing tokens must be re-authorized because Google does not grant incremental permissions without a new consent flow.

## API Contracts

### Fastify Routes

Both callbacks share the same Zod query schema and response contract.

#### `GET /auth/google/callback`

- **Tags:** `Auth`
- **Description:** Receives the Google OAuth callback after user authorizes the application.
- **Querystring:**
  - `code: string` — Authorization code returned by the provider.
  - `state: string` — CSRF state parameter.

#### `GET /auth/microsoft/callback`

- **Tags:** `Auth`
- **Description:** Receives the Microsoft OAuth callback after user authorizes the application.
- **Querystring:** Same as above (`code`, `state`).

#### Response Contract

| Status | Body                       | Description                                                      |
| ------ | -------------------------- | ---------------------------------------------------------------- |
| 200    | `text/html; charset=utf-8` | Success: an HTML page telling the user they can close the window |
| 200    | `text/html; charset=utf-8` | Failure: an HTML page with the escaped message from the use case |
| 400    | JSON (Fastify validation)  | Missing `code` or `state` query parameter                        |

The HTML page declares UTF-8 in both its content type and `<meta charset>` so accented Spanish text renders correctly.

### Application DTOs

#### `InitiateCloudConnectionInput`

```ts
interface InitiateCloudConnectionInput {
  userId: string;
  rawMessage: string;
  externalId: string;
  channel: 'telegram' | 'whatsapp';
}
```

#### `InitiateCloudConnectionOutput`

```ts
interface InitiateCloudConnectionOutput {
  nextState: FsmState;
  message: string;
  payload?: Record<string, unknown>;
}
```

#### `HandleOAuthCallbackInput`

```ts
interface HandleOAuthCallbackInput {
  code: string;
  state: string;
}
```

#### `HandleOAuthCallbackOutput`

```ts
interface HandleOAuthCallbackOutput {
  success: boolean;
  nextState: FsmState;
  message: string;
  errorMessage?: string;
  canRetry?: boolean;
}
```

#### `CancelCloudConnectionInput`

```ts
interface CancelCloudConnectionInput {
  userId: string;
  state: string;
  externalId: string;
  channel: 'telegram' | 'whatsapp';
}
```

#### `CancelCloudConnectionOutput`

```ts
interface CancelCloudConnectionOutput {
  nextState: FsmState;
  message: string;
}
```

#### `SendOAuthReminderInput`

```ts
interface SendOAuthReminderInput {
  userId: string;
  externalId: string;
  channel: 'telegram' | 'whatsapp';
  provider: SpreadsheetProvider;
  redirectUri: string;
}
```

#### `SendOAuthReminderOutput`

```ts
interface SendOAuthReminderOutput {
  message: string;
  nextState: FsmState;
}
```

#### OAuth refresh contracts

```ts
interface OAuthServicePort {
  refreshAccessToken(
    provider: SpreadsheetProvider,
    refreshToken: string,
  ): Promise<{ accessToken: string; expiresAt: Date; scope: string[] }>;
}

interface OAuthAccessTokenProvider {
  getValidAccessToken(input: {
    userId: string;
    provider: SpreadsheetProvider;
    requiredScopes?: string[];
  }): Promise<{ accessToken: string; expiresAt: Date; refreshed: boolean }>;

  forceRefreshAccessToken(input: {
    userId: string;
    provider: SpreadsheetProvider;
    requiredScopes?: string[];
  }): Promise<{ accessToken: string; expiresAt: Date; refreshed: true }>;
}
```

## QA Checklist

### Google Drive

- [ ] **Happy path — auth link generation:**
  - User in `ONBOARDING_START` sends "1" (or any Google variant).
  - `InitiateCloudConnection` generates a 32-byte hex `state`.
  - Redis stores `oauth:state:{state}` with 15-minute TTL.
  - BullMQ `oauth-reminder` job scheduled with 10-minute delay.
  - Auth link sent to user via `MessagingOutputPort`.
  - FSM transitions to `ONBOARDING_DRIVE` with payload `{ provider: 'google', state }`.

- [ ] **Happy path — callback success:**
  - Browser redirects to `/auth/google/callback?code=...&state=...`.
  - `HandleOAuthCallback` validates `state` against Redis.
  - Tokens exchanged via `GoogleDriveOAuthAdapter.exchangeCode()`.
  - Access token and refresh token encrypted separately (AES-256-GCM) with distinct IVs; both ciphertexts and both IVs persisted via `IOAuthTokenRepository.upsert()`.
  - Reminder job cancelled via `Queue.remove(reminderJobId)`.
  - Redis CSRF key deleted.
  - Success message sent to user.
  - FSM transitions to `ONBOARDING_FILE`.
  - Route returns 200 HTML: "You can close this window".

- [ ] **Happy path — reminder firing:**
  - 10 minutes elapse without callback.
  - BullMQ job triggers `SendOAuthReminder`.
  - Tokens checked; if absent, fresh `state` generated, new Redis key, new job scheduled, auth link resent.
  - FSM self-transition `ONBOARDING_DRIVE` → `ONBOARDING_DRIVE`.

- [ ] **Happy path — cancellation:**
  - User types "cancelar" in `ONBOARDING_DRIVE`.
  - `CancelCloudConnection` removes Redis state and cancels reminder job.
  - FSM transitions to `IDLE`.
  - Cancellation message sent to user.

- [ ] **Error path — user denies authorization:**
  - `exchangeCode` throws `OAuthDeniedError`.
  - `HandleOAuthCallback` logs `OAUTH_EXCHANGE_REJECTED` and returns `success: false`, `canRetry: true`.
  - `oauthConnectionFailed` message returned; no token persisted.
  - Route returns 200 HTML with failure message.

- [ ] **Error path — network failure during token exchange:**
  - `exchangeCode` throws `OAuthNetworkError`.
  - Same behavior as denial: `success: false`, `canRetry: true`, `oauthConnectionFailed` returned.

- [ ] **Error path — invalid or missing `state`:**
  - Redis key missing or payload is invalid JSON.
  - `HandleOAuthCallback` logs `OAUTH_STATE_MISSING` / `OAUTH_STATE_INVALID`.
  - Returns `success: false`, `canRetry: true`, `oauthConnectionFailed`.
  - No external calls made.

- [ ] **Error path — token persistence failure:**
  - `IOAuthTokenRepository.upsert()` rejects.
  - `HandleOAuthCallback` logs `OAUTH_EXCHANGE_UNEXPECTED_ERROR`.
  - Returns `success: false`, `canRetry: true`, `oauthConnectionFailed`.
  - No success message sent; no FSM transition to `ONBOARDING_FILE`.

- [ ] **Error path — reminder cancellation failure:**
  - `Queue.remove()` rejects (e.g. job already processed).
  - Error logged via `logger.error` with structured object `{ endpoint, code, jobId, error }`.
  - Callback still returns `success: true`.

- [ ] **Validation — route layer:**
  - Missing `code` → 400.
  - Missing `state` → 400.

### OneDrive

- **Out of scope for MVP.** The `InitiateCloudConnection` use case returns a "coming soon" message for OneDrive selections. A `MicrosoftOneDriveOAuthAdapter` and dedicated callback route wiring are planned for a future release.

## Security boundary update (2026-11-01)

See [Security hardening](security-hardening.md) for the implemented HTTP admission/status contracts, production documentation availability, dependency gate, secret rotation and release evidence. These contracts supersede earlier blanket statements that every Telegram request returns 200.

## Recovery guidance (2026-11-15)

Invalid provider replies include the accepted numbered provider choices and an explicit cancellation command. Reconnection feedback retains the existing OAuth flow and offers cancellation from the onboarding state.

## Setup message formatting (2026-11-16)

OAuth chat instructions separate context, authorization links, and optional exit guidance. Authorization URLs remain unchanged. The callback HTML escapes the complete failure text before rendering its newlines as `<br>` elements; plain chat text contains no HTML. Retry eligibility and nonce/state guards remain unchanged. See [conversational message formatting](./conversational-message-formatting.md).

## Final readability audit (2026-11-16)

Cancellation and already/incompletely configured notices separate their outcome from the command to restart or open settings. Short connection confirmations remain concise. See [conversational message formatting](./conversational-message-formatting.md) for scope and intentional exceptions.

## Telegram buttons (2026-12-12)

The welcome prompt in `ONBOARDING_START` shows `1. Google Drive`, `2. OneDrive` and `Cancelar`. The state is persisted with `promptShown` before the prompt is presented. A provider button is passed to `InitiateCloudConnection` as the same numbered choice. The OAuth link stays a text link (a URL button is deferred). Typed replies keep working, and WhatsApp receives the same text without buttons. A button from an older, changed or expired prompt answers `onboardingCopies.controlsStale()` and changes nothing. See the [bind onboarding controls ADR](../adr/2026-12-12-bind-onboarding-controls.md).
