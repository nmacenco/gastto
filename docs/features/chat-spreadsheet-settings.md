# Feature: Chat spreadsheet settings

Telegram idle/root entry, sheet-origin and ordinary file-origin candidates now follow [contextual settings entry](./contextual-settings-entry.md), including semantic navigation, delivered controls, exact recovery and transactional final consent. This scoped contract supersedes legacy written entry/selection/confirmation/cancellation below only in those migrated scopes; other branches and WhatsApp remain explicit compatibility.


When Telegram access approval is enabled, option 7 starts an email replacement request. The approved old email, OAuth token and spreadsheet stay active while the new request waits or while the user configures a new Google spreadsheet. A candidate token is stored separately and promoted with the confirmed destination in one transaction. See [Telegram access approval](./telegram-access-approval.md).

## Purpose

Let a user inspect the stored Google or Microsoft connection and current spreadsheet destination from chat.

## Behavior (Implemented)

- `8. Eliminar cuenta` opens the account deletion confirmation preview in development. Production replies that deletion is not yet available until the complete cleanup flow ships. See [account deletion](./account-deletion.md).

- Telegram `configuración` uses the constrained router; eligible explicit entry opens the menu. WhatsApp retains the exact shortcut from `IDLE`. The setup-completion message includes an immediate expense example and tells the user that option 5 manages categories and subcategories. While an expense is active, the user is asked to finish or cancel it first. An unresolved financial execution claim remains protected.
- `1` reports stored credential status (`missing`, `revoked`, or `available`), provider, and selected file and sheet names. An expired access token remains `available` when a non-revoked credential is stored. The message explains that live access was not checked. Incomplete destinations show onboarding guidance.
- `2` starts voluntary Google reauthorization when the current destination has a file and sheet. `3` lists recent Google spreadsheets and starts a file candidate. `4` lists sheets in the current file and starts a sheet candidate. Unknown responses show menu guidance.
- `6` opens the active destination's payment catalog as a local draft. `detectar` reads proposed values from the mapped payment column; manual editing remains available without provider access. An empty confirmation activates configured catalog mode. See [payment methods](./payment-methods.md).
- `5` opens the active destination's category and subcategory hierarchy as a local draft. It works without a Google OAuth request and requires an already configured file and sheet.
- When the destination has no mapped `subcategoria` column, the draft explains that child selections remain local to Gastto and will not be written to the spreadsheet.
- Draft commands add, rename, move, or deactivate hierarchy entries. Child commands require their parent; removing a parent lists its affected children. Every edit refreshes the 30-minute deadline and leaves the active catalog untouched. Typing `configuración` again shows the same draft.
- The category draft presents each editing example on its own bullet line, followed by separate confirmation and cancellation guidance.
- `confirmar` accepts the complete branch change and saves the hierarchy together with the transition to `IDLE` in one database transaction. The commit checks the current revision, flow, expiry, configuration ownership, active destination, catalog baseline, and absence of a financial execution claim. A stale or conflicting attempt changes no catalog data and asks the user to reopen settings. Database failures retain the draft for retry.
- `cancelar` or expiry discards the draft. An empty active hierarchy cannot be confirmed. Names reserved by another active or inactive identity cannot be used for renames or moves. Adding a deactivated name reactivates its original ID, while reactivating a parent leaves its old children inactive.
- File selection accepts a displayed number, `buscar` followed by a name, a name after the search prompt, or a supported HTTPS Google Sheets or Drive link. Search returns a fresh numbered list. An inaccessible file or a file without sheets remains in file selection. A direct link outside the displayed list uses a generic file label.
- Selecting a file lists its sheets without changing the active configuration. The selected sheet must pass read/write validation. A file change always remaps columns, even when the user says the positions are unchanged; the new file's categories, linked subcategories, and payment methods are read and reviewed before final confirmation.
- A sheet candidate is checked for read/write access. The user chooses whether columns keep the same positions (grounded text or controls in migrated Telegram candidates); saved positions are reused only when header row metadata and normalized headers agree. Otherwise a new mapping is proposed. Corrections use `campo=número`. The candidate's categories and linked subcategories are then shown for confirmation or editing with `categorías: Nombre; Otra > Subcategoría`.
- In migrated Telegram file/sheet reviews, `categorías: viajes` adds to the candidate hierarchy without removing existing categories or children. `categorias:` is accepted without the accent, and comma-separated children are added individually to their named parent. Repeating an entry does not duplicate it. This additive syntax does not rename/remove entries; unmarked WhatsApp and account-replacement reviews retain full-list replacement. See [contextual settings entry](./contextual-settings-entry.md).
- Discovery, corrections, and category review change only the owned conversation payload. Final payment confirmation (a current delivered button for migrated Telegram sheet/file candidates) atomically creates a new active configuration with its mappings and both vocabularies and leaves the former version available for historical expenses. Cancellation, expiry, validation failure, and stale responses leave the former version active.
- In deferred branches, exact `cancelar`, `salir`, `cancel`, or `exit` clears only the observed settings flow to `IDLE` through a revision-guarded transition before replying. The discarded vocabulary draft or destination candidate cannot activate a configuration or change credentials. OAuth nonce and reminder cleanup follows the successful transition. Accepted edits/navigation refresh the 30-minute inactivity deadline; migrated informational/control-request/re-presentation turns preserve it. Expiry returns to `IDLE` through a guarded transition, clearing the payload.
- The menu flow holds a random flow ID. No OAuth credential or account email is copied into its payload or status message.
- Google reauthorization creates a 15-minute OAuth nonce and a reminder after 10 minutes. Reminders rotate the nonce even when the old token remains valid. They preserve the original settings deadline and stop at expiry.
- The callback accepts either `code` and `state`, or provider `error` and `state`. Denial, expiry, failed read/write validation, and cancellation leave the old encrypted credential and destination intact. Provider error text is never shown in HTML or chat.
- A successful callback validates the newly exchanged token against the configured file and sheet without saving it first. The encrypted replacement and guarded transition to `IDLE` commit in one database transaction. A stale callback changes neither token nor state. Transient exchange or database failures leave the owned OAuth flow available for retry until its deadline.
- After a guarded exit, cleanup removes only that flow's nonce and reminder. An abandoned callback remains invalid even if external cleanup fails.

