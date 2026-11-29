# Share Primary AI Provider Selection Across Runtime Capabilities

**Date**: 2026-11-29
**Status**: Accepted
**Deciders**: Product owner (conversation request)

## Context

A local category-query trial exposed an unintended runtime split: expense extraction used the configured Groq adapter while semantic routing always constructed an OpenAI client. The router was behind a neutral port, but composition required a second credential and ignored the primary provider. This conflicts with the provider independence described in ADR-002 and ADR-023.

## Considered Options

1. Keep independent per-feature provider settings. This supports special deployments but creates accidental credential and model divergence.
2. Send every task through free-form response generation. This simplifies wiring but discards the router's typed decision and metadata contracts.
3. Resolve a shared primary configuration and keep task-specific ports and provider protocol adapters.

## Decision

Choose option 3. Bootstrap resolves the existing `LLM_PROVIDER` once and supplies its provider/model/credential to both runtime AI ports. Provider model defaults are shared constants; existing NVIDIA and Groq model settings apply to routing too. Existing auto precedence is preserved. Legacy semantic provider/model inputs remain parseable but are ignored so older private environment files cannot force a second provider.

The runtime factory supports OpenAI/Groq strict JSON Schema, NVIDIA JSON mode and Anthropic forced single-tool output. A common boundary validates the same closed decision envelope, output limits and metadata. Task prompts, deadlines and token budgets remain task-specific; different models are interchangeable through adapters, not assumed to have identical API protocols or output quality.

The existing extraction fallback remains limited to extraction. Runtime routing does not silently change provider. The standalone OpenAI evaluator retains explicit snapshot selection and remains isolated from runtime bootstrap. Previously recorded release evidence does not validate a new provider/model tuple.

## Consequences

Primary selection and credentials no longer vary by runtime section. Deployments using Groq do not need a separate OpenAI key to ask category questions. Provider changes still require model-quality evaluation and rollout gates. Updating a private credential requires app recreation; neither environment contents nor provider response bodies are logged. Existing deterministic financial authorization and snapshot checks remain authoritative.

## References

- [LLM abstraction](ADR-002-llm-extraction.md)
- [Constrained semantic router](ADR-023-constrained-llm-semantic-router.md)
- [Runtime configuration](../architecture/config-env.md)
- [Incoming message routing](../features/incoming-message-routing.md)
