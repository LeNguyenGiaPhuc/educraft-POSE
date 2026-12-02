import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const jobMeasurements = ['queuedMs', 'batchWaitMs', 'handlerMs', 'transitionMs'];

function validDuration(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function durationStats(values) {
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  const medianMs = sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle];
  const p95Ms = sorted.length >= 20 ? sorted[Math.ceil(sorted.length * 0.95) - 1] : null;
  return { medianMs, p95Ms };
}

export function summarizePerformance(records) {
  const groups = new Map();

  for (const record of records) {
    if (!record || typeof record !== 'object') continue;
    let kind;
    let group;
    let measurements;
    let failed;

    if (record.kind === 'perf-http') {
      if (typeof record.method !== 'string' || typeof record.route !== 'string'
        || !Number.isInteger(record.status) || !validDuration(record.durationMs)) continue;
      kind = 'perf-http';
      group = `${record.method} ${record.route} ${Math.floor(record.status / 100)}xx`;
      measurements = ['durationMs'];
      failed = record.status >= 400;
    } else if (record.kind === 'perf-job') {
      if (typeof record.jobType !== 'string' || typeof record.outcome !== 'string'
        || !Number.isInteger(record.attempt)
        || !jobMeasurements.every((name) => validDuration(record[name]))) continue;
      kind = 'perf-job';
      group = `${record.jobType} ${record.outcome} attempt ${record.attempt}`;
      measurements = jobMeasurements;
      failed = record.outcome !== 'SUCCEEDED';
    } else {
      continue;
    }

    for (const measurement of measurements) {
      const key = `${kind}|${group}|${measurement}`;
      const entry = groups.get(key) ?? { kind, group, metric: measurement, values: [], failures: 0 };
      entry.values.push(record[measurement]);
      if (failed) entry.failures += 1;
      groups.set(key, entry);
    }
  }

  return [...groups.values()]
    .sort((left, right) => `${left.kind}|${left.group}|${left.metric}`.localeCompare(`${right.kind}|${right.group}|${right.metric}`))
    .map((entry) => ({
      kind: entry.kind,
      group: entry.group,
      metric: entry.metric,
      samples: entry.values.length,
      failures: entry.failures,
      ...durationStats(entry.values),
    }));
}

function readMetrics(path) {
  const records = [];
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    try {
      records.push(JSON.parse(line));
    } catch {
      // Server output may contain ordinary text and partial lines.
    }
  }
  return records;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const inputPath = process.argv[2];
  if (!inputPath) {
    console.error('Usage: node backend/scripts/summarize-performance.mjs <log.ndjson>');
    process.exitCode = 2;
  } else {
    const rows = summarizePerformance(readMetrics(inputPath));
    console.log('| Kind | Group | Metric | Samples | Failures | Median ms | P95 ms |');
    console.log('| --- | --- | --- | ---: | ---: | ---: | ---: |');
    for (const row of rows) {
      console.log(`| ${row.kind} | ${row.group} | ${row.metric} | ${row.samples} | ${row.failures} | ${row.medianMs.toFixed(1)} | ${row.p95Ms === null ? 'insufficient sample' : row.p95Ms.toFixed(1)} |`);
    }
  }
}
