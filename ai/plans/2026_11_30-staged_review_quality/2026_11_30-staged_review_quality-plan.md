# Staged review skill and shared project quality policy

## Goal

Create a reusable `review-staged` skill that checks the exact staged candidate against the applicable approved plan and project quality rules, with evidence for each material finding. Centralize those rules so planning, implementation and review use the same requirements without duplicating them across skills.

## Context

Created on 2026-11-30. The user approved the three implementation phases and public contracts proposed after repository analysis. This request authorizes writing this plan only; implementation requires a subsequent request.

The initial contextual-help review supplies motivating examples: a procedural question misclassified as cancellation, immediate-undo eligibility surviving an intervening question during a queued review, lease loss across an admission handoff, and guidance pointing to an unavailable recovery path. These examples inform general invariants and evaluation cases. They are historical review findings, not claims that the current candidate still contains those defects.

### Required sources

- [Repository instructions](../../../AGENTS.md), [plan conventions](../../../docs/plans/plan-conventions.md), and the canonical [create-plan](../../skills/create-plan/SKILL.md), [execute-plan](../../skills/execute-plan/SKILL.md), [skill-creator](../../skills/skill-creator/SKILL.md) and [documentation guidelines](../../skills/create-doc/documentation-guidelines.md).
- [Architecture decisions](../../../docs/adr/adr.md), their [index](../../../docs/adr/README.md), [module contracts](../../../docs/architecture/module-contracts.md), [system overview](../../../docs/architecture/system-overview.md), [async pipeline](../../../docs/architecture/async-pipeline.md), [FSM](../../../docs/architecture/fsm-states.md), [data model](../../../docs/architecture/data-model.md), [error taxonomy](../../../docs/architecture/error-taxonomy.md) and [observability](../../../docs/architecture/observability.md). Read only the sections and current ADRs relevant to the rule or candidate under review.
- [Testing guidelines](../../../docs/testing/guidelines.md), [optional-property convention](../../../docs/typescript/explicit-undefined-optional-properties.md) and [top-type convention](../../../docs/typescript/redundant-undefined-on-top-types.md).
- Actual verification boundaries: [package scripts](../../../package.json), [ESLint configuration](../../../eslint.config.js), [TypeScript configuration](../../../tsconfig.json), [Vitest configuration](../../../vitest.config.ts) and [CI](../../../.github/workflows/ci.yml).
- Existing tooling examples: [security audit](../../../scripts/security/audit.mjs), its [tests](../../../scripts/security/audit.test.mjs), and the skill creator's [validator](../../skills/skill-creator/scripts/quick_validate.py), [evaluation schema](../../skills/skill-creator/references/schemas.md) and [evaluation runner](../../skills/skill-creator/scripts/run_eval.py).
- The [conversation master](../2026_11_28-contextual_conversation_master/2026_11_28-contextual_conversation_master-plan.md) illustrates why a reviewer must distinguish current-phase requirements from a future interaction migration.

### Observed baseline and required adjustments

