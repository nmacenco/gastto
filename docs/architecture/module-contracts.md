# Module contracts

The normative dependency and composition requirements are [ARCH-01 and ARCH-02](../engineering/quality-rules.md#arch-01-dependency-direction-and-ports). This guide provides current locations and examples, not another import-policy table. Layer direction is checked automatically by `pnpm arch:check` ([configuration](../../.dependency-cruiser.cjs)).

## Current port locations

| Contract | Location | Role |
| --- | --- | --- |
| LLMPort / SpreadsheetPort | [services.ts](../../src/domain/ports/services.ts) | Provider-independent application dependencies. |
| Repository interfaces | [repositories.ts](../../src/domain/ports/repositories.ts) | Persistence contracts for domain/application use. |
| SemanticRouterPort | [SemanticRouterPort.ts](../../src/domain/ports/SemanticRouterPort.ts) | Constrained model input/proposal boundary. |
| MessagingOutputPort | [messaging.port.ts](../../src/application/ports/output/messaging.port.ts) | Application-owned user-message output. |
| InlineKeyboardOutputPort | [inline-keyboard.port.ts](../../src/application/ports/output/inline-keyboard.port.ts) | Typed interface-action presentation. |

## Dependency examples

A use case receives a repository interface and an output port. A Drizzle repository or Telegram adapter implements the port. [Bootstrap](../../src/bootstrap/buildDependencies.ts) composes the concrete instances and [registerWorkers](../../src/bootstrap/registerWorkers.ts) passes dependencies to transport entrypoints.

Application-owned ports can live in `application/ports/`; pure domain contracts live in `domain/ports/`. Dependencies within a layer and approved shared type contracts are not prohibited by the old shorthand "application imports domain only". A concrete provider SDK or database adapter must not acquire business authority through an inner-layer import.

Adapters commonly use provider names (`GoogleSheetsAdapter`) or repository implementation names (`DrizzleUserRepository`). Manual constructor injection keeps implementations replaceable; these examples do not require a new dependency-injection container.
