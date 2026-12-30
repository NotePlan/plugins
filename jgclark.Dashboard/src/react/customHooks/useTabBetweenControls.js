// @flow
//--------------------------------------------------------------------------
// Makes Tab and Shift-Tab move only between buttons and inputs, skipping links, borderless icon buttons and the window itself.
// It also means Tab reaches buttons whatever the macOS 'Keyboard navigation' setting is.
// Last updated 2026-12-30 for v2.9.0 by @jgclark with Claude
//--------------------------------------------------------------------------

import { useEffect } from 'react'

const CONTROL_SELECTOR = 'button, input:not([type="hidden"]), select, textarea, summary, [contenteditable="true"]'
/** Icon-only buttons drawn without a border. (Named here, not found from their style, as the buttons in a joined-up group have no border of their own.) */
const BORDERLESS_SELECTOR = '.BorderlessButton, .closeButton, .skip-button'
/** While one of these is showing, stay inside it. The last one showing is on top. */
const CONTAINER_SELECTOR = '.modal-backdrop, dialog, .dropdown-content.show'

function isShowing(element: HTMLElement): boolean {
  // Closed menus are hidden with 'visibility', so still have a size
  return element.getClientRects().length > 0 && window.getComputedStyle(element).visibility !== 'hidden'
}

function getShowing(parent: Document | HTMLElement, selector: string): Array<HTMLElement> {
  const elements: Array<HTMLElement> = (Array.from(parent.querySelectorAll(selector)): any)
  return elements.filter(isShowing)
}

function getControls(parent: Document | HTMLElement): Array<HTMLElement> {
  return getShowing(parent, CONTROL_SELECTOR).filter((el) => !el.matches(BORDERLESS_SELECTOR) && !el.matches(':disabled') && el.tabIndex >= 0)
}

/**
 * Find the control that Tab or Shift-Tab should go to, wrapping round at the ends.
 * @param {boolean} backwards
 * @returns {?HTMLElement}
 */
function findNextControl(backwards: boolean): ?HTMLElement {
  const containers = getShowing(document, CONTAINER_SELECTOR)
  const controls = getControls(containers[containers.length - 1] ?? document)
  if (backwards) controls.reverse()

  // If no control has the focus, start from the item selected with the keyboard, if any
  const focused = document.activeElement
  const start = focused?.matches(CONTROL_SELECTOR) ? focused : document.querySelector('.dashboard-sections [aria-current="true"]') ?? focused
  const wantedPosition = backwards ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING
  return controls.find((control) => start && (start.compareDocumentPosition(control) & wantedPosition) !== 0) ?? controls[0]
}

export function useTabBetweenControls(): void {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || event.metaKey || event.ctrlKey || event.altKey) return
      // Something else has used it, e.g. to indent lines in the child lines editor
      if (event.defaultPrevented || event.isComposing) return
      const control = findNextControl(event.shiftKey)
      if (!control) return
      event.preventDefault()
      control.focus()
      // Select the text, as Tab normally does
      if (control instanceof HTMLInputElement && !control.readOnly) control.select()
    }

    // Not the capture phase, so that components which use Tab themselves see it first
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])
}
