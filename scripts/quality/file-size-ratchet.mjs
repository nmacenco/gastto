// MAINT-02 size ratchet (docs/engineering/quality-rules.md).
// Non-test TypeScript files under src/ stay at or below THRESHOLD lines.
// Files already above it are recorded in file-size-baseline.json and may not grow.
//
// Usage:
//   node scripts/quality/file-size-ratchet.mjs           # check (CI)
//   node scripts/quality/file-size-ratchet.mjs --update  # lower the baseline after shrinking files
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const THRESHOLD = 800;
const EXCLUDED = /(\.spec\.ts|\.test\.ts|\.d\.ts)$|(^|\/)__tests__\//;

export function countLines(content) {
  if (content.length === 0) return 0;
  const lines = content.split('\n').length;
  return content.endsWith('\n') ? lines - 1 : lines;
}

/**
 * Pure evaluation of current sizes against the baseline.
 * @param {{ sizes: Record<string, number>, baseline: Record<string, number>, threshold?: number }} input
 * @returns {{ violations: string[], shrunk: string[], nextBaseline: Record<string, number> }}
 */
export function evaluate({ sizes, baseline, threshold = THRESHOLD }) {
  const violations = [];
  const shrunk = [];
  const nextBaseline = {};
  for (const [file, lines] of Object.entries(sizes).sort(([a], [b]) => a.localeCompare(b))) {
    if (lines <= threshold) {
      if (file in baseline) shrunk.push(`${file}: ${baseline[file]} -> ${lines} (below threshold, entry can be removed)`);
      continue;
    }
    const allowed = baseline[file];
    if (allowed === undefined) {
      violations.push(`${file}: ${lines} lines exceeds the ${threshold}-line threshold and has no baseline entry`);
      continue;
    }
    if (lines > allowed) {
      violations.push(`${file}: grew from ${allowed} to ${lines} lines; baselined files may not grow`);
      nextBaseline[file] = allowed;
      continue;
    }
    if (lines < allowed) shrunk.push(`${file}: ${allowed} -> ${lines}`);
    nextBaseline[file] = lines;
  }
  return { violations, shrunk, nextBaseline };
}

export function collectSizes(root, srcDir) {
  const sizes = {};
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && entry.name.endsWith('.ts')) {
        const rel = relative(root, full).split(sep).join('/');
        if (!EXCLUDED.test(rel)) sizes[rel] = countLines(readFileSync(full, 'utf8'));
      }
    }
  };
  walk(srcDir);
  return sizes;
}

function main() {
  const here = dirname(fileURLToPath(import.meta.url));
  const root = resolve(here, '../..');
  const baselinePath = join(here, 'file-size-baseline.json');
  const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'));
  const update = process.argv.includes('--update');
  const { violations, shrunk, nextBaseline } = evaluate({
    sizes: collectSizes(root, join(root, 'src')),
    baseline,
  });

  if (violations.length > 0) {
    console.error(`MAINT-02 size ratchet failed (threshold ${THRESHOLD} lines):`);
    for (const v of violations) console.error(`  - ${v}`);
    console.error('Split the file, or justify a new baseline entry in the change (see MAINT-02).');
    process.exitCode = 1;
    return;
  }
  if (update) {
    writeFileSync(baselinePath, `${JSON.stringify(nextBaseline, null, 2)}\n`);
    console.log(`Baseline updated (${Object.keys(nextBaseline).length} entries).`);
  } else if (shrunk.length > 0) {
    console.log('Files shrank; run with --update to lower the baseline:');
    for (const s of shrunk) console.log(`  - ${s}`);
  }
  console.log(`MAINT-02 size ratchet passed (${Object.keys(nextBaseline).length} baselined files).`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
