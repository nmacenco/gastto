# Useful commands

```bash
# Development
pnpm dev              # Start development server with hot reload (tsx watch)
pnpm build            # Build for production (tsup → dist/main.js)
pnpm start            # Run production build

# Testing
pnpm test             # Run tests once (vitest)
pnpm test:watch       # Run tests in watch mode
pnpm test:coverage    # Run tests with coverage report

# Linting & type checking
pnpm lint             # Lint src/ and tests/ (eslint)
pnpm lint:fix         # Lint and fix issues
pnpm format           # Format source files (prettier --write)
pnpm format:check     # Check formatting (prettier --check)
pnpm typecheck        # TypeScript type check without emit
pnpm typecheck:tests  # Type check src/ and tests/ together (tsconfig.test.json)
pnpm arch:check       # ARCH-01 layer boundaries (dependency-cruiser, ignores known baseline)
pnpm arch:baseline    # Regenerate the known-violations baseline (only after removing violations)
pnpm quality:file-size # MAINT-02 size ratchet (--update lowers the baseline after shrinking files)
pnpm quality:test     # Tests for the quality scripts

# Database (Drizzle ORM)
pnpm db:generate      # Generate migration files
pnpm db:migrate       # Run pending migrations
pnpm db:studio        # Open Drizzle Studio
```

# Codebase Knowledge Graph (codebase-memory-mcp)

This project uses codebase-memory-mcp to maintain a knowledge graph of the codebase.
Use it for structural discovery and relationships. If the exact path is already known,
read the source directly.

## Token-efficient decision order

1. Known path → direct read of the relevant range.
2. Unknown symbol → narrow `search_graph` (`limit: 5-10`; add path/label filters).
3. Callers, callees, or impact → `trace_path` after resolving the exact symbol; start
   with one direction and `depth: 1-2`.
4. Exact implementation → `get_code_snippet`; omit neighbors unless needed.
5. Complex relationships → bounded `query_graph`.
6. Broad architecture request → scoped `get_architecture`.

Use `rg`/direct reads for literals, errors, config, non-code files, docs, known tests,
insufficient graph results, and reported coverage gaps.

## Default evidence level

- Default to **Scout**: small positive lookup, no full pagination.
- Use **Verify** for material cross-file claims; **Auditor** only when exhaustive analysis
  is requested.
- Run `list_projects`/`index_status` only before the session's first graph query, after
  compaction, or when freshness matters.
- Run `check_index_coverage` once for graph-discovered material code paths. Add scopes
  only for negative/exhaustive claims; inspect any reported gaps directly.
- Source is authoritative. Do not fetch the same code through both graph and direct reads.

# Architecture

See `docs/adr/adr.md` for the full Architecture Decision Records (ADRs) covering the stack, patterns, and runtime choices.

## Key directories

```
src/
├── application/
│   ├── dtos/               - Data transfer objects
│   ├── services/           - Domain services
│   └── use-cases/          - Business use-cases (conversation, expense, spreadsheet, user)
├── config/                 - App configuration and env loading
├── domain/
│   ├── entities/           - Core domain entities
│   ├── ports/              - Repository/service interfaces (driven/driving)
│   └── value-objects/      - Immutable value objects
├── infrastructure/
│   ├── adapters/           - External service adapters (excel, llm, sheets, telegram, whatsapp)
│   ├── db/
│   │   ├── repositories/   - Drizzle repository implementations
│   │   └── schema/         - Drizzle table schemas
│   └── redis/              - Redis connection and helpers
└── interfaces/
    ├── http/routes/        - Fastify route definitions
    └── workers/            - BullMQ background job workers
```

# Shared Quality Policy

Read `docs/engineering/quality-rules.md` for the single normative quality catalog.
Planning, execution and staged review select applicable rule IDs and record evidence.
The policy covers architecture, contracts, authorization, state/leases, external effects,
TypeScript, security, privacy, dependencies, data, tests, documentation, rollback and
file size. Read its linked feature/ADR details only when relevant. Agent permissions,
secret restrictions and repository protection below remain mandatory.

For routes consult CONTRACT-01 and SEC-01; for DB changes DATA-01 and PRIV-01; for
secrets, tokens and OAuth SEC-02; for dependency or CI changes DEP-01; for verification
TEST-01/02; for documentation DOC-01; for architecture ARCH-01/02 and MAINT-02. A plan's
future phase is not implemented behavior. Do not copy the catalog into individual skills.

# Documentation

