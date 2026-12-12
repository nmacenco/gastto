# Confirm or Correct Column Mapping

## Settings destination changes

Migrated Telegram sheet/file changes follow [contextual settings](./contextual-settings-entry.md) and [the typed column assignment decision](../adr/2026-12-08-validate-contextual-settings-column-assignments.md). They accept a single contextual assignment such as `medio de pago columna 1` or `medio_pago=1`, including omitted fields. The application resolves the literal reference against the reviewed headers and rejects occupied targets without displacement. Invalid edits preserve current controls and produce one explanation. Mapping/category continuations and final activation each require their own current button. The legacy written confirmation and displacement behavior below remains scoped to unmarked WhatsApp/account replacement.

The `SETTINGS_MAPPING` path keeps its candidate mapping in the guarded conversation payload, scoped by flow ID and proposal ID. It asks whether column positions are unchanged. For a sheet change within the same file, “Sí” reuses saved positions only when the recorded header row and normalized headers match the new sheet; otherwise it infers a fresh proposal. A different file always gets fresh inference. “No” also starts fresh inference. The user may correct a field with `campo=número` and confirm with `confirmar`. Corrections replace ownership of the selected column within the candidate; they never write the active configuration or the onboarding correction cache. The confirmed candidate advances to `SETTINGS_CATEGORIES`, where activation persists the full new version.

## Overview

The Confirm or Correct Column Mapping feature lets the user review the column mapping proposed by Gastto and either accept it with a single confirmation or correct it one field per message using natural language. The active proposal in the persisted FSM is authoritative. Redis caches only corrections bound to the same proposal and spreadsheet context. An explicit assignment gives the selected field exclusive ownership of its column and leaves any displaced field unmapped. Once accepted, the exact complete mapping shown to the user replaces the stored set atomically and the FSM advances to `ONBOARDING_CATEGORIES`.

This feature is part of the spreadsheet-linking epic covered by [`HU-4.06 — Confirm or correct column mapping`](../user-stories/01-mvp/01-Vinculación%20de%20planilla%20%C2%B7%20Release%201%20MVP/HU-4.06-confirm-or-correct-column-mapping/HU-4.06%20%E2%80%94%20Confirm%20or%20correct%20column%20mapping.md).

## Scope

- **In scope:**
  - Single confirmation ("yes", "ok", "correct") that finalizes the mapping and advances to `ONBOARDING_CATEGORIES`.
  - Natural-language correction parsing for per-field mapping changes.
  - Explicit one-field-per-message guidance and rejection of multi-field messages without changing correction state.
  - Guided manual correction when the user rejects the whole proposal without giving a specific correction (e.g., "no", "incorrecto", "wrong").
  - Column validation against the actual spreadsheet headers.
  - Accumulation of multiple corrections and re-display of the updated mapping after each one.
  - Assignment of previously unmapped Gastto fields to valid spreadsheet columns.
  - Category and subcategory correction as distinct fields, with subcategory remaining optional.
  - Persistence of accumulated corrections when the user confirms the final mapping.
  - Redis-backed transient correction state with configurable TTL (default 30 minutes).
  - Recovery after Redis expiry from the authoritative proposal persisted in the FSM.
  - Error handling for missing config, missing mappings, missing or expired tokens, invalid columns, unparseable messages, and missing preview during re-inference.

- **Out of scope:**
  - Initial mapping inference (HU-4.05).
  - Category vocabulary setup (HU-4.07).
  - Moving the main conversation FSM state out of PostgreSQL; only the transient correction state lives in Redis.

## FSM States

| State                | Description                                                 | Next                                                              |
| -------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------- |
| `ONBOARDING_MAPPING` | User is reviewing or correcting the proposed column mapping | `ONBOARDING_CATEGORIES` (confirmed), self-transition (correction) |
| `ONBOARDING_START`   | User must reconnect the cloud storage account               | -                                                                 |

## Flow Sequence

### Scenario 1: User confirms the full mapping

1. The conversation is in `ONBOARDING_MAPPING` with the proposed `mappings` in the state payload.
2. The message worker detects a confirmation intent and delegates to `ConfirmColumnMapping.execute()`.
3. The use case validates proposal identity, spreadsheet context, mappings, unique fields, and unique columns from the FSM payload.
4. The complete reviewed set atomically replaces stored mappings through `IColumnMappingRepository.replaceBySpreadsheetId()`, removing obsolete hidden rows and applying one confirmation timestamp.
5. A confirmation message is sent and the FSM transitions to `ONBOARDING_CATEGORIES`. A validated 1-based `headerRowIndex` from the mapping payload is preserved in that new payload.
6. In the same worker execution, the orchestrator invokes `DetectCategories` with the new state payload. It derives `dataStartRow = headerRowIndex + 1` to skip the detected header.

