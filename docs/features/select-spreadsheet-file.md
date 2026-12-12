# Select Spreadsheet File

## Overview

The Select Spreadsheet File feature enables users to choose which spreadsheet file in their connected cloud storage account should receive their expense records. After completing the OAuth flow (Cloud Storage Connection), the bot enters the `ONBOARDING_FILE` state and guides the user through discovering, searching, and selecting a spreadsheet file.

An explicit `cancelar`, `salir`, `cancel`, or `exit` command leaves initial file selection before search or selection parsing. The guarded exit clears the conversation payload; `empezar` can restart incomplete setup from `IDLE`.

## Scope

- **In scope:** Google Drive file discovery, search by name, direct URL validation, file selection, and access validation.
- **Out of scope:** OneDrive file discovery (MVP returns "coming soon"), sheet selection (handled by HU-4.03), column mapping (handled by HU-4.04).

## Settings file change

From `SETTINGS_MENU`, option `3` starts an owned `SETTINGS_FILE` candidate for a completed Google destination. The bot lists recent spreadsheets. Users select a displayed number, search by name with `buscar`, or paste a supported HTTPS Google Sheets or Drive link. A search replaces the displayed list under the observed state revision. Unsupported links and invalid choices show the selection prompt. Drive discovery requires both the Sheets and Drive read-only OAuth scopes.

The selected file is checked for access and its sheets are listed. The candidate moves to `SETTINGS_SHEET` only after the guarded transition succeeds; an inaccessible file or a file without sheets leaves the current destination active. The later sheet check requires read/write access. Mapping and category review use only the candidate; confirmation activates a new version atomically. Cancellation, expiry, and stale replies cannot overwrite the active destination or clear a newer flow. A direct link not present in the displayed list has the generic label `Planilla del enlace` in status after activation.

## FSM States

| State             | Description                                                   | Next                                                                |
| ----------------- | ------------------------------------------------------------- | ------------------------------------------------------------------- |
| `ONBOARDING_FILE` | User is selecting a spreadsheet file from their cloud storage | `ONBOARDING_SHEET` (file selected), self-transition (search / list) |

## File Discovery Flow Sequence

### Initial Listing (`HandleSpreadsheetFileSelection`)

1. After a successful OAuth callback, `HandleOAuthCallback` transitions the user to `ONBOARDING_FILE` and immediately invokes `HandleSpreadsheetFileSelection` with an empty `rawMessage`.
2. `HandleSpreadsheetFileSelection` calls `CloudStoragePort.listRecentSpreadsheets`.
3. The adapter queries Google Drive API v3 for the 5 most recently modified spreadsheet files.
4. A nonempty result is formatted as a numbered list with a "None of these / search by name" option. The displayed list, provider, and relevant flow context are stored before the prompt is sent.
5. An empty result stores `step: 'searching'` with the provider and relevant flow context, then offers name search, a supported link, or cancellation. The next name is sent to `searchSpreadsheets` rather than listing recent files again.

### Selection by Number

7. User replies with a number matching an item in `statePayload.fileList`.
8. The use case validates the choice and calls `CloudStoragePort.validateFileAccess` to confirm permissions.
9. The selected `fileId`, `fileName`, and `provider` are stored in the payload with a compare-and-swap transition bound to the displayed-list revision.
   > **Note:** The selected file is stored in `conversationStates.statePayload` until HU-4.04 creates the definitive `spreadsheet_configs` record.
10. FSM transitions to `ONBOARDING_SHEET`, then a confirmation message with the full file name is sent via `MessagingOutputPort`.
11. A stale transition sends no success confirmation.
12. `HandleSpreadsheetFileSelection` immediately invokes `HandleSheetSelection` with an empty `rawMessage`, so sheet discovery (single-sheet auto-confirmation or multi-sheet list) happens before the user sends another message.

### Semantic selection by displayed reference

- In `enabled` mode, `ONBOARDING_FILE/default` may propose `select_option` with only an untrusted `userReference`. Numeric deterministic replies, the "none of these" branch, active search queries, direct Drive URLs, initial listing, and Microsoft-unavailable handling bypass the semantic provider.
- `DispatchOptionSelection` reloads and validates revision, state, expiry, execution ownership, payload shape, ordered positions, and labels. It resolves an exact normalized full label or documented Spanish ordinal/cardinal to exactly one position; duplicate labels are ambiguous and no provider identifier comes from the model.
- A resolved position is passed once to `selectDisplayedFile`. That typed entry point reuses access validation, the guarded transition, confirmation, and isolated eager sheet discovery without reinterpreting text.
- Ambiguous, unavailable, and stale references retain `ONBOARDING_FILE`, send bounded application-owned guidance, and perform no file-access validation, transition, sheet discovery, configuration write, spreadsheet probe, or success confirmation.
- After eager discovery stores a multi-sheet snapshot, enabled routing can continue with the revision-bound semantic sheet-selection contract documented in [`select-sheet.md`](./select-sheet.md). The selected file ID and name remain application-owned throughout the file-to-sheet handoff.

