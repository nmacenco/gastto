import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countLines, evaluate } from './file-size-ratchet.mjs';

test('countLines counts lines with and without a trailing newline', () => {
  assert.equal(countLines(''), 0);
  assert.equal(countLines('a'), 1);
  assert.equal(countLines('a\nb\n'), 2);
  assert.equal(countLines('a\nb'), 2);
});

test('files under the threshold pass without a baseline entry', () => {
  const result = evaluate({ sizes: { 'src/a.ts': 10 }, baseline: {}, threshold: 20 });
  assert.deepEqual(result.violations, []);
  assert.deepEqual(result.nextBaseline, {});
});

test('a new file above the threshold fails', () => {
  const result = evaluate({ sizes: { 'src/big.ts': 25 }, baseline: {}, threshold: 20 });
  assert.equal(result.violations.length, 1);
  assert.match(result.violations[0], /src\/big\.ts: 25 lines exceeds the 20-line threshold/);
});

test('a baselined file that grows fails and keeps its allowed size', () => {
  const result = evaluate({ sizes: { 'src/big.ts': 31 }, baseline: { 'src/big.ts': 30 }, threshold: 20 });
  assert.equal(result.violations.length, 1);
  assert.match(result.violations[0], /grew from 30 to 31/);
  assert.deepEqual(result.nextBaseline, { 'src/big.ts': 30 });
});

test('a baselined file at its allowed size passes', () => {
  const result = evaluate({ sizes: { 'src/big.ts': 30 }, baseline: { 'src/big.ts': 30 }, threshold: 20 });
  assert.deepEqual(result.violations, []);
  assert.deepEqual(result.shrunk, []);
});

test('a baselined file that shrinks lowers the next baseline', () => {
  const result = evaluate({ sizes: { 'src/big.ts': 25 }, baseline: { 'src/big.ts': 30 }, threshold: 20 });
  assert.deepEqual(result.violations, []);
  assert.deepEqual(result.nextBaseline, { 'src/big.ts': 25 });
  assert.equal(result.shrunk.length, 1);
});

test('a baselined file that drops below the threshold is removed from the next baseline', () => {
  const result = evaluate({ sizes: { 'src/big.ts': 15 }, baseline: { 'src/big.ts': 30 }, threshold: 20 });
  assert.deepEqual(result.violations, []);
  assert.deepEqual(result.nextBaseline, {});
  assert.match(result.shrunk[0], /below threshold/);
});

test('baseline entries for deleted files are dropped from the next baseline', () => {
  const result = evaluate({ sizes: {}, baseline: { 'src/gone.ts': 900 }, threshold: 20 });
  assert.deepEqual(result.violations, []);
  assert.deepEqual(result.nextBaseline, {});
});
