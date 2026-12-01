# TypeScript: No Redundant `undefined` on Top Types

## Convention

The normative requirement is [TS-01](../engineering/quality-rules.md#ts-01-honest-typescript-contracts). The examples illustrate why top types already include undefined.

## Benefits

- Eliminates linter errors from `@typescript-eslint/no-redundant-type-constituents`.
- Keeps type declarations concise without losing correctness.
- Avoids confusion when reconciling `exactOptionalPropertyTypes` with top types.

## Examples

### Good: Optional `unknown` without `| undefined`

```typescript
export interface NormalizedPayload {
  readonly rawPayload?: unknown;
}
```

### Bad: Redundant `| undefined` on `unknown`

```typescript
export interface NormalizedPayload {
  readonly rawPayload?: unknown | undefined;
}
```

## Real world examples

- [`NormalizedPayload`](../../src/domain/ports/messaging.ts)

## Related agreements

- [`explicit-undefined-optional-properties.md`](./explicit-undefined-optional-properties.md) - general rule for optional properties.
- [`tsconfig.json`](../../tsconfig.json) - `exactOptionalPropertyTypes: true`.
