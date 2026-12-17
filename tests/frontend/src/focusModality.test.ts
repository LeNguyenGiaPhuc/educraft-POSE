import { afterEach, expect, it, vi } from 'vitest'
import { setupFocusModality } from '../../../frontend/src/lib/focusModality'

afterEach(() => vi.unstubAllGlobals())

it('shows keyboard focus after navigation and removes it for pointer interaction', () => {
  const listeners = new Map<string, (event: { key?: string }) => void>()
  const document = {
    documentElement: { dataset: {} as Record<string, string> },
    addEventListener: (type: string, listener: (event: { key?: string }) => void) => listeners.set(type, listener),
    removeEventListener: (type: string) => listeners.delete(type),
    dispatchEvent: (event: Event & { key?: string }) => listeners.get(event.type)?.(event),
  }
  vi.stubGlobal('document', document)
  const dispose = setupFocusModality()
  const tab = Object.assign(new Event('keydown'), { key: 'Tab' })
  document.dispatchEvent(tab)
  expect(document.documentElement.dataset.keyboardFocus).toBe('true')
  document.dispatchEvent(new Event('pointerdown'))
  expect(document.documentElement.dataset.keyboardFocus).toBeUndefined()
  document.dispatchEvent(Object.assign(new Event('keydown'), { key: 'a' }))
  expect(document.documentElement.dataset.keyboardFocus).toBeUndefined()
  document.dispatchEvent(Object.assign(new Event('keydown'), { key: 'ArrowDown' }))
  expect(document.documentElement.dataset.keyboardFocus).toBe('true')
  dispose()
  document.dispatchEvent(tab)
  expect(document.documentElement.dataset.keyboardFocus).toBeUndefined()
})
