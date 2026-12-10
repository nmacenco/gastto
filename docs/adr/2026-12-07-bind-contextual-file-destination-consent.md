# Bind Contextual File Changes to Presented Destination Consent

**Date**: 2026-12-07
**Status**: Accepted
**Deciders**: Product owner (approved contracts and requested plan execution)

## Context

Sheet consent requires source-file equality. File changes need another target while preserving the active destination and historical expense references. Search/link proposals are untrusted; identifiers, delivery and consent remain application responsibilities.

## Considered Options

1. Retain the legacy parser and written Telegram confirmation.
2. Relax source-file equality for every candidate.
3. Add a discriminated file scope with grounded discovery and presented consent.

## Decision

Choose option 3 for ordinary Telegram Google file changes without account replacement. Keep v1 entry/root/sheet controls readable and introduce v2 file presentations with kind `file-change`, source ID/fingerprint and canonical full-target hash. Reuse opaque `st1` callbacks and the presenter; successful send and guarded marking are both necessary for authority.

`find_settings_file` carries only a bounded literal search/link reference. Application parsing, native-file validation and sheet read/write validation own identifiers. Displayed names/numbers/ordinals use the same snapshot as buttons. Search, selection, edits and back supersede prior controls. Selecting a file sheet always infers a new mapping. Separate mapping/category continuations precede final `Activar esta planilla` consent.

Activation derives scope from persisted evidence, validates every material candidate field and final delivered consent and retains source ownership/fingerprint checks. Only sheet scope requires source-file equality. File scope requires the presented validated file and trusted Telegram execution. Configuration, mappings, catalogs, active-version switch and idle receipt commit atomically. Credentials and historical destinations remain intact; notification failure cannot replay activation.

Unknown/malformed marked evidence fails closed. Valid old unmarked drafts recover before a fresh reply. Only trusted unmarked WhatsApp and account-replacement flows retain their grammar. Off/shadow do not restore text consent. A compatible rollback binary must retain v2 parsing, persisted-kind activation, receipts and execution guards; pause/drain workers for coordinated changes. No SQL migration or deployment is included.

## Rationale

A separate discriminator permits a different file without weakening sheet ownership. Discovery remains reversible and provider validated. A direct caller cannot substitute model arguments or channel downgrade for persisted final authority.

## Consequences

### Positive

- Recent/search/link discovery shares one guarded review path.
- Active and historical destinations remain stable until atomic activation.
- Current buttons and exact recovery remain independent of the router.

### Negative

- New drafts require a binary supporting v2; flag rollback is insufficient.
- Displayed options stay bounded to twenty with existing provider limits.
- Outside-list links use an honest generic label and canonical link.
- Offline/disposable tests do not establish live quality, operator acceptance or promotion budgets.

## References

- [Constrained router](./ADR-023-constrained-llm-semantic-router.md)
- [Sheet consent](./2026-12-06-bind-contextual-settings-entry-and-sheet-consent.md)
- [Versioned destinations](./ADR-029-version-spreadsheet-destinations.md)
- [Contextual settings](../features/contextual-settings-entry.md)
- [Implementation plan](../../ai/plans/2026_12_07-contextual_settings_file_change/2026_12_07-contextual_settings_file_change-plan.md)