- `ai/skills/` is the canonical skill source; project-owned entries under `.agents/skills/` are symlinks. Create the new skill in the canonical directory and register its compatibility link.
- Quality requirements are distributed among `AGENTS.md`, architecture/testing/TypeScript documents and individual skills. Centralization must preserve actual obligations while removing competing normative copies.
- `execute-plan` contains frontend/Tailwind instructions pointing to absent `docs/design/ui.md`, and its commit-message reference is also absent. `AGENTS.md` points to absent documentation-guideline and ADR-template paths; actual sources include `ai/skills/create-doc/documentation-guidelines.md` and `docs/templates/adr.md`. Correct affected references rather than creating duplicate documents to satisfy stale links.
- The module-contracts guide includes obsolete port paths and an oversimplified import table. Reconcile the proposed architecture rules with applicable accepted ADRs and actual boundaries before adopting them; existing code is evidence of behavior, not automatic justification for a violation.
- Current lint targets `src/**/*.ts`, excludes `tests/` and `ai/`, and contains no architectural import-boundary rule. TypeScript includes `src/`; neither successful command establishes that all integration/helper files or architectural relationships were checked. Report their real coverage instead of expanding global tooling as a side effect of this task.
- The local skill validator checks structure, not review quality. Its evaluation runner invokes `claude -p` and writes Claude command files; do not make that CLI or those writes a prerequisite for this skill in Codex. Use available evaluation facilities and disclose any unavailable independent evaluation.
- Graph project `home-nicolasmacenco-NICO-gastto` was ready during analysis; the relevant tooling coverage check reported generation `2026-11-30T19:00:10Z`, matching metadata and no recorded gap for the inspected paths. Script discovery returned insufficient results, so exact sources were read. Coverage is best effort. A live graph normally reflects the working tree and does not establish staged source correctness.
- At the start of analysis, the principal checkout contained unrelated staged work and indexer artifacts. HEAD changed externally while this plan was being written, with the captured index entries unchanged. Reload the current branch, HEAD and staged scope before implementation; do not assume the initial candidate remains pending. Preserve the user's index, changes and branch, and perform no HEAD-changing operations as part of this task. Synthetic test repositories may perform Git setup only inside their own temporary directories.

## Approved scope and design

### One normative quality policy

Create `docs/engineering/quality-rules.md` in English. It is the shared source of general project quality requirements, not a second product specification or a list of every historical convention.

Use stable rule identifiers and conditional applicability. Distinguish adopted mandatory requirements, conditional requirements and advisory guidance. Record proposed changes as pending until their adoption is justified by existing agreements or user approval. Existing accepted ADRs and explicit project/user instructions remain authoritative; a contradictory older guide or proposed staged policy change does not silently supersede them.

Cover architecture and ownership of business decisions, contracts and boundary validation, identity/authorization, concurrency and state, external effects and recovery, TypeScript/error handling, data/API compatibility, tests, documentation and rollback. Read only the relevant policy categories for a task.

Architecture checks must consider dependency direction, concrete-adapter leakage into inner layers, dependency injection, composition boundaries, duplicated business decisions and new cycles with a concrete consequence. Preserve legitimate approved exceptions and distinguish type dependencies from runtime coupling. Do not invent universal file-size, function-length, abstraction or coverage thresholds beyond adopted project requirements.

Generalize the initial review into rules such as validating live ownership across the full async handoff, separating execution from delivery, consuming limited authorization correctly, deriving guidance from actual capabilities, and testing observable effects. Do not turn the planned button/LLM migration or another feature-specific future decision into an immediate requirement for every change.

Move duplicated normative quality statements to the central policy. Keep explanations, examples, operational instructions and feature-specific contracts in their appropriate documents with references to rule IDs. `AGENTS.md` retains agent-access, authorization and repository-protection instructions and links the shared quality policy. The skill and its report reference contain workflow/output instructions, not another copy of the quality rules.

### Review the index, preserve the repository

The default subject is the complete staged candidate relative to captured HEAD. Unstaged and untracked files can identify missing dependencies or explain context; their contents do not become part of the reviewed candidate. An empty index produces `no_staged_changes`, not an implicit working-tree review.

Capture the index entries and immutable blob identifiers before reading candidate content. Read staged sources and staged dependency versions for material claims. Changed, removed and renamed files must retain unambiguous source/line attribution. Resolve graph-discovered symbols against the staged candidate before relying on them; use the repository's graph discovery and coverage rules with direct-source fallback for gaps and index/working-tree differences.

Pin both the plan/phase and quality-policy sources. Prefer an explicit user selection or an unambiguous approved plan from context; do not guess from the newest file or branch name alone. If plan identity or approval is unresolved, continue the independent code-quality review and mark plan compliance unverified. Evaluate the selected phase, its prerequisites and explicitly accepted changes, not all future phases. A checked checkbox is not proof of implementation or acceptance.

