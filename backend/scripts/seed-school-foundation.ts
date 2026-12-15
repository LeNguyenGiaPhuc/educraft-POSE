import { createHash, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { passwordService } from '../src/modules/auth/password.service.js';
import { foundationUsers } from '../src/dev/school-foundation.data.js';
import { applyFoundationPlan, inspectFoundationPlan, prepareFoundationPlan } from '../src/dev/school-foundation.seed.js';

const academicYear = '2026-2027';
const args = process.argv.slice(2);
if (args.length > 1 || args.some(arg => !['--apply', '--dry-run'].includes(arg))) {
  console.error('Usage: seed-school-foundation.ts [--dry-run | --apply]');
  process.exit(1);
}
const apply = args.includes('--apply');
const id = z.string().uuid();
const planSchema = z.object({
  version: z.literal(1), academicYear: z.string().refine((value): boolean => value === academicYear),
  subjects: z.array(z.object({ id, key: z.string(), name: z.string() })).length(18),
  users: z.array(z.object({ id, username: z.string(), fullName: z.string(), contact: z.string(), role: z.enum(['TEACHER', 'STUDENT']), subjectKey: z.string().optional(), grade: z.number().optional() })).length(158),
  classrooms: z.array(z.object({ id, name: z.string(), gradeLevel: z.number().int().min(6).max(12) })).length(7),
  assignments: z.array(z.object({ id, classroomId: id, subjectId: id, teacherId: id })).length(74),
  enrollments: z.array(z.object({ id, studentId: id, classroomId: id })).length(140),
});
const journalSchema = z.object({
  version: z.literal(1), target: z.string(), status: z.enum(['PREPARED', 'APPLIED']),
  createdAt: z.string(), plan: planSchema,
  credentials: z.array(z.object({ userId: id, password: z.string().min(12).max(128) })).length(158),
});

let prisma: PrismaClient | undefined;
let committed = false;
let phase = 'configuration';
try {
  if (!process.env.DATABASE_URL) throw new Error('Missing database configuration');
  const url = new URL(process.env.DATABASE_URL);
  if (!['postgresql:', 'postgres:'].includes(url.protocol)) throw new Error('PostgreSQL required');
  // Store only a non-reversible target identifier, never the connection string.
  const target = createHash('sha256').update(JSON.stringify([url.hostname, url.port, url.pathname, url.searchParams.get('schema') ?? 'public', academicYear])).digest('hex').slice(0, 24);
  url.searchParams.set('connection_limit', '1');
  prisma = new PrismaClient({ log: [], datasources: { db: { url: url.toString() } } });
  const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const privateDirectory = path.join(backendRoot, 'storage_private', 'seed-foundation', target);
  const manifestPath = path.join(privateDirectory, 'manifest.json');
  const credentialsPath = path.join(privateDirectory, 'accounts.csv');
  let journal = existsSync(manifestPath) ? journalSchema.parse(JSON.parse(readFileSync(manifestPath, 'utf8'))) : null;
  if (journal && journal.target !== target) throw new Error('Manifest target mismatch');
  if (journal) {
    for (const user of journal.plan.users) {
      const expected = foundationUsers.find(item => item.username === user.username);
      if (!expected || expected.role !== user.role || expected.grade !== user.grade || expected.subjectKey !== user.subjectKey) throw new Error('Manifest dataset mismatch');
    }
    if (new Set(journal.plan.users.map(user => user.id)).size !== 158 || new Set(journal.plan.users.map(user => user.username)).size !== 158) throw new Error('Duplicate manifest identity');
    for (const user of journal.plan.users) if (journal.credentials.filter(item => item.userId === user.id).length !== 1) throw new Error('Manifest credentials mismatch');
  }
  const plan = journal?.plan ?? await prepareFoundationPlan(prisma, academicYear);
  const missing = await inspectFoundationPlan(prisma, plan);
  console.log(JSON.stringify({ mode: apply ? 'apply' : 'dry-run', academicYear, create: missing.counts, classrooms: plan.classrooms.map(row => ({ name: row.name, grade: row.gradeLevel })), reusedSubjects: 18 - missing.counts.subjects }, null, 2));
  if (apply) {
    phase = 'private-directory';
    mkdirSync(privateDirectory, { recursive: true, mode: 0o700 });
    phase = 'private-directory-permissions';
    if (process.platform === 'win32') {
      // A SID avoids ambiguity when Windows account and machine names match.
      const identity = execFileSync('whoami', ['/user', '/fo', 'csv', '/nh'], { encoding: 'utf8' });
      const sid = identity.match(/S-1-\d+(?:-\d+)+/)?.[0];
      if (!sid) throw new Error('Cannot resolve current Windows user SID');
      execFileSync('icacls', [privateDirectory, '/inheritance:r', '/grant:r', `*${sid}:(OI)(CI)F`], { stdio: 'ignore' });
    } else chmodSync(privateDirectory, 0o700);
    if (!journal) {
      phase = 'prepare-manifest';
      journal = { version: 1, target, status: 'PREPARED', createdAt: new Date().toISOString(), plan, credentials: plan.users.map(user => ({ userId: user.id, password: `Ec!${randomBytes(15).toString('base64url')}` })) };
      // Exclusive creation prevents a second process from taking ownership of this run.
      writeFileSync(manifestPath, JSON.stringify(journal, null, 2), { flag: 'wx', mode: 0o600 });
    }
    const quote = (value: string) => `"${value.replaceAll('"', '""')}"`;
    const rows = ['Role,Class or subject,Full name,Username,Contact,Initial password'];
    for (const user of plan.users) {
      const credential = journal.credentials.find(item => item.userId === user.id);
      if (!credential) throw new Error('Missing private credential');
      const scope = user.role === 'TEACHER'
        ? plan.subjects.find(item => item.key === user.subjectKey)?.name ?? ''
        : plan.classrooms.find(item => item.gradeLevel === user.grade)?.name ?? '';
      rows.push([user.role, scope, user.fullName, user.username, user.contact, credential.password].map(quote).join(','));
    }
    phase = 'credentials-file';
    writeFileSync(`${credentialsPath}.tmp`, `\uFEFF${rows.join('\r\n')}\r\n`, { mode: 0o600 });
    renameSync(`${credentialsPath}.tmp`, credentialsPath);
    const hashes = new Map<string, string>();
    phase = 'password-hashing';
    for (const user of missing.users) {
      const credential = journal.credentials.find(item => item.userId === user.id);
      if (!credential) throw new Error('Missing private credential');
      hashes.set(user.id, await passwordService.hashPassword(credential.password));
    }
    phase = 'database-transaction';
    const created = await applyFoundationPlan(prisma, plan, hashes);
    committed = true;
    journal.status = 'APPLIED';
    phase = 'complete-manifest';
    writeFileSync(`${manifestPath}.tmp`, JSON.stringify(journal, null, 2), { mode: 0o600 });
    renameSync(`${manifestPath}.tmp`, manifestPath);
    const remaining = (await inspectFoundationPlan(prisma, plan)).counts;
    if (Object.values(remaining).some(count => count !== 0)) throw new Error('Post-commit verification incomplete');
    console.log(JSON.stringify({ created, remaining, manifestPath, credentialsPath, note: 'Synthetic accounts; initial passwords require change. No existing rows were updated.' }, null, 2));
  }
} catch (error) {
  // Prisma validation errors may contain query arguments/hashes. Do not log them.
  const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : 'CONFIGURATION_OR_DATA_CONFLICT';
    console.error(`Foundation seed failed at ${phase}: ${code}. ${committed ? 'Database commit completed; keep the private manifest and rerun for recovery.' : 'No existing rows are overwritten. Keep any PREPARED manifest for a safe retry.'}`);
  process.exitCode = 1;
} finally { await prisma?.$disconnect(); }