### Scenario 2: User corrects one field in natural language

1. The conversation is in `ONBOARDING_MAPPING` with the proposed `mappings` in the state payload.
2. The message worker detects a correction intent and delegates to `CorrectColumnMapping.execute()`.
3. The use case loads the `SpreadsheetConfig` and validates the active proposal from the FSM payload. Repository rows are not merged into the displayed proposal.
4. `ColumnMappingCorrectionParser.parse(rawMessage)` extracts the target `GasttoField` and a column reference.
5. The OAuth token is retrieved, decrypted, and `ISpreadsheetColumnPort.listAvailableColumns()` returns the available columns.
6. The column reference is resolved against letters, numbers, or header names.
7. If the column exists, the correction is applied through `ColumnMappingCorrectionState`. The assigned field becomes the only owner of the column; any displaced field becomes unmapped.
8. A proposal-bound snapshot is saved to Redis, then the FSM self-transitions with the complete effective mapping and recalculated `unmappedFields`. The updated message is sent only after conversational persistence succeeds.

`subcategoria`, `subcategory`, and their Spanish/Portuguese variants select the optional subcategory field. Assigning it removes only `subcategoria` from `unmappedFields` and displays the mapping with its distinct label and icon.

### Scenario 3: User corrects several fields

1. The user corrects a first field as in Scenario 2.
2. The user sends each additional field correction in a separate message.
3. The correction snapshot is loaded from Redis on the next correction.
4. Each new correction is accumulated; corrections for the same field replace the previous one without resurrecting fields displaced earlier.
5. After each correction the full updated mapping is displayed again for confirmation.
6. When the user confirms, `ConfirmColumnMapping` atomically replaces the stored set with the effective proposal and clears the transient correction snapshot.

### Scenario 3a: User sends several fields in one message

1. The parser detects more than one distinct Gastto field in the message.
2. The system asks the user to send one correction per message.
3. No OAuth token, spreadsheet columns, or transient correction state are loaded.
4. No correction is applied and the FSM stays in `ONBOARDING_MAPPING`.

This rule also applies when one message mentions both category and subcategory: neither assignment is applied.

### Scenario 4: User indicates a column that does not exist

1. Steps 1-5 from Scenario 2 are executed.
2. The column reference cannot be resolved against the available columns.
3. No correction state is persisted.
4. The use case returns the list of available columns and a re-prompt message.
5. The FSM stays in `ONBOARDING_MAPPING` without updating the payload.

### Scenario 5: User abandons the correction flow

1. The user starts one or more corrections; each save refreshes the Redis TTL.
2. After 30 minutes of inactivity the Redis key expires automatically.
3. On the next correction, the use case rebuilds from the authoritative proposal in the FSM payload and writes a new cache snapshot. If the active proposal is missing or invalid, inference generates a proposal that the user must review again.

### Scenario 6: User rejects the proposal without a specific correction

1. The conversation is in `ONBOARDING_MAPPING` with the proposed `mappings` in the state payload.
2. The user sends a rejection message such as "no", "incorrecto", or "wrong".
3. The message worker delegates to `CorrectColumnMapping.execute()`.
4. `ColumnMappingCorrectionParser` cannot parse a specific field/column correction.
5. `CorrectColumnMapping` detects the rejection intent, retrieves the OAuth token, and reads `headerRowIndex` from the current FSM payload.
6. `ISpreadsheetColumnPort.listAvailableColumns()` is called with `headerRowIndex` so the headers shown come from the same row that was used for the proposal. If no `headerRowIndex` is present, row 1 is used.
7. The current effective proposal and compatible transient correction snapshot are retained.
8. `onboardingCopies.mappingRejectionPrompt(availableColumns)` is sent, listing the available columns, all seven supported Gastto fields including optional Subcategory, and inviting the user to continue one field at a time. Empty headers are shown as `(vacía)` and very long headers are truncated.
9. The FSM self-transitions to `ONBOARDING_MAPPING` keeping the active proposal and `headerRowIndex` unchanged.

## Adapters

