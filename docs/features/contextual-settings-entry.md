# Contextual settings entry

## Delivered scope

Telegram supports explicit settings entry from eligible idle, a grounded root menu, complete sheet changes within the current Google file and ordinary file changes through recent/search/link discovery. Root navigation hands other options to their existing handlers. Initial onboarding, OAuth internals, email/account replacement, account deletion, standalone catalog editors and WhatsApp retain their documented compatibility contracts. Their remaining migration belongs to master phase 7.

This extends the [file-change plan](../../ai/plans/2026_12_07-contextual_settings_file_change/2026_12_07-contextual_settings_file_change-plan.md) and implements the two slices of the [settings-entry plan](../../ai/plans/2026_12_06-contextual_settings_entry/2026_12_06-contextual_settings_entry-plan.md). Automated evidence and pending manual/provider/release acceptance are recorded there; implementation is not rollout authorization.

## Entry and active expenses

In an eligible enabled scope, admitted ordinary text, including `configuración`, goes through the existing router. A standalone `Quiero cambiar de hoja` can propose strict parameterless `request_settings_entry`. The application resolves trusted identity, access, current state, configuration and execution ownership. Only claim-free, ready idle enters the root menu. Entry does not choose a destination or grant confirmation authority. `request_reconfiguration` remains a separate save-recovery operation.

Questions such as `¿Qué puedo configurar?`, `¿Qué categorías tengo?` and `¿Qué hoja estoy usando?` retain their existing informational operations. They do not enter settings, issue entry bindings or change a candidate. Negated, ambiguous and mixed requests clarify before any action.

An active expense, correction/choice/catalog-consent stage, retry, undo or other process blocks entry. Guidance names the actual continuation and preserves draft, amount stage, controls, deadline, reminders and FIFO. No settings request is remembered. Finish or cancel through the current process, resolve any queued reviews and make a fresh request from idle. Existing immediate-undo housekeeping consumes its one-message grant when appropriate; financial execution claims remain protected before interpretation.

## Sheet interaction contract

| State/screen | Conversational operation | Current typed authority |
| --- | --- | --- |
| `IDLE/default` | `request_settings_entry`; existing help/query/expense capabilities | Presented entry action opens the root |
| `SETTINGS_MENU/settings-root` | Grounded `select_option`, request-only controls, reviewed help | A presented menu position selects a wired handler; status remains a read |
| `SETTINGS_SHEET/settings-sheet` | Grounded displayed sheet name, ordinal or number | A presented sheet position starts access validation |
| `SETTINGS_MAPPING/settings-columns` | Grounded column-position answer; standalone `sí`/`no` only answers that question | Reuse or remap the candidate; reuse still verifies headers |
| `SETTINGS_MAPPING/settings-mapping` | `edit_settings_mapping` with a supported field and literal column reference, reviewed help, request-only controls | Continue this mapping review, back or cancel |
| `SETTINGS_CATEGORIES/settings-categories` | Candidate hierarchy edit, reviewed help, request-only controls | Continue to payment review, back or cancel |
| `SETTINGS_CATEGORIES/settings-payment` | Candidate payment edit, reviewed help, request-only controls | Activate the complete destination, back or cancel |

Telegram sheet-origin and ordinary file-origin candidates without account replacement belong to this migrated candidate scope. The validated job channel reaches both the destination flow and its activation port; message text, model output and candidate fields cannot select the compatibility contract. Unmarked WhatsApp candidates, including queued flows, retain numeric sheet selection, column-position answers and written stage/final confirmation. Persisted interaction-version or presentation metadata keeps a flow protected even when the caller supplies WhatsApp; missing channel context also requires controls. Unknown substeps fail closed. Existing valid unbound Telegram root/sheet flows are validated and re-presented before accepting another turn; the queued legacy reply is discarded rather than replayed after recovery. Malformed present metadata is not silently treated as an absent binding.

Natural and typed choices resolve against the same successfully displayed ordered snapshot. Lists expose at most 20 sheet options. Ambiguous references such as `esa` never select a default. Settings-owned dispatch reuses the shared reference resolver without calling onboarding selection handlers. Provider access must still succeed for a chosen sheet.

