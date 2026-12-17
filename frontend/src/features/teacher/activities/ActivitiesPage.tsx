import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Archive,
  ArrowUpRight,
  ArrowLeft,
  Clock3,
  ListChecks,
  PenLine,
  Plus,
  RotateCcw,
} from "lucide-react";
import { useParams, useSearchParams } from "react-router";
import { ApiError } from "../../../lib/api/client";
import {
  teacherActivitiesApi,
  type TeacherActivityDetail,
  type TeacherActivityStatus,
  type TeacherActivitySummary,
  type TeacherAiDraftResult,
  type TeacherCreateActivityInput,
  type TeacherQuestionInput,
  type TeacherUpdateActivityInput,
  type TeacherUpdateExerciseContentInput,
} from "../../../lib/api/teacher/activities";
import {
  teacherLessonsApi,
  type TeacherLessonSummary,
} from "../../../lib/api/teacher/lessons";
import { teacherWorkspaceApi } from "../../../lib/api/teacher/workspace";
import type { TeacherClassroomSubjectContext } from "../../../lib/api/teacher/types";
import { ExerciseActivityForm } from "./ExerciseActivityForm";
import { NotebookChecksPanel } from "./NotebookChecksPanel";
import { validateExerciseDeadlineForPublish } from "./exerciseDeadlineState";
import { TeacherEmptyState } from "../components/TeacherEmptyState";
import { activityStatusLabel, effectiveDeadlineState, formatDate } from "./activityLabels";
import { ActivityModeTabs, ActivityDetail } from './ActivityDetail';
import "./activities.css";
import "./activities-studio.css";

type Props = { classroomSubjectId?: string; embedded?: boolean };
type ActivityFilter = "" | "QUIZ" | "WRITTEN";
type StatusFilter = "" | TeacherActivityStatus;
type ActivityMode = "EXERCISE" | "NOTEBOOK";

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 403)
      return "Bạn không có quyền thay đổi hoạt động của môn này.";
    if (error.status === 404)
      return "Không tìm thấy hoạt động hoặc môn học được yêu cầu.";
    if (error.status === 409)
      return (
        error.message || "Hoạt động đã có bài nộp và không thể sửa nội dung."
      );
    return error.message;
  }
  return "Không thể hoàn tất thao tác. Hãy thử lại.";
}

