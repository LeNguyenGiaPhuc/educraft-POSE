import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { summarizePerformance } from '../../../backend/scripts/summarize-performance.mjs';

const script = fileURLToPath(new URL('../../../backend/scripts/summarize-performance.mjs', import.meta.url));

function http(durationMs, status = 200) {
  return { kind: 'perf-http', method: 'GET', route: '/api/v1/student/workspace', status, durationMs };
}

test('sorts 20 successful samples before computing median and nearest-rank p95', () => {
  const samples = Array.from({ length: 20 }, (_, index) => http(20 - index));
  const row = summarizePerformance(samples).find((item) => item.kind === 'perf-http');

  assert.deepEqual(row, {
    kind: 'perf-http',
    group: 'GET /api/v1/student/workspace 2xx',
    metric: 'durationMs',
    samples: 20,
    failures: 0,
    medianMs: 10.5,
    p95Ms: 19,
  });
});

test('keeps HTTP failures separate and omits p95 for tiny groups', () => {
  const rows = summarizePerformance([http(7), http(120, 503)]);

  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map((row) => [row.group, row.failures, row.p95Ms]), [
    ['GET /api/v1/student/workspace 2xx', 0, null],
    ['GET /api/v1/student/workspace 5xx', 1, null],
  ]);
});

test('keeps retry attempts and completed job durations in separate groups', () => {
  const base = { kind: 'perf-job', jobType: 'NOTEBOOK_ANALYSIS', queuedMs: 10, batchWaitMs: 2, handlerMs: 30, transitionMs: 4 };
  const rows = summarizePerformance([
    { ...base, attempt: 1, outcome: 'RETRIED', jobId: 'private-job', payload: 'private-answer' },
    { ...base, attempt: 2, outcome: 'SUCCEEDED', handlerMs: 50 },
  ]);

  assert.equal(rows.length, 8);
  assert.equal(rows.find((row) => row.group.includes('RETRIED') && row.metric === 'handlerMs')?.failures, 1);
  assert.equal(rows.find((row) => row.group.includes('SUCCEEDED') && row.metric === 'handlerMs')?.medianMs, 50);
  assert.ok(rows.every((row) => !JSON.stringify(row).includes('private')));
});

test('returns no rows for empty input', () => {
  assert.deepEqual(summarizePerformance([]), []);
});

test('CLI skips unrelated lines and prints aggregates without raw payloads', () => {
  const directory = mkdtempSync(join(tmpdir(), 'educraft-perf-'));
  const input = join(directory, 'sample.ndjson');
  try {
    writeFileSync(input, [
      'server started',
      '{invalid-json',
      JSON.stringify({ ...http(12), payload: 'private-answer' }),
    ].join('\n'));
    const result = spawnSync(process.execPath, [script, input], { encoding: 'utf8' });

    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /GET \/api\/v1\/student\/workspace 2xx/);
    assert.doesNotMatch(result.stdout, /private-answer|invalid-json/);
  } finally {
    unlinkSync(input);
    rmdirSync(directory);
  }
});