Mapping edits use strict `edit_settings_mapping { field, columnReference }`. The router can recognize natural assignments, including `Medio de pago culumna 1`, or canonical `medio_pago=1`; the application grounds the reference in the original message and resolves it against the reviewed header snapshot. Numbers are one-based, letters resolve to positions, and quoted header names require a unique normalized match. Empty, out-of-range, invented, competing or mixed/negated references are rejected. A column owned by another field reports that owner without dropping either association. Successful edits rotate the proposal and invalidate previous controls; rejected edits preserve candidate, deadline and current controls and produce one actionable reply. No edit activates the destination.

Only field labels and actual header positions (at most sixty columns with headers up to two hundred characters) enter the bounded router projection. Preview samples and internal identifiers are excluded. Mapping review shows available columns and missing fields. Unrepresentable headers offer back/cancel recovery rather than silently truncating the target. Categories and payments retain their existing original-message parsers: `categorías: Nombre; Otra > Subcategoría` and payment add/rename/remove commands. Other edit kinds and legacy branches retain their existing scope. See [the column assignment decision](../adr/2026-12-08-validate-contextual-settings-column-assignments.md).

Field recognition is independent of column-reference parsing. A recognizable field in the original request must agree with the model proposal even when its quoted header has been masked as data; `fecha en "Pago"` cannot become a payment-field edit. Column markers are complete words, so `columna "Pago"` and `column "Pago"` do not introduce a spurious letter reference.

The mapping review and its keyboard fit a single message within the 4,096 UTF-16-unit delivery budget. When needed, displayed header labels are abbreviated without splitting surrogate pairs; every column position and field association remains visible, and the screen directs the user to select by number or letter. The full preview, mapping headers, router header context, target binding and existing deadline are preserved. Recovery-only mapping presentations do not offer contextual edits or continuation authority.

In migrated Telegram sheet/file reviews, `categorías: viajes` adds the named category while preserving every existing category and child in the candidate. `categorias:` without the accent is also accepted. Repeated normalized parent/child names are merged without duplicates; `categorías: Servicios > Gas, Agua` adds separate children to that parent, matching the displayed comma-separated hierarchy. This syntax adds entries; it does not rename, remove or replace the hierarchy. Invalid or overlong new names preserve the draft and its current controls. Successful edits require a fresh presentation and invalidate earlier consent. Unmarked WhatsApp and account-replacement reviews retain their legacy full-list replacement grammar.

Merging also combines normalized aliases already present in the draft: `Café > Bar` and `Cafe > Grano` become `Café > Bar, Grano`, preserving the first parent/child spellings and the union of their children without mutating the observed state. Each semicolon-separated entry permits at most one `>`; extra separators, including empty intermediate or trailing fragments (`Viajes > Vuelos >> Hoteles` or `Viajes > Vuelos >`), reject the entire edit without changing the draft, deadline or controls. The strict separator check also applies to legacy replacement reviews.

Category and payment review screens list one concrete editing command per bullet. Category guidance separates adding a parent, one child and several children from the `Continuar revisión` instruction. Payment guidance separates add/rename/remove examples from final activation and explains that the reviewed configuration applies to future expenses while historical expenses retain their original file and sheet.

Written confirmation/cancellation requests use `request_settings_controls`; they point to current controls without executing consent, discarding a candidate or renewing expiry. Each intermediate mapping/category continuation and final activation needs a distinct current button. Material edits, navigation and new presentations supersede earlier authority. The old destination remains active throughout candidate review.

## Presentation and callbacks

The strict grammar is `st1:<verb>:<reference>[:<position>]`. References are opaque 22-character base64url values. Verbs are `e` entry, `o` displayed option, `c` intermediate continuation, `a` final activation, `b` back and `x` cancellation. Only `o` has a position, from 1 through 20. No identities, provider IDs, names or edited content are encoded. Unknown versions, extra members and malformed positions are rejected by parser/job boundaries.

