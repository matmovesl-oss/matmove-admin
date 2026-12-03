import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('Admin analytics accepts valid ISO dates returned by the reporting RPC', async () => {
  const source = await readFile(new URL('../src/lib/adminReports.ts', import.meta.url), 'utf8');
  const match = source.match(/if\(typeof value!=='string'\|\|!\/(.+?)\/\.test\(value\)\)return false;/);
  assert.ok(match, 'the report date validator must contain an explicit ISO date pattern');
  assert.match(source, /new Date\(timestamp\)\.toISOString\(\)\.slice\(0,10\)===value/);

  // Execute the exact regex literal extracted from the production validator and
  // the same calendar round-trip rule used immediately after it.
  const datePattern = new RegExp(match[1]);
  const isValidReportDate = (value) => {
    if (typeof value !== 'string' || !datePattern.test(value)) return false;
    const timestamp = Date.parse(value + 'T00:00:00Z');
    return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
  };

  assert.equal(isValidReportDate('2026-12-03'), true);
  assert.equal(isValidReportDate('2024-02-29'), true);
  assert.equal(isValidReportDate('2025-02-29'), false);
  assert.equal(isValidReportDate('2026-02-31'), false);
  assert.equal(isValidReportDate('03-12-2026'), false);
  assert.equal(isValidReportDate('2026-12-03T00:00:00Z'), false);
});
