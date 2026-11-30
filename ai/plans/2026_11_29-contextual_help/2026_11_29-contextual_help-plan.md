# Contextual help during expense review and from idle

## Goal

Answer procedural product questions through the existing semantic router without interrupting an expense review or starting another flow. Deliver documentation-backed guidance first during expense review and then from idle, including useful instructions when setup is incomplete.

## Context

Created on 2026-11-29. The user approved the two implementation phases and the request/result contracts in the planning conversation. This document specifies master phase 2; its two phases below are delivery slices within that capability.

### Product and architectural references

- [Master plan, phase 2](../2026_11_28-contextual_conversation_master/2026_11_28-contextual_conversation_master-plan.md#2-contextual-help), [product analysis](../2026_11_28-contextual_conversation_master/conversational-tool-calling-analysis.md), and [preceding category-query plan](../2026_11_28-category_choice_recovery/2026_11_28-category_choice_recovery-plan.md).
- [Repository instructions](../../../AGENTS.md), [plan conventions](../../../docs/plans/plan-conventions.md), and [testing guidelines](../../../docs/testing/guidelines.md).
- [Architecture decisions](../../../docs/adr/adr.md), especially persisted FSM, confirmed writes, and the two-stage queue; [ADR-023](../../../docs/adr/ADR-023-constrained-llm-semantic-router.md) and [shared primary AI selection](../../../docs/adr/2026-11-29-shared-llm-provider-selection.md).
- [Incoming routing](../../../docs/features/incoming-message-routing.md), [spreadsheet settings](../../../docs/features/chat-spreadsheet-settings.md), [expense confirmation](../../../docs/features/expense-confirmation.md), [conversation state](../../../docs/features/conversation-state-management.md), and [undo](../../../docs/features/undo-last-expense.md).
- [Semantic evaluation](../../../docs/features/semantic-router-evaluation.md), [message formatting](../../../docs/features/conversational-message-formatting.md), [Telegram access approval](../../../docs/features/telegram-access-approval.md), [account deletion availability](../../../docs/features/account-deletion.md), and [runtime configuration](../../../docs/architecture/config-env.md).

### Verified implementation baseline

- The principal checkout is on `feat/contextual-help`, created from `develop` at `2411e42`. Existing staged changes include the master plan and two graph artifacts. Preserve the index and all user changes throughout execution; do not create a worktree or commit/push without a subsequent request.
- [ConversationDecision](../../../src/domain/value-objects/conversation-decision.ts), the [model port](../../../src/domain/ports/SemanticRouterPort.ts), [schemas](../../../src/application/services/semantic-router/contracts.ts), and [policy](../../../src/application/services/semantic-router/policy.ts) currently support category queries during review but do not define a contextual-help action. Observed versions are `semantic-contract-v3` and `semantic-policy-v4`.
- [Projection](../../../src/application/services/semantic-router/ProjectSemanticRouterInput.ts) validates expiry, claims, and presented review context. [Turn resolution](../../../src/application/services/semantic-router/ObserveSemanticRouting.ts) validates the post-model snapshot and produces a typed handoff. [Snapshot validation](../../../src/application/services/semantic-router/ValidateConversationSnapshot.ts) checks revision, state, expiry, and execution ownership.
- [Expense dispatch](../../../src/application/use-cases/expense/DispatchExpenseSemanticAction.ts) implements the read-only category operation with snapshot checks. Its expense-specific capability matrix should not own general help from idle. Add a help handoff to the existing resolver and worker, without creating another router.
- [Ingress](../../../src/application/use-cases/conversation/RouteIncomingMessage.ts) admits free text for semantic cohorts. The [processing worker](../../../src/interfaces/workers/message.worker.ts) runs under the user lock, but OAuth admission currently precedes semantic routing. An incomplete category setup can also trigger onboarding before observation. Both ordering constraints matter for informational help from idle.
- [Settings summaries](../../../src/application/use-cases/spreadsheet/GetSpreadsheetSettings.ts) read stored metadata without testing live provider access. The [settings copies](../../../src/application/copies/settings.copies.ts) and handlers implement `configuración`, option `4` for changing sheet, and later selection/review/confirmation. Stored credentials alone do not prove current Google access.
- [Primary AI resolution](../../../src/bootstrap/llm-provider.ts), the [runtime router factory](../../../src/infrastructure/adapters/llm/createConfiguredSemanticRouter.ts), and the [structured adapter](../../../src/infrastructure/adapters/llm/StructuredSemanticRouterAdapter.ts) share the primary provider/model/credential with other runtime AI tasks. Keep that composition. The runtime prompt is `semantic-router-v5`; the standalone evaluator has a separate version and explicit provider selection.
- Source was checked against graph project `home-nicolasmacenco-NICO-gastto`, generation `2026-11-29T17:17:36Z`. Coverage checks reported no recorded gap for the inspected paths. Graph call tracing omitted injected method calls, so worker source is the evidence for those handoffs. Coverage is best effort, not an exhaustive completeness claim.

### Mandatory prerequisite and evidence limits

Original sequencing required the preceding phase's full live-chat acceptance before implementation. After the missing-evidence blocker was explained, the user renewed the execution request and explicitly requested all phases. Implementation proceeded under that later instruction; the following unverified live acceptance remains a release/closure gate and is not marked complete:

1. Start an expense review using two known active category labels as the comparison catalog.
2. Ask two Spanish category questions, compare both replies against that actual catalog, and retain the replies.
3. Correlate a `list_expense_categories` proposal with its authorized dispatch/result in metadata-only telemetry.
4. Correct the amount, observe the same draft with its updated review, explicitly confirm, and verify one saved expense and one spreadsheet append despite duplicate confirmation/delivery coverage.

The preceding handoff reports lint/typecheck passing, 3,081 tests passing and 79 skipped. Real Groq calls with synthetic review context proposed `list_expense_categories` for two phrases. Those are historical observations, not checks run for this plan and not evidence of the full chat flow. The user's general positive report after checking ngrok does not close the prerequisite. Do not mark any missing evidence complete or infer chat outcomes from adapter fixtures.

## Approved design and public contracts

### Eligible states and boundaries

| State/substep                                                                                                                           | Delivery | Eligibility and behavior                                                                                                                                |
| --------------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `EXPENSE_REVIEW/default`                                                                                                                | Phase 1  | Owned, valid, unexpired payload with a successfully presented current review binding; no execution claim. Both help topics are read-only.               |
| `IDLE/default`                                                                                                                          | Phase 2  | Existing authenticated conversation, no incompatible screen or execution claim. Both topics work without an expense, with complete or incomplete setup. |
| Other review substeps, correction/category choices, clarification, receiving, saving/retry, undo confirmation, onboarding, and settings | Deferred | Do not add help permission. Existing deterministic/semantic behavior remains authoritative. Unknown substeps fail closed.                               |

Do not alter a zero-amount or high-amount confirmation stage. A valid presented review may receive guidance, but its next step must name the actual pending stage; help must never count as accepting that stage. Malformed, legacy/unpresented, expired, or replaced reviews receive existing safe recovery rather than fabricated guidance about a current draft.

During review preserve the full financial draft, review operation ID/revision/presentation timestamp, deadline, reminder state, correction stage, pending queue order/content, and batch metadata. As corrected after review on 2026-11-30, an existing previous-save immediate-undo grant is consumed through a guarded self-transition before the help snapshot: only that marker is removed and the conversation row revision advances once. This security housekeeping does not rebind the financial review. Do not refresh TTL, re-present/rebind a summary, enqueue the question as an expense, or create a deferred settings request. A later exact confirmation still requires its existing current binding and timestamp checks.

From idle preserve `IDLE` and configuration. The following existing security housekeeping rule also applies during queued review: any non-undo inbound message consumes one-message immediate-undo eligibility. Apply that existing cleanup once before capturing the help snapshot when such eligibility is present. Help must not extend immediate deletion authority. The expected revision is captured after that guarded cleanup; no financial record or spreadsheet row changes. A subsequent undo requires the ordinary delayed confirmation. Test this case separately from the usual unchanged idle payload.

### Request and model boundary

```typescript
type ContextualHelpTopic = 'change_sheet' | 'settings_overview';

type ContextualHelpRequest = {
  readonly action: 'request_contextual_help';
  readonly topic: ContextualHelpTopic;
};
```

Add this variant to `ConversationDecision`. Extend the strict Zod decision schema and provider JSON Schema together; reject unknown topics, additional fields, IDs, prose, multiple proposals, and injected commands. No free-form query, content path, or arbitrary procedure is accepted as a tool argument.

Extend `SemanticRouterContext` with a bounded `help` projection, null outside eligible help scopes and otherwise containing only application-selected `topics: readonly ContextualHelpTopic[]`. The input validator checks uniqueness and eligibility against state/substep; the application narrows the list to the delivered slice. The model identifies the topic from the original message and allowlist. It does not need credentials, internal revisions, email addresses, destination IDs/names, the full conversation payload, or the full documentation.

An unsupported procedural topic asks for clarification with available choices; it cannot be coerced to `change_sheet`. `¿Qué categorías tengo?` retains its existing data-query route in review. `¿Qué hoja estoy usando?` belongs to master phase 3, and `Quiero cambiar de hoja` is a request to act belonging to master phase 6. Neither gains an action route through this help contract.

### Application input, structured result, and rendering

Create `GetContextualHelp` under `src/application/use-cases/conversation/` with:

```typescript
interface GetContextualHelpInput {
  readonly userId: string;
  readonly externalId: string;
  readonly channel: 'telegram' | 'whatsapp';
  readonly expected: ConversationStatePrecondition;
  readonly topic: ContextualHelpTopic;
}

type HelpRestriction = 'finish_or_cancel_expense' | 'none';

interface HelpGuidance {
  readonly topic: ContextualHelpTopic;
  readonly contentVersion: string;
  readonly sourceIds: readonly HelpSourceId[];
  readonly steps: readonly HelpStep[];
  readonly restriction: HelpRestriction;
}

type ContextualHelpResult =
  | { readonly code: 'available'; readonly guidance: HelpGuidance }
  | {
      readonly code: 'setup_required';
      readonly guidance: HelpGuidance;
      readonly nextStep: 'continue_oauth' | 'start_onboarding' | 'reauthorize_google';
    }
  | {
      readonly code:
        | 'unsupported_topic'
        | 'stale_context'
        | 'invalid_state_context'
        | 'unavailable';
    };

// GetContextualHelp.execute(input): Promise<ContextualHelpResult>
// contextualHelpCopies.render(result): string
```

`HelpSourceId` is a closed catalog identifier for a reviewed product source. `HelpStep` is a bounded, application-owned display instruction with a stable step ID and Spanish text, optionally carrying an exact existing command/menu choice for display. Neither type is an executable callback or an instruction interpreted by a tool. Keep both library-neutral and validate external/runtime boundaries in Application.

Identity, current state, expected revision, and capabilities come from the application, never the model. Reuse existing identity repositories, snapshot validator, configuration reads and stored credential-status summary. Check the snapshot before reading and again before returning a useful result, including lease validity. Check configuration identity/version again when its readiness affected the instructions; discard results if it changed during the read. Do not claim live access was checked. Return `unavailable` on metadata-read failures, with structured Pino logging and no provider exception text.

Add a `help_action` handoff to `SemanticRoutingTurnOutcome`, containing the typed decision and captured `expected`, and a matching dispatch observation path. `GetContextualHelp` is the single read-only application operation; it does not receive expense mutation, settings transition, OAuth initiation, queue mutation, or spreadsheet ports. Wire it through [buildDependencies](../../../src/bootstrap/buildDependencies.ts) and [registerWorkers](../../../src/bootstrap/registerWorkers.ts).

### Documentation-backed content

Create an application-owned help catalog, proposed location `src/application/services/contextual-help/catalog.ts`, and Spanish rendering in `src/application/copies/contextual-help.copies.ts`. Ship reviewed content with code, with a content version and stable source IDs. Do not read repository Markdown at runtime, retrieve arbitrary URLs, or ask another model to invent or rewrite procedures.

| Topic               | Authoritative behavior                                                  | Guidance                                                                                                                                                                                                                                                                                                               |
| ------------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `change_sheet`      | Settings feature, option `4`, worker and destination handlers           | Finish/cancel a pending expense first; explicitly send `configuración`, choose `4. Cambiar hoja`, select a sheet, follow mapping/catalog review, and explicitly confirm the candidate. Selection alone does not activate a destination.                                                                                |
| `settings_overview` | Settings feature, current menu, wired handlers and release availability | Explain stored status, Google reauthorization, spreadsheet/sheet changes, categories/subcategories, and payment methods. Describe Google email replacement and account deletion only with their actual channel/runtime availability and confirmation requirements. Give the existing entry command without opening it. |

Derive a trusted capability summary from wired handlers and existing feature flags. A visible menu label alone is not proof an action is usable. Option `7` requires the existing access-request capability; option `8` must not be advertised as active when deletion is disabled. Microsoft support must not be inferred from a provider enum. Keep live destination/catalog values out of this procedural answer; data queries are a later phase.

For approved Telegram users with missing/revoked stored credentials, explain the exact `continuar` entry to OAuth. For stored credentials with an incomplete initial destination/catalog setup, explain `empezar`. With access approval disabled and an existing Google destination, missing/revoked credentials instead use settings option 2 through the typed `reauthorize_google` continuation when its handler is available. Never initiate either command. If review is active, lead with finishing/cancelling the current expense; do not offer an idle-only setup command as immediately executable. Account/credential readiness is metadata, not evidence of a currently valid provider token.

Representative Spanish copy for a normal review:

> Para cambiar de hoja, primero confirmá o cancelá el gasto pendiente.
>
> Después escribí configuración, elegí 4. Cambiar hoja y seguí los pasos de selección y confirmación.
>
> El borrador sigue pendiente; esta consulta no lo modifica.

For stage-specific reviews, adapt the first sentence to the existing required stage without treating this question as confirmation. Do not promise to remember or execute the request later. Use existing paragraph composition rules and avoid an idle cancellation footer. When queued expenses exist, explain that configuration remains blocked while an expense is active; finishing one can advance the next queued review, so do not promise immediate access to settings after one confirmation.

### Message-to-response path

1. Existing webhook normalization, deduplication and semantic-cohort ingress admit the original text. No model work is added to the thin worker.
2. The processing worker verifies messaging identity, deletion/access barriers, obtains the user lock, and loads current state. Unapproved Telegram users retain access-request handling and receive no semantic call. Financial claims keep administrator/manual-resolution priority.
3. Exact commands, typed callbacks, deterministic confirmation/cancellation, and other existing sensitive paths retain precedence. Apply the immediate-undo housekeeping rule before the eligible idle snapshot.
4. Project eligible state and help topics, resolve the existing per-state mode/cohort/sample, and make at most one call through `ObserveSemanticRouting`. Validate the strict decision and current snapshot before returning a handoff.
5. Policy allows only the two topics in the delivered state/substep. The worker dispatches one `GetContextualHelp` operation in enabled mode and renders its structured result. No free-form financial or configuration action is interpreted from the rendered text.
6. Recheck execution ownership and relevant context before response delivery. Discard outdated results and use current-state recovery. A send failure does not rerun the router or tool automatically and cannot mutate an expense.

Phase 1 may keep the existing OAuth admission order for review; provider admission failure retains bounded recovery and the draft. Phase 2 must move effect-free observation and the help-only response path before OAuth refresh/admission for the two eligible states, after identity, account/access approval, and financial-claim checks. This deliberately expands informational access for approved users without usable Google credentials. Document it as a narrow exception to the current access feature contract.

Any already-resolved non-help proposal must still pass ordinary OAuth admission and current-state validation before its existing dispatcher; do not call the model a second time after admission. Incomplete-setup automatic onboarding must run only after an informational help result has had the opportunity to return. Off, shadow, non-help and exact-command behavior still follow their existing deterministic admission paths; shadow never dispatches help or changes the user-visible route. Add regression coverage for both access-approval enabled and disabled composition.

### Ambiguity and failure policy

| Input/condition                                                                      | Result and effects                                                                                                                                                              |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `¿Cómo cambio de hoja?`, supported paraphrase                                        | Propose `request_contextual_help/change_sheet`; return grounded instructions only.                                                                                              |
| `¿Qué puedo configurar?`, supported paraphrase                                       | Propose `settings_overview`; list actual capabilities and state/setup restrictions.                                                                                             |
| Help plus correction, new expense, confirmation, cancellation or configuration order | `request_clarification/mixed_intents`; execute neither request, preserve review and queue.                                                                                      |
| `¿Está bien así?`, `sí, pero cómo cambio de hoja`                                    | No financial confirmation; bounded clarification. Whole-message deterministic confirmations retain their own route.                                                             |
| Negated/conditional action, unclear topic, conflicting meanings                      | Clarify without an action or deferred intent. Unsupported topics do not silently select a different procedure.                                                                  |
| Context changes during model/read, lease loss, expiry, unknown substep               | Reject the captured proposal. Use current-state guidance without reviving/rebinding a review or extending TTL. Existing guarded expiration handling owns any expiry transition. |
| Timeout, invalid/truncated/multiple output, refusal, unknown topic, forbidden action | Fail closed with application-owned guidance; no extraction fallback, secondary provider, settings entry, queue admission or expense write.                                      |
| Metadata lookup or response delivery fails                                           | Return bounded unavailability or log delivery failure; preserve state and do not promise success or automatic retry.                                                            |
| Prompt injection in message/context                                                  | Treat as untrusted data; only the strict topic proposal can reach the read-only operation.                                                                                      |

### Telemetry, evaluation, rollout and rollback

Extend the existing `semantic_router_observation` schema and dispatch recording with the help result codes, safe topic identifier and content version. Preserve provider/model, prompt/contract/policy version, state/substep, proposed action, mode, policy outcome, latency and errors. Distinguish proposal, dispatched operation, rejected/stale result and delivery outcome. Never log raw messages, steps, category labels, emails, credentials, full payloads or model reasoning. No new business audit event is required for reading help.

Bump the shared decision/policy versions and affected prompts deliberately, updating all schema consumers, fixtures and evaluation manifests. Initial candidate names are `semantic-contract-v4`, `semantic-policy-v5`, and runtime `semantic-router-v6`; confirm they remain unused when implementing. The standalone evaluator must identify changes to its shared prompt/contract under a new version rather than retaining misleading old metadata. Preserve historical release reports.

Use current `SEMANTIC_ROUTER_STATE_MODES`, cohort and sample controls. Defaults remain off. In off there is no help dispatch/model call for that state; shadow may propose but never invokes the help operation and keeps deterministic replies; enabled dispatches only within the delivered capability matrix. Do not add provider selection or an extraction fallback for help.

Before activation, use a versioned Spanish development/held-out set, freeze labels independently of candidate responses and record sample counts. Require zero observed false authorization and unauthorized financial/configuration/queue writes in critical end-to-end cases. Record and approve numeric action/topic accuracy, ambiguity/clarification, schema rejection, p95 added latency and cost budgets against the measured baseline before evaluating promotion; unspecified or unmet budgets block activation. Preserve the existing acknowledgment target. Fixtures establish protocol behavior, not live language quality. The standalone OpenAI evaluator does not establish quality for a deployed Groq tuple; use the configured runtime adapter in a separately bounded live trial.

Promote review first, then idle, through off, shadow and a controlled enabled cohort after their gates pass. Roll back on any false authorization, unexpected mutation, incorrect procedure or release-budget breach. Resolve flags after the worker acquires its lock, including jobs already enqueued. Existing modes are per state, so setting review off also disables that state's category semantic capability; disclose this operational consequence. No payload rewrite or replay is necessary. Verify that active review correction/confirmation and FIFO continuation still work with the deterministic route after rollback.

## Phases

### 1. Deliver contextual help during expense review

Deliver an end-to-end read-only help turn in the real chat entry path for both approved topics. The first runnable result answers the sheet-change question while the same review remains available for correction and explicit confirmation.

- [ ] Complete and record the preceding category-query live-chat acceptance before release/closure; the renewed execution instruction superseded the original pre-implementation ordering, as recorded above. Keep missing observations explicitly pending.
- [x] Add the strict request, bounded topic projection, state/substep/topic capability checks, structured result and `help_action` handoff across the existing domain port, decision schemas, policy, projection, resolver, provider schema/prompt and dispatch telemetry. Enable help only in `EXPENSE_REVIEW/default` for this slice; idle remains deferred.
- [x] Implement `GetContextualHelp.execute(input): Promise<ContextualHelpResult>`, reviewed catalog content, Spanish `contextualHelpCopies.render(result)`, worker response handling, dependency wiring and pre/post-read validation. Restrict dependencies to read-only identity/configuration/status access and snapshot validation. Reuse `ObserveSemanticRouting`; do not extend the expense mutation dispatcher into a general orchestrator.
- [x] Cover public contracts in `contracts.spec.ts`, policy/projection/resolver tests, provider HTTP contract tests, `GetContextualHelp.spec.ts`, catalog/copy tests and `message.worker.spec.ts`. Cases: both topics, strict extra/unknown arguments, unsupported scope, malformed and unpresented reviews, zero/high-amount stage preservation, setup metadata failures, claims, expiry, state/configuration changes during reads, lease loss, mixed/negated/injected input, provider failure and failed message delivery. Use real application policy/catalog/rendering, mocking only boundaries.
- [x] Extend `tests/integration/semantic-router-expense-flows.integration.spec.ts` through webhook, real PostgreSQL/Redis, normal ingestion/lock and controlled network responses. Assert identical review payload/revision/binding/deadline and pending queue before/after help, zero extraction/correction calls and zero expense/configuration writes; then correct the same amount and confirm exactly one save. Include duplicate help/confirmation delivery, out-of-order or pre-presentation confirmation, post-read races, stage-specific binding requirements and enabled-to-shadow-to-off rollback with already queued work.
- [x] Extend versioned evaluation fixtures/manifests and protocol coverage for the new action/topics in allowed and forbidden scopes. Record independent label review and live model evidence as pending until actually obtained; do not reuse historic acceptance reports for the new versions.
- [x] Add a narrowly scoped ADR for the documentation-backed help operation, controlled rendering and staged eligibility; add canonical `docs/features/contextual-help.md` for delivered review behavior. Update incoming routing, settings guidance and confirmation docs where their contracts change, the semantic evaluation documentation/fixtures, and the corresponding `docs/adr/README.md` and `docs/features/README.md` indexes. Locate an existing ADR template before drafting; `docs/adr/template.md` was absent during planning. Do not document idle help as implemented yet.
- [ ] Run `pnpm test` including the database-backed integration suite with the project's approved local test setup. Run the phase 1 Spanish manual script below in a controlled environment when the operator supplies the required access; record transcript, metadata-only telemetry, catalog comparison and write counts. Do not read private environment files or assume skipped integration tests passed.
- [x] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [x] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### 2. Deliver contextual help from idle, including incomplete setup

Allow an approved user to ask for procedural guidance without first creating an expense. Both topics work with complete setup and explain existing prerequisites when setup is incomplete, without changing configuration or starting onboarding/OAuth automatically.

- [x] Extend the existing help policy/projection and `help_action` dispatch to `IDLE/default`. Reuse the phase 1 request/result/catalog/rendering contracts. Supply trusted runtime capability/readiness metadata; do not expose credential objects or live destination values to the model.
- [x] Reorder only the necessary worker admission steps as specified above: approved identity and financial barriers first, one effect-free semantic turn and help response before OAuth admission/automatic setup transitions, and ordinary admission plus fresh validation for all non-help dispatch. Preserve exact commands and off/shadow replies. Implement the existing one-message undo cleanup once before snapshot capture; asking for help cannot prolong immediate-undo permission.
- [x] Add operation, worker and ingress regression cases for both topics from idle; setup complete, no destination, unconfirmed categories, absent/revoked/expired stored credential, metadata failure, unavailable handler, unsupported spreadsheet provider, account deletion flags, and access approval enabled/disabled. An expired stored token may produce informational guidance without a refresh or a claim that live access works. Unapproved/deleting identities remain outside help. Verify no automatic OAuth, account-access submission, onboarding, configuration, extraction, append, deletion or queue mutation on an accepted help request.
- [x] Extend PostgreSQL/Redis webhook integration to compare idle state/configuration before/after help, test duplicate and concurrent messages, changed readiness during the read and flag rollback with queued work. Add the isolated post-save help case: immediate-undo eligibility expires under the existing rule, `IDLE` remains `IDLE`, and a later undo requires bound confirmation. Verify non-help expense recognition and exact `continuar`, `empezar`, `configuración`, cancellation and confirmation retain their guarded paths without a second model call.
- [ ] Expand independently labeled Spanish evaluation scopes and record baseline, release budgets, shadow observations and controlled enabled results for idle separately from review. Refresh prompt/contract/policy/content versions if this slice changes their behavior. Run `pnpm test` and the phase 2 manual script below; distinguish automated fixture results, live adapter proposals and actual chat evidence.
- [x] Update the contextual-help, incoming-routing, settings, access-approval, undo and semantic-evaluation feature docs as applicable; update runtime config/FSM documentation for the delivered matrix and admission exception. Update the help ADR and corresponding indexes. Record outcomes and remaining friction next to the linked master phase 2; close checkboxes only for observed results.
- [x] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

## Spanish manual validation scripts

These are future operator trials, not completed evidence. Use controlled test accounts and destinations; record provider/model, mode/cohort, versions, initial state/binding, sent messages, replies, safe telemetry and final write counts. Never include credentials or private environment contents in the record.

### Prerequisite: close master phase 1

1. Identify two active labels in the user's real catalog and start `restaurante 50 euros TC` or another valid expense for that test setup.
2. Ask `¿Cuáles son mis categorías?` and `Quiero saber mis categorías`. Compare each reply with the actual catalog and verify `list_expense_categories`, dispatch and result telemetry.
3. Send `El importe era 35 euros`. Verify the same expense, changed amount and current review binding.
4. Confirm through an existing exact reply/button and verify one row and one local record with the corrected amount. Exercise duplicate confirmation safely and verify no second append.

### Phase 1: review help

1. Create a normal review; record its deadline, binding, revision, and pending queue. Ask `¿Cómo cambio de hoja?`, then `¿Dónde elijo otra hoja?`.
2. Expect procedure `configuración` then option `4`, a finish/cancel prerequisite and no settings entry. Compare the instructions with the actual menu and destination confirmation flow. Do not treat a menu being shown as evidence that a destination changed.
3. Ask `¿Qué puedo configurar?`; compare the reply with wired and enabled capabilities, including unavailable account options. With queued expenses, check that the reply does not promise settings after just the first save.
4. Ask `Sí, pero ¿cómo cambio de hoja?` and `Cambiá el importe a 35 y decime cómo cambio de hoja`. Expect clarification and no save/correction from that mixed turn. Ask the help question alone, then correct the amount separately.
5. Confirm the corrected review through its existing deterministic path. Verify one append/local record, the same active destination, correct FIFO continuation and no delayed settings operation. In a separate no-queue review, cancel and verify idle without automatic settings; only a fresh `configuración` opens the menu.
6. Repeat around expiry, zero/high-amount stages, provider timeout, duplicate delivery and rollback. Compare payload/binding/deadline/queue before and after help and inspect proposal/dispatch/result telemetry. Use controlled fault injection rather than changing real credentials.

### Phase 2: idle help

1. Without registering an expense, ask `¿Qué puedo configurar?` and `¿Qué opciones de configuración hay?`. Expect actual supported options and the explicit entry command; idle remains idle and settings stay closed.
2. Ask `¿Cómo cambio de hoja?`. Follow the documented procedure only by sending fresh explicit commands afterward; the question itself does not create a destination candidate.
3. Repeat on approved test accounts with missing OAuth, missing destination and unconfirmed initial categories. Expect the appropriate existing `continuar` or `empezar` instruction, no automatic connection/setup, no access-token refresh caused by help, and no assertion of verified live access.
4. Try `Quiero cambiar de hoja`, a data query, a mixed purchase/help question, and an unsupported topic. Verify no new action capability was added through help; exact commands keep their existing meanings. An unapproved account still receives the existing access-request path without a help model call.
5. After saving a separate test expense, ask for help and then `deshacer`. Verify help consumed immediate-undo eligibility and undo now asks for its normal confirmation rather than deleting immediately.
6. Switch the affected state from enabled to shadow/off with a job queued and verify no help dispatch in shadow/off, no payload/configuration rewrite, and working deterministic continuation. Record the broader effect on other semantic actions in that state.

## Implementation file map

| Area                              | Create or update when executing                                                                                                                                                                                                                                               |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Domain and strict boundaries      | `src/domain/value-objects/conversation-decision.ts`, `src/domain/ports/SemanticRouterPort.ts`, new library-neutral help result types if needed, `src/application/services/semantic-router/contracts.ts`.                                                                      |
| Policy, projection and resolution | Existing `policy.ts`, `ProjectSemanticRouterInput.ts`, `ObserveSemanticRouting.ts`, relevant runtime/capability helpers, and their tests. Add a small help capability helper rather than another router.                                                                      |
| Operation and content             | New `src/application/use-cases/conversation/GetContextualHelp.ts`, `src/application/services/contextual-help/catalog.ts`, `src/application/copies/contextual-help.copies.ts`, and meaningful colocated tests.                                                                 |
| Worker and composition            | `src/interfaces/workers/message.worker.ts`, `src/bootstrap/buildDependencies.ts`, `src/bootstrap/registerWorkers.ts`, and their tests; ingress changes only if required to preserve cohort admission.                                                                         |
| Provider contract                 | `src/infrastructure/adapters/llm/StructuredSemanticRouterAdapter.ts`, runtime factory prompt-version wiring, provider HTTP tests and affected standalone evaluator adapters/fixtures. Keep `resolvePrimaryLLM` as the sole primary selection.                                 |
| Integration and evaluation        | `tests/integration/semantic-router-expense-flows.integration.spec.ts`, relevant shadow/control integration coverage, `evals/semantic-router/` active corpus/labels/responses/manifest and tests consuming action/result enums. Do not overwrite historical release artifacts. |
| Canonical documentation           | New `docs/features/contextual-help.md` and a help ADR; relevant feature docs listed above and their README indexes, config/FSM docs when behavior changes. Update the preceding/master plan only with actual execution evidence.                                              |

## Next step

Finish automated verification of both implemented slices, then complete the pending live chat acceptance and promotion gates before closing this plan or enabling a cohort.

## Execution record

- 2026-11-29: The user approved the contracts and two delivery phases, then requested execution after saving this plan. The plan and master link were written in the principal checkout on `feat/contextual-help`; the pre-existing staged diff remained byte-for-byte unchanged.
- The executor checked phase 1's first action. The full preceding category-query live-chat evidence is still missing from the available record. A request for the specific observations was sent to the user. At this initial gate check, application implementation had not started; the subsequent renewed execution instruction and implementation are recorded below.
- Planning verification checked the required structure, both phase-ending tasks, and 36 existing local links. This is document validation, not runtime or live-chat validation.

### Implementation progress after renewed execution request

- The user renewed execution after the missing prerequisite was reported, then explicitly requested all phases. Both code slices have been implemented in the same checkout; this does not supply the missing live-chat evidence or authorize rollout activation. No private environment files were accessed or changed, no app was started, and no commit or push was created.
- Both states now use the same strict help proposal and one read-only application operation. Idle informational admission runs after identity/approval/financial barriers and before OAuth; ordinary actions keep admission and current dispatch checks. Existing immediate-undo eligibility is consumed before the idle help snapshot.
- The isolated PostgreSQL/Redis conversation suite passed all 30 tests, including review/queue preservation, later correction and single save, setup help before OAuth, immediate-undo housekeeping and queued-turn rollback.
- Focused operation/worker verification passed 322 tests. The expanded protocol suite passed 386 tests before the final document updates. Offline evaluation passed 261/261 development and 59/59 held-out case checks, with zero mismatches. These are controlled fixture results, not model accuracy or real chat evidence.
- `docs/templates/adr.md` was located and used for the new contextual-help ADR. Feature documents and both directory indexes were synchronized. Full-suite, final lint/typecheck, and final formatting verification are being completed; do not infer their results from earlier runs.
- The first phase's continuation/review choice was supplied by the user's explicit instruction to execute all phases. Live-chat prerequisite, both Spanish trials, independent human label review, release budgets and shadow/live promotion evidence remain open.

- Final lint and typecheck completed successfully using `pnpm run lint` and `pnpm run typecheck`. The isolated file/sheet selection suite also passed all eight tests after its container-startup timeout in the concurrent full run. Frozen corpus and response checksums were corrected to hash the artifact bytes and verified without relabeling any cases.

### Review handoff checkpoint

- The user requested an independent review handoff while final verification was still running. Do not treat the phase checkboxes as final release acceptance.
- The latest telemetry refinement adds the proposed help topic to shadow/forbidden observations. An unreachable topic branch in clarification telemetry was removed. The queued-help rollback assertion now checks actual `toolDispatched`, rather than treating a proposed topic as execution. Revalidate these final edits.
- The earlier isolated conversation run passed 30/30 and option-selection passed 8/8. A later conversation rerun reported 29/30 with a shadow rollback assertion failure while these final edits were in progress. That latest failure must be reviewed and rerun; it is not recorded as resolved. Focused worker/observer/manifest tests passed 338 checks before the final cleanup.
- The first full run had a corpus byte-checksum mismatch and a container-startup timeout. Artifact checksums are now corrected and independently checked. A sandbox-only full run was cancelled after socket restrictions broke bootstrap tests. The final authorized full run uses `pnpm test --maxWorkers=2`; inspect `/tmp/contextual-help-final-full.log` for its actual completion/result.
- Final cleanup typecheck/lint output is in `/tmp/contextual-help-handoff-types.log` and `/tmp/contextual-help-handoff-lint.log`; verify command completion before claiming success. The last conversation log is `/tmp/contextual-help-final-flow.log`, and focused results are in `/tmp/contextual-help-final-focused.log`.

### Review corrections (2026-11-30)

All four independently reported issues were confirmed in the relevant source and corrected, including the optional admission-rejection observation. One context now spans admission and dispatch, and invalidated nested same-user scopes cannot reopen execution. A previous-save immediate-undo marker is consumed in both idle and queued review before help; this deliberately increments the conversation row revision without changing financial review data/binding, expiry or queue. Cancellation authority uses complete messages, not prefixes. Existing destinations without access approval reconnect through settings option 2 (`reauthorize_google`) when available, rather than `empezar`; guidance content is now `contextual-help-v2`.

New PostgreSQL/Redis regressions exercise the real worker, transition context, snapshot validator, dispatcher and undo use case with simulated provider/lease boundaries. They cover queued-review help followed by undo without deletion; loss of lease during suspended OAuth with no queue dispatch; Para-prefixed questions in enabled/shadow/off; OAuth rejection metadata; and missing/revoked-credential help followed by a real settings-to-OAuth transition. The expanded integration file passed 38/38 tests and focused suites passed 580/580. Final verification passed: `pnpm run lint`, `pnpm run typecheck`, and `pnpm test --maxWorkers=2` (217 files passed, 13 skipped; 3,137 tests passed, 79 skipped). The 38-test PostgreSQL/Redis conversation suite and 580 focused checks passed separately. Staged content remained unchanged. Earlier unverified chat trials and promotion budgets remain pending, with no new live-provider/chat evidence claimed.


### Reported local chat continuation failures (2026-11-30)

The user supplied actual chat observations. A presented Restaurante 10 EUR review answered `Para cambiar de hoja, ¿qué tengo que hacer?` with the correct procedure and preserved the draft. The first `El importe era 12 euros` received the generic confirmation reminder; sending it again produced the 12 EUR summary. No later save of that corrected review was supplied. A separate Restaurante 10 EUR review received `Taxi 20 euros TC` but did not queue it, then explicit `si` saved only Restaurante to the reported sheet T 6, row 64. That saved expense must not be resent as if it were pending. The intended queued-review help/undo trial was therefore not exercised by that transcript.

Metadata-only inspection of the already-running local app showed the failed correction and Taxi turn ended as `router_failure` / `UNSUPPORTED_CONFIGURATION`, with no action proposal. A bounded synthetic real-Groq probe reproduced HTTP 400 `json_validate_failed`; one diagnostic request hit HTTP 429 `rate_limit_exceeded`. Failed provider bodies were not logged or recovered. The old generic reply concealed that interpretation had failed before any application correction or queue admission. Token exhaustion is a plausible contributor under default medium reasoning and a 256-token cap, not established for every rejection.

The follow-up uses low reasoning only on the two supported Groq GPT-OSS model IDs, honors the configured completion cap, and explicitly sets the opt-in local override to 1,024 tokens. The revised prompt separates standalone corrections and new expenses after help; versions are runtime `semantic-router-v7` and isolated evaluator `semantic-openai-v6`. Generation validation errors now map to `INVALID_OUTPUT`. A typed review-failure continuation explicitly says the message was not interpreted or queued. There is still one call per turn, no failed-output salvage, no provider fallback and no inferred financial authorization. Other provider/model choices remain shared and unchanged. See the [provider-profile ADR](../../../docs/adr/2026-11-30-bound-groq-semantic-reasoning.md).

Two final synthetic calls through the real configured Groq adapter (`openai/gpt-oss-20b`, low reasoning, cap 1,024, v7 prompt/contract v4) proposed `correct_expense` for the reported correction and `register_expense` for Taxi. Safe measurements were respectively 406.60 ms / 1,416 input / 59 output tokens and 441.36 ms / 1,415 input / 56 output tokens. They used synthetic review context, did not send chat replies, mutate persistence or save rows, and are not full-chat or held-out accuracy evidence. The active v9 corpus adds these messages only to development, records observed-candidate provenance, preserves the existing held-out decisions, and refreshes byte hashes. Independent label adjudication remains pending.

New PostgreSQL/Redis regressions exercise help → one correction to 12 → Taxi admission → one bound save → Taxi review, and failed generation → explicit failure reply with unchanged review/queue and no correction/save. The expanded integration file passed 40/40; the provider/worker/service focused run passed 501 checks, and the first evaluation-contract/CLI run passed 65 checks before the provenance refinement. Final verification of that refinement and the full suite is recorded below when complete.

Recreate only the app with both Compose files to apply the local token-budget override, then repeat the actual chat trials. Do not restart Redis for this change. The preceding category/catalog verification, actual save/duplicate counts, queued-review help/undo trial, independent labels and numeric promotion evidence remain open. No release activation, commit or push was performed by this follow-up.

Final follow-up verification: `pnpm test --maxWorkers=2` passed 3,147 tests with 79 skipped (217 files passed, 13 skipped), including the final v9 provenance contract. `pnpm lint` and `pnpm typecheck` passed after replacing an untyped JSON assertion in the new HTTP test; the affected adapter file then passed all 28 tests. TypeScript formatting and local plan/ADR/help links were checked, corpus/response byte hashes matched the manifest, and `git diff --check` was clean. The pre-existing staged diff remained byte-for-byte unchanged (`2d90d9fef58cb8548c40e152b03f24aedf3ee0d8c49d8ed6fee3599c523d9f19`). The app has not been recreated by this follow-up; actual chat acceptance must be repeated with the explicit local override applied.


### Queue-admission feedback follow-up (2026-11-30)

The next user-supplied chat trace demonstrates successful extra-expense admission and FIFO continuation: two separately sent Taxi messages became two pending drafts, an overflow attempt was rejected, Restaurante was explicitly saved at the reported T 6 row 65, and the two Taxi reviews were then cancelled. This is live evidence of that continuation, not a complete help/undo or category-catalog trial. The lack of a final response after each accepted enqueue encouraged repeated sends; the next-queue notice also incorrectly said three pending expenses when there were two.

The worker now acknowledges each successful admission in Spanish, with the waiting count and current-expense continuation guidance, across semantic and deterministic review/clarification/correction paths. The acknowledgment follows successful persistence, preserves the active review/binding/deadline and does not mean the expense was saved. A delivery failure logs a bounded error without repeating admission or inviting a resend. Identical text with a different message identity is still an independent user request. FIFO advancement no longer adds one to the queue count while the next expense is still retained there for safe presentation. No router/provider/prompt/rollout or financial authorization contract changes are needed.

Focused worker/copy/advancement tests passed 335 checks. Added database-backed regressions assert one acknowledgment after each durable admission, accurate one/two waiting counts, no success notice on overflow, current-review preservation, successful FIFO continuation and retained admission when acknowledgment delivery fails. Final integration and ship-check results are recorded below when complete.

Final queue-feedback verification passed: 335 focused tests, 43 PostgreSQL/Redis integration tests, lint, typecheck (`tsc --noEmit`), formatting of all seven changed TypeScript files, and `pnpm test --maxWorkers=2` (3,154 tests passed, 79 skipped; 217 files passed, 13 skipped). `git diff --check` was clean. The staged diff was compared with the checkpoint taken at the beginning of this follow-up and remained byte-for-byte unchanged. No app/container startup, private-environment change, commit or push was performed. The new acceptance notice still needs observation in the user's actual chat; this automated result does not close the remaining live help/undo, category-catalog and promotion gates.
