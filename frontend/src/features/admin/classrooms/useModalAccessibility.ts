import { useEffect, useRef } from 'react'
import { lockBodyScroll } from '../../../lib/bodyScrollLock'

type ModalAccessibilityOptions = {
  isOpen: boolean
  canClose?: boolean
  restoreFocus?: boolean
  onClose: () => void
}

/**
 * Handles Escape key dismissal, body scroll locking, and focus restoration
 * so keyboard users return to the trigger element when a modal closes.
 */
export function useModalAccessibility({
  isOpen,
  canClose = true,
  restoreFocus = true,
  onClose,
}: ModalAccessibilityOptions) {
  const returnFocusRef = useRef<HTMLElement | null>(null)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (typeof document === 'undefined' || !isOpen) return

    const activeElement = document.activeElement
    if (activeElement instanceof HTMLElement) {
      returnFocusRef.current = activeElement
    }

    const releaseScroll = lockBodyScroll()

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && canClose) {
        onCloseRef.current()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      releaseScroll()

      if (restoreFocus && returnFocusRef.current?.isConnected) {
        const elementToFocus = returnFocusRef.current
        window.requestAnimationFrame(() => elementToFocus.focus())
      }
    }
  }, [isOpen, canClose, restoreFocus])
}
