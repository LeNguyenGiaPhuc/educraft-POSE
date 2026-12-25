import type { StudentResults } from '../../../lib/api/student'

export function notebookRefreshDelay(data: StudentResults) {
  if (data.notebooks.some(item => !item.assessment && (item.processing_status === 'PENDING' || item.processing_status === 'PROCESSING'))) return 2000
  return data.notebooks.some(item => item.status === 'CURRENT' || (!item.assessment && item.processing_status === 'FAILED')) ? 8000 : null
}
