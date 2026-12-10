# Review routing and explicit action controls

## Goal

Deliver master phase 2a through Telegram expense review: interpret admitted conversational text through the existing router, while current application-issued buttons authorize save and draft discard. Keep those controls and a finite recovery-command path usable without the LLM, with truthful presentation, current execution ownership and safe mode rollback.

## Context

Created on 2026-12-01. The user requested this prerequisite plan after execution of [current-data queries](../2026_12_01-current_data_queries/2026_12_01-current_data_queries-plan.md) identified the missing phase 2a contract, then approved the proposed contracts and two delivery phases with “ok, continua”. This authorizes saving the plan, not application implementation, Git publication or rollout.

### Scope and references

- [Master phase 2a](../2026_11_28-contextual_conversation_master/2026_11_28-contextual_conversation_master-plan.md#2a-shared-routing-and-explicit-action-controls), [target interaction contract](../2026_11_28-contextual_conversation_master/2026_11_28-contextual_conversation_master-plan.md#target-routing-and-action-contract-2026-11-30), and [product analysis requirements](../2026_11_28-contextual_conversation_master/conversational-tool-calling-analysis.md#requisitos-obligatorios-para-los-subplanes).
- [Repository instructions](../../../AGENTS.md), [plan conventions](../../../docs/plans/plan-conventions.md), [quality policy](../../../docs/engineering/quality-rules.md), [testing guidelines](../../../docs/testing/guidelines.md), and [ADR template](../../../docs/templates/adr.md).
- [ADR-023](../../../docs/adr/ADR-023-constrained-llm-semantic-router.md), [ADR-024](../../../docs/adr/ADR-024-guard-conversation-writes-and-financial-effects.md), [confirmation](../../../docs/features/expense-confirmation.md), [summary review](../../../docs/features/expense-summary-review.md), [cancellation](../../../docs/features/expense-cancellation.md), [contextual help](../../../docs/features/contextual-help.md), [incoming routing](../../../docs/features/incoming-message-routing.md), and [semantic evaluation](../../../docs/features/semantic-router-evaluation.md).
- [Preceding help plan and observations](../2026_11_29-contextual_help/2026_11_29-contextual_help-plan.md), [help admission ADR](../../../docs/adr/2026-11-29-documentation-backed-contextual-help.md), and [account/protocol restrictions](../../../docs/features/account-deletion.md).

The two slices migrate `EXPENSE_REVIEW/default` on Telegram: normal review first, then zero/high-amount review. Null substeps normalize to default; unknown substeps never widen eligibility. A correction can enter the existing correction flow, and saving can enter retry recovery, but this plan does not migrate those destination states. Idle queries, natural option selection, correction recovery, settings entry, onboarding and the remaining undo/retry interfaces retain their later master destinations. Do not claim equivalent WhatsApp controls from the Telegram adapter.

### Verified baseline and evidence limits

Baseline is `feat/contextual-help` at `476ccb8`. Preserve the existing graph artifacts, staged-review skill changes and current-data planning edits, including the Git index. This session inspected source and documents; it did not run the application, providers, integration tests or live chat.

- [Review callbacks](../../../src/domain/value-objects/expense-review-callback.ts) already encode `er1:<c|e|x>:<operationId>:<revision-base36>`. [Bindings](../../../src/domain/value-objects/expense-review-binding.ts) contain operation identity, positive revision and nullable `presentedAt`. Corrections advance the binding; legacy callback objects remain distinguishable from versioned data.
- [ResolveExpenseSummaryActionUseCase](../../../src/application/use-cases/expense/ResolveExpenseSummaryActionUseCase.ts) handles callbacks and text authorization. [ResolveExpenseReviewReplyUseCase](../../../src/application/use-cases/expense/ResolveExpenseReviewReplyUseCase.ts) still sends fixed-vocabulary text confirmation/cancellation to it. [Deterministic routing](../../../src/application/services/semantic-router/deterministic-routing.ts) classifies those words and settings/undo controls as sensitive commands, and [runtime policy](../../../src/application/services/semantic-router/runtime-policy.ts) bypasses non-free-text inputs.
- [Control dispatch](../../../src/application/use-cases/expense/DispatchControlSemanticAction.ts) can currently execute a validated semantic cancellation in review. This must become a request for controls in the migrated scope, without changing unrelated cancellation states.
- [GenerateExpenseSummaryUseCase](../../../src/application/use-cases/expense/GenerateExpenseSummaryUseCase.ts) persists a binding, calls the presenter and then records presentation. The [presenter port](../../../src/application/ports/output/expense-summary.presenter.ts) returns `void`, while the [Telegram presenter](../../../src/infrastructure/adapters/telegram/TelegramExpenseSummaryPresenter.ts) ignores the keyboard sender's `SendResult`. A resolved call alone therefore cannot prove delivery. The worker's separate zero-amount presentation also ignores the plain sender result.
- [Worker routing](../../../src/interfaces/workers/message.worker.ts) has early help, settings/cancel and payment-text branches. These must be inventoried and changed for migrated review; updating only a prompt or deterministic classifier leaves downstream bypasses reachable.
- [Payment resolution](../../../src/application/use-cases/expense/ResolveExpensePaymentMethod.ts) uses the review authorizer for reversible payment selection/clear and a separately explicit catalog addition. Separate draft-change evidence from financial authorization so removing text save authority does not accidentally break these paths or infer catalog consent.
- The [user lock port](../../../src/application/ports/UserProcessingLock.ts) exposes acquire/renew/release, and its [Redis adapter](../../../src/infrastructure/redis/RedisUserProcessingLock.ts) uses token comparisons. [TransitionConversationState](../../../src/application/use-cases/conversation/TransitionConversationState.ts) propagates invalidation across nested execution scopes; [snapshot validation](../../../src/application/services/semantic-router/ValidateConversationSnapshot.ts) checks that context. Add an actual ownership check at relevant await/dispatch boundaries, rather than relying solely on a flag invalidated by the next periodic renewal.
- Existing zero-amount acceptance advances the binding and requires another confirmation for the full summary. High-amount detection produces a warning with the reviewed summary; do not introduce an additional high-amount confirmation round without a separate product decision.
- The preceding plan records actual help, correction/queue friction and later successful FIFO continuation. Its synthetic Groq proposals and historical automated passes are separate evidence. Full category/catalog, corrected-save and queued-help/undo acceptance, independent labels and numeric promotion budgets remain incomplete in that record; do not claim this plan closes them.

Graph evidence used project `home-nicolasmacenco-NICO-gastto`, generation `2026-12-01T19:22:18Z`. Coverage metadata matched the 36 inspected material paths and reported no gap. Tracing found local presentation helpers but omitted injected callers, so exact worker/application source supplied those handoffs. These checks are best effort, not an exhaustive audit. Reconfirm the execution baseline before coding.

## Approved public contracts

### Routing, proposals and application authority

Extend the existing strict decision with a request-only action:

```typescript
type ReviewControlsRequest = {
  readonly action: 'request_review_controls';
  readonly intent: 'confirm' | 'cancel' | 'show';
};

interface RequestExpenseReviewControlsInput {
  readonly userId: string;
  readonly externalId: string;
  readonly channel: 'telegram' | 'whatsapp';
  readonly expected: ConversationStatePrecondition;
  readonly intent: ReviewControlsRequest['intent'];
  readonly sourceMessageId: string;
}

type ReviewControlsOutcome =
  | { readonly status: 'current_controls' }
  | { readonly status: 'presented'; readonly payload: ExpenseReviewPayload }
  | {
      readonly status:
        | 'stale'
        | 'expired'
        | 'invalid'
        | 'operation_in_progress'
        | 'unavailable'
        | 'delivery_failed';
    };

// RequestExpenseReviewControls.execute(input): Promise<ReviewControlsOutcome>
```

The model supplies only the intent enum. Identity, channel, source message, expected revision, operation and displayed controls come from trusted application context. Strict application/provider schemas reject IDs, commands, financial values, multiple proposals and extra arguments. Reuse `ObserveSemanticRouting` with a typed request-controls handoff and bounded dispatch result; add no second router or generated-response call.

For migrated review, allowed proposals are the existing validated correction, new-expense queue admission, category lookup and contextual help, plus request-controls, clarification and out-of-scope. Remove `cancel_current_flow` from the review allowlist/control capability and reject a forced old cancellation proposal at dispatch as well. Other states retain their existing policy until explicitly migrated.

`RequestExpenseReviewControls` cannot call save, cancellation, retry, undo, settings or catalog mutation ports. For a valid current presentation, a confirm/cancel request points to the existing current button without rebinding. A show/recovery request can call the guarded presentation operation and requires a fresh click afterward. Malformed, expired, claimed or replaced reviews cannot produce actionable controls. Missing presenters/capabilities yield bounded unavailability, never a text-authorization fallback.

At the action resolver and downstream cancellation boundary, saving/discarding a migrated review requires a valid callback, except the finite formal discard escape below. Make channel context explicit in trusted action inputs; omitted/invalid channel cannot select a legacy path. Separate callback financial evidence, validated reversible correction evidence and formal escape evidence. A caller-provided `source: 'semantic'`, `kind: 'text'`, action name or claimed channel must not bypass policy. Preserve legitimate text compatibility only in enumerated, non-migrated states/channels.

### Presentation, stage and delivery

Reuse the [inline keyboard port](../../../src/application/ports/output/inline-keyboard.port.ts) and existing `er1` encoding. The opaque callback binds to server-side review state, not model-selected identifiers or button-label text. `c` confirms only the currently presented stage; `e` requests correction; `x` discards only the bound active draft. Do not add reply-keyboard labels as a substitute for callback data.

Change action-bearing presenter methods to return the application-owned [SendResult](../../../src/application/ports/output/messaging.port.ts), and include zero-amount controls in that presentation boundary:

```typescript
interface ReviewActionPresenter {
  presentSummary(summary: ExpenseSummary, binding: ExpenseReviewBinding): Promise<SendResult>;
  requestHighAmountConfirmation(
    summary: ExpenseSummary,
    binding: ExpenseReviewBinding,
  ): Promise<SendResult>;
  presentZeroAmountConfirmation(binding: ExpenseReviewBinding): Promise<SendResult>;
}

type ReviewPresentationOutcome =
  | { readonly status: 'presented'; readonly payload: ExpenseReviewPayload }
  | { readonly status: 'delivery_failed' | 'stale' | 'expired' | 'operation_in_progress' };
```

Extend the existing `ExpenseSummaryPresenter` rather than introducing a competing presenter interface. The declarations above describe the target action methods; non-authorizing notices retain their applicable contracts. Update `GenerateExpenseSummaryUseCase` and all callers/test presenters to consume a discriminated outcome instead of assuming a returned payload proves delivery. Phase 1 changes existing presentation result contracts while retaining zero-stage legacy behavior behind the explicit phase boundary; phase 2 adds and activates the zero-stage method as part of its complete slice.

Persist an unpresented binding under the current state/revision/expiry guard before sending. Financial/stage confirmation requires a non-null future deadline. Set `presentedAt` only after a successful result for the complete actionable message, followed by current lease/state/binding validation and a guarded write. Exceptions, `failure`, partial/chunked delivery, uncertain result and failed persistence cannot authorize an unseen/uncertain control. Return a failure/stale outcome with safe recovery. No sender resolution, non-null payload or prior presentation can substitute for this evidence on a newly issued revision.

Stage transitions, corrections, payment resolution and explicit re-presentation advance the binding before new controls are delivered. Preserve the existing expiry; do not reset reminders or extend the deadline merely to recover buttons. Informational help/category reads and request-controls pointers preserve the binding and presentation timestamp. Re-presentation is an explicit exception to binding/revision preservation, not an expense mutation or renewed deadline.

Derive zero/high stage from persisted review data and the existing high-amount policy. Record any high-amount flag required to associate the displayed warning with the same bound revision before accepting its control. A stage or presented-data change cannot reuse a former revision. Reuse the current JSON payload and flags; introduce a narrowly validated optional presentation field only if the existing representation cannot express the invariant, with compatibility documented rather than an incidental SQL migration.

- Normal: a valid current **Confirmar** button enters the existing claimed save path once.
- Zero amount: show **Aceptar importe cero**, **Corregir** and **Cancelar**. Accepting zero changes only that stage, advances the binding and presents the full review; a second current **Confirmar** click is required to save. Stage-one controls cannot authorize stage two.
- High amount: display the warning and full reviewed values with the current explicit confirm/correct/cancel controls. Confirm is deliberate consent to that displayed warning/review; no extra round is added. Recompute and re-present after a material correction under the existing policy.
- Unresolved payment: continue hiding confirm. Reversible selection/clear must validate the current review/catalog and present a newly bound result. Catalog creation retains its separate explicit consent contract.

### Live ownership and effects

Extend `IUserProcessingLock` with `isOwned(userId: string, token: string): Promise<boolean>` and implement it by comparing the live Redis token without acquiring, renewing or releasing a successor lock. Propagate the owned execution guard through the existing application context/composition; do not expose the token to the model, callback payload or telemetry. Missing runtime ownership validation fails closed.

Check ownership and snapshot after material admission/model/repository/delivery awaits and immediately before dispatch, guarded writes, queue advancement and financial effects. Preserve one execution context across OAuth and worker handoffs; a nested same-user context cannot recover invalid authority. A read error, token mismatch or lease expiry invalidates pending work. Test expiry/replacement before the periodic renewal notices it, not just a mocked invalid flag.

Preserve ADR-024's claim reservation, immutable financial target, account-work fence and owner-only finalization. A duplicate click cannot append or discard a successor review. Known no-effect failures can use the existing bounded retry flow; uncertain provider outcomes remain claimed. Delivery failure after a confirmed save is a presentation failure, never permission to retry the append, clear the claim or label the save a failed financial operation. Keep queue advancement tied to committed outcomes and exact FIFO items.

## Coverage, command inventory and compatibility

### State/channel/input matrix

| Scope and input | enabled | shadow | off / outside cohort / unsampled | Delivery |
| --- | --- | --- | --- | --- |
| Telegram `EXPENSE_REVIEW/default`, normal conversational text | One existing-router call before intent selection; only validated proposals dispatch. | At most one observation; no proposal dispatch; fixed safe continuation. | No router call; fixed safe continuation with current controls/recovery. | Phase 1 migrated. |
| Same scope, zero/high-amount conversational text | Same routing with stage-specific validation. | Same effect-free observation. | Same button/formal continuation. | Legacy compatibility in phase 1; migrated in phase 2. |
| Migrated review, valid `er1` callback | Direct application action, zero router calls. | Same. | Same. | Required in each delivered slice. |
| Migrated review, exact `/cancelar` or `/revisar` | Formal handler, zero router calls. | Same. | Same. | Required in each delivered slice. |
| Migrated review, unknown step, malformed/unpresented/expired payload or execution claim | No semantic effect; guarded stage/state recovery. | No semantic effect. | No legacy authorization fallback. | Ineligible; never widened. |
| Telegram idle, correction/category-choice, receiving/clarification, saving/retry/undo, onboarding/settings | Existing contracts only; no global button-only migration claim. | Existing contracts. | Existing contracts. | Explicit compatibility; later owners below. |
| WhatsApp | No newly claimed inline-control capability. | Existing behavior. | Existing behavior. | Deferred to a later channel-specific plan. |
| Invalid/duplicate/protocol/access/OAuth events | Existing admission/protocol handling; no conversational interpretation. | Same. | Same. | Outside conversational scope. |

The authorization rule is independent of semantic rollout flags and is enforced at application effect boundaries for the delivered Telegram stage. No extra opt-out flag restores written financial consent after migration. Phase 1 must identify normal versus zero/high stages using application-owned data, including initial high detection; unknown/ambiguous stage classification fails closed. Phase 2 removes that stage-specific legacy branch for Telegram review.

### Finite formal-command inventory

| Complete syntax | Eligible context | Effect and guard |
| --- | --- | --- |
| `/start` | Existing private Telegram account/protocol entry | Preserve the current case-insensitive exact-message parser, replay receipt, identity/access flow, deletion barrier and user lock. No review confirmation, financial claim cleanup or implicit active-draft reset. No added arguments or bot suffix forms. |
| `/eliminar_cuenta` | Existing development/release-gated account recovery entry; incompatible active flows reject | Preserve its existing exact lowercase command after trim, barrier and independent deletion confirmation. It is not authority to delete or discard a review. No new availability or suffix forms. |
| `/cancelar` | Current migrated Telegram review, cancellable and without financial claim | Trim outer whitespace and compare case-insensitively with this whole token; no arguments, punctuation, suffix or prefix variants. Discard only the observed owned draft under a revision/expiry/claim guard, then follow existing FIFO cancellation semantics. No append, deletion, retry or clearing of uncertain outcomes. Expired contexts use guarded expiry recovery rather than revival. |
| `/revisar` | Current migrated Telegram review without financial claim | Same exact-token grammar. Re-read state and explicitly re-present the current stage with a fresh binding, unchanged deadline and no financial effect. A subsequent valid click is still necessary. No active review yields guidance without creating one. |

An invalid form such as `/cancelar gasto`, a quoted command or `/revisar@otro_bot` is not a formal bypass. It cannot inherit authority through normalization or a text prefix. Existing protocol events outside these entries retain their typed handlers; do not silently invent an open-ended command category.

The formal cancellation escape and recovery presentation run after identity/deletion/access/claim/lease checks and before OAuth refresh, since they cannot perform provider effects. Save still requires ordinary provider admission. Preserve the existing narrow help-before-OAuth exception; this plan does not extend it to current-data queries, which remain master phase 3. Other semantic proposals require ordinary admission and fresh dispatch checks, using one cached observation rather than a second router call.

### Written inputs and temporary compatibility

| Input / existing path | Migrated-review behavior | Compatibility destination |
| --- | --- | --- |
| All current `isConfirmIntent` phrases, including `sí`, `ok`, `dale`, `confirmo`, `listo`, regional aliases; natural `guardalo` | Enabled text reaches the router and may request confirm controls. No text save at the resolver, caller fallback or downstream save boundary. Shadow/off give fixed button/recovery guidance. | Review text authority retired in its delivery slice. Other-state confirmation aliases retain their bounded legacy scope. |
| All current `isCancelIntent` / `isExplicitCancelCommand` words and legacy phrases, including `cancelar`, `salir`, `para`, `no`, `cancel it` | No review discard from text or semantic cancellation. Request current cancel control or clarify. Only a current callback or exact formal escape can discard. | Review legacy cancellation retired in its delivery slice; other cancellable flows are master phase 7 work. |
| `configuración` / normalized `configuracion` while review is active | Conversational text reaches the router; explain the active-flow restriction without opening settings or storing a deferred request. Questions remain help. | Idle settings entry remains temporary compatibility owned by master phase 6. |
| `continuar`, `empezar`, access email input, OAuth callback | Setup/access-only inputs keep their exact current grammar and admission context. Those words inside migrated review gain no setup bypass. Access inputs are separate from approved-user conversation. | Setup/onboarding migration: master phase 7. |
| `medio de pago: <Nombre>`, `sin medio de pago` | No pre-router payment branch. Resolve reversible changes through validated application correction, preserving active-catalog ownership and presenting a new review. Separate draft-change evidence from callback financial authority. | Natural selection coverage extends in later master phases; no catalog consent inferred here. |
| `agregar medio de pago` | No pre-router bypass or model-inferred catalog write. Preserve only the existing separate whole-message consent for the exact displayed unresolved name and current bound catalog context, after validated routing; mixed/negated requests cannot create it. Document this limited catalog-confirmation compatibility explicitly. | Remaining catalog-control migration: master phase 7. |
| Pending category/subcategory choice text and independent `confirmar agregar` | These belong to the existing correction subflow, not an exception in migrated review. Preserve their current independent consent; returning to review uses current migrated controls. | Master phases 4/5. |
| `deshacer`, `undo`, `borrar el ultimo`, retry `reintentar` / `reconfigurar` | No review financial bypass. Existing idle/retry/undo-state handlers retain their exact state-limited contracts until migrated. Semantic inference never grants immediate deletion or retry execution. | Master phase 7. |
| Ordinary numbers, labels, `sí, pero cambiá el importe a 15`, negation or mixed questions/actions | No implicit selection/confirmation. A standalone validated reversible correction can revise and re-present; mixed informational/action requests clarify. `No quiero cancelar` cannot discard. | Existing correction contract; natural option selection is master phase 4. |

Use the current intent utility arrays and known state parsers as the authoritative spelling inventory at implementation; pin their exact source version in the migration evidence, rather than copying and silently changing unrelated vocabularies. Prefixes are never authorization. The finite formal inventory above is distinct from these temporary, state-limited legacy inputs.

### Preservation and recovery

Help and category reads preserve draft, stage, binding, `presentedAt`, deadline, reminders and queue. Consume the previous saved expense's one-message immediate-undo grant once through existing guarded housekeeping before snapshot capture; the row revision may change, but the reviewed expense/binding/deadline do not. Recovery presentation may change only the binding/presentation metadata needed to replace controls. Corrections retain their existing intentional review refresh policy.

Existing valid, successfully presented `er1` callbacks remain eligible only for that same operation/revision/stage. A legacy unbound callback, old JSON review or missing delivery proof can trigger safe re-presentation, but the triggering event cannot execute save/discard. A queued written affirmative arriving after migration has no financial authority, even when it predates deployment or now matches a newly shown review. A queued old callback cannot act on a correction or later zero stage.

On LLM timeout/refusal/invalid output, do not retry/salvage/fall back to a financial command. Explain that the current text was not interpreted, preserve the draft/queue, and point to current controls, `/revisar` and `/cancelar`. With a missing/failed keyboard capability, provide the formal escape and bounded unavailability; never accept written save as recovery. A malformed review cannot mint controls from caller-supplied data or clear a financially claimed row.

Spanish copy contracts include:

- Normal review: `Para guardar, tocá Confirmar. Podés usar Corregir o Cancelar.`
- Written save/discard request: point to the matching current button and state that no save/discard occurred; do not send a success message.
- Recovery: `Si no ves los botones, enviá /revisar. Para descartar este gasto, enviá /cancelar.` Show these only in an eligible cancellable review.
- Zero amount: explain that accepting zero advances to the complete review, which still needs its own confirmation.
- High amount: keep the actual warning and reviewed amount visible next to the explicit control.
- Unresolved claim: use existing manual-resolution guidance; never advertise a cancellation/retry escape that would clear it.

Update stage-aware help/category continuation and generic review fallbacks so they no longer advertise retired written consent. Use existing message blocks and private-data escaping. Success copy follows committed execution, and telemetry distinguishes proposal, requested controls, valid authorization, dispatch, effect result and delivery without raw text, amounts, names, credentials, complete payloads or callback tokens.

## Phases

### 1. Deliver normal Telegram review with explicit controls and recovery

The user can ask a free-text help/category question, keep the same normal review, and then save or discard through a current button. A router outage still permits current buttons and the finite recovery commands. Zero/high reviews are explicitly temporary compatibility until phase 2; phase 2a is not complete after this slice.

- [x] Pin the target source, prior help fixes/available chat evidence and exact parser/capability inventory. Record remaining live acceptance as pending. Create the narrowly scoped follow-up ADR to ADR-023 using the actual template, specifying callback-only review save/discard, the formal escape exception, request-only semantics, delivery proof and mode-independent authorization. Preserve ADR-024 claims and existing undo/retry decisions; do not edit a merged ADR as if its old behavior never existed.
- [x] Extend the existing application presentation port and Telegram adapter to return successful/failed delivery evidence. Implement the guarded `ReviewPresentationOutcome` in the summary use case and update all affected callers, fakes and composition. Persist an unpresented binding before sending and mark only the matching successfully delivered revision presented, preserving expiry and reminders. Include safe unbound/legacy re-presentation in this same slice.
- [x] Add actual live-lock ownership validation through `IUserProcessingLock.isOwned`, Redis and execution-context composition. Wire it into normal-review admission, snapshot/presentation, callback, correction, formal-command and financial handoffs. Preserve invalidation across nested contexts; reject live token loss before the renewal timer updates an in-memory flag.
- [x] Add strict `request_review_controls` across the domain decision, application/provider schemas, policy/projection, resolver handoff, operation and observation. Remove review `cancel_current_flow` authority at both allowlist and application dispatch. Restrict its availability to migrated normal review; preserve other state-specific capabilities.
- [x] Retire normal-review text save/discard in worker branches, deterministic/sensitive-command selection, the legacy review-reply path and downstream action/cancellation guards. Route admitted normal-review text before lexical intent dispatch in enabled mode, including payment/settings/undo-looking messages. Retain one proposal across help-before-OAuth and ordinary admission. Preserve separate reversible payment/catalog-consent boundaries; no model proposal or fallback may authorize financial save/discard.
- [x] Implement the exact `/cancelar` and `/revisar` grammar and typed application evidence under current identity/access/claim/lease/state guards, before OAuth. Reuse guarded cancellation/FIFO handling and presentation, with no expiry extension. Add normal-review copies and stage-appropriate help/category/fallback guidance. Preserve explicit controls in shadow/off/outside-cohort/unsampled cases without restoring written consent.
- [x] Extend focused binding/callback, presenter, summary, review-reply/action, cancellation/control, payment, policy/projector/resolver, lock/context, provider HTTP-contract, ingress and worker suites. Use real business/context policies with mocked external boundaries. Cover successful and failed/partial presentation, persistence-after-send failure, missing capability, strict injected proposals, mixed/negated phrases, same-user stale revision, foreign identity, lease loss during each relevant await and no unauthorized mutation/queue change. Verify valid clicks use zero router calls and old/expired/repeated/undelivered controls cannot save or discard a successor.
- [x] Extend [expense webhook integration](../../../tests/integration/semantic-router-expense-flows.integration.spec.ts) and affected [control integration](../../../tests/integration/semantic-router-control-flows.integration.spec.ts) with disposable PostgreSQL/Redis. Exercise both entry paths, ordinary help then correction and one button save, button discard/FIFO continuation, duplicate ingress, already-queued text/callbacks, mode transitions and provider outage. Include Redis token expiry/replacement before renewal notices it, real context propagation and effect/presentation failure ordering; assert exact record/append counts and preserved claims.
- [x] Add versioned corpus/protocol cases and update contract/policy/runtime/evaluator/observation versions from the execution baseline. Keep primary-provider composition and explicit budgets unchanged. Add canonical `docs/features/review-action-controls.md` for the delivered normal scope and update confirmation, summary, cancellation, help, incoming routing, evaluation and relevant indexes. Document zero/high legacy compatibility and unsupported channels honestly; update architecture/FSM/config details only where affected.
- [ ] Run `pnpm test`, including the relevant PostgreSQL/Redis checks, and the normal-review Spanish script below. Record source, exact commands, outcomes/skips, protocol fixtures, provider/chat evidence and outstanding acceptance separately. Update master/this plan checkboxes only for observed results.
- [x] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [x] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### 2. Deliver zero/high-amount controls and close the review migration

Extend the same routing and authorization contract to zero/high reviews without skipping an existing confirmation stage. After this slice and acceptance, current-data queries can build on a single documented Telegram-review contract.

- [ ] Present the zero-amount question with typed accept/correct/cancel controls through the shared presentation boundary. Accepting zero must preserve the draft/deadline, advance the binding, show the full summary and require another current confirm click; neither a written affirmative nor the first-stage control can save.
- [ ] Bind the high-amount warning/full summary to its presented revision using the existing high-amount calculation and payload flags. Preserve the one explicit confirmation of that displayed warning/review, not an invented extra stage. After correction, re-evaluate the existing policy, retire old controls and require a successful current presentation.
- [ ] Activate request-controls, exact recovery commands and callback-only save/discard for all eligible Telegram review stages. Remove the phase 1 zero/high legacy authorization branch. Preserve unresolved-payment confirm restrictions, independent catalog consent, help/category invariants, one-message undo housekeeping and later correction/retry/undo-state boundaries.
- [ ] Extend focused and PostgreSQL/Redis workflow suites for initial zero/high review, corrections crossing stage boundaries, zero-stage duplicates, high-warning delivery/persistence failure, expired/unbound/legacy state, queued old callbacks/text, replacement configuration where material, current-versus-successor drafts, router outage, actual lease loss and enabled/shadow/off. Assert zero stage-one appends, exactly one authorized final append, no catalog/configuration mutation from an inferred proposal, and no effect replay after failed success messaging.
- [ ] Execute the zero/high Spanish scripts and repeat the normal contract smoke trial through the actual candidate bot. Record actual transcripts and metadata-only routing/authorization/dispatch/delivery provenance, including pending preceding category/help/undo observations. Keep integration, fixture, live-provider and full-chat evidence separate.
- [ ] Update canonical feature/ADR references and indexes, copies, versioned evaluation artifacts, exact command inventory and the final state/substep/channel matrix. Remove expired compatibility statements for Telegram review while retaining the named owners of correction choices, idle/settings, onboarding, undo/retry and WhatsApp work. Record implementation checks and outstanding live/release gates beside the master phase 2a link.
- [ ] Reconcile the [phase 3 current-data plan](../2026_12_01-current_data_queries/2026_12_01-current_data_queries-plan.md) with the actual delivered callbacks, commands, stage policy, presentation, ownership and mode behavior. Record accepted source/ADR/version identifiers and explicit acceptance evidence before lifting its prerequisite; no phase 3 application implementation is included here.
- [ ] Run `pnpm test` with all materially affected integration checks. Record actual outcomes and skipped/unavailable infrastructure. Keep promotion blocked until owner-approved evaluation budgets, independent labels and the required live/shadow evidence are available; an implementation pass is not rollout authorization.
- [ ] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

## Acceptance, compatibility and rollback evidence

The initial plan-only change applied SCOPE-01 and DOC-01 with link/structure validation. The implementation phases select the following requirements from the shared policy; do not duplicate that catalog or expand into unrelated cleanup.

| Scope | Changed boundary and risk | Rule IDs | Required evidence |
| --- | --- | --- | --- |
| Both phases: routing and authority | Schema, state policy, worker and use cases; words/proposals reaching a financial or discard effect | SCOPE-01, ARCH-01/02, CONTRACT-01, AUTH-01, TS-01 | Real policy/worker/action paths, strict schemas, bypass inventory, direct injected legacy/text/semantic calls rejected in migrated scope. |
| Both: presentation and stage | Port/adapter, binding and persistence; unseen or obsolete controls authorize a later review | STATE-01, EFFECT-02, CAP-01 | Sender failure/partial/exception, post-send persistence race, stage/revision checks, same draft/deadline and no false presentation evidence. |
| Both: ownership and claims | Redis/context, OAuth, state CAS and effect fence; work continues after lost lease or uncertain effect | STATE-02, EFFECT-01, AUTH-01 | Actual token loss before renewal detection, nested-context rejection, claim owner tests, zero replay after uncertain success/delivery failure. |
| Both: help and recovery | Read-only help, request-controls pointer, formal recovery and FIFO; question mutates a draft or extends authority | READ-01, ERROR-01, CAP-01 | Before/after draft/binding/expiry/queue comparison, narrowly identified undo cleanup, formal recovery with LLM unavailable and no claim clearing. |
| Phase 2: zero/high stages | Stage presentation and callbacks; first-stage zero click or old correction warning saves | STATE-01, AUTH-01, EFFECT-01/02 | Zero requires two current stage-specific clicks; high warning is shown with the bound full review; corrected/old buttons fail. |
| Both: verification and documentation | Modes, queued jobs, logs, canonical contracts and evaluation | LOG-01, ROLL-01, TEST-01/02, DOC-01 | Exact source/version provenance, metadata-only observations, real DB/Redis checks, Spanish chat, feature/ADR indexes and explicit pending gates. |

No SQL migration, new FSM state, persisted deferred intention or financial retry policy is proposed. If execution requires a schema change beyond existing JSON compatibility, revise scope explicitly and apply DATA-01. Optional presentation metadata must have strict old/new normalization and documentation.

Semantic mode rollback disables proposals, not the application authorization migration. Test enabled-to-shadow/off and cohort/sample changes while jobs are already queued and reviews have current controls. Buttons and formal recovery remain valid under their ordinary dependencies; shadow cannot execute a model proposal. Never restore withdrawn prefixes or written review save/discard as an availability fallback.

All workers handling the migrated review scope must deploy the same application contract. Pause/drain old workers before adopting this change so an old binary cannot process a newly migrated review/job under legacy consent rules. No provider/rollout flag changes are authorized by implementation alone. Reverting the application release is separate from changing a router flag: follow ADR-024's pause/claim checks, preserve additive payload compatibility and use the repository's merge-revert process without force-push. Do not deploy a legacy writer into unresolved financial work.

### Spanish chat acceptance scripts

Use an authorized test account, synthetic expenses and the actual candidate checkout. Compare review/stage/binding/deadline/queue snapshots and count local records/provider appends. Do not read private environment files or call real external providers from automated tests.

1. Normal review: create `Restaurante 10 EUR`, ask `Para cambiar de hoja, ¿qué tengo que hacer?` and a category-query paraphrase, and verify one proposal per eligible question with the same review. Send `sí`, `guardalo`, `cancelar` and `No quiero cancelar` as separate turns; none may save/discard. Correct with `El importe era 12 euros`, observe a new bound summary and reject the previous controls. Click current **Confirmar**, duplicate the click and verify exactly one saved record/append. Run a separate review with **Cancelar** and verify cancellation of only that draft and normal FIFO continuation.
2. Recovery: make the LLM unavailable during a current review. A valid button uses zero router calls. `/revisar` presents fresh controls without changing the amount/deadline; older controls fail. `/cancelar` discards only the current cancellable draft. Try malformed command forms and an unresolved-claim fixture; no guessed command or claim cleanup may occur. Force a failed keyboard send and verify `presentedAt` is not recorded for that revision; recover explicitly rather than automatically replaying a financial action.
3. Zero amount: start a zero review, ask help and send `sí` without accepting the stage. Click **Aceptar importe cero**, verify no append, receive the full current summary and reject a repeated first-stage click. Only the current full-summary **Confirmar** can save once. Repeat correction and delivery-failure cases without skipping a stage or extending expiry through recovery.
4. High amount: use the existing test threshold/history to produce a high review. Verify the warning, amount and explicit current controls. Written affirmation does not accept it. Correct the amount, reject the earlier controls and deliberately confirm the newly displayed review once. Do not add a second high-warning consent stage.
5. Mixed/outage/rollback: send `Sí, pero cambiá el importe a 15`, `Guardalo y decime mis categorías` and a negated cancellation. The first can revise after validated correction but cannot save; the informational/action mix clarifies without either effect. Queue a separate Taxi, then change enabled/shadow/off with admitted work pending. Verify no model-driven effect in shadow/off, no written save restoration, correct FIFO ownership and bounded feedback. Repeat a current critical button with the router unavailable.

Retain consented test transcripts separately from runtime logs. Observations identify safe action/request kind, policy, authorization source/outcome, stage, dispatch/result, delivery and provider/contract/policy/prompt versions. No raw user text, financial details, callback reference, private labels or credentials belong in those events. Fixture agreement does not establish model accuracy, latency/cost budgets or full-chat acceptance.

## Next step

Complete the remaining phase 1 verification and full Spanish-chat acceptance after the integration regression fixes below, then proceed to phase 2 before lifting the current-data-query prerequisite.


## Phase 1 execution evidence (2026-12-02)

### Source and implemented scope

The user invoked `$execute-plan` and requested continuation. Implementation is in the uncommitted workspace `/home/nicolasmacenco/NICO/gastto`, branch `feat/contextual-help`, base `476ccb8c449130c1adb0a4ed290ce1982d37e203`. Existing graph artifacts and staged-review skill edits were preserved; the Git index remained empty. No commit, deployment, provider/rollout change, private environment read or live financial operation was performed.

Normal Telegram review now routes conversational text before lexical intent dispatch. Request-controls proposals cannot save/discard; current typed callbacks and the exact formal discard escape are validated at application boundaries. Delivery receipts, post-send state CAS, actual lock ownership and separate correction evidence protect the review. Failed success notices do not replay a committed append; failed successor controls retain the active recoverable FIFO draft. The [follow-up ADR](../../../docs/adr/2026-12-02-require-explicit-review-controls.md) and [canonical feature](../../../docs/features/review-action-controls.md) document delivered behavior and compatibility.

The checked implementation tasks do not establish complete phase acceptance. Task 8 has added/updated webhook workflow cases, including recovery/current/old/repeated callbacks and actual Redis-token replacement, but remains unchecked because disposable PostgreSQL/Redis execution is unavailable. Task 10 remains unchecked because the full suite has infrastructure failures and the actual Spanish-chat script has not run. The review/continuation question is delivered with this phase report; phase 2 has not started.

### Checks actually run

The `pnpm` launcher failed with `unable to open database file` before running the requested script. The installed local binaries below ran instead; no package/dependency change was needed.

| Check | Exact command and result |
| --- | --- |
| Full automated suite | `node node_modules/vitest/vitest.mjs run --maxWorkers=2`: 3036 tests passed, 226 skipped; 202 files passed, 27 skipped and 2 suites failed during container setup. The only failing suites were `account-operational-cleanup.integration.spec.ts` and `security-admission.integration.spec.ts`, both reporting `Could not find a working container runtime strategy`. This is not a full-suite pass. |
| Final routing adjustment | After the last change bypassing lexical classification for migrated text, `node node_modules/vitest/vitest.mjs run src/interfaces/workers/message.worker.spec.ts --maxWorkers=2`: 310 tests passed. This focused follow-up covers the final worker revision; the preceding full run is separate evidence. |
| Controls and FIFO cases | `node node_modules/vitest/vitest.mjs run src/application/use-cases/expense/RequestExpenseReviewControls.spec.ts src/application/use-cases/expense/AdvancePendingExpense.spec.ts --maxWorkers=2`: 24 tests passed. Real application policies/context are used with controlled external boundaries. |
| Type checking | `node node_modules/typescript/bin/tsc --noEmit`: passed on the final source. Root configuration covers `src/`, not all integration files under `tests/`. |
| Lint | `node node_modules/eslint/bin/eslint.js 'src/**/*.ts'`: passed on the final source. Node emitted the existing typeless-package warning for `eslint.config.js`; no lint findings. Root lint excludes `tests/` and `ai/`. |
| Offline development replay | `node --import tsx src/interfaces/cli/evaluateSemanticRouter.ts --dataset evals/semantic-router/corpus.json --responses evals/semantic-router/corpus-responses.json --split development --output /tmp/gastto-2a-eval-development.json`: passed, complete, 280 cases, no mismatches. |
| Offline held-out replay | Same command with `--split held_out --output /tmp/gastto-2a-eval-held-out.json`: passed, complete, 59 cases, no mismatches. This replays authored fixtures, not a live model or new-scope held-out language acceptance. |
| Artifact integrity | Both manifest SHA-256 values match current file bytes. All 322 pre-existing corpus cases are unchanged apart from `datasetVersion`; v10 adds 17 development cases. Historical release bundles are untouched. |
| Documentation/workspace | Local Markdown targets and plan structure validated; `git diff --check` passed. No staged files. No coverage percentages were measured or inferred from test counts. |

Socket-using tests ran with sandbox escalation because local listener creation was otherwise denied. Escalation did not provide Docker: `docker info --format '{{.ServerVersion}}'` confirmed Docker is unavailable in this WSL distribution. The changed expense webhook suite's 45 cases were skipped, so its PostgreSQL/Redis assertions remain unverified. Other unavailable suites are included in the skip counts above. Unit ownership tests validate token comparison and context invalidation with controlled boundaries, not a running Redis service.

### Remaining acceptance and checkpoint

- Run the full suite and the changed expense/control workflow suites with disposable PostgreSQL/Redis on the same candidate source. Resolve real failures rather than accepting skipped workflow checks.
- Run Spanish scripts 1, 2 and the normal-review part of script 5 through the actual candidate bot with an authorized synthetic account. Record observed labels, draft/binding/deadline/FIFO invariants and metadata-only routing/effect/delivery provenance. No live provider/chat result is claimed here.
- Independent labels, new-scope held-out language coverage, owner-approved budgets and live/shadow promotion evidence remain pending. Fixture agreement does not authorize rollout.
- Review phase 1 or explicitly choose continuation into phase 2. Zero/high reviews retain the documented legacy branch until that slice is implemented and accepted. Master 2a and the phase 3 prerequisite remain open.

## Local manual acceptance reported (2026-12-04)

The user reported that all three local manual cases proposed in this conversation passed:

1. Written `sí`, `guardalo`, `cancelar` and negated cancellation preserve the pending normal review; the current confirm button saves once, including a repeated click.
2. Correcting a normal review from 10 EUR to 12 EUR presents new controls; the previous confirm button cannot save, and the current button saves the corrected amount once.
3. With a second expense queued, `/revisar` recovers the first draft's controls, `/cancelar` discards only that draft, and the queued Taxi can subsequently be confirmed once.

This is user-reported local smoke acceptance, not agent-executed or independently inspected evidence. No transcript, runtime revision, state snapshots or routing metadata were supplied. The checkout at recording time is `c3317ed`; that does not establish the revision used by the running test bot. The optional repeat with the router off or provider unavailable was not separately confirmed. Category/help queries, mixed intents, forced delivery failures and the complete Spanish acceptance scripts are not closed by this report.

The [2026-12-03 PostgreSQL/Redis check](../2026_12_01-current_data_queries/2026_12_01-current_data_queries-plan.md#renewed-execution-prerequisite-check-2026-12-03) supersedes the earlier infrastructure-unavailable status: 43 of 45 expense workflows passed, while the OAuth lease-loss case timed out and recovered-current-button confirmation observed no append. The manual report does not establish that either automated failure is resolved. No automated checks were rerun for this documentation update; the combined integration/full-suite task remains unchecked, and zero/high slice 2 remains pending.

## Integration regression correction (2026-12-04)

The user requested investigation and correction of the two failed cases. Source: branch `feat/contextual-help`, base `c3317ed3c6f2e677d065e54f9e09d2e2466b8140`, with the uncommitted worker/test changes described here. Existing graph artifacts and plan reconciliation/manual-acceptance edits were preserved; the Git index was not changed. Tests used disposable PostgreSQL/Redis containers and controlled provider/messaging ports. No running application data, private configuration, live provider or chat was needed for diagnosis.

### Causes and fixes

- OAuth timeout: the test replaced the processing lock with a double lacking the required `isOwned` method. The real worker correctly failed closed before entering OAuth; the test waited forever for that unreachable entry signal. Forward the ownership check to the real Redis lock, fail promptly if processing ends before OAuth entry, and settle the processing promise before restoring timers. The test still forces renewal failure during OAuth and asserts context invalidation, rejected cached dispatch, unchanged state/queue and zero append.
- Recovered button: rejecting an obsolete callback automatically re-presented the normal review, advancing binding revision 2 to 3. That invalidated the recovered revision-2 control captured by the user/test. Preserve an already presented current normal review when rejecting stale/unbound/invalid evidence. Guarded re-presentation remains available when no presented controls exist, and explicit `/revisar` can replace controls. Legacy zero/high and channel behavior are unchanged.
- Strengthen the real webhook regression to assert an initial presented 10 EUR review, an explicit recovery advancing the same operation by one binding revision, and identical persisted state after the obsolete click. It then verifies one append through the still-current recovered callback, duplicate rejection and zero router calls despite provider failure.

### Observed checks

| Check | Command and outcome |
| --- | --- |
| Baseline reproduction | `node node_modules/vitest/vitest.mjs run tests/integration/semantic-router-expense-flows.integration.spec.ts --maxWorkers=2 --testTimeout=15000 -t 'rejects a cached non-help proposal when the lease is lost during OAuth\|keeps normal-review text read-only and uses recoverable current buttons through the webhook'`: both failed; 43 unselected cases skipped. |
| Diagnosis after correcting the lock double | Same selection: OAuth passed; the strengthened callback test failed on the persisted-state comparison, exposing the unwanted binding/revision change. |
| Corrected expense integration and worker | `node node_modules/vitest/vitest.mjs run tests/integration/semantic-router-expense-flows.integration.spec.ts src/interfaces/workers/message.worker.spec.ts --maxWorkers=2`: 355 passed, no skips or failures, including all 45 PostgreSQL/Redis expense workflows and 310 worker cases. |
| Control integration compatibility | `node node_modules/vitest/vitest.mjs run tests/integration/semantic-router-control-flows.integration.spec.ts --maxWorkers=2`: all 7 PostgreSQL/Redis cases passed, no skips or failures. |
| Typecheck | `node node_modules/typescript/bin/tsc --noEmit`: passed. Root configuration covers `src/`, not all integration files under `tests/`. |
| Lint | `node node_modules/eslint/bin/eslint.js 'src/**/*.ts'`: passed; only the existing Node typeless-package configuration warning. |
| Formatting | `node node_modules/prettier/bin/prettier.cjs --check src/interfaces/workers/message.worker.ts tests/integration/semantic-router-expense-flows.integration.spec.ts`: passed. |

The earlier two reproduced failures are resolved by these observed runs, and phase 1's integration-extension task is now checked against both suites. Local Markdown links and diff whitespace were validated. This bounded regression check does not claim a new full-suite result, measured coverage, complete Spanish-script acceptance, zero/high implementation or rollout approval. Those distinct gates remain open.
