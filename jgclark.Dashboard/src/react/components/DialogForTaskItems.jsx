// @flow
//--------------------------------------------------------------------------
// Dashboard React component to show the Dialog for tasks
// Called by TaskItem component
// Last updated 2026-12-18 for v2.7.0.b12 by @jgclark & @Claude
//--------------------------------------------------------------------------
// Notes:
// - onClose & detailsMessageObject are passed down from Dashboard.jsx::handleDialogClose
//
import React, { useCallback, useEffect, useRef, useLayoutEffect, useState } from 'react'
import { validateAndFlattenMessageObject } from '../../shared'
import { applyDashboardSettingsToDisplayedItemHtml, makeParaContentToLookLikeNPDisplayInReact } from '../dashboardLineToNPDisplayHTML.js'
import type { MessageDataObject, TSectionCode, TSectionCodeOrLogical } from '../../types'
import { useAppContext } from './AppContext.jsx'
import CalendarPicker from './CalendarPicker.jsx'
import DialogMenuButton from './DialogMenuButton.jsx'
import { resolveSectionCodesToRefresh } from './dialogRefreshHelpers.js'
import ItemNoteLink from './ItemNoteLink.jsx'
import { buildReactSettingsAfterIPAdvance, ipItemsHaveBeenSkipped, withUpdatedItemContent } from './interactiveProcessingHelpers.js'
import { DASHBOARD_BUSY_TOAST, findLatestLineContent, getCompleteThenLabel, getDueStatus, getTopAfterDialogGrows, isSkipSwipe, itemHasWeekDate, mapRenderedOffsetToRaw, releaseNarrowDialogPosition } from './taskDialogHelpers.js'
import { canOpenAddDialog, requestOpenAddDialog } from './Header/openAddDialog'
import { playDialogEnterAnimation as playIPEnterAnimation, playDialogExitAnimation as playIPExitAnimation } from './dialogTransitions.js'
import TooltipOnKeyPress from './ToolTipOnModifierPress.jsx'
import MoveToNoteDialog from './MoveToNoteDialog.jsx'
import TaskChildrenEditor from './TaskChildrenEditor.jsx'
import { getTextOffsetAtPoint } from './textOffsetAtPoint.js'
import { getTodaysDateHyphenated, hyphenatedDateString } from '@helpers/dateTime'
import { daysBeforeDueDate } from '@helpers/dueStartDates'
import { clo, clof, JSP, logDebug, logInfo, logWarn } from '@helpers/dev'
import EditableInput from '@helpers/react/EditableInput.jsx'
import { extractModifierKeys } from '@helpers/react/reactMouseKeyboard.js'
import '../css/animation.css'

//----------------------------------------------------------------------

type Props = {
  onClose: (xWasClicked: boolean) => void,
  details: MessageDataObject,
  positionDialog: (dialogRef: { current: ?HTMLElement }) => void, // matches the React$RefObject<?HTMLElement> declared below
  setHiddenForAdd?: (hidden: boolean) => void, // hide this dialog (kept mounted) while Add item's Add dialog is open
}

type DialogButtonProps = {
  label: string,
  controlStr: string,
  handlingFunction?: string,
  description?: string,
  icons?: Array<{ className: string, position: 'left' | 'right' }>,
  sectionCodesToRefresh?: Array<TSectionCodeOrLogical>,
  /** 'day' and 'week' are separate segmented groups. 'today' is a lone button beside the week group. 'later' is the menu. */
  group?: 'day' | 'week' | 'today' | 'later',
}

type EditableInputHandle = { getValue: () => string }

// Closed control always shows "Change type". Choosing an option sets paragraph.type.
// Icons match jgclark.SearchExtensions/src/flexiSearch.js (FA for tasks/checklists, kbd marks for list/quote; text has none).
type ParagraphTypeChoice = { value: string, label: string, iconClass?: string, iconText?: string }
const PARAGRAPH_TYPE_CHOICES: Array<ParagraphTypeChoice> = [
  { value: 'open', label: 'Task', iconClass: 'fa-regular fa-circle' },
  { value: 'checklist', label: 'Checklist', iconClass: 'fa-regular fa-square' },
  { value: 'list', label: 'List', iconText: '-' },
  { value: 'quote', label: 'Quote', iconText: '>' },
  { value: 'text', label: 'Text' },
]

// Once we've seen the visual viewport shrink for an on-screen keyboard, we can trust it to tell us when the keyboard is up.
// Until then (or on devices where it never changes, e.g. iPad with a hardware keyboard) we fall back to editor focus alone.
let viewportReportsKeyboard = false
const KEYBOARD_MIN_HEIGHT_PX = 150

/**
 * Is the on-screen keyboard (probably) showing? Compares the visual viewport height with the tallest seen at this width.
 * @param {boolean} enabled - only listen on touch devices
 * @returns {boolean}
 */
function useOnScreenKeyboardVisible(enabled: boolean): boolean {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    if (!enabled) return undefined
    const vv = window.visualViewport
    let lastWidth = window.innerWidth
    let tallest = Math.max(window.innerHeight, vv?.height ?? 0)
    const update = () => {
      const height = vv ? vv.height : window.innerHeight
      if (window.innerWidth !== lastWidth) {
        // rotation: start again with the new orientation's height
        lastWidth = window.innerWidth
        tallest = height
      }
      tallest = Math.max(tallest, height)
      const keyboardUp = tallest - height > KEYBOARD_MIN_HEIGHT_PX
      if (keyboardUp) viewportReportsKeyboard = true
      setVisible(keyboardUp)
    }
    update()
    vv?.addEventListener('resize', update)
    window.addEventListener('resize', update)
    return () => {
      vv?.removeEventListener('resize', update)
      window.removeEventListener('resize', update)
    }
  }, [enabled])
  return visible
}

/**
 * The dialog has grown downward (calendar, lines underneath). Keep its top where it is, and only lift it
 * if the new bottom would run off the viewport.
 * @param {?HTMLElement} dialog
 * @param {string} why - for the log
 */
function liftDialogToFit(dialog: ?HTMLElement, why: string): void {
  if (!dialog) return
  if (releaseNarrowDialogPosition(dialog)) return
  const rect = dialog.getBoundingClientRect()
  const headerHeight = parseInt(getComputedStyle((document.documentElement: any)).getPropertyValue('--noteplan-header-height') || '0', 10)
  const newTop = getTopAfterDialogGrows(rect.top, rect.height, window.visualViewport?.height ?? window.innerHeight, 40 + headerHeight, 12)
  logDebug('DialogForTaskItems', `${why}: top ${rect.top} -> ${newTop} (height ${rect.height})`)
  if (newTop !== rect.top) dialog.style.top = `${newTop}px`
}


