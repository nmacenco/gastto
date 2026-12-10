# Multi-turn correction recovery

## Goal

Carry an explicitly requested subcategory through resolution of an unknown category, preserving the other corrections from the same message. Let Telegram users complete existing-option selection or separately authorize catalog creation, then review the entire corrected expense before its independent save confirmation.

## Context

### Approved scope and prerequisites

On 2026-12-05 the owner approved two implementation phases and the proposed contracts: complete correction recovery first, then explicit catalog-addition controls. This plan derives [master phase 5](../2026_11_28-contextual_conversation_master/2026_11_28-contextual_conversation_master-plan.md#5-multi-turn-correction-recovery) and follows the [mandatory subplan requirements](../2026_11_28-contextual_conversation_master/conversational-tool-calling-analysis.md#requisitos-obligatorios-para-los-subplanes). This approval authorizes writing the plan. Implementation requires a separate instruction.

The [natural option selection plan](../2026_12_04-natural_option_selection/2026_12_04-natural_option_selection-plan.md) records both implemented selection slices and the later Groq correction-profile patch. The [owner's corrected-child smoke acceptance](../2026_12_04-natural_option_selection/2026_12_04-natural_option_selection-plan.md#corrected-child-trial-accepted-by-owner-2026-12-05) accepts the repeated unknown-child trial only. It supplies neither a complete transcript nor new per-step write counts or telemetry; preserve the earlier failed observation as historical evidence.

Planning may proceed with the following gates open. Before implementation, pin current source and the applicable prerequisite evidence, and resolve outstanding execution prerequisites or record an explicitly authorized bounded deviation. Prior exceptions for phases 3/4 do not automatically authorize phase 5.

- [Phase 2a](../2026_12_01-review_routing_and_explicit_controls/2026_12_01-review_routing_and_explicit_controls-plan.md): zero/high-amount explicit-control migration and complete manual/release acceptance remain pending. Preserve their current amount-stage contract.
- [Current-data queries](../2026_12_01-current_data_queries/2026_12_01-current_data_queries-plan.md): user-reported zero/normal smoke acceptance is bounded; broader idle/high-amount, outage/rollback and release acceptance remain open.
- Phase 4: broader category/child chat scenarios, independent provider evaluation and release gates remain open. Its recorded complete run predates the subsequent correction-provider patch; the patch's affected-suite result is not a new complete-suite pass.

Deliver Telegram correction recovery and catalog consent within `ExpenseCategoryChoice`. Preserve WhatsApp compatibility explicitly for master phase 7. Settings entry, onboarding, undo/retry migration, external subcategory-writing activation and general editing of an already pending choice remain outside this plan. Pending edits here mean the validated edits from the originating correction, not arbitrary future requests accumulated as a new conversation history.

### Source baseline and observed gap

Analysis used `/home/nicolasmacenco/NICO/gastto`, branch `feat/contextual-help`, HEAD `40a99c151813f419b3a1d756628e2f6dae3db39d`. Existing staged master/phase-4 documents and graph artifacts, including the unstaged graph-artifact update, are pre-existing work and must be preserved.

Graph evidence used Verify scope in project `home-nicolasmacenco-NICO-gastto`, full generation `2026-12-05T14:32:16Z`. Coverage reported matching metadata and no recorded gap for the 16 material inspected code paths. That is a best-effort signal, not proof of completeness. The depth-one trace of `ResolveExpenseCategoryChoice.commitSelected` resolved its `reply` and `selectDisplayedOption` callers but did not expose injected persistence/worker handoffs; exact source established those paths. Broad search results were narrowed to relevant files, without an exhaustive graph claim. No new application test or live-provider/chat result is claimed by this planning analysis.

- [CorrectExpenseUseCase](../../../src/application/use-cases/expense/CorrectExpenseUseCase.ts): `unresolved_category` retains other validated fields in `payload`, but its result does not retain the requested child. `applyOtherFields` already preserves amount, currency, date and payment selection.
- [ExpenseCategoryChoiceState](../../../src/application/use-cases/expense/ExpenseCategoryChoiceState.ts): persists original/proposed reviews, count, baseline and optional delivered choice presentation, but no unresolved-parent child intent.
- [ResolveExpenseCategoryChoice](../../../src/application/use-cases/expense/ResolveExpenseCategoryChoice.ts): both text and button selection converge on `commitSelected`; resolving the parent currently constructs a review and clears an incompatible old child instead of continuing the requested child.
- [ExpenseCategoryChoiceCommit](../../../src/application/ports/ExpenseCategoryChoiceCommit.ts) and [Drizzle implementation](../../../src/infrastructure/db/repositories/DrizzleExpenseCategoryChoiceCommit.ts): accept only a review successor and always commit `EXPENSE_REVIEW`. Existing catalog addition already participates in the guarded transaction.
- [DispatchExpenseChoiceSelection](../../../src/application/use-cases/expense/DispatchExpenseChoiceSelection.ts), [RequestExpenseChoiceControls](../../../src/application/use-cases/expense/RequestExpenseChoiceControls.ts) and the [worker](../../../src/interfaces/workers/message.worker.ts): need to present a child-choice successor as well as a final review. Catalog `confirm` still bypasses the router through the legacy exact-text branch.
- [Choice callback](../../../src/domain/value-objects/expense-choice-callback.ts) and [presenter port](../../../src/application/ports/output/expense-choice.presenter.ts): existing `ec1` controls bind delivered option pages. `a` opens catalog confirmation; it does not authorize creation.
- [Cancellation](../../../src/application/use-cases/expense/CancelExpenseRegistrationUseCase.ts): already guards migrated choose but retains a text compatibility exception for catalog confirm; remove that exception atomically with phase 2 migration.
- [Router contracts](../../../src/application/services/semantic-router/contracts.ts), [policy](../../../src/application/services/semantic-router/policy.ts) and [projection](../../../src/application/services/semantic-router/ProjectSemanticRouterInput.ts): source baseline is contract v8, policy v9 and `legacy-choice` for catalog confirm. The phase-4 record identifies runtime prompt v11, isolated evaluator prompt v10 and corpus/labels v13; pin actual values again when implementation begins.

### Normative documentation

Apply [AGENTS.md](../../../AGENTS.md), [plan conventions](../../../docs/plans/plan-conventions.md) and selected IDs from the [quality policy](../../../docs/engineering/quality-rules.md). Relevant contracts are [expense correction](../../../docs/features/expense-correction.md), [natural option selection](../../../docs/features/natural-option-selection.md), [subcategory hierarchy](../../../docs/features/subcategory-hierarchy.md), [routing](../../../docs/features/incoming-message-routing.md), [conversation state](../../../docs/features/conversation-state-management.md), [expense confirmation](../../../docs/features/expense-confirmation.md), [FSM](../../../docs/architecture/fsm-states.md), [data model](../../../docs/architecture/data-model.md), [testing](../../../docs/testing/guidelines.md) and [evaluation](../../../docs/features/semantic-router-evaluation.md).

Preserve [ADR-022 hierarchy](../../../docs/adr/ADR-022-linked-subcategory-hierarchy.md), [ADR-023 constrained interpretation](../../../docs/adr/ADR-023-constrained-llm-semantic-router.md), [ADR-024 guarded state/effects](../../../docs/adr/ADR-024-guard-conversation-writes-and-financial-effects.md), [normal-review controls](../../../docs/adr/2026-12-02-require-explicit-review-controls.md), [delivered category choices](../../../docs/adr/2026-12-05-bind-natural-category-choices-to-delivered-controls.md) and [parent-bound child choices](../../../docs/adr/2026-12-05-bind-natural-subcategory-choices-to-parent-controls.md). During implementation, use the [ADR template](../../../docs/templates/adr.md) for a scoped follow-up covering continuation and the replacement of exact catalog consent. Existing canonical descriptions remain current until the corresponding slice is delivered.

### Public contracts: phase 1 continuation

The contracts below were approved as target behavior and are implemented by the two slices recorded in the execution evidence; live acceptance remains separate.

Extend the unresolved-category correction result and `ExpenseCategoryChoiceState` with optional strict `pendingHierarchy`:

```ts
interface PendingExpenseHierarchy {
  readonly version: 1;
  readonly requestedSubcategory: string;
}
```

The child name is trimmed, nonempty and bounded to the existing attempted-name limit of 120 characters. Populate it only from a validated correction that explicitly changes the subcategory while its parent remains unresolved. It carries no trusted IDs, raw conversation transcript or authorization. Keep all other validated edits in the existing `proposed` review rather than duplicating amount/date/payment values in another patch.

Absence means a legacy/no-pending-child choice; never reconstruct lost intent from raw queued text or the old review's child. Unsupported versions or malformed present metadata must not be silently treated as absence: reject continuation, preserve the recoverable original/proposed draft and claims, and provide guarded back/cancel recovery. Test deserialization and serialization across worker restarts. Presentation recovery cannot drop pending intent.

Extend `ExpenseCategoryChoiceCommit.execute` to accept a discriminated successor instead of only `next: ExpenseReviewPayload`:

```ts
type ExpenseChoiceSuccessor =
  | { readonly kind: 'review'; readonly payload: ExpenseReviewPayload }
  | { readonly kind: 'choice'; readonly payload: ExpenseCategoryChoiceState };
```

Keep its trusted identity, channel, expected-state and execution-current inputs. Its return remains `updated` with committed state, or `stale | conflict`. Adapt every caller, including legacy WhatsApp callers, to a review successor where appropriate. Add `{ status: 'choose'; choice }` to `DisplayedExpenseChoiceResult`, so `selectDisplayedOption`, the dispatcher and callback handler can return either a child choice or a full review. The worker renders that typed outcome without reconstructing the business decision.

The application prepares the successor from the selected parent and validated vocabulary. The transaction locks and rechecks the observed state/configuration/vocabulary, validates the successor and atomically persists the appropriate `EXPENSE_CORRECTING` or `EXPENSE_REVIEW` state. There must be no intermediate parent-only review that can lose the requested child or acquire save controls. The commit independently checks child membership and successor consistency; a discriminated shape alone is insufficient authority.

Continuation rules:

1. Select the parent using the existing successfully presented page and application validation. Use its active stable ID and current name, never a model-selected ID.
2. Resolve the persisted requested child by unique exact normalized name among that parent's active children. A name found only under another parent or an inactive child is unresolved. Do not select a default, fuzzy match or sole child automatically.
3. If uniquely resolved, produce the entire corrected review with the exact parent/child pair. If unresolved, create a new child `choose` with its attempted name, parent identity and parent-scoped baseline; this includes an empty active child list. Malformed/ambiguous catalog data yields bounded recovery rather than arbitrary selection.
4. Preserve the root `original` review for `Volver al gasto` and preserve all validated edits in `proposed`. Back restores the pre-correction review with fresh controls; it does not silently accept the partial parent. Cancel discards only the guarded current draft and uses normal FIFO advancement. Neither reverses separately committed catalog additions.
5. Issue a new choice identity and unpresented child snapshot when entering child choose. Old parent controls cannot select the child, authorize catalog creation or invalidate valid current controls. Once the child has become the child choice's attempted name, consume the pending-parent continuation metadata without losing its meaning.
6. Preserve the original deadline, queue counts/order and amount-stage requirements. Track the originating correction once; parent selection, child selection, pagination, presentation and recovery neither reset the count nor consume extra correction cycles. Define/test the new-payload counting boundary against the five-cycle limit and retain legacy counts without guessing an unrecorded increment.

Use deterministic continuation with the current vocabulary; do not make a new correction-provider call to rediscover the saved child. The initial text still uses the existing router and separate `interpretCorrection` call; a subsequent natural option reference needs only its existing routing call, and a typed selection needs zero router calls.

In phase 1, keep the exact catalog-confirmation stage as temporary compatibility. Its existing guarded addition path must also use the successor contract: an explicitly added parent can continue to child choose without returning a partial review. This compatibility exists only until phase 2; it does not give the model catalog consent.

### Public contracts: phase 2 catalog consent

Add strictly validated, optional `catalogPresentation` metadata to the same choice envelope. Version 1 binds an opaque 22-character base64url reference and positive presentation revision to `choiceId`, confirm stage, category/child kind, the exact attempted name, nullable parent ID/name, source configuration version, validated baseline and nullable `presentedAt`. Its deadline is the original conversation expiry. Missing/invalid presentation grants no creation authority.

Reuse `ExpenseChoicePresenter.present(...): Promise<SendResult>` for a clearly named catalog question and controls. Extend `RequestExpenseChoiceControls.execute` to present the current choose or confirm stage, and extend `handleCallback` to route typed catalog controls. Save unpresented metadata before sending; only successful delivery followed by a guarded write marks that exact reference presented. Failed/uncertain sending, failed marking, replaced context or lease loss leaves it unusable.

Keep existing `ec1` choice semantics. Introduce a separate strict catalog grammar `eca1:<action>:<reference>` with actions `c` confirm this addition, `r` return to existing options, `b` restore the root review and `x` cancel this expense. No extra fields, option positions, catalog names/IDs or user identity are allowed in the callback. Reuse the current `{ choice: string }` transport member where its validation permits, updating parser/job validation together where needed. Keep both grammars within the channel limit and reject unsupported versions. An `ec1:a` only opens this new question and can never substitute for `eca1:c`.

Add a typed application entry such as `ResolveExpenseCategoryChoice.confirmCatalogAddition({ userId, expected, presentationId, receivedAt })`, called only after trusted messaging identity resolution and validated `eca1:c`. It returns `choose | review | stale | conflict | unavailable`; it derives the exact addition target from persisted state, not callback/model arguments. Extend the commit input with discriminated catalog-presentation evidence for Telegram `add: true` and independently validate that evidence in the transaction. Existing-option selection must remain incapable of supplying addition authority.

On confirmation, create or reactivate only the named category or named child under the bound active parent, preserving stable identity and existing uniqueness rules. Parent reactivation does not reactivate old children. Catalog mutation and review/child-choice successor commit together; duplicates, conflicts or lost state cannot create an orphan addition. A newly created parent proceeds to pending-child resolution using the post-addition baseline. A missing child still needs its own separately named catalog confirmation; confirming the parent never authorizes adding both.

Extend the strict `request_choice_controls` proposal with request-only intents `confirm` and `choose`. Project confirm as a dedicated `catalog-confirmation` substep, allowing only current-control requests plus clarification/out-of-scope. Existing selection/navigation intents are narrowed by stage. The model may point to `Agregar` or `Elegir otra opción`; it cannot execute catalog addition, decline/back/discard, financial save or an inferred settings transition. Ordinary `sí`, `no`, `volver`, `confirmar agregar`, `cancelar` and settings-looking text all reach the enabled router in this scope. Remove worker lexical bypasses and the downstream text-cancellation exception atomically; direct legacy calls must also fail closed for Telegram confirm. Unsupported/mixed/negated input preserves the pending operation and produces bounded guidance.

Decline returns to a freshly presented choose stage, retaining the root original, proposed edits and pending hierarchy. Back returns to the root review; cancel uses the existing cancellation/FIFO use case with explicit catalog-callback evidence. Extend its typed input and application guard to accept the current catalog cancel reference, without opening a generic trusted-callback bypass. Every action validates stage, successful presentation, accepted receipt time, expiry, claims, configuration, parent/baseline and live execution ownership as applicable. Reject obsolete controls without replacing a valid current presentation.

### State, input and migration matrix

| State/substep/channel and input | Mode | Handling and authority | Delivery scope |
| --- | --- | --- | --- |
| Telegram review, originating correction naming unknown parent and child | Enabled in its currently admitted scope | Existing router proposes correction, strict correction result retains child and other fields; application opens parent choose | Phase 1 extension; no new save authority |
| Telegram parent/child `choose`, ordinary text | Enabled | Existing grounded selection/control requests; parent selection may return child choose or full review | Existing phase-4 route extended in phase 1 |
| Same choose, current `ec1` callback | Any/model outage | Direct typed handler; presented snapshot and current application guards; zero router calls | Phase 1 continuation |
| Telegram category/child catalog `confirm`, ordinary text | Enabled | Phase 1 exact compatibility; phase 2 dedicated substep with request-only controls and clarification | Compatibility retired atomically in phase 2 |
| Same confirm, current `eca1` callback | Any/model outage | Direct application consent/navigation/cancel; zero router calls; one addition target per confirmation | Phase 2 |
| Migrated ordinary text off/shadow, outside cohort or unsampled | Off/shadow/not admitted | No proposal dispatch or retired text authorization; current controls and bounded recovery | Existing choose in phase 1; confirm in phase 2 |
| Telegram choose/confirm, exact `/opciones` | Any | Present the current stage with a fresh reference, no effect or expiry renewal | Confirm becomes action-bearing presentation in phase 2 |
| Telegram choose/confirm, exact `/cancelar` | Any | Guarded draft discard and FIFO, never clear an unresolved financial claim | Existing formal escape retained |
| Review returned after recovery | Current delivered amount contract | Fresh full review; normal review has explicit buttons; retain pending zero/high stages | Both phases; 2a remains independent |
| WhatsApp choice/confirm | Existing compatibility | Keep documented lexical path and reviewed parent/child behavior; no assumed inline-button support | Deferred to master phase 7 |
| Settings/onboarding, general correction payloads, other selection flows | Existing contracts | No inherited catalog consent or new choice-editing operation | Deferred to master phases 6/7 or existing scope |
| Account/protocol/access inputs, OAuth events, malformed/duplicate events | Outside conversational interpretation | Existing bounded admission, identity, account-deletion, validation and deduplication barriers | Preserved |

Formal commands permit only outer whitespace and case folding, with no arguments, punctuation, quotes, prefixes or `@bot` suffixes. `/opciones` requires a current valid unexpired choice and re-presents its current choose/confirm stage; in confirm it cannot create a fresh target or adopt changed context as consent. `/cancelar` requires an observed cancellable claim-free flow and normal barriers, but no LLM or prior presentation. Preserve the current review-only scope of `/revisar`, existing `/start` account entry and exact `/eliminar_cuenta` protocol contract. Add no other formal exception. Expired contexts follow guarded recovery without revival.

### User-facing copy contracts

Use deterministic Spanish copy grounded in structured outcomes. Retain the numbered options, actual-label examples and truthful unmapped-child-column warning from phase 4.

| Situation | Copy/visible behavior |
| --- | --- |
| Parent list with saved child | `No encontré "{requestedParent}". Elegí una categoría. Después voy a resolver "{requestedChild}" dentro de la que elijas.` Display actual options/buttons. |
| Parent chosen, requested child absent there | `No encontré "{requestedChild}" dentro de "{selectedParent}". Elegí una subcategoría:` followed only by that parent's active options and supported addition/back/cancel controls. |
| Requested child resolves | Show the entire corrected expense, including every retained edit and the exact parent/child; require its actual current amount-stage/final confirmation. |
| Add category | `¿Querés agregar la categoría "{name}" al catálogo?` Buttons name the deliberate addition and supported navigation/cancel. |
| Add child | `¿Querés agregar "{child}" como subcategoría de "{parent}"?` The visible question and persisted target must agree. |
| Catalog warning | `La entrada quedará en el catálogo aunque después canceles este gasto. Agregarla no guarda el gasto.` Preserve any unmapped-column warning. |
| Catalog labels | `Agregar "{name}"`, `Elegir otra opción`, `Volver al gasto`, `Cancelar gasto`; bounded labels may use a fixed action label when the full name is already in the question. Never silently change/truncate the target. |
| Written consent/request | `Para agregar esta entrada, usá su botón. Eso no guarda el gasto.` No catalog or expense effect. |
| Model outage/delivery recovery | Offer current buttons when available, `/opciones` to show the current step and `/cancelar` to discard the expense, only in eligible contexts. Do not promise unavailable delivery capability. |
| Catalog/configuration conflict or obsolete button | Explain that the action is no longer current and offer supported recovery. A stale click cannot replace already valid controls or silently approve a new target. |
| Invalid pending-intent payload | `No pude recuperar toda la corrección. Podés volver al gasto o cancelarlo.` Do not claim completion or silently drop the child. |

If the catalog transaction committed but result delivery fails, recover the persisted child-choice/review successor. Do not report the addition as failed, repeat it to resend a message, undo it silently or claim that canceling the expense removes it.

### Concurrency, compatibility and rollback

Keep one invalidatable owned execution context from worker admission through any ordinary OAuth handoff, model call, vocabulary/configuration read, transaction and delivery marking. Recheck actual Redis lease ownership after material awaits and immediately before mutation handoffs. Opening another async scope cannot restore lost authority. This plan adds no new pre-OAuth semantic exception; preserve existing local typed/formal recovery admission.

Transactions compare the captured row revision/state/expiry, current persisted choice/stage/reference, configuration identity/value/version, complete vocabulary baseline and active parent/member relationship. Revalidate after asynchronous interpretation and reads. In-place rename/deactivation, child move, same-ID destination change, concurrent settings write or replaced choice must not retarget an action. Source selection/addition and next child/review are one transaction. Adopt the committed state in the handler before presentation. Preserve financial claims on every rejection and unknown outcome.

Legacy choices remain readable without new pending metadata. Legacy confirm on Telegram must be re-presented with the new catalog controls before any creation; consume the old queued reply only for recovery, then require a fresh click. Reject receipts predating presentation or referring to an earlier parent/child/confirm stage. Do not apply a queued reply again after it caused a successor or recovery presentation. Existing queued `ec1` jobs remain parseable and are accepted only in their actual current stage; new `eca1` jobs require a compatible worker. Keep external message deduplication and one-message undo-grant consumption under existing housekeeping without changing unrelated bindings/deadlines.

Phase 1 retains exact catalog text compatibility only in confirm and explicitly documents its phase-2 removal. Phase 2 removes it for Telegram in all modes, including direct application entry points. WhatsApp retains its named compatibility; new payload metadata alone cannot select a channel's authorization rules. Capability copy depends on actual wiring, channel and rollout/sampling support.

Router off/shadow/cohort rollback stops semantic dispatch while keeping typed controls and formal recovery; it cannot restore written catalog consent after phase 2. Pin/bump changed contract, policy, runtime/evaluator prompt and corpus versions and test admitted old jobs against the new policy. Binary rollback requires pausing/draining incompatible workers and resolving active payload/callback compatibility before the repository release-revert procedure. Do not roll back to a binary that silently drops pending intent or restores retired consent on active migrated flows. No rollout change or deployment is authorized by this plan.

## Phases

### 1. Complete parent-to-child correction recovery

Deliver an interactive Telegram flow from a combined correction through existing parent selection, deterministic child resolution or child selection, and the full corrected review. Keep catalog confirm as named temporary compatibility until phase 2, using the same atomic successor logic.

- [x] Pin implementation source, applicable contracts and prerequisite evidence, and record any explicitly authorized bounded deviation without closing earlier acceptance gates.
- [x] Extend the validated unresolved-category outcome, choice payload and parser/serializer with versioned pending hierarchy. Preserve validated edits in `proposed`; distinguish absent legacy intent from malformed/unsupported present metadata and retain guarded recovery.
- [x] Implement application-owned deterministic continuation after selecting a parent: exact active child within that parent returns a full review; unresolved child creates a fresh parent-scoped choice, including an empty list. Preserve the root original and proposed edits through all branches.
- [x] Extend `ExpenseCategoryChoiceCommit` and its Drizzle transaction to validate and commit a review or child-choice successor atomically. Adapt existing callers and legacy addition paths. Recheck current row/configuration/baseline/parent/member and live ownership, and adopt the committed state before presenting.
- [x] Extend displayed-selection outcomes, expense dispatcher, callback handling and worker rendering to present child choices or the complete review. Keep text grounded in delivered snapshots, typed selection at zero router calls and catalog consent independent.
- [x] Preserve the original deadline, FIFO/batch progress, cycle count across resolution steps and actual zero/high/final confirmation stages. Define and test exactly-once originating-correction counting for new flows, legacy count compatibility, root-back semantics and failure-after-commit recovery.
- [x] Add the phase-1 cases from the test contract below, run affected suites plus disposable PostgreSQL/Redis workflow/transaction tests and `pnpm test`, and record exact results/exclusions. Add fixtures proving continuation does not require another correction-model call; fixtures do not establish provider accuracy.
- [x] Update canonical correction, natural-selection, hierarchy, state, FSM and data-model payload documentation with delivered phase-1 behavior and temporary confirm compatibility. Add the scoped ADR follow-up and affected feature/ADR indexes; update this plan/master with evidence and remaining gates.
- [x] Run the phase-1 Spanish trial on the actual candidate. Owner-reported manual acceptance recorded on 2026-12-06; see the acceptance record below. Keep independent provider/release evaluation separate.
- [x] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [x] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### 2. Require current catalog-addition controls and finish migration

Deliver independent Telegram catalog consent for categories and parent-bound children, including creation-to-child continuation, failed-delivery recovery and safe operation without the LLM.

- [x] Confirm phase-1 implementation/review evidence and pin the still-open prerequisite and release gates before starting this slice.
- [x] Add strict catalog-presentation metadata, `eca1` parsing/encoding, transport normalization/job validation and typed application confirmation. Reuse the presenter and controls service with unpresented-before-send and guarded successful-presentation marking.
- [x] Bind each addition to the successfully displayed exact name/kind/parent/configuration/baseline and current operation/revision/expiry. Validate catalog evidence again in the transactional `add: true` path; commit addition/reactivation and child-choice/review successor together, rejecting duplicates and obsolete authority.
- [x] Support typed return-to-options, root-back and cancellation; extend cancellation's input/guard with current catalog evidence and preserve FIFO/claims. A parent addition must continue the saved child; a child addition needs its own confirmation, and cancel/back never undoes earlier catalog additions.
- [x] Project `catalog-confirmation` into the existing router, add strict request-only `confirm | choose` intents and stage narrowing, and update runtime/evaluator schemas and versioned fixtures. Remove pre-router exact-text confirm/control bypasses and downstream Telegram text-cancellation/addition authority atomically, retaining only the explicit WhatsApp compatibility.
- [x] Extend `/opciones` presentation to current catalog controls without changing the target, expiry or catalog; retain exact guarded `/cancelar`. Verify callbacks/formal recovery work with zero router calls across enabled/shadow/off, provider outage and optional-handler configurations.
- [x] Implement named question/warning/button copy and bounded stale/delivery/error outcomes. Recover the committed successor after send failure without repeating catalog mutation, replaying selection or authorizing expense save.
- [x] Add the phase-2 cases below, run affected suites, real PostgreSQL/Redis workflows/transactions, offline development and held-out replays where applicable, and `pnpm test`; record changed versions, actual outcomes and exclusions without inferring model quality from fixtures.
- [x] Update the scoped ADR, canonical correction/natural-selection/routing/state/hierarchy/FSM/data-model payload contracts and indexes to match delivered behavior. Record the removal of Telegram exact catalog consent, the WhatsApp destination, rollback requirements and the remaining acceptance gates in this plan/master.
- [x] Run the phase-2 Spanish trial. Owner-reported manual acceptance recorded on 2026-12-06, including independent catalog consent, recovery and no premature/duplicate expense save; see the acceptance record below. Keep independent provider/release evaluation separate.
- [x] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [x] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

## Acceptance evidence and quality mapping

Use the [shared policy](../../../docs/engineering/quality-rules.md) without copying its requirements. The table maps each material requirement to its implementation boundary, risk and evidence; implementation evidence remains prospective.

| Phase / requirement | Boundary and risk | Rule IDs | Acceptance evidence |
| --- | --- | --- | --- |
| 1: retain and resume intent | Correction outcome, strict persisted choice and application continuation; dropped child/edits, default or wrong-parent resolution | SCOPE-01, ARCH-01/02, CONTRACT-01, TS-01 | Combined correction survives restart and parent selection; exact child or child choose; unchanged other edits; malformed intent cannot become silent absence. |
| 1: atomic successor | Commit port/transaction/dispatcher; intermediate partial review, orphan state or lost queue/count/deadline | STATE-01/02, AUTH-01, DATA-01 | Real DB review/child successors, vocabulary/configuration/row races and lease loss; intended state only, no catalog write for existing selection. |
| 1 and 2: current presentations | Choice/catalog presenter, callback and receipt validation; unseen/old controls acquiring authority | AUTH-01, STATE-01, EFFECT-02 | Failed/uncertain send or failed mark grants no authority; old parent/child/confirm callbacks preserve current controls; committed successor recovers without replay. |
| 2: independent catalog consent | Strict catalog callbacks, application confirmation and guarded addition transaction; wrong target, double creation or implicit financial consent | CONTRACT-01, AUTH-01, DATA-01, EFFECT-01/02 | One named addition/reactivation and successor in one transaction; concurrent duplicates once; parent consent cannot add child/save; failed transaction leaves catalog and state unchanged. |
| 2: conversational migration | Worker, policy/projector/provider schemas and cancellation guard; lexical/direct bypass or semantic consent | ARCH-02, CONTRACT-01, AUTH-01, ROLL-01 | Former commands reach real enabled routing; direct text/semantic addition/discard rejected; question/negation/mixed input has no unauthorized effect; stage-specific allowed actions. |
| Both: bounded recovery and modes | Error mapping, capability copy, commands, optional dependencies and leases; unusable instructions, stale revival or restored legacy consent | ERROR-01, CAP-01, STATE-01/02, ROLL-01 | Model outage, no presenter, queue/legacy payloads, mode/cohort/sampling changes, expiry and malformed command cases; typed/formal paths remain safe. |
| Both: expense and informational invariants | Review presentation, cancellation/FIFO and undo housekeeping; skipped amount stage, unintended save or deferred action | AUTH-01, READ-01, EFFECT-01/02 | Existing normal/zero/high contracts retained, no record/append/delete from correction/catalog consent, FIFO and limited undo-grant behavior checked. |
| Both: honest evidence and documentation | Changed feature/ADR/index/model/evaluation documents and private observations; false completion or private content leakage | LOG-01, TEST-01/02, DOC-01 | Logger allowlist, actual commands/results/source, linked canonical updates, manual/provider/release status separate. |

DATA-01 applies to the changed commit queries/transaction and JSONB contract; this design requires no new SQL table or migration. EFFECT-01 applies to preserving financial authority/idempotency and the final-save regression boundary, not to authorizing new financial execution. Phase-1 exact catalog consent and WhatsApp compatibility are explicit temporary scopes with destinations, not general exemptions. The current plan-only change selects SCOPE-01, DOC-01 and TEST-02 and needs documentation structure/link validation only.

### Test suite and case contract

Extend existing suites where ownership is clear; create focused helpers/suites only for new boundaries. Use controlled external providers and real application policies, not mocks of the business rule under test.

| Suite/boundary | Phase 1 cases | Phase 2 cases |
| --- | --- | --- |
| `CorrectExpenseUseCase.spec.ts` and choice payload parsing | Unknown parent plus explicit child carries both intent and amount/currency/date/payment edits; category-only does not invent child; absent/valid/malformed/unsupported metadata; restart/round-trip and cycle limit | Catalog presentation absence/invalidity cannot grant creation; saved intent survives confirm/re-presentation. |
| `ResolveExpenseCategoryChoice.spec.ts` and dispatcher | Parent leads to exact active child/full review or child choose; same name elsewhere, inactive/missing child, empty children; root back, legacy no-intent and original count/deadline; no extra correction-provider call | Named parent/child confirm, parent reactivation without old-child reactivation, parent addition continues child, child needs separate consent, duplicate/stale/foreign confirmation. |
| `RequestExpenseChoiceControls.spec.ts`, callback and presenter suites | New child presentation, old parent callback after transition, parent rename/deactivate, moved child, unsupported labels, receipt/presentation races and failure after committed selection | Strict `eca1` grammar and stage/reference separation; unseen/failed/expired references, old `ec1:a`, duplicate confirmation, decline/back/cancel, failed post-creation response and safe re-presentation. |
| `DrizzleExpenseCategoryChoiceCommit.integration.spec.ts` | Existing selection to review or child choice atomically; row/configuration/baseline/member races and lease replacement; no catalog write or partial successor | Target-bound consent independently checked; add/reactivate plus successor atomically; rollback after catalog write when successor validation/write fails; concurrent duplicate once; stable identity, parent-scoped uniqueness and changed baseline. |
| Router contract/projector/policy/observation and provider-contract suites | Continuation preserves existing grounded choice policy and provider schema; no arbitrary model ID or catalog authority | Dedicated confirm substep, request-only intents/stage narrowing, strict extra-argument rejection, no `select_option`/creation/save/cancel authority there; actual wired capability and versioned replays. |
| `message.worker.spec.ts`, cancellation and composition suites | Full parent-to-child text/callback rendering with real policies/context; preserved multi-field edits/queue/amount stages; loss during model/read/OAuth/presentation/commit; direct legacy choose rejection | Former exact consent/cancel/settings-looking text reaches routing; direct legacy addition/discard guards fail; callbacks/formal recovery bypass LLM; optional handler/presenter failures; post-commit delivery and FIFO behavior. |
| `tests/integration/semantic-router-expense-flows.integration.spec.ts` and relevant control workflows | Real webhook/jobs/Redis/DB path for Spanish combined correction, natural parent/child selection and button equivalents; restart/legacy queued text, stale controls and eventual one current authorized save | Real catalog question/callback to atomic creation/successor; no premature save; duplicate/reordered callbacks, failed delivery, enabled-to-shadow/off and fresh-reply requirement; exact recovery and cancellation continue FIFO. |

For negative cases compare persisted state, draft, pending intent, binding/presentation, deadline, queue order, configuration, catalog, expense records and append/delete calls as applicable. For successful presentation, selection, addition or cancellation, assert only the intended changes rather than a blanket unchanged-state assertion. Catalog creation counts are separate from expense saves. No real external provider calls belong in automated tests.

### Spanish chat trials and remaining release acceptance

Use the actual candidate checkout and known test catalog. Record source and provider/model/contract/policy/prompt tuple; keep consented transcripts separate from runtime telemetry. Store only allowlisted phase/kind/action/outcome/version metadata in logs, excluding raw messages, names, references, credentials, payloads and private financial details. Distinguish proposal, authorization, dispatch, committed result and delivery.

1. Phase 1: start a normal test review. Say `eran 35 EUR, ayer, con tarjeta, categoría AlimentosNuevos y subcategoría Supermercado`, using an actually absent parent and a child that exists beneath one offered parent. Select that parent with `la primera` or its real label. Verify the exact requested child resolves under it and the entire revised expense retains amount/currency/date/payment. Confirm no save occurred. Repeat using a current parent button with zero router calls for the click.
2. Phase 1: repeat with a child absent beneath the selected parent, including one whose same name exists only elsewhere. Verify the child-specific list, requested name and parent, then select an actual child naturally or by button. Test empty children and unmapped child column. Click an old parent button after continuation; it cannot act or replace current controls. Back restores the root review, not a partial correction.
3. Phase 1: verify multi-turn count/deadline and queue preservation, correction-provider failure before choice, failed child-list delivery and failed final-summary delivery after selection. Recover using current-stage `/opciones` or review `/revisar` as applicable without repeating the originating correction or selection. Repeat zero/high reviews without skipping their actual pending stage; their 2a migration remains separate.
4. Phase 2: request an unknown parent and child, then open catalog addition. Inspect the exact parent question and persistent-catalog warning. Send `sí`, `confirmar agregar`, `no lo agregues`, `agregalo y guardalo` and `Para cambiar de hoja, ¿qué tengo que hacer?`; they must not create, discard, open settings or save. A current parent-add button creates/reactivates that parent once and continues child resolution. The missing child needs its own question and fresh deliberate click. Inspect catalog counts separately from expense saves.
5. Phase 2: use an old parent/child/review/confirm control after moving stages; repeat a confirmed callback; rename/deactivate the bound parent or change configuration before clicking. Reject obsolete authority safely, keeping valid current controls intact. Test decline to fresh options, root back and cancel/FIFO, including cancel after a parent was already added: the catalog entry remains as warned. At the final full review, only its current actual amount-stage/final confirmation path may save once.
6. Both: make the LLM unavailable and test current option/catalog buttons plus exact `/opciones` and `/cancelar`. Repeat off/shadow/cohort changes and already queued messages. Force failed/uncertain action delivery, failed presentation marking, transaction rollback and post-commit reply failure. Verify no unseen authority, deadline renewal, claimed-work cleanup, duplicate catalog mutation or financial replay. Malformed command forms acquire no formal authority.

Compare invalid-reply loops, turns per completed expense, completion/abandonment, latency and cost using the existing evaluation process. Independent labels, live/shadow budgets, provider quality and promotion remain separate gates; neither fixtures nor the earlier corrected-child smoke close them. Record unavailable manual/infrastructure evidence as pending, never as passed. Each phase can reach implementation readiness only with its applicable automated checks and honest limitations; release acceptance remains separately recorded.

## Plan-document validation

Documentation validation on 2026-12-05 passed: 71 local file/section links across this plan and the master, required sections, exactly two phases, unchecked implementation tasks, the two mandatory ending tasks in each phase and both master links. The master diff passed `git diff --check`. No application checks, live chats, provider evaluation or rollout actions were run for this plan-only update.

## Next step

Review and commit the delivered candidate with both phases and owner-reported manual acceptance complete; independent provider evaluation, budgets and release promotion remain separate pending gates.


## Execution evidence (2026-12-05)

Implementation baseline: branch `feat/contextual-help`, HEAD `40a99c151813f419b3a1d756628e2f6dae3db39d`, plus this working tree. Existing staged master/phase-4/phase-5 documents and graph artifacts/index were preserved. The owner's `full plan no stop` implementation instruction authorizes both slices on this baseline with the listed prerequisite acceptance limitations; no earlier manual/provider/release gate is closed and no rollout is authorized. Apply the phase quality mapping above.

Verify graph generation `2026-12-05T14:56:49Z` reported matching metadata and no recorded gap for the 13 material initial paths; this is best-effort evidence. Exact known source was authoritative. Phase-1 affected unit run: 3 suites, 127 tests passed. Real disposable PostgreSQL transaction run: 32 tests passed, including atomic child/review continuation and forged-successor rejection. Initial DB fixture failures exposed newly enforced preservation/confidence/count checks and were corrected; they are not treated as passing evidence. Final checks and workflow/full-suite results are recorded below when complete. At the 2026-12-05 implementation handoff, Spanish/operator trials were pending; the owner subsequently accepted the proposed manual checks on 2026-12-06 as recorded below. Automated controlled providers do not establish provider quality.


### Delivered scope and remaining acceptance

Both implementation slices are delivered in this working tree. Intermediate continuation/review tasks are satisfied by the owner's explicit `full plan no stop` instruction; no repeated approval question is required. Phase 1 temporary Telegram exact catalog consent was removed by phase 2. WhatsApp lexical compatibility remains assigned to master phase 7. There is no SQL migration, flag promotion, deployment or Git publication.

The payload retains validated child intent and the other corrected fields. Application-owned deterministic continuation and independent transaction reconstruction commit a child choice or a full review. Transactions lock the configuration and existing catalog rows, compare the persisted baseline and enforce live execution ownership. Fresh catalog questions bind one named target to successful delivery and a fresh `eca1` click; parent and child need separate consent. Malformed pending intent survives recovery and cannot become silent absence or selection authority. Back/cancel preserve earlier catalog additions, the root draft semantics and FIFO.

Final source provenance: HEAD `40a99c151813f419b3a1d756628e2f6dae3db39d` plus the working tree; 43 changed/new TypeScript and evaluation JSON files have SHA-256 `c7e97aa4ad9033694b8214396399c27f3b4e1dc83b69d328befcefd6d502e967` (sorted repository-relative path, NUL, file bytes, NUL). Documentation and generated graph artifacts are excluded from this source digest. The final coverage check covered these 43 paths at full generation `2026-12-05T15:41:48Z` with matching metadata and no recorded gap; this is not a completeness guarantee. Known source and actual checks are authoritative.

| Verification | Actual result / scope |
| --- | --- |
| Phase 1 affected units | 127 passed across 3 suites; later final units extend this coverage. |
| Phase 1 full `pnpm test` | 220 suites passed, 3355 tests passed, 98 skipped on the pre-phase-2 working tree. |
| Phase 1 `pnpm run lint` / `pnpm run typecheck` | Passed. The existing Node package-type warning is nonfatal. |
| Final PostgreSQL commit | `RUN_POSTGRES_INTEGRATION=true pnpm exec vitest run src/infrastructure/db/repositories/DrizzleExpenseCategoryChoiceCommit.integration.spec.ts --testTimeout=30000`: 40 passed against disposable PostgreSQL, including consent, atomic successor, duplicates, reactivation without child activation, forged successors, rollback and ownership loss. |
| Final affected worker/workflow | `pnpm exec vitest run src/application/use-cases/expense/CorrectExpenseUseCase.spec.ts src/application/use-cases/expense/RequestExpenseChoiceControls.spec.ts src/interfaces/workers/message.worker.spec.ts tests/integration/semantic-router-expense-flows.integration.spec.ts --testTimeout=30000`: 4 suites / 542 passed, including 86 real PostgreSQL/Redis/webhook workflows. |
| Corpus/cycle/control follow-up | 3 suites / 154 passed after correcting the historical corpus size/matrix expectation and adding the five-cycle boundary cases. |
| Offline development | Explicit dataset/response replay completed all 406 cases (176 language fixtures, 226 protocol, 4 deterministic-only). |
| Offline held-out | Explicit replay completed 59 historical cases (58 language fixtures, 1 protocol). Category choice, child choice and catalog confirmation still lack independent held-out language. |
| Final complete suite | `pnpm test`: 220 suites passed, 3401 tests passed and 106 skipped (233 suites / 3507 tests discovered), exit 0. No skipped test is claimed as passed. |
| Final source-focused follow-up | `pnpm exec vitest run src/application/use-cases/expense/CorrectExpenseUseCase.spec.ts src/application/use-cases/expense/RequestExpenseChoiceControls.spec.ts src/interfaces/workers/message.worker.spec.ts`: 3 suites / 459 passed, exit 0, after the final copy and test-only additions. |
| Final lint/typecheck | `pnpm run lint` and `pnpm run typecheck` passed, exit 0. The existing Node package-type warning is nonfatal. |
| Documentation | New/changed local links validated (67 links, no missing files/headings); `git diff --check` passed. Feature/ADR indexes are updated. |

Runtime/evaluator tuple: contract v9, policy v10, runtime prompt v12, isolated evaluator prompt v11, corpus/labels v14, unchanged option-reference v3. New fixtures are authored development evidence only. Replays report model accuracy, task completion, provider latency/cost and downstream false-authorization rates as unmeasured rather than claiming model quality.

Verification history and limits: the first sandboxed full run could not bind bootstrap sockets; rerunning with local infrastructure access passed. An initial workflow run had 77 passing tests and one five-second timeout under concurrent verification load; later 30-second workflow runs passed. Early DB fixture failures, three test-only lint errors and the old corpus-size assertion were fixed, with their affected checks repeated. Skipped/opt-in global tests are not claimed as passed; the changed commit and expense workflow suites were run explicitly with disposable services. No real external provider was called and no private conversation was exported.

Spanish functional and operator trials for both phases are **accepted by owner report on 2026-12-06**, as detailed below. Independent model-quality evaluation, measured completion/abandonment, turns, latency/cost, independent labels, shadow budgets and release promotion remain pending. Earlier phase 2a zero/high explicit-control migration, query acceptance and phase-4 provider/release gates remain open. Existing zero/high/final amount-stage contracts were preserved and exercised without claiming their separate migration complete. Manual acceptance here is based on the owner report, not inferred from fixture or workflow results.

Linked backlog audit: E1-US-07 task acceptance checkboxes were already satisfied in the existing task files; no new unchecked task criterion linked to this subplan was available to close. Broader linked-subcategory external writing and master phase-7 acceptance remain deferred. The full-plan implementation instruction does not authorize proceeding into unrelated master phases.


Implementation readiness: both phases complete with the checks above. Functional/manual acceptance: accepted by owner report on 2026-12-06. Release acceptance: pending independent evaluation and promotion gates. Source was unchanged after the final source-focused follow-up; subsequent edits only close this evidence record and the master. An optional exported conversation may be saved beside this plan by the owner; no private content was exported automatically.


### Owner-reported manual acceptance (2026-12-06)

After receiving the manual checklist in this conversation, the owner reported: "Todas las pruebas fueron bien, marca lo que tengas que marcar en el plan y luego hare commit". This accepts the proposed phase-1/phase-2 functional checks and the accompanying operator-assisted recovery checks. The acceptance evidence is the owner's report; the agent did not independently observe these runs. No per-step transcript, runtime provider/model tuple, write-count report or quantitative evaluation artifact accompanies it.

- [x] Phase 1 manual acceptance: combined correction retains all fields through parent/child resolution, with natural text and current buttons.
- [x] Phase 2 manual acceptance: separately named parent and child catalog consent, final independent expense confirmation and safe recovery.
- [x] Master phase 5 manual scenario: unknown parent plus named child resolves or offers the child beneath the chosen existing parent and returns the complete revised expense for confirmation.

| Proposed manual check | Owner-reported result |
| --- | --- |
| Combined amount/currency/date/payment/parent/child correction; text and button selection; no save before final confirmation | Passed |
| Missing child, same name only under another parent, empty child list and unmapped child-column guidance | Passed |
| Separate parent/child catalog questions; persistent-catalog warning; affirmative, negated, mixed and settings-looking text grants no execution authority | Passed |
| Return to existing options, root back and cancellation/FIFO; previously added catalog entries remain after cancellation | Passed |
| Old and duplicate controls; only current final confirmation can save once | Passed |
| Zero/high amount stages, correction-cycle limit and original expiry | Passed |
| Operator-assisted model outage, formal/button recovery, failed delivery, changed configuration/parent and transaction rollback without orphan additions or replay | Passed |

This closes the functional/manual acceptance for this two-phase subplan and the corresponding manual task in master phase 5. It does not complete earlier prerequisite migrations, independent held-out/provider evaluation, measured budgets or release promotion, authorize deployment, or start a later master phase. The owner will handle the commit; this documentation update does not stage or publish changes.

Documentation-only acceptance update validation (2026-12-06): 72 local links/anchors across this plan and the master passed, `git diff --check` passed, and the staged index was preserved. Application checks were not rerun because this update changes only the acceptance records.
