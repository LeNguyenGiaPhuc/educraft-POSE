import { spawnSync } from 'node:child_process';
import { getIntegrationDatabaseUrl } from './integration-database.mjs';

const databaseUrl = getIntegrationDatabaseUrl();

const environment = { ...process.env, DATABASE_URL: databaseUrl, NODE_ENV: 'test' };
function run(script, args) {
  const result = spawnSync(process.execPath, [script, ...args], {
    cwd: process.cwd(),
    env: environment,
    stdio: 'inherit',
  });

  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

run('node_modules/prisma/build/index.js', ['migrate', 'deploy']);
run('node_modules/vitest/vitest.mjs', ['run', '--config', 'vitest.integration.config.ts', ...process.argv.slice(2)]);
