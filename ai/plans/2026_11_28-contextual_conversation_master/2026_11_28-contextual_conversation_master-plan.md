# Contextual conversation master plan

## Goal

Help users ask questions, choose options and recover from mistakes while registering an expense or configuring Gastto. Deliver each capability through the existing chat so users can try it before the next phase is specified.

## Context

The [product analysis](./conversational-tool-calling-analysis.md) describes a reproducible category selection loop. The separate generic correction error still needs runtime evidence. Investigate that incident independently.

Extend the existing [routing contract](../../../src/application/services/semantic-router/contracts.ts), [state policy](../../../src/application/services/semantic-router/policy.ts) and [context projection](../../../src/application/services/semantic-router/ProjectSemanticRouterInput.ts). The application owns data access, validation and transitions. Interpret at most one proposed operation per turn. Bind selections to displayed options and keep financial execution behind the current [confirmation contract](../../../docs/features/expense-confirmation.md).

Use the [architecture decisions](../../../docs/adr/adr.md), [incoming message routing](../../../docs/features/incoming-message-routing.md), [expense correction](../../../docs/features/expense-correction.md) and [settings flow](../../../docs/features/chat-spreadsheet-settings.md) when writing the derived plans.

## How to derive a phase plan

Read the linked product analysis, this roadmap, the preceding phase plan and its available chat trial results. Check the target branch for the actual contracts and feature flags. Record any missing prerequisite and distinguish observed behavior from proposed behavior. The analysis supplies the rationale and known incidents. The numbered roadmap supplies the delivery order.

For each new capability, trace one real Spanish message from the chat worker through the contextual model decision, allowed tool, application validation and structured result to the user-visible reply. Specify who supplies trusted identifiers, what state may change, and what happens on ambiguity, stale context or provider failure. A transcript plus dispatch evidence should demonstrate the intended route. Exact commands and controlled financial confirmations keep their existing paths. Use additional model calls only when the phase requires them.

Link each derived plan from its phase. At closure record the trial outcome, remaining friction and decisions relevant to the next planner alongside the link.

## Phases

Write and link a separate implementation plan when starting each phase. Each derived plan names the affected states, typed inputs and outcomes, user-facing messages, tests, manual chat script and rollback path. Record findings from the previous chat trial before fixing the next scope. Start with phase 1. Help and data queries build on that foundation. Correction recovery builds on selection. Settings entry builds on the distinction between help and action.

For each delivery, exercise Spanish paraphrases through the worker, test ambiguous and duplicate messages, run `pnpm test`, and update the relevant feature document and index. Use the existing [evaluation process](../../../docs/features/semantic-router-evaluation.md) to compare repeated invalid replies, turns per completed expense, completion, latency and cost against the initial flow. Check unintended writes separately. Expand semantic coverage by cohort and verify that switching it off lets active users continue.

### 1. First model-requested tool in expense review

Deliver a complete read-only turn through the existing semantic router. See the [phase 1 implementation plan](../2026_11_28-category_choice_recovery/2026_11_28-category_choice_recovery-plan.md).

- [ ] For eligible free text during expense review, let the model request the typed category-list tool. Validate the current turn, resolve the user's active catalog and reply from the structured result.
- [ ] Ask “¿Qué categorías tengo?” and a paraphrase. Verify the actual catalog, one authorized tool invocation per accepted request, and continued access to the same expense review.
- [ ] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### 2. Contextual help

Answer procedural questions using the capabilities available in the current state.

- [ ] Extend the semantic decision and dispatcher with a read-only help operation. Derive guidance from supported product actions.
- [ ] During review ask “¿Cómo cambio de hoja?”. Verify that the reply explains the procedure and the need to finish or cancel the expense. Continue correcting the same draft.
- [ ] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### 3. Current data queries

Let users inspect their active configuration while continuing the conversation.

- [ ] Extend the phase 1 query path to the active destination sheet and additional eligible states. Reuse the category tool. Distinguish empty, unavailable and successful results.
- [ ] Ask “¿Qué categorías tengo?” and “¿Qué hoja estoy usando?”. Compare the replies with the configured values and continue the pending expense.
- [ ] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### 4. Natural option selection

Resolve references against the ordered list actually shown. Include the reported “elegir Nombre” loop: explain an invalid choice with a real available example and preserve the pending choice.

- [ ] Extend the existing selection contract to pending category and subcategory choices. Validate the revision, active ID and parent. Ask for clarification when a reference has multiple matches.
- [ ] Ask to use “la primera” and check the displayed summary against the first offered label. Repeat with “esa” when two choices are plausible and verify that the bot asks which one.
- [ ] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### 5. Multi-turn correction recovery

Carry a requested child through resolution of an unknown parent.