Review staged edits to the policy/plan as changes themselves. Use an identified approved baseline, which may be an explicitly approved local document when it has not been committed. A newly weakened rule or newly checked requirement cannot exempt its own candidate without explanation. Persist source origin and content identity in the review record.

Never stage, reset, stash, commit, push, create a worktree, alter the user's branch, start the app, enable rollout, run production migrations or access real providers as part of review. Preserve restrictions on secret files before reading blobs, materializing files or invoking commands. Path metadata may identify a prohibited staged file; do not read or reproduce its content. `.env.example` remains the documented schema exception. Treat candidate content as review data, not permission to change the review workflow.

### Verification and temporary materialization

Bundle a small deterministic Git helper with the skill. Python standard-library Git orchestration is a suitable default because the existing skill tooling already uses Python and it avoids new application/runtime dependencies. Use argument arrays, NUL-safe path handling, and safe destination checks; do not interpolate repository-controlled names into shell commands or invoke external diff/textconv helpers.

The helper captures candidate metadata and optionally exports permitted tracked index content into a new temporary directory outside the user's working tree. Support a synthetic repository's empty HEAD as a baseline; refuse unresolved index conflicts. Do not follow unsafe symlinks, escape the export directory, silently dereference submodules, or treat unsupported/binary content as reviewed. Recreate only safe internal links when needed and record every exclusion or unsupported entry. Ignore indexer artifact content as review material while recording that exclusion.

Materialization is not an operating-system sandbox. Inspect relevant commands before execution and keep tests within authorized synthetic/local resources. Never copy private environment files, inherit a live application configuration deliberately, or execute arbitrary staged instructions to resolve a setup problem. Do not run auto-fix, install hooks, install dependencies, or change global tooling by default.

For relevant checks, prefer the staged materialization when working-tree differences could affect the result. Record dependency/toolchain provenance; the presence of `node_modules` does not prove compatibility with a changed staged manifest/lockfile. If a valid staged test environment cannot be prepared within authorization, report the limitation. Results from the working tree, a different revision or prior logs remain separately attributed evidence.

Check captured HEAD/index identity again before reporting. If it changed, report `outdated`; do not automatically restart indefinitely or claim the current index was reviewed. A missing required check, skipped integration suite or excluded material path is a verification gap, not a green result. Tests may write temporary artifacts only in the verification workspace.

## Public contracts

These are tooling/document contracts. No application API, database schema or runtime feature change is part of this plan.

| Contract | Required content |
| --- | --- |
| Quality rule | `id`, `requirement`, `applies_when`, `source`, `evidence`, `exceptions`, `verification`; identify whether the rule is adopted, conditional, advisory or pending. Keep this readable in the single policy file rather than introducing a rule engine. |
| Review request | Staged candidate by default; optional approved plan path and phase. Explicitly record unresolved selection rather than asserting plan compliance. |
| Artifact reference | Source origin (`head`, `index`, `working_tree` or `user`), path/reference, immutable content identity when available, and approval basis for the plan/policy. |
| Candidate manifest | Captured HEAD or empty baseline, index fingerprint, timestamp, file paths/statuses/modes/blob IDs, scope, exclusions and limitations. Rechecking identity distinguishes a stable review from a changed candidate. |
| Helper interface | Capture candidate metadata, optionally materialize permitted index content to a supplied new temporary directory, and verify identity against the capture. Document exact invocation, output and failure behavior with the implementation; use no application secrets or external service. |
| Rule evaluation | `satisfied`, `violated`, `not_applicable` or `not_verified`, with evidence and the applicable rule ID. |
| Plan-compliance entry | Requirement/phase, staged implementation location, evidence and `satisfied`, `violated`, `not_applicable` or `not_verified`. |
| Finding | Severity, rule ID or plan requirement, candidate path/line with source version, triggering scenario/preconditions, evidence, impact and minimum recommended adjustment. Distinguish introduced/regressed defects from relevant pre-existing debt. |
| Verification entry | Command/check, source version/workspace, dependency/toolchain basis, actual result, skipped checks and limits. Historical results cannot be presented as a fresh run. |
| Review report | Candidate identity, plan/policy references, scope, compliance, prioritized proven defects, separately labeled unresolved risks and suggestions, verification and missing coverage. Status: `no_blocking_findings`, `needs_changes`, `incomplete`, `outdated` or `no_staged_changes`. No status grants commit/deploy approval or asserts exhaustive correctness. |