- **RuleBasedColumnMappingCorrectionParser** - Implements `ColumnMappingCorrectionParser` using deterministic regex/rules to extract `{ field, columnRef }` from Spanish/English messages.
- **CorrectColumnMapping** - Application use case that orchestrates parsing, column validation, state accumulation, messaging, and guided manual correction on rejection.
- **ConfirmColumnMapping** - Application use case that finalizes the mapping when the user confirms it.
- **RedisMappingCorrectionStateRepository** - Implements `IMappingCorrectionStateRepository` using Redis `SETEX`/`GET`/`DEL` with the key `conversation:{userId}:mapping-correction`.
- **GoogleSheetsAdapter** - Implements `ISpreadsheetColumnPort.listAvailableColumns()` for Google Sheets.

## API Contracts

### Application DTOs

#### `CorrectColumnMappingInput`

```ts
interface CorrectColumnMappingInput {
  userId: string;
  externalId: string;
  channel: 'telegram' | 'whatsapp';
  rawMessage: string;
  statePayload: Record<string, unknown> | null;
}
```

#### `CorrectColumnMappingOutput`

```ts
type CorrectColumnMappingOutput =
  | { kind: 'updated'; nextState: FsmState; message: string }
  | {
      kind: 'invalid-column';
      nextState: FsmState;
      message: string;
      availableColumns: AvailableColumn[];
    }
  | { kind: 'parse-failure'; nextState: FsmState; message: string }
  | { kind: 'no-proposed-mapping'; nextState: FsmState; message: string }
  | { kind: 're-inferred'; nextState: FsmState; message: string; payload?: Record<string, unknown> }
  | { kind: 'rejected'; nextState: FsmState; message: string };
```

#### `CorrectColumnMappingDeps`

```ts
interface CorrectColumnMappingDeps {
  columnMappingRepository: IColumnMappingRepository;
  spreadsheetConfigRepository: ISpreadsheetConfigRepository;
  tokenRepository: IOAuthTokenRepository;
  tokenEncryption: TokenEncryptionPort;
  spreadsheetColumnPort: ISpreadsheetColumnPort;
  correctionParser: ColumnMappingCorrectionParser;
  correctionStateRepository: IMappingCorrectionStateRepository;
  headerDetectionPort: HeaderDetectionPort;
  llmHeaderDetectionPort: HeaderDetectionPort;
  llmColumnInferencePort: ColumnInferencePort;
  messagingPort: MessagingOutputPort;
  transitionState: TransitionConversationState;
  stateTtlSeconds: number;
}
```

#### `ConfirmColumnMappingInput`

```ts
interface ConfirmColumnMappingInput {
  userId: string;
  externalId: string;
  channel: 'telegram' | 'whatsapp';
  statePayload: Record<string, unknown> | null;
}
```

#### `ConfirmColumnMappingOutput`

```ts
interface ConfirmColumnMappingOutput {
  nextState: FsmState;
  message: string;
  payload?: Record<string, unknown>; // Includes validated headerRowIndex when available.
}
```

### Domain Port

#### `ColumnMappingCorrectionParser`

```ts
interface ColumnMappingCorrectionParser {
  parse(message: string): CorrectionParseResult;
}
```

```ts
type CorrectionParseResult =
  | { kind: 'success'; field: GasttoField; columnRef: string }
  | { kind: 'failure'; reason: string };
```

#### `ISpreadsheetColumnPort`

```ts
interface ISpreadsheetColumnPort {
  listAvailableColumns(input: ListAvailableColumnsInput): Promise<AvailableColumn[]>;
}
```

```ts
interface ListAvailableColumnsInput {
  provider: SpreadsheetProvider;
  fileId: string;
  sheetName: string;
  accessToken: string;
  headerRowIndex?: number; // 1-based; defaults to row 1
}
```

```ts
interface AvailableColumn {
  index: number;
  columnHeader: string;
}
```

### Repository Port

#### `IMappingCorrectionStateRepository`

```ts
interface IMappingCorrectionStateRepository {
  save(userId: string, state: MappingCorrectionStateSnapshot, ttlSeconds: number): Promise<void>;
  load(userId: string): Promise<MappingCorrectionStateSnapshot | null>;
  clear(userId: string): Promise<void>;
}
```

```ts
interface MappingCorrectionStateSnapshot {
  originalMapping: ColumnMapping[];
  corrections: MappingCorrection[];
  unmappedFields?: GasttoField[];
  status: MappingCorrectionStatus;
  proposalId?: string;
  spreadsheetId?: string;
  provider?: SpreadsheetProvider;
  fileId?: string;
  sheetName?: string;
}
```

## Data Model

