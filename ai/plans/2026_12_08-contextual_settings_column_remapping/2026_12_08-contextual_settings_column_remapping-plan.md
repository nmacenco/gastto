# Contextual Settings Column Remapping

## Goal

Let Telegram users add or correct a destination's column mappings through contextual requests, including a missing payment-method field. Validate every proposed change against the current reviewed candidate, explain payment-column readiness clearly, and deliver one authoritative response per operation while preserving explicit activation and historical expense destinations.

## Context

### Approval and baseline

- On 2026-12-08, the user approved **two implementation phases** and **contextual interpretation with application validation**. This document is the planning deliverable; its approval does not authorize implementation, staging, commits, deployment or publication.
- Alternatives offered: one complete phase; two vertical slices (selected); four smaller slices covering basic remapping, language, payment readiness and recovery.
- Source baseline: `94a35bae745054b64b95de88003840d4f64a0f3e`. During planning, `git status --short` showed only modified codebase-memory artifacts. Recheck status before implementation and preserve all subsequent staged/unstaged changes.
- Codebase graph evidence used Verify scope, generation `2026-12-08T09:54:44Z`. Relevant search pagination completed; coverage reported no recorded gap and matching metadata for the examined paths. This is best-effort evidence, supplemented by direct source reads, not proof of repository-wide completeness.

### Observed failure and current behavior

The reviewed mapping contained date, category, subcategory, amount and description, but omitted `medio_pago`. The message `Medio de pago culumna 1` was rejected by the settings parser, which accepts only `campo=número`. Invalid edits send a correction hint internally and subsequently return `unavailable`, causing the worker to append unrelated button-recovery instructions.

`DetectPaymentMethods` returns `{ names: [], columnMapped: false }` without reading a provider when `medio_pago` is absent. Both the preliminary payment prompt and the final screen hide that distinction. Adding `Efectivo` changes the catalog, not the column mapping. A separate preliminary prompt also duplicates the full delivered review.

The existing onboarding parser recognizes natural field/column references, but takes the first recognizable reference and is not sufficient as the new settings authorization/ambiguity boundary. The selected approach extends the constrained semantic proposal instead of adding another growing phrase list or invoking the onboarding correction use case.

### Source and contract references

- [SettingsDestinationFlow](../../../src/application/use-cases/spreadsheet/SettingsDestinationFlow.ts): owned candidate, mapping edits, payment detection, stage changes and compatibility branches.
- [DispatchSettingsInteraction](../../../src/application/use-cases/spreadsheet/DispatchSettingsInteraction.ts) and [RequestSettingsControls](../../../src/application/use-cases/spreadsheet/RequestSettingsControls.ts): trusted contextual dispatch and delivered controls.
- [Settings screen](../../../src/application/services/settings-screen.ts) and [interaction evidence](../../../src/application/services/settings-interactions.ts): reviewed text, candidate hashes and presentation versions.
- [Conversation decisions](../../../src/domain/value-objects/conversation-decision.ts), [router port](../../../src/domain/ports/SemanticRouterPort.ts), [schemas](../../../src/application/services/semantic-router/contracts.ts), [policy](../../../src/application/services/semantic-router/policy.ts) and [input projection](../../../src/application/services/semantic-router/ProjectSemanticRouterInput.ts): bounded proposals and state-specific context.
- [Structured router](../../../src/infrastructure/adapters/llm/StructuredSemanticRouterAdapter.ts), [routing observation](../../../src/application/services/semantic-router/ObserveSemanticRouting.ts), [composition](../../../src/bootstrap/buildDependencies.ts) and [message worker](../../../src/interfaces/workers/message.worker.ts): interpretation through execution and delivery.
- [DetectPaymentMethods](../../../src/application/use-cases/spreadsheet/DetectPaymentMethods.ts): existing mapped/unmapped distinction and provider read boundary.
- [Onboarding parser](../../../src/application/services/ColumnMappingCorrectionParser.ts) and [CorrectColumnMapping](../../../src/application/use-cases/spreadsheet/CorrectColumnMapping.ts): compatibility reference, not settings execution entry points.
- [Contextual settings](../../../docs/features/contextual-settings-entry.md), [chat settings](../../../docs/features/chat-spreadsheet-settings.md), [mapping review](../../../docs/features/confirm-or-correct-column-mapping.md) and [payment methods](../../../docs/features/payment-methods.md): current feature scope.
- [ADR-023](../../../docs/adr/ADR-023-constrained-llm-semantic-router.md), [sheet consent](../../../docs/adr/2026-12-06-bind-contextual-settings-entry-and-sheet-consent.md), [file consent](../../../docs/adr/2026-12-07-bind-contextual-file-destination-consent.md), [quality policy](../../../docs/engineering/quality-rules.md), [testing guidelines](../../../docs/testing/guidelines.md) and [plan conventions](../../../docs/plans/plan-conventions.md): normative references.

