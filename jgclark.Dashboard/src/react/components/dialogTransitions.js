// @flow
//--------------------------------------------------------------------------
// Slide transitions for Dashboard dialogs: moving between Interactive Processing items,
// and handing the task or reminder dialog over to the Add dialog and back.
// Uses the Web Animations API, so they sit on top of the CSS zoom-in animation's held
// transform/opacity without fighting it. With Reduce Motion on, they are plain fades.
// Last updated: 2026-12-02 by @dwertheimer & @Claude
//--------------------------------------------------------------------------

const EXIT_MS = 150
const ENTER_MS = 200
const ENTER_OFFSET_PX = 40

export function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * Slide (or with Reduce Motion, fade) a dialog out to the left.
 * Holds the end state until the caller cancels the returned Animation.
 * @param {HTMLElement} dialog
 * @returns {any} the Animation, or null if the API isn't available
 */
export function playDialogExitAnimation(dialog: HTMLElement): any {
  if (typeof (dialog: any).animate !== 'function') return null
  const distance = Math.round(dialog.getBoundingClientRect().width * 0.6)
  const frames = prefersReducedMotion()
    ? [{ opacity: 1 }, { opacity: 0 }]
    : [
        { transform: 'translateX(0)', opacity: 1 },
        { transform: `translateX(-${distance}px)`, opacity: 0 },
      ]
  return (dialog: any).animate(frames, { duration: EXIT_MS, easing: 'ease-in', fill: 'forwards' })
}

/**
 * Slide (or with Reduce Motion, fade) a dialog into place.
 * @param {HTMLElement} dialog
 * @param {boolean} fromRight - true when moving forward (new content arrives from the right)
 */
export function playDialogEnterAnimation(dialog: HTMLElement, fromRight: boolean): void {
  if (typeof (dialog: any).animate !== 'function') return
  const offset = fromRight ? ENTER_OFFSET_PX : -ENTER_OFFSET_PX
  const frames = prefersReducedMotion()
    ? [{ opacity: 0 }, { opacity: 1 }]
    : [
        { transform: `translateX(${offset}px)`, opacity: 0 },
        { transform: 'translateX(0)', opacity: 1 },
      ]
  ;(dialog: any).animate(frames, { duration: ENTER_MS, easing: 'ease-out' })
}
