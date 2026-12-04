// @flow
//-----------------------------------------------------------------------------
// clickHandlers.js
// Handler functions for some dashboard clicks that come over the bridge.
// There are 4+ other clickHandler files now.
// The routing is in pluginToHTMLBridge.js/bridgeClickDashboardItem()
// Last updated 2026-11-03 for v2.6.0.b8 by @CursorAI for @jgclark
//-----------------------------------------------------------------------------

import {
  ALL_CALENDAR_SECTION_CODES,
  ALL_SECTION_DETAILS,
  DASHBOARD_SETTING_KEYS_NOT_REQUIRING_DISPLAY_OR_CONTENT_REFRESH,
  DASHBOARD_SETTING_KEY_SECTION_CODES,
  DASHBOARD_SETTING_KEYS_REQUIRING_ALL_ENABLED_SECTIONS_REFRESH,
  DASHBOARD_VISIBILITY_SETTING_TO_SECTION_CODE,
  SECTIONS_TO_REFRESH_AFTER_CHANGE_OF_VISIBILITY_OF_CALENDAR_SECTIONS,
  WEBVIEW_WINDOW_ID,
} from './constants'
import {
  cloneDashboardSettingsBeforeSave,
  getDashboardSettings,
  getDashboardSettingsDefaults,
  getListOfEnabledSections,
  getLogSettings,
  handlerResult,
  makeDashboardParas,
  rereadParagraph,
  setPluginData,
  validateMessageDataForHandler,
} from './dashboardHelpers'
import { loadDashboardPluginSettings, saveDashboardPluginSettings } from './dashboardPluginSettings'
import { normaliseDashboardNumberSettings } from './dashboardSettings'
import { prepareDashboardSettingsForSave } from './dashboardSettingsClean'
import { calculateNewDateStr } from './moveClickHandlers'
import { getActivePerspectiveDef } from './perspectiveHelpers'
import { resolvePerspectivesWhenDashboardSettingsWithoutPerspectivePayload } from './perspectiveSettingsOnDashboardSave'
import { resolveEditorOpenTypeForDashboardClick } from './preferredWindowType'
import { sectionCodesForNewReminder } from './reminderAddForm'
import { dashboardFolderFilterSettingsChanged } from './reviewsListSync'
import type { MessageDataObject, TActionOnReturn, TBridgeClickHandlerResult, TDashboardSettings, TReminderForDashboard, TSectionCode } from './types'
import { getDateStringFromCalendarFilename, getTodaysDateHyphenated, RE_DATE } from '@helpers/dateTime'
import { clo, JSP, logDebug, logError, logInfo, logTimer, logWarn, timer, compareObjects } from '@helpers/dev'
import { sendToHTMLWindow } from '@helpers/HTMLView'
import { coreAddChecklistToNoteHeading, coreAddTaskToNoteHeading } from '@helpers/NPAddItems'
import { smartOpenNoteInEditorFromFilename, smartShowLineInEditorFromFilename } from '@helpers/NPEditor'
import { cancelItem, completeItem, completeItemEarlier, deleteItem, findParaFromStringAndFilename } from '@helpers/NPParagraph'
import { getIndentLevelFromRawContent } from '@helpers/paragraph'
import { addAppleReminder, buildOpenTaskContentFromReminder, completeReminderById, deleteReminderById, mapCalendarItemToReminder, mapNotePlanPriorityToAppleReminder, parseLeadingPriorityFromReminderText, updateReminderById, type TUpdateAppleReminderParams } from '@helpers/NPReminders'
import { unscheduleItem } from '@helpers/NPScheduleItems'
import { generateCSSFromTheme } from '@helpers/NPThemeToCSS'
import { getLiveWindowRectFromWin, getWindowEmbedType, getWindowFromCustomId, isEmbeddedWindow, rectToString, storeWindowRect } from '@helpers/NPWindows'
import { cyclePriorityStateDown, cyclePriorityStateUp, smartPrependPara } from '@helpers/paragraph'
import { processChosenHeading } from '@helpers/userInput'

/****************************************************************************************************************************
 *                             NOTES
 ****************************************************************************************************************************
- Handlers should use the standard return type of TBridgeClickHandlerResult
- handlerResult() can be used to create the result object
- Types are defined in types.js
    - type TActionOnReturn = 'UPDATE_CONTENT' | 'REMOVE_LINE' | 'REFRESH_JSON' | 'START_DELAYED_REFRESH_TIMER' etc.

/****************************************************************************************************************************
 *                             Data types + constants
 ****************************************************************************************************************************/

const pluginID = 'jgclark.Dashboard' // pluginJson['plugin.id']
const windowCustomId = `${pluginID}.main`

/****************************************************************************************************************************
 *                             HANDLERS
 ****************************************************************************************************************************/

/**
 * Evaluate an arbitrary JS string in the plugin backend and return the result.
 * WARNING: DO NOT USE THIS FOR ANYTHING OTHER THAN TESTING.
 *
 * Why eval is used here at all: this is the backing handler for the Dashboard's
 * internal React test suite (src/react/components/testing/*.tests.js), which needs
 * to call arbitrary NotePlan API methods (e.g. Editor.openNoteByFilename(...)) from
 * the webview side to set up test fixtures. Writing a bespoke bridge handler for every
 * possible test setup operation isn't practical, so the test harness sends the JS as a
 * string and this function evals it in the backend JSContext, which has full NotePlan
 * API access (filesystem, DataStore, Editor, etc.).
 *
 * Reachability / risk: the Dashboard webview only ever loads this plugin's own bundled
 * local JS - no remote content, and no note content is eval'd or rendered unescaped
 * into the webview - so this can only be reached today by the plugin's own trusted test
 * code, or by an attacker who has *already* achieved script execution inside the webview
 * via some unrelated XSS bug. In that (currently hypothetical) scenario, this handler
 * would let them escalate from webview-only JS execution to the privileged backend
 * JSContext. The UI entry point for the test suite (Dashboard.jsx's `showDebugPanel`) is
 * already gated behind `_logLevel === 'DEV'` and the `FFlag_DebugPanel` feature flag, but
 * that only hides the *button* - the bridge handler itself had no runtime check, so
 * anything able to construct a bridge message could reach eval() regardless of dev mode.
 * The check below closes that gap by enforcing the same DEV + FFlag_DebugPanel gate here,
 * so it can't be bypassed by anything other than the debug test harness itself.
 *
 * @param {MessageDataObject} data
 * @returns
 */
export async function doEvaluateString(data: MessageDataObject): Promise<TBridgeClickHandlerResult> {
  const { stringToEvaluate } = data
  if (!stringToEvaluate) {
    logError('doEvaluateString', 'No stringToEvaluate provided')
    return handlerResult(false, [], { errorMsg: 'No stringToEvaluate provided', errorMessageLevel: 'ERROR' })
  }
  const { _logLevel } = await getLogSettings()
  const dashboardSettings = await getDashboardSettings()
  if (_logLevel !== 'DEV' || !dashboardSettings?.FFlag_DebugPanel) {
    logError('doEvaluateString', 'Refusing to eval: only available when _logLevel=DEV and FFlag_DebugPanel is enabled (dev/test builds only)')
    return handlerResult(false, [], { errorMsg: 'evaluateString is only available in DEV mode with the debug panel enabled', errorMessageLevel: 'ERROR' })
  }
  logDebug('doEvaluateString', `Evaluating string: "${stringToEvaluate}"`)
  // use JS eval to evaluate the string -- see the big comment above for why this is safe here
  try {
    const result = await eval(stringToEvaluate)
    return handlerResult(true, [], { result })
  } catch (error) {
    logError('doEvaluateString', error.message)
    return handlerResult(false, [], { errorMsg: error.message })
  }
}

/**
 * Prepend an open task to 'toFilename' Calendar note, using text we prompt the user for.
 * Note: It only writes to Calendar notes, as that's only what Dashboard needs.
 * @param {MessageDataObject} {actionType: addTask|addChecklist etc., toFilename:xxxxx}
 * @returns {TBridgeClickHandlerResult} result to be used by click result handler
 */
export async function doAddItem(data: MessageDataObject): Promise<TBridgeClickHandlerResult> {
  try {
    const config = await getDashboardSettings()
    // clo(data, 'data for doAddItem', 2)
    const { actionType, toFilename, userInputObj, sectionCodes } = data
    const { text, heading } = userInputObj || {}

    logDebug('doAddItem', `- actionType: ${actionType} to ${toFilename || ''} in section [${String(sectionCodes)}]]`)
    if (!toFilename) {
      throw new Error('doAddItem: No toFilename provided')
    }
    const todoType = actionType === 'addTask' ? 'task' : 'checklist'

    const calNoteDateStr = getDateStringFromCalendarFilename(toFilename, true)
    // logDebug('addTask', `= date ${calNoteDateStr}`)
    if (!calNoteDateStr) {
      throw new Error(`calNoteDateStr isn't defined for ${toFilename}`)
    }

    // We should have the text to add already, but if not, prompt the user for it
    const content = text ?? (await CommandBar.showInput(`Type the ${todoType} text to add`, `Add ${todoType} '%@' to ${calNoteDateStr}`))
    const destNote = DataStore.noteByFilename(toFilename, 'Calendar')
    if (!destNote) throw new Error(`doAddItem: No note found for ${toFilename}`)

    // Add text to the new location in destination note
    const newHeadingLevel = config.newTaskSectionHeadingLevel
    const headingToUse = heading ? await processChosenHeading(destNote, heading || '', newHeadingLevel) : config.newTaskSectionHeading

    if (actionType === 'addTask') {
      coreAddTaskToNoteHeading(destNote, headingToUse, content, newHeadingLevel, true)
    } else {
      coreAddChecklistToNoteHeading(destNote, headingToUse, content, newHeadingLevel, true)
    }
    // Note: updateCache is now done in previous function call

    // update just the section we've added to (expect a single-item array)
    return handlerResult(true, ['REFRESH_SECTION_IN_JSON'], { sectionCodes: sectionCodes })
  } catch (err) {
    logError('doAddItem', err.message)
    return handlerResult(false, [], { errorMsg: err.message })
  }
}

/**
 * Add a new Apple Reminder from the Reminders section heading button.
 * Dialog supplies text, list, and optional date/time.
 * Leading !!! / !! / ! in the text set Apple priority (high / medium / low) and are stripped from the title.
 * Dated today -> DT/TB; tomorrow -> DO; undated -> REM (caller refreshes those sections).
 *
 * Calendar create/clear-date lives in addAppleReminder() (@helpers/NPReminders).
 *
 * @param {MessageDataObject} data - actionType addReminder, userInputObj { text, list, date?, time? }
 * @returns {Promise<TBridgeClickHandlerResult>}
 */
