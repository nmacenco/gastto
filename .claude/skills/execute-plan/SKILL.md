---
name: execute-plan
description: Execute the approved phases of a repository implementation plan using the shared project quality policy and evidence-based completion.
disable-model-invocation: true
user-invocable: true
---

# Execute an approved plan

1. Read the selected plan, repository `AGENTS.md`, [plan conventions](../../../docs/plans/plan-conventions.md) and applicable sections of the [quality policy](../../../docs/engineering/quality-rules.md). Ask for a plan only when it is not identifiable from the request/context.
2. Resolve the authorized phases. Work through one phase at a time; when the user explicitly requests the full plan or continuation without stops, continue through those phases without repeating approval questions. Otherwise follow the plan's phase-review checkpoints. Authorization to implement does not authorize Git publication, rollout or unrelated work.
3. Before editing, identify the phase's contracts, applicable rule IDs, feature/ADR sources, risks, acceptance evidence and existing local changes. Preserve unrelated edits and the index. Use the repository's graph discovery/coverage procedure when discovering code; known paths may be read directly.
4. Implement the phase's vertical slice using those contracts. Reclassify the work if its behavior/security/data impact expands. Keep a single source of requirements in the policy rather than copying rules into this skill.
5. Run relevant checks and capture the actual source/workspace, outcomes and limitations under TEST-01/02. Do not auto-fix unrelated code. Separate implementation completion from missing live/manual/integration or release acceptance. Never infer provider quality from fixtures or treat skipped checks as passed.
6. Check off only tasks supported by evidence; record exceptions and remaining acceptance. Update the plan's next step. A user's explicit full-plan instruction satisfies intermediate continuation questions, not unperformed acceptance tests.
7. At final delivery, report changes, validation and remaining risks. Offer the next action without staging, committing, pushing or creating a PR automatically. Use the [commit skill](../commit/SKILL.md) only on an explicit version-control request within the user's authorized scope.

After the final phase, suggest saving an exported conversation beside the plan when useful; do not export private content or create that artifact automatically.
