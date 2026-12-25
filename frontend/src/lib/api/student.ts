import { apiDownload, apiRequest, type RequestOptions } from './client'

export type StudentSourceView = {
  segmentId: string
  lesson: { id: string; title: string }
  material: { id: string; name: string }
  version: { id: string; number: number }
  position: { type: string; index: number; label: string }
  content: string
}

async function requestStudent<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const response = await apiRequest<T>(path, options)
  return response.data
}

export const studentApi = {
  source: (segmentId: string) => requestStudent<StudentSourceView>(`/student/sources/${encodeURIComponent(segmentId)}`),
  downloadSource: (segmentId: string) => apiDownload(`/student/sources/${encodeURIComponent(segmentId)}/download`),
  workspace: () => requestStudent<StudentWorkspace>('/student/workspace'),
  lesson: (id: string) => requestStudent<StudentLesson>(`/student/lessons/${encodeURIComponent(id)}`),
  downloadMaterial: (lessonId: string, materialId: string) => apiDownload(`/student/lessons/${encodeURIComponent(lessonId)}/materials/${encodeURIComponent(materialId)}/download`),
  summarizeLesson: (id: string) => requestStudent<StudentLessonSummary>(`/student/lessons/${encodeURIComponent(id)}/summary`, { method: 'POST' }),
  activities: () => requestStudent<StudentActivity[]>('/student/activities'),
  results: () => requestStudent<StudentResults>('/student/results'),
  profile: () => requestStudent<StudentProfile>('/student/profile'),
  calendar: () => requestStudent<StudentCalendar>('/student/calendar'),
  notifications: (before?: string) => requestStudent<StudentNotifications>(`/student/notifications${before ? `?before=${encodeURIComponent(before)}` : ''}`),
  chat: (limit = 50, before?: string) => {
    const query = new URLSearchParams({ limit: String(limit) })
    if (before) query.set('before', before)
    return requestStudent<StudentChatTimeline>(`/student/chat?${query.toString()}`)
  },
  sendGlobalChatTurn: (question: string, classroomSubjectId: string) => requestStudent<StudentChatTurnResult>('/student/chat/turns', {
    method: 'POST', body: { question, classroomSubjectId },
  }),
  createPracticeSession: (input: { classroomSubjectId: string; lessonIds: string[]; exerciseType: 'QUIZ' | 'WRITTEN'; difficulty: 'BASIC' | 'INTERMEDIATE' | 'ADVANCED'; questionCount: number }) => requestStudent<StudentPracticeSession>('/student/practice-sessions', {
    method: 'POST', body: input,
  }),
  submitPracticeSession: (sessionId: string, answers: Array<{ questionId: string; answer: string }>) => requestStudent<{ id: string; status: string; totalScore: number | string | null; answers: number }>(`/student/practice-sessions/${encodeURIComponent(sessionId)}/submissions`, {
    method: 'POST', body: { answers },
  }),
  practiceHistory: (input: StudentPracticeHistoryQuery) => {
    const params = new URLSearchParams({ scope: input.scope })
    if (input.subjectId) params.set('subjectId', input.subjectId)
    if (input.exerciseType) params.set('exerciseType', input.exerciseType)
    if (input.before) params.set('before', input.before)
    return requestStudent<StudentPracticeHistoryPage>(`/student/practice-sessions?${params}`)
  },
  practiceSession: (sessionId: string) => requestStudent<StudentPracticeSessionView>(`/student/practice-sessions/${encodeURIComponent(sessionId)}`),
  retryPracticeGrading: (sessionId: string) => requestStudent<{ id: string; status: 'PENDING' }>(`/student/practice-sessions/${encodeURIComponent(sessionId)}/grading/retry`, {
    method: 'POST',
  }),
  submitExercise: (activityId: string, answers: Array<{ questionId: string; answer: string }>) => requestStudent<{ id: string; submittedAt: string; gradingStatus: string; totalScore: number | null; message: string }>(`/student/activities/${encodeURIComponent(activityId)}/submissions`, {
    method: 'POST', body: { answers },
  }),
  saveNotebookImages: async (activityId: string, files: File[], mode: 'append' | 'replace') => {
    const body = new FormData()
    body.set('mode', mode)
    files.forEach((file) => body.append('images', file))
    return requestStudent<{ id: string; status: string; submittedAt: string; updatedAt: string; files: Array<{ id: string; mimeType: string; order: number }> }>(`/student/activities/${encodeURIComponent(activityId)}/notebook-submissions`, { method: 'POST', body })
  },
  deleteNotebookSubmission: (id: string) => requestStudent<{ success: boolean }>(`/student/notebook-submissions/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  markNotificationRead: (id: string, read: boolean) => requestStudent<{ id: string; read: boolean }>(`/student/notifications/${encodeURIComponent(id)}/read`, {
    method: 'PATCH', body: { read },
  }),
}

export type StudentWorkspace = {
  student: { id: string; username: string; name: string }
  current: StudentMembership | null
  history: StudentMembership[]
}

export type StudentMembership = {
  enrollmentId: string
  joinedAt: string
  leftAt: string | null
  classroom: { id: string; name: string; gradeLevel: number; academicYear: string; status: 'ACTIVE' | 'ARCHIVED' }
  subjects: StudentSubject[]
}

export type StudentSubject = {
  id: string
  subjectId: string
  name: string
  teacher: { id: string; name: string } | null
  lessons: StudentLesson[]
}

export type StudentLesson = {
  id: string
  title: string
  publishedAt: string | null
  subject?: { id: string; name: string }
  classroom?: { id: string; name: string; academicYear: string; status: string }
  materials: Array<{
    id: string
    name: string
    versions: Array<{
      id: string
      number: number
      processingStatus: string
      publishedAt: string | null
      sources: Array<{ id: string; content: string; position: string }>
    }>
  }>
}

export type StudentLessonSummary = {
  summary: string
  sources: Array<{ segmentId: string; materialName: string; position: string; excerpt: string }>
}

export type StudentActivity = {
  id: string
  classroom_subject_id: string
  title: string
  kind: 'EXERCISE' | 'NOTEBOOK_CHECK'
  status: 'DRAFT' | 'PUBLISHED' | 'CLOSED'
  published_at: string | null
  closes_at: string | null
  exercise?: {
    exercise_type: 'QUIZ' | 'WRITTEN'
    questions: Array<{ id: string; prompt: string; options: unknown; max_points: number | string; explanation: string; lesson_id: string; lesson: { id: string; title: string }; citations: Array<{ segment: { id: string; position_label: string } }> }>
    submissions: Array<{ id: string; grading_status: string; submitted_at: string; answers: Array<{ question_id: string; answer: string; earned_points: number | string | null; explanation: string | null }> }>
  } | null
  notebookCheck?: { criteria: Array<{ id: string; content: string }>; periods: Array<{ id: string; period_no: number; due_at: string; closed_at: string | null; submissions: Array<{ id: string; status: string; processing_status?: string; updated_at?: string; submitted_at: string; files: Array<{ id: string; mime_type: string; byte_size: number | string; sort_order: number }>; assessment: { reviewed_at: string; evaluator: { full_name: string } | null; results: Array<{ evidence?: string | null; criterion: { content: string }; status: string; note: string | null }> } | null }> }> } | null
  classroomSubject: { classroom: { id: string; name: string }; subject: { id: string; name: string } }
}
export type StudentCitation = { excerpt: string | null; segment: { id: string; position_label: string; materialVersion: { file_name?: string | null; version_no: number; material: { file_name: string; lesson_id: string } } } }
export type StudentResults = {
  exercises: Array<{
    id: string; submitted_at: string; grading_status: string; total_score: number | string | null
    activity: { activity: { title: string; classroomSubject: { classroom: { id: string; name: string }; subject: { id: string; name: string } } } }
    answers: Array<{
      question_id: string; answer: string; earned_points: number | string | null; explanation: string | null
      question: { id: string; prompt: string; max_points: number | string; lesson: { id: string; title: string }; citations: StudentCitation[] }
      citations: StudentCitation[]
    }>
    scoreResults: Array<{ earned_points: number | string; max_points: number | string; lesson: { id: string; title: string } }>
  }>
  notebooks: Array<{
    id: string; submitted_at: string; processing_status?: string; status?: string
    period: { id: string; period_no: number; activity: { activity_id: string; activity: { title: string; classroom_subject_id: string; classroomSubject: { classroom: { id: string; name: string }; subject: { id: string; name: string } } }; criteria: Array<{ id: string; content: string }> } }
    assessment: { reviewed_at: string; teacher_comment: string | null; evaluator: { full_name: string } | null; results: Array<{ evidence?: string | null; status: string; note: string | null; criterion: { id: string; content: string } }> } | null
  }>
}
export type StudentProfile = {
  points: Array<{
    id: string; self_practice_session_id?: string | null; exercise_submission_id?: string | null; classroom_subject_id: string; lesson_id: string; stream: 'ASSIGNED' | 'SELF_PRACTICE'; earned_points: number | string; max_points: number | string; occurred_at: string
    lesson: { id: string; title: string }
    exerciseSubmission?: { activity: { exercise_type: 'QUIZ' | 'WRITTEN'; activity: { title: string } } } | null
    practiceSession?: { exercise_type: 'QUIZ' | 'WRITTEN' } | null
    classroomSubject: { id: string; classroom_id: string; classroom: { id: string; name: string }; subject: { id: string; name: string } }
  }>
  progress: Array<{ lesson_id: string; stream: 'ASSIGNED' | 'SELF_PRACTICE'; has_difficulty: boolean; lesson: { id: string; title: string; classroom_subject_id: string } }>
}
export type StudentCalendar = {
  events: Array<{
    id: string; classroom_subject_id: string; title: string; details: string; event_type: string; starts_at: string; published_at: string | null; lesson_id: string | null; activity_id: string | null
    classroomSubject: { id: string; classroom: { id: string; name: string }; subject: { id: string; name: string } }
    lesson: { id: string; title: string } | null
    activity: { id: string; title: string; kind: string } | null
    notifications: Array<{ id: string; read_at: string | null }>
  }>
  notifications: Array<{
    id: string; title: string; body: string; created_at: string; read_at: string | null
    scheduleEvent: (StudentCalendar['events'][number] & { classroomSubject: StudentCalendar['events'][number]['classroomSubject'] }) | null
    activity: { id: string; title: string; classroomSubject: { classroom: { id: string; name: string }; subject: { id: string; name: string } } } | null
  }>
}
export type StudentNotifications = {
  items: Array<{
    id: string; title: string; body: string; createdAt: string; readAt: string | null; relatedPath: string | null
  }>
  unreadCount: number
  hasMore: boolean
  nextCursor: string | null
}
export type StudentChatSubject = {
  id: string
  name: string
  classroomId: string
  classroomName: string
}
export type StudentChatCitation = { segmentId: string; excerpt: string; label: string }
export type StudentChatMessage = {
  id: string
  conversationId: string | null
  role: 'USER' | 'ASSISTANT'
  content: string
  status: string | null
  classroomSubjectId: string | null
  createdAt: string
  citations: StudentChatCitation[]
}
export type StudentChatTimeline = {
  messages: StudentChatMessage[]
  subjects: StudentChatSubject[]
  readOnly: boolean
  hasMore: boolean
  nextCursor: string | null
}
export type StudentChatTurnResult = {
  id: string
  status: string
  createdAt: string
  completedAt?: string
  message: string
  citations: Array<{ segmentId: string; excerpt: string; label?: string }>
}
export type StudentPracticeSession = {
  id: string; status: string; started_at: string; exercise_type: 'QUIZ' | 'WRITTEN'; difficulty: string; question_count: number
  questions: Array<{ id: string; prompt: string; options: unknown; max_points: number | string; lesson_id: string; lesson: { id: string; title: string }; citations: Array<{ segment: { id: string; position_label: string } }> }>
}

export type StudentPracticeSessionStatus = 'PENDING' | 'PROCESSING' | 'GRADED' | 'FAILED'

export type StudentPracticeAnswerResult = {
  correctAnswer?: string | null
  id: string
  prompt: string
  options: unknown
  lesson: { id: string; title: string }
  maxPoints: number
  answer: string | null
  earnedPoints: number | null
  feedback: string | null
  gradingStatus: StudentPracticeSessionStatus
  citations: Array<{ segmentId: string; excerpt: string | null; position: string }>
}

export type StudentPracticeSessionView = {
  classroomSubjectId?: string
  subjectName?: string
  classroom?: { id: string; name: string; academicYear: string }
  canRetry?: boolean
  maxPoints?: number
  id: string
  status: StudentPracticeSessionStatus
  exerciseType: 'QUIZ' | 'WRITTEN'
  difficulty: string
  questionCount: number
  submittedAt: string | null
  completedAt: string | null
  totalScore: number | null
  questions: StudentPracticeAnswerResult[]
}

export type StudentPracticeHistoryQuery = {
  scope: 'current' | 'history'
  subjectId?: string
  exerciseType?: 'QUIZ' | 'WRITTEN'
  before?: string
}

export type StudentPracticeHistoryItem = {
  id: string
  classroomSubjectId: string
  subjectName: string
  classroom: { id: string; name: string; academicYear: string }
  exerciseType: 'QUIZ' | 'WRITTEN'
  difficulty: string
  questionCount: number
  status: StudentPracticeSessionStatus
  submittedAt: string
  completedAt: string | null
  totalScore: number | null
  maxPoints: number
  lessons: Array<{ id: string; title: string }>
}
export type StudentPracticeHistoryPage = { items: StudentPracticeHistoryItem[]; nextCursor: string | null }
