import { afterEach, describe, expect, it, vi } from 'vitest';
import { studentApi } from '../../../../../../frontend/src/lib/api/student';

describe('student practice grading API', () => {
  afterEach(() => vi.restoreAllMocks());

  it('reads a session through the owned status endpoint', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ data: { id: 'session-1', status: 'PENDING', questions: [] } }), { status: 200 }));
    await studentApi.practiceSession('session-1');
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/student/practice-sessions/session-1', expect.objectContaining({ credentials: 'include' }));
  });

  it('requeues a failed session with credentials', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ data: { id: 'session-1', status: 'PENDING' } }), { status: 200 }));
    await studentApi.retryPracticeGrading('session-1');
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/student/practice-sessions/session-1/grading/retry', expect.objectContaining({ method: 'POST', credentials: 'include' }));
  });
});
