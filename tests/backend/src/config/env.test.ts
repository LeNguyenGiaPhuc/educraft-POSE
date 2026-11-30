import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from '../../../../backend/src/config/env.js';

const validProductionEnv = {
  NODE_ENV: 'production',
  PORT: '4000',
  DATABASE_URL: 'postgresql://user:password@db.example.com:5432/educraft',
  FRONTEND_ORIGINS: 'https://educraft.example.com',
  SESSION_COOKIE_NAME: 'educraft_session',
  SESSION_MAX_AGE_DAYS: '7',
  ROSTER_TOKEN_SECRET: 'production-roster-token-secret-1234567890',
  CURRENT_ACADEMIC_YEAR: '2026-2027',
};

describe('parseEnv', () => {
  it('loads backend .env for development and production start scripts', () => {
    const packageJson = JSON.parse(
      readFileSync(join(process.cwd(), 'package.json'), 'utf8')
    ) as { scripts: Record<string, string> };

    expect(packageJson.scripts.dev).toContain('--env-file=.env');
    expect(packageJson.scripts.dev).toContain('src/server.ts');
    expect(packageJson.scripts.start).toContain('--env-file=.env');
  });

  it('rejects production configuration without an explicit database URL', () => {
    const { DATABASE_URL: _removed, ...input } = validProductionEnv;
    expect(() => parseEnv(input)).toThrow('Invalid environment configuration');
  });

  it('rejects invalid ports, origins, and session lifetimes', () => {
    expect(() =>
      parseEnv({
        ...validProductionEnv,
        PORT: '70000',
        FRONTEND_ORIGINS: 'not-a-url',
        SESSION_MAX_AGE_DAYS: '-1',
      })
    ).toThrow('Invalid environment configuration');
  });

  it('accepts explicit valid production configuration', () => {
    const parsed = parseEnv(validProductionEnv);
    expect(parsed.isProduction).toBe(true);
    expect(parsed.frontendOriginsList).toEqual(['https://educraft.example.com']);
    expect(parsed.sessionMaxAgeMs).toBe(7 * 24 * 60 * 60 * 1000);
  });

  it('rejects production configuration without a roster token secret', () => {
    const { ROSTER_TOKEN_SECRET: _removed, ...input } = validProductionEnv;
    expect(() => parseEnv(input)).toThrow('Invalid environment configuration');
  });

  it('rejects a roster token secret shorter than 32 characters', () => {
    expect(() => parseEnv({ ...validProductionEnv, ROSTER_TOKEN_SECRET: 'too-short' }))
      .toThrow('Invalid environment configuration');
  });

  it('uses a local-only roster token secret default outside production', () => {
    const parsed = parseEnv({ NODE_ENV: 'development' });
    expect(parsed.ROSTER_TOKEN_SECRET).toContain('local-development-only');
    expect(parsed.ROSTER_TOKEN_SECRET).not.toBe(parsed.DATABASE_URL);
  });

  it('requires a Gemini API key when Gemini is enabled', () => {
    let caught: unknown;
    try {
      parseEnv({ ...validProductionEnv, AI_PROVIDER: 'gemini' });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(Error);
    expect((caught as Error).message).toBe('Invalid environment configuration');
    expect((caught as Error).cause).toBeInstanceOf(Error);
    expect(((caught as Error).cause as Error).message).toBe(
      'GEMINI_API_KEY is required when AI_PROVIDER is gemini.'
    );
  });

  it('keeps the configured Gemini limits', () => {
    const parsed = parseEnv({
      ...validProductionEnv,
      AI_PROVIDER: 'gemini',
      GEMINI_API_KEY: 'test-key',
      GEMINI_MODEL: 'gemini-test',
      AI_TIMEOUT_MS: '45000',
      AI_MAX_RETRIES: '2',
      AI_MAX_REFERENCE_IMAGES: '2',
      AI_MAX_SUBMISSION_IMAGES: '6',
      AI_MAX_TOTAL_BYTES: '4096',
    });

    expect(parsed.AI_PROVIDER).toBe('gemini');
    expect(parsed.GEMINI_MODEL).toBe('gemini-test');
    expect(parsed.AI_TIMEOUT_MS).toBe(45000);
    expect(parsed.AI_MAX_RETRIES).toBe(2);
    expect(parsed.AI_MAX_REFERENCE_IMAGES).toBe(2);
    expect(parsed.AI_MAX_SUBMISSION_IMAGES).toBe(6);
    expect(parsed.AI_MAX_TOTAL_BYTES).toBe(4096);
  });

  it('uses two bounded automatic AI retries by default', () => {
    const parsed = parseEnv({
      ...validProductionEnv,
      AI_PROVIDER: 'gemini',
      GEMINI_API_KEY: 'test-key',
    });

    expect(parsed.AI_MAX_RETRIES).toBe(2);
  });

  it('uses and validates the activity context byte limit', () => {
    expect(parseEnv(validProductionEnv).AI_MAX_TEXT_CONTEXT_BYTES).toBe(200000);
    expect(parseEnv({ ...validProductionEnv, AI_MAX_TEXT_CONTEXT_BYTES: '250000' }).AI_MAX_TEXT_CONTEXT_BYTES).toBe(250000);
    expect(() => parseEnv({ ...validProductionEnv, AI_MAX_TEXT_CONTEXT_BYTES: '9999' })).toThrow('Invalid environment configuration');
    expect(() => parseEnv({ ...validProductionEnv, AI_MAX_TEXT_CONTEXT_BYTES: '2000001' })).toThrow('Invalid environment configuration');
  });

  it('uses local storage by default outside production', () => {
    expect(parseEnv({ NODE_ENV: 'development' }).STORAGE_PROVIDER).toBe('local');
    expect(parseEnv({ NODE_ENV: 'test' }).STORAGE_PROVIDER).toBe('local');
  });

  it('uses bounded automation worker defaults and disables the runner in tests', () => {
    const development = parseEnv({ NODE_ENV: 'development' });
    const test = parseEnv({ NODE_ENV: 'test' });

    expect(development.AUTOMATION_ENABLED).toBe(true);
    expect(development.AUTOMATION_INTERVAL_MS).toBe(2_000);
    expect(development.AUTOMATION_BATCH_SIZE).toBe(10);
    expect(development.AUTOMATION_LEASE_MS).toBe(30_000);
    expect(test.AUTOMATION_ENABLED).toBe(false);
  });

  it('validates explicit automation worker limits', () => {
    const parsed = parseEnv({
      ...validProductionEnv,
      AUTOMATION_ENABLED: 'false',
      AUTOMATION_INTERVAL_MS: '5000',
      AUTOMATION_BATCH_SIZE: '25',
      AUTOMATION_LEASE_MS: '60000',
    });

    expect(parsed.AUTOMATION_ENABLED).toBe(false);
    expect(parsed.AUTOMATION_INTERVAL_MS).toBe(5_000);
    expect(parsed.AUTOMATION_BATCH_SIZE).toBe(25);
    expect(parsed.AUTOMATION_LEASE_MS).toBe(60_000);
    expect(() => parseEnv({ ...validProductionEnv, AUTOMATION_BATCH_SIZE: '101' }))
      .toThrow('Invalid environment configuration');
  });

  it('treats empty optional integration values as unset', () => {
    const parsed = parseEnv({
      ...validProductionEnv,
      SUPABASE_URL: '',
      SUPABASE_SECRET_KEY: '',
      SUPABASE_STORAGE_BUCKET: '',
      GEMINI_API_KEY: '',
    });

    expect(parsed.SUPABASE_URL).toBeUndefined();
    expect(parsed.SUPABASE_SECRET_KEY).toBeUndefined();
    expect(parsed.SUPABASE_STORAGE_BUCKET).toBe('educraft-private');
    expect(parsed.GEMINI_API_KEY).toBeUndefined();
  });

  it('requires the Supabase private storage settings in production', () => {
    expect(() => parseEnv({ ...validProductionEnv, STORAGE_PROVIDER: 'supabase' }))
      .toThrow('Invalid environment configuration');

    const parsed = parseEnv({
      ...validProductionEnv,
      STORAGE_PROVIDER: 'supabase',
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_SECRET_KEY: 'test-secret-key',
      SUPABASE_STORAGE_BUCKET: 'educraft-private',
    });

    expect(parsed.STORAGE_PROVIDER).toBe('supabase');
    expect(parsed.SUPABASE_STORAGE_BUCKET).toBe('educraft-private');
  });

  it('normalizes the configured current academic year', () => {
    expect(parseEnv({ NODE_ENV: 'development', CURRENT_ACADEMIC_YEAR: '2026–2027' }).CURRENT_ACADEMIC_YEAR)
      .toBe('2026-2027');
    expect(() => parseEnv({ ...validProductionEnv, CURRENT_ACADEMIC_YEAR: '2026-2028' }))
      .toThrow('Invalid environment configuration');
  });
});
