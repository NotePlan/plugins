// @flow
//--------------------------------------------------------------------------
// Handles the single-key shortcuts for the main Dashboard window, and keeps track of the selected item.
// Where possible a shortcut clicks the control that is already there, so that it does just what the mouse does.
// The selected row is marked with 'aria-current', which React doesn't set on these rows, so won't remove.
// Last updated 2026-12-30 for v2.9.0 by @jgclark with Claude
//--------------------------------------------------------------------------

import { useEffect, useRef } from 'react'
import type { MessageDataObject, TSection, TSectionItem } from '../../types.js'
import { getItemKey, getMoveToDayMessage, getShortcutAction, type TShortcutAction } from '../components/keyboardShortcuts.js'
import { DASHBOARD_BUSY_TOAST } from '../components/taskDialogHelpers.js'
import { logDebug, logWarn } from '@helpers/dev'
import { showMessageYesNoCancel } from '@helpers/react/userInput'

const ROW_SELECTOR = '.dashboard-sections [data-item-key]'
const GRID_SELECTOR = '.sectionItemsGrid'
/** Anything that takes over the keyboard while it is showing */
const OPEN_OVERLAY_SELECTOR = '.modal-backdrop, dialog, .settings-dialog, .dropdown-content.show, .dropdown-select-dropdiv, .search-panel-container.open, .perspectives-table'
/** Space presses these, if they have the focus */
const PRESSABLE_SELECTOR = 'button, a[href], summary, [role="button"], input'

const HEADER_CONTROLS: { [TShortcutAction]: string } = {
  refresh: '.header .refreshButton',
  search: '#searchPanelButton button',
  add: '.header .add-to-any-note-button',
  filterMenu: '.header .dropdown.filter > i',
  perspectiveMenu: '.header .perspective-selector .dropdown-select-wrapper',
  settings: '.header .openSettingsButton',
}

type TModifiers = $ReadOnly<{ metaKey?: boolean, ctrlKey?: boolean, altKey?: boolean }>

type TSelection = {
  row: HTMLElement,
  key: string,
  gridID: string,
  /** Position in its section, and in the whole window */
  indexInGrid: number,
  index: number,
}

type Props = {
  sections: Array<TSection>,
  rescheduleNotMove: boolean,
  sendActionToPlugin: (command: string, dataToSend: any, details?: string, updateGlobalData?: boolean) => boolean,
  dispatch: (command: string, dataToSend: any, message?: string) => void,
  onShowHelp: () => void,
}

const isFadingOut = (row: HTMLElement): boolean => row.classList.contains('fadeOutAndHide')
const getAllRows = (): Array<HTMLElement> => (Array.from(document.querySelectorAll(ROW_SELECTOR)): any)
const getRows = (): Array<HTMLElement> => getAllRows().filter((row: HTMLElement) => !isFadingOut(row))
const getGridID = (row: HTMLElement): string => row.closest(GRID_SELECTOR)?.id ?? ''

function isTypingIn(target: any): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') return true
  // The Perspective menu is a read-only input, and keeps the focus after it closes
  return target instanceof HTMLInputElement && !target.readOnly
}

function click(element: ?Element, modifiers: TModifiers = {}): boolean {
  if (!element) return false
  // Edit dialogs open near the click
  const rect = element.getBoundingClientRect()
  element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2, ...modifiers }))
  return true
}