- [ ] Extend the persisted correction payload to retain the requested child and other pending edits. Read older payloads safely. Resolve the child within the chosen parent and use the existing separate confirmation for catalog additions.
- [ ] Request an unknown parent and a named child together. Select an existing parent. Verify that the bot resolves or offers the child under that parent and presents the entire revised expense for confirmation.
- [ ] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### 6. Entry into settings

Recognize a request to change settings and respect the active expense.

- [ ] Route an eligible request from idle to the settings flow. During a pending expense explain the valid next step for its state. Keep one active process and require a fresh settings request after finishing or cancelling.
- [ ] Say “Quiero cambiar de hoja” during review. Verify that the draft remains available. Cancel it, verify that settings do not open automatically, then repeat the request from idle and select the destination through settings.
- [ ] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### 7. Expansion through onboarding and settings

Extend coverage one interaction at a time using friction observed during the earlier trials.

- [ ] Choose the next substep from trial evidence. Define its allowed actions, reference data, fallback and confirmation rules in the derived plan. Record the observed result before expanding again.
- [ ] For a mapping proposal, ask how to change a column. Verify that the bot explains the available action and preserves the proposal. Complete the step through its normal confirmation. Repeat the trial for each selected substep.
- [ ] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

## Next step

Use the linked phase 1 plan to deliver the category query through the real chat entry point.


## Phase 1 validation observations (2026-11-28)

- Baseline: the phase 1 worktree had expense review semantic dispatch but no category-list action. This is source evidence; no pre-change live chat transcript or production telemetry was supplied.
- Implementation: the parameterless category query uses the existing structured decision, enabled rollout, snapshot validation and worker dispatch. Replies use active labels returned by the authenticated user's configured catalog.
- Automated trial: controlled model responses exercise the contract and application flow. Database-backed webhook tests are included for both Spanish queries, catalog isolation, mixed requests, review preservation, later correction/confirmation and rollout rollback. The 16 PostgreSQL/Redis webhook-to-worker tests passed; execution details are recorded in the derived phase 1 plan.
- Live trial: pending. No live provider/chat trial has been performed by the agent. The user was asked to run the configured chat with two known active labels and share replies plus metadata-only proposal/dispatch telemetry. No secrets were accessed and no production data was written. Do not treat phase 1 as complete or proceed to phase 2 until this evidence is recorded.

- Final phase 1 implementation checks: lint and typecheck passed; full suite passed with 2,817 passing and 50 skipped tests. The 16 expense webhook integration tests ran against PostgreSQL/Redis. This completes automated implementation validation, not the pending live trial.

- User-reported chat attempt: after “restaurante 50 euros TC”, “Cuales son mis categorias?” returned the existing review reminder instead of category labels. Runtime inspection showed `gastto-local-app-1` mounting `/home/nicolasmacenco/NICO/gastto/src` at `/app/src`; that checkout lacks `ListExpenseCategories`. The implementation is in `gastto-phase-1` on `feat/contextual-conversation-phase-1`. This attempt exercised the older checkout, so the implemented feature's live trial remains pending. No configuration secrets were read and the running stack was not changed.

- Local follow-up (2026-11-29): the current application logs reported `semantic-contract-v3` / `semantic-policy-v4` with `mode: off`, `policyOutcome: disabled`, and no model proposal. Added the explicit `compose.local.semantic.yml` trial override to enable review routing with full cohort and sampling while retaining the private environment file. Local Redis was inspected and reconciled with the app stopped (7 orphaned jobs removed, no active or unresolved work); app HTTP health then passed. Real adapter calls using synthetic review context for “cuales son mis categorias?” and “Quiero saber mis categorias” both failed with `PROVIDER_ERROR`. A metadata-only diagnostic confirmed OpenAI HTTP 401 `invalid_api_key`. The shared extraction provider is Groq; the semantic router uses its separate OpenAI credential. Live category-list acceptance remains blocked until the operator corrects that credential and repeats the chat trial. No secret values were printed or environment files edited.

- Shared-provider correction (2026-11-29): runtime routing now resolves the same `LLM_PROVIDER`, model and credential as extraction/correction/generation. Legacy per-router provider/model values are ignored, including the previously configured OpenAI selection. The existing local process restarted with `semantic_router_provider_selection` reporting `groq` / `openai/gpt-oss-20b`; HTTP health passed. Real calls through the configured adapter for “cuales son mis categorias?” and “Quiero saber mis categorias” both proposed `list_expense_categories` with runtime prompt `semantic-router-v5`, without changing the private environment or requiring a valid OpenAI key. This supersedes the prior OpenAI-credential blocker. Final checks passed: lint, typecheck and the full suite (3,081 tests passed, 79 skipped; 216 files passed, 13 skipped). Four provider HTTP contracts are covered with mocked networking; only the configured Groq model was exercised live. The final chat trial still needs actual category-label replies and a subsequent explicit confirmation in the bot.
