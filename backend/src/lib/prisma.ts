import { PrismaClient } from '@prisma/client';
import { env } from '../config/env.js';

export function databaseUrlForPrisma(databaseUrl: string): string {
  const url = new URL(databaseUrl);
  if (url.hostname.endsWith('.pooler.supabase.com') && url.port === '5432' && !url.searchParams.has('connection_limit')) {
    url.searchParams.set('connection_limit', '3');
    return url.toString();
  }
  return databaseUrl;
}

const globalForPrisma = globalThis as unknown as { prisma: PrismaClient | undefined };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: ['error'],
    datasources: { db: { url: databaseUrlForPrisma(env.DATABASE_URL) } },
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}
