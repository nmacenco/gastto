# Contextual conversation master plan

## Goal

Help users ask questions, choose options and recover from mistakes while registering an expense or configuring Gastto. Deliver each capability through the existing chat so users can try it before the next phase is specified.

## Context

The [product analysis](./conversational-tool-calling-analysis.md) describes a reproducible category selection loop. The separate generic correction error still needs runtime evidence. Investigate that incident independently.

Extend the existing [routing contract](../../../src/application/services/semantic-router/contracts.ts), [state policy](../../../src/application/services/semantic-router/policy.ts) and [context projection](../../../src/application/services/semantic-router/ProjectSemanticRouterInput.ts). The application owns data access, validation and transitions. Interpret at most one proposed operation per turn. Bind selections to displayed options and keep financial execution under deterministic application authorization. The current [confirmation contract](../../../docs/features/expense-confirmation.md) is the migration baseline; the target below replaces written confirmations with explicit interface actions per migrated scope.

Use the [architecture decisions](../../../docs/adr/adr.md), [incoming message routing](../../../docs/features/incoming-message-routing.md), [expense correction](../../../docs/features/expense-correction.md) and [settings flow](../../../docs/features/chat-spreadsheet-settings.md) when writing the derived plans.

## Target routing and action contract (2026-11-30)

The user agreed to record this direction now and migrate flows incrementally. This section specifies planned behavior, not an implemented change or rollout authorization. Complete the current help corrections and acceptance first, deliver phase 2a before phase 3, and apply the same contract as later phases migrate additional flows. Existing phase numbers and historical validation records remain stable.

- In a migrated state/substep with semantic routing enabled, admitted conversational text goes through the existing LLM router before intent is selected. Words, prefixes and short replies such as `sí`, `cancelar` or `configuración` do not create implicit bypasses. Questions, negations and mixed requests cannot acquire action authority through lexical matching.
- Typed interface actions go directly to application handlers without an LLM call. Use inline buttons carrying callback data, rather than reply-keyboard buttons that send ordinary text. Reuse the [inline keyboard port](../../../src/application/ports/output/inline-keyboard.port.ts) and [review presenter](../../../src/infrastructure/adapters/telegram/TelegramExpenseSummaryPresenter.ts) where appropriate; specify any required callback contracts in the derived plan.
- Save, deletion, financial retry execution and explicit draft discard require a current, application-issued button action in migrated scopes. A written request such as `guardalo` or `quiero cancelar` can offer or point to that control, but its semantic proposal cannot execute the consequential action. Reversible draft corrections and option selections may execute after their existing application checks and must present the updated result. Add no semantic confirmation authority.
- A callback still requires identity, operation ownership, state/substep, revision, successful presentation, expiry, lease and idempotency validation as applicable. Corrections invalidate obsolete controls. Reject old or repeated clicks safely. Buttons remain usable without the LLM provider, subject to the ordinary dependencies and authorization of their operation. Failed delivery cannot authorize an unseen control or automatically replay an effect.
- Identity, deduplication, account/access barriers, financial claims and per-user concurrency checks precede interpretation. Preserve the approved informational-help exception before OAuth; other effects retain their ordinary admission. Invalid inputs, protocol events, OAuth callbacks and pre-conversation access inputs are handled outside conversational interpretation, with their exact scopes documented.
- Keep only a small, enumerated set of formal protocol/recovery commands outside the LLM. Specify complete syntax, eligible states and effects; include a safe `/cancelar` escape for a cancellable flow when buttons or the LLM are unavailable. It must respect financial claims and cannot confirm a save, deletion or retry. Account entry such as `/start` and any retained setup commands need explicit entries in that inventory. Prefix matching and an open-ended category of "obvious commands" are not exceptions.
- Migration is explicit by state/substep/channel. Document temporary legacy written controls, their removal point and behavior for queued jobs and existing reviews. Off/shadow preserve the documented safe continuation for that migration stage and never execute a model proposal; rollback must not silently restore retired prefix heuristics or written financial authorization. Preserve the one-message immediate-undo boundary when replacing its command with a typed control; an inferred undo request still requires confirmation.

Before implementing the changed authorization/interaction contracts, the phase 2a plan must include a follow-up ADR to [ADR-023](../../../docs/adr/ADR-023-constrained-llm-semantic-router.md), canonical feature/copy updates and their indexes. This planning update does not rewrite implemented behavior in those documents.

## How to derive a phase plan

Read the linked product analysis, this roadmap, the preceding phase plan and its available chat trial results. Check the target branch for the actual contracts and feature flags. Record any missing prerequisite and distinguish observed behavior from proposed behavior. The analysis supplies the rationale and known incidents. The numbered roadmap supplies the delivery order.