export function useKeyboardShortcuts(props: Props): void {
  // The listeners are added once, so read the latest props from here
  const propsRef = useRef<Props>(props)
  propsRef.current = props

  useEffect(() => {
    let selection: ?TSelection = null

    const select = (row: ?HTMLElement, scroll: boolean = true) => {
      if (selection && selection.row !== row) selection.row.removeAttribute('aria-current')
      if (!row) {
        selection = null
        return
      }
      const rows = getRows()
      const gridID = getGridID(row)
      selection = {
        row,
        key: row.dataset.itemKey ?? '',
        gridID,
        indexInGrid: rows.filter((r) => getGridID(r) === gridID).indexOf(row),
        index: rows.indexOf(row),
      }
      row.setAttribute('aria-current', 'true')
      if (scroll) row.scrollIntoView({ block: 'nearest' })
    }

    /** After sections change: find the selected item's new row, or if it has gone, the row now in its place */
    const restoreSelection = () => {
      if (!selection) return
      const { row, key, gridID, indexInGrid, index } = selection
      if (row.isConnected && row.dataset.itemKey === key) {
        if (!isFadingOut(row)) select(row, false) // its position may have changed
        return
      }
      const rows = getRows()
      const gridRows = rows.filter((r) => getGridID(r) === gridID)
      const sameItemRows = gridRows.filter((r) => r.dataset.itemKey === key)
      // The same text can be in a section twice, so take the nearest
      sameItemRows.sort((a, b) => Math.abs(gridRows.indexOf(a) - indexInGrid) - Math.abs(gridRows.indexOf(b) - indexInGrid))
      select(sameItemRows[0] ?? gridRows[Math.min(indexInGrid, gridRows.length - 1)] ?? rows[Math.min(index, rows.length - 1)], false)
    }

    const moveSelection = (step: 1 | -1) => {
      const rows = getRows()
      if (!selection) {
        select(step === 1 ? rows[0] : rows[rows.length - 1])
        return
      }
      const next = rows[rows.indexOf(selection.row) + step]
      if (next) select(next)
    }

    const moveSelectionToSection = (step: 1 | -1) => {
      const rows = getRows()
      if (!selection) {
        select(rows[0])
        return
      }
      const { row: selectedRow, gridID } = selection
      // First row of each section
      const firstRows = rows.filter((row, i) => i === 0 || getGridID(row) !== getGridID(rows[i - 1]))
      const current = firstRows.findIndex((row) => getGridID(row) === gridID)
      // Going up from part way down a section goes to its start first
      const target = step === -1 && firstRows[current] !== selectedRow ? current : current + step
      if (firstRows[target]) select(firstRows[target])
    }

    /** Move on from a row that is about to go */
    const selectNeighbour = (row: HTMLElement) => {
      const allRows = getAllRows()
      const position = allRows.indexOf(row)
      const usable = (r: HTMLElement) => r !== row && !isFadingOut(r)
      const gridID = getGridID(row)
      const inSameSection = (r: HTMLElement) => usable(r) && getGridID(r) === gridID
      const after = allRows.slice(position + 1)
      const before = allRows.slice(0, position).reverse()
      select(after.find(inSameSection) ?? before.find(inSameSection) ?? after.find(usable) ?? before.find(usable))
    }

    const findItem = (row: HTMLElement): ?{ item: TSectionItem, section: TSection } => {
      const gridID = getGridID(row)
      const section = propsRef.current.sections.find((s) => `${s.ID}-Section` === gridID)
      const item = section?.sectionItems.find((i) => i.ID === row.id && getItemKey(i) === row.dataset.itemKey)
      return section && item ? { item, section } : null
    }

    const showBusyToast = () => propsRef.current.dispatch('SHOW_TOAST', DASHBOARD_BUSY_TOAST)

    /** Click the row's circle or square. If the plugin accepts that, the row starts to fade out. */
    const clickStatusIcon = (row: HTMLElement, modifiers: TModifiers = {}) => {
      click(row.querySelector('.itemIcon > i'), modifiers)
      if (isFadingOut(row)) {
        selectNeighbour(row)
      } else {
        showBusyToast()
      }
    }

    /** Leave the row selected, as the plugin asks first. If the task is deleted, restoreSelection() moves on from it. */
    const deleteTask = (item: TSectionItem) => {
      if (!propsRef.current.sendActionToPlugin('deleteItem', { actionType: 'deleteItem', item }, `Keyboard shortcut to delete item`, true)) showBusyToast()
    }

    const deleteReminder = async (row: HTMLElement, item: TSectionItem) => {
      // The plugin asks before deleting a task, but not a reminder
      const gridID = getGridID(row)
      const key = row.dataset.itemKey
      const answer = await showMessageYesNoCancel(`Delete the reminder "${item.reminder?.title ?? ''}"?`, ['Cancel', 'Delete'], 'Delete Reminder')
      if (answer !== 'Delete') return
      // A refresh may have replaced the row while the question was showing
      const currentRow = getRows().find((r) => r.dataset.itemKey === key && getGridID(r) === gridID)
      if (currentRow) {
        clickStatusIcon(currentRow, { ctrlKey: true })
      } else {
        logWarn('useKeyboardShortcuts', `Reminder is no longer shown, so not deleting it`)
      }
    }

    const moveToDay = (row: HTMLElement, item: TSectionItem, section: TSection, day: 'today' | 'tomorrow') => {
      const { rescheduleNotMove, sendActionToPlugin } = propsRef.current
      const message: ?MessageDataObject = getMoveToDayMessage(item, section, day, rescheduleNotMove)
      if (!message) return
      if (sendActionToPlugin(message.actionType, message, `Keyboard shortcut to move item to ${day}`, true)) {
        selectNeighbour(row)
      } else {
        showBusyToast()
      }
    }

    const actOnSelectedItem = (action: TShortcutAction, row: HTMLElement) => {
      const found = findItem(row)
      if (!found) {
        logWarn('useKeyboardShortcuts', `Can't find item for selected row ${row.id}`)
        return
      }
      const { item, section } = found
      const { itemType } = item
      const isTask = itemType === 'open' || itemType === 'checklist'
      const isReminder = itemType === 'reminder'
      logDebug('useKeyboardShortcuts', `${action} on ${itemType} ${item.ID}`)

      switch (action) {
        case 'complete':
          if (isTask || isReminder) clickStatusIcon(row)
          break
        case 'cancel':
          // Not reminders: they can't be cancelled, and ⌘-click deletes them
          if (isTask) clickStatusIcon(row, { metaKey: true })
          break
        case 'delete':
          if (isTask) deleteTask(item)
          if (isReminder) deleteReminder(row, item)
          break
        case 'edit':
          click(row.querySelector('.dialogTriggerIcon > i'))
          break
        case 'editWithCalendar':
          click(row.querySelector('.dialogTriggerIcon > i'), { metaKey: true })
          break
        case 'open':
        case 'openInSplit':
          click(row.querySelector(itemType === 'project' ? 'a.noteTitle' : 'a.content'), { altKey: action === 'openInSplit' })
          break
        case 'moveToToday':
          moveToDay(row, item, section, 'today')
          break
        case 'moveToTomorrow':
          moveToDay(row, item, section, 'tomorrow')
          break
        default:
          break
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return
      const action = getShortcutAction(event)
      if (!action) return
      const target: any = event.target
      if (isTypingIn(target) || document.querySelector(OPEN_OVERLAY_SELECTOR)) return
      if (event.key === ' ' && target instanceof Element && target.closest(PRESSABLE_SELECTOR)) return

      const isNavigation = ['nextItem', 'previousItem', 'nextSection', 'previousSection'].includes(action)
      if (isNavigation) {
        event.preventDefault() // don't scroll as well
        // Leave any button reached with Tab, so that Space acts on the selected item, not the button
        if (target instanceof HTMLElement && target.matches(PRESSABLE_SELECTOR)) target.blur()
        if (action === 'nextItem' || action === 'previousItem') {
          moveSelection(action === 'nextItem' ? 1 : -1)
        } else {
          moveSelectionToSection(action === 'nextSection' ? 1 : -1)
        }
        return
      }

      const headerControl = HEADER_CONTROLS[action]
      if (!headerControl && action !== 'showHelp' && !selection) return // nothing selected to act on
      event.preventDefault()
      if (event.repeat) return // holding a key down must not complete one item after another

      if (headerControl) {
        if (!click(document.querySelector(headerControl))) logDebug('useKeyboardShortcuts', `No control showing for '${action}'`)
      } else if (action === 'showHelp') {
        propsRef.current.onShowHelp()
      } else if (action === 'clearSelection') {
        select(null)
      } else if (selection) {
        actOnSelectedItem(action, selection.row)
      }
    }

    // Capture phase, so that the Escape which closes a dialog is seen while that dialog is still open
    window.addEventListener('keydown', handleKeyDown, true)
    const observer = new MutationObserver(restoreSelection)
    const sectionsElement = document.querySelector('.dashboard-sections')
    if (sectionsElement) observer.observe(sectionsElement, { childList: true, subtree: true })

    return () => {
      window.removeEventListener('keydown', handleKeyDown, true)
      observer.disconnect()
      select(null)
    }
  }, [])
}