- `column_mappings` table (see [`docs/architecture/data-model.md`](docs/architecture/data-model.md))
  - `spreadsheet_id` (FK → `spreadsheet_configs.id`, CASCADE)
  - `gastto_field` (TEXT, CHECK: `monto`, `moneda`, `categoria`, `fecha`, `concepto`, `medio_pago`, `subcategoria`)
  - `column_index` (SMALLINT)
  - `column_header` (TEXT)
  - `inferred` (BOOLEAN, default `true`)
  - `confirmed_at` (TIMESTAMPTZ, NULL = pending confirmation)

- Redis key: `conversation:{userId}:mapping-correction`
  - Value: JSON-serialized `MappingCorrectionStateSnapshot`.
  - TTL: `MAPPING_CORRECTION_TTL_SECONDS` (default 1800 seconds / 30 minutes).

## Error Handling

| Scenario                                   | Behavior                                                                                                     |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| Missing OAuth token                        | `reconnectAccount` message sent; transitions to `ONBOARDING_START`.                                          |
| Expired / revoked token                    | `reconnectAccount` message sent; transitions to `ONBOARDING_START`.                                          |
| Token decryption failure                   | `reconnectAccount` message sent; transitions to `ONBOARDING_START`.                                          |
| Missing `SpreadsheetConfig`                | `reconnectAccount` message sent; transitions to `ONBOARDING_START`.                                          |
| No proposed mappings                       | `noMappingToConfirm` message sent; stays in `ONBOARDING_MAPPING`.                                            |
| Unparseable correction message             | `correctionParseFailurePrompt` sent; stays in `ONBOARDING_MAPPING`.                                          |
| Several fields in one correction message   | `multipleMappingCorrectionsPrompt` sent; no correction is applied and the FSM stays in `ONBOARDING_MAPPING`. |
| Invalid column reference                   | `invalidColumnPrompt` sent with available columns; stays in `ONBOARDING_MAPPING`.                            |
| Redis save failure                         | Error propagated; no confirmation message sent; no state transition.                                         |
| Transition failure after valid correction  | Updated mapping message is not sent; error propagated so the user never confirms unseen state.               |
| Invalid or mismatched active proposal      | Recovery prompt sent; stays in `ONBOARDING_MAPPING`; unseen repository rows are never confirmed.             |
| Complete replacement on confirmation fails | Transaction rolls back; no confirmation message or category transition occurs.                               |

## QA Checklist

### RuleBasedColumnMappingCorrectionParser

- [x] Recognizes Spanish field synonyms (`categoría`, `monto`, `fecha`, `concepto`, `moneda`, `medio de pago`).
- [x] Recognizes English field synonyms (`category`, `amount`, `date`, `description`, `currency`, `payment method`).
- [x] Recognizes optional subcategory synonyms in Spanish, English, and Portuguese without confusing them with category.
- [x] Extracts column references as letters (`E`), numbers (`5`), or header names (`"Descripción"`).
- [x] Rejects messages containing several distinct Gastto fields.
- [x] Rejects a combined category/subcategory message without applying either correction.
- [x] Returns explicit failure for confirmation messages like "sí" or unrelated text.

### CorrectColumnMapping use case

- [x] Valid single-field correction returns updated mapping and persists correction state.
- [x] Cumulative corrections for different fields are accumulated.
- [x] New correction for the same field replaces the previous correction.
- [x] A correction adds a field missing from the inferred proposal and removes it from `unmappedFields`.
- [x] A correction can add optional `subcategoria`; unsupported payload field names are discarded during `unmappedFields` restoration.
- [x] Invalid column reference returns available columns without persisting state.
- [x] Parse failure leaves state unchanged and returns a helpful copy.
- [x] Multi-field messages leave state unchanged and request one correction per message.
- [x] Rejection intent retains the active proposal and compatible corrections while listing columns and Gastto fields for continued manual correction.
- [x] Missing spreadsheet config triggers reconnect flow.
- [x] Missing proposed mappings returns appropriate message without transition.
- [x] Missing or expired token triggers reconnect flow.
- [x] Token decryption failure triggers reconnect flow.
- [x] Redis save failure prevents confirmation message and state transition.

### ConfirmColumnMapping use case

- [x] Confirms all mappings and transitions to `ONBOARDING_CATEGORIES`.
- [x] Persists accumulated replacements and newly mapped fields before confirmation.
- [x] Clears transient correction state after successful persistence and confirmation.
- [x] Missing config triggers reconnect flow.
- [x] No mappings returns appropriate message.
- [x] Repository failure prevents confirmation message.

### RedisMappingCorrectionStateRepository

- [x] `save` serializes the snapshot and calls `SETEX` with the configured TTL.
- [x] `load` deserializes the snapshot and returns `null` when the key is missing.
- [x] `load` returns `null` for malformed JSON.
- [x] `clear` deletes the correction state key.