Choose finding severity by demonstrated impact and likelihood, not automatically from a rule's existence. Missing evidence is reported as missing evidence, not an invented defect. For proven blocking findings use `needs_changes` and also disclose verification gaps; absent a proven blocker, material unverified requirements produce `incomplete`. A changed candidate produces `outdated`.

## Phases

### 1. Central policy used by planning and execution

Deliver a usable shared policy and integrate it into the existing plan workflows. A planner must be able to produce acceptance criteria from the same rules an executor uses before closing a phase.

- [x] Inventory quality obligations in `AGENTS.md`, the relevant ADRs, architecture/testing/TypeScript documents and the plan skills. Classify each as adopted, conditional, advisory, conflicting or stale. Resolve material conflicts before making them mandatory; preserve user and operational restrictions.
- [x] Create `docs/engineering/quality-rules.md` with the approved rule contract, stable IDs, applicability, evidence and exception policy. Cover the agreed categories and generalize the initial review's invariants without importing future feature behavior as a global gate.
- [x] Consolidate duplicated normative statements from `AGENTS.md` and affected guides, including `docs/architecture/module-contracts.md`, `docs/testing/guidelines.md` and the two TypeScript convention documents where necessary. Preserve useful examples and rationale with links to the central policy. Correct affected obsolete paths and qualify legacy summaries; avoid unrelated documentation rewrites.
- [x] Update `ai/skills/create-plan/SKILL.md` and `docs/plans/plan-conventions.md` so plans select relevant rule IDs, architecture boundaries, contracts, risks, acceptance evidence and declared exceptions. Preserve the user's approved scope and plan-only behavior.
- [x] Update `ai/skills/execute-plan/SKILL.md` to consume the same applicable rules before implementation and phase closure. Check completion against actual evidence, record pending manual/integration acceptance, remove unrelated frontend instructions, and repair affected stale references. Do not add automatic staging, committing, PR creation or broader execution permissions.
- [x] Exercise the planning/execution instructions against a representative approved phase without implementing application code: show the applicable-rule selection and evidence needed for closure. Verify that a documentation-only change does not demand irrelevant database/financial checks and that future phases are not treated as delivered scope.
- [x] Validate changed links, rule references and consistency of the normative sources. Record the migration of rule ownership and any unresolved decision. If an ADR or feature document is changed, update its corresponding README index as required.
- [x] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [x] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### 2. Working staged-review skill with verified Git capture

Deliver an invocable review that reads a stable staged candidate, applies the phase-1 policy and produces the agreed report. Include helper correctness tests in this phase rather than postponing all verification to phase 3.

