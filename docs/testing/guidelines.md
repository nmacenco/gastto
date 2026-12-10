# Gastto — Testing Guidelines

**Stack:** Vitest · TypeScript · Fastify · BullMQ · Drizzle ORM · PostgreSQL · Redis · Testcontainers

## Shared requirements

[TEST-01](../engineering/quality-rules.md#test-01-test-behavior-and-boundaries) owns test requirements and [TEST-02](../engineering/quality-rules.md#test-02-verification-provenance-and-coverage) owns verification provenance and coverage targets. The examples below illustrate those rules; they do not add separate gates.

Unit examples live beside source; existing DB/workflow suites also live under `src/__tests__/integration/`, `src/__tests__/e2e/` and `tests/integration/`. Consult the actual runner configuration rather than assuming a directory is included by lint/typecheck. Skill helper tests use their declared runner outside application test discovery.

## Unit Tests

### Domain

- Exercise pure domain behavior directly (TEST-01).
- Test construction, validation rules, value object equality.
- Test every FSM transition: given `(state, event)` assert `nextState`. Invalid transitions must throw.

### Application (Use Cases)

- Use typed port stubs for isolation; exercise the real policy or orchestration whose behavior is being claimed (TEST-01).
- Test happy path + error paths (ports reject → typed domain error, never raw `Error`).
- Verify call order where it matters (e.g. `appendRow()` before `persistExpenseRecord()`).
- On dependency failure, assert no false success or unauthorized effect. A supported bounded recovery response is appropriate (ERROR-01).

### Infrastructure Adapters

- Mock the HTTP client / SDK, never the adapter itself.
- Map HTTP errors to typed domain errors: `401` → `AUTH_ERROR`, timeout → `NETWORK_ERROR`, missing sheet → `STRUCTURE_ERROR`.
- Test AES-256 encrypt/decrypt round-trip.

### NLP / LLM Adapter

- Mock Anthropic SDK response.
- Verify valid JSON parses to correct `ExtractedExpense`.
- Verify malformed JSON throws `LLMParseError`, not raw `JSON.parse` error.
- Preserve `confianza_categoria: 'baja'` when returned.
- Return `null` for absent fields; never invent values.

### Amount Parsing (>=90% coverage)

| Input                             | `monto`   | `moneda`     |
| --------------------------------- | --------- | ------------ |
| `Pagué 45,50 EUR`                 | `45.50`   | `EUR`        |
| `Gasté $1.200 en taxi`            | `1200`    | `null`       |
| `Cargué nafta por 8.500,00 pesos` | `8500.00` | user default |
| `Pagué 30 por el café`            | `30`      | `null`       |
| `Fui al supermercado`             | `null`    | `null`       |
| `Gasté 0 pesos`                   | `0`       | user default |
| `15 lucas`                        | `15`      | user default |

## Integration Tests (Testcontainers: PostgreSQL + Redis)

### Setup

- Spin up real PG + Redis containers in `beforeAll`. Run migrations. Stop in `afterAll`.
- These integration examples use real DB boundaries (TEST-01).

### Required Scenarios

- **ConversationState:** upsert and retrieve by userId. State survives a 31-minute gap.
- **ExpenseQueue:** max 2 items per user; 3rd enqueue throws. FIFO order respected.
- **Soft Delete:** `getLatest` excludes soft-deleted rows; audit query includes them.
- **OAuth Token Encryption:** round-trip decrypt works. Plain text must NEVER appear in raw DB query results.

## E2E / Webhook Tests

- Start Fastify in-process. DB is real containerized PG. Messaging APIs mocked.
- **Origin validation:** valid secret → 200; invalid → 403 and zero enqueued jobs.
- **Malformed payload:** must return 200 (prevents Telegram retry loops).
- **Idempotency:** duplicate identical webhook processes only one expense record.
- **Timing:** receipt acknowledgement sent BEFORE NLP processing completes.

## FSM Transition Coverage Checklist

Use this historical checklist as an example; derive cases from the current transition table and changed scope under TEST-01. In particular, claims and state-specific cancellation constraints remain authoritative:

| Current State          | Event                  | Next State             |
| ---------------------- | ---------------------- | ---------------------- |
| `IDLE`                 | `expense_message`      | `EXPENSE_RECEIVING`    |
| `IDLE`                 | `unknown_user`         | `ONBOARDING_START`     |
| `EXPENSE_RECEIVING`    | `nlp_complete_partial` | `EXPENSE_CLARIFYING`   |
| `EXPENSE_RECEIVING`    | `nlp_complete_full`    | `EXPENSE_REVIEW`       |
| `EXPENSE_CLARIFYING`   | `user_reply`           | `EXPENSE_REVIEW`       |
| `EXPENSE_CLARIFYING`   | `cancel`               | `IDLE`                 |
| `EXPENSE_REVIEW`       | `confirm`              | `EXPENSE_SAVING`       |
| `EXPENSE_REVIEW`       | `correction`           | `EXPENSE_CORRECTING`   |
| `EXPENSE_REVIEW`       | `cancel`               | `IDLE`                 |
| `EXPENSE_REVIEW`       | `timeout_10min`        | `IDLE`                 |
| `EXPENSE_CORRECTING`   | `correction_applied`   | `EXPENSE_REVIEW`       |
| `EXPENSE_SAVING`       | `save_success`         | `IDLE`                 |
| `EXPENSE_SAVING`       | `network_error`        | `EXPENSE_SAVING_RETRY` |
| `EXPENSE_SAVING`       | `auth_error`           | `IDLE`                 |
| `EXPENSE_SAVING`       | `structure_error`      | `IDLE`                 |
| `EXPENSE_SAVING_RETRY` | `save_success`         | `IDLE`                 |
| `EXPENSE_SAVING_RETRY` | `ttl_expired`          | `IDLE`                 |
| `ONBOARDING_*`         | `cancel`               | `IDLE`                 |

## Do NOT Test

- Drizzle schema inference
- Fastify built-in JSON schema validation
- BullMQ's retry logic
- `postgres` driver connectivity
- Anthropic SDK HTTP transport
- Pino log formatting

## Factories

- Prefer the relevant shared factories under `src/__tests__/factories/`; small boundary stubs remain useful when they make a test clearer.
- Provide: `buildUser`, `buildValidExpense`, `buildTelegramTextPayload`, `buildExtractedExpense`.