export async function doAddReminder(data: MessageDataObject): Promise<TBridgeClickHandlerResult> {
  try {
    const { userInputObj } = data
    const text: string = (userInputObj && userInputObj.text) || ''
    const listName: string = (userInputObj && userInputObj.list) || ''
    const rawDate = userInputObj ? userInputObj.date : null
    const timeStr: string = (userInputObj && userInputObj.time) || ''

    const content = text.trim() !== '' ? text.trim() : await CommandBar.showInput('Type the Reminder text to add', "Add Reminder '%@'")
    if (!content || content.trim() === '') {
      throw new Error('doAddReminder: No reminder text provided')
    }
    if (!listName || listName.trim() === '') {
      throw new Error('doAddReminder: No Reminder List provided')
    }

    const { title: reminderTitle, notePlanPriority } = parseLeadingPriorityFromReminderText(content)
    if (!reminderTitle || reminderTitle.trim() === '') {
      throw new Error('doAddReminder: No reminder text provided after removing priority markers')
    }
    const applePriority = notePlanPriority > 0 ? mapNotePlanPriorityToAppleReminder(notePlanPriority) : null

    // Normalise optional date from calendarpicker (YYYY-MM-DD string, Date, or empty/null)
    let trimmedDate = ''
    if (rawDate instanceof Date && !isNaN(rawDate.getTime())) {
      trimmedDate = `${rawDate.getFullYear()}-${String(rawDate.getMonth() + 1).padStart(2, '0')}-${String(rawDate.getDate()).padStart(2, '0')}`
    } else if (typeof rawDate === 'string' && rawDate.trim() !== '') {
      trimmedDate = rawDate.trim()
    }
    const trimmedTime = typeof timeStr === 'string' ? timeStr.trim() : ''
    const listTrimmed = listName.trim()

    logDebug(
      'doAddReminder',
      `- adding reminder "${reminderTitle}" to list "${listTrimmed}" date=${trimmedDate || '(undated)'} time=${trimmedTime || '(none)'} notePlanPriority=${String(notePlanPriority)} applePriority=${String(applePriority ?? '(unset)')}`,
    )

    const created = await addAppleReminder({
      title: reminderTitle,
      list: listTrimmed,
      date: trimmedDate || undefined,
      time: trimmedTime || undefined,
      applePriority,
    })

    logDebug(
      'doAddReminder',
      `- created reminder id=${String(created.id || '')} date=${String(created.date || '')} isAllDay=${String(created.isAllDay)} occurences=${String((created.occurences && created.occurences.length) || 0)} priority=${String(created.priority ?? '')}`,
    )

    // Refresh only where this reminder will appear (sectionCodesForNewReminder).
    // Undated -> REM only. Including OVERDUE forced DataStore.listOverdueTasks() and made add feel slow.
    // Dates after tomorrow are not shown anywhere: success with no section refresh.
    const codesToRefresh = sectionCodesForNewReminder(trimmedDate, trimmedTime)
    logDebug('doAddReminder', `- sectionCodes to refresh: [${String(codesToRefresh)}] (from date=${trimmedDate || '(undated)'} time=${trimmedTime || '(none)'})`)
    if (codesToRefresh.length === 0) {
      return handlerResult(true, [], { sectionCodes: [] })
    }
    return handlerResult(true, ['REFRESH_SECTION_IN_JSON'], { sectionCodes: codesToRefresh })
  } catch (err) {
    logError('doAddReminder', err.message)
    return handlerResult(false, [], { errorMsg: err.message })
  }
}

/**
 * Add a new item anywhere, using the /quickAddTaskUnderHeading command from Quick Capture plugin.
 * Note: this uses the Quick Capture plugin's command, as it was available.
 * Ideally it would use a DynamicDialog instead, as that's more flexible and looks nicer, but we don't necessarily have a dropdown-select component that can scale to 1,000s of items.
 * Calls the doAddItem logic, once new filename is worked out.
 * Note: Ideally make it smarter than refreshing all enabled sections. But we have no feedback from the Quick Capture plugin so have nothing to go on.
 * @param {MessageDataObject} {date: .data.data.data, text: .data.data.}
 * @returns {TBridgeClickHandlerResult} result to be used by click result handler
 */
export async function doAddTaskAnywhere(): Promise<TBridgeClickHandlerResult> {
  logDebug('doAddTaskAnywhere', `starting. Just calling addTaskToNoteHeading().`)
  const res = await DataStore.invokePluginCommandByName('quick add task under heading', 'jgclark.QuickCapture') // with no args, this will prompt for the note, heading and text
  // we don't get a return value from the command, so we just return true
  return handlerResult(true, ['REFRESH_ALL_ENABLED_SECTIONS'], {})
}

/**
 * TEST: removed this as it was not hooked up to any UI element
 * Add a new item to a future date, using the date and text provided.
 * Calls the doAddItem logic, once new filename is worked out.
 * @param {MessageDataObject} {date: .data.data.data, text: .data.data.}
 * @returns {TBridgeClickHandlerResult} result to be used by click result handler
 */
// export async function doAddItemToFuture(data: MessageDataObject): Promise<TBridgeClickHandlerResult> {
//   try {
//     clo(data, `doAddItemToFuture starting with data`)
//     const { userInputObj } = data // "date": "2024-12-04T08:00:00.000Z",
//     if (!userInputObj) throw new Error('No userInputObj provided')
//     const { date, text } = userInputObj
//     if (!text) throw new Error(`No text was provided to addItemToFuture`)
//     if (!date) throw new Error(`No date was provided to addItemToFuture`)
//     const extension = DataStore.defaultFileExtension
//     const filename = `${moment(date).format(`YYYYMMDD`)}.${extension}`
//     data.toFilename = filename
//     data.actionType = 'addTask'
//     return await doAddItem(data)
//   } catch (error) {
//     logError('doAddItemToFuture', error.message)
//     return handlerResult(false, [], { errorMsg: error.message })
//   }
// }

/** After REMOVE_LINE_FROM_JSON, optionally ask the bridge to drop empty SEARCH/SAVEDSEARCH section objects. */
function removeLineSuccessActionsForSection(sectionCode: TSectionCode, ...extras: Array<TActionOnReturn>): Array<TActionOnReturn> {
  const actions: Array<TActionOnReturn> = ['REMOVE_LINE_FROM_JSON']
  if (sectionCode === 'SEARCH' || sectionCode === 'SAVEDSEARCH') {
    actions.push('REMOVE_SECTION_IF_EMPTY')
  }
  actions.push(...extras)
  return actions
}

/** Section codes that may need refresh after a reminder due-date change. */
const REMINDER_DATE_CHANGE_SECTIONS: Array<TSectionCode> = ['REM', 'DT', 'TB', 'DO', 'DY', 'OVERDUE']

/**
 * Merge the current item section with standard reminder date-change sections for refresh.
 * @param {?TSectionCode} sectionCode
 * @returns {Array<TSectionCode>}
 */
function reminderRefreshSectionCodes(sectionCode?: ?TSectionCode): Array<TSectionCode> {
  const codes = sectionCode ? [sectionCode] : []
  for (const code of REMINDER_DATE_CHANGE_SECTIONS) {
    if (!codes.includes(code)) {
      codes.push(code)
    }
  }
  return codes
}

/**
 * Validate reminder item data for bridge handlers.
 * @param {MessageDataObject} data
 * @param {string} handlerName
 * @returns {{ ok: true, data: { reminderId: string, sectionCode: TSectionCode, reminder: TReminderForDashboard } } | { ok: false, result: TBridgeClickHandlerResult }}
 */
function validateMessageDataForReminderHandler(
  data: MessageDataObject,
  handlerName: string,
): { ok: true, data: { reminderId: string, sectionCode: TSectionCode, reminder: TReminderForDashboard } } | { ok: false, result: TBridgeClickHandlerResult } {
  const reminderId = data.item?.reminder?.id
  const sectionCode = data.item?.sectionCode
  const reminder = data.item?.reminder
  if (!reminderId) {
    return { ok: false, result: handlerResult(false, [], { errorMsg: `${handlerName}: No reminder id on item` }) }
  }
  if (!sectionCode) {
    return { ok: false, result: handlerResult(false, [], { errorMsg: `${handlerName}: No sectionCode on item` }) }
  }
  if (!reminder) {
    return { ok: false, result: handlerResult(false, [], { errorMsg: `${handlerName}: No reminder on item` }) }
  }
  return { ok: true, data: { reminderId, sectionCode, reminder } }
}

/**
 * Map an updated CalendarItem reminder back to dashboard reminder shape, preserving list colour when known.
 * @param {TCalendarItem} calendarItem
 * @param {TReminderForDashboard} previousReminder
 * @returns {TReminderForDashboard}
 */
function mapUpdatedReminderForDashboard(calendarItem: TCalendarItem, previousReminder: TReminderForDashboard): TReminderForDashboard {
  const colorByTitle = previousReminder.listname && previousReminder.color ? { [previousReminder.listname]: previousReminder.color } : {}
  const mapped = mapCalendarItemToReminder(calendarItem, colorByTitle)
  return {
    ...mapped,
    // Explicit notes so clearing notes in EventKit is reflected (mapCalendarItemToReminder omits empty notes)
    notes: mapped.notes || '',
    color: mapped.color || previousReminder.color,
    listname: mapped.listname || previousReminder.listname,
  }
}

/**
 * Update a reminder title, notes, and/or due time from the edit dialog.
 * Leading !!! / !! / ! markers set Apple priority and are stripped from the stored title.
 * Setting a time on an undated reminder infers today's date (with an INFO log).
 * @param {MessageDataObject} data
 * @returns {Promise<TBridgeClickHandlerResult>}
 */