### Target scope and decisions

- Apply the new interpretation to migrated Telegram file/sheet candidates in `SETTINGS_MAPPING` at the mapping-review step. Preserve unmarked WhatsApp, account replacement, onboarding and standalone catalog editor behavior.
- Support one field assignment per message, including fields omitted by reuse/inference. Retain `medio_pago=1` and other canonical assignments, and support natural requests such as `Medio de pago columna 1`, the reported `Medio de pago culumna 1`, and `La descripción está en la columna F` through the router.
- Resolve column numbers, letters and unique header references against the candidate's actual header preview. Numeric references are one-based; internal indices remain zero-based. Reject empty headers, invalid/out-of-range references and ambiguous duplicate header matches.
- Reject a target column already owned by another field. Explain the current owner and preserve the full mapping. Automatic displacement, swaps and batch remapping are outside this plan.
- Correct mappings only in their review stage. Payment-catalog additions do not create mappings. Creating physical spreadsheet columns and changing inference algorithms are outside this plan.
- Preserve the active destination until its current delivered activation button is pressed. Preserve v1 sheet/v2 file evidence, exact recovery, source fingerprints, leases, transaction guards and historical references.
- Current feature contracts remain authoritative until implementation lands. The typed mapping proposal described below is a target extension to the current kind-only edit contract; document that extension explicitly rather than claiming it is already delivered.

## Phases

### Phase 1: Contextual column assignments with validated candidate updates

**Description:** A user can assign the existing first column to payment methods in either destination-change flow, see the updated mapping and continue reviewing. Invalid or conflicting requests receive a single actionable explanation and preserve the current candidate and controls.

#### Public contracts

1. Add a strict, state-scoped semantic decision:

   ```ts
   type SettingsMappingDecision = {
     action: 'edit_settings_mapping';
     field: GasttoField;
     columnReference: string;
   };
   ```

   `field` is an allowlisted untrusted proposal. `columnReference` is a literal user-facing reference of 1-200 characters grounded in the original application-held message; it is not a trusted index, provider identifier or rewritten request. Disallow additional properties. Keep other edit kinds separate and keep existing decision shapes readable where required for compatibility. In the migrated mapping substep, allow the new action instead of the former kind-only mapping proposal.

2. Extend the router context with an optional, bounded `settingsMapping` projection containing allowed field labels and the currently reviewed column positions/headers. Expose no file IDs, user IDs, revisions, tokens, provider row samples or complete payload. Bound it within the existing input budget; reject oversized/unrepresentable context with actionable recovery rather than silently resolving an undisplayed column.

3. Introduce application-owned mapping resolution, for example `ResolveSettingsMappingEdit.execute({ rawMessage, proposal, headers, mappings })`, returning either validated replacement mappings or a typed rejection. Ground column references before resolving them; reject invented references, multiple competing references, mixed/negated requests, missing headers and occupied columns. Reuse safe normalization utilities where useful without delegating to onboarding or its correction cache.

4. Extend `SettingsDestinationFlow.editDraft()` and `SettingsInteractionOutcome` with `edit_rejected` and a bounded reason such as `invalid_reference`, `ambiguous_reference`, `column_in_use` or `unsupported_request`. Distinguish invalid input from `stale_context` and infrastructure `unavailable`. The application owns the explanation; the worker delivers it once. Preserve existing outcomes consumed by other settings operations.

5. Mapping review copy lists mapped fields, available header positions and supported fields still missing from the proposal. Show natural and canonical payment examples on separate lines, distinguish adding an association from creating a spreadsheet column, and retain `Continuar revisión` as the independent next step.

#### Requirement, boundary and acceptance mapping

