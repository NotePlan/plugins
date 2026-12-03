// @flow
//--------------------------------------------------------------------------
// Shared Interactive Processing helpers for task, reminder, and project dialogs.
// Last updated 2026-12-02 for v2.7.0 by @dwertheimer & @Claude (withUpdatedItemContent)
//--------------------------------------------------------------------------

import type { TItemToProcess, TSectionItem } from '../../types'

// Alias of TItemToProcess so IP helpers stay aligned with TInteractiveProcessing.visibleItems.
export type TIPVisibleItem = TItemToProcess

export type TInteractiveProcessingState = {
  sectionName?: string,
  currentIPIndex: number,
  totalTasks: number,
  visibleItems: Array<TIPVisibleItem>,
  clickPosition?: { clientX: number, clientY: number },
}

/**
 * Whether Dialog.jsx should use the task/reminder slot (vs project dialog).
 * Reminders keep isTask true and are routed by itemType; projects need isTask false.
 * @param {?TIPVisibleItem | TSectionItem} item
 * @returns {boolean}
 */
export function isTaskDialogItem(item: ?TIPVisibleItem | TSectionItem): boolean {
  return item?.itemType !== 'project'
}

/**
 * Next unprocessed index in the IP list (forward by default), or -1 if none remain.
 * @param {?Array<TIPVisibleItem>} visibleItems
 * @param {number} currentIPIndex
 * @param {boolean} goBackwards
 * @returns {number}
 */
export function getNextIPIndex(visibleItems: ?Array<TIPVisibleItem>, currentIPIndex: number, goBackwards: boolean = false): number {
  if (!visibleItems || typeof currentIPIndex !== 'number') return -1

  const increment = goBackwards ? -1 : 1
  for (let i = currentIPIndex + increment; i >= 0 && i < visibleItems.length; i += increment) {
    if (!visibleItems[i].processed) {
      return i
    }
  }
  return -1
}

/**
 * Mark the current IP item processed (unless skipped). Optionally mark following task children.
 * Mutates visibleItems in place (same pattern as the original DialogForTaskItems IP code).
 * @param {Array<TIPVisibleItem>} visibleItems
 * @param {number} currentIPIndex
 * @param {boolean} skippedItem
 * @param {boolean} markTaskChildren - when true, mark following rows whose shown parent chain includes the current item
 * @returns {void}
 */
export function markCurrentIPItemProcessed(
  visibleItems: Array<TIPVisibleItem>,
  currentIPIndex: number,
  skippedItem: boolean = false,
  markTaskChildren: boolean = true,
): void {
  if (!skippedItem) visibleItems[currentIPIndex].processed = true

  if (!skippedItem && markTaskChildren) {
    const parentByID: Map<string, string> = new Map()
    for (const item of visibleItems) {
      if (item?.ID) parentByID.set(item.ID, item.parentID || '')
    }
    const ancestorID = visibleItems[currentIPIndex]?.ID
    if (!ancestorID) return
    for (let i = currentIPIndex + 1; i < visibleItems.length; i++) {
      if (isShownDescendant(visibleItems[i], ancestorID, parentByID)) {
        visibleItems[i].processed = true
      } else {
        break
      }
    }
  }
}

/**
 * True when item's parentID chain reaches ancestorID through rows in this IP list.
 * An orphan child (parent not in the list) is not a descendant of the current row.
 * @param {TIPVisibleItem} item
 * @param {string} ancestorID
 * @param {Map<string, string>} parentByID
 * @returns {boolean}
 */
function isShownDescendant(item: TIPVisibleItem, ancestorID: string, parentByID: Map<string, string>): boolean {
  let parentID = item?.parentID || ''
  const seen: Set<string> = new Set()
  while (parentID && !seen.has(parentID)) {
    if (parentID === ancestorID) return true
    seen.add(parentID)
    if (!parentByID.has(parentID)) return false
    parentID = parentByID.get(parentID) || ''
  }
  return false
}

/**
 * Whether any earlier IP item was skipped (for showing the back-skip control).
 * @param {?Array<TIPVisibleItem>} visibleItems
 * @param {number} currentIPIndex
 * @returns {boolean}
 */
export function ipItemsHaveBeenSkipped(visibleItems: ?Array<TIPVisibleItem>, currentIPIndex: number): boolean {
  if (!visibleItems || typeof currentIPIndex !== 'number') return false
  return Boolean(visibleItems.find((item, i) => i < currentIPIndex && item.processed === false))
}

/**
 * Whether the IP back-navigate control should show (from the second item onward).
 * @param {number | void} currentIPIndex
 * @returns {boolean}
 */
export function canNavigateBackInIP(currentIPIndex: number | void): boolean {
  return typeof currentIPIndex === 'number' && currentIPIndex > 0
}

