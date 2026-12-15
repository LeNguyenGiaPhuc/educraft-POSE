import { afterEach, describe, expect, it, vi } from 'vitest'
import { lockBodyScroll } from '../../../frontend/src/lib/bodyScrollLock'

afterEach(() => vi.unstubAllGlobals())

describe('dialog body scroll lock', () => {
  it.each([true, false])('restores overflow after overlapping locks close (first closes first: %s)', (firstClosesFirst) => {
    const body = { style: { overflow: 'auto' } }
    vi.stubGlobal('document', { body })
    const first = lockBodyScroll()
    const second = lockBodyScroll()
    const releaseFirst = firstClosesFirst ? first : second
    const releaseLast = firstClosesFirst ? second : first
    releaseFirst()
    expect(body.style.overflow).toBe('hidden')
    releaseLast()
    expect(body.style.overflow).toBe('auto')
    releaseFirst()
    expect(body.style.overflow).toBe('auto')
  })

  it('survives StrictMode setup/cleanup and preserves an empty initial overflow', () => {
    const body = { style: { overflow: '' } }
    vi.stubGlobal('document', { body })
    lockBodyScroll()()
    const release = lockBodyScroll()
    expect(body.style.overflow).toBe('hidden')
    release()
    expect(body.style.overflow).toBe('')
  })
})
