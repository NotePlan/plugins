// @flow
// --------------------------------------------------------------------------
// Opens the single header add dialog from a section button.
// Last updated: 2026-12-02 by @dwertheimer & @Claude (onDone callback, anchor)
// --------------------------------------------------------------------------

import type { TSectionCode } from '../../../types'

export type TOpenAddDialogOptions = {
  itemKind: 'task' | 'checklist' | 'reminder',
  noteFilename?: string,
  defaultHeading?: string,
  sectionCodes?: Array<TSectionCode>,
  /** Called once when this add dialog closes: true if an item was submitted, false if cancelled */
  onDone?: (added: boolean) => void,
  /** Put the dialog's top-left corner here (viewport px) instead of under the header button, and slide it in from the right */
  anchor?: { top: number, left: number },
}

type Handler = (opts: TOpenAddDialogOptions) => void

let handler: ?Handler = null

/**
 * AddToAnyNote registers the live opener. Returns an unregister function.
 * @param {Handler} next
 * @returns {() => void}
 */
export function registerOpenAddDialog(next: Handler): () => void {
  handler = next
  return () => {
    if (handler === next) handler = null
  }
}

/** True once AddToAnyNote has mounted, so requestOpenAddDialog will open something. */
export function canOpenAddDialog(): boolean {
  return handler != null
}

/**
 * Ask the header dialog to open. No-op until AddToAnyNote has mounted.
 * @param {TOpenAddDialogOptions} opts
 * @returns {boolean} false if no add dialog is mounted to open (callers can fall back)
 */
export function requestOpenAddDialog(opts: TOpenAddDialogOptions): boolean {
  if (!handler) return false
  handler(opts)
  return true
}
