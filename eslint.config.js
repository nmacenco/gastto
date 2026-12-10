// @ts-check
import tseslint from 'typescript-eslint';

export default tseslint.config(
  // ── Base: recommended rules + type-aware rules ──────────────────────────
  ...tseslint.configs.recommendedTypeChecked,

  // ── Parser config (required for type-aware rules) ───────────────────────
  {
    languageOptions: {
      parserOptions: {
        // tsconfig.test.json extends tsconfig.json and adds tests/** (TEST-02).
        project: './tsconfig.test.json',
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },

  // ── Project-specific rule overrides ─────────────────────────────────────
  {
    files: ['src/**/*.ts', 'tests/**/*.ts'],
    rules: {
      // --- TypeScript ---
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/explicit-function-return-type': 'off', // inferred is fine
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
      ],
      '@typescript-eslint/no-floating-promises': 'error', // critical for async/await correctness
      '@typescript-eslint/no-misused-promises': 'error',
      // TS-01: suppressions state a reason and a tracking reference to the work that removes them,
      // e.g. `// @ts-expect-error reason (#123)` or `// @ts-expect-error reason (ai/plans/<plan>)`.
      '@typescript-eslint/ban-ts-comment': [
        'error',
        {
          'ts-expect-error': { descriptionFormat: '^:? .+ \\((#\\d+|ai/plans/[^)\\s]+)\\)$' },
          'ts-ignore': true,
          'ts-nocheck': true,
          'ts-check': false,
          minimumDescriptionLength: 10,
        },
      ],

      // --- General JS ---
      'no-console': ['warn', { allow: ['warn', 'error'] }], // use Pino instead
      eqeqeq: ['error', 'always'],
    },
  },

  // ── Tests: `@ts-expect-error` as a deliberate type assertion needs only a description ──
  {
    files: ['src/**/*.spec.ts', 'src/**/*.test.ts', 'src/**/__tests__/**/*.ts', 'tests/**/*.ts'],
    rules: {
      '@typescript-eslint/ban-ts-comment': [
        'error',
        {
          'ts-expect-error': 'allow-with-description',
          'ts-ignore': true,
          'ts-nocheck': true,
          'ts-check': false,
          minimumDescriptionLength: 10,
        },
      ],
    },
  },

  // ── Ignore patterns ──────────────────────────────────────────────────────
  {
    ignores: [
      'dist/**',
      'node_modules/**',
      'coverage/**',
      '*.config.js',
      '*.config.mjs',
      '*.config.ts',
      'ai/**',
      'drizzle.config.ts',
    ],
  },
);