export async function doUpdateReminderContent(data: MessageDataObject): Promise<TBridgeClickHandlerResult> {
  const validated = validateMessageDataForReminderHandler(data, 'doUpdateReminderContent')
  if (!validated.ok) return validated.result
  const { reminderId, sectionCode, reminder } = validated.data
  try {
    const currentTitle = reminder.title || ''
    const currentTime = reminder.time || ''
    const currentNotes = reminder.notes || ''
    const updatedTitleRaw = data.updatedContent !== undefined ? data.updatedContent : currentTitle
    const updatedTimeRaw = data.updatedTime !== undefined ? data.updatedTime : undefined
    const updatedNotesRaw = data.updatedNotes !== undefined ? data.updatedNotes : undefined
    const titleChanged = updatedTitleRaw !== currentTitle
    const timeChanged = updatedTimeRaw !== undefined && updatedTimeRaw !== currentTime
    const notesChanged = updatedNotesRaw !== undefined && updatedNotesRaw !== currentNotes

    if (!titleChanged && !timeChanged && !notesChanged) {
      logDebug('doUpdateReminderContent', `No-op update for reminder id=${reminderId}`)
      return handlerResult(true, [])
    }

    const { title: parsedTitle, notePlanPriority } = parseLeadingPriorityFromReminderText(updatedTitleRaw)
    if (!parsedTitle || parsedTitle.trim() === '') {
      throw new Error('doUpdateReminderContent: Reminder text cannot be empty')
    }
    const applePriority = notePlanPriority > 0 ? mapNotePlanPriorityToAppleReminder(notePlanPriority) : 0

    const trimmedTime = timeChanged && typeof updatedTimeRaw === 'string' ? updatedTimeRaw.trim() : ''
    // Timed reminders require a due date; if undated and a non-empty time is set, schedule for today
    let inferredDateToday = false
    let dateToSet: ?string = undefined
    if (timeChanged && trimmedTime !== '' && !reminder.date) {
      dateToSet = getTodaysDateHyphenated()
      inferredDateToday = true
      logInfo('doUpdateReminderContent', `inferred today's date (${dateToSet}) when adding time "${trimmedTime}" to undated reminder id=${reminderId}`)
    }

    // Build params imperatively -- multiple conditional spreads trigger Flow [exponential-spread].
    const updateParams: TUpdateAppleReminderParams = {}
    if (titleChanged) {
      updateParams.title = parsedTitle
      updateParams.applePriority = applePriority
    }
    if (notesChanged) {
      updateParams.notes = typeof updatedNotesRaw === 'string' ? updatedNotesRaw : ''
    }
    if (timeChanged) {
      updateParams.time = trimmedTime
    }
    if (inferredDateToday && dateToSet) {
      updateParams.date = dateToSet
    }
    const calendarItem = await updateReminderById(reminderId, updateParams)
    if (!calendarItem) {
      return handlerResult(false, ['REFRESH_SECTION_IN_JSON'], {
        sectionCodes: [sectionCode],
        errorMsg: `Couldn't find reminder to update. I will refresh this section in case it has changed since the last refresh.`,
        errorMessageLevel: 'INFO',
      })
    }

    const updatedReminder = mapUpdatedReminderForDashboard(calendarItem, reminder)
    logDebug(
      'doUpdateReminderContent',
      `done for id=${reminderId} title="${updatedReminder.title || ''}" time=${String(updatedReminder.time ?? '-')} date=${String(updatedReminder.date ?? 'UNDATED')} notesChanged=${String(notesChanged)}`,
    )
    // Inferring a date can move the row between sections (REM -> DT/TB); refresh those sections
    if (inferredDateToday) {
      return handlerResult(true, ['REMOVE_LINE_FROM_JSON', 'REFRESH_SECTION_IN_JSON'], {
        updatedReminder,
        sectionCodes: reminderRefreshSectionCodes(sectionCode),
      })
    }
    return handlerResult(true, ['UPDATE_LINE_IN_JSON'], { updatedReminder, sectionCodes: [sectionCode] })
  } catch (err) {
    logError('doUpdateReminderContent', err.message)
    return handlerResult(false, ['REFRESH_SECTION_IN_JSON'], { sectionCodes: [sectionCode], errorMsg: err.message, errorMessageLevel: 'ERROR' })
  }
}

/**
 * Reschedule an Apple Reminder to a new due date, or clear its due date (`unsched`).
 * Optional updatedContent / updatedTime / updatedNotes from the dialog are applied before the date change.
 * @param {MessageDataObject} data
 * @returns {Promise<TBridgeClickHandlerResult>}
 */
export async function doRescheduleReminder(data: MessageDataObject): Promise<TBridgeClickHandlerResult> {
  const validated = validateMessageDataForReminderHandler(data, 'doRescheduleReminder')
  if (!validated.ok) return validated.result
  const { reminderId, sectionCode, reminder } = validated.data
  const controlStr = String(data.controlStr || '')
  const sectionCodes = reminderRefreshSectionCodes(sectionCode)

  try {
    if (data.updatedContent || data.updatedTime !== undefined || data.updatedNotes !== undefined) {
      const contentResult = await doUpdateReminderContent(data)
      if (!contentResult.success) {
        return contentResult
      }
    }

    if (controlStr === 'unsched') {
      const calendarItem = await updateReminderById(reminderId, { date: null })
      if (!calendarItem) {
        return handlerResult(false, ['REFRESH_SECTION_IN_JSON'], {
          sectionCodes,
          errorMsg: `Couldn't find reminder to unschedule. I will refresh the affected section(s).`,
          errorMessageLevel: 'INFO',
        })
      }
      logDebug('doRescheduleReminder', `cleared due date for id=${reminderId}`)
      return handlerResult(true, ['REMOVE_LINE_FROM_JSON', 'REFRESH_SECTION_IN_JSON'], { sectionCodes })
    }

    const config: TDashboardSettings = await getDashboardSettings()
    const startDateStr = getTodaysDateHyphenated()
    let newDateStr = calculateNewDateStr(controlStr, startDateStr, config, reminder.listname || 'Reminder', true)
    // useTodayDate makes 't' the word "today", which is right for a task line and wrong for EventKit.
    // With a time set, getDateObjFromDateTimeString("today HH:MM") throws a bare string (no .message),
    // so the dialog only shows the generic rescheduleReminder failure.
    if (newDateStr === 'today') newDateStr = getTodaysDateHyphenated()
    logDebug('doRescheduleReminder', `id=${reminderId} controlStr=${controlStr} -> ${newDateStr}`)

    const preserveTime = data.updatedTime !== undefined ? String(data.updatedTime).trim() : (reminder.time || '')
    const calendarItem = await updateReminderById(reminderId, {
      date: newDateStr,
      time: preserveTime,
    })
    if (!calendarItem) {
      return handlerResult(false, ['REFRESH_SECTION_IN_JSON'], {
        sectionCodes,
        errorMsg: `Couldn't find reminder to reschedule. I will refresh the affected section(s).`,
        errorMessageLevel: 'INFO',
      })
    }

    if (controlStr.match(RE_DATE)) {
      logDebug('doRescheduleReminder', `picked explicit date ${newDateStr} for id=${reminderId}`)
    }
    return handlerResult(true, ['REMOVE_LINE_FROM_JSON', 'REFRESH_SECTION_IN_JSON'], { sectionCodes })
  } catch (err) {
    const message = typeof err === 'string' ? err : err?.message || String(err)
    logError('doRescheduleReminder', message)
    return handlerResult(false, ['REFRESH_SECTION_IN_JSON'], { sectionCodes, errorMsg: message, errorMessageLevel: 'ERROR' })
  }
}

/**
 * Complete an Apple Reminder via Calendar.update (isCompleted = true), then remove its row from React state.
 * Uses REMOVE_LINE_FROM_JSON (not only section refresh): REM IDs are index-based, so a mid-list refresh
 * reuses StatusIcon instances whose local "done"/empty icon state would otherwise stick on the next row.
 * @param {MessageDataObject} data - must include item.reminder.id and item.sectionCode
 * @returns {Promise<TBridgeClickHandlerResult>}
 */
export async function doCompleteReminder(data: MessageDataObject): Promise<TBridgeClickHandlerResult> {
  try {
    const reminderId = data.item?.reminder?.id
    const sectionCode = data.item?.sectionCode
    if (!reminderId) {
      throw new Error('doCompleteReminder: No reminder id on item')
    }
    if (!sectionCode) {
      throw new Error('doCompleteReminder: No sectionCode on item')
    }
    const calendarItem = await completeReminderById(reminderId)
    if (!calendarItem) {
      logWarn('doCompleteReminder', `-> completeReminderById failed for id=${reminderId}`)
      return handlerResult(false, ['REFRESH_SECTION_IN_JSON'], {
        sectionCodes: [sectionCode],
        errorMsg: `Couldn't complete that reminder. I will refresh this Section; please then try again.`,
        errorMessageLevel: 'INFO',
      })
    }
    logDebug('doCompleteReminder', `done for id=${reminderId} ("${calendarItem.title || ''}") in section ${sectionCode}`)
    return handlerResult(true, ['REMOVE_LINE_FROM_JSON'], { sectionCodes: [sectionCode] })
  } catch (err) {
    logError('doCompleteReminder', err.message)
    const sectionCode = data.item?.sectionCode
    if (sectionCode) {
      return handlerResult(false, ['REFRESH_SECTION_IN_JSON'], { sectionCodes: [sectionCode], errorMsg: err.message, errorMessageLevel: 'ERROR' })
    }
    return handlerResult(false, [], { errorMsg: err.message })
  }
}

/**
 * Delete an Apple Reminder via Calendar.remove, then remove its row from React state.
 * Same REMOVE_LINE_FROM_JSON rationale as doCompleteReminder (stable mid-list removal).
 * @param {MessageDataObject} data - must include item.reminder.id and item.sectionCode
 * @returns {Promise<TBridgeClickHandlerResult>}
 */
export async function doDeleteReminder(data: MessageDataObject): Promise<TBridgeClickHandlerResult> {
  try {
    const reminderId = data.item?.reminder?.id
    const sectionCode = data.item?.sectionCode
    if (!reminderId) {
      throw new Error('doDeleteReminder: No reminder id on item')
    }
    if (!sectionCode) {
      throw new Error('doDeleteReminder: No sectionCode on item')
    }
    const calendarItem = await deleteReminderById(reminderId)
    if (!calendarItem) {
      logWarn('doDeleteReminder', `-> reminderByID returned nothing for id=${reminderId}`)
      return handlerResult(false, ['REFRESH_SECTION_IN_JSON'], {
        sectionCodes: [sectionCode],
        errorMsg: `Couldn't find reminder to delete. I will refresh this section, then please try again.`,
        errorMessageLevel: 'WARN',
      })
    }
    logDebug('doDeleteReminder', `done for id=${reminderId} ("${calendarItem.title || ''}") in section ${sectionCode}`)
    return handlerResult(true, ['REMOVE_LINE_FROM_JSON'], { sectionCodes: [sectionCode] })
  } catch (err) {
    logError('doDeleteReminder', err.message)
    const sectionCode = data.item?.sectionCode
    if (sectionCode) {
      return handlerResult(false, ['REFRESH_SECTION_IN_JSON'], { sectionCodes: [sectionCode], errorMsg: err.message, errorMessageLevel: 'ERROR' })
    }
    return handlerResult(false, [], { errorMsg: err.message })
  }
}

/**
 * Convert an Apple Reminder to an open task prepended to today's daily note, then delete the reminder.
 * Carries notes, location (@mention), date (>YYYY-MM-DD), time (at HH:MM), and priority markers when set.
 * @param {MessageDataObject} data - must include item.reminder and item.sectionCode
 * @returns {Promise<TBridgeClickHandlerResult>}
 */
