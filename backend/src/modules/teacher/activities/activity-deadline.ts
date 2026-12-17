import { BadRequestError } from '../../../shared/errors/app-error.js';

export function requireFutureActivityDeadline(value: string | Date | null | undefined, now = new Date()): Date {
  const deadline = value instanceof Date ? new Date(value.getTime()) : value ? new Date(value) : null;
  if (!deadline || Number.isNaN(deadline.getTime()) || deadline.getTime() <= now.getTime()) {
    throw new BadRequestError('Hạn nộp bài là bắt buộc và phải nằm trong tương lai');
  }
  return deadline;
}
