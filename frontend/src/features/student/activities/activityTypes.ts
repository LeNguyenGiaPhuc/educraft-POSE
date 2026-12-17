export type ExerciseQuestion = {
  id: string
  prompt: string
  options?: string[]
  lesson: string
}

export type AssignedExercise = {
  id: string
  classroomSubjectId: string
  title: string
  kind: 'QUIZ' | 'WRITTEN'
  state: 'OPEN' | 'CLOSED'
  dueAt: string
  submitted: boolean
  questions: ExerciseQuestion[]
  submittedAnswers?: Record<string, string>
  grading?: 'GRADED' | 'PENDING' | 'FAILED'
}
