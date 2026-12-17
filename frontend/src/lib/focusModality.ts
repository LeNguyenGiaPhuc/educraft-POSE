// Inputs match :focus-visible even after a mouse click. Track intentional
// keyboard navigation so their focus ring appears only when it is useful.
export function setupFocusModality() {
  function onPointerDown() {
    delete document.documentElement.dataset.keyboardFocus
  }
  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Tab' || event.key.startsWith('Arrow')) {
      document.documentElement.dataset.keyboardFocus = 'true'
    }
  }
  document.addEventListener('pointerdown', onPointerDown, true)
  document.addEventListener('keydown', onKeyDown, true)
  return () => {
    document.removeEventListener('pointerdown', onPointerDown, true)
    document.removeEventListener('keydown', onKeyDown, true)
    delete document.documentElement.dataset.keyboardFocus
  }
}
