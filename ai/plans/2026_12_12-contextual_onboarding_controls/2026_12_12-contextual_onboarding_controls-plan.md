# Contextual onboarding controls

## Goal

First fix the production loop where written expense corrections re-send the correction prompt. Then let a Telegram user complete onboarding (provider, file, sheet, column mapping, categories and payment methods) through current delivered inline buttons, reusing the settings control infrastructure. Typed replies keep working on both channels, and WhatsApp keeps its numbered-text flow.

## Context

### Why

A production trial on 2026-12-12 showed onboarding lists as plain numbered text. Production runs the latest `main` (Fly image label `GH_SHA=4add07f`, equal to `origin/main`). The gap is real, not a deploy issue: no presenter handles `ONBOARDING_*` states. This is a [master phase 7](../2026_11_28-contextual_conversation_master/2026_11_28-contextual_conversation_master-plan.md#7-expansion-through-onboarding-and-settings) subplan. It applies the [mandatory subplan requirements](../2026_11_28-contextual_conversation_master/conversational-tool-calling-analysis.md#requisitos-obligatorios-para-los-subplanes).

### Owner decisions (2026-12-12)

- Intermediate granularity: three onboarding phases, preceded by a production defect fix requested on 2026-12-12 (four phases in total).
- Typed replies (numbers, `sí`, `confirmar`, names, corrections) stay valid in Telegram alongside the buttons. Buttons add a bound path; they do not retire the written path. This is a deliberate, documented exception to the master's button-only consent direction for this scope.
- Maximize reuse of the settings infrastructure.

### Source baseline

- Onboarding dispatch: `routeByState` cases in [message.worker.ts](../../../src/interfaces/workers/message.worker.ts) (around lines 2652-2802). Any `callbackData` outside `EXPENSE_REVIEW` is rejected around line 1915, so onboarding callbacks must be intercepted before that point.
- Use cases (all send through `MessagingOutputPort.sendMessage`):
  - `InitiateCloudConnection`
  - `HandleSpreadsheetFileSelection`: `selectDisplayedFile(position, expected)`, already used by natural option selection.
  - `HandleSheetSelection`: `selectDisplayedSheet`, `handleIdk`.
  - `ValidateSpreadsheetAccess`
  - `InferColumnMapping`, `CorrectColumnMapping`, `ConfirmColumnMapping`
  - `DetectCategories`, `ConfirmCategories` (`execute`, `replyPayment`), `presentCategoryProposal`

  All are under [src/application/use-cases/spreadsheet/](../../../src/application/use-cases/spreadsheet/) and [src/application/services/](../../../src/application/services/).
- Copy: [onboarding.copies.ts](../../../src/application/copies/onboarding.copies.ts) and [payment-setup.copies.ts](../../../src/application/copies/payment-setup.copies.ts).
- Strict payload schemas: `onboardingFilePayloadSchema` and `onboardingSheetDefaultPayloadSchema` in [ResolveOptionReference.ts](../../../src/application/services/semantic-router/ResolveOptionReference.ts). These are `.strict()`, so a new payload key must be declared.
- Reusable settings infrastructure:
  - [inline-keyboard.port.ts](../../../src/application/ports/output/inline-keyboard.port.ts)
  - [settings-action.presenter.ts](../../../src/application/ports/output/settings-action.presenter.ts) and [TelegramSettingsActionPresenter.ts](../../../src/infrastructure/adapters/telegram/TelegramSettingsActionPresenter.ts)
  - The persist, send, guarded-mark loop and `validAction` in [RequestSettingsControls.ts](../../../src/application/use-cases/spreadsheet/RequestSettingsControls.ts)
  - Callback grammar in [settings-callback.ts](../../../src/domain/value-objects/settings-callback.ts)
  - `CallbackDataSchema` in [IncomingMessageJob.ts](../../../src/application/ports/IncomingMessageJob.ts)
  - [TelegramPayloadParser.ts](../../../src/infrastructure/adapters/telegram/TelegramPayloadParser.ts)
  - `ValidateConversationSnapshot`, `TransitionConversationState.precondition`, `assertExecutionIsCurrent`
- Size constraint: `message.worker.ts` (4497 lines) is baselined under MAINT-02 and may not grow. New callback handling lives in a new worker-side module, and any worker lines added are offset by extraction.

### Normative documentation

- [quality-rules.md](../../../docs/engineering/quality-rules.md)
- ADR precedents:
  - [2026-12-02 review controls](../../../docs/adr/2026-12-02-require-explicit-review-controls.md)
  - [2026-12-06 settings entry](../../../docs/adr/2026-12-06-bind-contextual-settings-entry-and-sheet-consent.md), which explicitly excluded onboarding
  - [2026-12-07 file consent](../../../docs/adr/2026-12-07-bind-contextual-file-destination-consent.md)
  - [2026-12-08 undo/retry](../../../docs/adr/2026-12-08-bind-undo-and-retry-controls.md)
  - ADR-014 (eager FSM advance), ADR-024 (guarded writes)
- Feature docs:
  - [select-spreadsheet-file.md](../../../docs/features/select-spreadsheet-file.md)
  - [select-sheet.md](../../../docs/features/select-sheet.md)
  - [confirm-or-correct-column-mapping.md](../../../docs/features/confirm-or-correct-column-mapping.md)
  - [category-confirmation.md](../../../docs/features/category-confirmation.md)
  - [contextual-settings-entry.md](../../../docs/features/contextual-settings-entry.md)
- E2E checklists: E2E-01 and E2E-08 in `docs/testing/e2e-mvp/`.

### Public contracts

- **Domain value object** (new): `src/domain/value-objects/onboarding-callback.ts`.
  - Grammar: `ob1:<verb>:<ref22>[:<pos>]`.
  - Verbs:
    - `o` option, positions 1-20
    - `n` none of these / search by name (file) or "No sé" (sheet)
    - `c` confirm
    - `l` list columns
    - `s` choose another sheet
    - `x` cancel
  - `parseOnboardingCallback(value): OnboardingCallback | null`. The callback carries no IDs, names or state.
- **Job contract**: add a `{ onboarding: string }` member (max 64, refined by the parser) to `CallbackDataSchema`. `TelegramPayloadParser` maps `ob`-prefixed data to it, and invalid data to `{ invalid: true }`.
- **Shared application service** (extracted, behavior-preserving): `src/application/services/bound-controls-presentation.ts`.
  - `presentBoundControls({ persist, send, mark })` holds the persist (`presentedAt: null`), send, recheck and guarded-mark loop now inline in `RequestSettingsControls`.
  - Settings is refactored to call it with no change to its outcomes.
- **Onboarding presentation** (new): `src/application/services/onboarding-presentation.ts`.
  - Zod `onboardingPresentationSchema`, stored at `statePayload.onboardingPresentation`, with `{ version: 1, reference, screen, bindingHash, options, actions, presentedAt, expiresAt }`.
  - `screen` is one of `provider | file | sheet | mapping | categories | payment`.
  - `bindingHash` is a sha256 of the screen's canonical subject: provider choices; file list IDs; sheet list; `proposalId` plus mappings; category presentation fingerprint; payment review.
  - Functions: `onboardingScreen(state)`, `currentOnboardingPresentation(state)`, `validOnboardingAction(presentation, callback, receivedAt)`.
  - Onboarding payload schemas accept the optional key.
- **Application use case** (new): `PresentOnboardingControls.execute({ userId, externalId, channel, text, screen, options, actions })`.
  - Returns `presented | text_only | delivery_failed | stale`.
  - Telegram: bound inline keyboard through `presentBoundControls` and the presenter port.
  - WhatsApp: the same text via `sendMessage`.
  - If keyboard delivery fails, it sends the same plain text, so the typed path still works.
- **Presenter port**: generalize `SettingsActionPresenter` to `ActionControlsPresenter`. Keep a type alias for settings to limit churn. `TelegramSettingsActionPresenter` implements it unchanged.
- **Worker module** (new): `src/interfaces/workers/onboarding-callback.handler.ts`.
  - Validates the stored presentation and verb, then maps taps onto existing use-case methods only.
  - Stale, expired, replaced or unknown taps send `onboardingCopies.controlsStale` and cause no state change.
  - Called before the generic callback rejection in `message.worker.ts`.
- **Use-case changes**: the onboarding prompt senders call `PresentOnboardingControls` instead of `sendMessage` for list and review prompts.
  - Small public entry points are added where a tap has no current method: `HandleSpreadsheetFileSelection.requestSearch`, `HandleSheetSelection.requestIdk`, and the mapping "list columns" and "other sheet" actions. They are extracted from the existing typed branches, not duplicated.
- **User-facing copy**:
  - Button labels: `Google Drive`, `OneDrive`, file and sheet names (truncated), `🔍 Buscar por nombre`, `No sé cuál`, `✅ Confirmar`, `Ver columnas`, `Elegir otra hoja`, `✅ Confirmar categorías`, `✅ Confirmar medios de pago`, `Cancelar`.
  - New copy: `onboardingCopies.controlsStale` ("Ese botón ya no está vigente. Usá los botones del último mensaje o escribí tu respuesta.").
  - Prompt endings gain "Tocá un botón o escribí tu respuesta." Existing typed instructions stay.
- **ADR**: `docs/adr/2026-12-12-bind-onboarding-controls.md`. It records the bound onboarding controls, the kept typed path (owner decision) and WhatsApp text.

### State, channel and migration matrix

| State / substep | Telegram buttons | Typed path | WhatsApp |
| --- | --- | --- | --- |
| `ONBOARDING_START` | provider `o` 1-2, `x` | unchanged | text |
| `ONBOARDING_DRIVE` (OAuth wait) | none (link stays text) | unchanged | text |
| `ONBOARDING_FILE` list | `o` 1-20, `n`, `x` | unchanged; `searching` substep text-only | text |
| `ONBOARDING_SHEET` list | `o` 1-20, `n` (No sé), `x` | unchanged; `idk`, `empty-sheet-confirm`, `choose-another-sheet` keep text | text |
| `ONBOARDING_VALIDATING_ACCESS` | none | unchanged | text |
| `ONBOARDING_MAPPING` proposal | `c`, `l`, `s`, `x` | corrections typed; `no-header` text-only | text |
| `ONBOARDING_CATEGORIES` proposal | `c`, `x` | add/remove typed | text |
| `ONBOARDING_CATEGORIES` payment review | `c`, `x` | `agregar/renombrar/quitar` typed | text |

Deferred, with this plan as the destination for a later decision:
- OAuth link button (URL button)
- `no-header` row choice
- `empty-sheet-confirm`
- WhatsApp interactive messages
- the dead `step === 'resume'` mapping branch

### Concurrency, compatibility and rollback

- **Binding rules:**
  - A tap is valid only if its `reference` matches the presented, unexpired presentation.
  - Its `screen` must equal `onboardingScreen(state)`, and `bindingHash` must match the current payload subject.
  - The tap time must fall within `presentedAt <= receivedAt < expiresAt`.
  - Every transition or re-proposal strips `onboardingPresentation`, so older buttons go stale.
- **Repeated taps:** a double tap after a transition is stale. A confirm tap on an already-committed onboarding answers from state and never re-commits.
- **Execution ownership:** taps run under the same per-user lease and `assertExecutionIsCurrent` as typed messages (STATE-02). The handler re-checks the snapshot before delegating.
- **No LLM on taps:** a valid tap makes zero semantic router calls and works with the LLM down. Onboarding states are not in the router's enabled states.
- **Existing in-flight onboarding** without a presentation keeps the typed path. The next prompt presents buttons.
- **Rollback:**
  - Revert the merge commit. The older image ignores `ob1` callbacks: `CallbackDataSchema` rejects them, so the tap is reported as invalid.
  - The older image's strict file and sheet schemas reject a payload that contains `onboardingPresentation`. Users mid-list then get the invalid-selection prompt until they cancel or the list is re-sent.
  - Document this in the ADR and feature docs as a known, bounded rollback effect. No migration is involved.

### Requirement-to-evidence and quality mapping

| Rule | Boundary | Evidence |
| --- | --- | --- |
| ARCH-01/02 | value object in domain; presentation and use case in application; Telegram adapter only adapts; worker only routes | `pnpm arch:check` |
| CONTRACT-01 | `parseOnboardingCallback`, `CallbackDataSchema`, `onboardingPresentationSchema` | accepted/rejected callback and payload cases |
| AUTH-01 / STATE-01 | `validOnboardingAction` plus snapshot recheck | stale, expired, replaced, foreign-reference, wrong-screen and double-tap tests with unchanged state |
| STATE-02 | handler under the existing lease | lease loss before delegation yields no effect |
| EFFECT-02 | `presentBoundControls`: mark only after delivery; fallback text on failure | delivery-failure tests: no `presentedAt`, typed path still works |
| CAP-01 | buttons only on Telegram; WhatsApp text | channel tests |
| ROLL-01 | optional payload key; legacy in-flight states | compatibility tests and the documented rollback effect |
| TEST-01/02 | unit plus worker tests; PostgreSQL/Redis integration when Docker is available | exact commands and skip counts recorded |
| DOC-01 | ADR, feature docs, E2E-01/E2E-08, master plan link | link validation |
| MAINT-01/02 | shared `presentBoundControls`; worker size not grown | `pnpm quality:file-size` |

DATA-01 does not apply: there are no schema or migration changes.

### Production defect: written expense corrections loop (added 2026-12-12)

- **What the owner saw in production (2026-12-12, Telegram):** in `EXPENSE_CORRECTING`, every written correction re-sent the 360-character "¿Qué querés corregir?" prompt without applying the change. The replies tried were "la categoria es regalos" and "lo pague con tarjeta de credito".
- **What the logs show:** each turn has `deterministicDecision: fsm_handler`, `proposedAction: request_clarification`, `policyOutcome: allowed_enabled`, then a 360-character `message_sent`.
- **Root cause:**
  - Commit `091bdb3` (2026-12-07) added the default `EXPENSE_CORRECTING` substep to `isEnabledSemanticState` in [runtime-policy.ts](../../../src/application/services/semantic-router/runtime-policy.ts).
  - That substep's policy (`STATE_ACTION_POLICY.EXPENSE_CORRECTING.default` in [policy.ts](../../../src/application/services/semantic-router/policy.ts)) only allows `cancel_current_flow`, `request_settings_entry` and guidance. It has no correction action, so the model can only return `request_clarification`.
  - [ObserveSemanticRouting.ts](../../../src/application/services/semantic-router/ObserveSemanticRouting.ts) (around line 777) turns that into a `clarification` turn.
  - The worker's clarification branch (`message.worker.ts` around line 1232) sends `currentSemanticGuidance` and returns before the deterministic correction handler runs.
  - Written correction, the substep's normal input, is therefore preempted whenever the router is enabled for that state, as it is in production.
- **Secondary defect in the same logs:** `ACK_SEND_FAILED` / `SEND_FAILED` is logged right after a successful 32-character acknowledgement.
  - `SendImmediateAcknowledgement` wraps the send in `AccountExternalWorkFence.run`. The send succeeds, so the failure comes after it, most likely from the fence release in [DrizzleAccountExternalWorkFence.ts](../../../src/infrastructure/db/repositories/DrizzleAccountExternalWorkFence.ts) (`ACCOUNT_EXTERNAL_WORK_RELEASE_MISSING`).
  - The catch discards the cause, so a successful acknowledgement is reported as a send failure and the real fence error is hidden.

## Phases

### 1. Fix the written expense-correction loop

When a router outcome is only guidance (`request_clarification` with `unsupported_action`, or `out_of_scope`) in the default `EXPENSE_CORRECTING` substep, the deterministic correction handler applies the written correction instead of re-sending the prompt. Supported actions in that substep (`cancel_current_flow`, `request_settings_entry`) and genuine `ambiguous_intent` / `mixed_intents` clarifications keep their current behavior. Also report the acknowledgement fence failure honestly.

- [x] In `ObserveSemanticRouting`, return a fall-through result for non-actionable guidance in `EXPENSE_CORRECTING` with `substep === null`. Reuse the existing non-dispatch outcome that lets the worker continue to the FSM handler, or add a `deterministic` status if none exists. Record the observation with a distinct `policyOutcome` (for example `deferred_to_deterministic`) so telemetry separates it from guidance that was sent.
- [x] Make sure the worker's clarification branches (around lines 423 and 1232) do not intercept that result, and that `message.worker.ts` does not grow (MAINT-02).
- [x] Review whether the same preemption affects the default substep of `EXPENSE_SAVING_RETRY` and `EXPENSE_UNDO_CONFIRMING`. Apply the same rule only where written input is that substep's normal path, and record the decision either way.
- [x] In `SendImmediateAcknowledgement`, keep the send result when the send succeeded and only the fence release failed. Log a bounded code (`ACK_FENCE_RELEASE_FAILED`) without content. Investigate why the release finds a zero counter (concurrent work, restore reconciliation, or the worker's own fence) and record the finding. Fix it if the cause is local; otherwise document it as a follow-up.
- [x] Tests (TEST-01):
  - `ObserveSemanticRouting.spec.ts`: in correcting/default with enabled mode, `request_clarification` (unsupported) and `out_of_scope` fall through; `ambiguous_intent` and `mixed_intents` still clarify; `cancel_current_flow` still dispatches.
  - `message.worker.spec.ts`: "la categoria es regalos" and "lo pague con tarjeta de credito" in `EXPENSE_CORRECTING` with an enabled router returning `request_clarification` reach the correction handler and present the updated review, not the correction prompt.
  - Router-down regression: `router_failure` still reaches the FSM handler.
  - `SendImmediateAcknowledgement.spec.ts`: send success with a release error is not reported as `SEND_FAILED`; a send failure still is.
  - Extend `tests/integration/semantic-router-expense-flows.integration.spec.ts` with the correcting fall-through when Docker is available.
- [x] Update the incoming-message-routing feature doc and the undo/retry subplan (which introduced the enablement) with the corrected rule and the incident record. Add a master-plan note.
- [x] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

Rule mapping: STATE-01, READ-01 (guidance must not consume the correction turn), ERROR-01 and LOG-01 (acknowledgement cause), ROLL-01 (a temporary mitigation before the deploy: remove `EXPENSE_CORRECTING` from `SEMANTIC_ROUTER_STATE_MODES` in production, which turns routing off for all its substeps including category choice; record the trade-off), TEST-01/02.

### 2. Shared bound controls, then provider, file and sheet buttons

Delivers visible buttons at the start of onboarding. Telegram users tap the provider, a file, "Buscar por nombre", a sheet or "No sé" instead of typing numbers.

- [x] Extract `presentBoundControls` from `RequestSettingsControls` and refactor settings to use it. The settings specs (`SettingsControls.spec.ts`, `SettingsDestinationFlow.spec.ts`) must pass unchanged.
- [x] Generalize the presenter port to `ActionControlsPresenter`, keeping the settings alias and the Telegram adapter.
- [x] Add `onboarding-callback.ts`, the `CallbackDataSchema` member and the `TelegramPayloadParser` branch.
- [x] Add `onboarding-presentation.ts` and `PresentOnboardingControls`. Declare the optional `onboardingPresentation` key in the file and sheet payload schemas.
- [x] Switch the `InitiateCloudConnection` welcome, the `HandleSpreadsheetFileSelection` list prompt and the `HandleSheetSelection` list prompt to `PresentOnboardingControls`. Add `requestSearch` and `requestIdk` by extracting the existing typed branches.
- [x] Add `onboarding-callback.handler.ts` for screens `provider`, `file` and `sheet`. `o` delegates to the existing provider choice, `selectDisplayedFile` or `selectDisplayedSheet`, with `expected` taken from the presented options snapshot. `x` delegates to `CancelConversationFlow`. Call it from the worker before the generic callback rejection without growing `message.worker.ts`.
- [x] Add `onboardingCopies.controlsStale` and the prompt endings, and update `onboarding.copies.spec.ts`.
- [x] Tests:
  - New `onboarding-callback.spec.ts`: grammar and bounds.
  - New `onboarding-presentation.spec.ts`: current, stale, expired, hash mismatch, wrong screen.
  - New `PresentOnboardingControls.spec.ts`: presented, WhatsApp text, delivery failure fallback, guarded mark race.
  - New `bound-controls-presentation.spec.ts`.
  - New `onboarding-callback.handler.spec.ts`: file and sheet taps delegate once; stale or double taps make no change; zero router calls.
  - Extend `HandleSpreadsheetFileSelection.spec.ts` and `HandleSheetSelection.spec.ts`: typed numbers still work with a presentation stored.
  - Extend `TelegramPayloadParser.spec.ts` and `message.worker.spec.ts`: an `ob1` tap is routed before the rejection.
- [x] Write the ADR `2026-12-12-bind-onboarding-controls.md` and update `select-spreadsheet-file.md`, `select-sheet.md`, `cloud-storage-connection.md` and the E2E-01 checklist.
- [x] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### 3. Column mapping review buttons

The mapping proposal and each corrected proposal show `✅ Confirmar`, `Ver columnas`, `Elegir otra hoja` and `Cancelar`, bound to the current `proposalId` and mappings.

- [x] Present the `InferColumnMapping` and `CorrectColumnMapping` proposal prompts (high or low confidence, and updated) through `PresentOnboardingControls`, with screen `mapping` and `bindingHash` over `proposalId` plus mappings.
- [x] Extract the existing "list columns" and "otra hoja" typed branches into callable entry points, replacing the `ZZZ` column-reference hack with an explicit method.
- [x] Extend the handler:
  - `c` goes to `ConfirmColumnMapping.execute` with the current `proposalId` (keeping `assertCurrentOnboardingProposal`), then to the existing `enterOnboardingCategories` path.
  - `l` lists the columns.
  - `s` chooses another sheet.
  - `x` cancels.
- [x] Tests:
  - Handler: confirm after a correction with the old button is stale; a new button confirms once; lease loss causes no confirmation.
  - `InferColumnMapping.spec.ts`, `CorrectColumnMapping.spec.ts`, `ConfirmColumnMapping.spec.ts`: typed `sí` and corrections still work.
  - Run `onboarding-mapping-context.integration.spec.ts` when Docker is available.
- [x] Update `confirm-or-correct-column-mapping.md`, `infer-and-propose-column-mapping.md`, the ADR and the E2E-08 checklist.
- [x] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### 4. Category and payment-method confirmation buttons

The category proposal shows `✅ Confirmar categorías`. The payment review shows `✅ Confirmar medios de pago`, which completes onboarding through the existing commit.

- [x] Present `presentCategoryProposal` and the `ConfirmCategories` payment review through `PresentOnboardingControls`. Bind `categories` to the existing category presentation fingerprint and `payment` to the payment review subject. Keep `categoryPresentation` evidence authoritative.
- [x] Extend the handler:
  - `c` on categories goes to `ConfirmCategories.execute`, the first consent.
  - `c` on payment goes to the existing second consent, then `onboardingCommit` with its expected precondition.
  - A committed onboarding answers from state without re-committing.
  - `x` cancels.
- [x] Tests:
  - Handler: stale category button after an add or remove; payment confirm commits exactly once; double tap after IDLE is stale; delivery failure keeps the typed `confirmar` path.
  - Extend `ConfirmCategories.spec.ts` and `PresentCategoryProposal.spec.ts`.
  - Run `onboarding-category-presentation.integration.spec.ts` and `DrizzleOnboardingVocabularyCommit.integration.spec.ts` when Docker is available.
- [x] Update `category-confirmation.md`, the ADR, and the [master plan](../2026_11_28-contextual_conversation_master/2026_11_28-contextual_conversation_master-plan.md) phase 7 entry with the delivered scope and the deferred items.
- [x] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### Verification and pending acceptance

- Automated, per phase:
  - `pnpm test` (record passed and skipped counts)
  - `pnpm typecheck:tests`
  - `pnpm arch:check`
  - `pnpm quality:file-size`
  - Docker-backed integration specs when available
- Manual Spanish Telegram script, after deploy to `gastto-develop`:
  1. `/start`, then tap Google Drive and complete OAuth.
  2. Tap a file, or try "Buscar por nombre".
  3. Tap a sheet, or try "No sé".
  4. Tap Ver columnas, type a correction, then tap the old Confirmar (expect stale) and the new Confirmar.
  5. Tap Confirmar categorías, then Confirmar medios de pago.
  6. Repeat with typed numbers and `sí` to confirm the typed path.
  7. Repeat once on WhatsApp and expect text only.
- Pending after implementation: this manual trial, the develop deploy and any production release. Implementation completion does not authorize rollout.

## Execution record (2026-12-12)

All four phases were implemented on branch `fix/correction-loop-and-onboarding-controls`, created from `origin/develop`, under the owner's instruction "Ejecuta todo el plan sin parar". The per-phase review pauses were skipped by that instruction. Nothing is committed or pushed.

### Deviations from the planned contracts

- **Phase 1 deferral scope.** In the default `EXPENSE_CORRECTING` substep, every clarification reason except `stale_context` now falls through to the deterministic correction handler. This includes `ambiguous_intent` and `mixed_intents`, because multi-field corrections may be labelled `mixed_intents`. Router failures fall through too. Telemetry records `policyOutcome: deferred_to_deterministic` and the fallback reason `written_correction`. After the staged review, forbidden proposals and unavailable capabilities in that substep are also recorded as `deferred_to_deterministic`, with their error code kept. Router failures keep `router_failure`. The owner approved the ambiguous/mixed deferral on 2026-12-12.
- **Phase 1 other states.** `EXPENSE_SAVING_RETRY` and `EXPENSE_UNDO_CONFIRMING` were left unchanged. In those states, typed text receives deterministic guidance by design, because the action belongs to bound buttons.
- **Phase 1 acknowledgement.** A successful acknowledgement whose fence release fails is no longer reported as `SEND_FAILED`. The webhook logs `ACK_FENCE_RELEASE_FAILED` with a bounded `errorCode`. Why the release finds a zero counter was not found. It needs that code from production logs (follow-up).
- **Names.**
  - The shared delivery loop is `deliverBoundControls` in `src/application/services/bound-controls-delivery.ts`, not `presentBoundControls`.
  - The worker module is `src/interfaces/workers/onboarding-controls.ts`, not `onboarding-callback.handler.ts`. It also hosts the moved `ONBOARDING_*` typed routing and `chooseAnotherSheet`.
  - `PresentOnboardingControls.present` takes `{ userId, externalId, channel, text, screen }`. It derives the options and actions from the state, and returns `presented | text_only | delivery_failed | not_delivered`. There is no `stale` outcome: a screen mismatch sends plain text.
- **Binding hash.** The hash covers the whole payload except `onboardingPresentation` and the category `categoryPresentation` delivery evidence, not a per-screen subject.
- **Mapping.** `CorrectColumnMapping.listColumns` replaces the synthetic `ZZZ` column correction for both the button and typed "ver columnas".
- **Categories.** Both confirm buttons call `ConfirmCategories.execute`, the typed `confirmar` entry point. `presentCategoryProposal` records `categoryPresentation` only if the text reached the user, whether as buttons or as the plain fallback.
- **Size.** `message.worker.ts` shrank from 4497 to 4359 lines and `buildDependencies.ts` from 1117 to 1081, with the queues moved to `src/bootstrap/queues.ts`. The MAINT-02 baseline was lowered with `--update`.

### Automated evidence

- `pnpm typecheck` and `pnpm typecheck:tests`: pass.
- `pnpm lint`: pass.
- `pnpm format:check`: pass.
- `pnpm arch:check`: no violations (13 known ignored).
- `pnpm quality:file-size`: pass.
- `pnpm test`:
  - Second run: 230 files passed, 13 skipped; 3735 tests passed, 139 skipped.
  - First run: `tests/integration/semantic-router-option-selection.integration.spec.ts` failed at file level. It passes in isolation (8/8) and on the rerun, so it is recorded as intermittent.
- PostgreSQL-backed specs were not run. They need `RUN_POSTGRES_INTEGRATION=true` and a database:
  - `onboarding-category-presentation`
  - `onboarding-mapping-context`
  - `DrizzleOnboardingVocabularyCommit`
  - `subcategory-onboarding-persistence`
- The planned extension of `semantic-router-expense-flows.integration.spec.ts` for the correcting fall-through was not added. The worker test uses the real `ObserveSemanticRouting` with an enabled policy instead.

### Pending acceptance

- The manual Spanish Telegram script above, and the E2E-01 and E2E-08 additions.
- The PostgreSQL integration run.
- The develop deploy and the production release.

## Next step

Review the uncommitted changes and run the PostgreSQL integration specs and the manual Telegram script on `gastto-develop`. Commit, push and deploy only when the owner asks.
