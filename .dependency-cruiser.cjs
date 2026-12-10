// @ts-check
// Layer boundaries for ARCH-01 (docs/engineering/quality-rules.md).
// Known violations live in .dependency-cruiser-known-violations.json and are
// ignored by `pnpm arch:check`; any new violation fails CI.
// Regenerate the baseline only when a violation is removed:
//   pnpm arch:baseline

const PROVIDER_SDKS = [
  'ioredis',
  'bullmq',
  'drizzle-orm',
  'postgres',
  'fastify',
  '@fastify',
  'googleapis',
  'openai',
  '@anthropic-ai',
  '@microsoft',
  '@sentry',
].join('|');

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'domain-depends-on-outer-layer',
      comment: 'ARCH-01: domain stays independent of application, infrastructure, interfaces and bootstrap.',
      severity: 'error',
      from: { path: '^src/domain/' },
      to: { path: '^src/(application|infrastructure|interfaces|bootstrap)/' },
    },
    {
      name: 'application-depends-on-outer-layer',
      comment: 'ARCH-01: application depends on domain and application-owned ports, not adapters or transports.',
      severity: 'error',
      from: { path: '^src/application/' },
      to: { path: '^src/(infrastructure|interfaces|bootstrap)/' },
    },
    {
      name: 'infrastructure-depends-on-transport-or-composition',
      comment: 'ARCH-01: infrastructure implements inner ports; it does not import transports or the composition root.',
      severity: 'error',
      from: { path: '^src/infrastructure/' },
      to: { path: '^src/(interfaces|bootstrap)/' },
    },
    {
      name: 'inner-layer-depends-on-provider-sdk',
      comment:
        'ARCH-01: provider/framework SDK types and runtime stay out of domain and application. ' +
        'The documented type-only Pino logger contract is allowed.',
      severity: 'error',
      from: { path: '^src/(domain|application)/' },
      to: { dependencyTypes: ['npm', 'npm-dev', 'npm-optional', 'npm-peer'], path: `(^|/)node_modules/(${PROVIDER_SDKS})(/|$)` },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    // Keep pnpm symlinked paths (node_modules/<pkg>/...) so the baseline survives version bumps.
    preserveSymlinks: true,
    exclude: { path: '(\\.spec\\.ts|\\.test\\.ts)$|/__tests__/' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      mainFields: ['module', 'main', 'types', 'typings'],
    },
  },
};
