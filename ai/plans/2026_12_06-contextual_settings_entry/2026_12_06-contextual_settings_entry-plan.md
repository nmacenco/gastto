# Contextual settings entry

## Goal

Let Telegram users explicitly enter settings from idle while preserving any active expense. Complete a change of sheet within the current Google spreadsheet through grounded selection and current, successfully presented controls, retaining the old destination until deliberate activation.

## Context

### Approved scope and prerequisites

On 2026-12-06 the owner approved the proposed contracts and two implementation phases: contextual entry with expense protection, then the complete sheet-change path. Approval authorizes writing this plan; implementation requires a separate instruction. This derives [master phase 6](../2026_11_28-contextual_conversation_master/2026_11_28-contextual_conversation_master-plan.md#6-entry-into-settings) and applies the [mandatory subplan requirements](../2026_11_28-contextual_conversation_master/conversational-tool-calling-analysis.md#requisitos-obligatorios-para-los-subplanes).

The preceding [correction-recovery plan](../2026_12_05-multi_turn_correction_recovery/2026_12_05-multi_turn_correction_recovery-plan.md#owner-reported-manual-acceptance-2026-12-06) records both implementation slices and owner-reported acceptance of the proposed Spanish/operator checks. It has no supplied per-step transcript, runtime tuple or quantitative evaluation. Independent provider evaluation, budgets and promotion remain pending. Earlier zero/high review-control migration under [phase 2a](../2026_12_01-review_routing_and_explicit_controls/2026_12_01-review_routing_and_explicit_controls-plan.md), broader [data-query acceptance](../2026_12_01-current_data_queries/2026_12_01-current_data_queries-plan.md) and [selection acceptance](../2026_12_04-natural_option_selection/2026_12_04-natural_option_selection-plan.md) remain open.

Before implementation, pin current source and prerequisite evidence. Resolve outstanding implementation prerequisites or record the owner's expressly authorized bounded deviation; prior exceptions do not automatically authorize this phase. This plan neither completes earlier migrations nor enables rollout.

The delivered scope is Telegram entry, state-aware blocking, root-menu dispatch, and option 4's sheet-change candidate within the existing Google file. Menu navigation may hand off to existing optional branches, but their internal interactions remain explicit compatibility scopes assigned to [master phase 7](../2026_11_28-contextual_conversation_master/2026_11_28-contextual_conversation_master-plan.md#7-expansion-through-onboarding-and-settings): file changes, initial onboarding, OAuth/reauthorization, email/account replacement, account deletion, standalone category/payment editors, and WhatsApp. Candidate category/payment review inside a sheet change belongs to phase 2 here. Undo/retry authorization and external subcategory-writing activation retain their existing scope.

### Source baseline and observed behavior

Analysis used `/home/nicolasmacenco/NICO/gastto`, branch `feat/contextual-help`, HEAD `5886345f7c8a1fde5d39a6bf70034869a1043fc7`, plus the existing working tree. Staged master/phase-5 acceptance records and staged/unstaged graph artifacts predate this task; preserve them and the index.

Verify evidence used graph project `home-nicolasmacenco-NICO-gastto`, full generation `2026-12-06T10:24:07Z`. Coverage reported matching metadata and no recorded gap for 18 material inspected paths. This is best-effort evidence, not proof of completeness. The depth-one inbound trace resolved `isSettingsCommand` to early informational observation and the worker's routing functions. Injected destination-flow calls were established by exact worker/source reads; an empty graph caller result was not treated as absence. No application tests, provider calls or chat trials were run for this planning analysis.

- [Message worker](../../../src/interfaces/workers/message.worker.ts): exact accent-normalized `configuración` can bypass observation outside migrated review/choice scopes. Idle entry writes `SETTINGS_MENU` with a random `flowId`; active expenses receive a generic finish/cancel message. Settings states dispatch directly to lexical handlers.
- [Router contracts](../../../src/application/services/semantic-router/contracts.ts), [policy](../../../src/application/services/semantic-router/policy.ts), [projection](../../../src/application/services/semantic-router/ProjectSemanticRouterInput.ts), [observation](../../../src/application/services/semantic-router/ObserveSemanticRouting.ts) and [deterministic policy](../../../src/application/services/semantic-router/deterministic-routing.ts): contract v9/policy v10; settings states have no admitted semantic actions. `request_reconfiguration` belongs to save recovery and is not ordinary settings entry.
- [Snapshot validator](../../../src/application/services/semantic-router/ValidateConversationSnapshot.ts): checks actual execution ownership before/after state reads, revision, state, expiry and financial claims. Settings dispatch must additionally compare relevant configuration and candidate/presentation context.
- [Destination flow](../../../src/application/use-cases/spreadsheet/SettingsDestinationFlow.ts): `startSheet` lists sheets using current configuration and provider access. Numeric selection validates a candidate, asks about column positions, reviews mapping/categories/payment methods, and reaches activation on written `confirmar`. It keeps candidates in conversation payloads.
- [Activation port](../../../src/application/ports/SettingsConfigurationActivation.ts) and [Drizzle activation](../../../src/infrastructure/db/repositories/DrizzleSettingsConfigurationActivation.ts): already atomically version the destination and clear the flow after checking conversation, source configuration, proposal and claim barriers. This boundary must enforce new presented consent and execution ownership for the migrated branch independently of worker checks.
- [Settings summary](../../../src/application/use-cases/spreadsheet/GetSpreadsheetSettings.ts) reads stored status; stored credentials do not demonstrate live access. [Vocabulary flow](../../../src/application/use-cases/spreadsheet/SettingsVocabularyFlow.ts) owns the independent catalog editor and must not accidentally inherit candidate consent.
- [Option dispatcher](../../../src/application/use-cases/spreadsheet/DispatchOptionSelection.ts) and [reference resolver](../../../src/application/services/semantic-router/ResolveOptionReference.ts): existing grounding can be extended for settings snapshots without passing settings choices to onboarding handlers.
- [Inline-keyboard port](../../../src/application/ports/output/inline-keyboard.port.ts) returns `SendResult`. Reuse it through a settings-owned presenter; preserve existing review and expense-choice callback namespaces.

### Normative documentation

Apply [AGENTS.md](../../../AGENTS.md), [plan conventions](../../../docs/plans/plan-conventions.md) and selected IDs from the [quality policy](../../../docs/engineering/quality-rules.md). Relevant contracts are [settings](../../../docs/features/chat-spreadsheet-settings.md), [routing](../../../docs/features/incoming-message-routing.md), [contextual help](../../../docs/features/contextual-help.md), [current queries](../../../docs/features/current-data-queries.md), [conversation state](../../../docs/features/conversation-state-management.md), [confirmation](../../../docs/features/expense-confirmation.md), [FSM](../../../docs/architecture/fsm-states.md), [data model](../../../docs/architecture/data-model.md), [testing](../../../docs/testing/guidelines.md) and [evaluation](../../../docs/features/semantic-router-evaluation.md).

Preserve [ADR-023](../../../docs/adr/ADR-023-constrained-llm-semantic-router.md), [guarded state/effects](../../../docs/adr/ADR-024-guard-conversation-writes-and-financial-effects.md), [explicit review controls](../../../docs/adr/2026-12-02-require-explicit-review-controls.md), [versioned destinations](../../../docs/adr/ADR-029-version-spreadsheet-destinations.md), [transactional catalog drafts](../../../docs/adr/ADR-030-transactional-settings-vocabulary-drafts.md) and [local queries before OAuth](../../../docs/adr/2026-12-04-read-local-configuration-before-oauth.md). During implementation, use the [ADR template](../../../docs/templates/adr.md) for a scoped settings-interaction follow-up and update the [ADR index](../../../docs/adr/README.md) and [feature index](../../../docs/features/README.md). Canonical feature descriptions remain descriptions of current behavior until their slice is delivered.

### Public contracts: phase 1 entry and expense protection

Add the strict parameterless decision `{ action: 'request_settings_entry' }`. It requests entry to the root settings menu, not a particular file/sheet, a credential change, cancellation, or a queued future action. Keep `request_reconfiguration` unchanged for its existing retry-recovery purpose. Extend schemas, domain union, policy, projection, observation, runtime provider protocols and evaluation versions together.

Introduce an application-owned boundary with the approved shape:

```ts
type SettingsEntrySource =
  | { readonly kind: 'semantic' }
  | {
      readonly kind: 'callback';
      readonly reference: string;
      readonly receivedAt: string;
      readonly sourceMessageId: string;
    };

interface EnterSpreadsheetSettingsInput {
  readonly userId: string;
  readonly externalId: string;
  readonly channel: 'telegram' | 'whatsapp';
  readonly expected: ConversationStatePrecondition;
  readonly source: SettingsEntrySource;
}

type SettingsEntryOutcome =
  | { readonly status: 'opened'; readonly state: ConversationState }
  | {
      readonly status: 'blocked_active_flow';
      readonly state: FsmState;
      readonly continuation: 'review' | 'missing_data' | 'choice' | 'recovery' | 'wait';
    }
  | {
      readonly status: 'setup_required';
      readonly nextStep: 'start_onboarding' | 'continue_oauth' | 'reauthorize_google';
    }
  | { readonly status: 'stale_context' | 'unavailable' | 'delivery_failed' };

EnterSpreadsheetSettings.execute(input: EnterSpreadsheetSettingsInput): Promise<SettingsEntryOutcome>;
```

The names/types above are target contracts. Trusted identity, channel and expected state come from application admission, never model arguments. For callbacks the reference must resolve to current delivered entry evidence. The semantic source is constructed only after a validated allowed proposal; arbitrary callers cannot bypass the boundary's state/readiness checks by supplying that discriminator.

Only an eligible, claim-free `IDLE` can transition to `SETTINGS_MENU`. Readiness comes from wired handlers, channel, provider and current stored setup. Re-resolve identity/access, configuration and live execution ownership around asynchronous reads and immediately before the guarded transition. Incomplete setup offers its actual continuation without starting onboarding/OAuth automatically. An available settings root may expose reconnection through its existing handler when appropriate; it must not claim live provider readiness from stored credentials. Preserve the existing access-approval admission policy and informational pre-OAuth exception; entry does not receive that informational exemption.

If menu delivery fails after the guarded entry committed, retain that owned root flow and recover it through `/ajustes`; do not reopen it or misreport it as an uncommitted transition. A second entry request cannot replace another active flow or renew its deadline as a delivery retry.

Any active expense or other flow blocks entry. Do not retain a settings intention in payload, memory or queue. Do not suspend a draft. The blocked result preserves draft fields, amount stage, catalog-consent stage, all action bindings, reminders, queue order and expiry. It must not re-present or replace expense controls merely to explain the next step. A non-undo inbound message still consumes the one-message undo grant through existing guarded housekeeping. The original expense must finish or cancel through its actual valid control/recovery path, and all queued reviews must finish before idle entry is possible.

Present `Abrir configuración` through a settings-owned presenter using the existing inline-keyboard output port. Exact `/ajustes` provides deterministic recovery: from eligible idle, issue/recover entry controls without opening a settings flow; in an expense, explain the current safe continuation; inside the migrated settings root/candidate, recover that current screen's controls. This explicit command can issue presentation metadata. Informational help/query responses must not create bindings, enter settings or refresh expiry; they may point to `/ajustes`.

`SettingsActionPresenter.present({ externalId, text, buttons }): Promise<SendResult>` reports actual delivery. `RequestSettingsControls.execute({ userId, externalId, channel, expected })` returns `presented | current_controls | blocked_active_flow | setup_required | stale_context | unavailable | delivery_failed`. It uses persisted state to choose the eligible screen and never executes activation, cancellation or another requested consequential action.

In phase 1, the root menu's existing numbered internal navigation remains temporary compatibility until phase 2. Add no new written confirmation authority. Phase 1 must be independently usable: natural idle entry, explicit entry button, protected pending expense, model-outage recovery and existing settings navigation all work without depending on phase 2 implementation.

### Public contracts: phase 2 sheet-change interactions

Extend the settings root to a successfully presented bounded menu snapshot. Keep existing option numbers and advertise only actual wired capabilities. Natural references and numbers use `select_option { userReference }`; buttons resolve against the same ordered snapshot. Resolve each application-owned menu key to its existing handler. Selecting an option is navigation, never final consent to its downstream effect. Legacy branches become explicit handoffs; their internal confirmations are not migrated by a new menu button.

For `SETTINGS_SHEET` with `origin: 'sheet'` and no account-replacement request, support `select_option` against the successfully presented ordered sheet list. Extend shared reference grounding and option capability types, but use a settings-owned dispatcher. Add a typed `SettingsDestinationFlow.selectDisplayedSheet({ userId, externalId, expected, presentationReference, position })` boundary; re-read state/source and derive the sheet name/file from persisted context. Revalidate provider access before accepting a candidate. The model supplies neither provider IDs nor a rewritten user message.

Add these strict settings-specific request/edit decisions:

```ts
type SettingsInteractionDecision =
  | {
      readonly action: 'request_settings_controls';
      readonly intent: 'show' | 'confirm' | 'cancel' | 'back';
    }
  | {
      readonly action: 'edit_settings_draft';
      readonly kind: 'mapping' | 'categories' | 'payment_methods';
    };
```

Control requests only point to or safely recover current controls. They cannot advance a confirmation, discard a candidate or activate a configuration. The edit action hands the application's original raw text to the existing bounded parser for the current stage, preserving validation. Mapping uses `campo=número`; category review uses `categorías: Nombre; Otra > Subcategoría`; payment review retains its current add/rename/remove grammar. These are router-admitted edit inputs in migrated states, not pre-router command exceptions. Unsupported prose returns an example and preserves the candidate. Validate bounds against the actual candidate, not labels generated by the model.

Column-position choice is reversible candidate editing: show `Reutilizar posiciones` and `Volver a mapear` as two grounded options with typed controls. A standalone `sí` can resolve only to that actually presented question; it cannot confirm mapping, catalogs or activation. Reuse positions only when the existing header-row/header comparison succeeds. Otherwise infer a fresh mapping through the existing port and show it for independent review. This may require the existing inference provider; model-independent button dispatch does not promise that downstream inference works during a provider outage.

Each mapping/category continuation and final payment/destination confirmation requires its own current button. Provide a separate typed `SettingsDestinationFlow.handleAction({ userId, externalId, expected, reference, action, receivedAt, sourceMessageId })` returning a structured `presented | advanced | activated | cancelled | stale_context | unavailable | delivery_failed` outcome, with committed state/configuration identity where applicable. Split the existing lexical `reply` path so a migrated stage cannot reach confirmation by synthesizing the string `confirmar`. Do not emulate a click from a model proposal.

Extend `SettingsConfigurationActivation.execute` with presented-action evidence for migrated activation and a live execution-ownership check. Return a discriminated activated result with the new configuration ID, or stale, adapting existing legacy callers. In the transaction independently derive the migrated scope from persisted payload and validate identity, current revision, flow, source configuration, exact complete candidate, final stage, delivered action reference, action kind, expiry, claim absence and actual execution ownership. Missing channel/evidence or a caller-supplied legacy discriminator cannot downgrade an already migrated flow. Preserve the existing versioned-destination transaction, historical expense targets and catalog semantics.

Record a bounded activation receipt in the resulting idle payload, containing the action reference, flow ID, committed configuration ID and commit time. This permits delivery recovery/duplicate acknowledgement from the committed result without executing activation again. It adds no pending process or request. Adapt idle projection to accept this bounded metadata. Failed response delivery after a successful transaction is a delivery failure, not a failed activation. A failed transaction keeps the old destination active and the owned candidate recoverable where its revision remains current.

### Presentation, callbacks and persistence

Use a distinct strict callback grammar `st1:<verb>:<reference>[:<position>]`. References are opaque random 22-character base64url values. Verbs are `e` enter, `o` select a presented menu/sheet/column option, `c` continue the current intermediate review, `a` activate the complete destination, `b` back, and `x` cancel. Only `o` carries a positive bounded displayed position. Reject extra fields, unknown versions/verbs and malformed positions. No callback contains user identity, provider/file IDs, sheet names or edited content. Keep within Telegram's callback-size limit and adapt parser, normalized payload, queue schema and worker dispatch together, preserving existing admitted job members.

Persist strict versioned settings interaction/presentation metadata in the existing conversation JSONB, including scope, flow/screen, source configuration, proposal identity, presentation revision, reference, allowed actions, ordered option snapshot and nullable successful-presentation time. Candidate metadata must also bind the complete relevant draft, including mappings and both catalogs. Idle entry controls have their own bounded 10-minute validity and do not start a flow; settings use the existing 30-minute inactivity deadline. Do not expose references, IDs, revisions, tokens or spreadsheet previews to the router; project only the bounded current question and needed displayed labels/positions.

Persist an unpresented binding, send, then mark only that same binding presented through a guarded write after successful delivery. Failed/uncertain sending, failed marking, a newer revision or lease loss leaves it unusable. Callback validation follows the current revision lineage including successful presentation marking. A change to draft, options, source destination or stage supersedes old authority. An invalid/stale callback never invalidates newer valid controls. Duplicate callbacks cannot replay a transition or activation.

Info queries, procedural guidance, blocked entry, ambiguous replies and requests pointing to valid controls do not renew deadlines. Successful candidate edits/navigation may retain the existing 30-minute inactivity policy; explicitly carry that deadline through presentation marking rather than accidentally renewing it again. Formal re-presentation keeps the existing deadline. Back is screen-owned: mapping can return to fresh sheet selection; catalog/payment review can return to the preceding candidate screen without activating it. Cancel discards only the current settings candidate and preserves the active configuration. Both use a current button or the formal escape where applicable.

No SQL migration is planned: the changes are versioned payload/evidence contracts in existing JSONB and activation semantics. DATA-01 still applies to transactional changes and data-model documentation. If implementation reveals a required schema migration, stop treating it as this no-migration contract and resolve that concrete scope change before proceeding.

### State, input and migration matrix

All rows retain trusted messaging identity, deduplication, deletion/access barriers, financial-claim priority and continuous per-user execution ownership. Enabled text dispatches at most one validated proposal. Questions, negations and mixtures never acquire implicit confirmation authority.

| Scope / channel | Text in enabled mode | Typed action / authority | Off, shadow, failure and migration status |
| --- | --- | --- | --- |
| Telegram `IDLE/default`, phase 1 | Existing expense/help/query capabilities plus `request_settings_entry`; ordinary `configuración` goes through the router | Delivered `st1:e` after idle/readiness/revision checks opens root; semantic entry is reversible navigation | Migrated entry: no model dispatch in off/shadow, no lexical settings opening; `/ajustes` and eligible current entry controls remain usable |
| Telegram `EXPENSE_RECEIVING/default`, `EXPENSE_CLARIFYING/default`, `EXPENSE_REVIEW/default`, `EXPENSE_CORRECTING/default` | Add request-only settings entry to valid existing projections; block in application with exact stage guidance | Entry controls from an earlier idle are stale; use existing expense controls/recovery | Drafts preserved; zero/high amount authorization is still phase-2a compatibility, not migrated by this plan |
| Telegram correction `category-choice`, `subcategory-choice`, `catalog-confirmation` | Existing selection/request-only controls plus blocked settings-entry request | Existing `ec1`/`eca1` keep their exact authority; `st1` cannot act | Preserve parent/child intent, catalog consent, deadline and queue in all modes |
| Telegram `EXPENSE_SAVING`, unresolved financial claim | Claim/wait barrier precedes interpretation; no new model route or entry | No settings operation may replace the claim | Protected existing processing scope; do not infer cancellability |
| Telegram `EXPENSE_SAVING_RETRY/default`, `EXPENSE_UNDO_CONFIRMING/default` | When the existing valid projection is eligible, a new settings-entry request only yields state-aware blocking; existing retry-reconfiguration capability stays distinct | Existing operation's authorization/recovery remains authoritative | No general settings escape through retained expense or undo work; undo/retry migration stays phase 7 |
| Telegram `SETTINGS_MENU`, root only | Phase 1: existing numbered navigation compatibility. Phase 2: grounded `select_option`, request-only settings controls, bounded settings-overview help/clarification | Delivered menu snapshot selects one advertised handler; status read preserves expiry | Phase 2 root controls/formal recovery remain usable; written selection cannot return as an off/shadow bypass |
| Telegram `SETTINGS_SHEET`, migrated sheet-origin candidate | `select_option`, request-only settings controls, bounded current-stage guidance/clarification | Delivered positions select/revalidate a sheet | Phase 2 migrated; callbacks bypass router but retain ordinary provider prerequisites |
| Telegram `SETTINGS_MAPPING/same-columns`, sheet-origin | `select_option` against the presented two-option question; control requests/clarification | Same displayed options by button | Phase 2 migrated; no written activation authority from `sí` |
| Telegram `SETTINGS_MAPPING/review`, sheet-origin | `edit_settings_draft/mapping`, control requests, bounded mapping guidance/clarification | Current `c` continues the reviewed mapping; `b`/`x` are guarded | Phase 2 migrated; text `confirmar` requests controls |
| Telegram `SETTINGS_CATEGORIES`, sheet-origin, category or payment stage | Corresponding `edit_settings_draft`, control requests, stage guidance/clarification | Category `c` opens payment review; final `a` activates once; back/cancel remain guarded | Phase 2 migrated; separate delivered consent after every material edit |
| File-origin/account-replacement candidates, nested menu catalog/email/deletion screens, `SETTINGS_OAUTH`, onboarding, WhatsApp | Existing bounded internal paths; root menu handoff does not migrate them | Their existing operation-specific consent and provider checks | Explicit temporary/deferred scopes for master phase 7; do not issue this plan's activation authority for them |
| Unknown substep, malformed/expired payload, unavailable capability | Fail closed with current supported recovery; never widen policy | No unseen/stale action acquires authority | Version-aware recovery preserves claims and committed configuration |

Settings-stage guidance is reviewed application content selected from the current screen/result, not free-form operational instructions invented by the model. Reuse the closed `change_sheet`/`settings_overview` help topics where adequate, extending validated scope/readiness only as needed. `¿Qué categorías tengo?` and `¿Qué hoja estoy usando?` continue to mean committed local data, never candidate values. Do not silently widen all query/help states: outside existing supported informational scopes, give bounded current-stage guidance without mutation. At idle/review the existing queries remain separate from entry.

### Formal-command and legacy inventory

Normalize new recovery commands by trimming and case folding only. They are whole tokens without arguments, prefixes, bot suffixes or punctuation variants. Do not add a generic category of obvious commands.

| Input | Eligible scope and effect | Status |
| --- | --- | --- |
| `/ajustes` | Eligible idle: present entry action only; active expense: stage guidance only; migrated root/sheet candidate: recover current controls without changing candidate/deadline | New explicit recovery exception, zero router calls |
| `/cancelar` | Observed valid cancellable expense/settings flow: its existing guarded cancellation/cleanup and FIFO behavior; no-op/guidance when idle, blocked for unresolved claims | Extend existing exact recovery to migrated settings; zero router calls; never save/delete/retry |
| `/revisar`, `/opciones` | Existing eligible review or expense-choice/catalog scope only; recover its current presentation without renewal | Existing exact exceptions; no new settings meaning |
| `configuración`, numbers, `sí`, `no`, `confirmar`, `cancelar`, `salir`, `cancel`, `exit` | Migrated conversational scopes: router-admitted text; requests can point to controls, but cannot activate or discard | Retire settings lexical entry in phase 1; retire root/sheet internal text execution and written confirmations/discard in phase 2's scope |
| `/start`, `/eliminar_cuenta` | Existing account registration/deletion protocol scopes and consent gates | Unchanged protocol contracts; do not expand their syntax or derive authority from settings text |
| `empezar`, `continuar`, access email input, OAuth callback | Existing explicit onboarding/access/admission scopes; code/state/provider denial remains a protocol callback | Preserved setup/access compatibility; not a new bypass for settings effects |
| Existing exact undo/retry commands and zero/high amount controls | Only their current operation/state/stage and actual confirmation contract | Earlier migration debt remains explicit; no new semantic authority |
| Search/link inputs, mapping/catalog/payment edit grammar in deferred branches | Existing file/onboarding/standalone-editor owner only | Master phase 7 compatibility; in migrated sheet stages their applicable edit grammar first passes through the router |

Implementation must inspect and record the actual retained syntax at each affected admission/parser boundary in the feature/ADR update. This bounded inventory does not claim an exhaustive audit of every protocol command in the repository; the master assigns that closure audit to phase 7. A queued old `confirmar` or menu number reaching a newly migrated stage cannot become callback consent.

### Compatibility and failure cases

- Keep both implementation slices buildable. At phase-1 completion only entry is migrated; existing root and destination interactions retain their explicitly documented compatibility until phase 2.
- Mark phase-2 interactions with strict persisted version metadata. Existing valid sheet-origin payloads, including candidates already waiting for payment confirmation, must be validated and re-presented with fresh controls before processing their queued reply. Preserve candidate data and deadline; do not replay the incoming confirmation after migration. Malformed present metadata is not equivalent to absent legacy metadata.
- Root/candidate scope comes from actual persisted state, origin and account-change context. Missing optional channel or an omitted marker must never restore legacy consent after a flow has been migrated. Legacy file/replacement callers remain compatible through explicit unmodified branch ownership.
- Evaluate current mode/cohort under the processing lock, including queued jobs. Shadow can observe but never execute its proposal. Off/outside-cohort/model failure gives bounded controls/recovery guidance for migrated interactions; it does not restore retired lexical settings opening, selection or confirmation. Keep ingress able to enqueue formal commands and typed actions independently of semantic sampling.
- Lease loss during admission, model invocation, configuration/token/provider reads, presentation, marking or transaction handoff invalidates subsequent work. Check actual ownership across these boundaries; a nested async context cannot restore it. No settings request may mutate queues, reset a claim or promote credentials after loss.
- Distinguish readiness failure, inaccessible sheet, inference/detection failure, stale context, transaction failure and delivery failure. Preserve the valid candidate/source unless the named guarded recovery transition succeeds. Do not expose provider bodies, raw messages, preview rows, credential objects or private guidance in logs.
- Log only allowlisted phase/action/result/delivery/version metadata. Distinguish model proposal, application authorization, dispatch, committed result and response delivery. A typed click must have zero router calls even when an existing downstream provider read/inference is still needed.
- Reverting flags is not a binary downgrade. Document the minimum compatible worker/payload versions and use the repository's non-destructive release rollback procedure; never advise an older binary that accepts written activation against migrated payloads.

### Requirement-to-evidence and quality mapping

| Phase / requirement | Owning boundary and principal risk | Rule IDs | Acceptance evidence |
| --- | --- | --- | --- |
| 1: distinguish explicit entry, help, queries and mixtures | Router contracts/projection/observation plus entry use case; lexical bypass or semantic effect escalation | SCOPE-01, ARCH-01/02, CONTRACT-01, AUTH-01, CAP-01 | Spanish worker cases for requests/questions/negations/mixtures and actual capability/readiness combinations |
| 1: protect active expense and require a fresh request | Entry use case plus trusted worker admission; lost draft, binding, deadline, FIFO or undo boundary | STATE-01/02, READ-01, AUTH-01, ERROR-01 | Real state/context logic before/after comparisons across expense stages, queued successors, stale revisions and lease loss |
| 1: usable explicit entry and recovery | Presenter/callback/parser/job/worker path; unseen, stale or foreign entry | CONTRACT-01, STATE-01/02, EFFECT-02, ROLL-01 | Callback and workflow tests with failed sending/marking, duplicate/foreign/old clicks, missing LLM and mode/cohort changes |
| 2: grounded menu/sheet/candidate navigation | Shared resolver and settings-owned dispatcher/flow; wrong displayed target or unintended branch | ARCH-01/02, CONTRACT-01, STATE-01/02, CAP-01, READ-01 | Text and click choose the same delivered option; ambiguity, source change, invalid stage and provider-failure checks |
| 2: independent current activation consent | Activation port and transactional adapter; duplicate, unseen, changed-candidate or stale authority | AUTH-01, STATE-01/02, EFFECT-01/02, DATA-01 | Real disposable PostgreSQL consent/rollback/concurrency tests; one active version, historical references intact, no effect on rejected requests |
| Both: compatibility, errors and private observation | Ingress/worker, payload versions and result/copy boundaries | ERROR-01, LOG-01, TS-01, ROLL-01 | Old/queued payloads, failure injection, safe metadata assertions, off/shadow rollback and lint/typecheck |
| Both: canonical behavior and evidence | Settings/routing/help/FSM/model docs, ADR/indexes, corpus and execution record | DOC-01, TEST-01/02 | Valid links, coherent state matrix, affected/full checks and explicitly pending live/release acceptance |

No new policy exception is requested. Existing security housekeeping and deferred legacy branches are bounded explicitly above. Documentation-only creation of this plan applies SCOPE-01, DOC-01 and TEST-02 with link/structure validation; it does not require application execution or provider calls.

## Phases

### 1. Contextual entry with protected active expenses

Deliver natural idle entry and a current typed entry action, with state-specific blocking during an expense. The user can try `Quiero cambiar de hoja` from idle and during review before the internal sheet-change migration starts.

- [x] Pin source, graph freshness, existing settings/access/confirmation contracts and previous acceptance. Resolve implementation prerequisites or record an expressly authorized bounded deviation; preserve pre-existing work and the index.
- [x] Add parameterless `request_settings_entry` across the domain decision, strict runtime/provider schemas, state policy, projection, observation, dispatcher result and evaluation fixtures. Keep retry `request_reconfiguration` distinct and prevent idle settings text from lexical bypassing in both ingress and processing.
- [x] Implement `EnterSpreadsheetSettings.execute` with the approved input/outcome contract, trusted identity/access, capability/setup checks, guarded idle transition and continuous live execution ownership. Do not initiate provider authorization or resume a settings request automatically.
- [x] Add stage-aware blocking for receiving, clarification, all actual review amount stages, correction/choice/catalog consent, retry and undo contexts. Protect saving/unknown claims before interpretation. Preserve drafts, queue, reminders and controls, allowing only existing immediate-undo housekeeping.
- [x] Implement entry presentation and strict `st1:e` parsing/queue/callback dispatch together using the existing keyboard port. Persist unpresented evidence first and mark only the same successfully delivered binding. Reject old/foreign/repeated/unseen callbacks without disrupting current expense controls.
- [x] Add exact `/ajustes` and extend exact `/cancelar` recovery admission as specified. Keep typed controls independent of the router provider; retain phase-1 numbered settings internals only as documented temporary compatibility. Help/query answers point to recovery without issuing new binding authority.
- [x] Add controlled-provider router/schema tests for `Quiero cambiar de hoja`, `configuración`, `¿Qué puedo configurar?`, `¿Qué categorías tengo?`, `no quiero cambiar de hoja`, `cambiá de hoja y guardalo` and `Para cambiar de hoja, ¿qué tengo que hacer?`. Assert the admitted text reaches the expected router scope and questions/mixtures never open settings or confirm/cancel a draft.
- [x] Add entry/use-case, worker, presenter/callback and PostgreSQL/Redis workflow cases: eligible idle; setup/handler/provider unavailable; access blocked; every active stage; two queued reviews; cancellation without deferred entry; new request after true idle; immediate-undo consumption; revision/configuration/expiry races; lease loss during each relevant await; delivery/mark failure; duplicate/foreign/old callbacks; zero router calls for valid clicks; enabled/shadow/off/cohort and provider-outage behavior. Use real policy/context logic and assert no unauthorized financial/configuration writes.
- [x] Update canonical settings, routing, relevant help/copy, FSM and payload documentation plus indexes. Record the scoped ADR follow-up, phase-1 temporary compatibility, formal commands and stage-specific user copies. Keep future phase-2 behavior labeled as future.
- [x] Run affected tests, the relevant real disposable PostgreSQL/Redis webhook-to-worker workflows, `pnpm test`, and offline evaluation with controlled responses using the existing evaluator's supported options. Record exact commands, source, versions, outcomes and unavailable/skipped checks. Fixtures are not provider accuracy.
- [x] Request the phase-1 Spanish trial below, record the actual result and remaining friction, and separate implementation readiness from pending manual/provider/release evidence. See the bounded [owner acceptance](#owner-reported-local-acceptance-2026-12-07); this records the request/result without claiming every scripted case passed.
- [x] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [x] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### 2. Change the current file's sheet through grounded controls

Deliver root-menu and sheet-candidate text/button interactions through final explicit activation, including candidate mapping/category/payment review, presentation recovery and compatibility with already admitted work.

- [x] Extend the root menu to one delivered ordered capability snapshot, natural `select_option` and typed selection. Preserve existing numbers and route optional legacy branches to their existing owners without claiming their internal migration. Gate the actual sheet-change capability on complete composition.
- [x] Add settings-owned selection/dispatch, strict sheet-origin interaction metadata and `selectDisplayedSheet`. Reuse shared reference resolution against successfully displayed options and check source configuration, revision, expiry, actual provider access and live execution ownership before continuing.
- [x] Add strict `request_settings_controls` and `edit_settings_draft` decisions and stage-specific projection/policy/protocol support. Route admitted numbers, labels, `sí`, `confirmar`, cancellation words and existing edit grammar through interpretation first. Keep raw edits application-owned and validated against current draft data.
- [x] Deliver the entire sheet candidate path: sheet selection; grounded column-position choice; validated reuse or fresh inference; mapping review/corrections; candidate category hierarchy review/edits; payment detection/review/edits; final destination summary/activation. Give each continuation and final activation an explicit current button; retain the old active destination throughout review.
- [x] Extend `SettingsActionPresenter`, `RequestSettingsControls`, strict `st1` verbs/positions and `handleAction` across all delivered screens. Persist/mark delivery truthfully, supersede authority after every material edit and support guarded back/cancel and exact recovery without renewal. Never implement typed actions by feeding confirmation strings to the old parser.
- [x] Extend `SettingsConfigurationActivation` and its Drizzle transaction with independently checked presented final consent, candidate/source equality and live execution ownership. Return the committed configuration identity and atomically retain a bounded activation receipt in idle. Adapt legacy callers explicitly without permitting downgrade of migrated persisted scope.
- [x] Validate/re-present existing root and sheet-origin payloads before accepting a queued reply; do not replay old text after recovery. Keep file-origin/account-replacement/standalone-editor compatibility explicit. Handle malformed versions, expired drafts, denied access, inference/detection errors, transaction failures and post-commit delivery failure with typed outcomes and supported recovery.
- [x] Add grounding/projection/contract/flow/worker/callback tests: same displayed menu/sheet through natural text and button; ambiguous `esa`; invalid number/name; empty/unavailable sheets; original-file restriction; matching/mismatching header metadata; mapping/category/payment edits; independent intermediate/final controls; `sí` tied only to the actual question; negated/mixed confirmations; local committed queries versus candidate; stale source/presentation; unchanged configuration before activation and after cancellation/failure.
- [x] Extend the existing Drizzle activation integration suite and add real PostgreSQL/Redis settings workflows. Exercise foreign/unpresented/expired/repeated/old/changed-target controls, malicious direct activation calls, old payload/queued text, concurrent source/candidate changes, lock loss before/in transaction, injected rollback, one new active version, preserved historical expense targets, final receipt and zero repeated activation after post-commit send failure. Keep legacy file/replacement paths passing.
- [x] Verify menu/sheet/confirmation/cancel controls with the router unavailable, and distinguish downstream provider requirements for access/inference/detection. Test enabled/shadow/off/cohort changes in every migrated stage without restoring written consent or changing drafts/deadlines/queues. Verify unknown/stale callbacks preserve newer valid controls and safe structured logs exclude private content.
- [x] Update settings/routing/help/copy, conversation/FSM/data-model documentation, the scoped ADR and indexes, provider/evaluation contracts and this plan's state/migration inventory to actual delivered behavior. Record deferred phase-7 branches and minimum compatible rollback version; do not claim universal settings coverage.
- [x] Run affected and disposable DB/Redis/workflow suites, `pnpm test` and versioned offline evaluation. Record exact commands, actual coverage/exclusions, source and runtime/evaluator tuple.
- [x] Record the owner's acceptance of the corrected local changes and the Compose admission fix; preserve the limits of that smoke evidence in the [acceptance record](#owner-reported-local-acceptance-2026-12-07).
- [ ] Complete and record the remaining phase-2 Spanish/operator cases below; independent held-out/provider/budget/release evidence remains separate.
- [x] Reconcile master phase-6 tasks only against actual delivered and accepted evidence. Audit linked backlog tasks if implementation identifies applicable task files; do not close unrelated acceptance. Record observed friction and the destination for each phase-7 follow-up.
- [x] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [x] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### Spanish chat and operator acceptance

Use the actual candidate checkout, a known test destination with two accessible sheets, and a known category/payment catalog. Record source and provider/model/contract/policy/prompt tuple. Keep consented transcripts separate from metadata-only proposal/dispatch/delivery observations. The owner has accepted the corrected local changes as recorded below; detailed case coverage remains pending unless expressly evidenced. Planning approval is not trial evidence.

For natural-text trials, the operator must use an approved non-production cohort/sample with `IDLE`, the relevant expense states, `SETTINGS_MENU`, `SETTINGS_SHEET`, `SETTINGS_MAPPING` and `SETTINGS_CATEGORIES` enabled in `SEMANTIC_ROUTER_STATE_MODES`. No flag or private environment change was made by this execution. When a scope is off/shadow, expect its documented control-only continuation; `/ajustes` and current buttons remain the trial path.

1. Phase 1, idle: send `¿Qué puedo configurar?`, `¿Qué categorías tengo?` and `¿Qué hoja estoy usando?`. Verify guidance/current committed data with no settings entry, provider-access claim or deadline/queue/configuration changes. Then send `Quiero cambiar de hoja`; verify one settings menu opens. Cancel through its valid path. From idle use `/ajustes` and its `Abrir configuración` button; verify the click makes zero router calls. Ordinary `configuración` must use the router in the enabled migrated scope.
2. Phase 1, expense: create a normal review and say `Quiero cambiar de hoja`. Verify the complete draft and exact controls remain available and no settings flow/intention is stored. Cancel with the current expense control or exact escape, verify settings do not open automatically, then repeat the request from idle. Repeat with another queued expense: cancellation of the first must leave the next review active and still block settings.
3. Phase 1, other stages: repeat during missing data, zero/high amount review, parent/child choice and independent catalog consent. Verify the reply points to that actual pending step without manufacturing normal-review confirmation. In retry/undo/saving/unknown outcome contexts, verify protected recovery/wait guidance and unchanged claims/targets. Try `no quiero cambiar de hoja`, `sí y cambiá de hoja` and `cambiá de hoja y guardalo`; no save, discard or entry may occur from a mixed/negated request.
4. Phase 2: enter settings, choose `4` naturally or by its current button, and inspect the actual sheet list. Select `la segunda` and repeat by button in a fresh flow; verify the same sheet is proposed and click router-call count is zero. Try `esa` with multiple plausible sheets, an unknown label and an old button. No arbitrary sheet or newer-control replacement is allowed.
5. Phase 2: follow both matching-column reuse and changed-header remapping. Ask `¿Cómo cambio una columna?`; guidance preserves the proposal. Edit using `monto=2`, review mapping, categories/children and payments, and deliberately continue with each current button. Send `confirmar`, `sí`, `no lo confirmes` and `confirmá y cambiá la categoría` at confirmation stages; none activates the destination. Verify the final summary names the actual file/sheet and reviewed settings before its activation button.
6. Phase 2: activate once. Verify the old configuration remains historical, the new sheet is the sole active destination and old expenses retain their original target. Repeat the click and use an earlier mapping/catalog button; no second configuration or mutation is created. Query the current destination from idle and compare it with the committed result. Repeat with back/cancel/expiry and verify the old active configuration is preserved.
7. Operator-assisted, both phases: make only the router unavailable and test eligible controls plus `/ajustes` and `/cancelar`. Repeat off/shadow/cohort changes and already queued messages. Distinguish button dispatch from any provider/inference dependency. Inject failed send/marking, stale revision/source, lease loss, activation rollback and send failure after activation. Verify no unseen authority, draft reset, unauthorized queue/configuration mutation, duplicate activation or effect replay. Malformed `/ajustes extra`, `/cancelar@bot` and prefix-like text receive no formal authority.

User-facing copy is application-owned and state-specific. Examples to implement and assert include `Tenés un gasto pendiente. Terminá este paso o cancelá el gasto con el control vigente. Después volvé a pedir el cambio de hoja.`, adjusted to the real stage/queued continuation; `Tu hoja actual sigue activa hasta que confirmes el cambio con el botón.`; `Usá el botón vigente para confirmar este cambio.`; and `La nueva hoja quedó activa. Tus gastos anteriores conservan su hoja original.` only after a successful commit. During uncertain financial execution use the existing financial-outcome guidance, not a cancellation offer. Do not promise entry after one save when queued expenses remain.

Compare invalid-reply loops, turns, task completion/abandonment, latency and cost through the existing evaluation process. Separate controlled fixtures, real-provider interpretation, operator-assisted failure evidence and actual chat outcomes. Independent labels, live/shadow budgets and release promotion are pending gates; no new price, accuracy or coverage percentage is asserted here. No deployment, flag promotion, staging or commit is authorized by this plan.

### Plan-document validation

Documentation validation on 2026-12-06 passed: 76 local file/section links across this plan and the master, required sections, exactly two phases, 13/15 unchecked actions respectively, the mandatory final two tasks in each phase and whitespace checks. `git diff --check` passed. The staged-diff SHA-256 remained `6b5835601534a6afff4d68d84a73369696254076a11ca70daf5539c52112f21a` before/after writing, confirming preservation of the existing index. Application checks, real-provider/chat trials and rollout actions were not run for this plan-only change; they remain future implementation or acceptance work.

## Next step

Derive a bounded plan for master phase 7, carrying forward the accepted local changes, remaining scripted/operator coverage and independent provider/budget/release gates.


## Execution evidence (2026-12-06)

The owner's `full plan no stop` instruction authorizes both implementation slices and satisfies their intermediate continuation checkpoints. Source baseline is branch `feat/contextual-help`, HEAD `5886345f7c8a1fde5d39a6bf70034869a1043fc7`, plus this working tree. Existing phase-5 acceptance records, master changes, graph artifacts and the index were preserved. Required implemented dependencies are present; earlier zero/high-control migration and independent manual/provider/budget/release gates remain explicitly outside this delivery. No flag promotion or Git publication is authorized.

Both implementation slices are delivered. The phase-1 root-number compatibility was removed by phase 2 for migrated Telegram roots; deferred inner branches retain their own contracts. The [canonical feature](../../../docs/features/contextual-settings-entry.md) and [scoped ADR](../../../docs/adr/2026-12-06-bind-contextual-settings-entry-and-sheet-consent.md) document actual behavior. No SQL migration or live-provider call was performed.

Phase 1 adds explicit idle entry, request-only interpretation, delivered entry references, exact recovery and state-aware active-process blocking without deferred intent. Phase 2 completes root/sheet grounding, candidate edits, independent intermediate/final controls and transaction-owned consent/ownership. A canonical payload hash tolerates JSONB key ordering; the configuration fingerprint catches same-ID source changes. The committed receipt distinguishes activation from later delivery failure. Source-facing failure copy names current controls/formal recovery and checks ownership before messaging.

Completed focused final application/worker/help/corpus/CLI checks passed 414 tests in six suites. Real disposable PostgreSQL consent/rollback checks passed 16 tests. Focused real PostgreSQL/Redis settings/reconnect workflows passed five selected cases, with the remaining 85 explicitly unselected; the earlier broad 90-case run had 87 passing and three fixture/compatibility failures subsequently corrected. Offline development replay completed 578 cases (198 language, 376 protocol, four deterministic-only); historical held-out replay completed 59 (58 language, one protocol). Settings and choice/catalog scopes still lack independent held-out language. No model accuracy, task completion, provider latency/cost or authorization-error rate is measured by replay.

The first sandboxed complete run could not use required Docker/local sockets and also exposed outdated entry/corpus expectations. A later infrastructure-enabled run passed 3,428 tests with two outdated help-copy assertions failing and 116 skipped tests; those assertions were updated. A parallel follow-up encountered the bootstrap suite's 30-second import-hook timeout under verification load and was interrupted, not counted as passed. Final checks were completed with serialized lint/typecheck and reduced test concurrency. `pnpm run typecheck` and `pnpm run lint` cannot launch because package-manager bootstrap attempts a lockfile write on a read-only filesystem; installed Node executables implement the same checks. Final actual results are recorded below.

Initial Verify graph generation was `2026-12-06T10:34:05Z` with matching metadata/no recorded gap on 19 starting paths. Final coverage at full generation `2026-12-06T11:22:46Z` checked 52 changed TypeScript paths: 51 metadata matches and no recorded gaps, with `SettingsDestinationFlow.ts` reporting changed metadata after the final helper/guards edit. Its typed boundaries, presentation-send helper and guarded transition/source checks were read directly; current source and executed checks remain authoritative. Graph coverage is best-effort, not a completeness guarantee.

The newly linked backlog references do not identify a task file for this settings-entry subplan. No unrelated onboarding/retry task acceptance was edited. Actual Spanish/operator trials remain pending; the scripts above are the requested manual acceptance, not evidence that they ran. This implementation instruction does not authorize master phase 7, a private conversation export, rollout or deployment. The owner may save a consented conversation export beside this plan after the trial.


### Final verification record

Final source digest: 55 changed/new TypeScript and evaluation JSON files, SHA-256 `b4f82fa2eb8cb481a7ffe0d83fb6b33b2a8eea4cd7aa196c936bdc8a53e27b4f`, computed from sorted repository-relative path, NUL, file bytes, NUL. Documentation and graph artifacts are excluded. The existing staged-diff SHA-256 remains `6b5835601534a6afff4d68d84a73369696254076a11ca70daf5539c52112f21a`.

| Verification | Actual result / scope |
| --- | --- |
| Final typecheck | `node node_modules/typescript/bin/tsc --noEmit`: passed, exit 0. |
| Final lint | `node node_modules/eslint/bin/eslint.js 'src/**/*.ts'`: passed, exit 0. Existing package-type warning is nonfatal. |
| Focused application/worker/help/corpus/CLI | `node node_modules/vitest/vitest.mjs run src/application/use-cases/spreadsheet/SettingsControls.spec.ts src/application/use-cases/spreadsheet/SettingsDestinationFlow.spec.ts src/interfaces/workers/message.worker.spec.ts src/application/use-cases/conversation/GetContextualHelp.spec.ts src/application/use-cases/evaluation/corpus.spec.ts src/interfaces/cli/evaluateSemanticRouter.spec.ts --testTimeout=30000`: 414 passed across six suites. |
| Independent transaction boundary | `RUN_POSTGRES_INTEGRATION=true node node_modules/vitest/vitest.mjs run src/infrastructure/db/repositories/DrizzleSettingsConfigurationActivation.integration.spec.ts --testTimeout=30000`: 16 passed against disposable PostgreSQL, including same-ID source change and unseen-consent rejection, duplicate activation and ownership-loss rollback. |
| Offline development | `node --import tsx src/interfaces/cli/evaluateSemanticRouter.ts --mode offline --dataset evals/semantic-router/corpus.json --responses evals/semantic-router/corpus-responses.json --split development --output /tmp/settings-offline-development.json`: 578 replay cases, exit 0. |
| Offline historical held-out | Same command with `--split held_out --output /tmp/settings-offline-heldout.json`: 59 replay cases, exit 0. New settings held-out language remains pending. |
| Complete suite | `node node_modules/vitest/vitest.mjs run --testTimeout=30000 --maxWorkers=2`: exit 0; 221 suites passed, 13 skipped; 3,431 tests passed, 118 skipped (3,549 discovered). The 90 PostgreSQL/Redis expense/settings workflows ran in this infrastructure-enabled suite. Skipped opt-in suites are not counted as passed; the changed activation suite ran explicitly as recorded above. |
| Documentation | Final validation passed 299 local file/section links across 14 changed/new documents, mandatory phase endings, manifest hashes and `git diff --check`. The index remained unchanged. |

Implementation completion and automated readiness are distinct from manual/live/release acceptance. The Spanish/operator checklist remains open. Production flags, live providers, deployment and Git publication were not exercised.

Final readiness: both implementation phases complete with the verification above. Manual Spanish/operator acceptance and independent provider/budget/release acceptance remain pending. The full-plan instruction satisfies both continuation checkpoints. Production source stayed unchanged after the final full-suite snapshot. A final test-only expansion checks categories-to-mapping back navigation and rejection of the earlier category control; its destination-flow suite was rerun separately. Closure edits otherwise only update documentation.

Final test-only follow-up: `node node_modules/vitest/vitest.mjs run src/application/use-cases/spreadsheet/SettingsDestinationFlow.spec.ts --testTimeout=30000` passed all 31 tests after expanding back-to-mapping/stale-control assertions. No production source changed after the complete suite.

The final test-only follow-up file also passed targeted ESLint (`node node_modules/eslint/bin/eslint.js src/application/use-cases/spreadsheet/SettingsDestinationFlow.spec.ts`, exit 0).

### Review remediation: deferred WhatsApp compatibility (2026-12-06)

The reported P2 `ROLL-01` regression was reproduced before the fix: two new real-transition tests, for queued and newly opened WhatsApp sheet candidates, stayed in `SETTINGS_SHEET` after numeric selection instead of advancing. The other 31 destination-flow tests passed in that reproduction. Scope is the approved Telegram migration and deferred WhatsApp contract; applicable rules are `SCOPE-01`, `ARCH-01/02`, `AUTH-01`, `STATE-01/02`, `DATA-01`, `TEST-01/02`, `DOC-01` and `ROLL-01`.

The worker now passes its validated job channel through sheet entry/replies and the activation port. A shared scope predicate preserves the old grammar only for explicitly trusted WhatsApp execution without interaction-version/presentation metadata. All affected candidate stages, prompts and activation use that scope. Missing channel context and existing migration metadata retain mandatory controls; supplying WhatsApp cannot downgrade a migrated flow. No persisted channel field, SQL migration, production flag or provider call was introduced. The canonical feature, feature index and data-model notes clarify the existing scope.

Verification is against the working tree over the owner's staged candidate, not the index itself. The staged-diff SHA-256 before/after this remediation is `66b3b0ef59f6b4fe72141d896c7277de144ee28fdb41eef01a01d14c43c039cd`; the index is preserved and the fix must be staged before another staged-candidate review. The eight changed TypeScript files have SHA-256 `40f7d66f94c021ce43512083e26ecc55db79d84b12f9ac58a41989de67085985`, using sorted repository-relative path, NUL, file bytes, NUL. Documentation and automatically refreshed graph artifacts are excluded.

Verify graph evidence used full generation `2026-12-06T11:31:51Z`, with matching coverage metadata and no recorded gap on the eight affected code/test paths. Exact source was read for the changed flow, worker handoff and transaction; graph coverage remains best-effort.

| Verification | Actual result / scope |
| --- | --- |
| Flow, controls and worker | `node node_modules/vitest/vitest.mjs run src/application/use-cases/spreadsheet/SettingsDestinationFlow.spec.ts src/application/use-cases/spreadsheet/SettingsControls.spec.ts src/interfaces/workers/message.worker.spec.ts --testTimeout=30000 --maxWorkers=1`: 371 passed across three suites. Includes complete queued/new WhatsApp progression, final activation handoff, trusted worker channel propagation and rejection of missing-channel or migrated-state downgrades. |
| Activation transaction | `RUN_POSTGRES_INTEGRATION=true node node_modules/vitest/vitest.mjs run src/infrastructure/db/repositories/DrizzleSettingsConfigurationActivation.integration.spec.ts --testTimeout=30000 --maxWorkers=1`: 22 passed against disposable PostgreSQL. Includes unmarked WhatsApp activation, missing/Telegram context rejection, persisted evidence downgrade rejection, concurrency, consent and rollback. |
| Typecheck | `node node_modules/typescript/bin/tsc --noEmit`: passed, exit 0. |
| Formatting | Installed Prettier `--check` on the eight changed TypeScript files: passed. |
| Targeted lint | Installed ESLint on the eight changed TypeScript files: passed, exit 0. The existing package-type warning is nonfatal. |
| Documentation | 149 local file links validated across the four changed documents; `git diff --check` passed. |

A final test-only typing adjustment gives the messaging mock its real port contract and removes an unsafe nested matcher. The destination-flow suite was rerun on that final test source: 40 passed. Production source did not change after the three-suite and PostgreSQL checks.

The earlier complete-suite result remains historical; the full suite, offline corpus and manual/live-provider trials were not repeated for this bounded compatibility fix. Existing manual/provider/budget/release gates remain pending. No staging, commit, publication or rollout was performed.

### Local trial admission follow-up (2026-12-07)

The owner's Telegram trial reported `mode: off`, `policyOutcome: disabled` and no provider/proposal for the idle sheet-change request. The opt-in `compose.local.semantic.yml` enabled only expense review/correction, leaving idle/settings outside admission. Source hot reload or a container restart could not activate omitted states.

The local override now additionally enables `IDLE`, `SETTINGS_MENU`, `SETTINGS_SHEET`, `SETTINGS_MAPPING` and `SETTINGS_CATEGORIES`, preserving the existing review/correction scopes, cohort/sample and token budget. The local setup guide documents recreation of only `app`, a single-variable environment check and the Telegram retry. Production defaults, shared credentials and application source are unchanged. The owner must recreate the container to apply these Compose environment changes; the agent did not read the private environment file, start the stack or call providers.

Validation parsed the actual override with PyYAML, then passed its values through the real environment-field schemas and routing policy: seven configured states and nine eligible contexts resolve enabled with a controlled available-provider input; unlisted `SETTINGS_OAUTH` remains off. `node node_modules/vitest/vitest.mjs run src/config/env.spec.ts src/application/services/semantic-router/runtime-policy.spec.ts --maxWorkers=1` passed 76 tests across two suites. Three local setup file links and `git diff --check` passed. The staged-diff SHA-256 remained `3fc1bd2b5182eb05a38d0154f6336c22ee013d70d7010c1f6851db7becf17ec6`. These are configuration/policy checks, not successful live-provider or chat acceptance. The manual trial remains pending its retry.

### Owner-reported local acceptance (2026-12-07)

After the compatibility correction and local Compose admission follow-up, the owner reported that the changes are working and requested this plan update and identification of the next master step. Record the corrected local experience as accepted on that report. The initial off/disabled attempt is historical friction resolved for this local acceptance, rather than a continuing reported blocker. Current checkout at documentation update is HEAD `091bdb3`; no new application checks or provider calls were made for this update.

Evidence is the owner's confirmation in this conversation. No new per-case transcript, provider/model/prompt tuple, timing/cost measurements or operator failure-injection results were supplied. Do not infer completion of every seven-part script, the active-expense/FIFO scenario, both channel trials, outage/rollback injections or independent provider evaluation from that brief confirmation. The broader manual/operator task remains open with these limits, while the implementation and corrected local smoke are accepted.

The next roadmap item is [master phase 7](../2026_11_28-contextual_conversation_master/2026_11_28-contextual_conversation_master-plan.md#7-expansion-through-onboarding-and-settings), which requires a separate bounded plan before implementation. A candidate first slice is changing the spreadsheet file through settings, extending the delivered sheet-change controls; this is a planning recommendation, not an observed new failure or approved scope. Other deferred settings/onboarding/channel paths, remaining undo/retry and earlier prerequisite migrations retain their recorded acceptance and authorization requirements. No phase-7 implementation or rollout is authorized by this acceptance.

This documentation-only update applies `SCOPE-01`, `DOC-01` and evidence provenance under `TEST-02`. Validation passed 79 local file links, the new acceptance/phase-7 anchor targets, required plan sections, mandatory phase-ending tasks and `git diff --check` across this plan and the master. No application checks were rerun. The index remained empty and unchanged; pre-existing graph artifacts were preserved.