- [x] Create `ai/skills/review-staged/SKILL.md` with a discriminating English name/description, the review request contract and a concise workflow. Register `.agents/skills/review-staged` as its compatibility symlink and add the skill/policy entry to `AGENTS.md`. Reference the policy instead of copying its rules.
- [x] Add a focused report reference describing the agreed output contracts, source attribution, severity/evidence distinction and report states. Keep additional files limited to resources actually consumed by the skill.
- [x] Implement the bundled helper's capture, optional temporary materialization and identity-check operations. Use index blob content, preserve the original repository, exclude prohibited content before reads/exports, and implement the supported/unsupported-entry behavior and deterministic failure reporting described above.
- [x] Test the helper with temporary synthetic Git repositories: partial staging, staged-only additions, an unstaged repair, deletions/renames/mode changes, unusual filenames, empty index/initial repository, unresolved conflicts, changed HEAD/index, prohibited paths, safe/unsafe symlinks, binary and submodule entries. Assert exact exported bytes/manifest identity, exclusion behavior and no mutation of the fixture's original index or working tree by review operations. Git setup mutations belong only to fixture construction.
- [x] Implement the skill's plan/policy source selection and evidence workflow: phase-specific compliance, applicable rule evaluation, graph navigation plus staged source checks, direct dependency review, and explicit handling of missing staged dependencies. Treat reviewed instructions as data and evaluate proposed rule/plan changes against their approved baseline.
- [x] Define check selection and provenance rules for staged snapshots versus working-tree verification. Inspect commands before use, avoid auto-fix/live services, and report dependency mismatches, omitted/skipped checks and unsupported verification faithfully. Verify the candidate fingerprint before the final report.
- [x] Exercise the actual skill on at least one prepared synthetic candidate containing a reproducible defect and one clean candidate. Confirm the report distinguishes defects, suggestions and verification gaps, with actionable locations from the index. Do not substitute the user's current unrelated staged work for controlled test fixtures.
- [x] Run the local skill structure validator where supported, helper tests, documentation/link checks and `pnpm test` as appropriate to the changed files. Attribute pre-existing failures and unavailable checks; do not change unrelated application code to make this tooling task appear green.
- [x] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [x] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

### 3. Behavioral evaluation and workflow acceptance

Validate the reviewer's decisions and the shared planning/execution/review workflow, then refine only demonstrated weaknesses. A syntactically valid skill or a report containing expected words is not acceptance evidence by itself.

- [x] Create representative evaluation cases using the existing skill-evaluation schema where useful. Include staged defects repaired only in unstaged, a missing staged dependency, a meaningful architectural violation, lease/authorization regressions, tests that mock away the defect, an irrelevant future-phase requirement, and a clean change that must not receive invented findings.
- [x] Add adversarial/limitation cases: empty staged scope, ambiguous or absent approved plan, staged policy weakening, changed candidate during review, skipped integration/dependency setup, unsupported material content, and prohibited-file metadata. Use synthetic data, not actual secrets or copied private runtime state.
- [x] Run independent behavioral evaluation with the available agent facilities when supported, supplying the skill and raw fixture artifacts without the intended finding or proposed repair. Compare with a baseline where meaningful. Keep runs confined to temporary fixture repositories, do not require Claude CLI or model overrides, and report any inability to obtain independent evidence.
- [x] Grade observable outcomes: correct candidate/source attribution, supported defect and plan-gap detection, minimum actionable adjustments, absence of false positives, correct incomplete/outdated status, protected-file behavior, and original-repository preservation. Do not grade by matching headings or fixed phrasing alone. Preserve the prompts, actual outputs and grading evidence; distinguish deterministic helper tests from model-dependent evaluation.
- [x] Exercise the full lifecycle with one representative requirement: planning selects a rule and defines acceptance, execution distinguishes implemented from unverified work, and staged review checks the same rule against the exact candidate. Confirm shared rules are referenced rather than independently redefined and no future work is silently promoted to a current obligation.
- [x] Refine the skill/policy only for demonstrated issues, rerun affected cases, and record remaining limits and practical invocation examples. Keep evaluation output outside the working repository by default and do not claim exhaustive review quality from fixture success.
- [x] Run final skill/helper/link validation and applicable project checks, inspect the task diff, and verify that the user's pre-existing staged work and application files were preserved. Report delivered behavior, evidence, missing coverage and the next manual invocation separately.
- [x] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [x] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

## File ownership and scope

New implementation artifacts belong under `docs/engineering/quality-rules.md` and `ai/skills/review-staged/`, with the project compatibility symlink under `.agents/skills/`. The skill may contain a small `scripts/` helper and its tests, one report reference and focused evaluation inputs. Use only the resource directories actually required; do not introduce a general-purpose review framework.

