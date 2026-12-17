import { prisma } from '../src/lib/prisma.js';
import { backfillExerciseCalendarEvents } from '../src/modules/teacher/activities/exercise-calendar-backfill.js';

const args = process.argv.slice(2);
const unknown = args.filter((arg) => arg !== '--dry-run');
if (unknown.length > 0) {
  console.error(`Tham số không hợp lệ: ${unknown.join(', ')}`);
  process.exitCode = 2;
} else {
  try {
    const report = await backfillExerciseCalendarEvents({ dryRun: args.includes('--dry-run') });
    console.log(JSON.stringify(report, null, 2));
    if (report.failed.length > 0) process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}
