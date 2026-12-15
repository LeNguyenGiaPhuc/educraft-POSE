let lockCount = 0
let originalOverflow = ''

// Overlapping dialogs must restore the page only after the last lock releases.
export function lockBodyScroll() {
  if (lockCount === 0) originalOverflow = document.body.style.overflow
  lockCount += 1
  document.body.style.overflow = 'hidden'
  let released = false

  return () => {
    if (released) return
    released = true
    lockCount -= 1
    if (lockCount === 0) document.body.style.overflow = originalOverflow
  }
}