/**
 * Move IP to the previous list index (re-show that item). Does not change processed flags.
 * @param {any} prevSettings
 * @returns {any}
 */
export function buildReactSettingsForIPBackNavigate(prevSettings: any): any {
  const interactiveProcessing = prevSettings?.interactiveProcessing
  if (!interactiveProcessing) return prevSettings

  const { visibleItems, currentIPIndex } = interactiveProcessing
  if (!visibleItems || typeof currentIPIndex !== 'number' || currentIPIndex <= 0) return prevSettings

  const newIPIndex = currentIPIndex - 1
  const nextItem = visibleItems[newIPIndex]
  return {
    ...prevSettings,
    interactiveProcessing: { ...interactiveProcessing, currentIPIndex: newIPIndex },
    dialogData: {
      ...prevSettings.dialogData,
      isOpen: true,
      isTask: isTaskDialogItem(nextItem),
      details: { ...prevSettings.dialogData.details, item: nextItem },
    },
    lastChange: `_Dashboard-handleIPBackNavigate to index ${String(newIPIndex)}`,
  }
}

/**
 * Build the next reactSettings patch after processing/skipping the current IP item.
 * @param {any} prevSettings - previous reactSettings
 * @param {{ skippedItem?: boolean, skipForward?: boolean, markTaskChildren?: boolean }} options
 * @returns {any} next reactSettings object
 */
export function buildReactSettingsAfterIPAdvance(
  prevSettings: any,
  options: { skippedItem?: boolean, skipForward?: boolean, markTaskChildren?: boolean } = {},
): any {
  const { skippedItem = false, skipForward = true, markTaskChildren = true } = options
  const interactiveProcessing = prevSettings?.interactiveProcessing
  if (!interactiveProcessing) return prevSettings

  const { visibleItems, currentIPIndex } = interactiveProcessing
  if (!visibleItems || typeof currentIPIndex !== 'number') return prevSettings

  markCurrentIPItemProcessed(visibleItems, currentIPIndex, skippedItem, markTaskChildren)
  const newIPIndex = getNextIPIndex(visibleItems, currentIPIndex, !skipForward)

  if (newIPIndex !== -1) {
    const nextItem = visibleItems[newIPIndex]
    return {
      ...prevSettings,
      interactiveProcessing: { ...interactiveProcessing, currentIPIndex: newIPIndex, visibleItems },
      dialogData: {
        ...prevSettings.dialogData,
        isOpen: true,
        // Project rows need isTask false; reminders keep true and Dialog.jsx routes by itemType
        isTask: isTaskDialogItem(nextItem),
        details: { ...prevSettings.dialogData.details, item: nextItem },
      },
      lastChange: `_Dashboard-handleIPItemProcessed more IP items to process`,
    }
  }

  return {
    ...prevSettings,
    interactiveProcessing: null,
    dialogData: {
      ...prevSettings.dialogData,
      isOpen: false,
      isTask: isTaskDialogItem(visibleItems[currentIPIndex]),
    },
    lastChange: `_Dashboard-handleIPItemProcessed no more IP items to process`,
  }
}

/**
 * After the task dialog saves new text for an item and stays open, put that text into the copies of the item that
 * React keeps: the open dialog's item and, in Interactive Processing, the matching visibleItems entry. Otherwise going
 * back to the item shows (and acts on) its old text. Returns new objects; prevSettings is not changed.
 * @param {any} prevSettings - reactSettings
 * @param {string} itemID
 * @param {string} newContent
 * @returns {any} updated reactSettings (or prevSettings unchanged if nothing matched)
 */
export function withUpdatedItemContent(prevSettings: any, itemID: string, newContent: string): any {
  if (!prevSettings || !itemID) return prevSettings
  const withContent = (item: any): any => (item?.ID === itemID && item.para ? { ...item, para: { ...item.para, content: newContent } } : item)
  let changed = false
  let next = prevSettings

  const dialogItem = prevSettings.dialogData?.details?.item
  const newDialogItem = withContent(dialogItem)
  if (newDialogItem !== dialogItem) {
    next = { ...next, dialogData: { ...next.dialogData, details: { ...next.dialogData.details, item: newDialogItem } } }
    changed = true
  }

  const ip = prevSettings.interactiveProcessing
  if (ip && Array.isArray(ip.visibleItems)) {
    const newVisibleItems = ip.visibleItems.map(withContent)
    if (newVisibleItems.some((item, i) => item !== ip.visibleItems[i])) {
      next = { ...next, interactiveProcessing: { ...ip, visibleItems: newVisibleItems } }
      changed = true
    }
  }
  return changed ? next : prevSettings
}