Versioned conversation JSONB binds screen, flow/candidate target hash, source configuration ID/fingerprint, presentation revision, reference, allowed actions, ordered options and deadline. The source fingerprint catches same-ID destination changes. Canonical target hashing is independent of PostgreSQL JSONB object-key order. Persist unpresented before sending; only successful delivery followed by a guarded marking write authorizes that exact binding. Failed/uncertain sending, failed marking, changed context or lease loss grants no authority. Stale clicks preserve newer valid controls.

Idle entry evidence expires after ten minutes without creating a flow. Settings keep the existing thirty-minute inactivity policy for accepted edits/navigation. Informational replies, control requests and formal re-presentation preserve the existing deadline. Text captured before presentation is rejected; Telegram text timestamps have second precision, so immediate same-second replies can require a fresh reply or a button.

Typed callbacks bypass the router. Identity/access/deletion/claim/state/presentation/expiry and live execution checks remain mandatory. Model independence does not remove provider prerequisites for sheet access, inference or detection. Local escape and presentation recovery remain available before OAuth as specified below; other effects retain ordinary admission.

## Activation and failure recovery

For migrated candidates, the activation transaction independently validates current delivered final consent, receipt time, candidate, source configuration/fingerprint, actual file, stage, revision, expiry, claim absence and live execution ownership. A direct legacy-style activation call cannot bypass consent for a persisted migrated sheet flow, including when its channel is omitted or supplied as WhatsApp. Only trusted WhatsApp context with no persisted migration metadata retains legacy activation; its existing revision, expiry, candidate and source checks still apply. Configuration, mappings, categories, payments, active-version switch and, for migrated flows, idle activation receipt commit together. Historical expenses retain their original destination.

Duplicate or obsolete controls cannot create another configuration. The bounded idle receipt records reference, flow, committed configuration and time. If delivery fails after activation, the committed result remains recoverable and is not executed again. A repeated matching activation control can acknowledge the result while that configuration is still current. Transaction failure retains the old active configuration; recovery never promotes credentials or replays an expense.

Loss of actual Redis ownership during admission, interpretation, token/provider reads, presentation or transaction handoff invalidates subsequent work. Nested async contexts cannot regain an invalidated lease. Private messages, previews, payloads, references and credentials do not enter telemetry; observations distinguish proposal, dispatch/result and delivery.

## Recovery, modes and compatibility

New formal commands trim and case-fold only and accept no arguments, suffixes or punctuation variants:

- `/ajustes`: present eligible idle entry controls; give stage guidance during an expense; recover the current migrated settings screen without changing its candidate/deadline. It never schedules later entry.
- `/cancelar`: discard only the current valid cancellable flow through its guarded owner. Preserve claims and expense FIFO. It never saves, deletes or retries.
- `/revisar` and `/opciones`: retain their existing expense-only recovery scope.

Existing `/start`, `/eliminar_cuenta`, access input, `empezar`, `continuar` and OAuth callback contracts retain their bounded protocol/setup roles. They do not become general settings effects. Root menu deletion navigation still opens only its existing separately confirmed preview.

Off/shadow/cohort changes and router failure never restore retired lexical settings opening, root/sheet selection, written confirmation or ordinary-word discard in migrated scopes. Shadow observes without dispatching. Current callbacks and exact recovery remain usable under their own dependencies. Deferred account-replacement/standalone-editor/WhatsApp branches retain their old internal grammars explicitly. A worker downgrade must preserve versioned evidence, receipt and consent checks; a flag rollback alone is not permission to run an older consent contract.

## Verification

Unit tests exercise real application transitions/context, grounding, separate consent, failed delivery/marking, stale/changed targets, back, edits and post-commit response failure. Disposable PostgreSQL tests independently exercise consent, concurrency and rollback. PostgreSQL/Redis webhook-to-worker tests exercise entry, expense protection, callbacks, modes, reconnection and live lease loss with controlled providers. Runtime contract/policy/prompt and development protocol fixtures are versioned together. Fixtures do not measure provider accuracy; real Spanish chat, independent labels/budgets and promotion remain separate pending evidence.

## File destination interaction (2026-12-07)

