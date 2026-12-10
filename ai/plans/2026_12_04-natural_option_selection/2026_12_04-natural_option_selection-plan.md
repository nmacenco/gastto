# Natural option selection during expense correction

## Goal

Let Telegram users select a pending category or subcategory with natural references or inline buttons against the exact ordered options successfully presented to them. Replace the repeated `elegir Nombre` prompt with useful recovery while preserving application authorization, the pending expense and its independent final confirmation.

## Context

### Approved scope and prerequisites

On 2026-12-04 the user approved two implementation phases and the proposed contracts: categories first, then parent-scoped subcategories. This document derives [master phase 4](../2026_11_28-contextual_conversation_master/2026_11_28-contextual_conversation_master-plan.md#4-natural-option-selection) and follows its [product analysis and mandatory subplan requirements](../2026_11_28-contextual_conversation_master/conversational-tool-calling-analysis.md#requisitos-obligatorios-para-los-subplanes). Approval authorizes writing this plan; implementation requires a separate instruction.

The preceding [current-data query plan](../2026_12_01-current_data_queries/2026_12_01-current_data_queries-plan.md) records implemented queries and user-reported zero/normal review smoke acceptance. Idle/high-amount, failure/outage/rollback chat trials, full-suite verification and release acceptance remain open. The [explicit review controls plan](../2026_12_01-review_routing_and_explicit_controls/2026_12_01-review_routing_and_explicit_controls-plan.md) implements normal Telegram review; its zero/high-amount slice and complete acceptance remain pending. Planning this phase neither closes those gates nor repeats the earlier query prerequisite deviation as implicit permission. Before implementation, pin the accepted prerequisite source and evidence; resolve outstanding execution gates or obtain an explicit bounded deviation.

Deliver only pending `ExpenseCategoryChoice` selection and its presentation/recovery. Preserve the existing separate catalog-addition confirmation as a temporary compatibility scope. Carrying a requested child through an unresolved parent, migrating catalog-addition consent to typed controls and retaining other pending correction fields belong to [master phase 5](../2026_11_28-contextual_conversation_master/2026_11_28-contextual_conversation_master-plan.md#5-multi-turn-correction-recovery). Settings entry, broader onboarding changes, undo/retry migration and WhatsApp delivery belong to master phases 6/7. This plan adds no financial confirmation authority.

### Source baseline and evidence limits

Analysis used `/home/nicolasmacenco/NICO/gastto`, branch `feat/contextual-help`, commit `13ddd3aba8ddf792e172c3d6f2cde05e63040b97`. The graph project was `home-nicolasmacenco-NICO-gastto`, ready in full mode, with coverage generation `2026-12-04T19:45:53Z`. Coverage checks for the 16 material inspected code paths reported matching metadata and no recorded gap. This is a best-effort signal, not a completeness guarantee. Graph traces did not resolve the injected choice-use-case call; the exact worker source established that handoff. No exhaustive call-graph claim is made.

- [ResolveExpenseCategoryChoice](../../../src/application/use-cases/expense/ResolveExpenseCategoryChoice.ts) accepts `elegir <name>`, suggested-name `sí`, `agregar`, `confirmar agregar`, `no` and `volver`. It retains the existing review deadline and delegates final selection/catalog work to a guarded commit.
- [ExpenseCategoryChoiceState](../../../src/application/use-cases/expense/ExpenseCategoryChoiceState.ts) persists choice identity, stage, vocabulary baseline and original/proposed reviews, but has no successfully presented ordered selection snapshot.
- The [worker](../../../src/interfaces/workers/message.worker.ts) bypasses semantic routing for this payload, rejects its callbacks and repeats the same prompt after an invalid reply. The [copies](../../../src/application/copies/expense.copies.ts) show comma-separated active labels with the literal placeholder `elegir Nombre`.
- [ResolveOptionReference](../../../src/application/services/semantic-router/ResolveOptionReference.ts) already resolves bounded numbers, Spanish positions and exact normalized labels against matching snapshots for files/sheets. [DispatchOptionSelection](../../../src/application/use-cases/spreadsheet/DispatchOptionSelection.ts) owns the existing spreadsheet-specific handoff; retain that ownership.
- [Projection](../../../src/application/services/semantic-router/ProjectSemanticRouterInput.ts), [policy](../../../src/application/services/semantic-router/policy.ts), [capabilities](../../../src/application/services/semantic-router/option-capabilities.ts), [runtime selection](../../../src/application/services/semantic-router/runtime-policy.ts), [strict schemas](../../../src/application/services/semantic-router/contracts.ts) and [turn resolution](../../../src/application/services/semantic-router/ObserveSemanticRouting.ts) must distinguish this choice from ordinary expense correction and from catalog consent.
- [ExpenseCategoryChoiceCommit](../../../src/application/ports/ExpenseCategoryChoiceCommit.ts) and its [Drizzle implementation](../../../src/infrastructure/db/repositories/DrizzleExpenseCategoryChoiceCommit.ts) validate persisted choice/stage/revision, active owned configuration, full vocabulary baseline and parent identity inside a transaction. Reuse these checks for active existing-option selection with `add: false`.
- Reuse the [inline keyboard port](../../../src/application/ports/output/inline-keyboard.port.ts), [snapshot validator](../../../src/application/services/semantic-router/ValidateConversationSnapshot.ts), [state transition use case](../../../src/application/use-cases/conversation/TransitionConversationState.ts) and existing summary presentation. Compose dependencies in [bootstrap](../../../src/bootstrap/buildDependencies.ts) and [worker registration](../../../src/bootstrap/registerWorkers.ts).

Read the applicable [quality rules](../../../docs/engineering/quality-rules.md), [plan conventions](../../../docs/plans/plan-conventions.md), [architecture decisions](../../../docs/adr/adr.md), [ADR-023](../../../docs/adr/ADR-023-constrained-llm-semantic-router.md), [explicit-controls follow-up](../../../docs/adr/2026-12-02-require-explicit-review-controls.md), [ADR-022 hierarchy](../../../docs/adr/ADR-022-linked-subcategory-hierarchy.md), [expense correction](../../../docs/features/expense-correction.md), [review controls](../../../docs/features/review-action-controls.md), [incoming routing](../../../docs/features/incoming-message-routing.md), [state management](../../../docs/features/conversation-state-management.md), [data model](../../../docs/architecture/data-model.md), [evaluation](../../../docs/features/semantic-router-evaluation.md) and [testing guidance](../../../docs/testing/guidelines.md). Source and newer scoped contracts take precedence over stale broad descriptions; do not rewrite historical acceptance as newly observed behavior.

### Execution prerequisite check (2026-12-04)

The user invoked `execute-plan` for this document. The checked source is branch `feat/contextual-help`, commit `13ddd3aba8ddf792e172c3d6f2cde05e63040b97`, matching the planning baseline. Before this check, the index already contained graph artifacts, a master-plan update and this new plan; `artifact.json` also had an unstaged change. Preserve those edits and the index. This execution check changes only this plan in the working tree.

The implementation request authorizes phase 1 subject to this document's explicit prerequisite and phase-review checkpoints. It does not expressly authorize a new exception to the preceding gates. The user explicitly answered `si` to the bounded exception for phase 1 category implementation, preserving current zero/high-amount behavior and leaving prior acceptance and rollout open. This authorizes category implementation on the pinned source; phase 2 remains subject to the phase 1 review checkpoint. The missing prior evidence remains pending rather than passed.

Available prerequisite evidence is historical and scoped:

- The [normal-review regression correction](../2026_12_01-review_routing_and_explicit_controls/2026_12_01-review_routing_and_explicit_controls-plan.md#integration-regression-correction-2026-12-04) records 355 passing expense-workflow/worker cases and seven passing control workflows after resolving both reported failures. The same plan records user-reported normal-review smoke acceptance. Its zero/high control slice, complete Spanish trials and full-suite acceptance remain open.
- The [query implementation record](../2026_12_01-current_data_queries/2026_12_01-current_data_queries-plan.md#query-implementation-evidence-2026-12-04) records both query slices, 56 affected PostgreSQL/Redis workflows, a 400-case follow-up and a separate 3,029-test unit run. Its full-suite attempt was interrupted. The [manual smoke report](../2026_12_01-current_data_queries/2026_12_01-current_data_queries-plan.md#manual-smoke-acceptance-reported-2026-12-04) covers zero/normal query continuation only. Idle/high-amount, failure/outage/rollback chat trials, independent evaluation and release acceptance remain open. The earlier query prerequisite deviation is not reused as permission here.
- The accepted [normal-review ADR](../../../docs/adr/2026-12-02-require-explicit-review-controls.md) limits current-button authority to normal Telegram review. Preserve the existing zero/high compatibility behavior unless a separately authorized implementation changes it. Natural choice selection must never bypass either amount stage or authorize saving.

Current source versions are `semantic-contract-v6` in `contracts.ts`, `semantic-policy-v7` in `policy.ts` and runtime prompt `semantic-router-v9` in `createConfiguredSemanticRouter.ts`. The query record identifies evaluator prompt v8 and corpus/labels v11; those evaluator artifacts have not been independently revalidated in this prerequisite check. The evaluation feature's older opening summary is superseded by its current-data follow-up and source; reconcile affected versions during implementation.

The existing [finite command inventory](../2026_12_01-review_routing_and_explicit_controls/2026_12_01-review_routing_and_explicit_controls-plan.md#finite-formal-command-inventory) remains the baseline: `/start`, exact lowercase `/eliminar_cuenta`, and whole-token case-insensitive `/cancelar` and `/revisar` in migrated normal review. The worker's current recovery handler is review-scoped. This phase would add `/opciones` and extend guarded `/cancelar` only to its eligible category-choice scope; it must not broaden `/revisar` or protocol/account authority.

Known-path source reads and coverage checks used graph project `home-nicolasmacenco-NICO-gastto`, ready in full mode, generation `2026-12-04T20:03:18Z`. Six checked choice/router/worker paths had matching metadata and no recorded coverage issue. This is a best-effort freshness signal, not exhaustive graph evidence. No new application tests, provider calls, chat trials or rollout checks were run for this prerequisite record. SCOPE-01, DOC-01 and TEST-02 apply to this preparatory update; the phase's implementation rule mapping remains prospective.

### Proposed public contracts

All contracts below are target behavior, not currently delivered interfaces. Phase 1 implements the category variant; phase 2 adds the child variant through the same boundaries.

#### Presented choice and reference resolution

Extend the existing JSONB choice payload with optional, strictly parsed presentation metadata. Missing metadata identifies a legacy choice that must be presented before a reference or callback can select anything. Reject malformed metadata without losing the underlying recoverable draft or clearing a financial claim.

```ts
interface ExpenseChoicePresentation {
  readonly version: 1;
  readonly presentationId: string;
  readonly revision: number;
  readonly kind: 'category' | 'subcategory';
  readonly parentCategoryId: string | null;
  readonly page: number;
  readonly pageCount: number;
  readonly options: readonly {
    readonly position: number;
    readonly id: string;
    readonly label: string;
  }[];
  readonly presentedAt: string | null;
}
```

`presentationId` is a fresh opaque application-issued reference bound in persisted state to the user, choice ID, source configuration, stage, presentation revision, parent and options. `revision` is a positive safe integer for the presentation; it is distinct from the conversation row revision used by compare-and-swap. Successful presentation marking may advance the row revision without invalidating the same presentation reference. Expiry is the existing conversation deadline, not a renewed presentation TTL.

Persist at most 20 active options per page with contiguous one-based positions. Freeze the full ordering from the validated baseline for this choice; pages are slices of that ordering. Text and buttons display the same labels and positions. A position refers only to the current displayed page. Next/previous navigation issues a new presentation reference, invalidating the earlier page. Detect catalog changes before displaying or selecting; never silently resolve an old ordinal against newly sorted rows. Empty catalogs show no fictitious option or example. Bound labels/message size using the actual channel and router limits; reject unsupported presentation with truthful recovery instead of silently truncating labels or omitting catalog entries.

Extend `OptionSelectionSnapshot` as a discriminated union that retains the existing file/sheet members and adds an `EXPENSE_CORRECTING` choice member with presentation identity/revision, kind, parent and displayed positions/labels. Reuse `ResolveOptionReference.execute({ userReference, expected, current })`; compare the extra choice binding fields as well as ordered labels. Project only positions and labels to the model. IDs, callback references and trusted revisions remain application context.

Keep exact normalized label and ordinal resolution, including ambiguity when a label collides with a position or several labels normalize equally. Do not select by substring, fuzzy first match or a bare deictic reference such as `esa`. The model can reduce `usá comida` to `userReference: 'comida'`; the application still proves a unique displayed match. A suggested option is not a default authorization for `sí`.

#### Semantic handoff and application selection

Retain `select_option { userReference: string }` and the existing `option_selection` handoff with its expected conversation snapshot. Extend eligibility narrowly to the migrated choice kind at `stage: 'choose'`. Explicitly derive synthetic choice substeps in the projector/policy; do not allow every `EXPENSE_CORRECTING/default` payload to acquire selection capabilities.

Add the bounded request-only decision `request_choice_controls { intent: 'show' | 'back' | 'cancel' | 'add' | 'next' | 'previous' }` for this scope. It points to current controls, or requests a validated presentation, without selecting, creating a catalog entry, discarding the expense or executing multiple actions. Keep `request_clarification` and `out_of_scope` as bounded guidance. Informational questions and mixed requests preserve the choice; they do not automatically open settings, run a data query, queue an expense or grant catalog consent. Extending help/data-query operations into correction is outside this plan.

Introduce an expense-owned dispatcher, `DispatchExpenseChoiceSelection.execute`, consuming the existing typed semantic handoff and trusted user/channel context. It resolves against the current presented snapshot and invokes the following entry point on `ResolveExpenseCategoryChoice`:

```ts
interface SelectDisplayedExpenseChoiceInput {
  readonly userId: string;
  readonly expected: ConversationStatePrecondition;
  readonly presentationId: string;
  readonly position: number;
  readonly receivedAt: string;
}

type DisplayedExpenseChoiceResult =
  | { readonly status: 'review'; readonly payload: ExpenseReviewPayload }
  | { readonly status: 'clarification_required';
      readonly reason: 'ambiguous_reference' | 'not_found' }
  | { readonly status: 'stale' | 'conflict' | 'unavailable' };

// ResolveExpenseCategoryChoice.selectDisplayedOption(input):
//   Promise<DisplayedExpenseChoiceResult>
```

Names above refer to existing application/domain types. The dispatcher reports resolver ambiguity/not-found before selection; the selection method rechecks current presentation, accepted receipt time, identity/configuration ownership, active row, parent, expiry, claim and execution ownership. Only it maps a validated position to a trusted ID and commits `add: false`. Text and callback paths converge on this method; neither can pass an arbitrary model-selected ID or `add: true`. Keep file/sheet dispatch in its current use case rather than moving spreadsheet effects into the expense module.

Return to the full corrected review with an advanced, unpresented expense binding, then present through the existing stage-aware summary path. No catalog write, expense record, append, delete or retry occurs from selecting an existing option. Preserve the choice flow's original deadline, correction count, batch progress and FIFO contents. The resulting review retains the actual normal/zero/high authorization contract delivered by phase 2a at implementation time; selecting an option cannot bypass a pending amount stage or mint financial consent.

#### Presenter, callbacks and control requests

Add an application-owned `ExpenseChoicePresenter` output port using `SendResult`, implemented by a Telegram adapter over `InlineKeyboardOutputPort`. Its input is the application-prepared text, numbered options and opaque action references; its `present(input): Promise<SendResult>` reports actual delivery. Keep protocol/SDK details outside application business rules.

Use the strict callback grammar `ec1:<action>:<reference>[:<position>]`, where action is `s` (select), `b` (back), `x` (discard), `a` (open independent add confirmation), `p` (previous page) or `n` (next page). Reference is a 22-character base64url opaque presentation ID. Only `s` permits a position, encoded as a bounded base36 integer for the current page; reject every extra/missing field and unsupported version. Keep the payload within Telegram's callback limit. The persisted reference binds the exact presentation revision; callback text contains no category name, database ID or user identity.

`RequestExpenseChoiceControls.execute({ userId, externalId, channel, expected, intent })` handles request-only semantics. Results distinguish current controls, successful presentation, delivery failure, unavailable capability, expired/stale/claimed context and lease loss. For `back`, `cancel` and `add`, point to the respective current button; do not execute it from the request. `show` and navigation may present a fresh validated snapshot without catalog/financial effects or deadline renewal. Unavailable actions, including nonexistent previous/next pages, yield bounded guidance.

A valid callback reaches typed application handlers with zero router calls. Validate messaging identity, choice/stage, presented reference, current revision/snapshot, future deadline, source configuration, parent, claims, deduplication and actual lease ownership as applicable. `b` restores the original review with an advanced binding; `x` delegates to guarded cancellation/FIFO handling; `a` only opens the separately named catalog confirmation. All invalidate the prior choice controls. Old callbacks from a choice page cannot select or authorize catalog creation in `stage: 'confirm'`.

Before sending, persist an unpresented snapshot under the current precondition. Only successful delivery and a guarded write for that same snapshot set `presentedAt`. Failure, uncertainty or a concurrent change leaves the new controls unusable. Reject an obsolete callback without replacing already valid current controls. Explicit re-presentation supersedes the older reference without extending expiry. A failed summary after a committed selection leaves the corrected review recoverable; never replay selection, catalog creation or a financial effect to resend its result.

### Coverage and migration matrix

| State/substep/channel and input | Router mode | Handling and authority | Delivery status |
| --- | --- | --- | --- |
| Telegram `EXPENSE_CORRECTING`, valid category choice, `choose`, ordinary text | Enabled | Existing router, then one allowed selection or request-controls proposal; application validates the displayed snapshot | Migrated in phase 1 |
| Same scope for a subcategory choice under an active parent | Enabled | Same route, additionally require the exact parent and child membership | Migrated in phase 2; legacy until then |
| Either migrated choice, typed `ec1` callback | Any mode/provider outage | Typed handler, zero router calls, current presented reference and guarded application authority | Delivered with its choice kind |
| Either migrated choice, text in off/shadow, outside cohort or unsampled | Off/shadow | Fixed current-control/recovery guidance; shadow may observe but never dispatch a proposal; no legacy text selection or cancellation fallback | Delivered with its choice kind |
| Either migrated choice, exact `/opciones` | Any | Guarded re-presentation of the current choice page; no TTL renewal or effect | Formal recovery delivered with its kind |
| Either migrated choice stage, exact `/cancelar` | Any | Discard only the observed cancellable draft under current barriers, then normal FIFO continuation | Formal recovery; no presentation/LLM prerequisite |
| Telegram `ExpenseCategoryChoice`, `confirm` | Existing compatibility path | Separate exact catalog consent naming the attempted entry and parent; no semantic selection or creation authority | Temporary; migration assigned to master phase 5 |
| Telegram normal review after selecting/back | Current 2a contract | Fresh successfully presented review buttons; written save/discard cannot authorize | Existing migrated review scope |
| Zero/high review and ordinary correction payloads | Their accepted current contracts | Preserve amount-stage and correction rules; do not broaden them through the choice predicate | Prior 2a gate / otherwise deferred |
| Files/sheets, onboarding/settings and WhatsApp | Their accepted current contracts | Existing selection/admission and explicit compatibility; no inference of channel button support | Unchanged; later master scope |
| Invalid/duplicate events, account/access inputs, OAuth and protocol events | Outside conversational interpretation | Validate/deduplicate or use their bounded existing handlers before any selection interpretation | Existing admission barriers |

Formal commands permit only outer whitespace and case folding. `/opciones` applies only to a valid, unexpired migrated `choose` stage; no active choice yields guidance without creating one. `/cancelar` applies to the eligible migrated choice's `choose` or `confirm` stage and must preserve unresolved financial claims. Arguments, punctuation, quotes, prefixes and `@bot` suffixes do not inherit command authority. Expired contexts follow guarded expiry recovery, never revival. Keep `/revisar` restricted to its existing accepted review scope. `/start` and `/eliminar_cuenta` remain existing protocol/account entries with their current admission and consent barriers; this plan adds no global command exception or setup route.

In a migrated `choose` stage, `elegir <name>`, ordinary labels/numbers/ordinals, `volver`, `agregar`, `cancelar`, `sí`, `guardalo` and settings-looking text all follow the enabled router path. Retire the raw `reply` branch for that kind/stage atomically with the new route, including downstream text/semantic discard bypasses. `sí` requests clarification unless it expresses a bounded request for controls; it cannot select a suggestion or confirm catalog/financial work. Negated and mixed input such as `no elijas la primera`, `sí, pero usá comida` or `usá comida y guardalo` cannot acquire extra authority; unresolved mixtures clarify without partial effects.

Until master phase 5, `stage: 'confirm'` retains only the existing exact catalog-confirmation/control vocabulary: `confirmar agregar`, `no`, `volver` and legacy cancellation, plus this plan's guarded `/cancelar`. Do not reclassify this stage as migrated conversational text. `no` returns to the newly presented choice; `volver` restores the review. Preserve existing independent consent and transactional catalog checks. Never reinterpret an old queued selection reply as consent after the stage changes. The model cannot invoke the addition commit or synthesize the exact consent. Document this temporary exception and removal destination explicitly in canonical docs during implementation.

### Spanish user-facing copies

Use deterministic copies grounded in structured outcomes and escape labels for the actual channel. Keep the existing conversational formatting convention.

| Situation | Proposed user-facing contract |
| --- | --- |
| Pending category | `No encontré "{attemptedName}". Elegí una categoría de esta lista:` followed by numbered actual labels and matching inline buttons. |
| Pending child | `No encontré "{attemptedName}" dentro de "{parentName}". Elegí una subcategoría:` followed only by that parent's active children. |
| Available selection example | `Podés decir "la primera" o "usá {actualFirstLabel}", o tocar una opción.` Show only when a real first option exists. |
| Literal `elegir Nombre` / invalid reference | `No pude identificar una opción de la lista.` Follow with a real current example and controls; preserve the choice. Never substitute a different entry automatically. |
| Ambiguous/deictic reference | `¿Cuál de las opciones querés usar? Decime el nombre o tocá su botón.` Preserve the current presentation. |
| Empty active list | `No hay categorías activas para elegir.` For children, name the parent and its empty active child list. Offer only the supported independent addition/back/cancel controls. |
| Written discard/save request | Point to `Cancelar gasto`, or explain that selection returns to a review whose own confirmation is still required. No written save/discard occurs. |
| Recovery/outage | `No pude interpretar tu respuesta. Podés usar los botones. Para volver a ver las opciones, enviá /opciones. Para descartar este gasto, enviá /cancelar.` Show commands only in their eligible scope. |
| Stale option/catalog conflict | `La lista cambió. Volvé a consultar las opciones con /opciones antes de elegir.` Preserve a valid current presentation when rejecting an old click; make no success claim. |
| Action labels | Existing option labels plus `Volver al gasto`, `Cancelar gasto`, `Agregar "{attemptedName}"`, `Anterior` and `Siguiente`, only when applicable. `Agregar` opens independent confirmation. |

Preserve the child-column warning when no subcategory column is mapped. Do not imply that selecting a child enables external writing. Preserve the separately named catalog-confirmation warning that the entry remains available even if this expense is later canceled.

### Concurrency, compatibility and rollback

Keep identity, deduplication, deletion/access barriers and financial-claim checks before interpretation. Maintain one invalidatable owned execution context across admission, OAuth where ordinarily required, model response, catalog reads, presentation marking and commit. Recheck actual lease ownership after material awaits and at mutation handoffs; opening another async scope cannot restore lost authority. This plan does not add a new early query/help exception before OAuth. Local recovery commands retain their existing safe no-OAuth approach after the required barriers.

Revalidate current context after interpretation and immediately before selection. Compare active configuration, complete vocabulary baseline, selected active ID and exact parent under the existing transaction. Treat an in-place rename/deactivation, parent move, same-ID configuration change or competing choice/stage as stale/conflicting context; never apply to a replacement. Preserve TTL, draft, queue and catalog on rejected work. Only explicit successful back/select/cancel/add-stage/navigation operations change their specified state. Consume any one-message immediate-undo grant once through the existing guarded housekeeping rule; do not renew it or alter an unrelated review binding while answering guidance.

Legacy JSONB choices without presentation metadata remain readable. Their next eligible turn can present a current list, but must not execute that same queued text as a selection against an unseen new list. Require a fresh reply/click. Keep the process-message job schema compatible; resolve mode and migration scope from current persisted state after locking. Reject pre-presentation and stale-stage messages using their receipt time and captured snapshot. Refreshing a catalog conflict requires explicit presentation of a new snapshot before a fresh selection; never auto-apply the original reference.

Router off/shadow, cohort changes and model outage stop semantic selection dispatch while retaining current choice callbacks and exact recovery. They never restore retired `elegir`, suggested `sí` or written discard paths in migrated stages. A binary rollback is separate: pause/drain incompatible workers, preserve readable payload versions and current claims, and avoid sending new `ec1` work to a binary that cannot interpret it. Use the existing repository release-revert procedure after resolving active-work compatibility. This document authorizes no rollout or deployment.

## Phases

### 1. Deliver natural category selection and current option buttons

Produce a runnable Telegram category-choice flow: an unknown category opens a numbered list; `la primera`, a grounded label or its current button returns to the same corrected expense review. Invalid input explains how to recover instead of repeating a placeholder.

- [x] Pin prerequisite source/acceptance, approved scope, existing command inventory and current versions. Record unresolved prior gates explicitly before application changes; do not infer an execution waiver from this plan approval.
- [x] Add strictly normalized, backward-compatible category presentation metadata to `ExpenseCategoryChoiceState`, stable ordering, 20-option pages and empty/oversize outcomes. Preserve original deadline and baseline; require explicit successful presentation before selection from an old payload.
- [x] Extend the shared reference snapshot/resolver with the category choice variant, retaining existing file/sheet semantics. Add the expense dispatcher and `selectDisplayedOption` entry point, reusing the guarded existing-option commit with `add: false` and typed stale/conflict/unavailable outcomes.
- [x] Implement the category presenter, strict `ec1` callback parsing/dispatch, successful-delivery marking and request-only controls operation. Include select/back/discard/add-stage/page actions with current-snapshot checks. Ensure add only enters the legacy independent confirmation and cannot create an entry from the selection proposal.
- [x] Integrate category-only choice projection, substep policy, runtime eligibility, semantic decisions and worker handoff. Remove its unconditional pre-router bypass and lexical sensitive-command fallbacks atomically; keep ordinary correction, subcategory compatibility and catalog-confirmation stages distinct. Compose optional channel/presenter capabilities in bootstrap.
- [x] Extend guarded cancellation/application authorization so direct written or semantic discard cannot bypass current controls in the migrated choice. Add exact `/opciones` and `/cancelar` recovery with live ownership and financial-claim checks. Support buttons and bounded recovery without the LLM in enabled/shadow/off and outside the cohort.
- [x] Replace category placeholder instructions with the agreed result-based Spanish copies, numbered labels and actual examples. Add invalid/ambiguous/empty/conflict/outage feedback, preserve valid controls on stale-click rejection and present a fresh expense summary only after successful selection/back.
- [x] Extend the suites and cases in the acceptance matrix below with real application policy/snapshot/execution logic. Exercise identity/configuration/catalog races, receipt time, old payloads, pages, failed/uncertain delivery, post-commit summary failure and mode changes. Regress existing file/sheet selection and normal/zero/high review authorization without implementing deferred amount controls.
- [x] Add category webhook-to-worker workflows with disposable PostgreSQL/Redis: actual displayed first label, natural and button selection, duplicate ingress, obsolete choice/review controls, preserved FIFO and one eventual current-button save. Prove valid choice callbacks use zero router calls and selection alone writes no catalog/expense/external row.
- [x] Update strict provider schemas/prompts, contract/policy/reference/runtime/evaluator versions and allowlisted observations as affected. Extend evaluation corpus/labels/fixtures/manifest for the new scope without relabeling historical evidence as accuracy; record independent labels and live/promotion evidence as pending.
- [x] Document delivered category behavior in `docs/features/natural-option-selection.md` and update correction, routing, state, evaluation, data-model JSONB documentation and the feature index. Add a scoped ADR follow-up for choice routing/control and legacy-consent boundaries using the actual template and update the ADR index; preserve master phase 5 ownership. Record category trial results beside the master link.
- [x] Run the complete automated test suite, including relevant PostgreSQL/Redis workflows, and record exact source, commands and actual outcomes. The final direct local equivalent of `pnpm test` passes 3,425 tests in 233 files with no failures or skips; the pnpm launcher limitation is recorded below.
- [ ] Run and record the actual phase 1 Spanish Telegram trial below; manual/provider/release acceptance remains separate from automated evidence.
- [x] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [x] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase. Satisfied by the owner's explicit full-plan/no-stop instruction.

### 2. Deliver parent-scoped natural subcategory selection

Use the same presented-list and callback path for an unknown child under an already resolved active parent. The user can choose `la primera` or a displayed child button and see the full corrected review with the exact parent/child pair.

- [x] Pin phase 1's accepted source and available category trial results. Record remaining friction and prior acceptance limits before widening the choice predicate.
- [x] Extend presentation/projection/policy/runtime eligibility and dispatcher contracts to the subcategory variant. Freeze the exact active parent ID/name and restrict all positions, labels and pages to that parent's active children; retain category behavior unchanged.
- [x] Extend `selectDisplayedOption`, the persisted snapshot validation and transaction checks for parent activity, source configuration, child membership and current baseline. Reject a moved/deactivated child, renamed/replaced parent, cross-parent ID or same-name child outside the presented parent. Preserve the existing handling of mapped/unmapped child columns and review-binding advancement.
- [x] Extend request-only controls and callbacks to child selection, parent-named add confirmation, back, cancellation and paging. Invalidate controls across parent/stage changes; keep old child callbacks unable to act on a category list or catalog confirmation. Keep `confirm` as the explicitly documented phase 5 compatibility scope.
- [x] Replace child placeholder copies with the agreed parent-specific numbered list, real available example, empty/ambiguous/conflict guidance and existing unmapped-column warning. Reuse the same delivery/recovery semantics and exact formal commands.
- [x] Extend every applicable suite/case in the acceptance matrix for parent/child isolation, duplicate normalized child labels, cross-parent names, in-flight parent/configuration/catalog changes, zero options, more than 20 children, old payloads, unavailable keyboard/model and queued-mode compatibility. Assert no unrequested child carry-over from an unresolved parent; that remains master phase 5.
- [x] Extend PostgreSQL/Redis webhook-to-worker workflows through unknown child, natural/button selection, updated full review, stale/repeated clicks and one eventual explicit save. Verify no catalog mutation from existing-child selection, no financial effect before review confirmation, continuous lease ownership and preserved FIFO on recovery/cancellation.
- [x] Version affected provider/evaluator contracts, fixtures and observations for child scope. Update the new selection feature, correction/hierarchy/routing/state/evaluation/data-model docs and affected indexes with delivered behavior and explicit phase 5/7 deferrals. Record master phase 4 trial outcome and remaining acceptance without closing unrelated gates.
- [x] Run the complete automated test suite, including relevant PostgreSQL/Redis workflows, and record compatibility/outage/rollback and actual outcomes. The final direct local equivalent of `pnpm test` passes 3,425 tests in 233 files with no failures or skips.
- [ ] Run and record the actual phase 2 Spanish Telegram trial below and separate manual/live/release evidence; close only the requirements actually verified.
- [x] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any. Verified through the documented local executable equivalents because the pnpm launcher is unavailable.
- [x] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase. Satisfied by the owner's explicit full-plan/no-stop instruction.

## Acceptance evidence and quality mapping

Writing this plan is documentation-only work under SCOPE-01, DOC-01 and TEST-02: validate Markdown structure, local links and the bounded master update. No application, provider, database or test execution is claimed for planning. For implementation, apply the following rules from the shared policy without duplicating their normative requirements.

| Phase / requirement | Implementation boundary and risk | Rule IDs | Acceptance evidence |
| --- | --- | --- | --- |
| Both: bounded routing and one operation | Projector, policy, runtime capabilities, strict provider schema and worker; pre-router shortcuts or widened correction scope | SCOPE-01, ARCH-01/02, CONTRACT-01, TS-01 | Real router/worker path for text including numbers and former commands, strict injected-argument rejection, no alternate dispatcher or unauthorized scope. |
| Both: same displayed list | Choice payload, resolver, presenter and selection entry point; unseen or reordered options | AUTH-01, STATE-01, EFFECT-02 | Persisted positions/labels/IDs, delivered/unpresented snapshots, page changes, duplicates, ambiguity and no selection from legacy unseen lists. |
| Both: current ownership and configuration | Admission, live lease, snapshot and transaction; cross-user/stale writes after awaits | AUTH-01, STATE-01/02, DATA-01 | Real context guards, DB commit tests and lease replacement during model/read/send/commit handoffs; unchanged unauthorized targets. |
| Phase 2: child belongs to current parent | Child projection and commit; same-name or moved child applied to wrong parent | AUTH-01, STATE-01, CONTRACT-01 | Active-parent/member assertions and cross-parent/rename/deactivation races with zero wrong selection/catalog mutation. |
| Both: separate consent and effects | Add stage, cancellation and resulting review; text or choice controls acquire catalog/financial authority | AUTH-01, EFFECT-01/02, READ-01 | Request-only control tests, direct bypass rejection, no append/delete/retry/catalog creation from selection, preserved claimed work and independent current review confirmation. READ-01 applies to guidance, not successful selection. |
| Both: truthful usable recovery | Copies, capabilities, delivery and formal escape; unusable instructions or effect replay | CAP-01, ERROR-01, EFFECT-02, LOG-01 | Missing keyboard/LLM, send/persistence failure and post-commit delivery tests; exact command grammar; metadata-only diagnostics and no false success. |
| Both: compatibility and completion | Old payloads/jobs, modes, docs and evaluation; restored legacy authority or unearned rollout claims | ROLL-01, DOC-01, TEST-01/02 | Real PostgreSQL/Redis workflows, queued-mode changes, source/version provenance, canonical docs/indexes and separately tracked chat/release acceptance. |

DATA-01 applies to the additive persisted JSONB contract and repository behavior. No SQL migration is planned. If execution reveals a schema or incompatible payload requirement, revise the scope and migration/rollback evidence explicitly before adding it. Do not introduce a persistence migration incidentally.

### Test suite and case contract

Extend existing suites where ownership exists; add presenter/callback/dispatcher suites only for the new boundaries. Automated tests mock external provider/network boundaries, not the application policy being verified.

| Suite / boundary | Phase 1 cases | Phase 2 additions |
| --- | --- | --- |
| `ResolveOptionReference.spec.ts` and choice payload parser tests | Numbers/Spanish ordinals/exact labels; normalized duplicate and positional-label collision; `esa`; stale presentation; page identity/order; legacy/malformed metadata; existing onboarding regression | Parent/kind mismatch and duplicate labels within the displayed child scope; same label in another parent cannot match |
| `contracts.spec.ts`, policy/projector/runtime/`ObserveSemanticRouting.spec.ts`, provider adapter contracts | Only valid category `choose` allows selection/control requests; all admitted former commands reach enabled router; strict extra IDs/actions rejected; request-only `sí`/mixed/negated behavior; off/shadow no dispatch; unchanged file/sheet behavior | Child scope only with a valid active presented parent; ordinary correction and catalog-confirmation payloads remain excluded |
| `ResolveExpenseCategoryChoice.spec.ts`, new expense dispatcher and request-controls suites | Unique displayed position to active existing ID; captured context/receipt time; no arbitrary ID/add flag; back/add-stage/cancel semantics; stale/missing/claimed/expired context; baseline conflict; current-control preservation; continuous ownership | Parent/child validation, cross-parent/moved/deactivated child, renamed parent/configuration race; preserve mapped-column behavior and omit phase 5 carry-over |
| New callback/presenter suites and existing summary/cancellation suites | Strict bounded `ec1` parsing, action fields, identity/reference binding, no model call; failed/uncertain send or failed presentation marking; duplicate/obsolete callback; no direct text/semantic discard; selection success with failed next-summary delivery | Old parent/category/child/stage references rejected, child-label escaping/warnings and child add-stage consent isolation |
| `DrizzleExpenseCategoryChoiceCommit.integration.spec.ts` and disposable DB state tests | Real persisted choice/revision/baseline/configuration comparison; `add: false` leaves catalog unchanged; conflict preserves draft; concurrent duplicate commits apply once; additive old/new payload compatibility | Parent active/name/member checks under transaction, in-place vocabulary changes, foreign/inactive child and cross-parent duplicate names |
| `message.worker.spec.ts`, bootstrap/registration suites | Real policy/projector/dispatcher integration; `elegir Nombre` useful feedback; actual first option summary; typed callbacks bypass router; foreign identity; loss before/after OAuth/model/read/presentation; empty/>20 options; provider outage and exact recovery | Full child path, stage/kind separation, parent-aware result/copies and same failure/ownership matrix |
| `tests/integration/semantic-router-expense-flows.integration.spec.ts` and existing option/control workflow suites | Webhook/job/Redis/DB path, Spanish natural and typed selection, deduplication, stale/failed delivery, legacy/queued text, enabled-to-shadow/off changes, FIFO/undo housekeeping, correction then one current-button save | Parent-scoped child selection and stale parent race through the same real workflow; category/file/sheet/control regression coverage |

For all no-effect cases assert the relevant persisted draft, choice/stage/presentation, deadline, queue order, configuration, catalog, expense records and provider append/delete calls. Do not use blanket unchanged-state assertions on successful selection or explicit presentation; assert only their intended guarded changes. Do not turn test counts into coverage or provider-accuracy claims.

### Spanish manual trials and pending release evidence

Run the test bot on the actual candidate checkout only after the applicable execution gates are resolved. Use known test catalog/destination values and record the source plus provider/model/contract/policy/prompt tuple. No secret-file inspection, production financial data or rollout change is part of this plan.

1. Phase 1: start a normal test review and request an unknown category. Capture the actual ordered list with at least two active categories. Reply `la primera`, then verify the exact displayed first ID/label in the corrected summary and no save. Repeat with `usá {actualLabel}` and a current option button; record one semantic proposal/selection for text and zero router calls for the click.
2. Phase 1: on a fresh choice send the literal `elegir Nombre`, an unavailable name, `esa`, `sí`, `no elijas la primera`, `usá comida y guardalo` and `Para cambiar de hoja, ¿qué tengo que hacer?`. Verify useful clarification/current guidance and the same choice, with no selection, cancellation, settings entry, catalog creation or financial effect for unresolved input. Use the actual catalog label instead of `comida` when testing a real resolvable selection separately.
3. Phase 1: test empty and multi-page catalogs. Navigate, then click an old page option; it cannot act or invalidate the current page controls. Select from the current page, reject an obsolete review control and save the corrected expense once using its actual current confirmation path. Confirm duplicate clicks cannot duplicate selection/save.
4. Phase 2: request an unknown child under a known parent with two active children. Repeat `la primera`, `usá {childLabel}` and a current child button. Compare the full summary's exact parent/child pair. Repeat with the same child name under another parent, no active children and an unmapped child column. Verify no wrong-parent selection or invented spreadsheet capability.
5. Both: mutate/deactivate a listed entry or parent between presentation and reply; reject the stale choice and require fresh options plus a fresh selection. Open the independent add confirmation and try an old selection callback; it cannot create or select. Confirm the existing catalog-consent stage remains independent from expense save. An unresolved parent plus requested child remains phase 5 work.
6. Both: make the LLM unavailable and test a current choice button, `/opciones` and `/cancelar`. Verify zero router calls for typed/formal paths, unchanged deadline, safe FIFO continuation and no claimed-work cleanup. Test malformed command forms. Force failed option delivery and failed summary delivery after selection; recover the persisted result without replaying effects. Repeat with enabled-to-shadow/off changes and queued messages; no retired written bypass returns.

Store consented test transcripts separately from runtime telemetry. Logs/observations allow only bounded action/kind/outcome/version/page metadata; exclude raw messages, labels, parent/category names, callback references, credentials, full payloads and private financial details. Distinguish proposal, authorization, dispatch, selection result and presentation outcome. Compare invalid-reply loops, turns per completed expense, completion, latency and cost using the existing evaluation process; owner-approved budgets, independent labels, live/shadow evidence and release promotion remain separate gates. Fixture agreement alone never closes them.

## Phase 1 implementation evidence (2026-12-05)

### Authorization, source and scope

The owner explicitly approved the bounded prerequisite exception recorded above and subsequently requested continuation. Implementation proceeds on `feat/contextual-help`, base `13ddd3aba8ddf792e172c3d6f2cde05e63040b97`, with the existing staged graph/master/plan edits preserved. No Git staging, commit, push, PR, rollout or deployment is included. Phase 2 remains a separate review checkpoint. Earlier zero/high explicit-control and complete prior acceptance gates remain open.

The delivered category slice adds strict optional presented-page metadata, configuration version binding, shared reference-resolution support, expense-owned selection dispatch, a Telegram presenter, typed callback/job normalization, request-only controls and formal recovery. The existing guarded transaction selects only an active existing option with `add: false`. Pages freeze active baseline ordering and replace opaque references; obsolete clicks preserve current controls. Successful delivery plus a matching guarded write is required for authority. Legacy/malformed presentation is recoverable without applying the triggering queued text.

The worker routes category choose through the existing router, while callbacks and exact recovery bypass it. Runtime eligibility is limited to the synthetic category-choice substep; ordinary correction, subcategory, catalog confirmation and WhatsApp retain their accepted boundaries. Zero/high stage flags and the original deadline survive selection. An optional normalized review `correctionCycles` retains the choice count through review/correction re-entry. Catalog addition remains independent exact consent assigned to master phase 5. No SQL migration is introduced.

Applicable rules are SCOPE-01, ARCH-01/02, CONTRACT-01, AUTH-01, STATE-01/02, EFFECT-01/02, READ-01, CAP-01, TS-01, ERROR-01, LOG-01, DATA-01, TEST-01/02, DOC-01 and ROLL-01, at the boundaries already mapped above. Canonical behavior is documented in [natural selection](../../../docs/features/natural-option-selection.md) and its [scoped ADR](../../../docs/adr/2026-12-05-bind-natural-category-choices-to-delivered-controls.md); affected feature/data/evaluation documentation and indexes are synchronized.

Known-path source is authoritative. Follow-up coverage checked 15 category/router/worker/ingress/composition paths at graph generation `2026-12-05T07:12:54Z`, with matching metadata and no recorded gap, a best-effort signal only. An exact method lookup and depth-one bidirectional trace resolve `selectDisplayedOption` to `validateDisplayed` and `commitSelected`; injected callers are absent from that graph trace and were established in dispatcher/callback source instead. No exhaustive graph claim is made.

### Verification and provenance

`pnpm test`, `pnpm run lint` and `pnpm run typecheck` fail in the launcher with `unable to open database file`, before executing their scripts. The installed local Vitest, ESLint and TypeScript binaries execute the corresponding checks without changing dependencies or package-manager configuration. PostgreSQL/Redis tests use disposable containers with sandbox escalation and mocked provider/channel boundaries, without inspecting private configuration or running a bot.

- A diagnostic full attempt was interrupted with exit 130 after exposing a recursive messaging test double. The double now invokes its captured implementation rather than the spy itself.
- A subsequent diagnostic full run during implementation reported 3,348 passed and 17 failed across 233 files. It exposed stale contract/policy fixtures, tests expecting superseded written review cancellation, and Redis connection/protocol errors in the pre-existing file/sheet suite. Some scoped fixes were made during this diagnostic run; it is not acceptance of an immutable final candidate.
- Cancellation regressions now construct a valid review, reject unauthorized text where applicable and use exact guarded `/cancelar`. Application authorization was not weakened to satisfy the old fixtures.
- Isolated regression command: `RUN_POSTGRES_INTEGRATION=true node node_modules/vitest/vitest.mjs run tests/integration/semantic-router-option-selection.integration.spec.ts tests/integration/semantic-router-shadow-pipeline.integration.spec.ts tests/integration/conversation-state/ConversationState.integration.spec.ts src/infrastructure/db/repositories/DrizzleExpensePaymentResolutionCommit.integration.spec.ts --maxWorkers=1`: all 38 cases passed. The file/sheet Redis failures did not reproduce in this run.
- Earlier category webhook runs passed all 62 cases before adding the final post-commit-delivery, unseen-legacy and no-active-list cases. Later final verification below supersedes that bounded count. Affected correction/count suites passed 116 cases, and focused routing/worker/composition and guard/evaluation blocks passed separately; those intermediate checks do not substitute for the final candidate run.

The final candidate changed-file fingerprint is `937f33f6d0eeb54c1b7ce6914e84e436d104d032a6b36d030e9a0906091ca1af`: sorted changed/new source, test and evaluation paths plus current bytes (58 TypeScript/JSON files), relative to the pinned base; Markdown and volatile graph artifacts are excluded. Application/test/evaluation source stayed fixed during the final full-suite candidate run.

| Final check | Command / actual outcome |
| --- | --- |
| Full suite | `RUN_POSTGRES_INTEGRATION=true node node_modules/vitest/vitest.mjs run --maxWorkers=2 --reporter=verbose`: 233 files / 3,368 tests passed; no failures or skips. |
| Typecheck | `node node_modules/typescript/bin/tsc --noEmit`: passed. Root configuration covers `src/`, not all integration files under `tests/`. |
| Lint | `node node_modules/eslint/bin/eslint.js 'src/**/*.ts'`: passed, with only the existing typeless-package configuration warning. |
| Formatting | Local Prettier `--check` over all 55 changed/new TypeScript files: passed. |
| Offline development | `node --import tsx src/interfaces/cli/evaluateSemanticRouter.ts --mode offline --dataset evals/semantic-router/corpus.json --responses evals/semantic-router/corpus-responses.json --split development`: complete and passed, all 348 cases. |
| Offline held-out | Same command with `--split held_out`: complete and passed, 59 historical cases; missing new-scope language coverage remains explicitly reported. |
| Artifact/document integrity | All 367 earlier corpus bodies preserved apart from datasetVersion; 40 added cases, manifest SHA-256 digests, local Markdown link paths, required plan sections and `git diff --check` validated. The existing Git index is unchanged. |

Final full-suite command: `RUN_POSTGRES_INTEGRATION=true node node_modules/vitest/vitest.mjs run --maxWorkers=2 --reporter=verbose`. Result: all 233 files / 3,368 tests passed, with no failures or skipped cases (503.05 seconds). This includes disposable PostgreSQL/Redis workflows and the new category delivery/selection/callback/transaction checks, existing file/sheet selection, normal/zero/high authorization and FIFO regressions. Provider/channel HTTP boundaries remain mocked. The earlier diagnostic failures are superseded by this complete final candidate run.

Implementation ship checks are complete. The combined full-suite/manual task remains unchecked solely because the actual Spanish Telegram trial is still pending; the phase-continuation checkpoint awaits the owner's choice. No measured coverage percentage is inferred from test counts.

### Evaluation and remaining acceptance

The candidate tuple is semantic contract v7, policy v8, runtime prompt v10, isolated evaluator prompt v9 and reference v2. Corpus/labels v12 adds 40 development cases, with 348 development and 59 historical held-out cases. Earlier case bodies/splits/families remain unchanged apart from datasetVersion; current manifest digests identify the actual corpus/response bytes. The evaluator represents choice snapshots and catalog-creation non-authority. The new choice scope has no independent held-out language acceptance; held-out coverage reports that missing scope explicitly. Authored fixture replay is protocol/grounding evidence, not provider accuracy or rollout approval.

The actual Spanish Telegram trials above have not been performed by the agent. No live provider/model behavior, bot revision, transcript, promotion budget or release acceptance is claimed. Run the category trials on the candidate with a synthetic account, including ambiguous/mixed replies, paging, catalog changes, outage and failed delivery. Prior zero/high and unrelated master acceptance remain open. No private conversation export is created automatically.

## Phase 1 review corrections (2026-12-05)

The owner reported two `needs_changes` findings against the staged candidate: P1 ROLL-01 (the configuration digest incorrectly imposed presentation on lexical child/WhatsApp selection) and P2 CAP-01 (off/shadow lists advertised unavailable natural replies). This follow-up corrects those two findings within phase 1; it does not authorize phase 2, staging or rollout. The existing index and unrelated graph/review artifacts are preserved.

- ROLL-01: `ExpenseCategoryChoiceCommit` now receives the trusted channel from application dispatch. Existing-option commits require delivered presentation for category selection in Telegram (including default/missing-channel calls), independently of `sourceConfigVersion`. Subcategories and WhatsApp retain lexical selection. All choices retain the existing configuration digest, active owner/configuration, full vocabulary baseline and parent/member transaction checks. No JSONB/schema migration is needed.
- CAP-01: a pure policy capability query shares the actual routing resolution and is combined with wired router/choice availability. Presentations and invalid-reference examples offer natural text only with enabled user admission and 100% message sampling. A future reply has no message ID yet, so partial sampling conservatively offers buttons/recovery only. Off/shadow, outside-cohort, zero/partial sampling and missing capabilities cannot advertise `la primera` or `usá ...`. Re-presentation and navigation recompute capability; no extra model call occurs.
- Tests first reproduced all five selected failures using the real choice use case and Drizzle commit with disposable PostgreSQL, plus real webhook/worker/Redis off/shadow flows: child selection in Telegram and WhatsApp, category selection in WhatsApp, and both disabled-mode presentations. The reproduction reported five failures and 80 unselected tests (reported skipped by Vitest); that selection is not a full-suite result.
- Added real DB regression checks also require presentation for Telegram categories without a configuration digest and retain same-ID configuration conflict rejection for lexical WhatsApp. Unit regressions cover policy mode/cohort/sampling, missing provider/handler capability, copy examples and button selection across pages.

Follow-up verification on the working-tree patch relative to the owner's staged phase 1 candidate:

| Check | Command / actual outcome |
| --- | --- |
| Affected unit/worker/composition | `node node_modules/vitest/vitest.mjs run src/application/use-cases/expense/RequestExpenseChoiceControls.spec.ts src/application/use-cases/expense/ResolveExpenseCategoryChoice.spec.ts src/application/services/semantic-router/runtime-policy.spec.ts src/application/services/semantic-router/ObserveSemanticRouting.spec.ts src/interfaces/workers/message.worker.spec.ts src/bootstrap/buildDependencies.spec.ts src/bootstrap/registerWorkers.spec.ts --maxWorkers=2`: 445 passed in seven files, no failures or skips. |
| Real commit and webhook flows | `RUN_POSTGRES_INTEGRATION=true node node_modules/vitest/vitest.mjs run src/infrastructure/db/repositories/DrizzleExpenseCategoryChoiceCommit.integration.spec.ts tests/integration/semantic-router-expense-flows.integration.spec.ts --maxWorkers=2`: 85 passed (20 commit + 65 webhook cases), no failures or skips. Disposable PostgreSQL/Redis used sandbox escalation; provider/channel boundaries were mocked. |
| Additional transaction guards | Same Vitest invocation over the commit file with `--maxWorkers=1` after adding two negative cases: all 22 commit tests passed, no failures or skips. This supersedes the earlier 20-case commit count. Across the final affected suites, 532 distinct tests passed (445 unit + 65 webhook + 22 commit). |
| Ship checks | `node node_modules/typescript/bin/tsc --noEmit` and `node node_modules/eslint/bin/eslint.js 'src/**/*.ts'`: both passed; lint only emitted the existing typeless-package warning. Local Prettier `--check` over all changed TypeScript files passed. Typecheck retains its root `src/` scope. |
| Integrity | Markdown local link paths and `git diff --check` validated. The index metadata hash remained unchanged; all follow-up fixes are unstaged, and unrelated graph/review artifacts are preserved. |

The follow-up changed-source fingerprint (sorted working-tree delta paths under `src/` and `tests/`, plus current bytes, excluding docs and volatile graph artifacts) is `4556cefffb9cf6efb1ed0727fc6e8ad6f08a0026805b387689b42dfd57b1dc02` across 14 files. Model/provider schemas, routing resolutions and evaluation corpus/manifest are unchanged. The previous 3,368-test full-suite result and fingerprint remain historical evidence for the pre-review source; this bounded follow-up does not claim another full-suite run, measured coverage, provider accuracy or live Telegram acceptance. Applicable rules are ROLL-01, CAP-01, AUTH-01, STATE-01, CONTRACT-01, ARCH-01/02, DATA-01, DOC-01 and TEST-01/02.

## Full-plan execution handoff (2026-12-05)

The owner explicitly requested this skill with `full plan no stop`, authorizing both implementation phases and satisfying intermediate continuation checkpoints. Continue phase 2 on branch `feat/contextual-help`, HEAD `adf2a0d10d31ebd2cd3327dac9b4412c4df0c994`, including the existing phase 1 review corrections. Actual category Telegram trials and earlier query/zero/high-amount/live/release gates remain pending. This is a bounded implementation continuation with those evidence limits, not acceptance or rollout approval. Preserve the two pre-existing graph-artifact modifications and the empty Git index.

Phase 1 fresh verification before production edits: local TypeScript and ESLint executables passed (lint emitted the existing typeless-package warning). `pnpm test` could not launch because the environment's pnpm returned `unable to open database file`; direct local Vitest was used. Full default-sandbox execution returned 3 failed / 203 passed / 27 skipped files and 8 failed / 3,119 passed / 255 skipped tests; bootstrap failures were `listen EPERM`, with infrastructure collection failures also pending rerun. Required Docker execution first failed within the sandbox; the escalated disposable PostgreSQL/Redis invocation passed all 87 cases across the commit and expense-workflow suites. These runs precede production changes; new child tests were added afterward. No live provider/chat trial or measured coverage is claimed.

Phase 2 applies the plan's quality mapping: SCOPE-01, ARCH-01/02, CONTRACT-01, AUTH-01, STATE-01/02, EFFECT-01/02, READ-01, CAP-01, TS-01, ERROR-01, LOG-01, DATA-01, TEST-01/02, DOC-01 and ROLL-01. Contracts remain additive JSONB, parent-scoped displayed snapshots, request-only semantics, strict existing callbacks, original deadlines, independent catalog consent and final financial confirmation. No SQL migration or deployment is authorized.

Graph Verify context: project `home-nicolasmacenco-NICO-gastto`, full/ready, generation `2026-12-05T09:36:58Z`. Twelve material known paths had matching coverage metadata and no recorded gap. Inbound depth-one trace for `isExpenseChoiceScope` resolved observer, cancellation, request-controls and worker callers (six results, no truncation). Source remains authoritative; this is bounded impact evidence, not exhaustive graph coverage.

## Phase 2 implementation evidence (2026-12-05)

Implemented Telegram parent-scoped subcategory choose through the same delivered snapshots, presenter, shared reference resolver, expense dispatcher, request-only controls and strict `ec1` callbacks. The worker and application cancellation/legacy-selection guards migrate both kinds atomically; WhatsApp remains lexical compatibility. Child pages contain only active members of the exact reviewed parent. Presentation/projection/selection reject an absent, renamed, inactive or mismatched parent; `/opciones` cannot silently adopt a changed parent. Selection reuses transactional parent/name/member, full-baseline and configuration guards, requires delivered presentation for both Telegram kinds, preserves the original deadline, review binding advancement, correction cycles and FIFO, and commits only existing selection with `add: false`. A stable active resolved parent retains its existing confidence/status, including a suggested/fallback status; child selection does not confirm it implicitly. Mapped/unmapped child-column behavior and independent final expense authorization remain intact.

Copies now name the parent, number real children, show no invented empty-list example and preserve the unmapped-column warning. Natural examples use the actual choice kind's routing capability. No SQL migration, new FSM state, queue payload change or provider rollout is introduced. Catalog `confirm` remains separate exact consent assigned to master phase 5; unresolved-parent child carry-over is not implemented. Canonical selection, correction, hierarchy, routing, cancellation, state, FSM, data-model and evaluation docs/indexes plus a parent-scoped ADR follow-up describe the delivered boundary.

Versions: `semantic-contract-v8`, `semantic-policy-v9`, runtime `semantic-router-v11`, evaluator `semantic-openai-v10`, reference `option-reference-v3`, corpus/labels v13. The 33 added development cases cover the complete 15-action child policy matrix, 14 child language cases and four explicit parent/kind/duplicate/foreign-reference grounding stimuli. All 407 prior case bodies, families and splits remain semantically identical apart from datasetVersion; the manifest pins current bytes. Neither choice scope has independently labeled held-out language acceptance. Offline fixture agreement is protocol evidence only.

Validation history and evidence limits:

- Before implementation, the new child-focused selection ran 65 discovered cases: 17 failed, four passed and 44 unselected/skipped. This was an intentional bounded reproduction, not a full-suite result.
- The first affected run passed 664 tests across 21 files. After adding amount-stage, child back/cancel and suggested-parent regressions, the final affected invocation passed 668 tests across the same 21 files, with no failures or skips. This uses real policies, transition/snapshot/resolver/dispatcher/cancellation logic and controlled external boundaries.
- The first phase 2 DB/workflow run returned 103 passed / two failed across 105 cases. One expectation still used the old no-active-list copy; another webhook reply was timestamped before presentation. The corrected run passed all 105 cases (30 transaction and 75 webhook/worker workflows), with no failures or skips. New workflows cover child text/button selection, old controls, one eventual explicit save, mapped/unmapped columns, mode rollback with queued work, FIFO cancellation, legacy/multi-page/add-stage compatibility, parent/member changes during interpretation and actual Redis ownership replacement. Provider/channel boundaries remain mocked.
- Default-sandbox Docker/socket failures are environment results, not application passes. Disposable PostgreSQL/Redis tests used approved sandbox escalation. No secrets or production databases were used.
- An intermediate full-suite invocation was interrupted (exit 130) after source/test edits made it unsuitable as final-candidate evidence; its partial output included the newly added suggested-parent regression failing during that in-progress source change. The fresh affected run above passes that regression. The fresh complete run against frozen production/test behavior passed all 3,425 tests in 233 files, with no failures or skips; final evidence is recorded below.
- Actual Telegram Spanish trials for both phases, live/provider quality, independent labels, measured coverage, release budgets/shadow evidence and prior query/zero/high-amount acceptance remain pending. The original combined automated/manual phase tasks are split above: automated checks are complete and actual chat trials remain unchecked.

Exact phase 2 commands (repository root):

```bash
# Final affected unit, worker, provider-contract, composition and evaluation checks
node node_modules/vitest/vitest.mjs run src/application/services/semantic-router src/application/use-cases/expense/RequestExpenseChoiceControls.spec.ts src/application/use-cases/expense/ResolveExpenseCategoryChoice.spec.ts src/application/use-cases/evaluation src/infrastructure/adapters/llm/StructuredSemanticRouterAdapter.spec.ts src/infrastructure/adapters/llm/createConfiguredSemanticRouter.spec.ts src/interfaces/cli/evaluateSemanticRouter.spec.ts src/interfaces/workers/message.worker.spec.ts src/bootstrap/buildDependencies.spec.ts src/bootstrap/registerWorkers.spec.ts --maxWorkers=2
# Final bounded real-DB/workflow run, before the final suggested-parent guard adjustment
RUN_POSTGRES_INTEGRATION=true node node_modules/vitest/vitest.mjs run src/infrastructure/db/repositories/DrizzleExpenseCategoryChoiceCommit.integration.spec.ts tests/integration/semantic-router-expense-flows.integration.spec.ts --maxWorkers=2
# Fresh complete run against frozen final source
RUN_POSTGRES_INTEGRATION=true node node_modules/vitest/vitest.mjs run --maxWorkers=4
node node_modules/eslint/bin/eslint.js 'src/**/*.ts'
node node_modules/typescript/bin/tsc --noEmit
node --import tsx src/interfaces/cli/evaluateSemanticRouter.ts --dataset evals/semantic-router/corpus.json --responses evals/semantic-router/corpus-responses.json --split development --output /tmp/natural-choice-v13-development.json
node --import tsx src/interfaces/cli/evaluateSemanticRouter.ts --dataset evals/semantic-router/corpus.json --responses evals/semantic-router/corpus-responses.json --split held_out --output /tmp/natural-choice-v13-held-out.json
```

Root lint checks `src/`; root typecheck includes `src/` and does not typecheck `tests/`. Local Prettier is checked over every changed TypeScript path under `src/` and `tests/`. Markdown validation checks new/changed local links, and manifest validation compares byte hashes and unchanged prior response entries. No measured coverage run is claimed. Offline reports pass 381 development / 59 historical held-out cases with no mismatches; injected failure cases are expected outcomes, not provider failures. Both choice scopes are explicitly missing from held-out language coverage.

The complete-run start fingerprint (sorted changed paths under `src/`, `tests/` and `evals/` plus current bytes, NUL-delimited, excluding docs and volatile graph artifacts) is `fcb485b2423972271392a1164354583d187b945f94a1666d389d944ff94d18ce` across 37 files, relative to HEAD `adf2a0d10d31ebd2cd3327dac9b4412c4df0c994`. A second Prettier pass normalized whitespace only in the two integration test files; their TypeScript syntax trees are identical before/after. The final workspace fingerprint is `b2691da4b399d5b3579cd60d3abb22fc8170b48840a024e450809433e71842f0` across the same 37 paths. Production code and test behavior were frozen for the complete run. Changes under `docs/` and `ai/plans/` do not alter these fingerprints.

### Final execution result

Both authorized implementation slices are delivered; live/manual acceptance remains open. The complete candidate run passed **233 files / 3,425 tests**, with **zero failures and zero skips**, using disposable PostgreSQL/Redis and mocked external providers/channels. This supersedes the earlier interrupted and sandbox-limited full attempts. It includes the final suggested-parent regression and the affected workflows, file/sheet selection, normal/zero/high authorization and existing lease/financial guard suites. It does not measure provider accuracy or code coverage.

| Final check | Actual result |
| --- | --- |
| Complete suite | `RUN_POSTGRES_INTEGRATION=true node node_modules/vitest/vitest.mjs run --maxWorkers=4`: exit 0; 3,425 passed in 233 files, no failures or skips; 323.11 seconds. |
| Root ship checks | `node node_modules/eslint/bin/eslint.js 'src/**/*.ts'` and `node node_modules/typescript/bin/tsc --noEmit`: exit 0. ESLint emitted only the existing typeless-package warning. |
| Formatting | Local Prettier `--check` over all changed TypeScript files: exit 0. Two integration files required a second wrapping pass; identical syntax trees confirm no test behavior changed during the complete run. |
| Offline evaluation | Both exact CLI commands above exited 0; `complete` and `passed` true, zero mismatches/critical-case failures. Development 381, historical held-out 59. Both new choice scopes remain missing from independent held-out language coverage. |
| Artifact/document integrity | Corpus/response hashes match the manifest; prior fixture response entries are unchanged. New/changed local Markdown links and `git diff --check` pass. Git index remains empty; pre-existing graph artifacts remain modified and were not reverted or staged. |

Final workspace fingerprint: `b2691da4b399d5b3579cd60d3abb22fc8170b48840a024e450809433e71842f0` (37 changed paths under `src/`, `tests/`, `evals/`). No rollout, deployment, staging, commit or publication was performed. Actual Telegram category/child trials, independent/provider/shadow evidence, release budgets and the preceding query/zero/high gates remain pending. The separate master phase 5/7 deferrals remain unchanged.

## Reported child-trial correction failure (2026-12-05)

The owner ran the phase 2 Telegram trial and reported that an explicitly unknown child correction returned only the review-control reminder. The provided summary retained the prior parent/child. This is a failed manual acceptance observation, not a passed trial. Read-only local telemetry (allowlisted fields only) confirms `correct_expense` proposals followed by `dispatch_failed`, with Groq `openai/gpt-oss-20b`, router prompt v11, contract v8 and policy v9. The original error category was not recorded, so token exhaustion, invalid JSON/schema and provider rejection cannot be distinguished for that original event.

The checked source is branch `feat/contextual-help`, HEAD `ebf564e8d6489c43ebac980686cc9d742ea0ec4d`. Existing dirty graph artifacts and the owner's `compose.local.semantic.yml` mode change are preserved. No index change, live provider probe, secret inspection or outgoing bot message was performed. Graph Verify coverage generation `2026-12-05T14:03:29Z` reported matching metadata/no recorded gaps for five material correction/dispatch/worker/provider paths; injected use-case callers were not resolved by the graph and exact source established that handoff. This is bounded evidence, not an exhaustive graph claim.

The patch applies [the correction-specific provider decision](../../../docs/adr/2026-12-05-bound-groq-correction-output.md): GPT-OSS 20b/120b correction now uses low reasoning, a 1,024 completion-token cap and strict eight-field JSON schema. Other Groq models retain their 512-token JSON-object profile. Requests set a 30-second SDK timeout and zero retries. The adapter rejects incomplete output even if JSON parses, empty/refused/tool-bearing content, malformed JSON and invalid shared-schema output. Bounded correction errors and `llm_correction_failed` metadata identify future failures without storing prompts, labels, provider bodies or SDK causes. Dispatch-failure copy explains that correction could not complete and points to review, without claiming rollback of arbitrary application errors. Router prompts, semantic contracts, evaluation corpus and rollout flags are unchanged; correction protocol is identified separately as `groq-correction-v2`.

Applicable rules: SCOPE-01, ARCH-01/02, CONTRACT-01, AUTH-01, STATE-01/02, EFFECT-02, CAP-01, TS-01, ERROR-01, LOG-01, TEST-01/02, DOC-01 and ROLL-01. No DB/schema change is introduced. Existing model selection, independent catalog consent and final financial authorization remain intact.

Verification:

| Check | Exact command and result |
| --- | --- |
| Initial adapter reproduction | `node node_modules/vitest/vitest.mjs run src/infrastructure/adapters/llm/GroqAdapter.spec.ts --maxWorkers=1`: eight failed / 13 passed before the patch, reproducing request-profile and failure-classification gaps with mocked completions. This does not reproduce or identify the original live provider response. |
| Affected unit/orchestration | `node node_modules/vitest/vitest.mjs run src/infrastructure/adapters/llm/GroqAdapter.spec.ts src/infrastructure/adapters/llm/GroqAdapter.transport.spec.ts src/application/use-cases/expense/CorrectExpenseUseCase.spec.ts src/application/use-cases/expense/DispatchExpenseSemanticAction.spec.ts src/interfaces/workers/message.worker.spec.ts src/bootstrap/buildDependencies.spec.ts --maxWorkers=2`: 411 passed across six files, zero failures/skips. An earlier run had one obsolete worker-copy expectation, updated to the explicit failure copy. |
| Real workflow and SDK boundary | `RUN_POSTGRES_INTEGRATION=true node node_modules/vitest/vitest.mjs run tests/integration/semantic-router-expense-flows.integration.spec.ts --maxWorkers=1`: 78 passed, zero failures/skips. Three new cases pass the exact reported correction phrase through webhook/worker, real policies/use cases, the real OpenAI-compatible Groq SDK and disposable PostgreSQL/Redis, with mocked HTTP responses for success, truncation and 429. Success opens the exact parent-scoped presented list; failures preserve review/binding/deadline/queue/catalog and write no expense or spreadsheet row. One HTTP call per correction is asserted. |
| Ship checks | Direct local `tsc --noEmit` passed. Root ESLint initially reported one unnecessary test-only type assertion; it was removed without changing emitted test behavior. Final root ESLint exited 0 (existing typeless-package warning only); local Prettier checks over all six source/test paths passed. New/changed local links, final fingerprint and `git diff --check` validated; the index remains empty. Root lint/typecheck retain `src/` scope; integration TypeScript is executed by Vitest, not root typecheck. |

The final delta fingerprint is `74045658faf148f95b50940c6201ea7dd13b5388f2d04c1058ed4cc4be86ceea` across six changed/new source/test paths (sorted path, NUL, bytes, NUL), relative to the HEAD above; docs, graph artifacts and the owner's Compose edit are excluded. The bounded follow-up has 489 passing tests. The earlier 3,425-test full-suite result is historical and was not rerun for this patch. No measured coverage or live provider/chat success is claimed. A new actual case 2 Telegram trial remains required; the correction-call profile adjustment is not proof of the original failure category or provider quality.

## Corrected child trial accepted by owner (2026-12-05)

After the Groq correction/recovery patch, the owner reported that the repeated test completed successfully. This accepts the reported corrected unknown-child smoke case. No new transcript, per-step assertions, write counts or telemetry tuple were supplied, so this report does not close every category/child manual scenario, independent provider evaluation, earlier query/zero/high gates or release acceptance. The earlier failed observation remains historical evidence and is superseded for this reported smoke case only.

The owner asked what the next step would be and explicitly instructed not to begin it. The next functional master item is phase 5, multi-turn correction recovery; its separate implementation plan is not created or executed by this acceptance update. No application changes or new checks are claimed.

## Next step

When explicitly requested, prepare the separate master phase 5 correction-recovery plan, carrying forward the accepted corrected-child smoke and remaining manual/prerequisite/provider/release gates; do not begin implementation from this status update.