export async function doConvertReminderToTask(data: MessageDataObject): Promise<TBridgeClickHandlerResult> {
  try {
    const reminder = data.item?.reminder
    const reminderId = reminder?.id
    const sectionCode = data.item?.sectionCode
    const sectionCodes: Array<TSectionCode> = data.sectionCodes && data.sectionCodes.length > 0
      ? data.sectionCodes
      : sectionCode
        ? [sectionCode, 'DT']
        : ['DT']

    if (!reminder || !reminderId) {
      throw new Error('doConvertReminderToTask: No reminder id on item')
    }
    if (!sectionCode) {
      throw new Error('doConvertReminderToTask: No sectionCode on item')
    }

    const todayDateStr = getTodaysDateHyphenated()
    const todayNote = DataStore.calendarNoteByDateString(todayDateStr)
    if (!todayNote) {
      throw new Error(`doConvertReminderToTask: Could not open today's daily note (${todayDateStr})`)
    }

    const taskContent = buildOpenTaskContentFromReminder(reminder)
    if (!taskContent) {
      throw new Error('doConvertReminderToTask: Reminder has no content to convert')
    }

    smartPrependPara(todayNote, taskContent, 'open')
    DataStore.updateCache(todayNote, true)

    const deleted = await deleteReminderById(reminderId)
    if (!deleted) {
      logWarn('doConvertReminderToTask', `task prepended but reminderByID returned nothing for id=${reminderId}; refreshing sections`)
      return handlerResult(false, ['REFRESH_SECTION_IN_JSON'], {
        sectionCodes,
        errorMsg: `Created the task in today's note, but couldn't delete the reminder. I will refresh these sections.`,
        errorMessageLevel: 'WARN',
      })
    }

    logDebug('doConvertReminderToTask', `converted id=${reminderId} -> today note content="${taskContent.slice(0, 60)}"`)
    return handlerResult(true, ['REMOVE_LINE_FROM_JSON', 'REFRESH_SECTION_IN_JSON'], { sectionCodes })
  } catch (err) {
    logError('doConvertReminderToTask', err.message)
    const sectionCode = data.item?.sectionCode
    const sectionCodes: Array<TSectionCode> = data.sectionCodes && data.sectionCodes.length > 0
      ? data.sectionCodes
      : sectionCode
        ? [sectionCode]
        : []
    if (sectionCodes.length > 0) {
      return handlerResult(false, ['REFRESH_SECTION_IN_JSON'], { sectionCodes, errorMsg: err.message, errorMessageLevel: 'ERROR' })
    }
    return handlerResult(false, [], { errorMsg: err.message })
  }
}

/**
 * Info toast when a complete click cannot find the task in the note.
 * Includes the first 20 characters of the task so it is clear which one failed.
 * @param {string} taskContent
 * @returns {string}
 */
export function couldNotFindTaskToCompleteMessage(taskContent: string): string {
  const snippet = String(taskContent ?? '').slice(0, 20)
  return `Couldn't find task '${snippet}' to complete. I will refresh this Section in case it has changed since the last refresh.`
}

/**
 * Complete the task in the actual Note.
 * @param {MessageDataObject} data - The data object containing information for content update.
 * @returns {TBridgeClickHandlerResult} The result of the content update operation.
 */
export async function doCompleteTask(data: MessageDataObject): Promise<TBridgeClickHandlerResult> {
  const validated = validateMessageDataForHandler(data, 'doCompleteTask')
  if (!validated.ok) return validated.result
  const { filename, content, item, sectionCode } = validated.data
  // clo(item, `doCompleteTask -> item`)
  const completedParagraph = await completeItem(filename, content)
  // clo(completedParagraph, `doCompleteTask -> completedParagraph`)

  if (typeof completedParagraph === 'boolean') {
    logWarn('doCompleteTask', `-> failed. Perhaps the task was modified in NotePlan since the last time the Dashboard was refreshed?`)
    return handlerResult(false, ['REFRESH_SECTION_IN_JSON'], { sectionCodes: [sectionCode], errorMsg: couldNotFindTaskToCompleteMessage(content), errorMessageLevel: 'INFO' })
  } else {
    // Send instructions to update the window
    // Note: Do not recount all notes here: that scan blocks REMOVE_LINE.
    // The header is bumped via INCREMENT_DONE_COUNT; the next section refresh rebuilds todaysChangedNoteList.json.
    logDebug('doCompleteTask', `done for ${item?.ID || 'unknown'} in section ${item?.sectionCode || 'unknown'}`)
    return handlerResult(true, removeLineSuccessActionsForSection(sectionCode, 'INCREMENT_DONE_COUNT'), { updatedParagraph: completedParagraph, sectionCodes: [sectionCode] })
  }
}

/**
 * Complete the task in the actual Note, but with the date it was scheduled for.
 * @param {MessageDataObject} data - The data object containing information for content update.
 * @returns {TBridgeClickHandlerResult} The result of the content update operation.
 */
export async function doCompleteTaskThen(data: MessageDataObject): Promise<TBridgeClickHandlerResult> {
  const validated = validateMessageDataForHandler(data, 'doCompleteTaskThen')
  if (!validated.ok) return validated.result
  const { filename, content, item, sectionCode } = validated.data
  const completedParagraph = await completeItemEarlier(filename, content)
  if (typeof completedParagraph === 'boolean') {
    logWarn('doCompleteTaskThen', `-> failed. Perhaps the task was modified in NotePlan since the last time the Dashboard was refreshed?`)
    return handlerResult(false, ['REFRESH_SECTION_IN_JSON'], { sectionCodes: [sectionCode], errorMsg: couldNotFindTaskToCompleteMessage(content), errorMessageLevel: 'INFO' })
  } else {
    logDebug('doCompleteTaskThen', `done for ${item?.ID || 'unknown'} in section ${item?.sectionCode || 'unknown'}`)
    // Send instructions to update the window
    return handlerResult(true, removeLineSuccessActionsForSection(sectionCode), { updatedParagraph: completedParagraph, sectionCodes: [sectionCode] })
  }
}

/**
 * Cancel the task in the actual Note.
 * @param {MessageDataObject} data - The data object containing information for content update.
 * @returns {TBridgeClickHandlerResult} The result of the content update operation.
 */
export function doCancelTask(data: MessageDataObject): TBridgeClickHandlerResult {
  const validated = validateMessageDataForHandler(data, 'doCancelTask')
  if (!validated.ok) return validated.result
  const { filename, content, item, sectionCode } = validated.data
  let res = cancelItem(filename, content)
  let updatedParagraph = null
  const possiblePara = findParaFromStringAndFilename(filename, content)
  if (typeof possiblePara === 'boolean') {
    res = false
    logWarn('doCancelTask', `-> failed. Perhaps the task was modified in NotePlan since the last time the Dashboard was refreshed?`)
    return handlerResult(false, ['REFRESH_SECTION_IN_JSON'], { sectionCodes: [sectionCode], errorMsg: `Couldn't cancel task. I will refresh this Section; please then try again.`, errorMessageLevel: 'WARN' })
  } else {
    updatedParagraph = possiblePara || {}
    logDebug('doCancelTask', `done for ${item?.ID || 'unknown'} in section ${item?.sectionCode || 'unknown'}`)
    // Send instructions to update the window
    return handlerResult(true, removeLineSuccessActionsForSection(sectionCode), { updatedParagraph, sectionCodes: [sectionCode] })
  }
}

/**
 * Complete the checklist in the actual Note.
 * @param {MessageDataObject} data - The data object containing information for content update.
 * @returns {TBridgeClickHandlerResult} The result of the content update operation.
 */
export async function doCompleteChecklist(data: MessageDataObject): Promise<TBridgeClickHandlerResult> {
  const validated = validateMessageDataForHandler(data, 'doCompleteChecklist')
  if (!validated.ok) return validated.result
  const { filename, content, item, sectionCode } = validated.data
  const updatedParagraph = await completeItem(filename, content)
  if (typeof updatedParagraph === 'boolean') {
    logWarn('doCompleteChecklist', `-> failed. Perhaps the checklist was modified in NotePlan since the last time the Dashboard was refreshed?`)
    return handlerResult(false, ['REFRESH_SECTION_IN_JSON'], { sectionCodes: [sectionCode], errorMsg: `Couldn't complete checklist. I will refresh this Section; please then try again.`, errorMessageLevel: 'WARN' })
  } else {
    logDebug('doCompleteChecklist', `done for ${item?.ID || 'unknown'} in section ${item?.sectionCode || 'unknown'}`)
    // Send instructions to update the window
    return handlerResult(true, removeLineSuccessActionsForSection(sectionCode), { updatedParagraph: updatedParagraph || {}, sectionCodes: [sectionCode] })
  }
}

/**
 * Delete the item in the actual Note.
 * TODO: extend to delete sub-items as well if wanted.
 * @param {MessageDataObject} data - The data object containing information for content update.
 * @returns {TBridgeClickHandlerResult} The result of the content update operation.
 */
export async function doDeleteItem(data: MessageDataObject): Promise<TBridgeClickHandlerResult> {
  const validated = validateMessageDataForHandler(data, 'doDeleteItem')
  if (!validated.ok) return validated.result
  const { filename, content, sectionCode } = validated.data
  // logDebug('doDeleteItem', `Starting with "${String(content)}" and will ideally update section ${String(sectionCode)}`)
  // Grab a copy of the paragraph before deleting it, so React can remove the right line. (It's not aware the paragraph has disappeared on the back end.)
  const updatedParagraph = findParaFromStringAndFilename(filename, content)
  const res = await deleteItem(filename, content)
  if (res) {
    logDebug('doDeleteItem', `-> success`)
    return handlerResult(true, removeLineSuccessActionsForSection(sectionCode), { updatedParagraph: updatedParagraph || {}, sectionCodes: [sectionCode] })
  } else {
    logWarn('doDeleteItem', `-> failed. Perhaps the item was modified in NotePlan since the last time the Dashboard was refreshed?`)
    return handlerResult(false, ['REFRESH_SECTION_IN_JSON'], { sectionCodes: [sectionCode], errorMsg: `Couldn't delete item. I will refresh this section, then please try again.`, errorMessageLevel: 'WARN' })
  }
}

/**
 * Cancel the checklist in the actual Note.
 * @param {MessageDataObject} data - The data object containing information for content update.
 * @returns {TBridgeClickHandlerResult} The result of the content update operation.
 */
export function doCancelChecklist(data: MessageDataObject): TBridgeClickHandlerResult {
  const validated = validateMessageDataForHandler(data, 'doCancelChecklist')
  if (!validated.ok) return validated.result
  const { filename, content, sectionCode } = validated.data
  let res = cancelItem(filename, content)
  let updatedParagraph = null
  const possiblePara = findParaFromStringAndFilename(filename, content)
  if (typeof possiblePara === 'boolean') {
    res = false
    logWarn('doCancelChecklist', `-> failed. Perhaps the checklist was modified in NotePlan since the last time the Dashboard was refreshed?`)
    return handlerResult(false, ['REFRESH_SECTION_IN_JSON'], { sectionCodes: [sectionCode], errorMsg: `Couldn't cancel checklist. I will refresh this section, then please try again.`, errorMessageLevel: 'WARN' })
  } else {
    updatedParagraph = possiblePara || {}
    logDebug('doCancelChecklist', `-> success`)
    return handlerResult(true, removeLineSuccessActionsForSection(sectionCode), { updatedParagraph, sectionCodes: [sectionCode] })
  }
}

/**
 * Updates content based on provided data.
 * @param {MessageDataObject} data - The data object containing information for content update.
 * @returns {TBridgeClickHandlerResult} The result
 */