| Requirement | Implementation boundary | Acceptance evidence | Policy IDs |
| --- | --- | --- | --- |
| Contextual interpretation and a bounded typed proposal | Decision type, router schema/port/policy/projection, structured format and prompt | Canonical/natural/typo cases; extra properties, invalid fields, invented references, negation, competing references and mixed confirmation requests rejected | ARCH-02, CONTRACT-01, AUTH-01, TS-01 |
| Add a missing field without losing another mapping | Application resolver and settings mapping-review transition | File and sheet candidates acquire `medio_pago` at index 0; occupied targets preserve every mapping and report their owner | SCOPE-01, ARCH-02, STATE-01, TEST-01 |
| Current ownership and consent survive interpretation | Existing snapshot/source/identity/lease guards and delivered presentation | Changed revision/source, expiry, foreign identity and lease loss reject dispatch; successful edits invalidate old controls; rejected edits preserve revision, deadline and current controls | AUTH-01, STATE-01, STATE-02, EFFECT-02 |
| One invalid-input explanation | Typed edit outcome through dispatch and worker | Exactly one application reply after the ingress acknowledgment; no additional generic button-recovery message | ERROR-01, EFFECT-02, CAP-01 |
| Safe protocol rollout and compatibility | Runtime versions, development corpus, mode policy and legacy branches | Version tuple/schema/fixtures agree; queued raw messages use current context; off/shadow/provider failure never enables lexical fallback or text activation | CONTRACT-01, ROLL-01, TEST-02, DOC-01 |

#### To-do

- [x] Reproduce the reported phrase and the missing `medio_pago` scenario with controlled interpretation/provider boundaries before changing behavior. Include both file-origin and sheet-origin candidates.
- [x] Implement the strict decision, projection and structured response format together. Update `isSettingsSemanticDecision`, routing assessment/dispatch and any telemetry allowlists to recognize the action without logging raw messages, headers or references (LOG-01).
- [x] Update the prompt to interpret one contextual assignment and clarify competing, negated or mixed intentions. Application validation must still reject structurally invalid proposals; model output never grants activation authority.
- [x] Implement the resolver and integrate guarded candidate updates. Preserve unrelated associations, enforce column exclusivity without displacement, rotate the proposal/presentation after accepted edits and clear obsolete downstream review data. Leave rejected requests and their valid controls unchanged.
- [x] Return typed mapping rejection outcomes and render their reviewed guidance once in the worker. Keep legacy send behavior scoped to its existing branches.
- [x] Update mapping review/help/recovery copies with actionable examples and missing-field information. Preserve the category/payment instructions already approved by the user.
- [x] Version the changed runtime contract and prompt and synchronize configured prompt provenance, evaluation metadata and authored development cases. Baseline tuple: contract `semantic-contract-v11`, policy `semantic-policy-v12`, structured prompt `semantic-openai-v13`, configured prompt `semantic-router-v14`; allocate next versions from the implementation checkout. Update policy provenance for the new action matrix. Preserve held-out integrity; do not report fixture replay as provider accuracy.
- [x] Extend the relevant adjacent schema/router/resolver tests, `SettingsDestinationFlow.spec.ts`, `SettingsControls.spec.ts` and `message.worker.spec.ts`. Test canonical assignments, reported typo, aliases, numbers/letters/unique headers, duplicate headers, missing headers, existing field moves to free columns, collisions, stale controls, concurrency and lease loss.
- [x] Add targeted disposable PostgreSQL/Redis workflow evidence in `tests/integration/semantic-router-expense-flows.integration.spec.ts`: original input through real routing/application policies, reviewed update, separate continuations and final explicit activation. Assert persisted `medio_pago` mapping, unchanged old configuration before activation, historical destination preservation and no effect from old controls. Mock only interpretation and external provider boundaries.
- [x] Document the settings-only semantic proposal extension and collision decision in a focused ADR using the repository template. Synchronize contextual settings, mapping review, feature/ADR indexes and evaluation documentation; do not rewrite historical compatibility prose as already migrated.
- [x] Run focused tests plus the existing settings/worker/router suites. Record exact commands, checkout, passes, skips and unavailable integration prerequisites. Manual Telegram/provider acceptance remains separate; do not use the running user's stack or credentials for automated tests.
- [x] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [x] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase. (The user reviewed phase 1, requested the review corrections and explicitly authorized phase 2.)

### Phase 2: Payment-column readiness and coherent recovery

