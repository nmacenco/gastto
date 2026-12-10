# Project quality rules

## Use and authority

This is the single normative catalog of general quality requirements used by planning, execution and staged review. Select applicable rules; do not impose every category on every change. Agent access restrictions and authorization remain in [AGENTS.md](../../AGENTS.md). Feature behavior belongs in its canonical feature document and accepted ADRs.

Each rule records `id`, `requirement`, `applies_when`, `source`, `evidence`, `exceptions`, `verification` and `enforcement`. Status is **adopted**, **conditional** or **advisory**. Enforcement is **automated** (a tool fails CI on a new violation), **partial** (a tool covers part of the requirement) or **review** (only planning, review and tests verify it); planned automation is linked from the rule. A proposed rule is **pending** until explicitly adopted; pending rules cannot block a candidate. Severity depends on the demonstrated consequence, not the rule ID.

User instructions and applicable agent instructions take precedence. Use accepted ADRs and feature contracts to resolve domain-specific requirements; flag unresolved contradictions instead of choosing whichever version makes the candidate pass. An approved plan changes only its explicit scope and phase. Future roadmap decisions are not implemented behavior. Pin policy/plan versions during review; review a staged weakening of those documents against the identified approved baseline.

Evaluate rules as `satisfied`, `violated`, `not_applicable` or `not_verified`, with evidence. A marked checkbox, a successful lint run or absence of a graph gap does not prove a behavioral invariant. Existing debt is separate from introduced/regressed defects unless the change makes it newly reachable or worse. Do not demand unrelated refactors.

## Rule summary

