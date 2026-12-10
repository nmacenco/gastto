# Validate Contextual Settings Column Assignments

**Date**: 2026-12-08
**Status**: Accepted
**Deciders**: Product owner (approved contextual interpretation with application validation and requested phase execution)

## Context

Telegram destination reviews interpreted assignment intent through the router but parsed edits only as `campo=número`. A request such as `Medio de pago culumna 1` could not add an omitted payment field. The kind-only proposal exposed no column reference, rejected edits produced duplicate recovery replies, and assigning an occupied column silently displaced its former field.

## Considered Options

1. Keep exact commands and improve their instructions. This preserves a small implementation but does not support the requested contextual interaction.
2. Connect the onboarding phrase parser directly. This reuses field aliases but does not establish literal-reference ambiguity, current settings ownership or independent consent.
3. Extend the constrained router with one bounded assignment proposal and resolve it against the current candidate in application code.

## Decision

Choose option 3 for migrated Telegram sheet/file mapping reviews. Add strict `edit_settings_mapping { field, columnReference }`; `field` belongs to the supported enum and `columnReference` is a literal user-facing reference, not a trusted index. The model sees only bounded field labels and header positions, not provider samples, IDs, revisions or credentials. At most sixty preview columns and two hundred characters per header/reference are representable; oversized context offers back/cancel recovery without truncating the user's target.

Application resolution checks the original message, canonical-command consistency, competing/negated/mixed requests, actual column bounds, empty or duplicate headers and existing ownership. Exact canonical assignments remain usable through the enabled router. Occupied targets are rejected without displacing another field. The application preserves all unrelated mappings, updates only the guarded candidate, supersedes earlier controls and requires independent review/activation. Invalid edits return one typed, application-owned explanation without renewing the deadline or invalidating current controls.

This explicitly extends the former kind-only mapping edit boundary in the settings ADRs. Categories and payments keep their existing edit contract. Unmarked WhatsApp, account replacement and onboarding retain their existing paths. Off/shadow/provider failure never enables a lexical settings fallback or written activation. No database or callback-version migration is needed; workers sharing the new semantic contract must use compatible binaries and tuple provenance.

## Rationale

Semantic interpretation supports ordinary wording and minor mistakes while deterministic application code retains target resolution, state ownership and final consent. A separate proposal keeps the transport schema closed and leaves existing catalog/onboarding operations isolated. Rejecting occupied targets prevents silent data loss and avoids introducing implicit swaps.

## Consequences

### Positive

- Missing fields can be added in both destination-change paths.
- Context, original references and actual candidate columns remain bound together.
- Invalid input and unavailable infrastructure have distinct outcomes and reviewed guidance.

### Negative

- Interpretation still depends on the enabled router and provider availability.
- Conservative ambiguity/intent checks may require a clearer follow-up request.
- Swaps, batch assignments and physical column creation remain unsupported.
- Automated controlled-provider evidence does not establish live quality or release acceptance.

## References

- [Constrained router](./ADR-023-constrained-llm-semantic-router.md)
- [Sheet consent](./2026-12-06-bind-contextual-settings-entry-and-sheet-consent.md)
- [File consent](./2026-12-07-bind-contextual-file-destination-consent.md)
- [Contextual settings](../features/contextual-settings-entry.md)
- [Implementation plan](../../ai/plans/2026_12_08-contextual_settings_column_remapping/2026_12_08-contextual_settings_column_remapping-plan.md)
