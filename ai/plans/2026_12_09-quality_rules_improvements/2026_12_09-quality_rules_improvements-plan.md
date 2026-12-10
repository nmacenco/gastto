# Quality rules improvements

## 🎯 Goal

Close the gaps the 2026-12-09 audit exposed in the shared quality policy:

- Add adopted rules for security, privacy, dependencies and file size.
- Record how each rule is enforced.
- Automate checks for ARCH-01, MAINT-02 and TS-01 suppressions so new violations fail in CI.

## 👀 Context

The audit found that most of its findings (LLM abuse, missing timeouts, key rotation, data retention, vulnerable dependencies) were not covered by any rule in [quality-rules.md](../../../docs/engineering/quality-rules.md). Several existing rules relied only on review, and that let violations accumulate unnoticed:

- application imports `ioredis` and `bullmq` (ARCH-01).
- 23 `@ts-expect-error` remain (TS-01).
- a worker has grown to 4497 lines (MAINT-01).

Decisions taken with the user:

- Scope: rewrite the catalog and add the new enforcement. Automation already planned in the audit plans is only cross-referenced:
  - typecheck of `tests/`
  - coverage thresholds
  - `format:check`
  - knip
  - the `new Error` lint rule
- The new rules are adopted immediately. Existing violations are existing debt, tracked by the audit plans:
  - [critical](../2026_12_09-audit_critical_fixes/2026_12_09-audit_critical_fixes-plan.md)
  - [high](../2026_12_09-audit_high_priority_fixes/2026_12_09-audit_high_priority_fixes-plan.md)
  - [medium/low](../2026_12_09-audit_medium_low_improvements/2026_12_09-audit_medium_low_improvements-plan.md)
- ARCH-01 is enforced with dependency-cruiser and a baseline of known violations.

Files and folders:

- [docs/engineering/quality-rules.md](../../../docs/engineering/quality-rules.md), [AGENTS.md](../../../AGENTS.md), [docs/architecture/module-contracts.md](../../../docs/architecture/module-contracts.md).
- [eslint.config.js](../../../eslint.config.js), [package.json](../../../package.json), [.github/workflows/ci.yml](../../../.github/workflows/ci.yml).
- [scripts/security/](../../../scripts/security/): the reference pattern for Node scripts with `node --test` tests.
- [src/bootstrap/buildDependencies.ts](../../../src/bootstrap/buildDependencies.ts): the 23 existing suppressions.

Documentation to follow: [plan conventions](../../../docs/plans/plan-conventions.md), [quality rules](../../../docs/engineering/quality-rules.md) (SCOPE-01, DOC-01, TS-01, ARCH-01, TEST-02, MAINT-01), and the [writing guidelines](../../../ai/skills/create-doc/documentation-guidelines.md).

## 🪜 Phases

### Phase 1: Rewrite the quality rules catalog

Rules: SCOPE-01, DOC-01.

This phase changes documentation only: new rules, enforcement metadata, severity guidance and maintenance notes.

- [x] Add a rule summary table at the top of `quality-rules.md` with ID, status, enforcement and a one-line requirement.
- [x] Add an `enforcement` field to every rule (`automated`, `partial` or `review`). Link to the tool or to the planned automation.
- [x] Add the section "Security, privacy and dependencies" with the adopted rules SEC-01 (abuse and resource bounds), SEC-02 (secrets and cryptography), PRIV-01 (data minimization and retention) and DEP-01 (dependency and supply chain).
- [x] Add the adopted rule MAINT-02 (size ratchet), and point the MAINT-01 exception text to it.
- [x] Extend TS-01: every suppression needs a description with a tracking reference.
- [x] Replace the stale TEST-02 verification text with links to the actual configuration.
- [x] Add a severity guidance table, maintenance metadata and an existing-debt note that links the audit plans.
- [x] Update the rule mapping line in `AGENTS.md` and the new rule IDs in the audit plans' `Rules:` lines. Exception: the audit plans live on branch `feat/security-quality-review`; the user chose not to edit them from `feat/contextual-help`, and their links resolve once the branches are integrated.
- [x] Validate the local links of the changed Markdown files. All links and anchors resolve except the 3 audit plan links, which exist on `feat/security-quality-review`.
- [x] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [x] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase. The user asked to execute the full plan without stops.

### Phase 2: ARCH-01 layer check with dependency-cruiser

Rules: ARCH-01, TEST-02.

New layer violations and provider SDK leaks into inner layers will fail CI. Known violations are kept in a baseline until the audit plans remove them.

- [x] Add `dependency-cruiser` as a devDependency.
- [x] Add `.dependency-cruiser.cjs` with these rules:
  - layer direction: domain, then application, then infrastructure and interfaces, with bootstrap composing them.
  - provider SDKs forbidden in domain and application, except the documented Pino type import.
  - type-only imports count as dependencies.
  - specs are excluded.
- [x] Generate the baseline `.dependency-cruiser-known-violations.json`. It holds 13 violations: `ioredis`/`bullmq` imports in 7 application use-cases. `preserveSymlinks` keeps the baseline paths free of package versions.
- [x] Add the script `arch:check`, add it as a CI step after Typecheck, and document it in the `AGENTS.md` commands.
- [x] Verify that a clean run passes and that a temporary forbidden import fails. Revert the forbidden import.
- [x] Set the ARCH-01 `enforcement` to automated.
- [x] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [x] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase. The user asked to execute the full plan without stops.

### Phase 3: Size ratchet and suppression format

Rules: MAINT-02, TS-01, TEST-01.

Automate MAINT-02 and the TS-01 suppression requirement.

- [x] Add `scripts/quality/file-size-ratchet.mjs` and `scripts/quality/file-size-baseline.json`:
  - threshold of 800 lines on non-spec `src/**/*.ts`.
  - fail when a baselined file grows or when a new file exceeds the threshold.
  - `--update` only shrinks the baseline.
- [x] Add `scripts/quality/file-size-ratchet.test.mjs` (`node --test`) covering: under the threshold, a new oversized file, a baselined file that grows, a baselined file that shrinks, and update mode.
- [x] Add the scripts `quality:file-size` and `quality:test`, add them to CI, and document them in `AGENTS.md`.
- [x] Configure `@typescript-eslint/ban-ts-comment` so `ts-expect-error` requires a tracking reference, and update the 23 suppressions in `buildDependencies.ts` to reference the high-priority audit plan.
- [x] Verify that a temporary oversized growth fails the ratchet and that a suppression without a reference fails lint. Revert both.
- [x] Set the MAINT-02 and TS-01 `enforcement` to automated. Exception: TS-01 stays `partial`, because `tests/` is not typechecked yet (critical audit plan, phase 3) and casts are still a review concern. Spec files only need a description on `@ts-expect-error`, because they use it as a deliberate type assertion.
- [x] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [x] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase. The user asked to execute the full plan without stops.

## ⏭️ Next step

All phases are implemented. Pending: integrate with `feat/security-quality-review` so the audit plan links resolve, then add the new rule IDs to those plans' `Rules:` lines.
