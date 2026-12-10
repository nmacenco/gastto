# TypeScript: Explicit `undefined` in Optional Properties

## Convention

The normative optional-property requirement is [TS-01](../engineering/quality-rules.md#ts-01-honest-typescript-contracts). The examples below illustrate a contract that accepts an explicit undefined value; a contract that accepts omission only may intentionally use `username?: string`.

## Benefits

- Prevents type errors when assigning the result of optional chaining or other potentially-undefined expressions.
- Makes the type contract explicit: consumers know the property may be missing _or_ explicitly set to `undefined`.
- Aligns the type system with runtime behavior where optional properties often come from external sources that may return `undefined`.

## Examples

### Good: Explicit `| undefined`

```typescript
export interface HandleStartCommandInput {
  chatId: string;
  username?: string | undefined;
}
```

### Omission-only contract: not assignable from explicit undefined

```typescript
export interface HandleStartCommandInput {
  chatId: string;
  username?: string;
}
```

## Real world examples

- [`HandleStartCommandInput`](../../src/application/use-cases/conversation/HandleStartCommand.ts)
- [`WebhookInfo`](../../src/infrastructure/adapters/telegram/TelegramWebhookConfigurator.ts)

## Related agreements

- [`tsconfig.json`](../../tsconfig.json) - `exactOptionalPropertyTypes: true` is enabled under `compilerOptions`.