const DialogForTaskItems = ({ details: detailsMessageObject, onClose, positionDialog, setHiddenForAdd }: Props): React.Node => {
  //----------------------------------------------------------------------
  // Refs
  //----------------------------------------------------------------------

  // EditableInput exposes an imperative handle of { getValue(): string } (React.useImperativeHandle in
  // helpers/react/EditableInput.jsx), not a raw HTMLInputElement. Its RefType isn't exported, so restate it.
  const inputRef: React$RefObject<?EditableInputHandle> = useRef <? EditableInputHandle > (null)
  // Note: typed as ?HTMLElement (not ?HTMLDivElement) because flowlib types <dialog>'s ref instance as HTMLElement,
  // and React$RefObject is invariant in its type argument.
  const dialogRef: React$RefObject<?HTMLElement> = useRef <? HTMLElement > (null)
  // Pending 'stop editing' timer: collapse is delayed after blur so a tap on a quick-strip button lands before the layout changes
  const editBlurTimerRef: { current: ?TimeoutID } = useRef(null)
  // Where an IP swipe started (null when the touch began somewhere that should not swipe, e.g. the editor)
  const swipeStartRef: { current: ?{ x: number, y: number, t: number } } = useRef(null)
  // IP item transitions: the index we last showed, and a swipe's exit animation still holding the dialog off-screen
  const prevIPIndexRef: { current: ?number } = useRef(null)
  const exitAnimationRef: { current: any } = useRef(null)
  // Where to put the caret (offset in the raw text) once the editor replaces the formatted text
  const pendingCaretRef: { current: ?number } = useRef(null)

  //----------------------------------------------------------------------
  // State
  //----------------------------------------------------------------------

  const [animationClass, setAnimationClass] = useState('')
  const [resetCalendar, setResetCalendar] = useState(false) // used to reset the calendar during IP processing if the date picker is open
  const [contentHasChanged, setContentHasChanged] = useState(false) // used to track if the content has changed
  const [editorFocused, setEditorFocused] = useState(false)
  const [editorKey, setEditorKey] = useState(0) // bumped to remount the editor (Revert)
  const { sendActionToPlugin, dispatch, reactSettings, setReactSettings, dashboardSettings, pluginData } = useAppContext()

  // The item text shows formatted (as on Dashboard rows) until you choose to edit it, which swaps in the raw text editor
  const [showRawText, setShowRawText] = useState(false)
  // Text just sent with Update, shown until this item's data catches up (or we move to another item)
  const [savedContent, setSavedContent] = useState<?string>(null)
  // The lines underneath the item: opened from the ellipsis in this dialog, or by clicking the ellipsis on the Dashboard row.
  // Stays open when Interactive Processing moves to the next item, so you can read each one's notes in turn.
  const [childrenOpen, setChildrenOpen] = useState<boolean>(Boolean(detailsMessageObject?.openChildren))
  // Lines saved under this item from here, so the ellipsis shows the new state before the Dashboard data catches up
  const [savedChildCount, setSavedChildCount] = useState<?number>(null)
  // Bumped by 'Add text note': the lines-underneath box opens (if needed) in raw mode with the caret on a new last line
  const [childrenEditRequest, setChildrenEditRequest] = useState(0)
  // Move to Note: chooser stays in this window. CommandBar does not appear over the Dashboard.
  const [moveChooserOpen, setMoveChooserOpen] = useState(false)

  // While the lines underneath are shown, the dialog grows as they load and as you type: keep it on screen
  useEffect(() => {
    const dialog = dialogRef.current
    if (!childrenOpen || !dialog || typeof ResizeObserver === 'undefined') return undefined
    let lastHeight = dialog.getBoundingClientRect().height
    const observer = new ResizeObserver(() => {
      const height = dialog.getBoundingClientRect().height
      if (height > lastHeight) liftDialogToFit(dialog, 'lines underneath grew')
      lastHeight = height
    })
    observer.observe(dialog)
    return () => observer.disconnect()
  }, [childrenOpen])

  // Each new item (e.g. the next one in Interactive Processing) starts formatted again
  const itemIDForReset = detailsMessageObject?.item?.ID

  // Actions that leave the dialog open (e.g. priority up/down) change the line in the note, and the plugin sends the
  // Dashboard the line's new text. Pick that up, as the plugin finds the line by its text when the next button is pressed.
  const latestLineContent = findLatestLineContent(pluginData?.sections, detailsMessageObject?.item?.para)
  const prevLatestLineContentRef: { current: ?string } = useRef(latestLineContent)
  useEffect(() => {
    const previous = prevLatestLineContentRef.current
    prevLatestLineContentRef.current = latestLineContent
    // Only act when the Dashboard's copy of the line changes (not when we move to another item)
    if (latestLineContent == null || previous == null || latestLineContent === previous) return
    if (!itemIDForReset || latestLineContent === detailsMessageObject?.item?.para?.content) return
    logDebug('DialogForTaskItems', `line changed in the Dashboard data; dialog now uses {${latestLineContent}}`)
    setSavedContent(null)
    setReactSettings((prev) => withUpdatedItemContent(prev, itemIDForReset, latestLineContent))
  }, [latestLineContent])
  useEffect(() => {
    setShowRawText(false)
    setSavedContent(null)
    setSavedChildCount(null)
    setChildrenEditRequest(0)
  }, [itemIDForReset])

  // Editor just swapped in for the formatted text: focus it with the caret where the user clicked.
  // (Runs after EditableInput's own effects, so its text is already there.)
  useEffect(() => {
    const caret = pendingCaretRef.current
    pendingCaretRef.current = null
    if (!showRawText || caret == null) return
    const editor = dialogRef.current?.querySelector('.taskEditorText .dialogItemContent')
    if (!(editor instanceof HTMLElement)) return
    editor.focus()
    const textNode = editor.firstChild
    const selection = window.getSelection()
    if (!(textNode instanceof Text) || !selection) return
    const range: any = (document: any).createRange()
    range.setStart(textNode, Math.min(caret, (textNode.textContent ?? '').length))
    range.collapse(true)
    selection.removeAllRanges()
    selection.addRange(range)
  }, [showRawText])

  //----------------------------------------------------------------------
  // Context (before validate / early return - Rules of Hooks)
  //----------------------------------------------------------------------

  const { interactiveProcessing } = reactSettings ?? {}
  const { currentIPIndex, totalTasks } = interactiveProcessing || {}
  const { enableInteractiveProcessing, enableInteractiveProcessingTransitions } = dashboardSettings || {}
  const showAnimations = interactiveProcessing && enableInteractiveProcessing && enableInteractiveProcessingTransitions

  // Touch devices: collapse to the editor + quick strip while the user is typing with the on-screen keyboard up
  const isTouchDevice = pluginData?.platform === 'iOS' || pluginData?.platform === 'iPadOS'
  const keyboardVisible = useOnScreenKeyboardVisible(isTouchDevice)
  const isEditing = isTouchDevice && editorFocused && (keyboardVisible || !viewportReportsKeyboard)

  //----------------------------------------------------------------------
  // Effects (before validate / early return - Rules of Hooks)
  //----------------------------------------------------------------------

  useLayoutEffect(() => {
    // logDebug(`DialogForTaskItems`, `BEFORE POSITION dialogRef.current.style.topbounds=${String(dialogRef.current?.getBoundingClientRect().top) || ""}`)
    positionDialog(dialogRef)
    // logDebug(`DialogForTaskItems`, `AFTER POSITION dialogRef.current.style.top=${String(dialogRef.current?.style.top || '') || ""}`)
  }, [])

  // Trigger the 'zoom-in/out' effects when the component mounts and unmounts
  useLayoutEffect(() => {
    if (showAnimations) {
      setAnimationClass('zoom-in')
    }

    // run before the component unmounts
    return () => {
      if (showAnimations) {
        setAnimationClass('zoom-out')
      }
    }
  }, [showAnimations])

  // Moving to another IP item keeps this dialog mounted, so the zoom above only plays on first open.
  // Slide the new item in (from the right going forward, from the left going back) so the change is obvious.
  useLayoutEffect(() => {
    const prevIndex = prevIPIndexRef.current
    prevIPIndexRef.current = typeof currentIPIndex === 'number' ? currentIPIndex : null
    const dialog = dialogRef.current
    if (!dialog) return
    if (exitAnimationRef.current) {
      exitAnimationRef.current.cancel()
      exitAnimationRef.current = null
    }
    dialog.style.transition = ''
    dialog.style.setProperty('translate', '')
    if (!showAnimations || typeof prevIndex !== 'number' || typeof currentIPIndex !== 'number' || prevIndex === currentIPIndex) return
    playIPEnterAnimation(dialog, currentIPIndex > prevIndex)
  }, [currentIPIndex])

  // Clear any pending editing-collapse timer on unmount
  useEffect(() => () => {
    if (editBlurTimerRef.current) clearTimeout(editBlurTimerRef.current)
  }, [])

  //----------------------------------------------------------------------
  // Constants (validated message / derived UI)
  //----------------------------------------------------------------------

  // clo(detailsMessageObject, `DialogForTaskItems: starting, with details=`, 2)
  let validated
  try {
    validated = validateAndFlattenMessageObject(detailsMessageObject)
  } catch (error) {
    logWarn('DialogForTaskItems', `No valid details to render (${error.message}); bailing.`)
    return null
  }
  const { ID, item, itemType, para, filename, title, content, noteType, sectionCodes, modifierKey } = validated
  if (!detailsMessageObject?.item || !item) {
    logWarn('DialogForTaskItems', 'No valid details to render; bailing.')
    return null
  }

  logDebug('DialogForTaskItems', `ID=${String(ID)} / itemType=${String(itemType)} / filename=${String(filename)} / sectionCodes=${String(sectionCodes)} / para.content={${String(para?.content ?? 'n/a')}}`)
  if (!filename || filename === '') { logWarn('DialogForTaskItems', `filename is undefined or empty`) }

  // sectionCodes in this case will be just the sectionCode of the current item (used to resolve ITEM_ORIG_SECTION)
  const thisSectionCode: TSectionCode | '' = sectionCodes?.[0] ?? ''
  if (!thisSectionCode) { logWarn('DialogForTaskItems', `thisSectionCode is undefined or empty`) }
  logDebug('DialogForTaskItems', `thisSectionCode=${String(thisSectionCode)}`)

  const isDesktop = pluginData.platform === 'macOS'

  // Lines underneath were saved: refresh this item's section so its row (and ellipsis) match the note
  const handleChildrenSaved = (lineCount: number) => {
    setSavedChildCount(lineCount)
    if (thisSectionCode) {
      sendActionToPlugin('refreshSomeSections', { actionType: 'refreshSomeSections', sectionCodes: [thisSectionCode] }, 'Dialog saved lines underneath item', true)
    }
  }
  // The closed row's button: Show opens the lines; Add indented lines opens them ready to type
  const handleChildrenOpenRequest = useCallback((addLines: boolean) => {
    setChildrenOpen(true)
    if (addLines) setChildrenEditRequest((n) => n + 1)
  }, [])
  const handleChildrenClose = useCallback(() => {
    setChildrenOpen(false)
  }, [])
  const monthsToShow = 2 // fits on phones too, with the smaller cells set in DashboardDialog.css

  const resched = dashboardSettings?.rescheduleNotMove || pluginData?.dashboardSettings.rescheduleNotMove || false
  // logDebug('DialogForTaskItems', `- rescheduleNotMove: dashboardSettings = ${String(dashboardSettings?.rescheduleNotMove)} / settings = ${String(pluginData?.dashboardSettings.rescheduleNotMove)}`)

  // We want to open the calendar picker if the meta key was pressed as this was dialog was being triggered.
  const shouldStartCalendarOpen = modifierKey // = boolean for whether metaKey pressed
  // logDebug('DialogForTaskItems', `shouldStartCalendarOpen=${String(shouldStartCalendarOpen)}`)

  // Deduce the action to take when this is a date-changed button:
  // - Item in calendar note & move to new calendar note for that picked date: use moveFromCalToCal()
  // - All 3 other cases: use rescheduleItem()
  const dateChangeFunctionToUse = noteType === 'Calendar' && !resched ? 'moveFromCalToCal' : 'rescheduleItem'
  // logDebug('DialogForTaskItems', `- dateChangeFunctionToUse = ${dateChangeFunctionToUse} from resched?:${String(resched)}`)

  // Set standard list of buttons to render.
  // ITEM_ORIG_SECTION resolves at click time to the open item's sectionCode (source section to refresh).
  let buttons: Array<DialogButtonProps> = [
    { label: 'today', group: 'day', controlStr: 't', sectionCodesToRefresh: ['ITEM_ORIG_SECTION', 'DT'], description: 'Re-schedule to today' },
    { label: '+1d', group: 'day', controlStr: '+1d', sectionCodesToRefresh: ['ITEM_ORIG_SECTION', 'DO'], description: 'Re-schedule to tomorrow' },
    { label: '+1b', group: 'day', controlStr: '+1b', sectionCodesToRefresh: ['ITEM_ORIG_SECTION', 'DO'], description: 'Re-schedule to next business day' },
    { label: '+2d', group: 'day', controlStr: '+2d', sectionCodesToRefresh: ['ITEM_ORIG_SECTION'], description: 'Re-schedule to 2 days later' },
    { label: 'this week', group: 'week', controlStr: '+0w', sectionCodesToRefresh: ['ITEM_ORIG_SECTION', 'W'], description: 'Re-schedule to this week' },
    { label: '+1w', group: 'week', controlStr: '+1w', sectionCodesToRefresh: ['ITEM_ORIG_SECTION'], description: 'Re-schedule to next week' },
    { label: 'in 2 weeks', group: 'later', controlStr: '+2w', sectionCodesToRefresh: ['ITEM_ORIG_SECTION'], description: 'Re-schedule to 2 weeks later' },
    { label: 'this month', group: 'later', controlStr: '+0m', sectionCodesToRefresh: ['ITEM_ORIG_SECTION', 'M'], description: 'Re-schedule to this month' },
    { label: 'next month', group: 'later', controlStr: '+1m', sectionCodesToRefresh: ['ITEM_ORIG_SECTION'], description: 'Re-schedule to next month' },
    { label: 'this quarter', group: 'later', controlStr: '+0q', sectionCodesToRefresh: ['ITEM_ORIG_SECTION', 'Q'], description: 'Re-schedule to this quarter' },
  ]

  // Now tweak this list if buttons slightly if we're on a weekly or monthly note etc.
  if (sectionCodes) {
    if (sectionCodes.includes('DT')) {
      buttons.splice(0, 1) // remove the 'today' item, as its redundant
      buttons.splice(3, 0, { label: '+3d', group: 'day', controlStr: '+3d', sectionCodesToRefresh: ['ITEM_ORIG_SECTION'], description: 'Re-schedule to 3 days later' }) // add another one instead
    }
    if (sectionCodes.includes('W')) {
      // 'this week' is redundant here, so show just 'next week' in place of 'this week' and '+1w'
      buttons.splice(4, 2, { label: 'next week', group: 'week', controlStr: '+1w', sectionCodesToRefresh: ['ITEM_ORIG_SECTION'], description: 'Re-schedule to next week' })
    }
    if (sectionCodes.includes('M')) {
      buttons = buttons.filter((b) => b.controlStr !== '+0m') // remove the 'this month' item, as it's redundant ('next month' is already listed)
    }
    if (sectionCodes.includes('Q')) {
      // Replace the 'this quarter' item, as it's redundant
      buttons = buttons.map((b) => (b.controlStr === '+0q' ? { label: 'next quarter', group: 'later', controlStr: '+1q', sectionCodesToRefresh: ['ITEM_ORIG_SECTION'], description: 'Re-schedule to next quarter' } : b))
    }
  }

  // A week date (weekly note, or scheduled >YYYY-Www) uses week steps. Day steps would turn it into a day date.
  // today sits beside the week group. next week and +2w leave Later; this week joins the group too, except in the This Week section.
  if (itemHasWeekDate(String(para?.content ?? content ?? ''), filename)) {
    const inThisWeek = Boolean(sectionCodes?.includes('W'))
    const promoted = ['+1w', '+2w']
    const laterForWeek = buttons.filter((b) => b.group === 'later' && !promoted.includes(b.controlStr))
    const weekGroup: Array<DialogButtonProps> = [
      { label: 'next week', group: 'week', controlStr: '+1w', sectionCodesToRefresh: ['ITEM_ORIG_SECTION'], description: 'Re-schedule to next week' },
      { label: '+2w', group: 'week', controlStr: '+2w', sectionCodesToRefresh: ['ITEM_ORIG_SECTION'], description: 'Re-schedule to 2 weeks later' },
      { label: '+3w', group: 'week', controlStr: '+3w', sectionCodesToRefresh: ['ITEM_ORIG_SECTION'], description: 'Re-schedule to 3 weeks later' },
    ]
    if (!inThisWeek) {
      weekGroup.unshift({ label: 'this week', group: 'week', controlStr: '+0w', sectionCodesToRefresh: ['ITEM_ORIG_SECTION', 'W'], description: 'Re-schedule to this week' })
    }
    buttons = [
      { label: 'today', group: 'today', controlStr: 't', sectionCodesToRefresh: ['ITEM_ORIG_SECTION', 'DT'], description: 'Re-schedule to today' },
      ...weekGroup,
      ...laterForWeek,
    ]
  }

  // Day steps and week steps each have their own segment. A week date has no day steps, just today on its own.
  const visibleDateButtons = buttons.filter((b) => b.group !== 'later')
  const standaloneToday = visibleDateButtons.find((b) => b.group === 'today')
  const dayButtons = visibleDateButtons.filter((b) => b.group === 'day')
  const weekButtons = visibleDateButtons.filter((b) => b.group === 'week')
  const laterButtons = buttons.filter((b) => b.group === 'later')

  // 'Complete then' completes on para.dueDate, so name that date on the button. Also show a due/overdue status line.
  const todayISO = getTodaysDateHyphenated()
  const completeThenLabel = getCompleteThenLabel(para?.dueDate, todayISO)
  const itemContent = String(para?.content ?? content ?? '')
  const dueStatus = getDueStatus(para?.dueDate, itemContent, filename, todayISO, undefined, daysBeforeDueDate(itemContent))

  // The item text as Dashboard rows show it: links, tags, priorities etc. formatted, block IDs and markdown hidden
  const editorBaseContent = savedContent ?? String(content ?? '')
  const itemToRender = savedContent != null && para ? { ...item, para: { ...para, content: savedContent } } : item
  const renderedHtml = applyDashboardSettingsToDisplayedItemHtml(
    makeParaContentToLookLikeNPDisplayInReact(itemToRender, 0, pluginData?.notePlanSettings?.timeblockMustContainString ?? '', pluginData?.reminderDisplayById),
    dashboardSettings,
  )
  // Fall back to the editor if there's nothing to show formatted
  const showEditor = showRawText || renderedHtml === ''

  // Note: Extra setup is required for certain buttons:
  // - Cancel button icon circle or square, and function
  // - Change type is a DialogMenuButton rendered with the edit buttons, not one of these buttons
  const initialOtherControlButtons: Array<DialogButtonProps> = [
    {
      label: 'Complete',
      controlStr: 'completetask',
      description: 'Complete item',
      handlingFunction: itemType === 'checklist' ? 'completeChecklist' : 'completeTask',
      icons: [{ className: `fa-regular ${itemType === 'checklist' ? 'fa-square-check' : 'fa-circle-check'}`, position: 'left' }],
      sectionCodesToRefresh: ['ITEM_ORIG_SECTION'],
    },
    {
      label: completeThenLabel,
      controlStr: 'commpletethen',
      description: 'Mark the item as completed on the date it was scheduled for',
      handlingFunction: 'completeTaskThen',
      icons: [{ className: `fa-regular ${itemType === 'checklist' ? 'fa-square-check' : 'fa-circle-check'}`, position: 'left' }],
      sectionCodesToRefresh: ['ITEM_ORIG_SECTION'],
    },
    {
      label: 'Cancel',
      controlStr: 'canceltask',
      description: 'Cancel item',
      handlingFunction: itemType === 'checklist' ? 'cancelChecklist' : 'cancelTask',
      icons: [{ className: `fa-regular ${itemType === 'checklist' ? 'fa-square-xmark' : 'fa-circle-xmark'}`, position: 'left' }],
      sectionCodesToRefresh: ['ITEM_ORIG_SECTION'],
    },
    {
      label: 'Move to',
      controlStr: 'movetonote',
      description: 'Move item to a different note',
      handlingFunction: 'moveToNote',
      icons: [{ className: 'fa-regular fa-file-export', position: 'left' }],
      sectionCodesToRefresh: ['ITEM_ORIG_SECTION'],
    },
    {
      label: 'Priority',
      controlStr: 'priup',
      description: 'Increase priority of item',
      handlingFunction: 'cyclePriorityStateUp',
      icons: [{ className: 'fa-regular fa-arrow-up', position: 'right' }],
      sectionCodesToRefresh: ['ITEM_ORIG_SECTION'],
    },
    {
      label: '',
      controlStr: 'pridown',
      description: 'Decrease priority of item',
      handlingFunction: 'cyclePriorityStateDown',
      icons: [{ className: 'fa-regular fa-arrow-down', position: 'right' }],
      sectionCodesToRefresh: ['ITEM_ORIG_SECTION'],
    },
    {
      label: 'Unschedule',
      controlStr: 'unsched',
      description: 'Remove date from this item',
      handlingFunction: 'unscheduleItem',
      icons: [{ className: 'fa-regular fa-calendar-xmark', position: 'left' }],
      sectionCodesToRefresh: ['ITEM_ORIG_SECTION'],
    },
    {
      label: 'Add item',
      controlStr: 'qath',
      description: 'Add task, checklist, or reminder',
      handlingFunction: 'addTaskAnywhere',
      icons: [{ className: 'fa-regular fa-square-plus', position: 'left' }],
      sectionCodesToRefresh: [],
    },
    // TODO(later): decide whether to keep it
    // {
    //   label: 'Add text note',
    //   controlStr: 'addtextnote',
    //   description: 'Add text line(s) underneath this item',
    //   handlingFunction: 'addTextNote',
    //   icons: [{ className: 'fa-regular fa-comment', position: 'left' }],
    //   sectionCodesToRefresh: ['ITEM_ORIG_SECTION'],
    // },
  ]

  // Now filter out some that cannot be shown:
  // - on iOS/iPadOS those requiring the CommandBar; this is not available while the window is open
  // Move to Note uses MoveToNoteDialog in this window. CommandBar does not appear over the Dashboard.
  const buttonsToHideOnMobile: Array<string> = []
  let otherControlButtons: Array<DialogButtonProps> = initialOtherControlButtons.filter((button): boolean => (isDesktop ? true : !buttonsToHideOnMobile.includes(button.label)))
  // And 'unsched' button makes no sense on a calendar note
  if (noteType === 'Calendar') {
    otherControlButtons = otherControlButtons.filter((button): boolean => button.controlStr !== 'unsched')
  }

  // A shorter priority marker used to leave children() on the paragraph just written
  // reporting an empty child. makeDashboardParas drops that phantom; this log remains while we watch it.
  para?.hasChild ? clo(para, `DialogForTaskItems hasChild ${para.hasChild} para=`) : null

  //----------------------------------------------------------------------
  // Variables & Helpers
  //----------------------------------------------------------------------

  //----------------------------------------------------------------------
  // Handlers
  //----------------------------------------------------------------------

  // handle a single item (and its children) being processed in interactive processing
  const handleIPItemProcessed = (skippedItem?: boolean = false, skipForward?: boolean = true) => {
    logDebug(`DialogForTaskItems`, `handleIPItemProcessed called with skippedItem=${String(skippedItem)}, skipForward=${String(skipForward)}`)
    // Dialog stays mounted across IP items; clear dirty flag so it does not leak to the next item
    setContentHasChanged(false)
    stopEditing(true)
    setReactSettings((prevSettings) =>
      buildReactSettingsAfterIPAdvance(prevSettings, {
        skippedItem,
        skipForward,
        markTaskChildren: true,
      }),
    )
  }

  // Apply a paragraph type from the Change type menu, then close like the other action buttons.
  function handleParagraphTypeChoice(event: MouseEvent, nextType: string) {
    if (!nextType || nextType === String(para?.type || '')) return
    handleButtonClick(event, nextType, 'changeParagraphType', ['ITEM_ORIG_SECTION'])
  }

  /**
   * The message to send for this item. After an Update that kept the dialog open, the note line now has the new
   * text, and the plugin finds the line by its text, so send that rather than the text the dialog opened with.
   * @returns {MessageDataObject}
   */
  function getMessageWithCurrentContent(): MessageDataObject {
    const msgItem = detailsMessageObject.item
    if (savedContent == null || !msgItem?.para) return detailsMessageObject
    return { ...detailsMessageObject, item: { ...msgItem, para: { ...msgItem.para, content: savedContent } } }
  }

  /** Text typed in the editor that hasn't been saved yet, or '' if none (or the formatted view is showing) */
  function getPendingTextEdit(): string {
    const savedText = savedContent ?? String(para?.content ?? '')
    const inputValue = inputRef.current ? inputRef.current.getValue() || '' : savedText
    return inputValue !== savedText ? inputValue : ''
  }

  /**
   * Update button: save the edited text but keep the dialog open on this item, so you can still reschedule it,
   * change its type, etc. (Return saves and moves on, as before.)
   */
  function handleSaveTextAndStay() {
    const pendingText = getPendingTextEdit()
    if (pendingText) {
      const sent = sendActionToPlugin(
        'updateItemContent',
        {
          ...getMessageWithCurrentContent(),
          actionType: 'updateItemContent',
          controlStr: 'updateItemContent',
          updatedContent: pendingText,
          sectionCodes: resolveSectionCodesToRefresh(['ITEM_ORIG_SECTION'], thisSectionCode),
        },
        `Dialog requesting call to updateItemContent (staying open)`,
        true,
      )
      if (!sent) {
        dispatch('SHOW_TOAST', DASHBOARD_BUSY_TOAST)
        return
      }
      setSavedContent(pendingText)
      // Keep React's copies of this item (the open dialog's, and the IP list's) in step, so coming back to it shows the new text
      setReactSettings((prev) => withUpdatedItemContent(prev, ID, pendingText))
    }
    if (isEditing) dismissKeyboard()
    setContentHasChanged(false)
    setShowRawText(false)
  }

  // Return in the editor: save the text and close (or, in Interactive Processing, go on to the next item)
  function handleEnterPress() {
    // Cast: this synthetic call has no real event; handleButtonClick only passes it to
    // extractModifierKeys(), whose declared MouseEvent | KeyboardEvent param can't be widened from here.
    handleButtonClick(({}: any), 'updateItemContent', 'updateItemContent', ['ITEM_ORIG_SECTION'])
  }

  // Handle the content change (from the editable input box) to set a flag that the content has changed
  function handleContentChange(updatedContent: string) {
    setContentHasChanged(updatedContent !== (savedContent ?? String(para?.content ?? content ?? '')))
  }

  // Leave editing mode. Normally delayed, so that the tap which caused the blur still lands on the button under it.
  function stopEditing(immediately: boolean = false) {
    if (editBlurTimerRef.current) clearTimeout(editBlurTimerRef.current)
    editBlurTimerRef.current = null
    if (immediately) {
      setEditorFocused(false)
      return
    }
    editBlurTimerRef.current = setTimeout(() => {
      editBlurTimerRef.current = null
      setEditorFocused(false)
    }, 250)
  }

  function handleEditorFocus() {
    if (editBlurTimerRef.current) clearTimeout(editBlurTimerRef.current)
    editBlurTimerRef.current = null
    setEditorFocused(true)
  }

  function handleEditorBlur() {
    stopEditing()
  }

  // Quick strip 'Done' button: dismiss the keyboard. iOS doesn't move focus off a contenteditable when a button is tapped.
  function dismissKeyboard() {
    const active = document.activeElement
    if (active instanceof HTMLElement) active.blur()
    stopEditing(true)
  }

  // Throw away edits by remounting the editor with the original content
  function handleRevert() {
    setEditorKey((k) => k + 1)
    setContentHasChanged(false)
    setShowRawText(false)
  }

  // Formatted text clicked (anywhere but a link, which does its own thing): switch to the raw text to edit it
  function handleRenderedTextClick(event: SyntheticMouseEvent<HTMLElement>) {
    const target = event.target
    if (target instanceof Element && target.closest('a')) return
    const container = event.currentTarget
    const clickedOffset = getTextOffsetAtPoint(container, event.clientX, event.clientY)
    pendingCaretRef.current =
      clickedOffset == null ? editorBaseContent.length : mapRenderedOffsetToRaw(container.textContent ?? '', editorBaseContent, clickedOffset)
    setShowRawText(true)
  }

  // Pencil / eye button. Editing from the pencil starts with the caret at the end of the text.
  function handleRawToggleClick() {
    if (!showEditor) pendingCaretRef.current = editorBaseContent.length
    setShowRawText(!showEditor)
  }

  // Handle button clicks to trigger its handler, and generally close the dialog
  /**
   * Add item: show the Dashboard's own Add dialog in place of this one, on Checklist when this line is a checklist,
   * otherwise on Task. A regular note is preset as the destination; a calendar note leaves the note unset so the dialog
   * defaults to today. Brings this dialog back, on the same item, when the Add dialog is submitted or cancelled.
   * Falls back to the plugin's Quick Capture command if the Add dialog isn't mounted.
   * @returns {boolean} true if the Add dialog was opened
   */
  function openAddDialogForNewTask(): boolean {
    if (!setHiddenForAdd || !canOpenAddDialog()) return false
    if (isEditing) dismissKeyboard()
    const dialog = dialogRef.current
    const rect = dialog?.getBoundingClientRect()

    // Bring this dialog back where it was, sliding in from the left (the way it went out)
    const comeBack = (added: boolean) => {
      logDebug('DialogForTaskItems', `Add dialog for Add item closed (added=${String(added)}); showing this dialog again`)
      setHiddenForAdd(false)
      requestAnimationFrame(() => {
        if (exitAnimationRef.current) {
          exitAnimationRef.current.cancel()
          exitAnimationRef.current = null
        }
        const shown = dialogRef.current
        if (shown) playIPEnterAnimation(shown, false)
      })
    }

    let handedOver = false
    const handOver = () => {
      if (handedOver) return
      handedOver = true
      const opened = requestOpenAddDialog({
        itemKind: itemType === 'checklist' || para?.type === 'checklist' ? 'checklist' : 'task',
        // A project note is a sensible home for a follow-up item. A calendar note isn't: for Overdue items it is usually an old
        // daily note nobody looks at, so leave the note unset and the Add dialog defaults to today.
        noteFilename: noteType === 'Calendar' ? undefined : filename,
        // Same top and left edge as this dialog, so it reads as one dialog changing, not a jump across the screen
        anchor: rect ? { top: rect.top, left: rect.left } : undefined,
        onDone: comeBack,
      })
      if (opened) {
        setHiddenForAdd(true)
      } else if (exitAnimationRef.current) {
        exitAnimationRef.current.cancel()
        exitAnimationRef.current = null
      }
    }

    // Slide this dialog out to the left, then the Add dialog slides in from the right in its place
    const exit = dialog ? playIPExitAnimation(dialog) : null
    if (exit) {
      exitAnimationRef.current = exit
      exit.onfinish = handOver
      setTimeout(handOver, 400) // in case onfinish never fires
    } else {
      handOver()
    }
    return true
  }

  function handleButtonClick(event: MouseEvent | KeyboardEvent, controlStr: string, handlingFunction: string, sectionCodesToRefresh: Array<TSectionCodeOrLogical>) {
    if (controlStr === 'movetonote') {
      logDebug('DialogForTaskItems', 'Move to note: opening the note chooser in the Dashboard window')
      setMoveChooserOpen(true)
      return
    }
    if (controlStr === 'qath' && openAddDialogForNewTask()) return
    // Add text note asks for the text first. The text arrives on the second call, after the prompt is submitted.
    // Add text note: type it in the lines-underneath box, which saves it with the rest of those lines
    if (controlStr === 'addtextnote') {
      setChildrenOpen(true)
      setChildrenEditRequest((n) => n + 1)
      return
    }
    const { metaKey } = extractModifierKeys(event) // Indicates whether ⌘-key was pressed
    // clo(detailsMessageObject, 'handleButtonClick detailsMessageObject')
    const currentContent = savedContent ?? para.content
    const pendingText = getPendingTextEdit()
    const inputValue = pendingText || currentContent
    const contentActuallyChanged = pendingText !== ''
    logDebug(`DialogForTaskItems/handleButtonClick`, `- button clicked on ID: ${ID} for controlStr: ${controlStr}, handlingFunction: ${handlingFunction}, itemType: ${itemType}, filename: ${filename}, contentHasChanged: ${String(contentHasChanged)}, contentActuallyChanged: ${String(contentActuallyChanged)}`)

    // Resolve ITEM_ORIG_SECTION -> thisSectionCode; no longer auto-prepend source section
    const sectionCodesToSend = resolveSectionCodesToRefresh(sectionCodesToRefresh, thisSectionCode)
    logDebug('DialogForTaskItems/handleButtonClick', `sectionCodesToSend=${String(sectionCodesToSend)}`)

    const isExplicitContentUpdate = controlStr === 'updateItemContent'

    // Any action ends editing on touch devices (and dismisses the keyboard), unless it's just an Update
    if (isEditing && !isExplicitContentUpdate) dismissKeyboard()

    if (isExplicitContentUpdate) {
      // Update / Enter: only call the plugin when content actually changed (avoids #778 empty updatedContent error)
      if (contentActuallyChanged) {
        logDebug(`DialogForTaskItems/handleButtonClick`, ` - orig content: {${currentContent}} / updated content: {${inputValue}}`)
        const dataToSend = {
          ...getMessageWithCurrentContent(),
          actionType: 'updateItemContent',
          controlStr: 'updateItemContent',
          updatedContent: inputValue,
          sectionCodes: sectionCodesToSend,
        }
        if (!sendActionToPlugin('updateItemContent', dataToSend, `Dialog requesting call to updateItemContent`, true)) {
          dispatch('SHOW_TOAST', DASHBOARD_BUSY_TOAST)
          return
        }
        setSavedContent(inputValue)
      } else {
        logDebug('DialogForTaskItems/handleButtonClick', ` - skipping no-op updateItemContent (content unchanged)`)
      }
      setContentHasChanged(false)
      setShowRawText(false)
    } else {
      // Other buttons: always send the clicked action. If the user also edited content, pass updatedContent so
      // bridgeClickDashboardItem can apply the content change before the action (#778 / combined-update path).
      const dataToSend = {
        ...getMessageWithCurrentContent(),
        actionType: handlingFunction,
        controlStr: controlStr,
        updatedContent: contentActuallyChanged ? inputValue : '',
        sectionCodes: sectionCodesToSend,
      }
      if (contentActuallyChanged) {
        logDebug(`DialogForTaskItems/handleButtonClick`, ` - also sending content update with ${handlingFunction}: {${currentContent}} -> {${inputValue}}`)
      }
      // A refused send must not close the dialog or move Interactive Processing on: that action never ran (#805)
      if (!sendActionToPlugin(handlingFunction, dataToSend, `Dialog requesting call to ${handlingFunction}`, true)) {
        logDebug('DialogForTaskItems/handleButtonClick', `- "${handlingFunction}" not sent (plugin busy); staying on this item`)
        dispatch('SHOW_TOAST', DASHBOARD_BUSY_TOAST)
        return
      }
      setContentHasChanged(false)
    }

    // Don't close dialog yet if openNote or a priority button was clicked
    if (controlStr === 'openNote' || controlStr.startsWith('pri')) {
      return
    }

    // Otherwise, start the zoom/flip-out animation
    if (!reactSettings?.interactiveProcessing) {
      setAnimationClass('zoom-out') // flip-out
    }
    // Dismiss dialog, unless meta key pressed
    if (!metaKey) {
      // Wait for zoom animation animation to finish before actually closing
      setTimeout(() => {
        closeDialog(false)
      }, 300) // Match the duration of the animation
    } else {
      logDebug('DialogForTaskItems', `Meta key pressed. Closing without animation.`)
      closeDialog(false)
    }
  }

  const itemsHaveBeenSkipped = () => {
    const { visibleItems, currentIPIndex } = reactSettings?.interactiveProcessing || {}
    return ipItemsHaveBeenSkipped(visibleItems, typeof currentIPIndex === 'number' ? currentIPIndex : -1)
  }


  // Handle the close -- start an animation and then schedule the actual close at the end of the animation
  // will eventually call onClose() from Dialog.jsx (does nothing special)
  // and will pass it on to Dashboard::handleDialogClose which (may) refresh the page
  const closeDialog = (forceClose: boolean = false) => {
    logDebug(`DialogForTaskItems closeDialog(${String(forceClose)}) reactSettings; looking for interactiveProcessing`)
    if (reactSettings?.interactiveProcessing) {
      if (forceClose) {
        setReactSettings((prevSettings) => ({
          ...prevSettings,
          interactiveProcessing: null,
          dialogData: {
            ...prevSettings.dialogData,
            isOpen: false,
            isTask: true,
          },
        }))
      } else {
        handleIPItemProcessed(false)
        return
      }
    }
    // logDebug('DialogForTaskItems closeDialog() calling setAnimationClass')
    if (showAnimations) {
      setAnimationClass('zoom-out')
    }
    scheduleClose(showAnimations ? 300 : 0, forceClose) // Match the duration of the animation
  }

  const scheduleClose = (delay: number, forceClose: boolean = false) => {
    logDebug(`DialogForTaskItems`, `scheduleClose() ${String(delay)}ms delay, forceClose=${String(forceClose)}`)
    setTimeout(() => {
      logDebug('DialogForTaskItems', `scheduleClose() after timeout reactSettings; looking for interactiveProcessing`)
      setReactSettings((prevSettings) => ({
        ...prevSettings,
        dialogData: {
          ...prevSettings.dialogData,
          isOpen: false,
          isTask: true,
        },
      }))
      onClose(forceClose)
    }, delay)
  }

  // during overduecycle, user wants to skip this item (leave it overdue)
  const handleSkipClick = (skipForward: boolean) => {
    // closeDialog()
    logDebug('DialogForTaskItems', `handleSkipClick calling handleIPItemProcessed`)
    if (reactSettings?.interactiveProcessing) {
      const { visibleItems, currentIPIndex } = reactSettings?.interactiveProcessing
      if (visibleItems && typeof currentIPIndex === 'number') {
        visibleItems[currentIPIndex].processed = false
        if (visibleItems[currentIPIndex].para !== para) {
          // clo(para, 'handleSkipClick para had changed and is being updated to')
          visibleItems[currentIPIndex].para = para // update content in case it has changed but not submitted (e.g. priority change)
        }
        const interactiveProcessingToSave = { ...reactSettings.interactiveProcessing, visibleItems }
        setReactSettings((prevSettings) => ({
          ...prevSettings,
          interactiveProcessing: interactiveProcessingToSave,
        }))
      }
    }
    reactSettings?.interactiveProcessing ? handleIPItemProcessed(true, skipForward) : null
  }

  //----------------------------------------------------------------------
  // Swipe left to skip to the next item in Interactive Processing (touch devices).
  // (No swipe right for 'back': NotePlan's own edge swipe opens its sidebar.)
  //----------------------------------------------------------------------

  // Touches that start on these are left alone: text editing, the calendar, open menus
  const SWIPE_IGNORE_SELECTOR = 'textarea, input, [contenteditable="true"], .taskEditor, .dayPicker-container, .dialogMenu'
  const canSwipe = isTouchDevice && Boolean(interactiveProcessing) && !isEditing

  const resetSwipeOffset = (animate: boolean) => {
    const dialog = dialogRef.current
    if (!dialog) return
    // Uses the `translate` property, not `transform`, so it doesn't fight the zoom-in animation's transform
    dialog.style.transition = animate ? 'translate 0.2s ease' : ''
    dialog.style.setProperty('translate', '')
  }

  const handleTouchStart = (e: SyntheticTouchEvent<HTMLElement>) => {
    swipeStartRef.current = null
    if (!canSwipe || e.touches.length !== 1) return
    const target: any = e.target
    if (target?.closest && target.closest(SWIPE_IGNORE_SELECTOR)) return
    const touch = e.touches[0]
    swipeStartRef.current = { x: touch.clientX, y: touch.clientY, t: Date.now() }
  }

  const handleTouchMove = (e: SyntheticTouchEvent<HTMLElement>) => {
    const start = swipeStartRef.current
    const dialog = dialogRef.current
    if (!start || !dialog) return
    const touch = e.touches[0]
    const dx = touch.clientX - start.x
    const dy = touch.clientY - start.y
    if (Math.abs(dx) < 2 * Math.abs(dy)) return // mostly vertical: leave it to scrolling
    // Follow the finger leftward only (damped)
    dialog.style.transition = ''
    dialog.style.setProperty('translate', `${Math.round(Math.min(0, dx) * 0.5)}px 0`)
  }

  const handleTouchEnd = (e: SyntheticTouchEvent<HTMLElement>) => {
    const start = swipeStartRef.current
    swipeStartRef.current = null
    if (!start) return
    const touch = e.changedTouches[0]
    const dialog = dialogRef.current
    if (!isSkipSwipe(touch.clientX - start.x, touch.clientY - start.y, Date.now() - start.t)) {
      resetSwipeOffset(true)
      return
    }
    logDebug('DialogForTaskItems', 'swipe left -> skip forward')
    const exit = showAnimations && dialog ? playIPExitAnimation(dialog) : null
    if (!exit || !dialog) {
      resetSwipeOffset(false)
      handleSkipClick(true)
      return
    }
    // Carry on off to the left, then load the next item (which slides in: see the currentIPIndex effect)
    exitAnimationRef.current = exit
    exit.onfinish = () => {
      handleSkipClick(true)
      // Safety net: if no next item arrived to clear it, don't leave the dialog invisible
      setTimeout(() => {
        if (exitAnimationRef.current === exit) {
          exit.cancel()
          exitAnimationRef.current = null
          resetSwipeOffset(false)
        }
      }, 600)
    }
  }

  const handleTouchCancel = () => {
    swipeStartRef.current = null
    resetSwipeOffset(true)
  }

  // Handle the date selected from CalendarPicker
  const handleDateSelect = (date: Date) => {
    if (!date) return
    // turn into 8601 format
    // const isoDateStr = date.toISOString().split('T')[0]
    const isoDateStr = hyphenatedDateString(date) // to avoid TZ issues
    const sent = sendActionToPlugin(
      dateChangeFunctionToUse,
      // Pass any unsaved text edit too, so it isn't lost (bridgeClickDashboardItem applies it first)
      { ...getMessageWithCurrentContent(), actionType: dateChangeFunctionToUse, controlStr: isoDateStr, updatedContent: getPendingTextEdit() },
      `${isoDateStr} selected in date picker`,
      true,
    )
    // reset the calendar picker after some time or in the next render cycle so it forgets the last selected date
    setResetCalendar(true)
    setTimeout(() => setResetCalendar(false), 0)
    // A refused send must not close the dialog or move Interactive Processing on: the reschedule never ran (#805)
    if (!sent) {
      dispatch('SHOW_TOAST', DASHBOARD_BUSY_TOAST)
      return
    }
    closeDialog()
  }

  /**
   * When the embedded calendar opens the dialog grows downward. Keep its top where it is,
   * and only lift it if the new bottom would run off the viewport.
   * (Calling positionDialog() here re-centred the taller dialog on the original click, so the top jumped up.)
   */
  const repositionCalendarForPicker = (): void => {
    liftDialogToFit(dialogRef.current, 'calendar opened')
  }

  //----------------------------------------------------------------------
  // Render
  //----------------------------------------------------------------------

  // Render one action button from its config (icons left/right of the label)
  const renderActionButton = (button: DialogButtonProps, extraClassName: string = ''): React.Node => (
    <button
      key={button.controlStr}
      className={`PCButton ${extraClassName}`}
      title={button.description ?? ''}
      onClick={(e) => handleButtonClick(e, button.controlStr, button.handlingFunction ?? '', button.sectionCodesToRefresh ?? [])}
    >
      {button.icons
        ?.filter((icon) => icon.position === 'left')
        .map((icon) => (
          <i key={icon.className} className={icon.className}></i>
        ))}
      {button.label !== '' ? <span className="buttonLabel">{button.label}</span> : null}
      {button.icons
        ?.filter((icon) => icon.position === 'right')
        .map((icon) => (
          <i key={icon.className} className={icon.className}></i>
        ))}
    </button>
  )

  const renderDateButton = (button: DialogButtonProps): React.Node => (
    <button
      key={button.controlStr}
      className="PCButton"
      title={button.description ?? ''}
      onClick={(e) => handleButtonClick(e, button.controlStr, dateChangeFunctionToUse, button.sectionCodesToRefresh ?? [])}
    >
      <span className="buttonLabel">{button.label}</span>
    </button>
  )

  // Split the 'other' buttons into outcomes (finish the item) and edits (change it but keep it)
  const outcomeControlStrs = ['completetask', 'commpletethen', 'canceltask', 'movetonote']
  const outcomeButtons = otherControlButtons.filter((b) => outcomeControlStrs.includes(b.controlStr))
  const priorityButtons = otherControlButtons.filter((b) => b.controlStr === 'priup' || b.controlStr === 'pridown')
  const otherEditButtons = otherControlButtons.filter(
    (b) => !outcomeControlStrs.includes(b.controlStr) && !b.controlStr.startsWith('pri') && b.controlStr !== 'qath' && b.controlStr !== 'addtextnote' && b.controlStr !== 'unsched',
  )
  // Unschedule lives on the Move row (hidden on calendar notes, where the date is the note itself)
  const unscheduleButton = otherControlButtons.find((b) => b.controlStr === 'unsched')
  // Add item. Add text note stays in the filter so uncommenting its button puts it after Add item.
  const addButtons = otherControlButtons.filter((b) => b.controlStr === 'qath' || b.controlStr === 'addtextnote')
  const completeButton = outcomeButtons.find((b) => b.controlStr === 'completetask')

  const ipPosition = typeof currentIPIndex === 'number' ? currentIPIndex + 1 : 0 // 1-based position of this item in IP
  const showIPStatus = Boolean(interactiveProcessing) && ipPosition > 0
  const ipProgressPercent = showIPStatus && totalTasks ? Math.min(100, Math.round((ipPosition / totalTasks) * 1000) / 10) : 0

  return (
    <>
      {/* CSS for this part is in DashboardDialog.css */}
      {/*----------- Dialog that can be shown for any task-based item -----------*/}
      <dialog
        className={`itemControlDialog taskControlDialog ${isEditing ? 'isEditing' : ''} ${animationClass}`}
        aria-labelledby="Actions Dialog"
        aria-describedby="Actions that can be taken on items"
        ref={dialogRef}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchCancel}
      >
        <div className="dialogTitle">
          <div className="preText">From:</div>
          <TooltipOnKeyPress
            altKey={{ text: 'Open in Split View' }}
            metaKey={{ text: 'Open in Floating Window' }}
            label={`Task Item Dialog for ${title}`}
          >
            <div className="dialogItemNote">
              <ItemNoteLink
                item={item}
                thisSection={sectionCodes}
                alwaysShowNoteTitle={true}
                suppressTeamspaceName={false}
              />
            </div>
          </TooltipOnKeyPress>
          <div className="dialog-top-right">
            {showIPStatus && (
              <span className="interactive-processing-status">
                {itemsHaveBeenSkipped() && (
                  <button className="skip-button" onClick={() => handleSkipClick(false)} title="Back to skipped item">
                    <i className="fa-solid fa-backward"></i>
                  </button>
                )}
                <span className="ipCount">
                  <b>{ipPosition}</b> of {totalTasks}
                </span>
                <button className="skip-button" onClick={() => handleSkipClick(true)} title="Skip this item">
                  <i className="fa-solid fa-forward"></i>
                </button>
              </span>
            )}
            <button className="closeButton" onClick={() => closeDialog(true)} title="Close">
              <i className="fa-solid fa-circle-xmark"></i>
            </button>
          </div>
        </div>
        {showIPStatus ? (
          <div className="ipProgress" role="progressbar" aria-valuemin={0} aria-valuemax={totalTasks} aria-valuenow={ipPosition}>
            <span style={{ width: `${ipProgressPercent}%` }}></span>
          </div>
        ) : null}

        <div className="dialogBody taskDialogBody">
          {/* Item content editor, with status + Update in its footer ---------------- */}
          <div className={`taskEditor ${contentHasChanged ? 'isDirty' : ''}`}>
            {showEditor ? (
              <div className="taskEditorText">
                {/* $FlowFixMe[incompatible-type] */}
                <EditableInput
                  key={editorKey}
                  ref={inputRef}
                  initialValue={editorBaseContent}
                  className="fullTextInput dialogItemContent"
                  useTextArea={true}
                  onEnterPress={handleEnterPress}
                  onChange={handleContentChange}
                  onFocus={handleEditorFocus}
                  onBlur={handleEditorBlur}
                  // Focus when you chose to edit. Otherwise not on iOS, where focusing brings up the keyboard and hides most of the dialog
                  autofocusMe={showRawText || !isTouchDevice}
                />
              </div>
            ) : (
              <div
                className="taskEditorRendered"
                title="Click to edit the raw text"
                onClick={handleRenderedTextClick}
                dangerouslySetInnerHTML={{ __html: renderedHtml }}
              />
            )}
            <div className="taskEditorFooter">
              <span className={`taskEditorStatus ${dueStatus?.isUrgent ? 'isUrgent' : ''}`}>{dueStatus?.text ?? ''}</span>
              {/* Revert / Update (and the Return hint) only appear once the text has been changed */}
              {contentHasChanged ? (
                <>
                  <span className="taskEditorHint">{isDesktop ? <><kbd>↩</kbd> save &amp; {interactiveProcessing ? 'next' : 'close'}</> : null}</span>
                  <button className="PCButton taskRevertButton" title="Discard your edits" onPointerDown={(e) => e.preventDefault()} onClick={handleRevert}>
                    Revert
                  </button>
                  <button
                    className="updateItemContentButton PCButton"
                    title={'Save the text and keep this dialog open, to make other changes'}
                    onPointerDown={(e) => e.preventDefault()}
                    onClick={handleSaveTextAndStay}
                  >
                    Update
                  </button>
                </>
              ) : (
                <>
                  <span className="taskEditorHint"></span>
                  {/* Switch between the formatted text and the raw text (markdown, block IDs etc.) for editing */}
                  {renderedHtml !== '' ? (
                    <button
                      className="PCButton taskRawToggleButton"
                      title={showEditor ? 'Show the text formatted' : 'Show the raw text, to edit it'}
                      onPointerDown={(e) => e.preventDefault()}
                      onClick={handleRawToggleClick}
                    >
                      <i className={showEditor ? 'fa-regular fa-eye' : 'fa-regular fa-pen'}></i>
                    </button>
                  ) : null}
                </>
              )}
            </div>
          </div>

          {/* Quick strip: only shown (by CSS) while editing on a touch device with the keyboard up ---------------- */}
          {isTouchDevice ? (
            <div className="taskQuickStrip">
              {completeButton ? renderActionButton(completeButton, 'quickComplete') : null}
              {visibleDateButtons.slice(0, 2).map(renderDateButton)}
              <button className="PCButton keyboardButton" title="Hide the keyboard and show all actions" aria-label="Hide keyboard and show all actions" onClick={dismissKeyboard}>
                <i className="fa-regular fa-keyboard-down"></i>
              </button>
            </div>
          ) : null}

          {/* Reschedule / Move controls ---------------- */}
          <div className="taskDialogSection">
            <div className="taskDialogLabel">{resched ? 'Reschedule' : 'Move to'}</div>
            <div id="itemControlDialogMoveControls" className="taskDialogControls taskRescheduleControls">
              {standaloneToday ? renderDateButton(standaloneToday) : null}
              {dayButtons.length > 0 ? <div className="buttonSegment daySegment">{dayButtons.map(renderDateButton)}</div> : null}
              {weekButtons.length > 0 ? <div className="buttonSegment daySegment">{weekButtons.map(renderDateButton)}</div> : null}
              {laterButtons.length > 0 ? (
                <DialogMenuButton
                  className="laterMenu"
                  label="Later"
                  ariaLabel="Later dates"
                  title="Re-schedule to a later week, month or quarter"
                  align="end"
                  items={laterButtons.map((button) => ({
                    key: button.controlStr,
                    label: button.label,
                    title: button.description,
                    onSelect: (e) => handleButtonClick(e, button.controlStr, dateChangeFunctionToUse, button.sectionCodesToRefresh ?? []),
                  }))}
                />
              ) : null}
              <CalendarPicker
                onSelectDate={handleDateSelect}
                positionFunction={repositionCalendarForPicker}
                numberOfMonths={monthsToShow}
                resetDateToDefault={resetCalendar}
                startingSelectedDate={new Date()}
                shouldStartOpen={shouldStartCalendarOpen}
                iconClassName="fa-regular fa-calendar-plus"
                buttonText="Pick date"
              />
              {unscheduleButton ? renderActionButton(unscheduleButton) : null}
            </div>
          </div>

          {/* Actions: outcomes, then edits ---------------- */}
          <div className="taskDialogSection">
            <div className="taskDialogLabel">Actions</div>
            <div className="taskDialogControls taskActionControls">
              <div className="taskOutcomeButtons">
                {outcomeButtons.map((button) => renderActionButton(button, button.controlStr === 'completetask' ? 'primaryAction' : ''))}
              </div>
              <div className="taskEditButtons">
                {priorityButtons.length > 0 ? (
                  <div className="buttonSegment prioritySegment" role="group" aria-label="Priority">
                    {priorityButtons.map((button) => renderActionButton(button))}
                  </div>
                ) : null}
                <DialogMenuButton
                  className="changeTypeControl"
                  label="Line Type"
                  ariaLabel="Change line type"
                  title="Change the line type of this item"
                  items={PARAGRAPH_TYPE_CHOICES.map((choice) => ({
                    key: choice.value,
                    label: choice.label,
                    icon: choice.iconClass ? <i className={choice.iconClass} /> : choice.iconText ? <kbd>{choice.iconText}</kbd> : null,
                    onSelect: (event) => handleParagraphTypeChoice(event, choice.value),
                  }))}
                />
                {otherEditButtons.map((button) => renderActionButton(button))}
                {addButtons.map((button) => renderActionButton(button))}
              </div>
            </div>
          </div>

          {/* Last label row: INDENTED LINES. Close sits in the open editor's footer. */}
          <div className="taskDialogSection taskChildLinesSection">
            <div className="taskChildLinesLabel">
              <div className="taskDialogLabel">Indented lines</div>
            </div>
            <TaskChildrenEditor
              key={ID}
              filename={filename}
              content={savedContent ?? para?.content ?? ''}
              lineIndex={para?.lineIndex}
              isDesktop={isDesktop}
              editRequest={childrenEditRequest}
              onSaved={handleChildrenSaved}
              onRequestOpen={handleChildrenOpenRequest}
              onRequestClose={handleChildrenClose}
              open={childrenOpen}
              hasChild={Boolean(para?.hasChild)}
            />
          </div>
        </div>
      </dialog>
      {moveChooserOpen ? (
        <MoveToNoteDialog
          content={itemContent}
          onCancel={() => setMoveChooserOpen(false)}
          onMove={(fields) => {
            const pendingText = getPendingTextEdit()
            const sent = sendActionToPlugin(
              'moveToNote',
              {
                ...getMessageWithCurrentContent(),
                actionType: 'moveToNote',
                controlStr: 'movetonote',
                updatedContent: pendingText,
                sectionCodes: thisSectionCode ? [thisSectionCode] : [],
                ...fields,
              },
              'Move to note',
              true,
            )
            if (sent) {
              setMoveChooserOpen(false)
              closeDialog(false)
            }
            return sent
          }}
        />
      ) : null}
    </>
  )
}

export default DialogForTaskItems