Root option 3 starts an ordinary Telegram Google file candidate without account replacement. Idle `Quiero cambiar de archivo` still opens the root first. `SETTINGS_FILE/settings-file` permits grounded `select_option`, strict `find_settings_file`, request-only controls and help. `settings-file-search` permits grounded discovery, help and request-only controls, with no hidden file choices. Search-input buttons offer back/cancel. Names, ordinals and numbers select only the delivered list; duplicate labels clarify.

`find_settings_file` accepts `{ kind: 'search' | 'link', userReference }` up to 2,048 characters. Literal search terms are 2–200 characters; `buscar` opens search input. Application grounding checks the original message, rejects paraphrased/ungrounded, negated or mixed references and parses one supported HTTPS Google Sheets/Drive link. It accepts no model-provided IDs or fetch instruction. Recent/search discovery retains existing provider limits, caps displayed options at twenty and preserves the list/source for back. Empty results offer search/link/back/cancel recovery.

Displayed file labels are trimmed and limited to 200 UTF-16 code units, with an ellipsis for longer names and no split surrogate pairs. The candidate retains each complete file name and provider ID in its hashed payload. Text resolves the displayed label; buttons and numbers resolve its ordered position. If abbreviation produces duplicate labels, text clarifies and the user can choose by number or button. Long file names also remain usable throughout downstream review.

After native-file/access validation, the candidate lists sheets. A chosen sheet requires read/write validation and immediately starts fresh mapping inference; file changes never offer reuse-position authority. Existing owned parsers handle mapping/category/payment edits. Independent continuation controls precede final review of file, canonical link, sheet, columns and catalogs with `Activar esta planilla`. Outside-list links use `Planilla del enlace`. Private URL queries are neither projected nor logged.

File JSONB uses `settingsInteractionVersion: 2` and strict `settingsFileChange: { version: 2, kind: 'file-change', sourceConfigId, sourceConfigHash }`. The strict presentation also has version 2 and kind `file-change`. Entry/root/sheet v1 stays supported. Canonical full-target hashes exclude only presentation evidence and tolerate JSONB key order. Unknown, incomplete or malformed marked evidence fails closed. Valid old unmarked drafts recover through fresh v2 presentation without replaying queued text. Back from search returns to its list, sheet to file, and file to root; review back removes downstream mapping/catalog/payment authority and data.

An unmarked legacy file draft at `SETTINGS_MAPPING/same-columns` recovers to sheet selection under a guarded v2 presentation, preserving its file, sheet list, selected sheet and existing deadline. Recovery drops old access/preview/mapping/catalog/payment evidence and proposals. A fresh sheet selection validates access and infers a new mapping; the old column-position reply is discarded. This exception never repairs marked malformed drafts or grants file-column reuse authority.

Operations recheck identity/access/deletion, snapshot, source fingerprint and actual execution ownership around material reads. Activation independently checks persisted file consent and every material candidate field, permitting a different file only in validated file scope. Trusted-channel downgrade or direct legacy activation cannot bypass marked scope. Configuration/mappings/catalogs/version switch and receipt commit atomically. Duplicate final clicks acknowledge only a still-current receipt; post-commit delivery failure never creates another version. Historical expense references and OAuth credentials are preserved.

Exact `/ajustes` and `/cancelar` keep their existing scopes. Informational and written confirm/back/cancel requests preserve candidate, current controls, deadline and queue. In off/shadow/cohort-excluded/provider-unavailable modes, callbacks and exact recovery retain their own dependencies and retired text authority remains unavailable. Account replacement, OAuth internals, standalone catalog editors, onboarding, deletion, Microsoft and WhatsApp migration remain deferred to the master.

The minimum compatible worker supports v1/v2 parsing, file-kind activation, receipts and lease guards. Do not send v2 drafts to an older binary; pause/drain workers for coordinated rollback and retain the compatible consent contract. No SQL migration is required. The opt-in `compose.local.semantic.yml` adds `SETTINGS_FILE`; source hot reload does not update Compose environment. For an approved local stack, use its established project/env invocation plus this override and `up -d --no-deps --force-recreate app`. Verify only `SEMANTIC_ROUTER_STATE_MODES` with `exec app printenv SEMANTIC_ROUTER_STATE_MODES`. This documentation does not recreate containers or change production flags.
