import { Calendar, FileText, Sparkles, Trash2 } from 'lucide-react';
import { Link } from 'react-router';
import type { TeacherActivityDetail, TeacherAiDraftResult } from '../../../lib/api/teacher/activities';
import { activityCalendarViewPath } from '../schedule/calendarLinks';
import { activityStatusLabel, activityTypeLabel, effectiveDeadlineState, formatDate } from './activityLabels';

type ActivityMode = 'EXERCISE' | 'NOTEBOOK';

export function ActivityModeTabs({
  mode,
  onChange,
}: {
  mode: ActivityMode;
  onChange: (mode: ActivityMode) => void;
}) {
  return (
    <div className="tn-mode-tabs" role="tablist" aria-label="Loại hoạt động">
      <button
        type="button"
        role="tab"
        aria-selected={mode === "EXERCISE"}
        className={mode === "EXERCISE" ? "is-active" : ""}
        onClick={() => onChange("EXERCISE")}
      >
        Quiz & Tự luận
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={mode === "NOTEBOOK"}
        className={mode === "NOTEBOOK" ? "is-active" : ""}
        onClick={() => onChange("NOTEBOOK")}
      >
        Kiểm tra vở
      </button>
    </div>
  );
}

export function ActivityDetail({
  activity,
  readOnly,
  isSaving,
  isAiLoading,
  aiDraft,
  reopenAt,
  onReopenAtChange,
  onEdit,
  onDelete,
  onPublish,
  onClose,
  onReopen,
  onGenerateAi,
  onSaveAi,
}: {
  activity: TeacherActivityDetail;
  readOnly: boolean;
  isSaving: boolean;
  isAiLoading: boolean;
  aiDraft: TeacherAiDraftResult | null;
  reopenAt: string;
  onReopenAtChange: (value: string) => void;
  onEdit: () => void;
  onDelete: () => void;
  onPublish: () => void;
  onClose: () => void;
  onReopen: () => void;
  onGenerateAi: () => void;
  onSaveAi: () => void;
}) {
  const deadlineState = effectiveDeadlineState(
    activity.status,
    activity.closes_at,
  );
  const calendarPath = activity.calendarEvent
    ? activityCalendarViewPath({
        classroomSubjectId: activity.classroom_subject_id,
        eventId: activity.calendarEvent.id,
        startsAt: activity.calendarEvent.startsAt,
      })
    : null;

  return (
    <section className="panel ta-editor ta-activity-detail">
      <div className="ta-editor-head ta-detail-heading">
        <div className="ta-detail-title-line"><h2>{activity.title}</h2><span className="ta-detail-type">{activityTypeLabel(activity)}</span></div>
        {activity.description && <p>{activity.description}</p>}
        <div className="ta-detail-facts"><span className={`ta-status ${deadlineState === 'EFFECTIVELY_CLOSED' || activity.status === 'CLOSED' ? 'closed' : activity.status === 'DRAFT' ? 'draft' : ''}`}>{activityStatusLabel(activity)}</span><span>{activity.submissionCount} bài nộp</span><span>Hạn nộp · {formatDate(activity.closes_at)}</span></div>
      </div>
      {!readOnly && (
        <div className="ta-actions">
          <button
            type="button"
            className="ta-secondary"
            onClick={onEdit}
            disabled={isSaving || activity.submissionCount > 0}
          >
            Sửa nội dung
          </button>
          {activity.status === "DRAFT" && (
            <button
              type="button"
              className="ta-primary"
              onClick={onPublish}
              disabled={isSaving || activity.questions.length === 0}
            >
              Công bố
            </button>
          )}
          {deadlineState === "OPEN" && (
            <button
              type="button"
              className="ta-secondary"
              onClick={onClose}
              disabled={isSaving}
            >
              Đóng nhận bài
            </button>
          )}
          {activity.status === "CLOSED" && (
            <>
              <label className="ta-inline-field">
                Hạn mới
                <input
                  type="datetime-local"
                  value={reopenAt}
                  onChange={(event) => onReopenAtChange(event.target.value)}
                />
              </label>
              <button
                type="button"
                className="ta-secondary"
                onClick={onReopen}
                disabled={isSaving}
              >
                Mở lại
              </button>
            </>
          )}{" "}
          {activity.submissionCount === 0 && (
            <button
              type="button"
              className="ta-delete-btn"
              onClick={onDelete}
              disabled={isSaving}
            >
              <Trash2 size={14} /> Xóa
            </button>
          )}
        </div>
      )}
      {activity.status !== "DRAFT" && calendarPath && (
        <Link className="ta-secondary" to={calendarPath}>
          <Calendar size={14} /> Xem trên lịch
        </Link>
      )}
      {activity.status !== "DRAFT" && !calendarPath && (
        <p className="ta-inline-note">Lịch sẽ được tạo khi cập nhật hạn hoặc công bố lại.</p>
      )}
      {activity.status === "DRAFT" && !readOnly && (
        <div className="ta-ai-box">
          <div>
            <strong>
              <Sparkles size={15} /> Gợi ý từ AI
            </strong>
            <p>
              Câu hỏi gợi ý chưa công bố. Bạn có thể kiểm tra và lưu để chỉnh sửa.
            </p>
          </div>
          <button
            type="button"
            className="ta-secondary"
            onClick={onGenerateAi}
            disabled={isAiLoading}
          >
            {isAiLoading ? "Đang tạo..." : "Gợi ý câu hỏi"}
          </button>
        </div>
      )}
      {aiDraft?.status === "READY" && (
        <div className="ta-ai-preview">
          <strong>Gợi ý chưa công bố · {aiDraft.questions.length} câu hỏi</strong>
          <p>
            Hãy đọc kỹ nội dung, sau đó lưu vào hoạt động để giáo viên tiếp tục
            chỉnh sửa.
          </p>
          <button
            type="button"
            className="ta-primary"
            onClick={onSaveAi}
            disabled={isSaving}
          >
            Lưu bản nháp AI
          </button>
          {aiDraft.questions.map((question) => (
            <article key={`${question.lessonId}-${question.prompt}`}>
              <strong>Câu hỏi</strong>
              <p>{question.prompt}</p>
            </article>
          ))}
        </div>
      )}
      {aiDraft?.status === "UNAVAILABLE" && (
        <p className="ta-inline-note">
          Dịch vụ AI chưa được kích hoạt. Giáo viên có thể nhập câu hỏi thủ
          công.
        </p>
      )}
      {activity.questions.length === 0 ? (
        <div className="ta-empty">
          <FileText size={24} />
          <p>Chưa có câu hỏi. Hãy sửa hoạt động để thêm câu hỏi.</p>
        </div>
      ) : (
        <div className="ta-api-question-list">
          {activity.questions.map((question, index) => (
            <article className="ta-api-question" key={question.id}>
              <div className="ta-detail-question-heading">
                <span className="ta-detail-question-number">{String(index + 1).padStart(2, '0')}</span>
                <h3>{question.prompt}</h3>
                <strong>{question.maxPoints} điểm</strong>
              </div>
              <div className="ta-detail-question-content">
              {question.options.length > 0 && (
                <ol type="A">
                  {question.options.map((option) => (
                    <li key={option}>
                      {option}
                      {option === question.answerKey ? " · Đáp án đúng" : ""}
                    </li>
                  ))}
                </ol>
              )}
              {question.options.length === 0 && question.answerKey && (
                <p className="ta-detail-reference"><strong>Đáp án tham khảo</strong>{question.answerKey}</p>
              )}
              {question.markingCriteria && (
                <p className="ta-detail-criteria"><strong>Tiêu chí chấm</strong>{question.markingCriteria}</p>
              )}
              <p className="ta-muted">
                Nguồn:{" "}
                {activity.lessons.find(
                  (lesson) => lesson.id === question.lessonId,
                )?.title ?? "Bài học"}
              </p>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