### Search by Name

12. If the user chooses "None of these / search by name", the use case prompts for a file name.
13. When `statePayload.step === 'searching'`, the use case calls `CloudStoragePort.searchSpreadsheets` with the user's message as query.
14. A refined list is presented and the payload is updated.
15. If the search returns no files, the use case persists `step: 'searching'` again and sends `onboardingCopies.noFilesFoundPrompt()` so the user can refine the query or paste a URL. A successful search replaces the previous displayed list and binds new numeric selections to the new state revision.

### Direct URL Validation

15. Before search or list handling, a supported HTTPS Google Sheets (`docs.google.com/spreadsheets/d/{id}`) or Drive file (`drive.google.com/file/d/{id}` or `drive.google.com/open?id={id}`) link is parsed for a bounded file ID. Unsupported or malformed web links are rejected with input guidance and never searched or selected. OneDrive remains unavailable.
16. `CloudStoragePort.validateFileAccess` is called to verify permissions.
17. If accessible, the file is selected, the payload is updated with `selectedFileId`, `selectedFileName`, and `provider`, and the FSM transitions to `ONBOARDING_SHEET`.
18. `HandleSpreadsheetFileSelection` immediately invokes `HandleSheetSelection` with an empty `rawMessage` to trigger sheet discovery automatically.
19. If access is denied, the user is informed of permission issues and remains in the current file-selection step. A stale transition sends no success confirmation.

### No Compatible Files

18. If no compatible files are found, the use case offers name search, a supported link, and cancellation from a persisted search-capable state.

## Adapters

- `GoogleDriveFileDiscoveryAdapter` — direct `fetch` calls to Google Drive API v3. No `googleapis` SDK dependency.
- `CloudStoragePort` — Domain interface that decouples the Application layer from Google Drive specifics.

## Configuration

No additional environment variables are required. The adapter uses the same OAuth `accessToken` retrieved from the token repository during the `HandleSpreadsheetFileSelection` use case.

## API Contracts

### Application DTOs

#### `HandleSpreadsheetFileSelectionInput`

```ts
interface HandleSpreadsheetFileSelectionInput {
  userId: string;
  rawMessage: string;
  externalId: string;
  channel: 'telegram' | 'whatsapp';
  statePayload: Record<string, unknown> | null;
}
```

#### `HandleSpreadsheetFileSelectionOutput`

```ts
interface HandleSpreadsheetFileSelectionOutput {
  nextState: FsmState;
  message: string;
  payload?: Record<string, unknown>;
}
```

#### `SelectDisplayedFileInput`

```ts
interface SelectDisplayedFileInput extends Omit<HandleSpreadsheetFileSelectionInput, 'rawMessage'> {
  position: number;
  expected: ConversationStatePrecondition;
}
```

#### `HandleSpreadsheetFileSelectionDeps`

```ts
interface HandleSpreadsheetFileSelectionDeps {
  cloudStorage: CloudStoragePort;
  oauthAccessTokenService: OAuthAccessTokenProvider;
  transitionState: TransitionConversationState;
  messagingPort: MessagingOutputPort;
  logger: Logger;
  handleSheetSelection: HandleSheetSelection;
}
```

### Domain Port

#### `CloudStoragePort`

```ts
type FileAccessValidationResult =
  | { kind: 'accessible' }
  | { kind: 'inaccessible' }
  | { kind: 'unsupported-type' };

interface CloudStoragePort {
  listRecentSpreadsheets(accessToken: string, provider: SpreadsheetProvider): Promise<CloudFile[]>;
  searchSpreadsheets(
    accessToken: string,
    provider: SpreadsheetProvider,
    query: string,
  ): Promise<CloudFile[]>;
  validateFileAccess(
    fileId: string,
    accessToken: string,
    provider: SpreadsheetProvider,
  ): Promise<FileAccessValidationResult>;
}
```

#### `CloudFile` Value Object

```ts
class CloudFile {
  readonly id: string;
  readonly name: string;
  readonly mimeType: string;
  readonly modifiedAt: Date;
}
```

## Error Handling

| Scenario                           | Behavior                                                               |
| ---------------------------------- | ---------------------------------------------------------------------- |
| Invalid provider (`microsoft`)     | `InvalidProviderError` thrown by adapter; use case sends `comingSoon`. |
| Missing / revoked credential  | `reconnectAccount` message sent; transitions to `ONBOARDING_START`.    |
| Token decryption failure           | `reconnectAccount` message sent; transitions to `ONBOARDING_START`.    |
| Missing `fileId` in statePayload   | `fileAccessFailed` message returned; stays in `ONBOARDING_FILE`.       |
| Network failure during discovery   | `FileDiscoveryError` thrown; `fileDiscoveryFailed` returned.           |
| Non-2xx HTTP from Google Drive API | `FileDiscoveryError` thrown with HTTP classification; safe application copy returned.  |
| Invalid JSON response              | `FileDiscoveryError` thrown; `fileDiscoveryFailed` returned.           |
| File not found (404)       | `validateFileAccess` returns `{ kind: 'inaccessible' }`; `urlValidationFailed` returned.  |
| Authorization failure (401/403) | One forced refresh replay; reconnect only when authorization cannot be restored. |
| Unsupported MIME | `unsupported-type`; retain file selection and explain native conversion. |
| Unexpected HTTP during validation  | `FileDiscoveryError` thrown; `fileAccessFailed` returned.              |

