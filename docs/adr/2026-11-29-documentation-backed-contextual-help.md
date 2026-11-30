# Answer Contextual Help Through Reviewed Application Content

**Date**: 2026-11-29
**Status**: Accepted
**Deciders**: Product owner (approved contracts and implementation request)

## Context

ADR-023 deferred informational product questions until a canonical-content design existed. Users need instructions during review and before completing setup without authorizing a settings change. OAuth admission previously prevented explaining missing setup through the semantic router.

## Considered Options

1. Generate unrestricted help from prompts or retrieved documents, accepting another prose/content trust boundary.
2. Add a help router/provider, duplicating policy and primary AI configuration.
3. Extend the existing strict proposal with a closed topic and return reviewed instructions from one read-only operation.

## Decision

Choose option 3. `request_contextual_help` accepts `change_sheet | settings_overview` in eligible idle and presented review scopes. `GetContextualHelp` validates identity, state, revision, expiry, ownership and stored readiness. Its versioned catalog/copies own procedures. Runtime neither reads Markdown nor generates procedural prose.

Identity, account deletion and approval precede observation. For eligible free text, permit one effect-free proposal before OAuth admission and automatic incomplete-setup routing. Only a valid help result responds early; non-help effects retain ordinary admission and validation. This is a narrow informational exception to requiring usable Google credentials before every semantic call, including shadow calls.

Preserve deterministic commands/confirmation, reviewed drafts, bindings, deadlines and queues. Store no deferred request. Consume the existing one-message immediate-undo marker before the help snapshot; a question cannot extend deletion authority.

Reuse the shared primary AI selection, existing modes/cohorts/sampling and metadata-only observation. Add no router, generation call, extraction fallback or persisted state. State-level rollback also disables other semantic capabilities in that state.

## Review safety follow-up (2026-11-30)

Keep one execution context across OAuth admission and dispatch; nested same-user scopes cannot reset invalidation after lease loss. Expire the previous-save immediate-undo grant in both idle and queued review before help. This is a narrow security exception to preserving the conversation row revision: remove only the grant, preserve financial review binding/data, deadline and queue. Whole-message cancellation prevents procedural questions from being mistaken for commands. With access approval disabled, an existing Google destination reconnects through settings option 2, rather than restarting completed onboarding. These corrections enforce the existing ownership and explicit-authorization contracts in ADR-024.

## Rationale

Closed topic selection permits natural questions while keeping actual procedures reviewable. Read-only dependencies prevent OAuth initiation, settings entry or expense mutation. Snapshot checks discard guidance prepared from outdated workflow context.

## Consequences

### Positive

- Help works from idle and during review without a prerequisite expense.
- Procedures and environment availability are application-owned and versioned.
- Confirmation and existing flow continuation remain deterministic.

### Negative

- New topics require reviewed content and evaluation changes.
- Approved identities can incur one semantic call before Google credential admission; unapproved identities remain excluded.
- Independent labels, numeric release budgets and real chat/provider acceptance remain promotion gates; fixtures do not close them.

## References

- [Constrained router](ADR-023-constrained-llm-semantic-router.md)
- [Shared primary AI](2026-11-29-shared-llm-provider-selection.md)
- [Contextual help](../features/contextual-help.md)
- [Implementation plan](../../ai/plans/2026_11_29-contextual_help/2026_11_29-contextual_help-plan.md)
