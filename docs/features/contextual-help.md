# Feature: Contextual help

## Normal review continuation (2026-12-02)

In migrated normal Telegram review, confirming/cancelling means using the current buttons or the exact formal discard escape, as documented in [review controls](./review-action-controls.md). Help and category responses do not re-present those controls or restore written consent; their draft/binding/deadline and one-message undo invariants remain unchanged. Current protocol versions are contract v6, policy v7, runtime prompt v9 and isolated evaluator prompt v8. Earlier version-specific observations below remain historical.


## Purpose

Answer procedural questions during expense review or from idle using actual Gastto capabilities, without starting another flow or changing the expense.

## Behavior (Implemented)

- The existing semantic router proposes `request_contextual_help` with exactly one topic: `change_sheet` or `settings_overview`. Eligible scopes are `IDLE/default` and a valid, successfully presented `EXPENSE_REVIEW/default`. Unknown substeps, incompatible screens, expired/unpresented reviews and financial execution claims fail closed.
- A closed application catalog supplies Spanish procedures, source identifiers and content version `contextual-help-v2`. The model chooses a topic; it cannot supply instructions, identifiers or arbitrary documentation paths. No additional generation call or runtime document retrieval occurs.
- Sheet guidance describes `configuración`, option `4. Cambiar hoja`, selection, review and explicit final confirmation. Selection alone does not activate a destination. Settings overview reflects wired Google settings, local catalogs, email replacement and actual account deletion availability. Disabled deletion is described as unavailable.
- An active expense must be confirmed or cancelled before settings can open. Zero/high-amount stages keep their own confirmation. Help preserves the draft, review binding/revision/presentation, deadline, reminders and pending FIFO queue. If the review carries the previous saved expense's one-message undo grant, security housekeeping removes only that grant through a guarded self-transition before the snapshot; the conversation row revision advances once, while the financial review binding is unchanged. It does not refresh expiry, re-present a summary, save an expense, open settings or remember a request for later. Completing one queued review may present another expense.
- Idle help works with incomplete setup. Missing/revoked stored credentials on an approved Telegram account produce the existing `continuar` instruction; incomplete initial destination/categories produce `empezar` guidance. With access approval disabled and a saved Google destination, absent/revoked credentials instead produce `configuración` then option `2. Volver a autorizar Google`; unavailable reauthorization handlers return bounded unavailability. Neither command executes automatically. Stored credentials do not establish live access; help never refreshes a token.
- Identity matching, account deletion barriers, access approval and the user lock precede help. Unapproved accounts retain access-request handling without a semantic call. One effect-free observation can occur before OAuth admission; only the validated help handoff responds there. Other proposals still require ordinary admission and current dispatch validation. There is no second router call after admission. One execution context spans admission and dispatch; lease loss invalidates that context and cannot be bypassed by opening a nested same-user scope. Cached non-help proposals rejected by OAuth or lease loss are closed with `toolDispatched: false` and `oauth_rejected | lease_lost` result metadata.
- Any non-undo inbound message consumes existing one-message immediate-undo eligibility. Idle and queued-review help perform that guarded housekeeping before capturing their snapshot. The reviewed draft, binding, deadline and queue are preserved; asking for help cannot retain permission to delete the previous saved expense without confirmation. It does not delete records or rows.
- Whole-message deterministic cancellation never uses prefix matching: `Para cambiar de hoja, ¿qué tengo que hacer?` cannot cancel a review in enabled, shadow or off mode. Mixed help/confirmation, correction, purchase, cancellation or settings orders require clarification and execute neither request. `Quiero cambiar de hoja` does not gain a settings action. Current-value questions remain separate data queries; review category queries keep their existing tool.
- Provider/schema/read failures and stale context produce bounded guidance without effects. Invalid/stale operation results use fresh state-specific recovery. Failed delivery is recorded without automatic replay.

## API / Interface

`GetContextualHelp.execute({ userId, externalId, channel, expected, topic }): Promise<ContextualHelpResult>` re-resolves identity and validates the conversation before and after stored readiness reads, comparing configuration and credential status again before returning guidance.

Results distinguish `available`, `setup_required` with `continue_oauth | start_onboarding | reauthorize_google`, `unsupported_topic`, `stale_context`, `invalid_state_context` and `unavailable`. Useful results contain topic, content version, steps, source IDs, restriction and review stage. `contextualHelpCopies` renders them; text is never executable input.

`SemanticRouterContext.help` projects allowed topic identifiers. Legacy inputs may omit it; omitted/null help cannot authorize a topic. Strict application/provider schemas reject extra fields and unknown topics. Domain types have no Zod dependency.

## Rollout and observation

