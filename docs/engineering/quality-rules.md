# Project quality rules

## Use and authority

This is the single normative catalog of general quality requirements used by planning, execution and staged review. Select applicable rules; do not impose every category on every change. Agent access restrictions and authorization remain in [AGENTS.md](../../AGENTS.md). Feature behavior belongs in its canonical feature document and accepted ADRs.

Each rule records `id`, `requirement`, `applies_when`, `source`, `evidence`, `exceptions` and `verification`. Status is **adopted**, **conditional** or **advisory**. A proposed rule is **pending** until explicitly adopted; pending rules cannot block a candidate. Severity depends on the demonstrated consequence, not the rule ID.

User instructions and applicable agent instructions take precedence. Use accepted ADRs and feature contracts to resolve domain-specific requirements; flag unresolved contradictions instead of choosing whichever version makes the candidate pass. An approved plan changes only its explicit scope and phase. Future roadmap decisions are not implemented behavior. Pin policy/plan versions during review; review a staged weakening of those documents against the identified approved baseline.

Evaluate rules as `satisfied`, `violated`, `not_applicable` or `not_verified`, with evidence. A marked checkbox, a successful lint run or absence of a graph gap does not prove a behavioral invariant. Existing debt is separate from introduced/regressed defects unless the change makes it newly reachable or worse. Do not demand unrelated refactors.

## Scope and architecture

### SCOPE-01: Explicit scope and acceptance

- Status: adopted.
- requirement: Classify the change before acting. For functional, architecture, data, security or documented UX changes, read the relevant ADRs, feature contracts and architecture sections. Identify testable objectives, affected boundaries, risks and acceptance evidence. Apply the current approved phase and its prerequisites; keep deferred work explicit.
- applies_when: Planning, implementation and review; read only affected files/dependencies for behavior-preserving local refactors and reclassify if behavior changes.
- source: [Repository instructions](../../AGENTS.md), [plan conventions](../plans/plan-conventions.md).
- evidence: Selected phase, applicable rule IDs, contract/source references and requirement-to-evidence mapping.
- exceptions: No plan is required for every small change; unresolved plan selection limits compliance claims, not independent code review.
- verification: Review.

### ARCH-01: Dependency direction and ports

- Status: adopted.
- requirement: Keep domain contracts independent of infrastructure, interfaces and provider/framework runtime types. Application depends on domain and application-owned contracts, not concrete database/channel/provider adapters or interfaces. Infrastructure implements inner ports; interfaces translate transport to application calls. Compose concrete dependencies in bootstrap. Examine new cycles or SDK leakage for their concrete impact.
- applies_when: New or changed imports, contracts, adapters or composition.
- source: [ADR-001/002/004/016](../adr/adr.md), [module examples](../architecture/module-contracts.md).
- evidence: Relevant import/call paths and the owning port/composition site, including runtime versus type-only dependencies.
- exceptions: Documented shared libraries and existing type-only Pino logger contracts under the observability convention are not automatically forbidden. Application-owned output ports may live in `application/ports/`; not every port belongs in domain.
- verification: Source/graph review; lint currently does not enforce architectural boundaries.

### ARCH-02: Business ownership and composition

- Status: adopted.
- requirement: Keep business decisions and state transitions in domain/application policies and use cases. Workers/routes validate and adapt inputs, orchestrate typed handoffs and render results without duplicating business authorization. Use constructor DI and existing ports; preserve optional feature composition and provider independence. Keep each adapter implementation focused in its own file under the repository convention.
- applies_when: Routing, FSM, use cases, optional dependencies or bootstrap changes.
- source: [ADR-003/005/011/016](../adr/adr.md), [FSM](../architecture/fsm-states.md).
- evidence: One owner for each changed business rule; callback/worker/use-case trace and optional-feature cases.
- exceptions: State-aware application policy and guarded recovery are legitimate. The legacy phrase "only an FSM engine may branch" does not require inventing a nonexistent engine or replacing all application state checks. Cohesive helper types/functions may accompany an adapter class.
- verification: Review and meaningful boundary/integration tests.

## Contracts, identity and state

### CONTRACT-01: Validate trust boundaries

- Status: adopted.
- requirement: Validate external and runtime-boundary inputs, including queue jobs and model proposals, before effects. Keep proposal schemas strict and actions/arguments bounded. New Fastify routes use the Zod type provider and declare tags, description and response schemas for OpenAPI. Independently instantiated Fastify tests register both Zod compilers.
- applies_when: Routes, jobs, callbacks, provider outputs, payloads or public contract changes.
- source: [Repository route convention](../../AGENTS.md), [async pipeline](../architecture/async-pipeline.md), [ADR-023](../adr/ADR-023-constrained-llm-semantic-router.md).
- evidence: Accepted/rejected payload cases, policy narrowing and generated API/schema compatibility.
- exceptions: Internal library-neutral domain types do not require a Zod dependency. Validate at the appropriate application/adapter boundary.
- verification: Typecheck, schema tests and source review.