export function doContentUpdate(data: MessageDataObject): TBridgeClickHandlerResult {
  const validated = validateMessageDataForHandler(data, 'doContentUpdate')
  if (!validated.ok) return validated.result
  const { filename, content, sectionCode } = validated.data
  try {
    const { updatedContent } = data
    logDebug('doContentUpdate', `updatedContent: {${updatedContent || ''}}`)
    // No-op when React sent updateItemContent without a real change (Enter / Update / dirty-flag races).
    // Returning success avoids the ERROR banner + section refresh from #778.
    if (!updatedContent || updatedContent === content) {
      logDebug('doContentUpdate', `No-op content update (missing or unchanged); skipping`)
      return handlerResult(true, [])
    }

    const para = findParaFromStringAndFilename(filename, content)
    if (!para) {
      throw new Error(`No para found for filename '${filename}' and content {${content}}`)
    }

    para.content = updatedContent
    if (para.note) {
      para.note.updateParagraph(para)
    } else {
      throw new Error(`No para.note found for filename '${filename}' and content {${content}}`)
    }

    // children() on the object just written is stale (see rereadParagraph)
    return handlerResult(true, ['UPDATE_LINE_IN_JSON'], { updatedParagraph: makeDashboardParas([rereadParagraph(para)])[0] })
  } catch (error) {
    logError('doContentUpdate', error.message)
    return handlerResult(false, ['REFRESH_SECTION_IN_JSON'], { sectionCodes: [sectionCode], errorMsg: `${error.message}. I will refresh this Section; please then try again.`, errorMessageLevel: 'ERROR' })
  }
}

const CHANGEABLE_PARAGRAPH_TYPES = ['open', 'checklist', 'list', 'quote', 'text']

/**
 * Paragraph types the task dialog's Change type menu can apply.
 * @param {string} value
 * @returns {boolean}
 */
function isChangeableParagraphType(value: string): boolean {
  return CHANGEABLE_PARAGRAPH_TYPES.indexOf(value) !== -1
}

/**
 * Change a paragraph to one of the types offered by the task dialog.
 * The target type arrives as controlStr.
 * @param {MessageDataObject} data - The data object containing item info
 * @returns {TBridgeClickHandlerResult} The result
 */
export function doChangeParagraphType(data: MessageDataObject): TBridgeClickHandlerResult {
  try {
    const validated = validateMessageDataForHandler(data, 'doChangeParagraphType')
    if (!validated.ok) return validated.result
    const { filename, content, sectionCode, controlStr } = validated.data
    logDebug('doChangeParagraphType', `starting for "${content}" in filename: ${filename} for section ${sectionCode}`)

    // V1: original from v0.x
    // const updatedType = doToggleType(filename, content)

    // V2: move most of doToggleType() into here, as we need access to the full para
    // find para
    const possiblePara: TParagraph | boolean = findParaFromStringAndFilename(filename, content)
    if (typeof possiblePara === 'boolean') {
      throw new Error('doChangeParagraphType: no para found', { cause: { filename, content, sectionCode } })
    }

    const requestedType = String(controlStr || '')
    if (!isChangeableParagraphType(requestedType)) {
      throw new Error(`doChangeParagraphType: unsupported type '${requestedType}'`, { cause: { filename, content, sectionCode } })
    }

    // Get the paragraph to change
    const updatedParagraph = possiblePara
    const thisNote = updatedParagraph.note
    if (!thisNote) throw new Error(`Could not get note for filename ${filename}`, { cause: { filename, content, sectionCode } })
    const existingType = updatedParagraph.type
    logDebug('doChangeParagraphType', `changing type from ${existingType} to ${requestedType} in filename: ${filename}`)
    if (existingType === requestedType) {
      logDebug('doChangeParagraphType', `already ${existingType}; skipping`)
      return handlerResult(true, [])
    }
    // Cast: requestedType is checked against CHANGEABLE_PARAGRAPH_TYPES, which are ParagraphType values.
    updatedParagraph.type = (requestedType: any)
    logDebug('doChangeParagraphType', `-> ${requestedType}`)
    thisNote.updateParagraph(updatedParagraph)
    DataStore.updateCache(thisNote, false)

    // Refresh the whole section, as we might want to filter out the new item type from the display
    return handlerResult(true, ['REFRESH_SECTION_IN_JSON'], { updatedParagraph: updatedParagraph, sectionCodes: [sectionCode] })
  } catch (error) {
    logError('doChangeParagraphType', error.message)
    const sectionCode = data.item?.sectionCode || error.cause?.sectionCode
    return handlerResult(false, sectionCode ? ['REFRESH_SECTION_IN_JSON'] : [], { sectionCodes: sectionCode ? [sectionCode] : undefined, errorMsg: error.message, errorMessageLevel: 'ERROR' })
  }
}

/**
 * The paragraph a new comment should follow: the parent, or its last descendant so existing children stay above it.
 * @param {TParagraph} parentPara
 * @returns {TParagraph}
 */
function paragraphToInsertCommentAfter(parentPara: TParagraph): TParagraph {
  const children = parentPara.children() || []
  let last = parentPara
  for (const child of children) {
    if (child && typeof child.lineIndex === 'number' && child.lineIndex > last.lineIndex) last = child
  }
  return last
}

/**
 * Text of a comment line with a list or quote marker removed, so we can find the paragraph after NotePlan parses it.
 * @param {string} line
 * @returns {string}
 */
function commentLineBody(line: string): string {
  if (line.startsWith('- ')) return line.slice(2)
  if (line.startsWith('> ')) return line.slice(2)
  if (line.startsWith('>')) return line.slice(1).trimStart()
  return line
}

/**
 * True when this paragraph is the comment line we just inserted.
 * NotePlan may keep the marker in content, or move it into the paragraph type and leave only the body.
 * @param {TParagraph} para
 * @param {string} line - the comment line as typed, without the indent we add
 * @returns {boolean}
 */
function paragraphIsInsertedComment(para: TParagraph, line: string): boolean {
  const raw = String(para.rawContent || '')
  const body = String(para.content || '')
  const markerStripped = commentLineBody(line)
  return body === line || body === markerStripped || raw.endsWith(line) || (markerStripped !== '' && raw.endsWith(markerStripped))
}

/**
 * Add one or more indented paragraphs under the item (a comment).
 * The comment text arrives in userInputObj.commentText, not updatedContent, so a pending edit of the item itself still applies first.
 * Leading tabs are part of the inserted text. Setting .indents and then updateParagraph keeps the indent for plain text,
 * but drops it when the line is recognized as a list (`-`) or a quote (`>`).
 * @param {MessageDataObject} data
 * @returns {Promise<TBridgeClickHandlerResult>}
 */
export async function doAddComment(data: MessageDataObject): Promise<TBridgeClickHandlerResult> {
  const validated = validateMessageDataForHandler(data, 'doAddComment')
  if (!validated.ok) return validated.result
  const { filename, content, sectionCode } = validated.data
  const commentInput = data.userInputObj
  const rawComment = commentInput && typeof commentInput.commentText === 'string' ? commentInput.commentText : ''
  const lines = rawComment.split('\n').map((line) => line.trim()).filter((line) => line !== '')
  if (lines.length === 0) {
    logWarn('doAddComment', 'No comment text')
    return handlerResult(false, [], { errorMsg: 'Type a comment to add under this item.', errorMessageLevel: 'WARN' })
  }

  const possiblePara = findParaFromStringAndFilename(filename, content)
  if (typeof possiblePara === 'boolean' || !possiblePara) {
    logWarn('doAddComment', `unable to find para {${content}} in filename ${filename}`)
    return handlerResult(false, ['REFRESH_SECTION_IN_JSON'], { sectionCodes: [sectionCode], errorMsg: `Unable to find para "${content}" in filename: "${filename}". I will refresh this section, then please try again.`, errorMessageLevel: 'WARN' })
  }
  const note = possiblePara.note
  if (!note) {
    return handlerResult(false, ['REFRESH_SECTION_IN_JSON'], { sectionCodes: [sectionCode], errorMsg: `Could not get note for filename ${filename}.`, errorMessageLevel: 'ERROR' })
  }

  try {
    const parentIndents = Math.max(
      typeof possiblePara.indents === 'number' ? possiblePara.indents : 0,
      getIndentLevelFromRawContent(String(possiblePara.rawContent || '')),
    )
    const childIndents = parentIndents + 1
    const indentPrefix = '\t'.repeat(childIndents)
    let anchor = paragraphToInsertCommentAfter(possiblePara)
    for (const line of lines) {
      const insertedAt = anchor.lineIndex + 1
      // Tabs go in the inserted text. updateParagraph after setting .indents rewrites list and quote lines without them.
      // The API is typed as void but resolves asynchronously in the app.
      await note.insertParagraphAfterParagraph(`${indentPrefix}${line}`, anchor, 'text')
      const newPara = note.paragraphs[insertedAt]
      if (!newPara || !paragraphIsInsertedComment(newPara, line)) {
        throw new Error(`Inserted comment was not found under "${content}"`)
      }
      anchor = newPara
    }
    DataStore.updateCache(note, false)
    logDebug('doAddComment', `added ${lines.length} comment line(s) under "${content}" at indent ${childIndents}`)
    return handlerResult(true, ['UPDATE_LINE_IN_JSON', 'REFRESH_SECTION_IN_JSON'], {
      updatedParagraph: makeDashboardParas([rereadParagraph(possiblePara)])[0],
      sectionCodes: [sectionCode],
    })
  } catch (error) {
    logError('doAddComment', error.message)
    return handlerResult(false, ['REFRESH_SECTION_IN_JSON'], { sectionCodes: [sectionCode], errorMsg: `${error.message}. I will refresh this Section; please then try again.`, errorMessageLevel: 'ERROR' })
  }
}

/**
 * Send a request to unscheduleItem to plugin
 * @param {MessageDataObject} data - The data object containing item info
 * @returns {TBridgeClickHandlerResult} The result
 */
export function doUnscheduleItem(data: MessageDataObject): TBridgeClickHandlerResult {
  const validated = validateMessageDataForHandler(data, 'doUnscheduleItem')
  if (!validated.ok) return validated.result
  const { filename, content, sectionCode } = validated.data
  const updatedContent = unscheduleItem(filename, content)
  logDebug('doUnscheduleItem', `-> ${String(updatedContent)}`)

  // find the updated para
  const updatedParagraph: TParagraph | boolean = findParaFromStringAndFilename(filename, updatedContent)
  if (typeof updatedParagraph === 'boolean') {
    logError(`doUnscheduleItem`, `couldn't find para for filename ${filename} and content ${updatedContent}. Will update current section ${sectionCode}`)

    return handlerResult(false, ['REFRESH_SECTION_IN_JSON'], { sectionCodes: [sectionCode], errorMsg: `Unable to find para "${content}" in filename: "${filename}". I will refresh this section, then please try again.`, errorMessageLevel: 'WARN' })
  } else {
    logDebug('doUnscheduleItem', `- found updated paragraph, and will update display of the item and section ${sectionCode}`)
    // Now ask to update this line in the display
    return handlerResult(true, ['UPDATE_LINE_IN_JSON', 'REFRESH_SECTION_IN_JSON'], { updatedParagraph: makeDashboardParas([updatedParagraph])[0], sectionCodes: [sectionCode] })
  }
}