**Description:** A user sees whether payment methods are unlinked, linked to an empty column, populated, or temporarily unreadable, with a usable continuation. Mapping/candidate state, final activation and response delivery remain distinct throughout detection and payment edits.

#### Public contracts

1. Extend the review display projection with `paymentColumnMapped` and derive readiness from the authoritative candidate mappings. For older valid drafts with absent metadata, derive it from `medio_pago`; contradictory metadata must not present a false ready/local-only state.

2. Extend destination stage/action outcomes with a typed payment-read failure, propagated through dispatch/recovery to one application-owned message. A failed provider read is not an empty catalog and must not advance or activate the candidate.

3. Update payment-stage copy for these distinct states:
   - Unmapped: payment catalog entries remain local; explain how the current `Volver` controls return through category review to column review. Explain that changing mappings requires reviewing the downstream categories and payments again.
   - Mapped and empty: identify the reviewed column, explain that no methods were found and retain manual catalog additions.
   - Mapped and populated: show the detected methods and reviewed column.
   - Read failed: retain the current stage and candidate, give supported retry/recovery instructions and never label the failure as empty data.

   Keep the approved separate add/rename/remove examples, `Activar esta planilla` versus `Activar esta hoja`, and the explanation that historical expenses retain their original file and sheet.

4. In migrated candidates, make the delivered review presenter the sole owner of the full payment screen after stage advancement or an accepted catalog edit. Retire the duplicate preliminary `paymentPrompt` from those paths. Delivery failure retains the updated candidate with no usable undelivered authority; `/ajustes` recovers the current stage without replaying the edit or refreshing expiry. Preserve legacy branches' existing presentation behavior.

#### Requirement, boundary and acceptance mapping

| Requirement | Implementation boundary | Acceptance evidence | Policy IDs |
| --- | --- | --- | --- |
| Distinguish unmapped, empty and failed reads | Payment-stage application logic and display schema/copy | Unmapped makes no provider value read; mapped-empty reads the actual column; read failure retains the prior stage and candidate | CAP-01, ERROR-01, READ-01, TEST-01 |
| Detect values from the new assignment | Candidate-to-detector handoff | Newly added `medio_pago=1` causes a read at zero-based index 0 below the candidate header in both destination flows; catalog edits do not change mappings | ARCH-02, STATE-01, TEST-01 |
| One coherent response and no lost authority | Stage outcomes, worker and existing delivered presenter | One full review per accepted operation; no preliminary or generic duplicate; send/mark failure recoverable without replay | EFFECT-02, STATE-01, STATE-02, ERROR-01 |
| Preserve activation and compatibility | Existing consent/transaction boundaries and legacy presentation branches | No configuration write before the final button; old/repeated controls cannot activate; WhatsApp/account replacement remain compatible | AUTH-01, EFFECT-01, ROLL-01, TEST-02 |
| Keep user guidance and verification current | Feature documents and manual acceptance checklist | Approved examples preserved, actionable back/review sequence, recorded automated versus manual/provider evidence | SCOPE-01, DOC-01, TEST-02 |

#### To-do

- [x] Reproduce missing-column, mapped-empty, populated and provider-failure presentations using the real `DetectPaymentMethods` with provider ports stubbed. Preserve its existing mapped/unmapped distinction rather than adding an unnecessary new detection API.
- [x] Make mapping-derived readiness available to the reviewed screen, handle valid older drafts and test contradictory metadata safely. Include `/ajustes` recovery without renewing the deadline or resetting a valid candidate.
- [x] Introduce typed payment-read failure outcomes and a single reviewed error response. Test that provider failure leaves the stage, mappings, categories, controls and active configuration unchanged and never exposes provider error bodies.
- [x] Remove migrated preliminary payment messages after detection and catalog edits; ensure the current presenter delivers the full screen and persists/marks the matching controls. Keep the compatibility branch explicit.
- [x] Add stage-aware readiness wording and navigation using existing buttons. Test that returning to mapping and changing it invalidates downstream payment evidence and requires the documented category/payment reviews again.
- [x] Extend `DetectPaymentMethods.spec.ts`, settings flow/control tests and worker tests for all readiness states, exactly-once application response after acknowledgment, catalog-only additions, read failure, failed send/mark, stale controls and lost execution ownership.
- [x] Extend the disposable workflow cases from phase 1 through real payment detection and final activation. Verify the new column read, preserved mapping after manual additions, zero premature writes and unchanged historical destinations.
- [x] Update contextual settings, payment methods and their feature index. Add authored development evaluation cases if new recovery language changes interpretation; preserve held-out material and provenance.
- [x] Record focused and broader relevant test results with actual scope and skips. Prepare manual acceptance for both Telegram change flows: omit payment initially, add it contextually using the reported wording, review categories, detect/edit payments, reject an old control and activate with the final current button. Include a mapped-empty case and an intentionally unmapped local-catalog case. Keep live-provider, independent-label, budget and release acceptance pending until separately evidenced.
- [x] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [ ] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.