### AUTH-01: Identity and explicit authority

- Status: adopted.
- requirement: Resolve identity and ownership from trusted application context. Enforce access/deletion barriers and operation-specific consent. A model proposal, allowed action, current state or valid shape alone does not authorize financial/destructive execution. Follow the currently delivered confirmation contract and protect limited authorization from unrelated inbound messages.
- applies_when: User-owned reads/writes, financial actions, callbacks and semantic dispatch.
- source: [ADR-023](../adr/ADR-023-constrained-llm-semantic-router.md), [confirmation](../features/expense-confirmation.md), [undo](../features/undo-last-expense.md).
- evidence: Foreign identity/target, mixed/negated request, old authorization and limited-grant consumption tests.
- exceptions: Explicitly documented immediate undo remains limited to its existing grant. Planned button-only interaction is required only in its migrated scope, not globally today.
- verification: Review and effect/authorization tests.

### STATE-01: Durable, current state

- Status: adopted.
- requirement: Use persisted conversation state as authority and guarded writes over observed revision/state/expiry. Preserve financial claims. Revalidate relevant state/configuration after async interpretation/reads and before dispatch. A stale, expired, malformed or replaced context cannot authorize an effect or revive a flow.
- applies_when: Stateful workflows, asynchronous reads and mutations.
- source: [Conversation state](../features/conversation-state-management.md), [FSM](../architecture/fsm-states.md).
- evidence: Revision, expiry, claim and configuration race cases with unchanged unauthorized targets.
- exceptions: Explicitly guarded housekeeping may change a row revision; name the exception and preserve unrelated bindings/deadlines.
- verification: Source review and concurrent/stale-context tests.

### STATE-02: Continuous execution ownership

- Status: adopted.
- requirement: Preserve per-user execution ownership throughout admission, interpretation, reads, dispatch and effects. Lease loss invalidates subsequent work even if another async context is opened. Recheck actual ownership, not only an in-memory validity flag created after the loss.
- applies_when: Locks/leases, worker handoffs, OAuth admission and asynchronous stateful work.
- source: [Conversation state](../features/conversation-state-management.md), approved [quality plan](../../ai/plans/2026_11_30-staged_review_quality/2026_11_30-staged_review_quality-plan.md).
- evidence: Loss during each material await/handoff; no queue mutation or external effect after loss.
- exceptions: Read-only metadata needed to determine safe recovery may be read without regaining mutation authority.
- verification: Review plus tests using real execution/context logic and boundary-controlled races.

## Effects, capabilities and recovery

### EFFECT-01: Idempotency and uncertain outcomes

- Status: adopted.
- requirement: Reserve/consume financial authority before an external effect; only its owner finalizes. Reject duplicate/stale authorization. Respect retry limits and distinguish known failure from uncertain provider success. Unknown outcomes remain protected; do not automatically replay an append/delete or clear its claim.
- applies_when: Append, delete, retries, duplicate delivery or multi-stage financial work.
- source: [Confirmation](../features/expense-confirmation.md), [undo](../features/undo-last-expense.md), [ADR index](../adr/README.md).
- evidence: Duplicate/reordered messages, provider uncertainty, persistence-after-success failure and matching-claim finalization.
- exceptions: An operation's approved bounded retry/recovery contract defines allowed retries.
- verification: Integration and effect-boundary tests.

### EFFECT-02: Separate effect from presentation

- Status: adopted.
- requirement: Announce success only after successful execution. Bind controls to successful presentation as required. A failed response after an effect must not reclassify success as a failed effect or replay it. Keep execution, presentation and recovery outcomes distinct.
- applies_when: Messaging after mutations, presented confirmation, queue advancement and tool telemetry.
- source: [Confirmation](../features/expense-confirmation.md), [conversation state](../features/conversation-state-management.md).
- evidence: Delivery failure before/after execution, re-presentation and zero duplicate writes; proposal and dispatch observations distinguished.
- exceptions: Best-effort notification may fail independently when the feature explicitly records the result.
- verification: Review and failure-order tests.

### READ-01: Read-only invariants

- Status: adopted.
- requirement: An informational operation preserves the draft, pending stage, binding, deadline, queue and configuration unless an explicitly documented security-housekeeping rule applies. Never infer confirmation/cancellation, refresh expiry or defer an action from a question.
- applies_when: Informational/help/data-query operations in active or idle workflows.
- source: [Contextual help](../features/contextual-help.md), [undo](../features/undo-last-expense.md).
- evidence: Before/after state/configuration/queue comparison and negative assertions on mutations and external effects.
- exceptions: Consume limited immediate-undo eligibility under the existing guarded housekeeping rule; this does not change the financial review binding.
- verification: Operation and workflow tests with real application policy.