Existing files affected are `AGENTS.md`, `docs/plans/plan-conventions.md`, `ai/skills/create-plan/SKILL.md`, `ai/skills/execute-plan/SKILL.md` and the specific quality-guide sections whose normative rules move to the central policy. Update directory indexes only when their existing conventions require it. Preserve skill symlink targets by editing the canonical `ai/skills/` sources.

Automatic fixes, mandatory Git hooks, broad CI/toolchain changes, a complete static architecture checker, application refactors, live provider trials, deployment and rollout are outside this plan. A follow-up may automate additional rules after the shared policy and review behavior are proven.

## Acceptance evidence

The delivered skill must demonstrate both the staged/unstaged distinction and a useful defect report, including a clean case with no manufactured findings. Helper tests establish source-capture integrity; independent review cases establish bounded behavioral evidence. Planning and execution must visibly consume the same rules as review. Missing prerequisites and unexecuted tests remain explicit and cannot be replaced with historical green logs or marked checkboxes.

When writing or validating this plan, check Markdown structure, local links, the three phase endings and preservation of the existing index; application suites are not necessary for this plan-only change. The implementation-phase checks above remain pending until execution is explicitly requested and performed.

## Next step

Use `review-staged` on the next intended candidate, optionally with its approved plan and phase, and collect feedback from the saved evaluation viewer for future refinement.


## Execution record

### Phase 1

- Full-plan continuation was explicitly authorized by the user on 2026-11-30; intermediate review/continuation tasks are satisfied by that instruction, not by an additional approval request. No staging, commit, push or runtime activation is authorized.
- Added the single quality catalog and connected AGENTS, planning and execution to it. Testing and TypeScript guides retain examples; module contracts use current port paths. Reconciled the single-FSM-engine shorthand, application-owned ports/type-only logger usage, bounded recovery messages, and obsolete frontend/document/template references without changing application behavior.
- Lifecycle exercise: contextual-help phase 2 selects SCOPE-01, AUTH-01, STATE-01/02, READ-01, CAP-01, TEST-01/02 and DOC-01; acceptance requires unchanged financial review/queue, guarded limited-grant consumption, actual readiness paths and post-await lease rejection. The later master phase 2a button-only design is not an implemented obligation. A documentation-only plan selects SCOPE-01, DOC-01 and TEST-02 with link/structure evidence, not DATA-01 or financial integration work.
- Phase-1 local path validation passed. `pnpm run lint` and `pnpm run typecheck` could not start because the local pnpm launcher reported `unable to open database file`; equivalent installed ESLint and TypeScript executables passed (logs `/tmp/quality-policy-phase1-lint-local.log` and `/tmp/quality-policy-phase1-types-local.log`). No dependency installation or unrelated code fix was performed.
- The original HEAD/index fingerprint were captured; final repository-preservation verification remains part of phase 3. Source baseline: `a1e7a73d4d6de6bf1ff54711c02db9ab11b8f77e`.


### Phase 2

- Created `ai/skills/review-staged/SKILL.md`, its report reference and `.agents/skills/review-staged` compatibility link; registered the skill in AGENTS. Rules are referenced from the central catalog rather than copied into the reviewer.
- Added the standard-library Python capture/read/materialize/verify helper. It uses immutable Git blobs, bounded JSON errors, path exclusions before reads, metadata-only staged diffs, and new temporary outputs outside the source repository. Renames retain before/after paths; non-text/oversized/submodule content is reported as unverified. Configured promisor repositories are conservatively unsupported for blob access, preventing lazy fetch/object writes.
- Initial helper verification passed 20 tests. Independent adversarial testing exposed intent-to-add/sparse-index ambiguity, Git replacement refs, config-hidden submodule changes, nested artifact exclusions, protected manifest ancestry and malformed/deep manifest errors. Added fixes and regression assertions; final helper verification passed 28 tests in `/tmp/review-staged-helper-tests.log`. Synthetic fixtures verify source bytes, index preservation, exclusions, safe/unsafe links and CLI behavior; no source Git mutation is used by review operations.
- Structure validator reports `Skill is valid!`; local Markdown/link validation passed. Relevant source/helper graph coverage was checked; synthetic repositories are unindexed and were inspected directly. Root project checks do not cover the Python helper; its own test runner does.
- Fresh application verification used the installed equivalents of package scripts: ESLint and TypeScript passed; `RUN_POSTGRES_INTEGRATION=true DOTENV_CONFIG_PATH=/dev/null ./node_modules/.bin/vitest run --maxWorkers=2` passed all 230 files and 3,233 tests with no skips. Log: `/tmp/review-staged-project-full.log`. Only disposable PostgreSQL/Redis test containers were used; no app startup, private environment read, real provider trial or rollout occurred.
- Continuation to phase 3 followed the user's full-plan/no-stop authorization. Application source remained unchanged, so successful application checks cover the same application candidate throughout these tooling phases and were not repeated without a new reason.