- Detailed conventions with examples live in `docs/`.
- When working on a task, use this map to find and read only the docs relevant to your task:

```
docs/
├── adr/
│   ├── adr.md              - Architecture Decision Records index
│   └── README.md           - ADR directory index
├── architecture/
│   ├── config-env.md       - Environment variables, scripts, build config
│   └── data-model.md       - Data schemas and entities
├── changelog/              - Release changelogs
├── features/
│   └── <feature-name>.md   - One file per feature
├── plans/
│   └── plan-conventions.md - How to write plan documents
├── testing/
│   └── guidelines.md       - Testing rules, coverage targets, FSM checklist
├── typescript/             - TypeScript-specific conventions
│   ├── explicit-undefined-optional-properties.md - exactOptionalPropertyTypes handling
│   └── redundant-undefined-on-top-types.md - no `| undefined` on `unknown`/`any`
├── user-stories/           - Epics and user stories by release
└── engineering/quality-rules.md - Shared quality requirements
```

# Skills

- Skills are reusable agent instructions stored under `ai/skills/` (canonical source of truth). `.agents/skills/` contains symlinks for compatibility.
- Each skill has a `SKILL.md` with its full definition. Read it before invoking.
- When a user request matches a trigger phrase, invoke the corresponding skill.

| Skill         | Trigger                          | Path                                  |
| ------------- | -------------------------------- | ------------------------------------- |
| commit        | "commit changes", "/commit"      | .agents/skills/commit/SKILL.md        |
| create-doc    | "create doc", "/create-doc"      | .agents/skills/create-doc/SKILL.md    |
| create-plan   | "create a plan", "/create-plan"  | .agents/skills/create-plan/SKILL.md   |
| execute-plan  | "execute plan", "/execute-plan"  | .agents/skills/execute-plan/SKILL.md  |
| meta-prompt   | "/meta-prompt"                   | .agents/skills/meta-prompt/SKILL.md   |
| skill-creator | "create skill", "/skill-creator" | .agents/skills/skill-creator/SKILL.md |
| review-staged | "review staged", "/review-staged" | .agents/skills/review-staged/SKILL.md |

<!-- Add new skills as they are created. Keep one line per skill. -->

# Plans

See `docs/plans/plan-conventions.md` for full plan conventions. Quick rules:

- When in plan mode and the user prompt starts with "Create a plan for" (in any language), read and follow `docs/plans/plan-conventions.md` to structure the plan output. Otherwise, plan normally without those conventions.
- **Plan-only prompts (no code changes):** Treat executing the plan as writing the plan document only under `ai/plans/`. Do not implement unless explicitly asked.
- **Implementing after a plan:** Only start coding when the user clearly requests implementation (e.g. "implementa el plan", "Implement the plan", "ejecuta el plan en código").

# Applying Quality Rules

Use SCOPE-01 to classify the task and load relevant context. Behavior-preserving local
refactors need only affected files and immediate dependencies until a behavioral impact
is found. Read the applicable feature/ADR before functional changes.

Use the shared policy's DATA-01, DOC-01 and TEST-01/02 for database, documentation and
phase-completion requirements. The actual ADR template is `docs/templates/adr.md`;
writing examples live in `ai/skills/create-doc/documentation-guidelines.md`.
Commands and examples above do not establish that checks ran or cover every file.

# Security & Secrets

## Agent File Access Restrictions

The following files and patterns contain sensitive secrets and must **never** be read by the agent:

- `.env` and `.env.*` (except `.env.example`)
- Any file containing passwords, API keys, tokens, or encryption keys
- `credentials.json`, `secrets.*`, `*.pem`, `*.key`

If the agent needs to know whether an environment variable is set or what a config field expects, it must:

1. Read `.env.example` for the schema/structure.
2. Ask the user to provide the specific value if needed.
3. Never attempt to read `.env` directly.

## Repository Protection

- `.env` and `.env.*` are already in `.gitignore` (line 69-71). Never commit them.
- If `DATABASE_URL` or other secrets are needed for commands (e.g., `pnpm db:migrate`), ask the user to run the command themselves or confirm the value before use.

# Observability & Rollback

- Server observability and safe error contracts: LOG-01 and ERROR-01 in the shared quality policy.
- Destructive DB changes require a manual snapshot (`pg_dump` or equivalent) before applying.
- Rollback of release: revert the merge commit (`git revert -m 1 <sha>`). No force-push to `main`.
- Rollback of migration: **new** migration that reverts changes. Never edit/delete a merged migration.