## Phase 1 execution evidence

At the original phase 1 delivery, implementation and automated verification were complete on the baseline above plus that worktree, with continuation pending. The user subsequently reviewed phase 1, requested the corrections below and authorized phase 2. See [the execution record](./execution-evidence.json) for exact commands, source hashes, outcomes and exclusions.

- The original file/sheet contextual-request regressions failed before implementation and now pass through guarded dispatch and real disposable PostgreSQL/Redis workflows.
- The final relevant application/router/provider-transport/worker/evaluation batch passed 1,217 tests in 53 files. The isolated settings integration selection passed eight cases; its other 89 cases were excluded by the name filter. A final-code rerun of the two new cases passed, with 95 cases filtered out. These overlapping runs are not additive coverage.
- Full source lint passed. The subsequently changed test files also passed focused lint; final typecheck and formatting passed. `pnpm run lint` and `pnpm run typecheck` were attempted but the package-manager launcher failed to write its own lockfile on a read-only filesystem. The exact underlying installed ESLint/TypeScript executables were run successfully instead, without changing package-manager configuration or lockfiles.
- An earlier integration selection under the default five-second limit timed out and produced follow-on connection/fixture-cleanup errors. A fresh isolated run with a thirty-second case limit passed the same eight-case selection. Preserve this failed attempt in the execution record; do not report it as a pass.
- One-reply worker behavior is asserted through the real webhook/queue/worker/PostgreSQL/Redis workflow instead of adding a mock-only worker assertion that mirrors the branch. Existing `message.worker.spec.ts` was rerun in the broad batch. New current-control and oversized-header coverage is in `SettingsControls.spec.ts`; source/lease guards are also checked for both mapping origins.
- The development corpus is now v17 (682 development and 59 historical held-out cases), with an archived pre-migration copy of the 22 development mapping cases. Held-out bodies, labels, families and splits were verified unchanged except datasetVersion. Controlled replay is protocol evidence, not provider accuracy.
- Manual Telegram acceptance, actual provider language quality, independent labels, cost/latency budgets and release/promotion acceptance remain pending. No user-stack execution, database migration, staging, commit or publication was performed.

## Review 1 corrections

All three reported P2 findings were reproduced and corrected in the phase 1 implementation:

- AUTH-01 / CONTRACT-01: recognize requested fields independently of parsing a column reference. A proposal for `medio_pago` cannot apply `fecha en "Pago"`; the correctly proposed `fecha` remains accepted.
- CAP-01 / EFFECT-02: fit the mapping review and keyboard into the 4,096-unit delivery budget by abbreviating displayed headers without removing column positions, field associations or the authoritative full headers. Transport-limited presenter tests cover both origins, forty 100-character headers and sixty 200-character/Unicode headers.
- CONTRACT-01: match complete column keywords so Spanish `columna` and English `column` cannot backtrack into another column reference before a quoted header.

Before the fixes, the focused regression selection had five failures, one pass and fifty-four filtered cases. After the fixes, the relevant batch passed 1,278 tests in 54 files. Both expanded PostgreSQL/Redis workflow cases passed, with 95 cases filtered out; providers remained controlled. Full source lint, typecheck, changed-TypeScript formatting, local documentation links and diff whitespace checks passed. These checks do not establish live Telegram/provider acceptance. Exact commands and source fingerprints are appended under `review1` in the execution record, preserving the original phase 1 evidence.

At review 1 delivery, the user's pre-existing staged candidate was preserved byte-for-byte and the review corrections were left unstaged. No commit, publication, local-stack change or phase 2 work was performed in that correction turn.

## Phase 2 execution evidence