## Interface

`GetSpreadsheetSettings.execute({ userId }): Promise<SettingsSummary>` reads stored configuration and credentials without calling a provider. The chat command is handled by the message worker. The existing `/auth/google/callback` route accepts successful authorization and denial with a required `state`; no new route is added.

`SettingsVocabularyFlow.start/reply` manages the owned draft in `SETTINGS_MENU`. `SettingsVocabularyCommit.execute` returns `committed`, `stale`, or `conflict` and performs the catalog and conversation write atomically.

## Data Model

`conversation_states.current_state` permits `SETTINGS_MENU` after migration `0010_add_settings_menu_state`, `SETTINGS_OAUTH` after `0011_add_settings_oauth_state`, sheet review states after `0013_add_settings_sheet_states`, and `SETTINGS_FILE` after `0014_add_settings_file_state`. Migration `0012_friendly_omega_flight` versions configurations. The settings payload contains flow and proposal ownership; `expires_at` contains the deadline. See [data model](../architecture/data-model.md).

## Recovery guidance (2026-11-15)

File choices are revalidated as native Google spreadsheets before reading sheets. Unsupported formats retain the candidate and active destination. Settings read errors offer repetition only for retryable failures; permanent errors use `cancelar`, `configuración`, option `3`. Mapping recovery commits the return to sheet selection before sending its instructions. Invalid mapping replies, missing headers, payment detection failures, empty category drafts and invalid replacement emails explain a valid continuation and cancellation. Candidate activation and credential promotion keep their existing revision guards.

## Message readability

File/sheet selection and recovery messages separate explanations, actions, and optional cancellation with blank lines. The optional footer is `Escribí cancelar si quieres salir.`. Required cancellation and restart sequences use numbered steps without a duplicate optional footer. Commands, candidate preservation, and state guards are unchanged. See [conversational message formatting](./conversational-message-formatting.md) for the composition contract and implemented scope.

## Setup message formatting (2026-11-16)

The menu preserves options 1–7 and separates the number prompt from cancellation. OAuth links, mapping/category review instructions, payment examples, and draft warnings use explicit paragraphs. The exact optional exit is `Escribí cancelar si quieres salir.`. Mandatory exit/reopen sequences use numbered steps; no extra optional exit is appended. See [conversational message formatting](./conversational-message-formatting.md).

## Final readability audit (2026-11-16)

The expiry notice separates its outcome from the `configuración` command. No cancellation is advertised after the flow has expired. See [conversational message formatting](./conversational-message-formatting.md) for scope and intentional exceptions.


## Procedural questions

[Contextual help](./contextual-help.md) explains the existing menu and sheet-change procedure from idle or presented expense review. Asking how to configure never opens the menu or creates a candidate. Review guidance requires finishing/cancelling active expenses first, including queued reviews, and does not retain a settings request for later. Runtime capabilities determine which options can be advertised.


## Reconnecting without access approval

For an already selected Google file/sheet with missing or revoked stored credentials and access approval disabled, contextual help points to `configuración` then `2. Volver a autorizar Google`, when that handler is wired. `empezar` is reserved for incomplete initial configuration. Help itself neither opens settings nor starts OAuth.

## Current-data queries (2026-12-04)

A question such as `¿Qué hoja estoy usando?` now uses [current data queries](./current-data-queries.md) to report the active committed local destination. It does not expose a candidate, enter settings or verify provider access. `¿Cómo cambio de hoja?` remains procedural help; changing the destination still requires the existing settings flow.

## Contextual file discovery and consent

During migrated Telegram mapping review, contextual requests such as `Medio de pago culumna 1` and canonical `medio_pago=1` can associate an omitted field with an existing free column. The review lists header positions and fields still unassigned. Occupied targets are rejected without deleting another mapping; invalid edits preserve the draft and controls and receive one actionable response. This does not create physical spreadsheet columns or activate the destination. See [contextual settings](./contextual-settings-entry.md).

Migrated payment review distinguishes a missing payment-column association, an empty mapped column and a populated catalog. Detection failure preserves category review and offers its current continuation button for retry. Accepted detection/catalog edits use one delivered full review, and `/ajustes` recovers failed delivery without replaying the edit or renewing expiry. Mapping changes require category/payment review again. See [payment methods](./payment-methods.md).

Ordinary Telegram option 3 uses [version-2 contextual file consent](./contextual-settings-entry.md#file-destination-interaction-2026-12-07): grounded recent/search/link discovery, immediate fresh mapping, independent reviews and final `Activar esta planilla`. The numeric/search/link/written-confirmation grammar above remains only for trusted unmarked WhatsApp and account-replacement compatibility. Entry opens the root without preselecting a file. Lists, back, exact recovery, source fingerprints and committed receipts follow that scoped contract.