// Send a request to cyclePriorityStateUp to plugin
export function doCyclePriorityStateUp(data: MessageDataObject): TBridgeClickHandlerResult {
  const validated = validateMessageDataForHandler(data, 'doCyclePriorityStateUp')
  if (!validated.ok) return validated.result
  const { filename, content, sectionCode } = validated.data

  // Get full TParagraph to work on
  const para = findParaFromStringAndFilename(filename, content)
  if (para && typeof para !== 'boolean') {
    // logDebug('doCyclePriorityStateUp', `will cycle priority on para {${paraContent}}`)
    // Note: next 2 lines have to be this way around, otherwise a race condition
    const updatedContent = cyclePriorityStateUp(para)
    para.content = updatedContent
    logDebug('doCyclePriorityStateUp', `cycling priority -> {${JSP(updatedContent)}}`)

    // Now ask to update this line in the display. Re-read so a shorter priority marker
    // does not leave children() reporting a phantom child on the next line.
    return handlerResult(true, ['UPDATE_LINE_IN_JSON'], { updatedParagraph: makeDashboardParas([rereadParagraph(para)])[0] })
  } else {
    logWarn('doCyclePriorityStateUp', `-> unable to find para {${content}} in filename ${filename}`)
    return handlerResult(false, ['REFRESH_SECTION_IN_JSON'], { sectionCodes: [sectionCode], errorMsg: `Unable to find para "${content}" in filename: "${filename}". I will refresh this section, then please try again.`, errorMessageLevel: 'WARN' })
  }
}

// Send a request to cyclePriorityStateDown to plugin
export function doCyclePriorityStateDown(data: MessageDataObject): TBridgeClickHandlerResult {
  const validated = validateMessageDataForHandler(data, 'doCyclePriorityStateDown')
  if (!validated.ok) return validated.result
  const { filename, content, sectionCode } = validated.data
  // Get para
  const para = findParaFromStringAndFilename(filename, content)
  if (para && typeof para !== 'boolean') {
    // const paraContent = para.content ?? 'error'
    // logDebug('doCyclePriorityStateDown', `will cycle priority on para {${paraContent}}`)
    // Note: next 2 lines have to be this way around, otherwise a race condition
    // const newPriority = (getTaskPriority(paraContent) - 1) % 5
    const updatedContent = cyclePriorityStateDown(para)
    para.content = updatedContent
    logDebug('doCyclePriorityStateDown', `cycling priority -> {${updatedContent}}`)

    // Now ask to update this line in the display. Re-read so a shorter priority marker
    // does not leave children() reporting a phantom child on the next line.
    return handlerResult(true, ['UPDATE_LINE_IN_JSON'], { updatedParagraph: makeDashboardParas([rereadParagraph(para)])[0] })
  } else {
    logWarn('doCyclePriorityStateDown', `-> unable to find para {${content}} in filename ${filename}`)
    return handlerResult(false, ['REFRESH_SECTION_IN_JSON'], { sectionCodes: [sectionCode], errorMsg: `Unable to find para "${content}" in filename: "${filename}". I will refresh this section, then please try again.`, errorMessageLevel: 'WARN' })
  }
}

/**
 * Persist the live floating-window Rect for the Dashboard (size and position).
 * Invoked from WebView after a debounced resize or onViewWillDisappear, and from plugin-side
 * show/refresh paths so pure moves still save even when the WebView is already null.
 * @returns {TBridgeClickHandlerResult}
 */
export function doWindowResized(): TBridgeClickHandlerResult {
  logDebug('doWindowResized', `windowResized triggered on plugin side for '${windowCustomId}'`)
  const thisWin = getWindowFromCustomId(windowCustomId)
  if (thisWin !== false) {
    // Main Window / Split View panes have no independent windowRect (API returns {}).
    if (isEmbeddedWindow(thisWin)) {
      logDebug('doWindowResized', `-> skipping save: '${windowCustomId}' is '${getWindowEmbedType(thisWin)}' (embedded pane)`)
      return handlerResult(true)
    }
    const rect = getLiveWindowRectFromWin(thisWin)
    if (rect) {
      logDebug('doWindowResized', `-> saving rect: ${rectToString(rect)} to pref`)
      storeWindowRect(windowCustomId)
      return handlerResult(true)
    }
    logDebug('doWindowResized', `-> no live rect for '${windowCustomId}' (type '${getWindowEmbedType(thisWin) || 'unknown'}'), not saving`)
    return handlerResult(true)
  } else {
    logWarn('doWindowResized', `-> could not find window '${windowCustomId}'`)
  }
  return handlerResult(false, [], { errorMsg: 'Could not get window from customId', errorMessageLevel: 'ERROR' })
}

/**
 * Handle a show note call by opening the note in the Editor (split when Dashboard is in main/split mode).
 * Note: use the showLine... variant of this (below) where possible
 * @param {MessageDataObject} data - The data object containing information for content update.
 * @returns {TBridgeClickHandlerResult} The result of the content update operation.
*/
export async function doShowNoteInEditorFromFilename(data: MessageDataObject): Promise<TBridgeClickHandlerResult> {
  const validated = validateMessageDataForHandler(data, 'doShowNoteInEditorFromFilename')
  if (!validated.ok) return validated.result
  const { filename, modifierKey } = validated.data
  const config = await getDashboardSettings()
  const openType = resolveEditorOpenTypeForDashboardClick(modifierKey, config?.preferredWindowType)
  logDebug('doShowNoteInEditorFromFilename', `opening '${filename}' as ${openType} (modifierKey=${String(modifierKey)}, preferredWindowType=${String(config?.preferredWindowType)})`)
  const result = await smartOpenNoteInEditorFromFilename(filename, openType)
  return handlerResult(result)
}

/**
 * Handle a show note call by opening the note in the Editor (split when Dashboard is in main/split mode).
 * Note: use the showLine... variant of this (below) where possible
 * @param {MessageDataObject} data - The data object containing information for content update.
 * @returns {TBridgeClickHandlerResult} The result of the content update operation.
*/
export async function doShowNoteInEditorFromTitle(data: MessageDataObject): Promise<TBridgeClickHandlerResult> {
  const validated = validateMessageDataForHandler(data, 'doShowNoteInEditorFromTitle')
  if (!validated.ok) return validated.result
  const { filename } = validated.data
  const config = await getDashboardSettings()
  const openType = resolveEditorOpenTypeForDashboardClick(null, config?.preferredWindowType)
  logDebug('doShowNoteInEditorFromTitle', `opening '${filename}' as ${openType} (preferredWindowType=${String(config?.preferredWindowType)})`)
  const result = await smartOpenNoteInEditorFromFilename(filename, openType)
  return handlerResult(result)
}

/**
 * Handle a show line call by opening the note in the Editor, then finding and highlighting that line.
 * If option (alt) is held, open in split view.
 * When Dashboard is in Main Window or Split View mode, default to split (reuse existing split) so the Dashboard is not replaced.
 * When Dashboard is in New Window (floating) mode, default to the main Editor.
 * Note: Handles Teamspace notes from b1375 (v3.17.0).
 * @param {MessageDataObject} data with details of item
 * @returns {TBridgeClickHandlerResult} how to handle this result
 */
export async function doShowLineInEditorFromFilename(data: MessageDataObject): Promise<TBridgeClickHandlerResult> {
  // const { filename, content, modifierKey } = validateAndFlattenMessageObject(data)
  // const note = await Editor.openNoteByFilename(filename, modifierKey === 'meta', 0, 0, modifierKey === 'alt')
  // if (note) {
  //   const res = highlightParagraphInEditor({ filename: filename, content: content }, true)
  //   logDebug('doShowLineInEditorFromFilename', `-> opened filename ${filename} in Editor, followed by ${res ? 'succesful' : 'unsuccessful'} call to highlight the paragraph`,)
  //   return handlerResult(true)
  // } else {
  //   logWarn('doShowLineInEditorFromFilename', `-> failed to open filename ${filename} in Editor.`)
  //   return handlerResult(false, [], { errorMsg: `Failed to open filename ${filename} in Editor.`, errorMessageLevel: 'WARN' })
  // }

  // V2
  const validated = validateMessageDataForHandler(data, 'doShowLineInEditorFromFilename')
  if (!validated.ok) return validated.result
  const { filename, content, modifierKey, item, sectionCode } = validated.data
  const config = await getDashboardSettings()
  const openType = resolveEditorOpenTypeForDashboardClick(modifierKey, config?.preferredWindowType)
  logDebug('doShowLineInEditorFromFilename', `starting for filename ${filename} with content {${content}}, modifierKey ${String(modifierKey)}, openType ${openType}`)
  const result = await smartShowLineInEditorFromFilename(filename, content, openType)
  if (result) {
    logDebug('doShowLineInEditorFromFilename', `-> opened filename ${filename} in Editor and highlighted the paragraph`)
    return handlerResult(true)
  } else {
    const originatingSectionCode = item?.sectionCode || sectionCode
    const recovery = actionsAfterFailedShowLineInEditor(originatingSectionCode)
    logWarn(
      'doShowLineInEditorFromFilename',
      `-> could not open/highlight line in '${filename}'; recovery actions=[${String(recovery.actions)}] sectionCodes=[${String(recovery.sectionCodes)}]`,
    )
    return handlerResult(false, recovery.actions, {
      sectionCodes: recovery.sectionCodes,
      errorMsg: `Could not open or highlight that line in '${filename}'.${recovery.errorMsgSuffix}`,
      errorMessageLevel: 'INFO',
    })
  }
}

/**
 * Recovery actions after show-line open/highlight fails (line gone / already completed elsewhere).
 * Refresh the originating section so stale rows drop out (SEARCH re-runs via getSomeSectionsData
 * when the open section has `searchTerms`).
 * @param {?TSectionCode} sectionCode
 * @returns {{ actions: Array<TActionOnReturn>, sectionCodes: Array<TSectionCode>, errorMsgSuffix: string }}
 */
export function actionsAfterFailedShowLineInEditor(sectionCode: ?TSectionCode): {
  actions: Array<TActionOnReturn>,
  sectionCodes: Array<TSectionCode>,
  errorMsgSuffix: string,
} {
  if (!sectionCode) {
    return { actions: [], sectionCodes: [], errorMsgSuffix: '' }
  }
  return {
    actions: ['REFRESH_SECTION_IN_JSON'],
    sectionCodes: [sectionCode],
    errorMsgSuffix: ' I will refresh that section.',
  }
}

/**
 * Show-setting keys that correspond to calendar period sections (DT through Y) only.
 * @author @Cursor
 * @returns {Set<string>}
 */
function getCalendarSectionVisibilitySettingNames(): Set<string> {
  return new Set(
    ALL_SECTION_DETAILS
      .filter((d) => ALL_CALENDAR_SECTION_CODES.includes(d.sectionCode))
      .map((d) => d.showSettingName)
      .filter(Boolean),
  )
}

/**
 * Return which of SECTIONS_TO_REFRESH_AFTER_CHANGE_OF_VISIBILITY_OF_CALENDAR_SECTIONS are enabled in merged dashboard settings.
 * @author @Cursor
 * @param {{ [key: string]: any }} mergedSettings
 * @returns {Array<TSectionCode>}
 */
