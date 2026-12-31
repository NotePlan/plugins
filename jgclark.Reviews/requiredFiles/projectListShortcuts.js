/* global onClickProjectListItem */
//--------------------------------------------------------------------------------------
// Single-key shortcuts for the Rich project list window, and Tab / Shift-Tab between its buttons.
// Follows Dashboard's useKeyboardShortcuts.js and useTabBetweenControls.js.
// Where possible a shortcut clicks the control that is already there, so that it does just what the mouse does.
// Note: this file is run as a script in the Project List window, _so DO NOT USE TYPE ANNOTATIONS, or IMPORTs_.
// Last updated 2026-12-31 for v2.4.0.b6 by @jgclark with Claude
//--------------------------------------------------------------------------------------

; (function registerProjectListShortcuts() {
  // Keep in step with buildShortcutsDialogHtml() in projectsHTMLGenerator.js, and the README
  const CONTROLS_BY_KEY = {
    r: '#refresh .PCButton',
    v: '#displayFiltersButton',
    ',': '.topbar .PCButton[data-command="Projects: update plugin settings"]',
  }
  const DROPDOWN_SELECTOR = '.display-filters-dropdown.is-open'
  const CONTROL_SELECTOR = 'button, input, select'
  const SELECTION_STORAGE_KEY = 'reviewsSelectedProject'

  const getRows = () => Array.from(document.querySelectorAll('.projectRow'))
  const getSelectedRow = () => document.querySelector('.projectRow[aria-current="true"]')
  // Rows can be hidden by the Filter + Order toggles
  const isRowShown = (row) => row.style.display !== 'none'
  const getShownRows = () => getRows().filter(isRowShown)
  const isShowing = (element) => element.getClientRects().length > 0
  /** The dialog or dropdown which has taken over the keyboard, if any */
  const getOpenOverlay = () => document.querySelector('dialog[open]') || document.querySelector(DROPDOWN_SELECTOR)

  function selectRow(row) {
    const previousRow = getSelectedRow()
    if (previousRow) previousRow.removeAttribute('aria-current')
    if (row) row.setAttribute('aria-current', 'true')
    saveSelection(row, true)
  }

  /**
   * Remember the selection, as a refresh replaces the rows, or the whole page.
   * @param {?HTMLElement} row
   * @param {boolean} followProject - if true, the refresh selects this project again wherever it now is. If false, whichever is now in its position.
   */
  function saveSelection(row, followProject) {
    try {
      if (row) {
        sessionStorage.setItem(SELECTION_STORAGE_KEY, JSON.stringify({ encodedFilename: followProject ? row.dataset.encodedFilename : '', index: getShownRows().indexOf(row) }))
      } else {
        sessionStorage.removeItem(SELECTION_STORAGE_KEY)
      }
    } catch (e) {
      console.log(`projectListShortcuts: couldn't save selection: ${e.message}`)
    }
  }

  /** Call before an action that may move this project in the list (e.g. finishing its review), so that the selection stays where it is, rather than going with it */
  function keepSelectionPosition(encodedFilename) {
    const row = getSelectedRow()
    if (row && row.dataset.encodedFilename === encodedFilename) saveSelection(row, false)
  }

  /** After a refresh: select the same project, or if it has gone (or after keepSelectionPosition()), the one now in its place */
  function restoreSelection() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(SELECTION_STORAGE_KEY) || 'null')
      const rows = getShownRows()
      if (!saved || rows.length === 0) return
      const sameRow = rows.find((row) => row.dataset.encodedFilename === saved.encodedFilename)
      selectRow(sameRow || rows[Math.max(0, Math.min(saved.index, rows.length - 1))])
    } catch (e) {
      console.log(`projectListShortcuts: couldn't restore selection: ${e.message}`)
    }
  }

  /** Select the next or previous row shown, wrapping round at the ends */
  function moveSelection(step) {
    const rows = getRows()
    if (step < 0) rows.reverse()
    // If nothing is selected, indexOf() gives -1, so this starts from the first (or for Up, last) row
    const nextRow = rows.slice(rows.indexOf(getSelectedRow()) + 1).find(isRowShown) || rows.find(isRowShown)
    if (!nextRow) return
    selectRow(nextRow)
    nextRow.scrollIntoView({ block: 'nearest' })
  }

  function click(element) {
    if (!element) return
    // The edit dialog opens near the click
    const rect = element.getBoundingClientRect()
    element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 }))
  }

  /** Do the same as 'Finish Review' in the edit dialog. (The header bar's Finish button is for the note in the Editor instead.) */
  function finishReview(row) {
    keepSelectionPosition(row.dataset.encodedFilename)
    const scrollPos = typeof window.__reviewsGetScrollPos === 'function' ? window.__reviewsGetScrollPos() : 0
    onClickProjectListItem({ itemID: '-', type: 'reviewFinished', controlStr: 'finish', encodedFilename: row.dataset.encodedFilename, metaModifier: false, scrollPos: scrollPos })
  }

  /** Actions on the selected project */
  const ROW_ACTIONS_BY_KEY = {
    e: (row) => click(row.querySelector('.dialogTrigger')),
    f: finishReview,
    o: (row) => click(row.querySelector('a.noteTitle')),
  }

  function showHelp() {
    const dialog = document.getElementById('shortcutsDialog')
    if (!dialog) return
    // A click on the backdrop has the dialog itself as its target
    dialog.onclick = (event) => {
      if (event.target === dialog) dialog.close()
    }
    dialog.showModal()
  }

  /**
   * Move the focus to the next or previous button, wrapping round at the ends. Stays inside a dialog or dropdown while it is open.
   * Done here as the web view's own Tab skips buttons, unless the macOS 'Keyboard navigation' setting is on.
   */
  function tabToNextControl(event) {
    const overlay = getOpenOverlay()
    const candidates = overlay
      ? overlay.querySelectorAll(CONTROL_SELECTOR)
      : document.querySelectorAll('.topbar button, .empty-help-container button')
    const controls = Array.from(candidates).filter((el) => isShowing(el) && !el.disabled && !el.matches('.closeButton'))
    if (controls.length === 0) return
    if (event.shiftKey) controls.reverse()
    const start = document.activeElement || document.body
    const wantedPosition = event.shiftKey ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING
    const nextControl = controls.find((control) => (start.compareDocumentPosition(control) & wantedPosition) !== 0) || controls[0]
    event.preventDefault()
    nextControl.focus()
  }

  function handleKeyDown(event) {
    // Leave ⌘R etc. to NotePlan
    if (event.defaultPrevented || event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return
    if (event.key === 'Tab') {
      tabToNextControl(event)
      return
    }
    if (getOpenOverlay()) return

    // Some keyboard layouts type '?' without Shift, so don't check for it
    if (event.key === '?') {
      event.preventDefault()
      showHelp()
      return
    }
    if (event.shiftKey) return

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault() // don't scroll as well
      // Leave any button reached with Tab, so that Enter doesn't still press it
      if (document.activeElement && document.activeElement.matches(CONTROL_SELECTOR)) document.activeElement.blur()
      moveSelection(event.key === 'ArrowDown' ? 1 : -1)
      return
    }

    // Lower case, in case Caps Lock is on
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
    const selectedRow = getSelectedRow()
    if (CONTROLS_BY_KEY[key]) {
      event.preventDefault()
      if (event.repeat) return
      click(document.querySelector(CONTROLS_BY_KEY[key]))
      // If that opened the dropdown, go to its first control
      const firstControl = document.querySelector(`${DROPDOWN_SELECTOR} input, ${DROPDOWN_SELECTOR} select`)
      if (firstControl) firstControl.focus()
    } else if (ROW_ACTIONS_BY_KEY[key] && selectedRow && isRowShown(selectedRow)) {
      event.preventDefault()
      if (!event.repeat) ROW_ACTIONS_BY_KEY[key](selectedRow)
    } else if (key === 'Escape' && selectedRow) {
      event.preventDefault()
      selectRow(null)
    }
  }

  // Wait for the Filter + Order toggles to hide their rows first
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', restoreSelection)
  } else {
    restoreSelection()
  }
  // For projectListEvents.js
  window.__reviewsRestoreSelection = restoreSelection
  window.__reviewsKeepSelectionPosition = keepSelectionPosition
  // As in projectListEvents.js, add only one listener if this script is run again in the same window
  if (window.__reviewsShortcutsAdded) return
  window.__reviewsShortcutsAdded = true
  // Capture phase, so that the Escape which closes the dropdown is seen while it is still open
  window.addEventListener('keydown', handleKeyDown, true)
})()
