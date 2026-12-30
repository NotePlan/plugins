// @flow
//--------------------------------------------------------------------------
// Keyboard shortcuts for the main Dashboard window: which keys there are, and helpers to act on them.
// The key handler itself is in customHooks/useKeyboardShortcuts.js.
// Last updated 2026-12-30 for v2.9.0 by @jgclark with Claude
//--------------------------------------------------------------------------

import type { MessageDataObject, TSection, TSectionCode, TSectionCodeOrLogical, TSectionItem } from '../../types.js'
import { resolveSectionCodesToRefresh } from './dialogRefreshHelpers.js'

export type TShortcutAction =
  | 'nextItem'
  | 'previousItem'
  | 'nextSection'
  | 'previousSection'
  | 'clearSelection'
  | 'complete'
  | 'cancel'
  | 'delete'
  | 'edit'
  | 'editWithCalendar'
  | 'open'
  | 'openInSplit'
  | 'moveToToday'
  | 'moveToTomorrow'
  | 'refresh'
  | 'search'
  | 'add'
  | 'filterMenu'
  | 'perspectiveMenu'
  | 'settings'
  | 'showHelp'

type TShortcutHelpGroup = { title: string, shortcuts: Array<{ keys: Array<string>, description: string }> }

/** Shown in the help dialog. Keep in step with getShortcutAction(), useTabBetweenControls() and the README. */
export const SHORTCUT_HELP: Array<TShortcutHelpGroup> = [
  {
    title: 'Select an item',
    shortcuts: [
      { keys: ['↓', 'j'], description: 'Next item' },
      { keys: ['↑', 'k'], description: 'Previous item' },
      { keys: ['⇧↓'], description: 'Next section' },
      { keys: ['⇧↑'], description: 'Previous section' },
      { keys: ['Esc'], description: 'Clear the selection' },
    ],
  },
  {
    title: 'Selected item',
    shortcuts: [
      { keys: ['Space'], description: 'Complete' },
      { keys: ['x'], description: 'Cancel' },
      { keys: ['⌫'], description: 'Delete (asks first)' },
      { keys: ['e'], description: 'Edit' },
      { keys: ['c'], description: 'Edit, with the calendar showing' },
      { keys: ['o'], description: 'Open' },
      { keys: ['⌥o'], description: 'Open in Split View' },
      { keys: ['t'], description: 'Move or (re)schedule to today' },
      { keys: ['m'], description: 'Move or (re)schedule to tomorrow' },
    ],
  },
  {
    title: 'Dashboard',
    shortcuts: [
      { keys: ['r'], description: 'Refresh' },
      { keys: ['/', 's'], description: 'Search' },
      { keys: ['a'], description: 'Add an item' },
      { keys: ['f'], description: 'Filter menu' },
      { keys: ['p'], description: 'Perspective menu' },
      { keys: [','], description: 'Settings' },
      { keys: ['Tab', '⇧Tab'], description: 'Next / previous button or field' },
      { keys: ['?'], description: 'Show this list' },
    ],
  },
]

const ACTIONS_BY_KEY: Map<string, TShortcutAction> = new Map([
  ['j', 'nextItem'],
  ['k', 'previousItem'],
  [' ', 'complete'],
  ['x', 'cancel'],
  ['Backspace', 'delete'],
  ['e', 'edit'],
  ['c', 'editWithCalendar'],
  ['o', 'open'],
  ['t', 'moveToToday'],
  ['m', 'moveToTomorrow'],
  ['Escape', 'clearSelection'],
  ['r', 'refresh'],
  ['s', 'search'], // as well as '/', which is handled below
  ['a', 'add'],
  ['f', 'filterMenu'],
  ['p', 'perspectiveMenu'],
  [',', 'settings'],
])

interface TKeyDetails {
  +key: string;
  +code?: string;
  +metaKey?: boolean;
  +ctrlKey?: boolean;
  +altKey?: boolean;
  +shiftKey?: boolean;
}

/**
 * Which action, if any, a key press asks for.
 * @param {TKeyDetails} event - a KeyboardEvent
 * @returns {?TShortcutAction}
 */
export function getShortcutAction(event: TKeyDetails): ?TShortcutAction {
  const { key, code, metaKey, ctrlKey, altKey, shiftKey } = event
  if (metaKey || ctrlKey) return null
  // ⌥o types 'ø', so go by the physical key
  if (altKey) return code === 'KeyO' && !shiftKey ? 'openInSplit' : null
  if (key === 'ArrowDown') return shiftKey ? 'nextSection' : 'nextItem'
  if (key === 'ArrowUp') return shiftKey ? 'previousSection' : 'previousItem'
  // Some keyboard layouts need Shift for '/', so don't check it for these
  if (key === '?') return 'showHelp'
  if (key === '/') return 'search'
  if (shiftKey) return null
  // Lower case, in case Caps Lock is on
  const keyToUse = key.length === 1 ? key.toLowerCase() : key
  return ACTIONS_BY_KEY.get(keyToUse)
}

/**
 * What identifies this item's row after a refresh. (Item IDs won't do, as they are positions in the section.)
 * Only rows with this in their 'data-item-key' attribute can be selected.
 * @param {TSectionItem} item
 * @returns {string}
 */
export function getItemKey(item: TSectionItem): string {
  if (item.reminder) return `reminder:${item.reminder.id ?? item.reminder.title}`
  if (item.project) return `project:${item.project.filename}`
  return `para:${item.para?.filename ?? ''}|${item.para?.content ?? ''}`
}

/**
 * Work out what to send to the plugin to move or (re)schedule an item to today or tomorrow.
 * Sends the same as the 'today' and '+1d' buttons in the edit dialogs.
 * @param {TSectionItem} item
 * @param {TSection} section it is shown in
 * @param {'today' | 'tomorrow'} day
 * @param {boolean} rescheduleNotMove - the Dashboard setting
 * @returns {?MessageDataObject} null if this item can't be moved, or is already in that day's section
 */
export function getMoveToDayMessage(item: TSectionItem, section: TSection, day: 'today' | 'tomorrow', rescheduleNotMove: boolean): ?MessageDataObject {
  // Items in the Wins section keep the code of the section they came from
  const sectionCode: TSectionCode = item.sectionCode ?? section.sectionCode
  const destinationCode: TSectionCode = day === 'today' ? 'DT' : 'DO'
  if (sectionCode === destinationCode) return null
  const controlStr = day === 'today' ? 't' : '+1d'
  const codesToRefresh: Array<TSectionCodeOrLogical> = ['ITEM_ORIG_SECTION', destinationCode]

  if (item.itemType === 'reminder') {
    if (day === 'today') codesToRefresh.push('TB')
    return { actionType: 'rescheduleReminder', controlStr, item: { ...item, sectionCode }, sectionCodes: resolveSectionCodesToRefresh(codesToRefresh, sectionCode) }
  }
  if (item.itemType !== 'open' && item.itemType !== 'checklist') return null
  return {
    actionType: item.para?.noteType === 'Calendar' && !rescheduleNotMove ? 'moveFromCalToCal' : 'rescheduleItem',
    controlStr,
    item,
    sectionCodes: resolveSectionCodesToRefresh(codesToRefresh, sectionCode),
  }
}