### CAP-01: Actual capabilities and readiness

- Status: adopted.
- requirement: Derive offered actions/instructions from wired handlers, channel, flags, provider support and relevant readiness. Distinguish missing setup, unavailable capability and metadata failure. Stored credentials are not proof of live provider access. A suggested continuation must be executable in the stated context.
- applies_when: Optional features, help, menus, setup/recovery and provider selection.
- source: [Contextual help](../features/contextual-help.md), [settings](../features/chat-spreadsheet-settings.md), [config](../architecture/config-env.md).
- evidence: Available/unavailable handler and flag/channel/provider combinations, complete/incomplete setup and failed reads.
- exceptions: A disabled option may be described as unavailable; its menu label alone does not establish support.
- verification: Composition and user-flow tests; live capability claims require live evidence.

## Types, errors, data and API

### TS-01: Honest TypeScript contracts

- Status: adopted.
- requirement: Respect strict TypeScript and lint configuration, await/handle promises, avoid `any` and unjustified casts/suppressions, and use type imports appropriately. With exact optional properties, include `| undefined` only when explicit undefined assignment is part of the contract; omit the property otherwise. Do not add redundant `undefined` to `unknown`/`any`.
- applies_when: TypeScript changes and contracts.
- source: [tsconfig](../../tsconfig.json), [ESLint](../../eslint.config.js), [optional example](../typescript/explicit-undefined-optional-properties.md), [top-type example](../typescript/redundant-undefined-on-top-types.md).
- evidence: Compiler/lint results on their actual scope and justification for changed assertions or suppressions.
- exceptions: A narrow boundary cast or suppression requires a concrete reason; tests do not justify hiding core contract errors.
- verification: Typecheck, lint and source review.

### ERROR-01: Typed, bounded recovery

- Status: adopted.
- requirement: Distinguish domain, infrastructure, stale-context and delivery outcomes. Provide supported recovery without leaking stack traces or provider details. Do not swallow failures that change the claimed business result or reset unrelated work. Log safe structured diagnostic metadata.
- applies_when: Error mapping, catches, fallbacks and user feedback.
- source: [Error taxonomy](../architecture/error-taxonomy.md), [recovery behavior](../features/conversation-state-management.md).
- evidence: Failure-path result, state and message assertions, including unchanged claims when recovery cannot be confirmed.
- exceptions: Nonfatal telemetry failures may be isolated; a supported recovery message can be sent after a dependency fails. Legacy generic retry tables do not override newer operation-specific uncertainty rules.
- verification: Source review and failure-injection tests.

### LOG-01: Structured, private observability

- Status: adopted.
- requirement: Application/server logging uses injected Pino and structured objects with stable codes and safe context. Exclude secrets, raw messages/payloads, provider bodies and private guidance from telemetry. Proposal, authorization, dispatch, result and delivery are distinct facts.
- applies_when: Server logging, monitoring and telemetry changes.
- source: [Observability](../architecture/observability.md).
- evidence: Allowlisted observation schemas and logger-boundary assertions excluding private content.
- exceptions: Documented pre-bootstrap structured stderr and standalone tooling/CLI output are outside the server Pino convention. Do not test Pino's formatting internals.
- verification: Schema/logger tests and review.

### DATA-01: Safe schema and data changes

- Status: conditional.
- requirement: Define schemas first and generate migrations with Drizzle. Applied migrations are immutable; reversals require a new migration. Declare FK `onDelete`, index query/order/FK columns and document indexes/relationships. Use transactions for multi-table mutations and idempotent seeds. Destructive changes require explicit authorization before generation and a snapshot before application; never touch production data through this workflow.
- applies_when: DB/schema/migration/query or seed changes.
- source: [Agent DB convention](../../AGENTS.md), [data model](../architecture/data-model.md).
- evidence: Schema/generated diff, FK/index/transaction reasoning, migration validation and updated model documentation.
- exceptions: Documented migration hotfixes only; obtain the specific required authorization. A docs-only change does not require applying a migration.
- verification: Schema review and authorized local migration/integration checks.

## Tests, documentation and release

### TEST-01: Test behavior and boundaries

- Status: adopted.
- requirement: Functional changes have meaningful assertions on observable outcomes and invariants, including negative effects. Exercise changed FSM transitions and failure paths. Mock external boundaries, not the core rule being verified; use real policies/context logic for orchestration claims. Integration checks use disposable real DB/Redis where material; automated tests never call real external providers.
- applies_when: Behavior changes, bug fixes, state/concurrency/effect claims.
- source: [Testing examples](../testing/guidelines.md), repository done gates.
- evidence: Tests that fail for the demonstrated defect; no unauthorized record/row/state/queue changes, no success on failed effects and no duplicate effect.
- exceptions: Port stubs are appropriate for unit isolation. Do not add filler tests for a low-impact documentation/refactor change, framework internals or implementation-shaped assertions. Global cancellation assertions apply only to valid cancellable contexts, never unresolved claims.
- verification: Focused meaningful tests and relevant workflow/integration checks.