function getEnabledSectionCodesAmongCalendarVisibilityRefreshList(mergedSettings: { [key: string]: any }): Array<TSectionCode> {
  return SECTIONS_TO_REFRESH_AFTER_CHANGE_OF_VISIBILITY_OF_CALENDAR_SECTIONS.filter((code) => {
    const detail = ALL_SECTION_DETAILS.find((s) => s.sectionCode === code)
    if (!detail?.showSettingName) return false
    return mergedSettings[detail.showSettingName] !== false
  })
}

/**
 * Show-setting keys for project sections. Those rows are notes, not paragraphs, so toggling them
 * does not change dedupe in tag or calendar sections.
 * @param {string} key
 * @returns {?TSectionCode}
 */
function projectSectionCodeForVisibilityKey(key: string): ?TSectionCode {
  const code = DASHBOARD_VISIBILITY_SETTING_TO_SECTION_CODE[key]
  if (code === 'PROJACT' || code === 'PROJREVIEW') return code
  return null
}

/**
 * Project section codes whose show-setting was turned on in this settings diff.
 * Turning off is handled by CLOSE_UNNEEDED_SECTIONS.
 * @param {Array<string>} diffKeys
 * @param {{ [key: string]: any }} nextMerged
 * @returns {Array<TSectionCode>}
 */
function getNewlyEnabledProjectSectionCodes(diffKeys: Array<string>, nextMerged: { [key: string]: any }): Array<TSectionCode> {
  const codes: Array<TSectionCode> = []
  for (const key of diffKeys) {
    const code = projectSectionCodeForVisibilityKey(key)
    if (code != null && nextMerged[key]) {
      codes.push(code)
    }
  }
  return codes
}

/**
 * Calendar section codes whose show-setting was turned on in this settings diff.
 * (Turning off is handled by CLOSE_UNNEEDED_SECTIONS; we only need to generate newly enabled ones.)
 * @author @Cursor
 * @param {Array<string>} diffKeys
 * @param {{ [key: string]: any }} nextMerged
 * @returns {Array<TSectionCode>}
 */
function getNewlyEnabledCalendarSectionCodes(diffKeys: Array<string>, nextMerged: { [key: string]: any }): Array<TSectionCode> {
  const codes: Array<TSectionCode> = []
  for (const key of diffKeys) {
    const detail = ALL_SECTION_DETAILS.find((d) => d.showSettingName === key)
    if (!detail || !ALL_CALENDAR_SECTION_CODES.includes(detail.sectionCode)) continue
    if (nextMerged[key]) {
      codes.push(detail.sectionCode)
    }
  }
  return codes
}

/**
 * Deduplicate section codes while preserving order.
 * @author @Cursor
 * @param {Array<TSectionCode>} codes
 * @returns {Array<TSectionCode>}
 */
function uniqueSectionCodes(codes: Array<TSectionCode>): Array<TSectionCode> {
  const seen: { [string]: boolean } = {}
  const out: Array<TSectionCode> = []
  for (const code of codes) {
    if (seen[code]) continue
    seen[code] = true
    out.push(code)
  }
  return out
}

/**
 * Top-level keys from a `compareObjects` diff (object form only).
 * @author @Cursor
 * @param {any} diff
 * @returns {Array<string>}
 */
function getDiffTopLevelKeys(diff: any): Array<string> {
  if (diff == null) return []
  if (typeof diff !== 'object' || Array.isArray(diff)) return []
  return Array.from(Object.keys(diff))
}

/**
 * Regenerate dashboard theme CSS and send CHANGE_THEME to the WebView (stylesheet swap, not a section refresh).
 * @param {string} themeName - dashboardTheme setting value
 * @returns {Promise<boolean>} true if CHANGE_THEME was sent successfully
 */
export async function applyDashboardThemeToWebView(themeName: string): Promise<boolean> {
  const name = String(themeName ?? '')
  try {
    const themeCSS = generateCSSFromTheme(name)
    await sendToHTMLWindow(WEBVIEW_WINDOW_ID, 'CHANGE_THEME', { themeCSS }, `Dashboard theme changed to '${name}'`)
    logDebug('applyDashboardThemeToWebView', `Sent CHANGE_THEME for theme '${name}'`)
    return true
  } catch (error) {
    logError('applyDashboardThemeToWebView', `Failed to update theme CSS: ${error.message}`)
    return false
  }
}

/**
 * True when this key never changes section JSON. `FFlag_*` keys are display/debug switches.
 * @param {string} key
 * @returns {boolean}
 */
function settingKeySkipsSectionRefresh(key: string): boolean {
  if (DASHBOARD_SETTING_KEYS_NOT_REQUIRING_DISPLAY_OR_CONTENT_REFRESH.has(key)) return true
  if (key.startsWith('FFlag_')) return true
  return false
}

/**
 * Section codes whose generated items can change when `key` changes.
 * Looks up `DASHBOARD_SETTING_KEY_SECTION_CODES` and `DASHBOARD_VISIBILITY_SETTING_TO_SECTION_CODE`.
 * `null` means the key can affect every enabled section (caller should REFRESH_ALL).
 * An empty array means the change only hides a section (`CLOSE_UNNEEDED_SECTIONS`).
 * @param {string} key
 * @param {{ [key: string]: any }} nextMerged
 * @returns {?Array<TSectionCode>}
 */
function sectionCodesForContentSettingKey(key: string, nextMerged: { [key: string]: any }): ?Array<TSectionCode> {
  if (DASHBOARD_SETTING_KEYS_REQUIRING_ALL_ENABLED_SECTIONS_REFRESH.includes(key)) return null
  const staticCodes = DASHBOARD_SETTING_KEY_SECTION_CODES[key]
  if (staticCodes) return staticCodes
  const visibilityCode = DASHBOARD_VISIBILITY_SETTING_TO_SECTION_CODE[key]
  if (visibilityCode != null) {
    return nextMerged[key] ? [visibilityCode] : []
  }
  if (key === 'showTagSection' || key.startsWith('showTagSection_')) {
    return nextMerged[key] ? ['TAG'] : []
  }
  if (getCalendarSectionVisibilitySettingNames().has(key)) {
    const codes = getEnabledSectionCodesAmongCalendarVisibilityRefreshList(nextMerged)
    const detail = ALL_SECTION_DETAILS.find((d) => d.showSettingName === key)
    if (detail && nextMerged[key]) codes.push(detail.sectionCode)
    return codes
  }
  return null
}

/**
 * Drop section codes that this settings snapshot will not show.
 * SAVEDSEARCH is not in `getListOfEnabledSections` (it is still future); keep it when requested.
 * @param {Array<TSectionCode>} codes
 * @param {{ [key: string]: any }} nextMerged
 * @returns {Array<TSectionCode>}
 */
function enabledSectionCodesFrom(codes: Array<TSectionCode>, nextMerged: { [key: string]: any }): Array<TSectionCode> {
  const enabled = getListOfEnabledSections((nextMerged: any))
  return uniqueSectionCodes(codes.filter((code) => enabled.includes(code) || code === 'SAVEDSEARCH'))
}

/**
 * Decide incremental section refresh actions after dashboard settings were merged (pre vs post snapshot).
 * @param {{ [string]: any }} priorDashboardSettingsSnapshot
 * @param {mixed} settingsToSave
 * @returns {{ resultsToHandle: Array<TActionOnReturn>, resultExtra: { sectionCodes?: Array<TSectionCode>, dashboardThemeName?: string, perspectiveName?: string }, diffKeys: Array<string> }}
 */