| ID | Status | Enforcement | Requirement in one line |
| --- | --- | --- | --- |
| [SCOPE-01](#scope-01-explicit-scope-and-acceptance) | adopted | review | Classify the change and map requirements to evidence before acting. |
| [ARCH-01](#arch-01-dependency-direction-and-ports) | adopted | automated | Dependencies point inward; provider SDKs stay out of domain and application. |
| [ARCH-02](#arch-02-business-ownership-and-composition) | adopted | review | Business decisions live in domain/application; transports only adapt. |
| [CONTRACT-01](#contract-01-validate-trust-boundaries) | adopted | partial | Validate every external and runtime-boundary input before effects. |
| [AUTH-01](#auth-01-identity-and-explicit-authority) | adopted | review | Identity comes from trusted context; proposals never authorize effects. |
| [STATE-01](#state-01-durable-current-state) | adopted | review | Persisted state is authority; stale context cannot authorize effects. |
| [STATE-02](#state-02-continuous-execution-ownership) | adopted | review | Lease loss invalidates all subsequent work. |
| [EFFECT-01](#effect-01-idempotency-and-uncertain-outcomes) | adopted | review | Reserve authority before effects; never auto-replay uncertain outcomes. |
| [EFFECT-02](#effect-02-separate-effect-from-presentation) | adopted | review | Announce success only after execution; keep outcomes distinct. |
| [READ-01](#read-01-read-only-invariants) | adopted | review | Informational operations change no state, binding or queue. |
| [CAP-01](#cap-01-actual-capabilities-and-readiness) | adopted | review | Offer only capabilities that are wired, enabled and ready. |
| [TS-01](#ts-01-honest-typescript-contracts) | adopted | partial | Strict types, no unjustified casts; suppressions carry a tracking reference. |
| [ERROR-01](#error-01-typed-bounded-recovery) | adopted | review | Typed errors; never swallow failures that change the result. |
| [LOG-01](#log-01-structured-private-observability) | adopted | partial | Structured Pino logs without secrets or raw content. |
| [DATA-01](#data-01-safe-schema-and-data-changes) | conditional | review | Drizzle-generated, immutable migrations; snapshot before destructive changes. |
| [SEC-01](#sec-01-abuse-and-resource-bounds) | adopted | review | Bound per-identity work, paid provider usage, sizes and external I/O time. |
| [SEC-02](#sec-02-secrets-and-cryptography) | adopted | partial | Required secrets, constant-time comparison, rotatable context-bound encryption, minimal scopes. |
| [PRIV-01](#priv-01-data-minimization-and-retention) | adopted | review | Every stored personal datum has a purpose and a retention bound. |
| [DEP-01](#dep-01-dependency-and-supply-chain) | adopted | automated | The dependency audit gate passes or has an owned, expiring exception. |
| [TEST-01](#test-01-test-behavior-and-boundaries) | adopted | review | Test observable behavior and negative effects; mock only external boundaries. |
| [TEST-02](#test-02-verification-provenance-and-coverage) | adopted | partial | Report exactly what ran; meet the measured coverage targets. |
| [DOC-01](#doc-01-canonical-documentation-stays-synchronized) | adopted | review | Keep feature, data-model and ADR documentation synchronized. |
| [ROLL-01](#roll-01-compatibility-rollout-and-rollback) | conditional | review | Preserve queued/persisted compatibility and document rollback. |
| [MAINT-01](#maint-01-keep-changes-proportional) | advisory | review | Keep changes proportional and abstractions justified. |
| [MAINT-02](#maint-02-size-ratchet) | adopted | automated | Oversized source files may not grow; new files stay under the threshold. |

## Scope and architecture

### SCOPE-01: Explicit scope and acceptance

- Status: adopted.
- requirement: Classify the change before acting. For functional, architecture, data, security or documented UX changes, read the relevant ADRs, feature contracts and architecture sections. Identify testable objectives, affected boundaries, risks and acceptance evidence. Apply the current approved phase and its prerequisites; keep deferred work explicit.
- applies_when: Planning, implementation and review; read only affected files/dependencies for behavior-preserving local refactors and reclassify if behavior changes.
- source: [Repository instructions](../../AGENTS.md), [plan conventions](../plans/plan-conventions.md).
- evidence: Selected phase, applicable rule IDs, contract/source references and requirement-to-evidence mapping.
- exceptions: No plan is required for every small change; unresolved plan selection limits compliance claims, not independent code review.
- verification: Review.
- enforcement: review.

### ARCH-01: Dependency direction and ports

- Status: adopted.
- requirement: Keep domain contracts independent of infrastructure, interfaces and provider/framework runtime types. Application depends on domain and application-owned contracts, not concrete database/channel/provider adapters or interfaces. Infrastructure implements inner ports; interfaces translate transport to application calls. Compose concrete dependencies in bootstrap. Examine new cycles or SDK leakage for their concrete impact.
- applies_when: New or changed imports, contracts, adapters or composition.
- source: [ADR-001/002/004/016](../adr/adr.md), [module examples](../architecture/module-contracts.md).
- evidence: Relevant import/call paths and the owning port/composition site, including runtime versus type-only dependencies.
- exceptions: Documented shared libraries and existing type-only Pino logger contracts under the observability convention are not automatically forbidden. Application-owned output ports may live in `application/ports/`; not every port belongs in domain.
- verification: `pnpm arch:check` for layer direction and provider SDK leaks; source/graph review for business ownership and runtime impact.
- enforcement: automated. [dependency-cruiser](../../.dependency-cruiser.cjs) runs as `pnpm arch:check` in CI and fails on any violation not listed in the [known-violations baseline](../../.dependency-cruiser-known-violations.json). The baseline holds the existing `ioredis`/`bullmq` imports in application, tracked as debt in the [medium/low audit plan](../../ai/plans/2026_12_09-audit_medium_low_improvements/2026_12_09-audit_medium_low_improvements-plan.md), phase 7. Regenerate it with `pnpm arch:baseline` only after removing violations, never to admit new ones.

### ARCH-02: Business ownership and composition

- Status: adopted.
- requirement: Keep business decisions and state transitions in domain/application policies and use cases. Workers/routes validate and adapt inputs, orchestrate typed handoffs and render results without duplicating business authorization. Use constructor DI and existing ports; preserve optional feature composition and provider independence. Keep each adapter implementation focused in its own file under the repository convention.
- applies_when: Routing, FSM, use cases, optional dependencies or bootstrap changes.
- source: [ADR-003/005/011/016](../adr/adr.md), [FSM](../architecture/fsm-states.md).
- evidence: One owner for each changed business rule; callback/worker/use-case trace and optional-feature cases.
- exceptions: State-aware application policy and guarded recovery are legitimate. The legacy phrase "only an FSM engine may branch" does not require inventing a nonexistent engine or replacing all application state checks. Cohesive helper types/functions may accompany an adapter class.
- verification: Review and meaningful boundary/integration tests.
- enforcement: review.

## Contracts, identity and state

### CONTRACT-01: Validate trust boundaries

- Status: adopted.
- requirement: Validate external and runtime-boundary inputs, including queue jobs and model proposals, before effects. Keep proposal schemas strict and actions/arguments bounded. New Fastify routes use the Zod type provider and declare tags, description and response schemas for OpenAPI. Independently instantiated Fastify tests register both Zod compilers.
- applies_when: Routes, jobs, callbacks, provider outputs, payloads or public contract changes.
- source: [Repository route convention](../../AGENTS.md), [async pipeline](../architecture/async-pipeline.md), [ADR-023](../adr/ADR-023-constrained-llm-semantic-router.md).
- evidence: Accepted/rejected payload cases, policy narrowing and generated API/schema compatibility.
- exceptions: Internal library-neutral domain types do not require a Zod dependency. Validate at the appropriate application/adapter boundary.
- verification: Typecheck, schema tests and source review.
- enforcement: partial. Typecheck and schema tests cover declared schemas; whether every boundary is validated is a review concern.

### AUTH-01: Identity and explicit authority

- Status: adopted.
- requirement: Resolve identity and ownership from trusted application context. Enforce access/deletion barriers and operation-specific consent. A model proposal, allowed action, current state or valid shape alone does not authorize financial/destructive execution. Follow the currently delivered confirmation contract and protect limited authorization from unrelated inbound messages.
- applies_when: User-owned reads/writes, financial actions, callbacks and semantic dispatch.
- source: [ADR-023](../adr/ADR-023-constrained-llm-semantic-router.md), [confirmation](../features/expense-confirmation.md), [undo](../features/undo-last-expense.md).
- evidence: Foreign identity/target, mixed/negated request, old authorization and limited-grant consumption tests.
- exceptions: Explicitly documented immediate undo remains limited to its existing grant. Planned button-only interaction is required only in its migrated scope, not globally today.
- verification: Review and effect/authorization tests.
- enforcement: review.

### STATE-01: Durable, current state

- Status: adopted.
- requirement: Use persisted conversation state as authority and guarded writes over observed revision/state/expiry. Preserve financial claims. Revalidate relevant state/configuration after async interpretation/reads and before dispatch. A stale, expired, malformed or replaced context cannot authorize an effect or revive a flow.
- applies_when: Stateful workflows, asynchronous reads and mutations.
- source: [Conversation state](../features/conversation-state-management.md), [FSM](../architecture/fsm-states.md).
- evidence: Revision, expiry, claim and configuration race cases with unchanged unauthorized targets.
- exceptions: Explicitly guarded housekeeping may change a row revision; name the exception and preserve unrelated bindings/deadlines.
- verification: Source review and concurrent/stale-context tests.
- enforcement: review.

### STATE-02: Continuous execution ownership

- Status: adopted.
- requirement: Preserve per-user execution ownership throughout admission, interpretation, reads, dispatch and effects. Lease loss invalidates subsequent work even if another async context is opened. Recheck actual ownership, not only an in-memory validity flag created after the loss.
- applies_when: Locks/leases, worker handoffs, OAuth admission and asynchronous stateful work.
- source: [Conversation state](../features/conversation-state-management.md), approved [quality plan](../../ai/plans/2026_11_30-staged_review_quality/2026_11_30-staged_review_quality-plan.md).
- evidence: Loss during each material await/handoff; no queue mutation or external effect after loss.
- exceptions: Read-only metadata needed to determine safe recovery may be read without regaining mutation authority.
- verification: Review plus tests using real execution/context logic and boundary-controlled races.
- enforcement: review.

## Effects, capabilities and recovery

### EFFECT-01: Idempotency and uncertain outcomes

- Status: adopted.
- requirement: Reserve/consume financial authority before an external effect; only its owner finalizes. Reject duplicate/stale authorization. Respect retry limits and distinguish known failure from uncertain provider success. Unknown outcomes remain protected; do not automatically replay an append/delete or clear its claim.
- applies_when: Append, delete, retries, duplicate delivery or multi-stage financial work.
- source: [Confirmation](../features/expense-confirmation.md), [undo](../features/undo-last-expense.md), [ADR index](../adr/README.md).
- evidence: Duplicate/reordered messages, provider uncertainty, persistence-after-success failure and matching-claim finalization.
- exceptions: An operation's approved bounded retry/recovery contract defines allowed retries.
- verification: Integration and effect-boundary tests.
- enforcement: review.

### EFFECT-02: Separate effect from presentation

- Status: adopted.
- requirement: Announce success only after successful execution. Bind controls to successful presentation as required. A failed response after an effect must not reclassify success as a failed effect or replay it. Keep execution, presentation and recovery outcomes distinct.
- applies_when: Messaging after mutations, presented confirmation, queue advancement and tool telemetry.
- source: [Confirmation](../features/expense-confirmation.md), [conversation state](../features/conversation-state-management.md).
- evidence: Delivery failure before/after execution, re-presentation and zero duplicate writes; proposal and dispatch observations distinguished.
- exceptions: Best-effort notification may fail independently when the feature explicitly records the result.
- verification: Review and failure-order tests.
- enforcement: review.

### READ-01: Read-only invariants

- Status: adopted.
- requirement: An informational operation preserves the draft, pending stage, binding, deadline, queue and configuration unless an explicitly documented security-housekeeping rule applies. Never infer confirmation/cancellation, refresh expiry or defer an action from a question.
- applies_when: Informational/help/data-query operations in active or idle workflows.
- source: [Contextual help](../features/contextual-help.md), [undo](../features/undo-last-expense.md).
- evidence: Before/after state/configuration/queue comparison and negative assertions on mutations and external effects.
- exceptions: Consume limited immediate-undo eligibility under the existing guarded housekeeping rule; this does not change the financial review binding.
- verification: Operation and workflow tests with real application policy.
- enforcement: review.

### CAP-01: Actual capabilities and readiness

- Status: adopted.
- requirement: Derive offered actions/instructions from wired handlers, channel, flags, provider support and relevant readiness. Distinguish missing setup, unavailable capability and metadata failure. Stored credentials are not proof of live provider access. A suggested continuation must be executable in the stated context.
- applies_when: Optional features, help, menus, setup/recovery and provider selection.
- source: [Contextual help](../features/contextual-help.md), [settings](../features/chat-spreadsheet-settings.md), [config](../architecture/config-env.md).
- evidence: Available/unavailable handler and flag/channel/provider combinations, complete/incomplete setup and failed reads.
- exceptions: A disabled option may be described as unavailable; its menu label alone does not establish support.
- verification: Composition and user-flow tests; live capability claims require live evidence.
- enforcement: review.

## Types, errors, data and API

### TS-01: Honest TypeScript contracts

- Status: adopted.
- requirement: Respect strict TypeScript and lint configuration, await/handle promises, avoid `any` and unjustified casts/suppressions, and use type imports appropriately. With exact optional properties, include `| undefined` only when explicit undefined assignment is part of the contract; omit the property otherwise. Do not add redundant `undefined` to `unknown`/`any`. Every `@ts-expect-error` in production code states its reason and a tracking reference (an issue `(#123)` or an `(ai/plans/<plan>)` path) to the work that removes it; in tests, a `@ts-expect-error` used as a deliberate type assertion needs only a description. `@ts-ignore` and `@ts-nocheck` are not used.
- applies_when: TypeScript changes and contracts.
- source: [tsconfig](../../tsconfig.json), [ESLint](../../eslint.config.js), [optional example](../typescript/explicit-undefined-optional-properties.md), [top-type example](../typescript/redundant-undefined-on-top-types.md).
- evidence: Compiler/lint results on their actual scope and justification for changed assertions or suppressions.
- exceptions: A narrow boundary cast or suppression requires a concrete reason; tests do not justify hiding core contract errors.
- verification: Typecheck, lint and source review.
- enforcement: partial. `pnpm typecheck` and `pnpm lint` run in CI on `src/`; the lint rule `@typescript-eslint/ban-ts-comment` ([ESLint](../../eslint.config.js)) enforces the suppression format. Planned: typecheck and lint of `tests/` ([critical audit plan](../../ai/plans/2026_12_09-audit_critical_fixes/2026_12_09-audit_critical_fixes-plan.md), phase 3). Casts and assertions remain a review concern.

### ERROR-01: Typed, bounded recovery

- Status: adopted.
- requirement: Distinguish domain, infrastructure, stale-context and delivery outcomes. Provide supported recovery without leaking stack traces or provider details. Do not swallow failures that change the claimed business result or reset unrelated work. Log safe structured diagnostic metadata.
- applies_when: Error mapping, catches, fallbacks and user feedback.
- source: [Error taxonomy](../architecture/error-taxonomy.md), [recovery behavior](../features/conversation-state-management.md).
- evidence: Failure-path result, state and message assertions, including unchanged claims when recovery cannot be confirmed.
- exceptions: Nonfatal telemetry failures may be isolated; a supported recovery message can be sent after a dependency fails. Legacy generic retry tables do not override newer operation-specific uncertainty rules.
- verification: Source review and failure-injection tests.
- enforcement: review. Planned: a lint rule banning untyped `new Error` in domain and application ([medium/low audit plan](../../ai/plans/2026_12_09-audit_medium_low_improvements/2026_12_09-audit_medium_low_improvements-plan.md), phase 6).

### LOG-01: Structured, private observability

- Status: adopted.
- requirement: Application/server logging uses injected Pino and structured objects with stable codes and safe context. Exclude secrets, raw messages/payloads, provider bodies and private guidance from telemetry. Proposal, authorization, dispatch, result and delivery are distinct facts.
- applies_when: Server logging, monitoring and telemetry changes.
- source: [Observability](../architecture/observability.md).
- evidence: Allowlisted observation schemas and logger-boundary assertions excluding private content.
- exceptions: Documented pre-bootstrap structured stderr and standalone tooling/CLI output are outside the server Pino convention. Do not test Pino's formatting internals.
- verification: Schema/logger tests and review.
- enforcement: partial. Logger redaction and scrubber tests guard the shared logger; what each call site logs is a review concern.

### DATA-01: Safe schema and data changes

- Status: conditional.
- requirement: Define schemas first and generate migrations with Drizzle. Applied migrations are immutable; reversals require a new migration. Declare FK `onDelete`, index query/order/FK columns and document indexes/relationships. Use transactions for multi-table mutations and idempotent seeds. Destructive changes require explicit authorization before generation and a snapshot before application; never touch production data through this workflow.
- applies_when: DB/schema/migration/query or seed changes.
- source: [Agent DB convention](../../AGENTS.md), [data model](../architecture/data-model.md).
- evidence: Schema/generated diff, FK/index/transaction reasoning, migration validation and updated model documentation.
- exceptions: Documented migration hotfixes only; obtain the specific required authorization. A docs-only change does not require applying a migration.
- verification: Schema review and authorized local migration/integration checks.
- enforcement: review.

## Security, privacy and dependencies

### SEC-01: Abuse and resource bounds

- Status: adopted.
- requirement: Bound the work any single identity can cause. Inbound messages, access requests, operator notifications and paid provider usage (LLM calls/tokens) have per-identity limits or quotas checked before work is enqueued or paid for. HTTP rate limits key on the real client identity from a trusted source, never on a shared proxy address or an untrusted forwarding header. Every external I/O call (HTTP, provider SDK, mail) has a timeout; a timed-out financial effect is an uncertain outcome under EFFECT-01. Inputs, payloads, retries and fan-out are size- and count-bounded. Self-service registration in production requires explicit approval.
- applies_when: Entry points (webhooks, routes, callbacks), queues, provider/LLM adapters, notification paths and access/onboarding flows.
- source: 2026-12-09 audit, [critical audit plan](../../ai/plans/2026_12_09-audit_critical_fixes/2026_12_09-audit_critical_fixes-plan.md), [high audit plan](../../ai/plans/2026_12_09-audit_high_priority_fixes/2026_12_09-audit_high_priority_fixes-plan.md), [config](../architecture/config-env.md).
- evidence: Limit/quota tests (allowed, blocked, window expiry, limiter failure policy), timeout tests mapping to the adapter's error taxonomy, and the identity key used by each limiter.
- exceptions: A documented fail-open policy for an unavailable limiter is allowed when it is logged and the route is not security-critical. Internal CLIs run by operators are outside per-identity limits.
- verification: Review and boundary tests.
- enforcement: review.

### SEC-02: Secrets and cryptography

- Status: adopted.
- requirement: Secrets are required configuration with no fallback values and are never logged or committed. Compare secrets and tokens in constant time. Encrypt stored credentials with authenticated encryption, a random nonce of the algorithm's standard size, associated data binding the ciphertext to its owner and field, and a key identifier that allows rotation without downtime. Request the minimal OAuth scopes the feature needs, protect authorization flows with single-use state (and PKCE where supported), and verify which external account was linked before trusting it.
- applies_when: Configuration, authentication middleware, token storage, encryption code and OAuth/provider linking.
- source: [Repository secret rules](../../AGENTS.md), [config](../architecture/config-env.md), 2026-12-09 audit.
- evidence: Env schema cases for required secrets, encryption round-trip/tamper/wrong-key/legacy tests, linked-account verification tests and the scope list with its justification.
- exceptions: Existing ciphertexts without key identifier or associated data remain readable during a documented migration window. Test fixtures may contain obvious fake secrets.
- verification: Review, env schema tests and cryptography tests.
- enforcement: partial. The env schema rejects missing secrets and malformed keys at startup; the remaining requirements are review concerns.

### PRIV-01: Data minimization and retention

- Status: adopted.
- requirement: Store personal or financial raw data (message text, chat identifiers, provider payloads) only when a feature needs it, and record the purpose and retention bound in the data model. Queues and caches expire entries by age, not only by count. Soft-deleted or superseded records do not keep raw content beyond the retention bound. Account deletion and retention paths cover every store (database, Redis keys, queue jobs). Logs and telemetry follow LOG-01.
- applies_when: New or changed persisted fields, queue payloads and options, cache keys, retention jobs and deletion flows.
- source: [Data model](../architecture/data-model.md), [observability](../architecture/observability.md), 2026-12-09 audit.
- evidence: Documented purpose and retention for each raw field, queue options with an age limit, and purge or deletion tests covering every store.
- exceptions: Data under an explicit legal or audit retention requirement keeps that documented bound. Short-lived locks and markers with a TTL need no separate retention entry.
- verification: Schema/payload review and retention tests.
- enforcement: review.

### DEP-01: Dependency and supply chain

- Status: adopted.
- requirement: The production and full dependency audit gates pass, or each advisory has an owned, approved and expiring exception. Overrides resolve to patched versions and are revisited when their upstream fixes ship. Lifecycle build scripts run only for allowlisted packages. Prefer a minimum release age for new versions and keep patch and minor updates current on a regular cadence. CI actions and container images are pinned by digest or commit.
- applies_when: Dependency, lockfile, override, workspace, CI or container changes, and every release.
- source: [Security audit script](../../scripts/security/audit.mjs), [workspace](../../pnpm-workspace.yaml), [CI](../../.github/workflows/ci.yml), [Dockerfile](../../Dockerfile).
- evidence: Audit gate output, the exception record when one applies, and the resolved versions of changed overrides.
- exceptions: Dev-only advisories with no runtime path can carry a documented exception; they still need an owner and an expiry.
- verification: CI audit gates and review.
- enforcement: automated. `pnpm security:audit` and `pnpm security:audit:all` fail CI on any advisory without a valid exception.

## Tests, documentation and release

### TEST-01: Test behavior and boundaries

- Status: adopted.
- requirement: Functional changes have meaningful assertions on observable outcomes and invariants, including negative effects. Exercise changed FSM transitions and failure paths. Mock external boundaries, not the core rule being verified; use real policies/context logic for orchestration claims. Integration checks use disposable real DB/Redis where material; automated tests never call real external providers.
- applies_when: Behavior changes, bug fixes, state/concurrency/effect claims.
- source: [Testing examples](../testing/guidelines.md), repository done gates.
- evidence: Tests that fail for the demonstrated defect; no unauthorized record/row/state/queue changes, no success on failed effects and no duplicate effect.
- exceptions: Port stubs are appropriate for unit isolation. Do not add filler tests for a low-impact documentation/refactor change, framework internals or implementation-shaped assertions. Global cancellation assertions apply only to valid cancellable contexts, never unresolved claims.
- verification: Focused meaningful tests and relevant workflow/integration checks.
- enforcement: review.

### TEST-02: Verification provenance and coverage

- Status: adopted.
- requirement: Record the exact source/workspace, commands, actual outcomes, exclusions and pending acceptance. Lint/typecheck/test are implementation ship checks; report unavailable/skipped checks honestly. Existing measured coverage targets are domain 90% (FSM 100%), application 85% (save/cancel/undo 100%), adapters 75% (error classification 90%), interfaces 70% (webhook origin 100%). Do not infer measured coverage from test counts.
- applies_when: Claiming phase completion, test/coverage results or review readiness.
- source: [Testing targets](../testing/guidelines.md), [CI](../../.github/workflows/ci.yml), [plan conventions](../plans/plan-conventions.md).
- evidence: Fresh check results and their true scope; separate fixture, live-provider, chat and historical evidence.
- exceptions: For documentation-only work validate links/structure; expensive unrelated suites need not be rerun. Missing relevant infrastructure is a limitation, not a pass. Existing targets are not an excuse to invent new percentages or demand unrelated global cleanup.
- verification: Results/provenance review. The scope of each check is defined by its configuration, not by this document: inspect [ESLint](../../eslint.config.js), [tsconfig](../../tsconfig.json), [Vitest](../../vitest.config.ts) and [CI](../../.github/workflows/ci.yml) before claiming what a check covered.
- enforcement: partial. CI runs the test suite; coverage targets are not yet enforced by thresholds ([medium/low audit plan](../../ai/plans/2026_12_09-audit_medium_low_improvements/2026_12_09-audit_medium_low_improvements-plan.md), phase 10).

### DOC-01: Canonical documentation stays synchronized

- Status: adopted.
- requirement: Functional/API/UX changes update the feature contract; schema changes update the data model. Document implemented behavior and label future work with a destination. Decisions/trade-offs use the actual ADR template. Changes under `docs/adr/` or `docs/features/` update the respective README index. New policy/skill/plan documentation is English with valid local links.
- applies_when: Contracts, behaviors, schema, decisions or documentation change.
- source: Repository documentation convention, [ADR template](../templates/adr.md), [writing examples](../../ai/skills/create-doc/documentation-guidelines.md).
- evidence: Canonical change and index diff, link checks and separation of target versus current behavior.
- exceptions: Preserve historical evidence and unrelated existing language; user-facing Spanish examples remain appropriate. A plan-only update does not claim implementation or require rewriting feature docs as delivered behavior.
- verification: Documentation/source comparison and link checks.
- enforcement: review.

### ROLL-01: Compatibility, rollout and rollback

- Status: conditional.
- requirement: Preserve admitted jobs/persisted payloads or define explicit compatibility. Document mode/flag/provider/version changes and safe rollback. Shadow observes without dispatching proposals. Do not promote rollout or claim provider accuracy from offline fixtures. Releases and migration reversals follow their documented non-destructive procedures.
- applies_when: Queue/state/schema versions, flags, providers, evaluation or release changes.
- source: [Routing](../features/incoming-message-routing.md), [evaluation](../features/semantic-router-evaluation.md), repository rollback convention.
- evidence: Existing/queued-work tests, mode transitions, version provenance and explicit pending live/promotion gates.
- exceptions: New scoped capabilities may be deferred with a destination; a review result never authorizes rollout, merge or deployment.
- verification: Compatibility tests and release-evidence review.
- enforcement: review.

### MAINT-01: Keep changes proportional

- Status: advisory.
- requirement: Prefer clear names, cohesive ownership, reuse of existing ports and removal of duplicated decisions. Introduce abstractions only when they clarify an actual contract or repeated need. Consider complexity/coupling/performance with a concrete trigger and impact.
- applies_when: Code-quality recommendations and refactors.
- source: Approved quality-plan design and modular-monolith ADRs.
- evidence: Specific duplication, dependency or cost scenario plus a small justified adjustment.
- exceptions: No universal function length limit or mandatory architectural rewrite; distinguish preferences from defects. File growth is governed by MAINT-02.
- verification: Review; suggestions are not blocking findings without a demonstrated requirement or impact.
- enforcement: review.

### MAINT-02: Size ratchet

- Status: adopted.
- requirement: Non-test TypeScript source files stay at or below 800 lines. A file already above the threshold is recorded in a baseline with its current size and may not grow; when it shrinks, the baseline is lowered. A new file above the threshold needs a baseline entry justified in its change. The ratchet does not require splitting existing files; it stops further growth until a planned refactor reduces them.
- applies_when: Any change to `src/**/*.ts` outside tests.
- source: 2026-12-09 audit (a 4497-line message worker), [medium/low audit plan](../../ai/plans/2026_12_09-audit_medium_low_improvements/2026_12_09-audit_medium_low_improvements-plan.md), phases 8 and 9.
- evidence: Ratchet output and, for a baseline increase, the justification in the change.
- exceptions: Generated files and schema definitions may be excluded in the ratchet configuration with a reason.
- verification: Ratchet script in CI and review of baseline changes.
- enforcement: automated. [The ratchet script](../../scripts/quality/file-size-ratchet.mjs) runs as `pnpm quality:file-size` in CI against [the baseline](../../scripts/quality/file-size-baseline.json). After shrinking a baselined file, run `pnpm quality:file-size --update` to lower its entry; never raise an entry without the justification described above.

## Severity guidance

Severity follows the demonstrated consequence, not the rule ID. Use this table as the default and adjust it with evidence.

| Severity | Typical consequence | Examples |
| --- | --- | --- |
| Critical | Cross-user data access, unauthorized or duplicated financial effect, secret disclosure, or a broken release gate on the main branch | IDOR on expenses (AUTH-01), replayed append (EFFECT-01), leaked encryption key (SEC-02) |
| High | Reachable abuse with material cost or denial of service, silent data loss, or account takeover requiring social engineering | Unbounded LLM usage (SEC-01), undo deleting the wrong row (EFFECT-01), unverified OAuth account linking (SEC-02) |
| Medium | Weakened defense in depth, privacy or retention gaps, or a reliability risk without direct data loss | No key rotation (SEC-02), raw messages kept indefinitely (PRIV-01), missing timeouts (SEC-01) |
| Low | Hygiene, hard-to-exploit weaknesses or maintainability debt | Non-constant-time comparison behind a rate limit (SEC-02), dead code (MAINT-01) |

## Maintenance

- Last reviewed: 2026-12-09.
- Review triggers: every security or quality audit, a new class of incident, or at least once per quarter.
- Changing a rule follows the authority rules above: a proposed rule is pending until adopted, and a rule is not weakened because existing code violates it.
- Existing debt against the rules adopted on 2026-12-09 is tracked in the [critical](../../ai/plans/2026_12_09-audit_critical_fixes/2026_12_09-audit_critical_fixes-plan.md), [high](../../ai/plans/2026_12_09-audit_high_priority_fixes/2026_12_09-audit_high_priority_fixes-plan.md) and [medium/low](../../ai/plans/2026_12_09-audit_medium_low_improvements/2026_12_09-audit_medium_low_improvements-plan.md) audit plans. That debt does not block unrelated changes, but a change must not make it worse or newly reachable.

## Source reconciliation and maintenance

The approved 2026-11-30 quality plan adopted this catalog and its integration. General rules formerly repeated in AGENTS, testing and TypeScript guides now live here; those guides supply examples. Module documentation retains current port locations, with ARCH-01/02 governing dependency interpretation. This preserves manual DI and application-owned ports instead of adopting the old literal "application imports domain only" table. Guarded state-aware application policies are compatible with FSM authority; no nonexistent `ConversationFSM.ts` is required. Tests may use supported recovery messages after dependency failures, while never claiming an effect succeeded.

Frontend/Tailwind guidance and missing commit-message/documentation/template references were stale skill instructions, not new backend requirements. Existing broad architecture summaries and historical ADR text are not rewritten wholesale; inspect the applicable newer feature/ADR when details differ. Record any newly unresolved conflict before enforcing it. Do not weaken rules merely because existing code violates them or because a staged edit proposes removing them.