## QA Checklist

### Google Drive

- [x] **Happy path — list recent files:**
  - User enters `ONBOARDING_FILE`.
  - `GoogleDriveFileDiscoveryAdapter` queries Drive API with correct mimeTypes, orderBy, pageSize, and fields.
  - Response mapped to `CloudFile[]` with correct `id`, `name`, `mimeType`, `modifiedAt`.
  - Numbered list (max 5 items) sent to user.
  - "None of these / search by name" option appended.
  - File list stored in `statePayload`.

- [x] **Happy path — selection by number:**
  - User sends a number matching `statePayload.fileList`.
  - `validateFileAccess` returns `{ kind: 'accessible' }`.
  - Confirmation message sent with full file name.
  - `selectedFileId`, `selectedFileName`, and `provider` stored in payload.
  - FSM transitions to `ONBOARDING_SHEET`.
  - `HandleSheetSelection` invoked automatically with empty `rawMessage`.

- [x] **Happy path — semantic displayed reference:**
  - Natural full labels and Spanish ordinal/cardinal references resolve against the exact persisted list revision.
  - Exactly one trusted position reaches `selectDisplayedFile`; provider IDs remain application-owned.
  - Duplicate, missing, reordered, refreshed, expired, or lease-lost snapshots produce guidance without selection effects.

- [x] **Happy path — search by name:**
  - User selects "None of these / search by name".
  - `searchSpreadsheets` called with user query.
  - Refined list presented and payload updated.

- [x] **Happy path — direct URL:**
  - User pastes a Google Drive URL.
  - `fileId` extracted and `validateFileAccess` returns `{ kind: 'accessible' }`.
  - File selected and confirmed.
  - Payload includes `selectedFileId`, `selectedFileName`, and `provider`.
  - FSM transitions to `ONBOARDING_SHEET`.
  - `HandleSheetSelection` invoked automatically with empty `rawMessage`.

- [x] **Error path — access denied:**
  - `validateFileAccess` returns `{ kind: 'inaccessible' }` on 404; 403 is an authorization error eligible for refresh.
  - User informed of permission issues.

- [x] **Error path — no files found:**
  - `listRecentSpreadsheets` returns `[]`.
  - Search-capable state is persisted before the prompt is sent.
  - Name search, a supported Google link, and cancellation are offered.

- [x] **Error path — invalid provider:**
  - `listRecentSpreadsheets` with `microsoft` throws `InvalidProviderError`.

- [x] **Error path — network failure:**
  - `fetch` throws network error.
  - `FileDiscoveryError` propagated with context.

- [x] **Error path — API error:**
  - Google Drive returns 401/500.
  - `FileDiscoveryError` thrown with HTTP status.

### OneDrive

- **Out of scope for MVP.** The use case returns a "coming soon" message for `microsoft` provider selections.

## Recovery guidance (2026-11-15)

Google discovery and search return only native `application/vnd.google-apps.spreadsheet` files. Every selection, including historical displayed references and direct URLs, validates `id,mimeType` before listing sheets. `validateFileAccess` returns `accessible`, `inaccessible`, or `unsupported-type`; malformed metadata and provider failures remain typed errors. XLSX/ODS users must save a native Google spreadsheet themselves and select its new link. Rejection retains file selection, offers cancellation, and performs no Sheets call or configuration activation.

## Message readability

File/sheet selection and recovery messages separate explanations, actions, and optional cancellation with blank lines. The optional footer is `Escribí cancelar si quieres salir.`. Required cancellation and restart sequences use numbered steps without a duplicate optional footer. Commands, candidate preservation, and state guards are unchanged. See [conversational message formatting](./conversational-message-formatting.md) for the composition contract and implemented scope.

## Final readability audit (2026-11-16)

Stale, ambiguous, and unavailable file references separate their explanation from the instruction to choose a current list item. See [conversational message formatting](./conversational-message-formatting.md) for scope and intentional exceptions.

## Telegram buttons (2026-12-12)

The file list prompt (initial listing and search results) shows one button per listed file, plus `🔍 Buscar por nombre` and `Cancelar`.
- A file button calls `selectDisplayedFile` with the tapped position and the presented state precondition.
- `🔍 Buscar por nombre` calls `requestSearch`, the same path as typing "ninguno".

The list is persisted before it is presented. Typed replies keep working, and WhatsApp receives the same text without buttons. A button from an older, changed or expired prompt answers `onboardingCopies.controlsStale()` and changes nothing. See the [bind onboarding controls ADR](../adr/2026-12-12-bind-onboarding-controls.md).