The shared `LLM_PROVIDER` remains the primary selection. Versions are `semantic-contract-v4`, `semantic-policy-v5`, runtime `semantic-router-v7` and isolated evaluator prompt `semantic-openai-v6`.

Existing state/cohort/sample flags control help; defaults are unchanged. Off skips the model, shadow observes without help dispatch and keeps deterministic replies, enabled permits the validated read. Queued jobs resolve mode under the lock. Turning review off also disables its semantic category queries; deterministic continuation needs no payload rewrite.

`semantic_router_observation` records action, policy, dispatch/result, safe topic/content version and delivery outcome alongside provider/version/latency metadata. Raw text, rendered guidance, destination names, emails, credentials and full payloads are excluded.

## Provider-failure continuation

A standalone correction such as `El importe era 12 euros` remains a correction after help; a separate complete expense such as `Taxi 20 euros TC` can be queued through the existing expense dispatcher. The prompt classifies each current message independently; prior help does not make a later message mixed. No financial values are accepted from the routing proposal.

A router/provider/schema failure during review preserves the draft and queue and explicitly says the message was not interpreted or queued, inviting a fresh send. It does not fall back to a generic confirmation question or retry the original message automatically. Groq GPT-OSS reasoning and the explicit local trial budget are documented in the [provider-profile ADR](../adr/2026-11-30-bound-groq-semantic-reasoning.md). Synthetic real-provider proposal checks do not close the live-chat acceptance gate.

## Data Model

No state, queue DTO or persisted help/deferred-intent payload is added. Existing snapshots and review bindings remain authoritative; immediate-undo eligibility retains its one-message rule.

## Tests

- Operation tests use the real snapshot validator with repository boundaries: review/stage preservation, setup/capabilities, identity isolation, concurrent revision/expiry/configuration/credential changes, lease loss and read failure.
- Worker tests use the real projector/policy/resolver/help operation with controlled model/repository boundaries: access admission, no OAuth for help, mixed intent, command bypass, delivery failure and off/shadow.
- Provider HTTP contracts cover closed topics on OpenAI, Groq, NVIDIA and Anthropic, low reasoning only for supported Groq GPT-OSS models, the configured output cap and generation/configuration error separation without retries or failed-output salvage. Fixture results do not establish deployed model accuracy.
- PostgreSQL/Redis webhook integration covers review/queue preservation, duplicate ingress, later correction and one bound save, idle setup before OAuth, idle and queued-review immediate-undo housekeeping, no deletion after help, lease loss during suspended OAuth, whole-message cancellation in all modes, a working missing/revoked-credential reconnection flow and queued-turn rollback.
- Corpus `semantic-corpus-v9` / `semantic-labels-v9` contains 263 development and 59 held-out cases. It includes topic-sensitive comparison, a help protocol column across eleven scopes and Spanish examples. Version 9 adds the two reported correction/queue phrases only to development; candidate responses were observed during diagnosis and label provenance records that limitation. Independent human review and a live held-out evaluation remain pending; historical release reports are unchanged.

## Behavior (TODO)

- Complete preceding category-query chat acceptance and the manual scripts in the [implementation plan](../../ai/plans/2026_11_29-contextual_help/2026_11_29-contextual_help-plan.md). Do not infer live outcomes from fixtures.
- Approve and meet numeric release budgets, collect shadow evidence and validate the deployed provider/model before cohort promotion. Implementation does not enable a rollout.
- Additional topics/states remain later [master-plan](../../ai/plans/2026_11_28-contextual_conversation_master/2026_11_28-contextual_conversation_master-plan.md) work.

## Current-data distinction (2026-12-04)

[Current data queries](./current-data-queries.md) use the same early informational observation but separate operations: category catalog and configured destination queries read authenticated local values without credential-object access. Procedural help still uses reviewed content and stored readiness. Neither opens settings. Mixed queries/help/actions clarify before OAuth without executing either request; non-query effect proposals retain ordinary admission.

## Settings entry and recovery (2026-12-06)

Help remains informational, while explicit settings orders can propose `request_settings_entry`; see [settings](./contextual-settings-entry.md). Reviewed content v3 points to `/ajustes` and its delivered entry action so the continuation works independently of the router. Questions neither issue new bindings nor remember later entry. Settings-stage guidance describes the current reviewed screen and preserves its deadline/candidate.

## File-stage help (2026-12-07)

Settings-owned dispatch answers file/search guidance from the current presented screen: recent choices, `buscar Nombre`, a requested plain name or a supported HTTPS Google Sheets/Drive link. Back/cancel/final activation point to current controls. Mapping/category/payment help preserves candidate, binding/deadline/queue/active destination. Idle settings overview reflects the wired handler; entry still opens the root. See [file interaction](./contextual-settings-entry.md#file-destination-interaction-2026-12-07).
