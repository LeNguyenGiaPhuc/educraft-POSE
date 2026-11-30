import { describe, expect, it } from 'vitest';
import { databaseUrlForPrisma } from '../../../../backend/src/lib/prisma.js';

describe('databaseUrlForPrisma', () => {
  const sessionUrl = 'postgresql://user:password@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres?schema=public';

  it('caps Prisma connections when using the Supabase session pooler', () => {
    const result = new URL(databaseUrlForPrisma(sessionUrl));
    expect(result.searchParams.get('connection_limit')).toBe('3');
    expect(result.searchParams.get('schema')).toBe('public');
  });

  it('preserves an explicit limit and other database URLs', () => {
    const configured = `${sessionUrl}&connection_limit=2`;
    expect(databaseUrlForPrisma(configured)).toBe(configured);
    const local = 'postgresql://user:password@localhost:5432/educraft?schema=public';
    expect(databaseUrlForPrisma(local)).toBe(local);
  });
});