function localDateTime(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function toIso(value: string): string | null {
  return value ? new Date(value).toISOString() : null;
}

export function ActivitiesPage({
  classroomSubjectId: propClassroomSubjectId,
  embedded = false,
}: Props = {}) {
  const route = useParams<{
    classroomSubjectId?: string;
    activityId?: string;
  }>();
  const [params, setParams] = useSearchParams();
  const classroomSubjectId =
    propClassroomSubjectId ?? route.classroomSubjectId ?? "";
  const selectedActivityId = route.activityId ?? params.get("activityId") ?? "";
  const [context, setContext] = useState<TeacherClassroomSubjectContext | null>(
    null,
  );
  const [lessons, setLessons] = useState<TeacherLessonSummary[]>([]);
  const [activities, setActivities] = useState<TeacherActivitySummary[]>([]);
  const [detail, setDetail] = useState<TeacherActivityDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingDetail, setIsLoadingDetail] = useState(
    Boolean(selectedActivityId),
  );
  const [isSaving, setIsSaving] = useState(false);
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [activityForm, setActivityForm] = useState<{
    mode: "create" | "edit";
    type: "QUIZ" | "WRITTEN";
    activity?: TeacherActivityDetail;
  } | null>(null);
  const [filterType, setFilterType] = useState<ActivityFilter>("");
  const [filterStatus, setFilterStatus] = useState<StatusFilter>("");
  const [search, setSearch] = useState("");
  const [reopenAt, setReopenAt] = useState("");
  const [aiDraft, setAiDraft] = useState<TeacherAiDraftResult | null>(null);
  const [activityMode, setActivityMode] = useState<ActivityMode>("EXERCISE");
  const pageClassName = `page-content ta-page${embedded ? " is-embedded" : ""}`;

  useEffect(() => {
    if (!classroomSubjectId) return;
    let cancelled = false;
    setIsLoading(true);
    setLoadError("");
    const notebookMode = activityMode === "NOTEBOOK";
    Promise.all([
      teacherWorkspaceApi.getClassroomSubject(classroomSubjectId),
      notebookMode
        ? Promise.resolve([] as TeacherLessonSummary[])
        : teacherLessonsApi.list(classroomSubjectId),
      notebookMode
        ? Promise.resolve([] as TeacherActivitySummary[])
        : teacherActivitiesApi.list(classroomSubjectId),
    ])
      .then(([nextContext, nextLessons, nextActivities]) => {
        if (cancelled) return;
        setContext(nextContext);
        setLessons(nextLessons);
        setActivities(nextActivities);
      })
      .catch((error) => {
        if (!cancelled) setLoadError(errorMessage(error));
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activityMode, classroomSubjectId, reloadKey]);

  useEffect(() => {
    if (!selectedActivityId) return;
    let cancelled = false;
    teacherActivitiesApi
      .getDetail(selectedActivityId)
      .then((nextDetail) => {
        if (!cancelled) {
          setDetail(nextDetail);
          setReopenAt(localDateTime(nextDetail.closes_at));
        }
      })
      .catch((error) => {
        if (!cancelled) setActionError(errorMessage(error));
      })
      .finally(() => {
        if (!cancelled) setIsLoadingDetail(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedActivityId]);

  const visibleActivities = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase("vi");
    return activities.filter((activity) => {
      if (filterType && activity.exercise?.exercise_type !== filterType)
        return false;
      if (filterStatus && activity.status !== filterStatus) return false;
      if (
        normalizedSearch &&
        !activity.title.toLocaleLowerCase("vi").includes(normalizedSearch)
      )
        return false;
      return true;
    });
  }, [activities, filterStatus, filterType, search]);

  function selectActivity(id: string) {
    setDetail(null);
    setAiDraft(null);
    setIsLoadingDetail(true);
    setActionError("");
    const next = new URLSearchParams(params);
    next.set("activityId", id);
    setParams(next);
  }

  function clearSelection() {
    setDetail(null);
    setAiDraft(null);
    setActionError("");
    const next = new URLSearchParams(params);
    next.delete("activityId");
    setParams(next);
  }

  function replaceActivity(nextDetail: TeacherActivityDetail) {
    setDetail(nextDetail);
    setActivities((current) =>
      current.map((activity) =>
        activity.id === nextDetail.id ? nextDetail : activity,
      ),
    );
  }

  async function saveActivity(
    input: TeacherCreateActivityInput | TeacherUpdateActivityInput,
    questions: TeacherQuestionInput[],
  ) {
    setIsSaving(true);
    setActionError("");
    try {
      let saved: TeacherActivityDetail;
      if (activityForm?.mode === "edit" && activityForm.activity) {
        saved = await teacherActivitiesApi.updateExerciseContent(
          activityForm.activity.id,
          {
            ...(input as TeacherUpdateActivityInput),
            questions,
          } as TeacherUpdateExerciseContentInput,
        );
      } else {
        if (!("exerciseType" in input))
          throw new Error("Thiếu loại hoạt động.");
        saved = await teacherActivitiesApi.publishGenerated(
          classroomSubjectId,
          { ...input, questions },
        );
      }
      replaceActivity(saved);
      setActivityForm(null);
      setNotice(
        activityForm?.mode === "edit"
          ? "Đã lưu thay đổi hoạt động."
          : "Đã công bố hoạt động và tạo thông báo.",
      );
      selectActivity(saved.id);
      setReloadKey((value) => value + 1);
    } finally {
      setIsSaving(false);
    }
  }

  async function runAction(
    action: () => Promise<TeacherActivityDetail>,
    message: string,
  ): Promise<boolean> {
    setIsSaving(true);
    setActionError("");
    try {
      const nextDetail = await action();
      replaceActivity(nextDetail);
      setNotice(message);
      setReloadKey((value) => value + 1);
      return true;
    } catch (error) {
      setActionError(errorMessage(error));
      return false;
    } finally {
      setIsSaving(false);
    }
  }

  async function deleteActivity() {
    if (!detail || !window.confirm(`Xóa hoạt động “${detail.title}”?`)) return;
    setIsSaving(true);
    setActionError("");
    try {
      await teacherActivitiesApi.remove(detail.id);
      setActivities((current) =>
        current.filter((activity) => activity.id !== detail.id),
      );
      clearSelection();
      setNotice("Đã xóa hoạt động.");
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setIsSaving(false);
    }
  }

  async function generateAiDraft() {
    if (!detail) return;
    const lessonIds = detail.lessons
      .filter((lesson) => lesson.status === "PUBLISHED")
      .map((lesson) => lesson.id);
    if (lessonIds.length === 0) {
      setActionError(
        "Hoạt động cần ít nhất một bài học đã công bố để tạo bản nháp AI.",
      );
      return;
    }
    setIsAiLoading(true);
    setActionError("");
    try {
      const result = await teacherActivitiesApi.aiDraft(detail.id, {
        lessonIds,
        questionCount: detail.exercise?.question_count ?? 5,
        difficulty: detail.exercise?.difficulty ?? "BASIC",
      });
      setAiDraft(result);
      if (result.status !== "READY")
        setNotice(
          result.message ??
            "AI chưa sẵn sàng; giáo viên có thể nhập câu hỏi thủ công.",
        );
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setIsAiLoading(false);
    }
  }

  async function saveAiDraft() {
    if (!detail || !aiDraft || aiDraft.status !== "READY") return;
    const saved = await runAction(
      () => teacherActivitiesApi.putQuestions(detail.id, aiDraft.questions),
      "Đã lưu bản nháp AI. Giáo viên cần kiểm tra trước khi công bố.",
    );
    if (saved) setAiDraft(null);
  }

  function publishSelectedActivity() {
    if (!detail) return;
    const deadlineError = validateExerciseDeadlineForPublish(localDateTime(detail.closes_at));
    if (deadlineError) {
      setActionError(deadlineError);
      return;
    }
    void runAction(
      () => teacherActivitiesApi.publish(detail.id),
      "Đã công bố hoạt động và tạo thông báo.",
    );
  }

  function reopenSelectedActivity() {
    const deadlineError = validateExerciseDeadlineForPublish(reopenAt);
    if (deadlineError) {
      setActionError(deadlineError);
      return;
    }
    if (!detail) return;
    void runAction(
      () => teacherActivitiesApi.reopen(detail.id, { closesAt: toIso(reopenAt)! }),
      "Đã mở lại hoạt động.",
    );
  }

  if (isLoading)
    return (
      <div className={pageClassName}>
        <p>Đang tải hoạt động...</p>
      </div>
    );
  if (loadError || !context)
    return (
      <div className={pageClassName}>
        <div className="ta-error" role="alert">
          <AlertCircle size={17} /> {loadError || "Không tìm thấy môn học."}
          <button
            type="button"
            onClick={() => {
              setIsLoading(true);
              setLoadError("");
              setReloadKey((value) => value + 1);
            }}
          >
            <RotateCcw size={14} /> Thử lại
          </button>
        </div>
      </div>
    );

  if (activityMode === "NOTEBOOK") {
    return (
      <div className={pageClassName}>
        {!embedded && (
          <div className="page-heading">
            <h1>{context.subjectName} · Kiểm tra vở</h1>
            <p>
              {context.classroomName} · Quản lý ảnh mẫu, tiêu chí và các đợt
              nộp.
            </p>
          </div>
        )}
        <ActivityModeTabs mode={activityMode} onChange={setActivityMode} />
        <NotebookChecksPanel
          classroomSubjectId={context.classroomSubjectId}
          readOnly={context.readOnly}
        />
      </div>
    );
  }

  return (
    <div className={pageClassName}>
      {!embedded && (
        <div className="page-heading">
          <h1>{context.subjectName} · Quiz & Tự luận</h1>
          <p>
            {context.classroomName} · Xây dựng, công bố và theo dõi hoạt động
            học tập.
          </p>
        </div>
      )}
      <ActivityModeTabs mode={activityMode} onChange={setActivityMode} />
      {context.readOnly && (
        <div className="ta-readonly">
          <Archive size={16} /> Lớp đã lưu trữ. Bạn chỉ có thể xem hoạt động và
          câu hỏi.
        </div>
      )}
      {notice && (
        <p className="ta-success" role="status">
          {notice}
        </p>
      )}
      {actionError && (
        <p className="ta-error" role="alert">
          <AlertCircle size={16} /> {actionError}
        </p>
      )}

      {!activityForm && !selectedActivityId && (
        <>
          <section className="panel ta-editor ta-activity-collection">
            <div className="ta-collection-heading">
              <div>
                <h2>Hoạt động học tập</h2>
                <p>Quiz và tự luận của {context.classroomName} · {context.subjectName}</p>
              </div>
              <span className="ta-collection-count"><strong>{activities.length}</strong> hoạt động</span>
              {!context.readOnly && (
                <details className="ta-create-picker">
                  <summary className="ta-primary">
                    <Plus size={16} /> Tạo hoạt động
                  </summary>
                  <div className="ta-create-picker-menu">
                    <button type="button" className="is-quiz" onClick={() => setActivityForm({ mode: "create", type: "QUIZ" })}>
                      <strong>Quiz</strong>
                      <span>Câu hỏi trắc nghiệm</span>
                    </button>
                    <button type="button" className="is-written" onClick={() => setActivityForm({ mode: "create", type: "WRITTEN" })}>
                      <strong>Tự luận</strong>
                      <span>Bài viết có tiêu chí</span>
                    </button>
                    <button type="button" className="is-notebook" onClick={() => setActivityMode("NOTEBOOK")}>
                      <strong>Kiểm tra vở</strong>
                      <span>Ảnh vở và tiêu chí</span>
                    </button>
                  </div>
                </details>
              )}
            </div>
            <div className="ta-history-filters">
              <label>
                Tìm hoạt động
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Tên hoạt động"
                />
              </label>
              <label>
                Loại
                <select
                  value={filterType}
                  onChange={(event) =>
                    setFilterType(event.target.value as ActivityFilter)
                  }
                >
                  <option value="">Tất cả</option>
                  <option value="QUIZ">Quiz</option>
                  <option value="WRITTEN">Tự luận</option>
                </select>
              </label>
              <label>
                Trạng thái
                <select
                  value={filterStatus}
                  onChange={(event) =>
                    setFilterStatus(event.target.value as StatusFilter)
                  }
                >
                  <option value="">Tất cả</option>
                  <option value="DRAFT">Bản nháp</option>
                  <option value="PUBLISHED">Đang mở</option>
                  <option value="CLOSED">Đã đóng</option>
                </select>
              </label>
            </div>
            {visibleActivities.length === 0 ? (
              <TeacherEmptyState
                tone={activities.length === 0 ? "empty" : "filtered"}
                title={
                  activities.length === 0
                    ? "Chưa có hoạt động"
                    : "Không tìm thấy hoạt động"
                }
                description={
                  activities.length === 0
                    ? context.readOnly
                      ? "Lớp lưu trữ chưa có hoạt động để xem."
                      : "Tạo Quiz, Tự luận hoặc Kiểm tra vở từ nút Tạo hoạt động."
                    : "Thử đổi từ khóa, loại hoạt động hoặc trạng thái."
                }
              />
            ) : (
              <div className="ta-activity-list">
                {visibleActivities.map((activity) => (
                  <button
                    type="button"
                    className={`ta-activity-row ${activity.exercise?.exercise_type === "WRITTEN" ? "is-written" : "is-quiz"}`}
                    key={activity.id}
                    onClick={() => selectActivity(activity.id)}
                  >
                    <span className="ta-activity-type">
                      {activity.exercise?.exercise_type === "WRITTEN"
                        ? <><PenLine size={21} aria-hidden="true" /> Tự luận</>
                        : <><ListChecks size={21} aria-hidden="true" /> Quiz</>}
                    </span>
                    <div className="ta-activity-copy">
                      <strong>{activity.title}</strong>
                      <span className="ta-activity-meta"><span>{activity.submissionCount} bài nộp</span><span><Clock3 size={14} aria-hidden="true" /> {formatDate(activity.closes_at)}</span></span>
                    </div>
                    <span
                      className={`ta-status ${activity.status === "CLOSED" || effectiveDeadlineState(activity.status, activity.closes_at) === "EFFECTIVELY_CLOSED" ? "closed" : activity.status === "DRAFT" ? "draft" : ""}`}
                    >
                      {activityStatusLabel(activity)}
                    </span>
                    <span className="ta-row-action">Xem chi tiết <ArrowUpRight size={17} aria-hidden="true" /></span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {activityForm && (
        <section className={`panel ta-editor ta-exercise-builder ${activityForm.type === 'WRITTEN' ? 'is-written' : 'is-quiz'}`}>
          <div className="ta-editor-head">
            <div>
              <h2>
                {activityForm.mode === "edit"
                  ? "Sửa hoạt động"
                  : activityForm.type === "QUIZ"
                    ? "Tạo Quiz"
                    : "Tạo Tự luận"}
              </h2>
              <p>
                {activityForm.mode === "edit"
                  ? "Điều chỉnh câu hỏi và lưu thay đổi."
                  : "Soạn câu hỏi từ học liệu, sau đó kiểm tra trước khi công bố."}
              </p>
            </div>
            <span className="ta-builder-context">{context.classroomName}<br />{context.subjectName}</span>
          </div>
          <ExerciseActivityForm
            activity={activityForm.activity}
            exerciseType={activityForm.type}
            lessons={lessons}
            classroomSubjectId={classroomSubjectId}
            isSaving={isSaving}
            onCancel={() => setActivityForm(null)}
            onSave={saveActivity}
          />
        </section>
      )}

      {selectedActivityId && !activityForm && (
        <>
          <button type="button" className="ta-back" onClick={clearSelection}>
            <ArrowLeft size={15} /> Danh sách hoạt động
          </button>
          {isLoadingDetail && (
            <div className="panel ta-empty">Đang tải chi tiết hoạt động...</div>
          )}
          {!isLoadingDetail && detail && (
            <ActivityDetail
              activity={detail}
              readOnly={context.readOnly}
              isSaving={isSaving}
              isAiLoading={isAiLoading}
              aiDraft={aiDraft}
              reopenAt={reopenAt}
              onReopenAtChange={setReopenAt}
              onEdit={() =>
                setActivityForm({
                  mode: "edit",
                  type: detail.exercise?.exercise_type ?? "QUIZ",
                  activity: detail,
                })
              }
              onDelete={() => void deleteActivity()}
              onPublish={publishSelectedActivity}
              onClose={() =>
                void runAction(
                  () => teacherActivitiesApi.close(detail.id),
                  "Đã đóng nhận bài.",
                )
              }
              onReopen={reopenSelectedActivity}
              onGenerateAi={() => void generateAiDraft()}
              onSaveAi={() => void saveAiDraft()}
            />
          )}
        </>
      )}
    </div>
  );
}
