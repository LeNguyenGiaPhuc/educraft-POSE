import { prisma } from '../../lib/prisma.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../shared/errors/app-error.js';
import { defaultStorageProvider } from '../storage/storage-factory.js';
import { generateStorageKey, validateMaterialFile } from '../storage/file-validation.js';
import { enqueueJob } from '../automation/automation-job.repository.js';

async function deleteStorageFilesBestEffort(keys: string[]) {
  if (!keys.length) return;
  const outcomes = await Promise.allSettled(keys.map((key) => defaultStorageProvider.delete(key)));
  const failedCount = outcomes.filter((outcome) => outcome.status === 'rejected').length;
  if (failedCount) console.error('Student notebook storage cleanup failed', { failedCount });
}

export const studentNotebookService = {
  async saveNotebookImages(studentId: string, activityId: string, files: Array<{ originalname: string; mimetype: string; size: number; buffer: Buffer }>, mode: 'append' | 'replace') {
    if (!files.length) throw new BadRequestError('Chọn ít nhất một ảnh JPEG hoặc PNG');
    if (files.length > 5) throw new BadRequestError('Mỗi bài nộp tối đa 5 ảnh');
    for (const file of files) {
      const validation = validateMaterialFile(file);
      if (!validation.isValid || !['image/jpeg', 'image/png'].includes(file.mimetype)) {
        throw new BadRequestError(validation.error ?? 'Chỉ chấp nhận ảnh JPEG hoặc PNG hợp lệ');
      }
      if (file.size > 10 * 1024 * 1024) throw new BadRequestError('Mỗi ảnh vở không được vượt quá 10MB');
    }

    // Reject invalid uploads before writing their bytes to external storage. The same checks
    // are repeated under the activity row lock below to protect against changes mid-upload.
    const preflightActivity = await prisma.activity.findFirst({
      where: { id: activityId, kind: 'NOTEBOOK_CHECK', status: 'PUBLISHED' },
      include: { classroomSubject: { include: { classroom: true } }, notebookCheck: { include: { periods: { orderBy: { period_no: 'desc' }, take: 1 } } } },
    });
    if (!preflightActivity?.notebookCheck) throw new NotFoundError('Không tìm thấy kiểm tra vở đã công bố');
    const preflightEnrollment = await prisma.classroomEnrollment.findFirst({
      where: { student_id: studentId, classroom_id: preflightActivity.classroomSubject.classroom_id, left_at: null, classroom: { status: 'ACTIVE' } },
      select: { id: true },
    });
    if (!preflightEnrollment) throw new ForbiddenError('Chỉ học sinh của lớp hiện tại mới được nộp ảnh');
    const preflightPeriod = preflightActivity.notebookCheck.periods[0];
    if (!preflightPeriod || preflightPeriod.closed_at || preflightPeriod.due_at <= new Date()) throw new ConflictError('Thời gian nộp đã đóng');
    const preflightSubmission = await prisma.notebookSubmission.findUnique({
      where: { student_id_period_id: { student_id: studentId, period_id: preflightPeriod.id } },
      select: { status: true, files: { select: { id: true } } },
    });
    if (preflightSubmission && preflightSubmission.status !== 'CURRENT') throw new ConflictError('Bài nộp đã khóa và không thể sửa');
    if (mode === 'append' && !preflightSubmission) throw new BadRequestError('Chưa có bài nộp hiện tại; hãy thay ảnh để tạo bài nộp mới');
    if (mode === 'append' && (preflightSubmission?.files.length ?? 0) + files.length > 5) throw new BadRequestError('Mỗi bài nộp tối đa 5 ảnh');

    const keys = files.map((file) => generateStorageKey(file.originalname));
    try {
      for (let index = 0; index < files.length; index += 1) {
        await defaultStorageProvider.put(keys[index], files[index].buffer, files[index].mimetype);
      }
    } catch (error) {
      await deleteStorageFilesBestEffort(keys);
      throw error;
    }

    let oldKeys: string[] = [];
    let result: Awaited<ReturnType<typeof prisma.$transaction>>;
    try {
      result = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM activities WHERE id = ${activityId}::uuid FOR UPDATE`;
        const activity = await tx.activity.findFirst({
          where: { id: activityId, kind: 'NOTEBOOK_CHECK', status: 'PUBLISHED' },
          include: { classroomSubject: { include: { classroom: true } }, notebookCheck: { include: { periods: { orderBy: { period_no: 'desc' }, take: 1 } } } },
        });
        if (!activity?.notebookCheck) throw new NotFoundError('Không tìm thấy kiểm tra vở đã công bố');
        const enrollment = await tx.classroomEnrollment.findFirst({
          where: { student_id: studentId, classroom_id: activity.classroomSubject.classroom_id, left_at: null, classroom: { status: 'ACTIVE' } },
          select: { id: true },
        });
        if (!enrollment) throw new ForbiddenError('Chỉ học sinh của lớp hiện tại mới được nộp ảnh');
        const period = activity.notebookCheck.periods[0];
        if (!period || period.closed_at || period.due_at <= new Date()) throw new ConflictError('Thời gian nộp đã đóng');

        // Closing a period takes the same row lock. Recheck after the image upload.
        const open = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM notebook_check_periods
          WHERE id = ${period.id}::uuid AND closed_at IS NULL AND due_at > clock_timestamp()
          FOR UPDATE
        `;
        if (!open.length || period.id !== preflightPeriod.id) throw new ConflictError('Thời gian nộp đã đóng');

        let submission = await tx.notebookSubmission.findUnique({
          where: { student_id_period_id: { student_id: studentId, period_id: period.id } },
          include: { files: { orderBy: { sort_order: 'asc' } } },
        });
        if (submission && submission.status !== 'CURRENT') throw new ConflictError('Bài nộp đã khóa và không thể sửa');
        if (submission) {
          oldKeys = mode === 'replace' ? submission.files.map((file) => file.storage_key) : [];
          const offset = mode === 'append' ? submission.files.length : 0;
          if (mode === 'replace') await tx.notebookSubmissionFile.deleteMany({ where: { submission_id: submission.id } });
          if (mode === 'append' && submission.files.length + files.length > 5) throw new BadRequestError('Mỗi bài nộp tối đa 5 ảnh');
          submission = await tx.notebookSubmission.update({
            where: { id: submission.id },
            data: {
              updated_at: new Date(),
              processing_status: 'PENDING',
              analysis_version: { increment: 1 },
              analysis_attempt_id: null,
              analysis_requested_at: new Date(),
              analysis_started_at: null,
              analysis_completed_at: null,
              files: { create: files.map((file, index) => ({ storage_key: keys[index], mime_type: file.mimetype, byte_size: file.size, sort_order: offset + index + 1 })) },
            },
            include: { files: { orderBy: { sort_order: 'asc' } } },
          });
          await tx.notebookAIDraft.deleteMany({ where: { submission_id: submission.id } });
        } else {
          if (mode === 'append') throw new BadRequestError('Chưa có bài nộp hiện tại; hãy thay ảnh để tạo bài nộp mới');
          if (files.length > 5) throw new BadRequestError('Mỗi bài nộp tối đa 5 ảnh');
          submission = await tx.notebookSubmission.create({
            data: {
              student_id: studentId,
              period_id: period.id,
              analysis_version: 1,
              analysis_requested_at: new Date(),
              files: { create: files.map((file, index) => ({ storage_key: keys[index], mime_type: file.mimetype, byte_size: file.size, sort_order: index + 1 })) },
            },
            include: { files: { orderBy: { sort_order: 'asc' } } },
          });
        }
        await enqueueJob(tx, {
          type: 'NOTEBOOK_ANALYSIS',
          dedupeKey: `notebook-analysis:${submission.id}:${submission.analysis_version}`,
          payload: {
            schemaVersion: 1,
            submissionId: submission.id,
            analysisVersion: submission.analysis_version,
          },
          priority: 25,
          maxAttempts: 3,
        });
        return { id: submission.id, status: submission.status, submittedAt: submission.submitted_at, updatedAt: submission.updated_at, files: submission.files.map((file) => ({ id: file.id, mimeType: file.mime_type, order: file.sort_order })) };
      });
    } catch (error) {
      await deleteStorageFilesBestEffort(keys);
      throw error;
    }
    await deleteStorageFilesBestEffort(oldKeys);
    return result;
  },

  async deleteNotebookSubmission(studentId: string, submissionId: string) {
    const files = await prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM notebook_submissions
        WHERE id = ${submissionId}::uuid AND student_id = ${studentId}::uuid
        FOR UPDATE
      `;
      if (!rows.length) throw new ConflictError('Bài nộp không còn ở trạng thái có thể xóa');
      const submission = await tx.notebookSubmission.findFirst({
        where: {
          id: submissionId,
          student_id: studentId,
          status: 'CURRENT',
          period: { closed_at: null, due_at: { gt: new Date() }, activity: { activity: { status: 'PUBLISHED', classroomSubject: { classroom: { status: 'ACTIVE', enrollments: { some: { student_id: studentId, left_at: null } } } } } } },
        },
        include: { files: true },
      });
      if (!submission) throw new ConflictError('Bài nộp không còn ở trạng thái có thể xóa');
      await tx.notebookSubmissionFile.deleteMany({ where: { submission_id: submissionId } });
      await tx.notebookSubmission.delete({ where: { id: submissionId } });
      return submission.files;
    });
    await deleteStorageFilesBestEffort(files.map((file) => file.storage_key));
    return { success: true };
  },

  async getNotebookFile(studentId: string, submissionId: string, fileId: string) {
    const file = await prisma.notebookSubmissionFile.findFirst({
      where: { id: fileId, submission_id: submissionId, submission: { student_id: studentId } },
      select: { storage_key: true, mime_type: true },
    });
    if (!file) throw new NotFoundError('Không tìm thấy ảnh bài nộp');
    return { buffer: await defaultStorageProvider.open(file.storage_key), mimeType: file.mime_type };
  },
};
