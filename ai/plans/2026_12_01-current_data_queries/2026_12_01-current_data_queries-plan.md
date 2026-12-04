# Current data queries from idle and expense review

## Goal

Let users ask for their active category catalog and configured spreadsheet destination from idle or during expense review. Answer through the existing semantic router and authenticated local reads, preserving the current workflow and its action controls.

## Context

Created on 2026-12-01 for [master phase 3](../2026_11_28-contextual_conversation_master/2026_11_28-contextual_conversation_master-plan.md#3-current-data-queries). The user selected two delivery phases after reviewing the proposed contracts: categories in both eligible states, followed by destination queries in both states. This authorizes writing the plan; implementation and rollout require their own instructions.

### Scope and references

- [Master routing/action contract](../2026_11_28-contextual_conversation_master/2026_11_28-contextual_conversation_master-plan.md#target-routing-and-action-contract-2026-11-30), [product analysis and subplan requirements](../2026_11_28-contextual_conversation_master/conversational-tool-calling-analysis.md#requisitos-obligatorios-para-los-subplanes), and [preceding contextual-help plan](../2026_11_29-contextual_help/2026_11_29-contextual_help-plan.md).
- [Repository instructions](../../../AGENTS.md), [plan conventions](../../../docs/plans/plan-conventions.md), [shared quality policy](../../../docs/engineering/quality-rules.md), and [testing guidelines](../../../docs/testing/guidelines.md).
- [ADR-023](../../../docs/adr/ADR-023-constrained-llm-semantic-router.md), [contextual-help ADR](../../../docs/adr/2026-11-29-documentation-backed-contextual-help.md), [incoming routing](../../../docs/features/incoming-message-routing.md), [contextual help](../../../docs/features/contextual-help.md), [spreadsheet settings](../../../docs/features/chat-spreadsheet-settings.md), and [semantic evaluation](../../../docs/features/semantic-router-evaluation.md).

Deliver Telegram queries in `IDLE/default` and successfully presented `EXPENSE_REVIEW/default`, including normal, zero-amount and high-amount review stages. Unknown substeps, settings screens inside idle, financial claims, malformed/unpresented reviews and expired contexts are ineligible. Other active states and WhatsApp expansion remain master phase 7 work; category/subcategory selection, correction recovery and natural settings entry remain master phases 4, 5 and 6 respectively. Queries return the active local category catalog or stored destination, rather than a candidate being edited in another flow.

### Observed baseline and prerequisites

- Planning baseline: branch `feat/contextual-help`, commit `476ccb8`. Existing changes in graph artifacts and staged-review skill scripts are unrelated and must be preserved.
- [ListExpenseCategories](../../../src/application/use-cases/expense/ListExpenseCategories.ts) already resolves messaging identity, reads the active configuration and filters active categories by configuration ID. Its result distinguishes `available`, `empty`, `missing_configuration` and `unavailable`. Its final configuration check currently compares identity/activity, rather than all relevant configuration values.
- The category route currently belongs to [expense dispatch](../../../src/application/use-cases/expense/DispatchExpenseSemanticAction.ts), which requires a presented review and checks the conversation snapshot around the read. The [policy](../../../src/application/services/semantic-router/policy.ts) does not offer that action from idle.
- [Projection](../../../src/application/services/semantic-router/ProjectSemanticRouterInput.ts), [turn resolution](../../../src/application/services/semantic-router/ObserveSemanticRouting.ts) and [snapshot validation](../../../src/application/services/semantic-router/ValidateConversationSnapshot.ts) supply the existing state/revision/expiry/claim checks. Extend these boundaries rather than introducing another router.
- The [worker](../../../src/interfaces/workers/message.worker.ts) permits validated contextual help before OAuth admission and automatic incomplete-setup handling, reusing one observed proposal. Current-data queries do not yet have that handoff. [GetContextualHelp](../../../src/application/use-cases/conversation/GetContextualHelp.ts) is a reference for guarded read-only operations, not a destination-data API.
- [SpreadsheetConfig](../../../src/domain/entities/SpreadsheetConfig.ts) and the [configuration repository contract](../../../src/domain/ports/repositories.ts) expose the active file/sheet. [GetSpreadsheetSettings](../../../src/application/use-cases/spreadsheet/GetSpreadsheetSettings.ts) also reads credentials; destination queries need only configuration data and must not inherit that credential dependency.
- Observed versions are `semantic-contract-v4`, `semantic-policy-v5` and runtime `semantic-router-v7`. Phase 2a may change them. Assign new versions from the accepted execution baseline rather than assuming these are still current.
- Graph verification used project `home-nicolasmacenco-NICO-gastto`, generation `2026-12-01T07:03:12Z`. The checked material paths had matching coverage metadata and no recorded gap. This is best-effort evidence. Injected method handoffs were not resolved by call tracing; exact worker/dispatcher source supplied that evidence. No runtime, provider or chat checks were run for this plan.

**Execution gate:** accept master phase 2a, its follow-up ADR, explicit review controls, finite command inventory and failure/rollback behavior before implementing either phase below. Record the still-pending preceding category/help chat evidence against their plans. At execution start, pin the accepted phase 2a source and reconcile this plan with its actual contracts. Do not treat this plan as delivery of phase 2a or silently waive its acceptance. Planning can finish while that prerequisite remains pending.

### Execution baseline reconciliation (2026-12-04)

After the two reported workflow failures were corrected, the user renewed the instruction to continue the full query plan. Execution proceeds on `feat/contextual-help` at `c3317ed` plus the existing worker/test regression fixes, preserving all prior local edits and the Git index. This delivers the two read-only slices on the existing authorization baseline; it does not claim complete phase 2a acceptance or implement that separate plan's zero/high authorization migration. This is a material deviation from the original prerequisite: normal Telegram review uses current callbacks and exact recovery, while zero/high stages retain their existing compatibility contract and are regression-tested here for query preservation only. Earlier category/help and current query live-chat trials remain pending. No rollout change is included.

Pin the accepted [normal-review controls ADR](../../../docs/adr/2026-12-02-require-explicit-review-controls.md), [canonical review controls](../../../docs/features/review-action-controls.md) and [finite inventory](../2026_12_01-review_routing_and_explicit_controls/2026_12_01-review_routing_and_explicit_controls-plan.md#finite-formal-command-inventory). `/cancelar` and `/revisar` compare the complete trimmed token case-insensitively in the migrated normal-review scope, without arguments or bot suffixes. `/start` retains its existing private account/protocol entry; `/eliminar_cuenta` remains exact lowercase after trim and independently gated. Queries add no formal commands. Idle `continuar`/`empezar`, settings `configuración`, and state-limited undo/retry inputs retain their named master 6/7 compatibility owners; numbers/labels in query results acquire no selection authority. Unknown states/substeps and WhatsApp receive no query capability. Off/shadow stop semantic queries without restoring retired normal-review text consent.

Both phases select SCOPE-01, ARCH-01/02, CONTRACT-01, AUTH-01, STATE-01/02, READ-01, CAP-01, EFFECT-01/02, TS-01, ERROR-01, LOG-01, TEST-01/02, DOC-01 and ROLL-01 for the boundaries in the existing acceptance matrix. No schema/migration is introduced. Source reads and graph coverage used project `home-nicolasmacenco-NICO-gastto`, generation `2026-12-04T15:54:12Z` with subsequent watched refreshes; the checked paths had matching metadata and no recorded gap, a best-effort signal only. Injected handoffs were verified in source rather than inferred from absent graph call edges.

Implementation ship checks, fixture replay, PostgreSQL/Redis workflow checks and actual provider/chat acceptance are recorded separately below. Phase 2a's remaining authorization/live gates are not checked off by query tests.

## Public contracts and interaction boundaries

### Decisions and application operations

Keep the existing parameterless `list_expense_categories` decision. Phase 2 adds exactly `{ action: 'get_current_destination' }`. Both are strict branches of `ConversationDecision`; reject extra arguments, user/configuration identifiers, generated data, multiple proposals and arbitrary queries. Update application and provider schemas together. The model selects the operation and receives no category results, destination names, credentials or trusted IDs to generate the answer.

Use the following application input for both operations:

```typescript
interface CurrentDataQueryInput {
  readonly userId: string;
  readonly externalId: string;
  readonly channel: 'telegram' | 'whatsapp';
  readonly expected: ConversationStatePrecondition;
}

type CurrentDataQueryFailure = {
  readonly code:
    | 'missing_configuration'
    | 'stale_context'
    | 'invalid_state_context'
    | 'unavailable';
};

type ExpenseCategoriesResult =
  | { readonly code: 'available'; readonly labels: readonly string[] }
  | { readonly code: 'empty' }
  | CurrentDataQueryFailure;

type CurrentDestinationResult =
  | {
      readonly code: 'available';
      readonly provider: SpreadsheetProvider;
      readonly fileName: string;
      readonly sheetName: string;
    }
  | CurrentDataQueryFailure;

// Extend ListExpenseCategories.execute(input): Promise<ExpenseCategoriesResult>.
// Add GetCurrentSpreadsheetDestination.execute(input): Promise<CurrentDestinationResult>.
```

These are proposed target types, not declarations of currently delivered signatures. Preserve library-neutral domain contracts and existing strict optional-property conventions. Retain the channel union for compatibility, but expose the new capability only for the delivered Telegram scope.

Add a `query_action` handoff to `SemanticRoutingTurnOutcome`, with the typed query decision and captured `expected`. Phase 1 supports only the category variant; phase 2 extends it with destination. Move category dispatch out of the expense mutation capability/handoff into this read-only path, updating callers and observations atomically. Do not leave two dispatch owners. The worker adapts the typed handoff to the appropriate operation; state authorization stays in application policy/operations.

Both operations re-resolve messaging identity and validate the expected snapshot before and after the relevant reads. Capture the active configuration identity, ownership, activity, provider, file ID, file/sheet names and relevant version (`updatedAt`); compare it again before returning data. A replacement or same-ID destination change invalidates the response. Category results must exclude inactive/foreign rows and detect relevant same-destination catalog changes across the lookup using existing baseline/consistent-read conventions. If no version covers those edits, compare a stable projection of the active rows without introducing a schema solely for this query. Reject observed races rather than returning a result as current.

No active configuration, or an incomplete file/sheet destination, returns `missing_configuration`; a configured empty active catalog returns `empty`. A failed read is `unavailable`, never an empty catalog. Invalid identity/context must not reveal configuration existence. Malformed stored values fail closed. Keep current category ordering unless the repository contract requires otherwise; this response is not a selectable option snapshot.

### Admission, state and execution ownership

Reuse the existing informational observation path after identity, deduplication, deletion/access barriers and user-lock acquisition, before OAuth and automatic onboarding routing. Extend its narrow early-dispatch permission to these validated local queries. Querying stored configuration needs no token refresh, provider read/write, OAuth initiation or credential-object read. Record this extension in an ADR follow-up to the help admission decision during implementation.

An approved account can inspect stored values even when Google credentials are missing or revoked; describe the values as configured data and make no live-access claim. An account without approved access follows the existing access-input path without a query dispatch or model call. Non-query proposals keep ordinary admission and fresh dispatch checks. Reuse an already observed proposal and never make a second router call after OAuth.

Preserve one owned execution context across admission, interpretation, reads, dispatch and delivery checks. Validate actual lease ownership across material awaits; a nested async scope cannot restore lost ownership. After loss, reject pending work without queue/configuration mutation or dispatch of a cached effect proposal.

A query preserves draft contents, pending stage, operation/review binding, presentation timestamp, expiry, reminders and FIFO queue. Do not present a fresh summary or mint/refresh buttons to answer it. The sole existing security-housekeeping exception consumes the previous save's one-message immediate-undo grant, once and under a guarded transition before snapshot capture; the row revision may advance while the financial binding and deadline remain unchanged. No query confirms, cancels, retries, deletes, opens settings or stores a deferred request.

### Migration matrix and controls

| State/substep/channel and input | Mode | Target handling and authority | Migration status |
| --- | --- | --- | --- |
| Telegram `IDLE/default`, admitted conversational query | enabled | One router proposal; authenticated application read and fresh snapshot. No expense prerequisite. | Categories in phase 1; destination in phase 2. |
| Telegram `EXPENSE_REVIEW/default`, admitted conversational query, all valid review stages | enabled | Same read authorization; preserve the current presented review and stage controls. | Categories use the common query path in phase 1; destination in phase 2. |
| Both delivered scopes, conversational text | shadow | Observe at most one proposal; dispatch no model-selected query. Use the accepted phase 2a continuation. | Covered in both phases. |
| Both delivered scopes, conversational text | off / outside cohort / unsampled | No query dispatch; use the documented safe continuation, without restoring retired written financial authorization. | Covered in both phases. |
| Telegram presented review, current application-issued save/discard/stage callback | any | Direct phase 2a handler, zero router calls; identity, ownership, revision, presentation, stage, expiry, lease and duplicate checks remain authoritative. | Required phase 2a behavior; regression-tested here. |
| Enumerated formal commands and protocol/access/OAuth inputs | any | Existing deterministic handler under its accepted exact syntax and eligible states, with no model interpretation. | Inherited from accepted phase 2a; inventory pinned before coding. |
| Other substeps/states, malformed or expired review, financial execution claim | any | No new query capability. Existing guarded recovery applies. | Deferred or ineligible. |
| WhatsApp | any | No capability expansion or assumption of Telegram callback support. | Deferred to master phase 7. |

No new callback payload is needed for either read. Reuse the accepted phase 2a presentation API and opaque callback reference, without changing its syntax or putting user, sheet or category IDs into query controls. Query messages contain data and stage-appropriate guidance only. A successful query neither supersedes nor authorizes a financial control; a later correction still invalidates the old controls through phase 2a.

In migrated review text, `sí`, `guardalo` and `cancelar` can request/reference current controls but cannot save or discard. Negations and mixed requests cannot authorize an effect. Numbers and labels in a data reply do not become selections. A combined category-and-destination request asks which query to answer first; a query mixed with correction/confirmation/settings intent asks for clarification and executes neither operation. Keep procedural help (`¿Cómo cambio de hoja?`), destination lookup (`¿Qué hoja estoy usando?`) and settings action (`Quiero cambiar de hoja`) separate.

The required formal escape is the whole-message `/cancelar` in a cancellable active scope, with no arguments, respecting claims and the accepted phase 2a parser. `/start` remains an account/protocol entry, not query authorization. Before coding, copy the exact accepted inventory, including any explicitly supported bot suffixes or payload forms, from phase 2a into the migration evidence; this plan does not invent additional forms. Access email submission and OAuth callbacks are structured admission inputs, not conversational exceptions.

Current legacy spellings include `continuar`, onboarding entry, `configuración`, undo and retry controls. Their precise retained grammar and eligible states must come from the accepted phase 2a inventory, not from an open-ended sensitive-command bypass. Mark remaining idle setup/settings/undo entries as temporary compatibility with owners in master phases 6/7; they do not justify bypassing ordinary query text or claiming all idle interaction is migrated. If phase 2a has retired an entry, do not restore it. If its inventory cannot provide the continuations required here, reconcile that prerequisite before implementation rather than expanding commands implicitly.

### Spanish replies and delivery

Application-owned copies render only operation results. Use the existing message-block conventions, escaping of dynamic labels and sender chunking for long catalogs. Keep each label intact; do not silently truncate the catalog or ask a model to summarize it.

| Result | Representative reply contract |
| --- | --- |
| Categories available | `Tus categorías activas son:` followed by the exact active labels. |
| Destination available | `Tu destino configurado es el archivo «{fileName}», hoja «{sheetName}».` Explain that this reports stored configuration when access could otherwise be inferred. |
| Empty catalog | `No tenés categorías activas en tu configuración actual.` Offer only an actually supported continuation. |
| Missing configuration | `Todavía no tenés una hoja de destino configurada.` Give the current setup continuation without entering it. |
| Read failure | `No pude consultar tus datos ahora. Podés volver a preguntar.` Preserve the current process. |
| Stale/invalid context | Use fresh, state-appropriate recovery instead of returning outdated personal data or claiming that a review is still current. |

For review, append guidance for the actual pending normal/zero/high-amount control without refreshing or accepting it. For idle, omit the expense cancellation footer. Missing-setup guidance must use wired capabilities and the accepted command/control inventory; do not promise an unavailable setup path. No instruction executes automatically.

A failed or partial message delivery is separate from lookup success. Record delivery failure without automatic replay, workflow advancement or fresh authorization. On model timeout/schema failure, preserve the current process and invite a fresh question; existing current buttons and the formal escape remain usable without the LLM.

## Phases

### 1. Deliver active category queries from idle and review

Let a user ask `¿Qué categorías tengo?` without starting an expense, and ask the same question during an existing review. Reuse the phase 1 catalog tool through one query path, including missing setup and guarded failure outcomes.

- [ ] Pin the accepted phase 2a source, follow-up ADR, command inventory, channel capabilities and preceding chat observations. Reconcile this plan's matrix with those contracts and record unresolved acceptance explicitly before application changes.
- [x] Extend `ListExpenseCategories.execute` with `CurrentDataQueryInput`, operation-owned snapshot/scope validation and the additional stale/invalid outcomes. Validate configuration/catalog freshness and identity isolation. Keep dependencies limited to read-only identity/configuration/category ports, snapshot/ownership validation and structured logging.
- [x] Introduce the category-only `query_action` handoff in the existing resolver, policy/projection, strict schemas and worker. Retain the parameterless decision, remove its competing expense dispatch owner and preserve exactly one operation per turn. Wire the operation through [dependency composition](../../../src/bootstrap/buildDependencies.ts) and [worker registration](../../../src/bootstrap/registerWorkers.ts).
- [x] Extend informational admission to the query before OAuth/automatic setup, retaining one observation and continuous ownership. Add Spanish category/result copies and stage-aware continuation. Cover normal, zero and high review stages plus idle with complete, incomplete, absent and revoked-credential setup, without reading credential objects or initiating any flow.
- [x] Extend the existing contracts, policy, projection, resolver, `ListExpenseCategories` and worker suites. Use real policy/snapshot/execution logic with mocked repository/network boundaries. Cover strict injected arguments, mixed/negated queries, foreign/inactive rows, empty versus failed reads, same-ID configuration/catalog edits, replacement/expiry/claim races, lease loss across admission/reads, immediate-undo consumption and failed/partial delivery. Assert no expense/configuration/catalog/queue mutation or unauthorized effect.
- [x] Extend [webhook-to-worker integration](../../../tests/integration/semantic-router-expense-flows.integration.spec.ts) with disposable PostgreSQL/Redis: both Spanish category paraphrases from idle and review, duplicate ingress, catalog isolation, unchanged review/stage/binding/deadline/queue, subsequent correction and exactly one explicit button save. Verify stale/repeated/unpresented controls have no effect and current controls work with the router unavailable. Exercise queued jobs across enabled/shadow/off using current mode resolution.
- [x] Version the changed contract/policy/runtime and evaluator prompts plus corpus/labels/manifest as applicable from the pinned baseline. Add allowed/forbidden scope and Spanish mixed-intent cases. Separate fixture replay from provider accuracy; keep independent labels, thresholds and live/shadow acceptance pending until measured.
- [x] Add canonical `docs/features/current-data-queries.md` for implemented category behavior and update its feature index, incoming routing, help/setup/undo references and evaluation documentation as affected. Record the local-query admission extension in an ADR follow-up using [the ADR template](../../../docs/templates/adr.md), updating the ADR index. Keep destination querying labeled future phase 2 work.
- [ ] Run `pnpm test` with the relevant PostgreSQL/Redis integration checks and the category manual script below. Record exact source, commands, actual pass/skip/failure results, chat transcript and metadata-only proposal/dispatch/delivery evidence. Automated implementation completion and manual/release acceptance must be reported separately.
- [x] Complete the user-reported category-query smoke checks in zero-amount and normal review, including the corrected written zero-stage continuation. See [reported manual acceptance](#manual-smoke-acceptance-reported-2026-12-04); the broader script and full-suite task above remain open.
- [x] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [x] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### 2. Deliver configured destination queries from idle and review

Let a user ask `¿Qué hoja estoy usando?` and receive the active stored file and sheet from either eligible state. Reuse the phase 1 read-only handoff, admission, validation and rendering boundaries.

- [x] Add `get_current_destination` to the strict decision/provider schemas, policy/projection and query handoff. Implement `GetCurrentSpreadsheetDestination.execute(CurrentDataQueryInput): Promise<CurrentDestinationResult>` under conversation use cases with read-only identity/configuration/snapshot dependencies. Wire its availability and dispatch without adding another model or credentials/provider lookup.
- [x] Return the active committed destination, validating ownership, complete file/sheet metadata and configuration identity/value/version before and after reading. Return bounded missing/stale/invalid/unavailable outcomes. Render the exact stored names safely and explicitly avoid live-access or candidate-activation claims.
- [x] Extend operation, schema, policy, resolver, provider HTTP-contract, copy and worker suites for both states and every allowed review stage. Cover file and sheet changes under the same ID, configuration replacement, malformed/foreign/inactive data, absent setup, read failure, lost ownership, delivery failure, attempted model-provided IDs and mixed questions/settings commands. Assert no automatic settings, OAuth, onboarding, confirmation, append, deletion or queued intent.
- [x] Extend PostgreSQL/Redis webhook-to-worker integration with destination queries and paraphrases from idle and review. Compare replies with the active configuration and exclude other users' destinations. Preserve the same draft and current controls across both query types; then correct it, reject the obsolete control and save once through the fresh explicit button. Exercise provider outage, duplicate input and already-queued work during mode rollback.
- [x] Update versioned evaluation artifacts for destination queries, procedural-help/action distinctions and category-plus-destination clarification. Record the active provider/model/version tuple, per-scope observations and still-pending release budgets; fixtures alone do not authorize promotion.
- [x] Update current-data queries, routing, help/settings/evaluation documentation and affected indexes with delivered destination behavior. Update the linked master phase with actual outcomes and remaining friction. Keep selection, multi-turn recovery, settings entry and unsupported states/channels explicitly assigned to their later master phases.
- [ ] Run `pnpm test` with the relevant integration checks and the destination manual script below. Record observed values, preserved state, callback/dispatch evidence and exact verification provenance. Verify rollout rollback stops semantic query dispatch while preserving accepted phase 2a financial/recovery controls.
- [x] Complete the user-reported destination-query smoke checks in zero-amount and normal review, preserving the pending expense and its actual continuation. See [reported manual acceptance](#manual-smoke-acceptance-reported-2026-12-04); the broader script and full-suite task above remain open.
- [x] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [x] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

## Acceptance evidence and quality mapping

The current task is documentation-only planning: apply SCOPE-01 and DOC-01, validate links/structure, and do not claim application checks ran. Implementation phases select the following rules from the shared policy; the evidence is required for the affected behavior, not an unrelated audit.

| Phase / requirement | Boundary and principal risk | Rule IDs | Acceptance evidence |
| --- | --- | --- | --- |
| Both: bounded query routing and one owner | Decision/schema, projector, resolver and composition; accidental action expansion or duplicate dispatch | SCOPE-01, ARCH-01/02, CONTRACT-01, TS-01 | Strict contract/provider tests, real resolver/worker path, exact scope and version record. |
| Both: personal read authorization and freshness | Identity/configuration/catalog reads and snapshot; foreign or stale data | AUTH-01, STATE-01/02, READ-01 | Isolation, in-place changes, expiry/claim and suspended-await lease tests with preserved targets. |
| Both: truthful replies and usable continuation | Copies, capabilities, stage controls and delivery; fabricated data, unseen controls or replay | CAP-01, ERROR-01, EFFECT-01/02, LOG-01 | Result/copy tests, failed delivery, zero duplicate effects, no private text/names/IDs in new telemetry fields. |
| Phase 1: idle and early-query admission | Access/OAuth/setup ordering; unintended onboarding or credential work | AUTH-01, ARCH-02, READ-01, CAP-01 | Approved/unapproved and missing/revoked setup matrix; zero query-triggered OAuth, provider or queue effects. |
| Phase 2: configured destination | Active repository result; candidate or changed destination misreported | STATE-01, READ-01, ERROR-01 | Active versus foreign/inactive/candidate values, same-ID races, accurate stored-value reply. |
| Both: compatibility, validation and closure | Queued jobs, modes, docs and evaluation; retired authorization restored or live claims inferred | ROLL-01, TEST-01/02, DOC-01 | Real DB/Redis workflow checks, mode transitions, manual chat and exact evidence provenance with updated canonical docs/indexes. |

No schema, migration or persisted query/deferred-intent payload is proposed. Reuse existing read ports and state. If execution discovers a material persistence requirement, explicitly revise scope and apply DATA-01 rather than adding it incidentally.

### Spanish manual trials

Run against the actual candidate checkout and configured test bot after phase 2a acceptance. Record its provider/model and routing versions; do not read secrets or use production financial data. Use known test values as the comparison source. Automated tests mock provider boundaries; real chat is a separate acceptance record.

1. Phase 1, idle: with two known active categories and one inactive control entry, ask `¿Qué categorías tengo?` and `Mostrame mis categorías`. Compare actual labels; retain unchanged idle state and no expense/configuration writes. Repeat with no destination, an empty active catalog and a controlled metadata failure, verifying distinct replies. Repeat on an approved account with unavailable credentials and confirm no OAuth/automatic setup starts.
2. Phase 1, review: create a test review and snapshot the draft, stage, binding, deadline and queue. Ask both category questions. Repeat for normal/zero/high stages, including a queued review carrying a previous-save undo grant. Only the documented grant cleanup may advance the row revision; the financial review binding/stage remains unchanged. Correct the amount and complete the appropriate current button stages; verify one record and one append. An old or repeated click must have no effect.
3. Phase 2, idle: ask `¿Qué hoja estoy usando?` and `¿A qué planilla van mis gastos?`. Compare file and sheet with the actual active configuration, without opening settings. Repeat missing configuration and controlled read failure. Confirm stored data can be reported without claiming live provider access.
4. Phase 2, review: ask both destination phrases and a category question, then correct the same draft. Verify that only correction replaces the review controls and that obsolete controls fail. Complete the normal confirmation path once. Also ask `¿Cómo cambio de hoja?` and `Quiero cambiar de hoja`; they must retain their help/action boundaries rather than masquerading as destination reads.
5. Both phases: send `Sí, guardalo y decime qué hoja uso`, a negated cancellation and a combined category/destination query. Expect bounded clarification with no save, discard or data-query dispatch for the unresolved mixed request. `Para cambiar de hoja, ¿qué tengo que hacer?` must reach the router without cancelling. Standalone subsequent corrections and expenses retain their independent existing paths.
6. Both phases: make the router unavailable. A fresh query receives bounded recovery; a valid current review control still uses zero router calls, and `/cancelar` remains usable in its accepted cancellable scope. Failed presentation, expiry, supersession and duplicate callbacks never authorize an effect. Switch enabled to shadow/off with admitted jobs pending; query dispatch stops and accepted explicit financial continuation remains available.

Record metadata-only `proposedAction`, policy outcome, dispatch/result and delivery outcome. Exclude raw messages, category/file/sheet names, credentials and full payloads from runtime telemetry. Store any consented test transcript separately from those logs. Do not infer completion/latency/cost improvement from fixtures; use the existing evaluation process, owner-approved budgets and controlled observations before promotion. No rollout change is authorized by this document.

## Execution prerequisite check (2026-12-01)

The user invoked `execute-plan` for this document. The phase 1 prerequisite check ran against `feat/contextual-help` at `476ccb8`, preserving existing local edits and the index. Implementation has not started because the explicit execution gate above is not satisfied by the inspected baseline.

- The [master phase 2a](../2026_11_28-contextual_conversation_master/2026_11_28-contextual_conversation_master-plan.md#2a-shared-routing-and-explicit-action-controls) still records its migration and acceptance as pending. Its accepted source, follow-up ADR and finite command inventory could not be pinned from the consulted records.
- The current [deterministic policy](../../../src/application/services/semantic-router/deterministic-routing.ts) still classifies an allowlisted written review confirmation as a sensitive save command. The [confirmation feature](../../../docs/features/expense-confirmation.md) explicitly accepts those text confirmations, and the worker retains the legacy text-review handoff alongside callbacks. This is the existing contract, rather than the button-only migrated contract required by this plan.
- Phase 1 therefore cannot assert the required phase 2a routing/control compatibility or its acceptance evidence. The execution request does not explicitly waive that prerequisite or select implementation of the separate phase 2a scope. Resolve that scope before changing application behavior; retain every implementation checkbox as pending.
- Checks performed: read the selected plan, repository instructions, conventions, applicable quality rules, master/confirmation records and relevant source. No application, provider, database or test execution was performed. Documentation links and diff whitespace were validated for this execution record.

## Renewed execution prerequisite check (2026-12-03)

The user requested the full plan without intermediate stops. This authorizes both query phases and satisfies their intermediate continuation checkpoints when reached; it does not supply the missing prerequisite implementation or live acceptance. Source baseline: `/home/nicolasmacenco/NICO/gastto`, branch `feat/contextual-help`, commit `c3317ed`. Pre-existing graph artifacts and the master-plan reconciliation were preserved; no application or test files were changed and the Git index was untouched.

The accepted [review-controls ADR](../../../docs/adr/2026-12-02-require-explicit-review-controls.md), [feature](../../../docs/features/review-action-controls.md) and source implement normal Telegram review only. `usesExplicitReviewControls` still excludes zero amounts and pending zero/high stages. Phase 2a slice 2 remains pending. Earlier category/help chat acceptance is also incomplete. A scope decision was requested: complete the prerequisite implementation before both query phases while tracking manual acceptance separately, or explicitly defer the prerequisite and implement the queries against the existing compatibility baseline. Neither option has been approved in this execution record.

Docker is now available with sandbox escalation, so the existing PostgreSQL/Redis workflow suite could run against disposable containers. No configured database or live provider/chat was used. `pnpm --version` failed with `unable to open database file`; the installed local Vitest runner was used instead.

| Check | Exact command and result |
| --- | --- |
| Existing expense webhook workflows | `node node_modules/vitest/vitest.mjs run tests/integration/semantic-router-expense-flows.integration.spec.ts --maxWorkers=2`: 43 passed, 2 failed, 45 total. |
| Isolated confirmation of failures | `node node_modules/vitest/vitest.mjs run tests/integration/semantic-router-expense-flows.integration.spec.ts --maxWorkers=2 --testTimeout=15000 -t 'rejects a cached non-help proposal when the lease is lost during OAuth\|keeps normal-review text read-only and uses recoverable current buttons through the webhook'`: the same 2 failed; 43 unselected cases skipped. |

The OAuth lease-loss case times out at both 5 and 15 seconds. The recovered-current-button webhook case expects one `appendRow` call and observes zero. These failures are reproduced on the existing source; their cause is not established by this check and neither is recorded as resolved. Do not equate available Docker with passing prerequisite acceptance. No query implementation task is checked off, and no new lint/typecheck/full-suite/live-chat result is claimed.

## Next step

Complete the remaining idle/high-amount, failure/outage and rollback chat trials, full-suite verification and phase 2a compatibility/release gates; the zero/normal review query smoke checks are accepted as reported by the user.

## Review-workflow regression follow-up (2026-12-04)

The [phase 2a regression correction](../2026_12_01-review_routing_and_explicit_controls/2026_12_01-review_routing_and_explicit_controls-plan.md#integration-regression-correction-2026-12-04) resolves the two failures recorded on 2026-12-03: the OAuth test's lock double lacked `isOwned`, and obsolete-click recovery invalidated already presented current buttons. After the test/worker correction, all 45 expense PostgreSQL/Redis workflows and 310 worker tests passed together. Lint, typecheck and source/test formatting passed. The previous failure record remains historical evidence, not the current regression status.

This changes neither the outstanding prerequisite scope decision nor the query implementation status. Phase 2a's zero/high slice and remaining acceptance are still open; no current-data-query code was implemented or prerequisite waived by this fix.

## Query implementation evidence (2026-12-04)

### Delivered scope and remaining acceptance

Both read-only slices are implemented in the existing workspace on `feat/contextual-help`, base `c3317ed`, with prior local regression fixes preserved. Categories and configured file/sheet values use one `query_action` handoff from Telegram idle or a presented review. The common application context validates messaging identity, current state/revision/expiry/claims, execution ownership and configuration identity/value/version. Category reads compare stable active-row projections. Lookup results never return to the model. Query replies preserve stages, review controls/deadlines, queue and configuration; narrow immediate-undo housekeeping remains the only state exception.

The original category owner was removed from the expense dispatcher. Bootstrap and worker wiring expose both read operations without credential/provider dependencies. Strict provider/application schemas reject extra arguments. Runtime versions are contract v6, policy v7, runtime prompt v9 and evaluator prompt v8. Corpus/labels v11 adds 28 development cases, including current-policy matrix entries; all 339 earlier cases preserve their original inputs/decisions/splits/families apart from datasetVersion. The newest matrix cases represent the expanded policy while historical narrower allowlists remain available as regressions. Independent human review is still pending.

The user requested the full plan and renewed continuation after regression repair; the two phase-continuation checkboxes are satisfied by that instruction. The first prerequisite task and combined full-suite/manual-chat tasks remain open. No new actual provider/chat trial, independent language acceptance, numeric promotion budget or rollout approval is claimed. Zero/high authorization migration remains phase 2a work; query tests prove stage preservation, not delivery of those controls. No application was started, private environment read, deployment, staging, commit or push performed.

### Verification actually performed

The pnpm launcher fails before script execution with `unable to open database file` for `pnpm run typecheck`, `pnpm run lint` and `pnpm test --maxWorkers=2`. Installed local binaries were used; no dependency or package-manager configuration was changed.

| Check | Command / outcome |
| --- | --- |
| Phase 1 focused operations/router | `node node_modules/vitest/vitest.mjs run src/application/use-cases/expense/ListExpenseCategories.spec.ts src/application/use-cases/expense/DispatchExpenseSemanticAction.spec.ts src/application/services/semantic-router/ObserveSemanticRouting.spec.ts src/application/services/semantic-router/ProjectSemanticRouterInput.spec.ts src/application/services/semantic-router/contracts.spec.ts --maxWorkers=2`: 112 passed. |
| Phase 1 worker/composition | Local Vitest over worker, dependency/worker composition, observer and category-operation suites: 397 passed. |
| Phase 1 PostgreSQL/Redis | Local Vitest over `tests/integration/semantic-router-expense-flows.integration.spec.ts`: all 47 cases passed. |
| Phase 2 operation/provider contracts | Local Vitest over category/destination operations, decision schemas, configured-provider transports and observer: 119 passed. OpenAI/Groq/NVIDIA/Anthropic HTTP boundaries are mocked, not live calls. |
| Phase 2 initial PostgreSQL/Redis | Same workflow file: all 53 cases passed before final outage/lease/race additions. |
| Final affected PostgreSQL/Redis | `node node_modules/vitest/vitest.mjs run tests/integration/semantic-router-expense-flows.integration.spec.ts --maxWorkers=2`: 56 passed, including lease loss during lookup with no personal-data delivery, same-ID destination edits, provider outage before OAuth, and later correction/current-button single save. Disposable containers were used with sandbox escalation. |
| Final affected follow-up | Local Vitest over evaluator CLI, corpus contracts, manifest, observer, worker and Telegram sender: all 400 cases passed after updating the protocol matrix/count assertions and query lease-loss telemetry. Long catalogs preserve complete labels across actual adapter fragments with mocked HTTP. |
| Full-suite attempt | `RUN_POSTGRES_INTEGRATION=true node node_modules/vitest/vitest.mjs run --maxWorkers=2`: interrupted with exit 130 after not completing. It reported four evaluator corpus/count failures that were subsequently corrected and passed in the 400-case follow-up. This is not a full-suite pass. |
| Offline development and held-out replay | Evaluator CLI with the versioned corpus/independent response file and `--split development` / `--split held_out`: complete and passed, 308 / 59 cases. Authored fixture replay is not measured model accuracy. |
| Documentation/artifact integrity | Changed feature/ADR/plan links and corpus/response manifest digests validated; all prior case bodies are preserved except datasetVersion. No measured coverage percentage is inferred from test counts. |

Final ship checks: `node node_modules/typescript/bin/tsc --noEmit` passed; `node node_modules/eslint/bin/eslint.js 'src/**/*.ts'` passed with only the existing typeless-package warning for `eslint.config.js`. The final unit-only pass used `timeout --signal=INT --kill-after=15s 180s node node_modules/vitest/vitest.mjs run --maxWorkers=2 --exclude '**/integration/**' --exclude '**/e2e/**' --exclude '**/*integration*.spec.ts' --exclude '**/*e2e*.spec.ts'`: all 197 files / 3,029 tests passed, with no unit failures or skips. This excludes integration/E2E suites; the affected real PostgreSQL/Redis workflow is separately covered by the 56-case run above. The initial wider exclusion attempt also finished successfully, but the explicit-directory unit pass is the reported final scope. Other integration/E2E suites from the interrupted full run are not claimed as verified.

Final source/test/evaluation fingerprint (paths plus current file bytes, excluding volatile graph artifacts and Markdown) is `5cffe78999fbddc5ec47eb807d5ebf952934c2276a76547b8ba9651a8b734e10`. Canonical feature/ADR documents and indexes were updated; no schema or migration is introduced. Root typecheck includes `src/`, not all integration files under `tests/`; workflow execution is separate evidence from type checking.

Final Prettier `--check` passed for every changed/new TypeScript file. `git diff --check`, the final plan links/structure and evaluation manifest digests passed; the Git index remains empty. Three implementation-plan checkboxes remain open: the original complete-2a prerequisite and the two combined full-suite/manual-chat acceptance tasks.

## Manual smoke acceptance reported (2026-12-04)

After the CAP-01 review correction, the user reported `Todo ok` in response to the proposed manual script. This records user-reported acceptance of that script, not an independently observed transcript or a complete run of the broader Spanish trials above.

- [x] Start `Restaurante 0 euros` and receive the existing zero-amount question.
- [x] Ask `¿Qué categorías tengo?` while `awaitingZeroConfirmation`; receive the category reply with `Respondé sí`, without references to nonexistent controls.
- [x] Ask `¿Qué hoja estoy usando?` in the same stage; receive the destination reply with the same written continuation.
- [x] Reply `sí` and continue to the same zero-amount expense summary without an immediate save.
- [x] Send `cancelar` to discard the test expense.
- [x] Repeat both queries during a 10-euro review; preserve the amount and guidance to the presented summary buttons.

The preceding correction also passed 41 focused operation/copy tests, targeted lint, typecheck and formatting, as recorded in the conversation. No new application checks were run for this documentation update. The user supplied no transcript, provider/model/version tuple, exact catalog/destination values or dispatch telemetry with this report; no new accuracy, write-count or rollout claim is inferred.

Remaining acceptance includes the broader idle/setup/high-amount and failure/outage/rollback matrix, complete full-suite verification and phase 2a's separate zero/high authorization migration. The original prerequisite and combined acceptance tasks stay open. Query smoke acceptance does not deliver button-based zero/high authorization or close unrelated master phases.
