import type { TeacherActivityStatus, TeacherActivitySummary } from '../../../lib/api/teacher/activities';
import { formatVietnamDateTime } from '../../../lib/date/format';

export type EffectiveDeadlineState = 'OPEN' | 'EFFECTIVELY_CLOSED' | 'CLOSED'

export function effectiveDeadlineState(
  status: 'DRAFT' | 'PUBLISHED' | 'CLOSED',
  deadline: string | null,
  now = new Date(),
): EffectiveDeadlineState {
  if (status === 'CLOSED') return 'CLOSED'
  if (status !== 'PUBLISHED') return 'CLOSED'
  if (deadline && new Date(deadline).getTime() <= now.getTime()) return 'EFFECTIVELY_CLOSED'
  return 'OPEN'
}

const statusLabels: Record<TeacherActivityStatus, string> = {
  DRAFT: "Bản nháp",
  PUBLISHED: "Đang mở nhận bài",
  CLOSED: "Đã đóng nhận bài",
};

export function formatDate(value: string | null): string {
  return value ? formatVietnamDateTime(value) : "Không đặt hạn";
}

export function activityTypeLabel(activity: TeacherActivitySummary): string {
  return activity.exercise?.exercise_type === "WRITTEN" ? "Tự luận" : "Quiz";
}

export function activityStatusLabel(
  activity: Pick<TeacherActivitySummary, "status" | "closes_at">,
): string {
  return effectiveDeadlineState(activity.status, activity.closes_at) ===
    "EFFECTIVELY_CLOSED"
    ? "Đã hết hạn · đang đồng bộ"
    : statusLabels[activity.status];
}
