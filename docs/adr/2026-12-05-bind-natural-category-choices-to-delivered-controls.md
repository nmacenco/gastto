# Bind Natural Category Choices to Delivered Controls

**Date**: 2026-12-05
**Status**: Accepted
**Deciders**: Product owner (approved contracts, implementation request and bounded prerequisite exception)

## Context

Unknown-category correction previously repeated `elegir Nombre`, accepted a suggested name through `sí` and bypassed conversational routing. A natural ordinal cannot safely select from an unseen or changed catalog. Existing catalog consent and final financial confirmation have independent authority.

## Considered Options

1. Extend lexical choice commands and select from the current database ordering.
2. Let the model return a category identifier or confirm catalog/financial work.
3. Resolve one user-facing reference against an application-owned delivered snapshot, with typed controls and guarded application selection.

## Decision

Choose option 3 for Telegram category choose only. Extend the existing option snapshot/resolver and semantic router; retain spreadsheet dispatch ownership and add an expense-owned dispatcher. The model sees positions/labels and proposes only `select_option` or request-only choice controls. It cannot provide trusted IDs or consent.

Persist at most 20 active options per page with stable full-baseline ordering. Bind opaque `ec1` callbacks to the persisted choice, stage, presentation, page and configuration version. Persist unpresented controls before sending and mark only the same successfully delivered snapshot. Use guarded row writes, current live execution ownership and the existing transactional existing-option commit with `add: false`. Reject stale receipts/catalog/configuration rather than reapplying a reference to a replacement list.

Current callbacks and exact `/opciones` / `/cancelar` remain available without model calls. Off/shadow cannot restore withdrawn text authority. Selection/back returns an advanced unpresented review binding and the existing amount-stage presentation; no choice action authorizes a financial effect. Failed result delivery never replays selection.

Keep the separately named exact catalog-consent stage as compatibility assigned to master phase 5. Preserve subcategory/WhatsApp compatibility until their named phases. The owner explicitly allowed phase 1 on the current normal-review/query baseline while zero/high explicit controls and preceding acceptance remain open. This exception does not close those gates or authorize rollout.

## Rationale

- Users can choose the option actually shown using natural language or a button.
- Application identity, snapshot, active catalog/configuration and lease checks remain authoritative.
- Delivery failures and obsolete pages cannot acquire authority over a later draft.
- The existing transaction, review confirmation and FIFO mechanisms remain reusable.

## Consequences

### Positive

- Unambiguous references return to the corrected review without catalog or financial effects.
- Recovery remains usable through buttons/formal commands when the model is unavailable.
- Legacy choices remain recoverable without treating unseen options as presented.

### Negative

- A failed/oversized presentation requires recovery before selection.
- Unsupported labels/catalog size are reported rather than silently truncated.
- New callback jobs require coordinated binary rollback; manual/provider acceptance remains separate from automated fixture evidence.

## References

- [ADR-023](./ADR-023-constrained-llm-semantic-router.md)
- [Normal-review controls](./2026-12-02-require-explicit-review-controls.md)
- [Natural option selection](../features/natural-option-selection.md)
- [Implementation plan and prerequisite exception](../../ai/plans/2026_12_04-natural_option_selection/2026_12_04-natural_option_selection-plan.md)

## Parent-scoped follow-up (2026-12-05)

[Bind Natural Subcategory Choices to Current Parent Controls](./2026-12-05-bind-natural-subcategory-choices-to-parent-controls.md) extends the same contract to Telegram subcategories under the owner's explicit full-plan instruction. The category-only statements above record the initial phase; WhatsApp and catalog-confirmation deferrals remain in force.
