// Never inherit DATABASE_URL: it may point to a developer's hosted database.
export function getIntegrationDatabaseUrl(environment = process.env) {
  const ci = environment.CI === 'true';
  if (ci && !environment.INTEGRATION_DATABASE_URL) {
    throw new Error('CI requires an explicit disposable INTEGRATION_DATABASE_URL');
  }
  const value = environment.INTEGRATION_DATABASE_URL
    ?? 'postgresql://educraft:local_dev_only@127.0.0.1:5432/educraft?schema=integration_test';
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('Invalid integration database URL');
  }
  const safeParameters = new Set(['schema', 'connection_limit']);
  if (
    !['postgresql:', 'postgres:'].includes(parsed.protocol)
    || !['127.0.0.1', 'localhost'].includes(parsed.hostname)
    || !['/educraft', '/educraft_ci'].includes(parsed.pathname)
    || (ci && parsed.pathname !== '/educraft_ci')
    || parsed.searchParams.get('schema') !== 'integration_test'
    || parsed.searchParams.getAll('schema').length !== 1
    || [...parsed.searchParams.keys()].some((key) => !safeParameters.has(key))
    || parsed.hash
  ) {
    throw new Error('Integration tests require an isolated loopback PostgreSQL database and integration_test schema');
  }
  return value;
}