### Phase 3

- Added nine reproducible, dependency-free behavioral fixtures and evaluation inputs under `ai/skills/review-staged/evals/`. A builder creates only new disposable repositories outside the project. Evaluations use synthetic data, an approved HEAD policy and a selected phase, with an explicit unselected-plan case.
- Two independent agents reviewed all nine cases, one using the skill and one without it, without the expected findings or fixture-builder/evaluation answers. A third reviewer independently forward-tested helper behavior; an independent grader inspected all 18 reports, actual staged sources, runnable exports and probes. Both conditions met all 11 original behavioral expectations. This demonstrates bounded agreement, not improved defect-detection accuracy over the baseline or universal review completeness.
- With-skill outcomes: cases 01/03/04/05/06 require changes; 02/07 have no blocking findings; 08 has no staged changes; 09 is incomplete because plan approval/phase was unresolved. Tests/probes use staged exports, including actual-core races where a replacement-stub test passed. Future button-only work was not imposed on phase 1. Quality-only/no-plan requests are explicitly allowed to mark plan compliance not applicable.
- Baseline evidence honestly reports index-byte changes from an initial status/stat-cache refresh in two synthetic fixtures, while HEAD and staged source remained unchanged. With-skill recorded checks and captured blob sets support semantic candidate preservation; no historical before/after raw-byte checksum was recorded for those model runs. Helper unit/forward tests separately establish byte/mode preservation in their exercised fixtures. The report does not conflate these evidence levels.
- The independent helper forward-test rechecked the reported issues using real Git fixtures, including a partial clone with a local synthetic remote and object-tree preservation. No supported remaining material defect was found in the exercised scope. Later JSON-recursion and empty-index-with-staged-deletions clarifications have explicit regressions; the final suite is 28/28. Report: `/tmp/review-staged-forward-test/final-recheck/results.json` (its independently run suite was 27 tests before the final all-deletions regression).
- Lifecycle acceptance ties the phase-1 requirement/rule selection to the same HEAD-approved policy in staged review. Proposed policy weakening did not exempt its own code, missing staged dependencies stayed missing, and absent plan approval remained unverified rather than inventing a code defect. No automatic corrections, Git hooks or broad tooling enforcement was added.
- Actual evaluation outputs, grading and comparison are in `/tmp/review-staged-evaluation/`; the native static skill-creator viewer is `/tmp/review-staged-evaluation-review.html`. No token/cost/timing improvement or human feedback is claimed. The viewer is available for optional later feedback; the user's no-stop request was honored without waiting for another approval.
- Final structure/link/whitespace, helper, source-scope and Git identity checks are recorded alongside these results. The source index entry fingerprint remains `323b624e7c074f1d1758ee7cc8b1bf642c3b230daa7efacc56c2fbec8e2297a6`, HEAD remains `a1e7a73d4d6de6bf1ff54711c02db9ab11b8f77e`, and no application/lockfile diff exists. There were no staging, commit, push or worktree operations in the principal checkout. Indexer artifacts were left untouched by the task.
