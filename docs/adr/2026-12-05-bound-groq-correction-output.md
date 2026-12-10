# Bound and Validate Groq Expense Correction Output

**Date**: 2026-12-05
**Status**: Accepted
**Deciders**: Engineering, under the user's request to fix the failed local child-correction trial

## Context

The owner reported that an explicitly unknown child correction during review returned only the confirmation reminder. Local allowlisted telemetry shows `correct_expense` was proposed and dispatch failed afterward. The original error was swallowed without a correction-specific diagnostic, so those logs cannot prove truncation, invalid JSON, schema rejection or provider failure as the incident's exact cause.

Groq correction used a 512-token JSON-object request with default reasoning, unlike the bounded GPT-OSS profiles already used by extraction and routing. A missing, malformed or truncated response raised generic errors, and a parseable truncated response could be accepted. Neither case may authorize selection or a financial effect.

## Considered Options

1. Add lexical child-selection shortcuts or bypass model output validation.
2. Retry failed corrections, salvage partial output or use another provider implicitly.
3. Apply an explicit bounded correction profile, validate completion and schema, classify failures safely and explain failure while preserving review controls.

## Decision

Choose option 3 for the selected Groq primary adapter. Exact `openai/gpt-oss-20b` and `openai/gpt-oss-120b` corrections use low reasoning, a 1,024 completion-token cap and a strict JSON schema. The wire object requires all eight correction fields, with nullable values and no extra properties. The existing shared Zod validator still checks intent/field semantics. Other Groq models retain JSON-object mode, their 512-token cap and no reasoning override.

Correction requests set a 30-second SDK timeout and zero retries. Require one normally completed response; reject truncated output even when its JSON parses, refusals/tool calls, empty content, malformed JSON and invalid schema. Throw bounded `LLMCorrectionError` codes without provider bodies, prompts or SDK causes. Record `llm_correction_failed`, profile `groq-correction-v2`, provider/model, bounded finish reason, numeric token/duration/HTTP metadata and error code only. Diagnostic failure cannot replace the original correction outcome.

A dispatch failure in normal Telegram review explains that the correction could not complete and asks the user to review the current expense. It retains existing controls without claiming that an arbitrary application failure rolled back state. No retry, selection, catalog change or financial authorization is inferred. Router prompts, policy/contracts, selection ownership and rollout flags are unchanged.

## Rationale

- The correction call needs its own provider profile; the semantic-router token budget does not configure it.
- Strict wire output and application validation preserve explicitly unknown names for guarded catalog-choice handling.
- Honest failure feedback and private diagnostics support another real trial without treating mocks as provider-quality evidence.

## Consequences

### Positive

- Unknown-child correction can reach the parent-scoped delivered list through the real SDK boundary.
- Incomplete output cannot silently become a correction, and failure remains recoverable without exposing private data.

### Negative

- GPT-OSS correction permits a larger bounded completion budget; cost and live quality remain unmeasured by mocked tests.
- The original live error category is unknown. A new actual Telegram trial is required; passing fixtures does not close it.

## References

- [Existing Groq semantic profile](./2026-11-30-bound-groq-semantic-reasoning.md)
- [Expense correction](../features/expense-correction.md)
- [Natural option selection](../features/natural-option-selection.md)
- [Implementation and incident evidence](../../ai/plans/2026_12_04-natural_option_selection/2026_12_04-natural_option_selection-plan.md)
