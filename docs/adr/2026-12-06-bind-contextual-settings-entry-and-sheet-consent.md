# Bind Contextual Settings Entry and Sheet Consent

**Date**: 2026-12-06
**Status**: Accepted
**Deciders**: Product owner (approved contracts and full-plan implementation instruction)

## Context

The settings shortcut bypassed semantic interpretation and settings replies used exact written confirmations. The approved master phase 6 requires explicit idle entry, one active process, a fresh request after an expense, and presented controls for consequential settings confirmations. Existing versioned activation already protects historical expense destinations.

## Considered Options

1. Extend lexical shortcuts and retain written activation fallback.
2. Let a model request change or activate a destination directly.
3. Use constrained interpretation for navigation/edits and persisted presentation evidence for current controls.

## Decision

Choose option 3 for Telegram idle entry, the root menu and sheet changes within the current Google file. This extends ADR-023 and the scoped review-control decision; it does not migrate file/account replacement, standalone catalog editors, onboarding or WhatsApp.

The strict parameterless entry action is reversible navigation. Only eligible idle opens the root. Active expense/recovery work blocks entry without storing an intention, suspending a draft or changing FIFO/deadlines. Informational help/data queries stay separate. Ordinary `configuración`, numbers and confirmations reach the router in migrated enabled scopes. Current callbacks and exact recovery bypass it without gaining additional authority.

Ground text and typed choices against the delivered ordered snapshot. Keep edits in the owned candidate. Intermediate consent and final activation require independent current buttons. Versioned persisted evidence binds the full candidate, source configuration/fingerprint, successful delivery and expiry. Canonical hashes tolerate JSONB key ordering. Persist before sending and mark only matching successful delivery; stale/repeated/unseen controls cannot act or invalidate newer controls.

The activation transaction independently checks final presented consent and actual execution ownership alongside the existing state/source/candidate guards. It versions the destination and atomically records a bounded idle result receipt. Notification failure cannot reclassify committed activation or replay it. No SQL migration is required.

Exact `/ajustes` recovers entry/current controls without scheduling an action or refreshing a deadline; `/cancelar` retains guarded cancellable-flow scope. Identity/access and unresolved claims retain priority. Other effects keep ordinary admission. Off/shadow/cohort rollback does not restore withdrawn text authority. Binary rollback must preserve this payload/consent contract.

## Rationale

Navigation and reversible editing can use constrained language understanding while the application owns identifiers, state and consequential consent. The existing activation transaction remains the final authority and historical expenses keep their targets. Recovery controls permit safe continuation without relying on the router.

## Consequences

### Positive

- One active process; no deferred configuration intention after a pending expense.
- Current controls and committed receipts survive router outages and presentation failures.
- Direct activation callers must satisfy persisted final consent for migrated candidates.

### Negative

- Retired written controls need a subsequent click or exact recovery command.
- Second-precision Telegram text can need a new reply when captured before presentation; buttons use receipt time.
- Sheet displays are bounded to twenty options; other settings/channel migrations remain explicit phase-7 work.
- Implementation checks do not close real-chat, provider quality, budget or promotion gates.

## References

- [ADR-023](./ADR-023-constrained-llm-semantic-router.md)
- [Explicit review controls](./2026-12-02-require-explicit-review-controls.md)
- [Versioned destinations](./ADR-029-version-spreadsheet-destinations.md)
- [Contextual settings contract](../features/contextual-settings-entry.md)
- [Implementation plan](../../ai/plans/2026_12_06-contextual_settings_entry/2026_12_06-contextual_settings_entry-plan.md)
