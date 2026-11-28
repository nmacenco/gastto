# Phase 1 implementation plan: ask for categories during expense review

## Goal

While reviewing an expense, a user can ask “¿Qué categorías tengo?” in their own words. The LLM receives the turn and requests a typed tool. Gastto executes the authorized lookup and replies with the user’s current categories. The same expense remains available for correction or explicit confirmation.

## Context

Read the [master plan](../2026_11_28-contextual_conversation_master/2026_11_28-contextual_conversation_master-plan.md) and [product analysis](../2026_11_28-contextual_conversation_master/conversational-tool-calling-analysis.md). This slice uses the review state and vocabulary reads available on develop. Phase 4 covers the separate guarded category-choice interaction.

Extend the [model port](../../../src/domain/ports/SemanticRouterPort.ts), [router adapter](../../../src/infrastructure/adapters/llm/OpenAISemanticRouterAdapter.ts), [action contract](../../../src/application/services/semantic-router/contracts.ts), [state policy](../../../src/application/services/semantic-router/policy.ts) and [worker](../../../src/interfaces/workers/message.worker.ts). Use the existing [repository ports](../../../src/domain/ports/repositories.ts) and [confirmation contract](../../../docs/features/expense-confirmation.md).

## Phases

### 1. Deliver one read-only tool from model decision to chat reply

- [x] Extend the existing structured model decision with a parameterless tool request, proposed name `list_expense_categories`. Offer it for a current, presented expense review. Pass the original text, review context and allowed actions to the model. Keep exact callbacks and financial authorization on their established paths. Exercise Spanish paraphrases and mixed requests that require clarification.
- [x] Handle a validated request in the worker through a read-only application operation. Revalidate identity, snapshot, expiry and execution ownership before dispatch. Derive the destination from the authenticated user's configuration and load its active categories using the existing repositories. Identifiers come from the application. Permit at most one dispatch per accepted turn.
- [x] Return typed results for available labels, an empty catalog, missing configuration and unavailable data. Present the actual result in Spanish. On ambiguity or an unavailable provider, give bounded guidance and let the user continue the review. Preserve its revision, expiry, confirmation binding and pending queue across a query.
- [x] Use the existing off/shadow/enabled rollout. Dispatch only in enabled mode. Verify the switch back to off during an active review. Record the proposed action, actual dispatch and result code using the existing telemetry conventions.
- [x] Test the model contract, policy and webhook-to-worker path. Assert the active user's labels, exclusion of inactive or foreign options, and absence of financial writes. Include failures, an outdated review, duplicate delivery, mixed correction/query, and a subsequent explicit confirmation that saves only once.
- [ ] Run a live chat trial with the semantic provider enabled and two known active category names. Present an expense, ask “¿Qué categorías tengo?” and then “¿Con qué categorías puedo clasificar este gasto?”. Compare each reply to the configured catalog and verify model proposal plus tool dispatch in telemetry. Correct the amount and check the same draft is presented for explicit confirmation. Record baseline and trial observations in the master plan.
- [x] Document delivered behavior in the routing feature and update its index. Run `pnpm test`.
- [x] Run `pnpm run lint` and `pnpm run typecheck` to verify linting and typechecking. Fix issues if any.
- [x] Ask the user if they want to review the changes before continuing, or proceed directly with the next phase.

## Next step

Complete the phase 1 live chat trial with two known active categories and record its replies and telemetry before closing this phase or starting master phase 2.

## Execution evidence (2026-11-28)

- Implemented only this derived phase in `plan/contextual-conversation-phase-1` (`gastto-phase-1`).
- Focused contract, adapter and dispatcher verification: 66 tests passed. Expanded corpus/CLI verification: 29 tests passed.
- PostgreSQL/Redis webhook-to-worker verification: 16 tests passed, including both category questions, catalog isolation, unchanged review and pending queue, mixed-intent clarification, correction followed by one bound save despite duplicate confirmation, and active-review rollback to shadow/off.
- The first full suite exposed missing protocol coverage for the new action; corpus v7 adds eleven protocol cases and five development language cases. Historical release evidence remains unchanged.
- Final checks passed: `pnpm run lint`, `pnpm run typecheck`, and `pnpm test` (202 test files passed, 10 skipped; 2,817 tests passed, 50 skipped). The PostgreSQL/Redis expense webhook suite ran successfully, including the three added category-query scenarios. `git diff --check` is clean.
- Live chat baseline and trial remain pending; see the observations recorded in the master plan. Automated tests use controlled semantic responses and do not establish live model quality.
- Review/commit choice offered in the execution response; awaiting the user. No commit has been created. Phase 1 remains open solely for the required live trial; master phase 2 has not started.

- User-reported chat attempt: after “restaurante 50 euros TC”, “Cuales son mis categorias?” returned the existing review reminder instead of category labels. Runtime inspection showed `gastto-local-app-1` mounting `/home/nicolasmacenco/NICO/gastto/src` at `/app/src`; that checkout lacks `ListExpenseCategories`. The implementation is in `gastto-phase-1` on `feat/contextual-conversation-phase-1`. This attempt exercised the older checkout, so the implemented feature's live trial remains pending. No configuration secrets were read and the running stack was not changed.