For each new capability, trace one real Spanish message from the chat worker through the contextual model decision, allowed tool, application validation and structured result to the user-visible reply. For an interface action, also trace the direct callback path with zero router calls. Specify who supplies trusted identifiers, what state may change, and what happens on ambiguity, stale context or provider failure. A transcript plus dispatch evidence should demonstrate the intended route. Use additional model calls only when the phase requires them.

Read the [base analysis requirements for subplans](./conversational-tool-calling-analysis.md#requisitos-obligatorios-para-los-subplanes) and include:

- A matrix of states/substeps/channels, incoming text versus typed actions, router mode, allowed operations, authorization source and exact formal exceptions. Mark each scope as migrated, temporarily compatible or deferred; document access/setup inputs separately from conversational text.
- Public contracts for action presentation, opaque callback references, application results and user-facing copies; validity, supersession, failed delivery and duplicate handling belong to the same vertical slice. Both text and button selection must resolve against the actual displayed snapshot.
- The migration of written commands/confirmations, the behavior of `sí` and mixed replies, the formal escape path, model-outage recovery, and enabled/shadow/off rollback with jobs already queued. Validate the live lease and current context across admission, interpretation and dispatch, not only inside one async execution scope.
- Automated and Spanish chat evidence for text reaching the router, a valid click bypassing it, stale/repeated clicks having no effect, and critical controls working with the LLM unavailable. State what remains unimplemented; fixture agreement does not establish model accuracy.

Link each derived plan from its phase. At closure record the trial outcome, remaining friction and decisions relevant to the next planner alongside the link.

## Phases

### Progress reconciliation (2026-12-03)

Reviewed the derived plans and current source on `feat/contextual-help` at `c3317ed`. Checked tasks below record delivered implementation or historical verification explicitly recorded in those plans; they do not close a phase's remaining acceptance. No application checks, live provider calls or chat trials were run for this documentation update.

The phase 2a row also incorporates the separate regression verification performed on 2026-12-04, recorded below.

| Master phase | Implementation evidence | Remaining acceptance / work |
| --- | --- | --- |
| 1. First category tool | Implemented; the derived plan records automated PostgreSQL/Redis workflow checks, lint and typecheck. | Actual category-label replies, continued correction and explicit save in the candidate chat remain pending. Synthetic adapter proposals do not close that trial. |
| 2. Contextual help | Both review and idle slices implemented, including the recorded correction and queue-feedback follow-ups; historical automated checks are recorded in the derived plan. | Complete Spanish help/undo and idle/setup trials, observe the latest queue feedback, and resolve independent evaluation/promotion gates. The reported review-help and FIFO transcripts provide partial live evidence only. |
| 2a. Explicit review controls | Normal Telegram review implemented in slice 1; feature/ADR and focused automated results are recorded. The two 2026-12-03 regressions were corrected on 2026-12-04: all 45 expense workflows, 7 control workflows and 310 worker tests passed. | Zero/high-amount slice 2 is unimplemented. Three local smoke cases passed according to the user; complete Spanish scripts, a new full-suite run and release acceptance remain pending. See the [regression correction](../2026_12_01-review_routing_and_explicit_controls/2026_12_01-review_routing_and_explicit_controls-plan.md#integration-regression-correction-2026-12-04). |
| 3. Current data queries | Both read-only query slices implemented on 2026-12-04 under the renewed execution instruction; 56 expense workflows and a 400-case affected follow-up passed. The user subsequently reported successful zero/normal review query smoke checks, including the corrected written zero-stage continuation. | Broader idle/high-amount, failure/outage/rollback chat acceptance and release gates remain pending. The derived plan records the material prerequisite deviation: zero/high authorization still belongs to incomplete 2a. A full-suite pass is not claimed. |
| 4. Natural option selection | Both category and parent-scoped child implementation slices are delivered under the explicit full-plan instruction; the [derived plan](../2026_12_04-natural_option_selection/2026_12_04-natural_option_selection-plan.md#phase-2-implementation-evidence-2026-12-05) records source, scope and verification. | Automated child selection, callbacks, stale-parent/member, delivery, ownership, FIFO and mode-rollback evidence is recorded there. Actual category/child Telegram trials, independent provider evaluation, earlier zero/high/query gates and release acceptance remain open. |

Planning phase 4 can proceed while these gates remain open. It does not complete phases 1/2/2a/3, authorize implementation out of order or enable rollout. Historical observations below remain as provenance and must be read with this current status.

Write and link a separate implementation plan when starting each phase. Each derived plan names the affected states, typed inputs and outcomes, user-facing messages, tests, manual chat script and rollback path. Record findings from the previous chat trial before fixing the next scope. Phase 2a follows help acceptance and precedes current-data queries. Correction recovery builds on selection. Settings entry builds on the distinction between help and action. Migrate each subsequent flow under the shared contract rather than postponing routing and button work until the end.

For each delivery, exercise Spanish paraphrases through the worker, test ambiguous and duplicate messages, run `pnpm test`, and update the relevant feature document and index. Use the existing [evaluation process](../../../docs/features/semantic-router-evaluation.md) to compare repeated invalid replies, turns per completed expense, completion, latency and cost against the initial flow. Check unintended writes separately. Expand semantic coverage by cohort and verify that switching it off lets active users continue.

### 1. First model-requested tool in expense review

Deliver a complete read-only turn through the existing semantic router. See the [phase 1 implementation plan](../2026_11_28-category_choice_recovery/2026_11_28-category_choice_recovery-plan.md).

- [x] For eligible free text during expense review, let the model request the typed category-list tool. Validate the current turn, resolve the user's active catalog and reply from the structured result.
- [ ] Ask “¿Qué categorías tengo?” and a paraphrase. Verify the actual catalog, one authorized tool invocation per accepted request, and continued access to the same expense review.
- [x] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [x] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### 2. Contextual help

Answer procedural questions from `IDLE` and compatible active-flow states using the capabilities available in the current state. Users do not need to start registering an expense to ask for help.

See the [contextual help implementation plan](../2026_11_29-contextual_help/2026_11_29-contextual_help-plan.md), created on 2026-11-29 with approved contracts and two delivery slices: expense review first, then idle including incomplete setup. Both delivery slices have been implemented after the user renewed execution and requested all phases. Automated and live evidence are tracked in the derived plan; the preceding category-query live-chat acceptance and contextual-help chat trials remain pending release/closure gates. No live validation is claimed by this link.

- [x] Extend the semantic decision and dispatcher with a read-only help operation. Derive guidance from supported product actions.
- [x] From `IDLE`, answer “¿Qué puedo configurar?” with the actual supported settings and how to access them. Explain missing setup prerequisites when applicable. An informational question must not open settings, modify configuration or start an expense flow.
- [x] Define the compatible active-flow states in the derived plan. Explain state-specific restrictions while preserving the current draft, pending step and confirmation binding.
- [ ] During review ask “¿Cómo cambio de hoja?”. Verify that the reply explains the procedure and the need to finish or cancel the expense. Continue correcting the same draft.
- [ ] From `IDLE`, ask “¿Qué puedo configurar?” and a paraphrase without registering an expense first. Verify grounded guidance, an unchanged `IDLE` state and no configuration mutation. Repeat without completed setup and verify actionable prerequisite guidance.
- [x] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### 2a. Shared routing and explicit action controls

Deliver the target interaction contract through expense review before expanding semantic capabilities further. Derive and link a dedicated implementation plan after phase 2 acceptance. Its first runnable slice must let the user ask a free-text question and then explicitly confirm or discard the same current review through buttons. Valid controls must also work when the LLM is unavailable. This phase does not require converting every onboarding/settings screen first.

See the [review routing and explicit controls plan](../2026_12_01-review_routing_and_explicit_controls/2026_12_01-review_routing_and_explicit_controls-plan.md), prepared at the user's request on 2026-12-01 while preceding live acceptance remains pending. The user approved two delivery slices and their contracts: normal Telegram review with explicit controls/recovery, then zero/high-amount review and migration closure. Slice 1 was subsequently implemented on 2026-12-02; its execution evidence and remaining integration/chat gates are recorded below. Slice 2 and complete phase 2a acceptance remain pending.

- [ ] Inventory current bypasses and controls by state/substep/channel. Define the initial migrated review scope, the finite formal-command exceptions, temporary compatibility and the owners of later undo, retry, settings and onboarding migrations. Create the follow-up ADR and feature documentation required by the target contract.
- [ ] Reuse or extend the application-owned presentation/callback contracts for explicit actions. Bind controls to the current operation and presented revision, with stage-specific zero/high-amount authorization, expiry, duplicate rejection and safe delivery recovery. Keep provider-specific details in channel adapters.
- [ ] Route admitted review text through the existing semantic router in enabled mode. Remove lexical prefix bypasses; `Para cambiar de hoja, ¿qué tengo que hacer?`, negated cancellation and mixed affirmation/correction must preserve the draft until a validated correction or explicit action occurs.
- [ ] Migrate review save/discard authorization to current typed buttons. Written `sí`, `guardalo` and cancellation requests must follow the documented semantic response without saving or discarding. Preserve draft data, confirmation stages, deadlines, queue order and one-message undo consumption across informational turns; identify any guarded security-housekeeping revision changes.
- [ ] Provide the enumerated formal escape and current-control recovery when the model times out or buttons cannot be delivered. A valid click must reach the handler with zero router calls. Retain identity/access/financial barriers and live lease ownership across the full worker handoff.
- [ ] Test text routing, failed/invalid model output, changed context or lease during admission, valid/stale/expired/repeated buttons, failed presentation, existing reviews and queued jobs across enabled/shadow/off. Record metadata-only proposal versus dispatch evidence and verify no unauthorized append, delete, draft discard or replay.
- [ ] Run the real Spanish review trial and `pnpm test`. Verify help and mixed replies preserve the review, a deliberate button saves once, an old button cannot act on the corrected review, and cancellation/recovery remain usable without the LLM. Update canonical docs, indexes, evaluation versions and the migration matrix with observed results.
- [ ] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

Phase 2a execution update (2026-12-02): the [derived plan's phase 1 evidence](../2026_12_01-review_routing_and_explicit_controls/2026_12_01-review_routing_and_explicit_controls-plan.md#phase-1-execution-evidence-2026-12-02) records normal Telegram review implementation, current-button authorization, exact recovery commands, delivery validation and live execution-ownership guards. Automated checks recorded 3036 passing tests and a final 310-test worker follow-up; lint/typecheck and both offline fixture splits passed. Two container-setup suites failed and 226 tests were skipped without Docker, including 45 expense workflow cases. PostgreSQL/Redis and actual Spanish-chat acceptance remain pending; zero/high review is still the next implementation slice. These results do not complete master 2a, authorize rollout or lift phase 3's prerequisite.

Local acceptance update (2026-12-04): the user reports that the three proposed normal-review smoke cases passed: text cannot save/discard, corrected controls supersede older ones, and recovery/cancellation preserves FIFO continuation. See the [reported manual acceptance](../2026_12_01-review_routing_and_explicit_controls/2026_12_01-review_routing_and_explicit_controls-plan.md#local-manual-acceptance-reported-2026-12-04) for scope and provenance. The two reproduced PostgreSQL/Redis workflow failures were subsequently resolved through the [separate regression correction](../2026_12_01-review_routing_and_explicit_controls/2026_12_01-review_routing_and_explicit_controls-plan.md#integration-regression-correction-2026-12-04). The manual report does not confirm the optional router-off trial, complete the full Spanish scripts or deliver zero/high slice 2. Master 2a and the query prerequisite remain open.

### 3. Current data queries

Let users inspect their active configuration from `IDLE` and compatible active-flow states after phase 2a acceptance. A pending expense is not a prerequisite for personal data queries. Apply the shared routing contract to each scope added here.

See the [current-data queries implementation plan](../2026_12_01-current_data_queries/2026_12_01-current_data_queries-plan.md), created on 2026-12-01 with two selected delivery phases: active categories from idle and expense review, followed by the configured destination from both states. Both slices were implemented on 2026-12-04 after the user renewed full execution. The [execution baseline reconciliation](../2026_12_01-current_data_queries/2026_12_01-current_data_queries-plan.md#execution-baseline-reconciliation-2026-12-04) records the deviation from the original prerequisite and preserves zero/high authorization as pending 2a work. Automated query evidence does not establish full phase 2a acceptance, live chat or rollout approval.

- [x] Extend the phase 1 query path to the active destination sheet, explicitly include `IDLE`, and define additional compatible states in the derived plan. Reuse the category tool and resolve the active configuration from the authenticated user. Distinguish missing configuration, an empty catalog, unavailable data and successful results.
- [x] From `IDLE`, answer “¿Qué categorías tengo?” and “¿Qué hoja estoy usando?” using the user's actual active catalog and destination. When no spreadsheet is configured, explain the required setup rather than inventing values or starting a flow automatically.
- [x] Ask “¿Qué categorías tengo?” and “¿Qué hoja estoy usando?”. Compare the replies with the configured values and continue the pending expense.
- [ ] Repeat both queries and paraphrases from `IDLE` without starting an expense. Verify the user's actual values, exclusion of foreign or inactive catalog entries, unchanged conversation state and no financial or configuration writes. Cover missing configuration, empty catalog and unavailable data.
- [x] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [x] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

Manual smoke update (2026-12-04): the user reported success for both queries during zero-amount and normal review, written zero acceptance followed by the same summary without saving, and cancellation of the test expense. The checked review-query task reflects that report; no exact values, transcript or new dispatch telemetry were supplied. See the [bounded acceptance record](../2026_12_01-current_data_queries/2026_12_01-current_data_queries-plan.md#manual-smoke-acceptance-reported-2026-12-04). Idle/high-amount, failure/outage/rollback, full-suite and separate phase 2a authorization gates remain open.

### 4. Natural option selection

Resolve references against the ordered list actually shown. Include the reported “elegir Nombre” loop: explain an invalid choice with a real available example and preserve the pending choice.

See the [natural option selection plan](../2026_12_04-natural_option_selection/2026_12_04-natural_option_selection-plan.md), approved on 2026-12-04 with two vertical slices: category choices, then parent-scoped subcategory choices. Each includes natural text through the existing router, inline buttons against the same successfully presented ordered snapshot, guarded selection, recovery, tests and documentation. Catalog-addition consent remains independent temporary compatibility assigned to phase 5. This planning approval does not authorize implementation, waive preceding gates or close any chat/release acceptance.

- [x] Extend the existing selection contract to pending category and subcategory choices. Validate the revision, active ID and parent. Ask for clarification when a reference has multiple matches.
- [x] Offer typed option buttons where useful and resolve clicks and natural references against the same displayed list. A click bypasses the router; ordinary written numbers, labels and ordinals follow the migrated conversational-text contract. Preserve independent confirmation for catalog creation or other consequential changes.
- [ ] Ask to use “la primera” and check the displayed summary against the first offered label. Repeat with “esa” when two choices are plausible and verify that the bot asks which one.
- [x] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

Full-plan execution update (2026-12-05): both implementation slices are delivered in the current checkout; see the linked phase 2 record. Spanish webhook/worker tests use disposable PostgreSQL/Redis and controlled provider responses. Final complete validation passed 3,425 tests in 233 files, with no failures/skips, plus lint/typecheck and 381/59 offline replays; local executable equivalents were used because pnpm could not launch. Actual Spanish bot trials remain unperformed, so the manual trial task and prior prerequisite/release gates remain open. The next master phase is not authorized by this two-phase subplan execution.

Local trial follow-up (2026-12-05): the owner reported that unknown-child correction returned only review-control guidance. Telemetry shows correction dispatch failed before the choice list; actual phase 2 acceptance is therefore still open. The [bounded Groq correction/recovery patch](../2026_12_04-natural_option_selection/2026_12_04-natural_option_selection-plan.md#reported-child-trial-correction-failure-2026-12-05) records 489 passing affected tests, private diagnostic improvements and the required real retry, without claiming the original provider error category or a new full-suite result.

Owner smoke acceptance (2026-12-05): after the correction-profile fix, the owner reported the repeated child trial completed successfully. See the [bounded acceptance record](../2026_12_04-natural_option_selection/2026_12_04-natural_option_selection-plan.md#corrected-child-trial-accepted-by-owner-2026-12-05). This accepts that corrected smoke case, not every prior manual/provider/release gate. The owner explicitly requested identification of the next step only; no phase 5 plan or implementation is started.

### 5. Multi-turn correction recovery

Carry a requested child through resolution of an unknown parent.

See the [multi-turn correction recovery plan](../2026_12_05-multi_turn_correction_recovery/2026_12_05-multi_turn_correction_recovery-plan.md), approved on 2026-12-05 with two implementation phases and their contracts: retain and complete the originating correction through parent/child resolution, then migrate independent Telegram catalog-addition consent to current presented controls. The plan carries forward the accepted corrected-child smoke and the remaining phase 2a/query/manual/provider/release gates. The owner subsequently requested full-plan implementation without stops. Both implementation slices are delivered in the working tree with evidence in the subplan. The owner reported all proposed Spanish functional/operator checks passed on 2026-12-06; independent provider evaluation, budgets and release promotion remain open and no rollout is authorized.

- [x] Extend the persisted correction payload to retain the requested child and other pending edits. Read older payloads safely. Resolve the child within the chosen parent and use the existing separate confirmation for catalog additions.
- [x] Apply the explicit-action contract to catalog-addition confirmation in this flow and present fresh expense controls after correction. Document temporary compatibility and reject controls from an earlier parent/child resolution.
- [x] Request an unknown parent and a named child together. Select an existing parent. Verify that the bot resolves or offers the child under that parent and presents the entire revised expense for confirmation.
- [x] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [x] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

Implementation evidence includes deterministic multi-field parent/child continuation, independent delivered catalog consent, 40 disposable PostgreSQL commit cases and 86 real PostgreSQL/Redis expense workflows. The chat task above is accepted by the owner's 2026-12-06 report that all proposed manual checks passed; see the [manual acceptance record](../2026_12_05-multi_turn_correction_recovery/2026_12_05-multi_turn_correction_recovery-plan.md#owner-reported-manual-acceptance-2026-12-06). This is owner-reported evidence without a supplied transcript/runtime tuple or quantitative evaluation. Independent provider/budget/release gates and earlier prerequisite migrations remain open. The continuation checkpoint is satisfied by the explicit full-plan instruction.

### 6. Entry into settings

Recognize an explicit request to enter or change settings from `IDLE` and respect the active expense. Keep informational help and data queries from phases 2 and 3 separate from requests to act.

See the [contextual settings entry plan](../2026_12_06-contextual_settings_entry/2026_12_06-contextual_settings_entry-plan.md), approved on 2026-12-06 with two implementation phases and their contracts: contextual idle entry with protected active expenses, then the complete Telegram sheet-change path within the current Google file using grounded choices and current presented confirmation controls. Other settings branches and channels remain explicit phase-7 compatibility scopes. The original approval covered planning; the later implementation and bounded local acceptance are recorded below. Earlier provider/budget/migration gates stay open.

- [x] Route an eligible request from idle to the settings flow. During a pending expense explain the valid next step for its state. Keep one active process and require a fresh settings request after finishing or cancelling.
- [x] Provide a typed settings entry where appropriate and migrate the ordinary written `configuración` shortcut under the shared text-routing contract. Apply bound controls to consequential settings confirmations in the scope delivered here; enumerate any formal setup/recovery exceptions.
- [x] Distinguish “¿Qué puedo configurar?” and “¿Qué categorías tengo?” from an explicit request such as “Quiero cambiar de hoja”. The questions remain read-only; only an eligible explicit request enters the settings flow. Clarify ambiguous or mixed requests before acting.
- [ ] Say “Quiero cambiar de hoja” during review. Verify that the draft remains available. Cancel it, verify that settings do not open automatically, then repeat the request from idle and select the destination through settings.
- [x] Record the owner's acceptance of the corrected local changes after fixing WhatsApp compatibility and local routing admission, without inferring completion of the broader scripted/operator cases.
- [x] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [x] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

Implementation update (2026-12-06): both slices were delivered under the owner's explicit full-plan instruction. The linked subplan records current presented entry/menu/sheet controls, preserved expense/FIFO state, independent transactional destination consent and committed-result recovery. Final lint/typecheck passed through installed Node executables, the complete suite passed 3,431 tests with 118 skipped, and all 16 changed PostgreSQL activation cases passed explicitly; the subplan records exact commands, source and limits. Actual Spanish/operator trials, independent provider evaluation/budgets and promotion remain pending. The implementation instruction satisfies the continuation checkpoint and does not authorize master phase 7 or rollout.

Owner local acceptance (2026-12-07): following the WhatsApp scope regression fix and the local Compose override correction, the owner reported that the changes are working. The [bounded acceptance record](../2026_12_06-contextual_settings_entry/2026_12_06-contextual_settings_entry-plan.md#owner-reported-local-acceptance-2026-12-07) accepts the corrected local experience. The off/disabled configuration issue is resolved for that reported trial. No per-case transcript/runtime tuple or operator failure-injection evidence was supplied; the active-expense/FIFO script above, remaining broad manual coverage and independent provider/budget/release gates remain open. The next roadmap item is phase 7 planning; this report does not authorize its implementation or rollout.

### 7. Expansion through onboarding and settings

Extend coverage one interaction at a time using friction observed during the earlier trials.

Planning handoff (2026-12-07): carry forward phase 6's accepted local changes and its remaining evidence limits. A candidate first slice is the deferred settings file-change path, reusing the completed sheet candidate's grounding, presentation and final-consent contracts. Confirm priority and prerequisites in the derived plan; this recommendation does not approve the scope or close earlier zero/high review-control, undo/retry, provider or release gates.

Approved first subplan (2026-12-07): the owner selected the [contextual settings file-change plan](../2026_12_07-contextual_settings_file_change/2026_12_07-contextual_settings_file_change-plan.md), with one implementation phase covering Telegram recent files, name search and supported links through full candidate review and current presented activation. The approved contracts preserve existing sheet, WhatsApp and replacement-account compatibility. This approves the plan document only; implementation requires a separate instruction. Remaining phase-6 operator/provider evidence and earlier prerequisite/release gates stay open. Other phase-7 interactions remain deferred rather than included implicitly.

Onboarding subplan (2026-12-12): the [contextual onboarding controls plan](../2026_12_12-contextual_onboarding_controls/2026_12_12-contextual_onboarding_controls-plan.md) adds bound Telegram buttons for provider, file, sheet, column mapping, categories and payment methods ([ADR](../../../docs/adr/2026-12-12-bind-onboarding-controls.md)).
- Typed onboarding replies remain valid by owner decision, a documented exception to button-only consent for this scope.
- Still deferred: an OAuth URL button, the `no-header` and `empty-sheet-confirm` substeps, and WhatsApp interactive messages.
- The same plan fixes the `EXPENSE_CORRECTING` written-correction loop introduced by the undo/retry enablement.
- Manual and PostgreSQL acceptance are pending.

- [ ] Choose the next substep from trial evidence. Define its allowed actions, reference data, fallback and confirmation rules in the derived plan. Record the observed result before expanding again.
- [ ] Migrate remaining undo/retry controls and prioritized onboarding/settings substeps using the phase 2a contracts. Each delivered flow includes its natural-text path, typed controls, failed-delivery/model-outage recovery and removal of temporary written-action bypasses. Preserve existing immediate-undo eligibility and retry limits; a semantic request never authorizes deletion or an append.
- [ ] For a mapping proposal, ask how to change a column. Verify that the bot explains the available action and preserves the proposal. Complete the step through its normal confirmation. Repeat the trial for each selected substep.
- [ ] Close the master with an audited state/substep/channel matrix and exact formal-command inventory. List deferred scopes and remaining legacy paths explicitly; do not claim universal semantic coverage from incremental trials. Resolve or explicitly defer each inventory item with its destination plan and acceptance evidence.
- [ ] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

File-change implementation handoff (2026-12-07): the owner invoked the single-phase subplan. The working implementation adds grounded recent/search/link discovery, v2 presented file consent, fresh mapping, atomic version activation/receipts and legacy compatibility. See its execution evidence for passing automated batches, disclosed conditional skips and remaining manual/provider/budget/release gates. This bounded delivery does not complete the other phase-7 migrations or close earlier gates.

Column-remapping subplan (2026-12-08): following the reported `Medio de pago culumna 1` failure during a settings destination change, the owner approved the [contextual settings column remapping plan](../2026_12_08-contextual_settings_column_remapping/2026_12_08-contextual_settings_column_remapping-plan.md) with two phases: contextual column assignments validated against the reviewed candidate, then payment-column readiness and coherent recovery. Both phases and a later review correction for oversized payment reviews are implemented, with their automated evidence in the subplan's [execution record](../2026_12_08-contextual_settings_column_remapping/execution-evidence.json). The owner's review of phase 2 and the [manual Telegram acceptance](../2026_12_08-contextual_settings_column_remapping/manual-acceptance.md) for both file and sheet changes are pending. This subplan supplies the delivery for the "ask how to change a column" trial below, but that trial has not been run.

Undo/retry planning handoff (2026-12-08): the owner selected the undo and retry control migration with intermediate granularity (two slices: undo, then save retry). The derived plan is [contextual undo and retry controls](../2026_12_08-contextual_undo_retry_controls/2026_12_08-contextual_undo_retry_controls-plan.md). It is a planning deliverable only; implementation, rollout and the remaining prerequisite gates stay open.

Undo/retry execution update (2026-12-09): the subplan's execution record states that both phases were implemented under the owner's full-plan instruction, and the changes are committed in `8151494` (Telegram financial-control presenter, `financial-control-callback` parsing, worker callback handling, retry/undo use-case changes, [ADR 2026-12-08](../../../docs/adr/2026-12-08-bind-undo-and-retry-controls.md) and feature updates). The subplan's checklist is inconsistent with that record: most phase 2 implementation tasks remain unchecked, and lint/typecheck are unchecked in both phases without recorded results. Recorded deviations: written undo/confirm/cancel in migrated Telegram scope returns deterministic guidance without a router call; the formal escape reuses the existing exact cancel words rather than a new `/cancelar`; WhatsApp keeps its legacy written path. New PostgreSQL/Redis cases for the typed controls, the Spanish Telegram script and a live provider trial are pending. Reconcile the subplan checklist against source and run lint/typecheck before marking the master undo/retry task.

## Next step

Status reconciliation (2026-12-09): phase 7 has three derived subplans, all implemented, and none has recorded Spanish chat acceptance. No new phase-7 subplan is needed before these trials. No checks, provider calls or chat trials were run for this documentation update.

| Phase-7 subplan | Implementation | Remaining acceptance / work |
| --- | --- | --- |
| [Settings file change](../2026_12_07-contextual_settings_file_change/2026_12_07-contextual_settings_file_change-plan.md) | Implemented 2026-12-07; lint/typecheck and automated evidence recorded | Spanish/operator trials 1–8 in the subplan, provider/budget/release gates |
| [Column remapping](../2026_12_08-contextual_settings_column_remapping/2026_12_08-contextual_settings_column_remapping-plan.md) | Both phases plus the oversized-review correction implemented; lint/typecheck recorded | Owner review of phase 2, [manual acceptance](../2026_12_08-contextual_settings_column_remapping/manual-acceptance.md) for file and sheet changes, provider/budget/release gates |
| [Undo and retry controls](../2026_12_08-contextual_undo_retry_controls/2026_12_08-contextual_undo_retry_controls-plan.md) | Committed in `8151494` according to its execution record | Reconcile its checklist, record lint/typecheck, new PostgreSQL/Redis cases, Spanish Telegram script, provider trial |

Next, in order:

1. Reconcile the undo/retry subplan checklist against source and run `pnpm run lint` and `pnpm run typecheck`.
2. Run the pending Spanish Telegram trials of the three subplans (the column-remapping script covers the master's "ask how to change a column" trial). Record outcomes and remaining friction here before choosing another substep.
3. Close the master with the audited state/substep/channel matrix and exact formal-command inventory. Resolve or explicitly defer each remaining scope (for example onboarding substeps, WhatsApp legacy written paths, the deterministic written-undo guidance) with its destination plan.

Still open outside phase 7: phase 2a slice 2 (zero/high-amount review controls) is unimplemented and remains a carried prerequisite for phases 3–6. Earlier manual/provider/budget/release gates also stay open.


## Phase 1 validation observations (2026-11-28)

- Baseline: the phase 1 worktree had expense review semantic dispatch but no category-list action. This is source evidence; no pre-change live chat transcript or production telemetry was supplied.
- Implementation: the parameterless category query uses the existing structured decision, enabled rollout, snapshot validation and worker dispatch. Replies use active labels returned by the authenticated user's configured catalog.
- Automated trial: controlled model responses exercise the contract and application flow. Database-backed webhook tests are included for both Spanish queries, catalog isolation, mixed requests, review preservation, later correction/confirmation and rollout rollback. The 16 PostgreSQL/Redis webhook-to-worker tests passed; execution details are recorded in the derived phase 1 plan.
- Live trial: pending. No live provider/chat trial has been performed by the agent. The user was asked to run the configured chat with two known active labels and share replies plus metadata-only proposal/dispatch telemetry. No secrets were accessed and no production data was written. Do not treat phase 1 as complete or proceed to phase 2 until this evidence is recorded.

- Final phase 1 implementation checks: lint and typecheck passed; full suite passed with 2,817 passing and 50 skipped tests. The 16 expense webhook integration tests ran against PostgreSQL/Redis. This completes automated implementation validation, not the pending live trial.

- User-reported chat attempt: after “restaurante 50 euros TC”, “Cuales son mis categorias?” returned the existing review reminder instead of category labels. Runtime inspection showed `gastto-local-app-1` mounting `/home/nicolasmacenco/NICO/gastto/src` at `/app/src`; that checkout lacks `ListExpenseCategories`. The implementation is in `gastto-phase-1` on `feat/contextual-conversation-phase-1`. This attempt exercised the older checkout, so the implemented feature's live trial remains pending. No configuration secrets were read and the running stack was not changed.

- Local follow-up (2026-11-29): the current application logs reported `semantic-contract-v3` / `semantic-policy-v4` with `mode: off`, `policyOutcome: disabled`, and no model proposal. Added the explicit `compose.local.semantic.yml` trial override to enable review routing with full cohort and sampling while retaining the private environment file. Local Redis was inspected and reconciled with the app stopped (7 orphaned jobs removed, no active or unresolved work); app HTTP health then passed. Real adapter calls using synthetic review context for “cuales son mis categorias?” and “Quiero saber mis categorias” both failed with `PROVIDER_ERROR`. A metadata-only diagnostic confirmed OpenAI HTTP 401 `invalid_api_key`. The shared extraction provider is Groq; the semantic router uses its separate OpenAI credential. Live category-list acceptance remains blocked until the operator corrects that credential and repeats the chat trial. No secret values were printed or environment files edited.

- Shared-provider correction (2026-11-29): runtime routing now resolves the same `LLM_PROVIDER`, model and credential as extraction/correction/generation. Legacy per-router provider/model values are ignored, including the previously configured OpenAI selection. The existing local process restarted with `semantic_router_provider_selection` reporting `groq` / `openai/gpt-oss-20b`; HTTP health passed. Real calls through the configured adapter for “cuales son mis categorias?” and “Quiero saber mis categorias” both proposed `list_expense_categories` with runtime prompt `semantic-router-v5`, without changing the private environment or requiring a valid OpenAI key. This supersedes the prior OpenAI-credential blocker. Final checks passed: lint, typecheck and the full suite (3,081 tests passed, 79 skipped; 216 files passed, 13 skipped). Four provider HTTP contracts are covered with mocked networking; only the configured Groq model was exercised live. The final chat trial still needs actual category-label replies and a subsequent explicit confirmation in the bot.
