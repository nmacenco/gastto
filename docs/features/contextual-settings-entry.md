# Contextual settings entry

## Delivered scope

Telegram supports explicit settings entry from eligible idle, a grounded root menu and the complete change of sheet within the current Google file. Root navigation hands other options to their existing handlers. File changes, initial onboarding, OAuth internals, email/account replacement, account deletion, standalone catalog editors and WhatsApp retain their documented compatibility contracts. Their remaining migration belongs to master phase 7.

This implements the two slices of the [settings-entry plan](../../ai/plans/2026_12_06-contextual_settings_entry/2026_12_06-contextual_settings_entry-plan.md). Automated evidence and pending manual/provider/release acceptance are recorded there; implementation is not rollout authorization.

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
| `SETTINGS_MAPPING/settings-mapping` | `edit_settings_draft/mapping`, reviewed help, request-only controls | Continue this mapping review, back or cancel |
| `SETTINGS_CATEGORIES/settings-categories` | Candidate hierarchy edit, reviewed help, request-only controls | Continue to payment review, back or cancel |
| `SETTINGS_CATEGORIES/settings-payment` | Candidate payment edit, reviewed help, request-only controls | Activate the complete destination, back or cancel |

Telegram sheet-origin candidates without account replacement belong to this migrated candidate scope. The validated job channel reaches both the destination flow and its activation port; message text, model output and candidate fields cannot select the compatibility contract. Unmarked WhatsApp candidates, including queued flows, retain numeric sheet selection, column-position answers and written stage/final confirmation. Persisted interaction-version or presentation metadata keeps a flow protected even when the caller supplies WhatsApp; missing channel context also requires controls. Unknown substeps fail closed. Existing valid unbound Telegram root/sheet flows are validated and re-presented before accepting another turn; the queued legacy reply is discarded rather than replayed after recovery. Malformed present metadata is not silently treated as an absent binding.

Natural and typed choices resolve against the same successfully displayed ordered snapshot. Lists expose at most 20 sheet options. Ambiguous references such as `esa` never select a default. Settings-owned dispatch reuses the shared reference resolver without calling onboarding selection handlers. Provider access must still succeed for a chosen sheet.

Edits use the original application-held message through the existing bounded parser: `monto=2`, `categorías: Nombre; Otra > Subcategoría`, and payment add/rename/remove commands. They first pass through the router in migrated stages. Unsupported prose preserves the candidate and gives a real editing example. The model generates neither edits nor trusted identifiers.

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

Off/shadow/cohort changes and router failure never restore retired lexical settings opening, root/sheet selection, written confirmation or ordinary-word discard in migrated scopes. Shadow observes without dispatching. Current callbacks and exact recovery remain usable under their own dependencies. Deferred file/replacement/standalone-editor/WhatsApp branches retain their old internal grammars explicitly. A worker downgrade must preserve versioned evidence, receipt and consent checks; a flag rollback alone is not permission to run an older consent contract.

## Verification

Unit tests exercise real application transitions/context, grounding, separate consent, failed delivery/marking, stale/changed targets, back, edits and post-commit response failure. Disposable PostgreSQL tests independently exercise consent, concurrency and rollback. PostgreSQL/Redis webhook-to-worker tests exercise entry, expense protection, callbacks, modes, reconnection and live lease loss with controlled providers. Runtime contract/policy/prompt and development protocol fixtures are versioned together. Fixtures do not measure provider accuracy; real Spanish chat, independent labels/budgets and promotion remain separate pending evidence.
