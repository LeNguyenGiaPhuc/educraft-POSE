import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getIntegrationDatabaseUrl } from '../../../backend/scripts/integration-database.mjs';

test('local default remains isolated in the integration_test schema', () => {
  const parsed = new URL(getIntegrationDatabaseUrl({}));
  assert.equal(parsed.hostname, '127.0.0.1');
  assert.equal(parsed.searchParams.get('schema'), 'integration_test');
});

test('CI can supply generated credentials for a loopback disposable database', () => {
  const url = 'postgresql://test_user@127.0.0.1:5432/educraft_ci?schema=integration_test';
  assert.equal(getIntegrationDatabaseUrl({ INTEGRATION_DATABASE_URL: url, CI: 'true' }), url);
});

test('an ambient DATABASE_URL is never used as the integration target', () => {
  assert.equal(
    getIntegrationDatabaseUrl({ DATABASE_URL: 'postgresql://remote.invalid/production' }),
    getIntegrationDatabaseUrl({}),
  );
});

test('rejects remote hosts, unsafe schemas, unexpected databases and URL overrides', () => {
  for (const url of [
    'postgresql://remote.invalid/educraft_ci?schema=integration_test',
    'postgresql://127.0.0.1/educraft_ci?schema=public',
    'postgresql://127.0.0.1/production?schema=integration_test',
    'postgresql://127.0.0.1/educraft_ci?schema=integration_test&host=remote.invalid',
    'postgresql://127.0.0.1/educraft_ci?schema=integration_test&schema=public',
    'https://127.0.0.1/educraft_ci?schema=integration_test',
    'not-a-url',
  ]) {
    assert.throws(() => getIntegrationDatabaseUrl({ INTEGRATION_DATABASE_URL: url }));
  }
});

test('CI requires an explicit disposable database and never uses the developer default', () => {
  assert.throws(() => getIntegrationDatabaseUrl({ CI: 'true' }));
  assert.throws(() => getIntegrationDatabaseUrl({
    CI: 'true',
    INTEGRATION_DATABASE_URL: 'postgresql://127.0.0.1/educraft?schema=integration_test',
  }));
});
