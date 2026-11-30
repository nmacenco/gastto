# Bound Groq Semantic Reasoning Within the Configured Completion Budget

**Date**: 2026-11-30
**Status**: Accepted
**Deciders**: Engineering, under the user's request to correct the reported chat failures

## Context

During local expense review, a correction after help and a separate expense both received a generic confirmation reminder. Metadata showed failed proposals, before correction or queue admission. A bounded synthetic probe reproduced Groq HTTP 400 `json_validate_failed`; the adapter incorrectly classified this as unsupported configuration. One further diagnostic request hit rate limiting. Neither rejection authorizes a business operation.

Groq GPT-OSS defaults to medium reasoning, and its completion-token cap includes reasoning and final content. The existing router cap defaults to 256 tokens. The rejection establishes a generation failure, but does not prove token exhaustion in every failed request. Strict schema validation and one call per turn must remain intact.

## Considered Options

1. Retry, salvage `failed_generation`, or fall back to another provider: increases calls or crosses the failed-proposal boundary.
2. Increase every deployment's default budget silently: broadens cost without making the affected trial explicit.
3. Bound reasoning on the supported selected models, retain the configured cap, explicitly raise the opt-in local trial cap, and distinguish generation failures from configuration errors.

## Decision

Choose option 3. The semantic transport sends `reasoning_effort: low` only for Groq's exact `openai/gpt-oss-20b` and `openai/gpt-oss-120b` models. It preserves the configured token cap. The opt-in local Compose override explicitly sets that cap to 1,024; the normal environment default remains 256. Recreating only the app applies the override without restarting stateful services.

HTTP 400 `json_validate_failed` and `tool_use_failed` become `INVALID_OUTPUT`; unsupported request/model errors and rate limiting keep their separate codes. Failed output is never recovered, logged or dispatched. There is no retry or routing fallback. Enabled review failures return an explicit interpretation-failure reply saying that this message was not applied or queued, preserving the review and queue.

The revised prompt distinguishes a standalone field correction after help from a separate complete purchase, while returning only action proposals. Application operations still interpret corrections and admit queued messages. Prompt versions advance to runtime `semantic-router-v7` and isolated evaluator `semantic-openai-v6`; financial authorization and action contracts do not change.

## Rationale

The profile changes protocol options for the shared selected primary model. It does not select another provider/model/credential for routing. Strict output validation, current snapshot checks and deterministic financial authorization remain the application boundaries. An explicit local cap makes the trial's budget reviewable; honest failure feedback makes a missing correction or queue admission visible.

## Consequences

### Positive

- One bounded routing call remains the maximum per turn, with no extra extraction on failure.
- Tests cover protocol options, error-code separation, preserved review/queue and later single-save continuation.
- Candidate-observed user phrases are development regressions with explicit provenance, not held-out accuracy evidence.

### Negative

- The local trial permits more completion tokens; actual usage and quality need measurement before promotion.
- Low reasoning and an explicit cap do not guarantee model correctness or provider availability. Failures still require a fresh user message.
- Synthetic real-provider proposals do not replace a full chat trial with write counts and telemetry.

## References

- [Groq reasoning documentation](https://console.groq.com/docs/reasoning)
- [Groq API reference](https://console.groq.com/docs/api-reference)
- [Groq structured outputs](https://console.groq.com/docs/structured-outputs)
- [Shared primary provider selection](./2026-11-29-shared-llm-provider-selection.md)
- [Incoming routing](../features/incoming-message-routing.md)
- [Contextual-help plan and incident evidence](../../ai/plans/2026_11_29-contextual_help/2026_11_29-contextual_help-plan.md)