### Message worker

- [x] `ONBOARDING_MAPPING` routes confirmation intent to `ConfirmColumnMapping`.
- [x] A successful mapping confirmation immediately invokes `DetectCategories` in the same job.
- [x] `ONBOARDING_MAPPING` routes correction intent to `CorrectColumnMapping`.
- [x] `ONBOARDING_MAPPING` routes first entry (no `mappings` payload) to `InferColumnMapping`.

## Related User Stories

- [`HU-4.05 — Infer and propose column mapping`](../user-stories/01-mvp/01-Vinculación%20de%20planilla%20%C2%B7%20Release%201%20MVP/HU-4.05-infer-and-propose-column-mapping/HU-4.05%20%E2%80%94%20Infer%20and%20propose%20column%20mapping.md)
- [`HU-4.06 — Confirm or correct column mapping`](../user-stories/01-mvp/01-Vinculación%20de%20planilla%20%C2%B7%20Release%201%20MVP/HU-4.06-confirm-or-correct-column-mapping/HU-4.06%20%E2%80%94%20Confirm%20or%20correct%20column%20mapping.md)

## Notes

- The transient correction state intentionally lives in Redis while the conversation FSM remains in PostgreSQL, following ADR-003.
- `ColumnMappingCorrectionState` is immutable; each correction returns a new value object and its current mapping includes corrected fields that were absent from the original proposal.
- The parser is deterministic and dependency-free so it can be replaced by an LLM-based adapter later without changing the use case.
- `MAPPING_CORRECTION_TTL_SECONDS` is configurable via environment variables; the default is 1800 seconds (30 minutes).

## Recovery guidance (2026-11-15)

Invalid columns, unparseable or multiple corrections, rejected mappings and resumption prompts include `Escribí cancelar si quieres salir.`. Settings header/mapping failures first persist `SETTINGS_SHEET`, then ask for a number from the existing sheet list. No failed correction changes the active destination.

## Setup message formatting (2026-11-16)

Invalid-column lists, correction examples, rejected proposals, and resume prompts separate context, action, and the exact optional footer `Escribí cancelar si quieres salir.`. Required cancellation/restart sequences use numbered steps without an optional footer. Field labels, column numbers, and proposal guards are preserved. See [conversational message formatting](./conversational-message-formatting.md).

## Downstream mapping identity (2026-11-24)

Successful confirmation returns and persists the configuration ID (`spreadsheetId`), reviewed `proposalId`, provider/file/sheet, valid effective `headerRowIndex`, and `confirmedMappings` containing each field, column, header and exact ISO confirmation timestamp. These values describe the proposal actually written by `replaceBySpreadsheetId`. They survive category edits and payment review, allowing downstream reads to detect missing or replaced rows instead of treating a lost payment column as intentionally unmapped. Invalid header input uses the stored header row, or row 1 if absent.

Inconsistent category setup returns from `ONBOARDING_CATEGORIES` to `ONBOARDING_MAPPING` with destination metadata and no confirmable draft. Writing `revisar` generates a fresh mapping proposal through the existing no-proposal worker route; cancellation remains available.

## Presented category proposal handoff (2026-11-24)

The mapping `proposalId` remains distinct from the downstream `categoryProposalId`. Category presentation evidence binds both the mapping snapshot and the reviewed category draft. After an interrupted handoff, an affirmative reply first re-presents or re-detects categories and waits; it cannot accept a previously unseen list or open payment review in the same incoming message. Missing mappings continue to require fresh mapping review.

## Telegram buttons (2026-12-12)

Each proposal, both the initial one and every corrected one, shows `✅ Confirmar`, `Ver columnas`, `Elegir otra hoja` and `Cancelar`. The binding hash covers `proposalId` and the mappings, so after a correction the previous message's `✅ Confirmar` is stale.
- `✅ Confirmar` runs `ConfirmColumnMapping` and then category detection, the same as typing `sí`.
- `Ver columnas` calls `CorrectColumnMapping.listColumns`. This replaces the earlier synthetic `ZZZ` column correction for typed "ver columnas" as well.
- `Elegir otra hoja` returns to `ONBOARDING_SHEET` with `step: 'choose-another-sheet'`.

Written corrections remain text. Typed replies keep working, and WhatsApp receives the same text without buttons. A button from an older, changed or expired prompt answers `onboardingCopies.controlsStale()` and changes nothing. See the [bind onboarding controls ADR](../adr/2026-12-12-bind-onboarding-controls.md).