### TEST-02: Verification provenance and coverage

- Status: adopted.
- requirement: Record the exact source/workspace, commands, actual outcomes, exclusions and pending acceptance. Lint/typecheck/test are implementation ship checks; report unavailable/skipped checks honestly. Existing measured coverage targets are domain 90% (FSM 100%), application 85% (save/cancel/undo 100%), adapters 75% (error classification 90%), interfaces 70% (webhook origin 100%). Do not infer measured coverage from test counts.
- applies_when: Claiming phase completion, test/coverage results or review readiness.
- source: [Testing targets](../testing/guidelines.md), [CI](../../.github/workflows/ci.yml), [plan conventions](../plans/plan-conventions.md).
- evidence: Fresh check results and their true scope; separate fixture, live-provider, chat and historical evidence.
- exceptions: For documentation-only work validate links/structure; expensive unrelated suites need not be rerun. Missing relevant infrastructure is a limitation, not a pass. Existing targets are not an excuse to invent new percentages or demand unrelated global cleanup.
- verification: Results/provenance review. Root lint excludes `tests/` and `ai/`; root typecheck includes `src/`. Inspect the current configuration when it changes.

### DOC-01: Canonical documentation stays synchronized

- Status: adopted.
- requirement: Functional/API/UX changes update the feature contract; schema changes update the data model. Document implemented behavior and label future work with a destination. Decisions/trade-offs use the actual ADR template. Changes under `docs/adr/` or `docs/features/` update the respective README index. New policy/skill/plan documentation is English with valid local links.
- applies_when: Contracts, behaviors, schema, decisions or documentation change.
- source: Repository documentation convention, [ADR template](../templates/adr.md), [writing examples](../../ai/skills/create-doc/documentation-guidelines.md).
- evidence: Canonical change and index diff, link checks and separation of target versus current behavior.
- exceptions: Preserve historical evidence and unrelated existing language; user-facing Spanish examples remain appropriate. A plan-only update does not claim implementation or require rewriting feature docs as delivered behavior.
- verification: Documentation/source comparison and link checks.

### ROLL-01: Compatibility, rollout and rollback

- Status: conditional.
- requirement: Preserve admitted jobs/persisted payloads or define explicit compatibility. Document mode/flag/provider/version changes and safe rollback. Shadow observes without dispatching proposals. Do not promote rollout or claim provider accuracy from offline fixtures. Releases and migration reversals follow their documented non-destructive procedures.
- applies_when: Queue/state/schema versions, flags, providers, evaluation or release changes.
- source: [Routing](../features/incoming-message-routing.md), [evaluation](../features/semantic-router-evaluation.md), repository rollback convention.
- evidence: Existing/queued-work tests, mode transitions, version provenance and explicit pending live/promotion gates.
- exceptions: New scoped capabilities may be deferred with a destination; a review result never authorizes rollout, merge or deployment.
- verification: Compatibility tests and release-evidence review.

### MAINT-01: Keep changes proportional

- Status: advisory.
- requirement: Prefer clear names, cohesive ownership, reuse of existing ports and removal of duplicated decisions. Introduce abstractions only when they clarify an actual contract or repeated need. Consider complexity/coupling/performance with a concrete trigger and impact.
- applies_when: Code-quality recommendations and refactors.
- source: Approved quality-plan design and modular-monolith ADRs.
- evidence: Specific duplication, dependency or cost scenario plus a small justified adjustment.
- exceptions: No universal file/function length limit or mandatory architectural rewrite; distinguish preferences from defects.
- verification: Review; suggestions are not blocking findings without a demonstrated requirement or impact.

## Source reconciliation and maintenance

The approved 2026-11-30 quality plan adopted this catalog and its integration. General rules formerly repeated in AGENTS, testing and TypeScript guides now live here; those guides supply examples. Module documentation retains current port locations, with ARCH-01/02 governing dependency interpretation. This preserves manual DI and application-owned ports instead of adopting the old literal "application imports domain only" table. Guarded state-aware application policies are compatible with FSM authority; no nonexistent `ConversationFSM.ts` is required. Tests may use supported recovery messages after dependency failures, while never claiming an effect succeeded.

Frontend/Tailwind guidance and missing commit-message/documentation/template references were stale skill instructions, not new backend requirements. Existing broad architecture summaries and historical ADR text are not rewritten wholesale; inspect the applicable newer feature/ADR when details differ. Record any newly unresolved conflict before enforcing it. Do not weaken rules merely because existing code violates them or because a staged edit proposes removing them.
