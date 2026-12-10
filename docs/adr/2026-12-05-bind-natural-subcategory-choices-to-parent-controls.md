# Bind Natural Subcategory Choices to Current Parent Controls

**Date**: 2026-12-05
**Status**: Accepted
**Deciders**: Product owner (approved two-phase contracts and explicit full-plan implementation instruction)

## Context

The category slice binds natural references and buttons to successfully delivered snapshots. Unknown-child correction still used lexical commands even though equal child names may exist under different parents. Extending selection must preserve the reviewed parent, delivery evidence, configuration and vocabulary guards, original deadline and independent final expense confirmation.

## Considered Options

1. Retain lexical child selection and the repeated placeholder prompt.
2. Flatten children across all parents or let the model provide a parent/child ID.
3. Reuse delivered snapshots with an explicit child substep and exact active-parent checks.

## Decision

Choose option 3 for Telegram `ExpenseCategoryChoice`, `kind: subcategory`, `stage: choose`. Reuse the presenter, expense dispatcher, shared resolver and `ec1` grammar. Use synthetic `subcategory-choice` for bounded semantic proposals. Project only displayed positions/labels, with no trusted IDs or parent-switch authority.

Before presentation or selection, require the exact active parent ID/name and the proposed review's matching resolved parent. Restrict ordering/pages to that parent's active children. Explicit refresh may adopt a changed child baseline but cannot adopt a renamed, removed or inactive parent. Recheck full catalog/configuration evidence and live execution ownership after asynchronous work; the selection transaction independently checks active parent identity/name, child membership and current baseline.

Require successfully delivered presentation for both Telegram choice kinds, including legacy payloads without a configuration digest. Preserve lexical WhatsApp compatibility. Existing-child selection commits only `add: false`, returns the full corrected review and preserves correction count, batch progress and the original deadline. Preserve the warning when no child column is mapped; selecting a child does not configure one.

Current buttons and exact `/opciones` / `/cancelar` retain their guarded model-independent paths in every router mode. Off/shadow cannot restore retired written selection/discard authority. Catalog creation remains separate exact consent in `stage: confirm`, assigned to master phase 5 along with unresolved-parent child carry-over. WhatsApp migration remains master phase 7. The owner's full-plan instruction authorizes continuation with the preceding category/prerequisite evidence limits recorded; actual chat/provider/release acceptance remains open and no rollout is authorized.

## Rationale

- A reference resolves against the same parent-scoped list the user actually saw.
- Equal names in another branch cannot select or change the current parent.
- Reusing application guards and the transaction preserves independent consent and effect boundaries.

## Consequences

### Positive

- Natural child references and buttons return the exact parent/child review without catalog or financial effects.
- Stale lists, unavailable models and failed delivery retain bounded recovery and claim protection.
- The JSONB and callback contracts remain additive; no SQL migration is required.

### Negative

- A changed parent requires recovery rather than silently rebinding its children.
- Live Spanish usability, independent labels, budgets and promotion remain separate acceptance work.
- Binary rollback still requires draining incompatible workers and preserving active payloads/claims.

## References

- [Category-choice decision](./2026-12-05-bind-natural-category-choices-to-delivered-controls.md)
- [ADR-022 hierarchy](./ADR-022-linked-subcategory-hierarchy.md)
- [ADR-023 semantic routing](./ADR-023-constrained-llm-semantic-router.md)
- [Natural option selection](../features/natural-option-selection.md)
- [Implementation plan and execution evidence](../../ai/plans/2026_12_04-natural_option_selection/2026_12_04-natural_option_selection-plan.md)