export function planSectionRefreshAfterDashboardSettingsChange(
  priorDashboardSettingsSnapshot: { [string]: any },
  settingsToSave: mixed,
): {
  resultsToHandle: Array<TActionOnReturn>,
  resultExtra: { sectionCodes?: Array<TSectionCode>, dashboardThemeName?: string, perspectiveName?: string }, diffKeys: Array<string>
} {
  const resultsToHandle: Array<TActionOnReturn> = ['CLOSE_UNNEEDED_SECTIONS']
  let resultExtra: { sectionCodes?: Array<TSectionCode>, dashboardThemeName?: string, perspectiveName?: string } = {}
  const defaults = getDashboardSettingsDefaults()
  // Cast: spreading an indexed object ({ [string]: any }) last into an object literal is a known Flow
  // limitation -- it can't prove which explicit keys survive, so the literal gets no inferrable type.
  const prevMerged: { [string]: any } = { ...defaults, ...(priorDashboardSettingsSnapshot: any) }
  const nextMerged: { [string]: any } = { ...defaults, ...(settingsToSave || {}) }
  const oldTheme = String(prevMerged.dashboardTheme ?? '')
  const newTheme = String(nextMerged.dashboardTheme ?? '')
  if (oldTheme !== newTheme) {
    resultsToHandle.push('APPLY_THEME')
    resultExtra.dashboardThemeName = newTheme
    logInfo('doSaveDashboardSettingsFromBridge', `Section refresh plan: dashboardTheme changed ('${oldTheme}' -> '${newTheme}'); will APPLY_THEME`)
  }
  const diff = compareObjects(prevMerged, nextMerged, ['lastModified', 'lastChange', 'usePerspectives'])
  const diffKeys = getDiffTopLevelKeys(diff)
  const calendarVisibilityKeys = getCalendarSectionVisibilitySettingNames()

  if (diffKeys.length === 0) {
    // No-op / duplicate save (e.g. sync-hook echo after Header already persisted): skip CLOSE_UNNEEDED and TB follow-up so we do not race a concurrent REFRESH_ALL.
    // Keep APPLY_THEME if theme change was detected above (normally theme is also in diffKeys).
    const keepTheme = resultsToHandle.includes('APPLY_THEME')
    resultsToHandle.splice(0, resultsToHandle.length)
    if (keepTheme) resultsToHandle.push('APPLY_THEME')
    logInfo('doSaveDashboardSettingsFromBridge', `Section refresh plan: no differing keys after merge (or non-object diff); no section refresh actions${keepTheme ? ' (APPLY_THEME kept)' : ''}`,
    )
  } else {
    // Some settings changed. Decide which sections to refresh, if any.
    const changesOnlyCalendarVisibility = diffKeys.every((k) => calendarVisibilityKeys.has(k))
    const changesOnlyProjectsVisibility = diffKeys.every((k) => projectSectionCodeForVisibilityKey(k) != null)

    if (changesOnlyCalendarVisibility) {
    // Newly enabled calendar sections must be generated; also refresh WINS/PRIORITY/OVERDUE for dedupe correctness.
      // Turning a calendar section off is handled by CLOSE_UNNEEDED_SECTIONS (no need to regenerate it).
      const newlyEnabledCalendar = getNewlyEnabledCalendarSectionCodes(diffKeys, nextMerged)
      const eligibleDedupe = getEnabledSectionCodesAmongCalendarVisibilityRefreshList(nextMerged)
      const sectionCodes = uniqueSectionCodes([...newlyEnabledCalendar, ...eligibleDedupe])
      if (sectionCodes.length > 0) {
        resultsToHandle.push('REFRESH_SECTION_IN_JSON')
        resultExtra = { sectionCodes }
        logInfo(
          'doSaveDashboardSettingsFromBridge',
          `Section refresh plan: only calendar section visibility changed (keys: ${diffKeys.join(', ')}); incremental refresh: [${sectionCodes.join(', ')}] (newly enabled: [${newlyEnabledCalendar.join(', ')}]; dedupe list: [${eligibleDedupe.join(', ')}]); TB appended when enabled in processActionOnReturn`,
        )
      } else {
        logInfo(
          'doSaveDashboardSettingsFromBridge',
          `Section refresh plan: only calendar section visibility changed (keys: ${diffKeys.join(', ')}); incremental refresh: none (no newly enabled calendar sections; Wins/Priority/Overdue all off)`,
        )
      }
    } else if (changesOnlyProjectsVisibility) {
      // PROJACT / PROJREVIEW are not paragraph rows. Generate only a section that was just turned on.
      // Turning one off is CLOSE_UNNEEDED_SECTIONS. Do not REFRESH_ALL (that rebuilds tag sections too).
      const newlyEnabledProjects = uniqueSectionCodes(getNewlyEnabledProjectSectionCodes(diffKeys, nextMerged))
      if (newlyEnabledProjects.length > 0) {
        resultsToHandle.push('REFRESH_SECTION_IN_JSON')
        resultExtra = { ...resultExtra, sectionCodes: newlyEnabledProjects }
        logInfo(
          'doSaveDashboardSettingsFromBridge',
          `Section refresh plan: only project section visibility changed (keys: ${diffKeys.join(', ')}); incremental refresh: [${newlyEnabledProjects.join(', ')}]`,
        )
      } else {
        logInfo(
          'doSaveDashboardSettingsFromBridge',
          `Section refresh plan: only project section visibility changed (keys: ${diffKeys.join(', ')}); no newly enabled project sections (CLOSE_UNNEEDED_SECTIONS only)`,
        )
      }
    } else {
      const keysNeedingContentRefresh = diffKeys.filter((k) => !settingKeySkipsSectionRefresh(k))
      if (keysNeedingContentRefresh.length > 0) {
        const scopedCodes: Array<TSectionCode> = []
        let needsAllSections = false
        for (const key of keysNeedingContentRefresh) {
          const codes = sectionCodesForContentSettingKey(key, nextMerged)
          if (codes == null) {
            needsAllSections = true
            break
          }
          scopedCodes.push(...codes)
        }
        if (needsAllSections) {
          resultsToHandle.push('REFRESH_ALL_ENABLED_SECTIONS')
          logInfo('doSaveDashboardSettingsFromBridge', `Section refresh plan: content-affecting settings changed (keys: ${keysNeedingContentRefresh.join(', ')}); will REFRESH_ALL_ENABLED_SECTIONS`)
        } else {
          const sectionCodes = enabledSectionCodesFrom(scopedCodes, nextMerged)
          if (sectionCodes.length > 0) {
            resultsToHandle.push('REFRESH_SECTION_IN_JSON')
            resultExtra = { ...resultExtra, sectionCodes }
            logInfo(
              'doSaveDashboardSettingsFromBridge',
              `Section refresh plan: scoped settings changed (keys: ${keysNeedingContentRefresh.join(', ')}); incremental refresh: [${sectionCodes.join(', ')}]`,
            )
          } else {
            logInfo(
              'doSaveDashboardSettingsFromBridge',
              `Section refresh plan: scoped settings changed (keys: ${keysNeedingContentRefresh.join(', ')}); no enabled sections to regenerate (CLOSE_UNNEEDED_SECTIONS only)`,
            )
          }
        }
      }
      if (dashboardFolderFilterSettingsChanged(diffKeys)) {
        resultsToHandle.push('ACTIVE_PERSPECTIVE_DEFINITION_CHANGED')
        logInfo('doSaveDashboardSettingsFromBridge', `Section refresh plan: folder/teamspace scope settings changed; will ACTIVE_PERSPECTIVE_DEFINITION_CHANGED when Rich list is open`)
      }
      if (diffKeys.length > 0 && keysNeedingContentRefresh.length === 0) {
        // e.g. preferredWindowType / interactive-processing flags: no section layout or content change,
        // so skip CLOSE_UNNEEDED_SECTIONS too (its UPDATE_DATA round-trip feels like a full refresh).
        const keepTheme = resultsToHandle.includes('APPLY_THEME')
        resultsToHandle.splice(0, resultsToHandle.length)
        if (keepTheme) resultsToHandle.push('APPLY_THEME')
        logInfo(
          'doSaveDashboardSettingsFromBridge',
          `Section refresh plan: settings changed but excluded from section refresh (keys: ${diffKeys.join(', ')}); no CLOSE_UNNEEDED or section refresh${keepTheme ? ' (APPLY_THEME kept)' : ''}`,
        )
      }
    }
  }
  return { resultsToHandle, resultExtra, diffKeys }
}

/**
 * Save settings from the React bridge into DataStore, update the WebView pluginData, and return post-save actions.
 * For `dashboardSettings` without a full `perspectiveSettings` payload, see `resolvePerspectivesWhenDashboardSettingsWithoutPerspectivePayload`.
 * @param {MessageDataObject} data - MDO with `settings` (and optionally `perspectiveSettings` from the client)
 * @param {string} settingName - DataStore key to update (`dashboardSettings` or `perspectiveSettings`)
 * @returns {TBridgeClickHandlerResult}
 * @author @dwertheimer + @Cursor
 */
export async function doSaveDashboardSettingsFromBridge(data: MessageDataObject, settingName: string): Promise<TBridgeClickHandlerResult> {
  try {
    // clo(data, `doSaveDashboardSettingsFromBridge() starting with data = `)
    // Cast: MessageDataObject.settings is `TDashboardSettings | TPerspectiveSettings` (one message type
    // carries either), and only this handler knows which arm the bridge actually sent.
    const settingsFromBridge: Partial<TDashboardSettings> = (data.settings: any)
    // DataStore.settings is not reliable in HTMLView JSContexts; use the settings helpers instead.
    if (!settingsFromBridge) {
      throw new Error(`settingsFromBridge is null or undefined.`)
    }
    const isDashboardSettings = settingName === 'dashboardSettings'
    const normalizedDashboardSettings: Partial<TDashboardSettings> = isDashboardSettings
      ? (normaliseDashboardNumberSettings(settingsFromBridge): any)
      : settingsFromBridge

    // Client may send only dashboardSettings; derive perspective defs (e.g. set isModified on active perspective).
    let perspectivesToSave = settingName === 'dashboardSettings' ? data.perspectiveSettings : Array.isArray(settingsFromBridge) ? settingsFromBridge : []
    if (settingName === 'dashboardSettings' && !data.perspectiveSettings) {
      const resolved = await resolvePerspectivesWhenDashboardSettingsWithoutPerspectivePayload(normalizedDashboardSettings, settingsFromBridge)
      if (resolved.kind === 'done') {
        return resolved.result
      }
      perspectivesToSave = resolved.perspectivesToSave
    }

    const pluginSettingsBeforeSave = await loadDashboardPluginSettings()
    // Deep snapshot before save: `saveSettings` / shared caches may mutate `pluginSettingsBeforeSave.dashboardSettings` in place, which made `compareObjects(prevMerged, nextMerged)` falsely empty (e.g. `winsPriorityMarker` >> !!!)
    const priorDashboardSettingsSnapshot: { [string]: any } = cloneDashboardSettingsBeforeSave(pluginSettingsBeforeSave?.dashboardSettings)
    const settingsToSave = isDashboardSettings
      ? prepareDashboardSettingsForSave(priorDashboardSettingsSnapshot, normalizedDashboardSettings, { mergeDefaults: true })
      : settingsFromBridge

    // Plan refresh before writing so a duplicate/no-op bridge message can bail out without setPluginData
    // (which can overwrite an in-flight REFRESH_ALL via a stale getGlobalSharedData snapshot).
    let resultsToHandle: Array<TActionOnReturn> = ['CLOSE_UNNEEDED_SECTIONS']
    let resultExtra: { sectionCodes?: Array<TSectionCode>, dashboardThemeName?: string, perspectiveName?: string } = {}
    if (isDashboardSettings) {
      const sectionRefreshPlan = planSectionRefreshAfterDashboardSettingsChange(priorDashboardSettingsSnapshot, settingsToSave)
      resultsToHandle = sectionRefreshPlan.resultsToHandle
      resultExtra = sectionRefreshPlan.resultExtra
      if (sectionRefreshPlan.diffKeys.length === 0 && resultsToHandle.length === 0) {
        logInfo('doSaveDashboardSettingsFromBridge', `No settings content diff vs disk; skipping re-save and setPluginData (avoids racing in-flight section refresh)`)
        return handlerResult(true, [], {})
      }
    }

    const pluginSettingsToWrite = { ...pluginSettingsBeforeSave, [settingName]: settingsToSave }

    if (perspectivesToSave && Array.isArray(perspectivesToSave)) {
      const debugInfo = perspectivesToSave.map(
        (ps) => `${ps.name} excludedFolders=[${String(ps.dashboardSettings?.excludedFolders) ?? ''} ${ps.isModified ? 'modified' : ''} ${ps.isActive ? '<active>' : ''}`)
        .join(`\n\t`)
      logDebug(`doSaveDashboardSettingsFromBridge`, `Saving perspectiveSettings also\n\t${debugInfo}`)

      pluginSettingsToWrite.perspectiveSettings = perspectivesToSave
    }

    const saveOk = await saveDashboardPluginSettings(pluginSettingsToWrite)
    const pushFromServer: { [string]: boolean } = { [settingName]: true }
    if (perspectivesToSave) {
      pushFromServer.perspectiveSettings = true
    }
    const pluginDataPatch: { [string]: any } = { [settingName]: settingsToSave, pushFromServer }
    if (perspectivesToSave) {
      pluginDataPatch.perspectiveSettings = perspectivesToSave
    }
    await setPluginData(pluginDataPatch, `_Updated ${settingName} in global pluginData`)

    const activeName = getActivePerspectiveDef(pluginSettingsBeforeSave?.perspectiveSettings)?.name || ''
    if (resultsToHandle.includes('ACTIVE_PERSPECTIVE_DEFINITION_CHANGED') && activeName !== '-' && activeName !== '') {
      // Named perspective: live folder/teamspace edits only set isModified. Reviews reads the saved def,
      // so wait for Save Perspective (doSavePerspective) before regenerating the project list.
      resultsToHandle = resultsToHandle.filter((a) => a !== 'ACTIVE_PERSPECTIVE_DEFINITION_CHANGED')
      logInfo(
        'doSaveDashboardSettingsFromBridge',
        `Skipping Reviews sync until Save Perspective (active named perspective '${activeName}')`,
      )
    }
    if (resultsToHandle.includes('ACTIVE_PERSPECTIVE_DEFINITION_CHANGED')) {
      resultExtra = { ...resultExtra, perspectiveName: activeName || '-' }
    }

    return handlerResult(saveOk, resultsToHandle, resultExtra)
  } catch (error) {
    logError('doSaveDashboardSettingsFromBridge', error.message)
    return handlerResult(false, [], { errorMsg: `When trying to save settings, an error occurred: ${error.message}`, errorMessageLevel: 'ERROR' })
  }
}