The user explicitly authorized this phase after review 1. Payment readiness and coherent recovery are implemented for migrated Telegram file/sheet candidates. The final review checkpoint and live/manual acceptance remain pending; there is no further implementation phase in this plan. See `phase2Execution` in [the execution record](./execution-evidence.json).

- Before implementation, eight regression cases failed: six readiness/single-presentation cases and two typed-read-failure cases. The final broad application/router/worker/provider-transport/evaluation batch passed 1,299 tests in 54 files. After lint-driven test-only corrections, the affected flow suite passed all 127 cases again; these are overlapping checks.
- The final disposable PostgreSQL/Redis selection passed ten settings workflows, with 89 unrelated cases filtered out. It includes both expanded contextual-mapping workflows and two new local-only catalog/presentation-recovery workflows. These exercise the real webhook, queue, worker, application guards and activation transaction with controlled interpretation/provider boundaries. They verify exactly one review/retry explanation, mapped-empty/populated/local-only behavior, catalog persistence, unchanged mappings, zero premature activation, old-control rejection, expiry-preserving `/ajustes` recovery, duplicate activation protection and historical destination preservation.
- Flow tests additionally cover mapping-derived readiness for missing/contradictory metadata, add/rename/remove and invalid catalog commands, back through categories to mapping, required downstream reviews, failed send/mark, and source/lease loss during detection. The existing worker unit suite was rerun; new worker orchestration assertions live in the real PostgreSQL/Redis workflows instead of mock-only branch tests.
- Source lint, typecheck, formatting, documentation links and staged-candidate integrity are recorded in the execution record. The package-manager launcher still cannot write its lockfile; installed ESLint/TypeScript executables provide the equivalent checks without changing configuration or lockfiles. Initial lint findings in the new test code were corrected and rechecked.
- Canonical feature documents and their index describe the implemented behavior. No router schema, prompt, version tuple or evaluation labels changed: this phase changes application outcomes/presentation and uses the existing buttons, recovery commands and payment edit grammar.
- At phase 2 delivery, the user's entire pre-existing staged candidate was preserved and phase 2 edits were left unstaged; no commit, publication, database migration or local-stack recreation was performed. WhatsApp/account replacement keep their compatibility presentation branches.
- [Manual acceptance](./manual-acceptance.md) is prepared for both origins, including the reported wording, mapped-empty and intentionally unmapped destinations, navigation, catalog edits, stale/text controls, explicit activation, cancellation and historical expenses. Live Telegram/provider quality, independent labels, cost/latency budgets and release/promotion remain pending.

## Phase 2 review correction: oversized payment reviews

The reported CAP-01 / EFFECT-02 defect was reproduced before editing production code: valid payment-review candidates with 29 long category names returned `delivery_failed` for both file and sheet changes. The two regression cases failed with 26 other cases filtered out.

Payment descriptions now split the complete review into fragments within the 4,096 UTF-16-unit transport budget, preferring line boundaries and retaining every category/subcategory, mapping and payment name. Long lines preserve surrogate pairs. The final message keeps editing/activation instructions and the historical-destination notice together with the activation/back/cancel controls. Small reviews retain their existing single-message text. This is one complete review, without a duplicate preliminary payment prompt.

`SettingsScreenDescription.precedingTexts` is optional application presentation data, not persisted authority or router context. `RequestSettingsControls` delivers fragments in order and checks actual execution ownership before/after each send. Only the final fragment carries buttons; the existing source/snapshot checks and guarded marking still run after all fragments succeed. Partial sending, final sending and failed marking grant no current authority. `/ajustes` recovers the full unchanged candidate without replaying edits/detection or renewing expiry.

The relevant settings/worker/projection batch passed 826 tests in 24 files. After strengthening the regression fixture's candidate metadata, all 34 control tests passed again. Tests cover both origins, 29 categories, long Unicode hierarchy lines and payment catalogs, final-only buttons, transport failure/exception, failed marking, recovery and lease loss after either delivery success or failure. Exact checks and disposable workflow results are appended under `phase2Review1` in [the execution record](./execution-evidence.json), preserving earlier evidence. The user's pre-existing index is preserved; these corrections are left unstaged, with no commit or local-stack change. Manual Telegram/provider acceptance remains pending.

## Next step

Review phase 2 and run the pending [manual Telegram acceptance](./manual-acceptance.md) before considering publication or rollout.
