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
