// @flow
//-----------------------------------------------------------------------------
// Bridging functions for Dashboard plugin -- both ways!
// Last updated 2026-12-11 for v2.7.0.b7 by @CursorAI & @jgclark
//-----------------------------------------------------------------------------

import pluginJson from '../plugin.json'
import { getReviewSettings } from '../../jgclark.Reviews/src/reviewSettings'
import {
  doAddItem,
  // doAddItemToFuture, // see below
  doAddReminder,
  doAddTaskAnywhere,
  doCancelChecklist,
  doCancelTask,
  doContentUpdate,
  doCompleteReminder,
  doConvertReminderToTask,
  doCompleteTask,
  doCompleteTaskThen,
  doCompleteChecklist,
  doCyclePriorityStateDown,
  doCyclePriorityStateUp,
  doDeleteItem,
  doDeleteReminder,
  doEvaluateString,
  doRescheduleReminder,
  doUpdateReminderContent,
  applyDashboardThemeToWebView,
  doSaveDashboardSettingsFromBridge,
  doShowNoteInEditorFromFilename,
  doShowNoteInEditorFromTitle,
  doShowLineInEditorFromFilename,
  doAddComment,
  doChangeParagraphType,
  doUnscheduleItem,
  doWindowResized,
} from './clickHandlers'
import { ALL_CALENDAR_SECTION_CODES, ALL_SECTION_CODES, SEARCH_RELATED_SECTION_CODES, SYNTHETIC_SECTION_CODES, WEBVIEW_WINDOW_ID } from './constants'
import { dismissWhatsNewForCurrentVersion } from './dataGenerationWhatsNew'
import { updateProjectsListIfProjectSection } from './projectsListSync'
import { scheduleReviewsListAfterPerspectiveSwitch, syncReviewsAfterDashboardFolderFilterChange } from './reviewsListSync'
import {
  doAddNewPerspective,
  doCopyPerspective,
  doDeletePerspective,
  doRenamePerspective,
  doSavePerspective,
  doSavePerspectiveAndSwitchToPerspective,
  doSwitchToPerspective,
  doSavePerspectiveSettingsFromBridge,
} from './perspectiveClickHandlers'
import { batchReplaceSections, incrementallyRefreshSomeSections, PERSPECTIVE_SWITCH_USES_REPLACE_METHOD, refreshSomeSections } from './refreshClickHandlers'
import {
  doAddProgressUpdate,
  doCancelProject,
  doCompleteProject,
  doTogglePauseProject,
  doReviewFinished,
  doSetNewReviewInterval,
  doSetNextReviewDate,
  doStartReview,
  doStartReviews,
} from './projectClickHandlers'
import { doMoveFromCalToCal, doMoveToNote, doRescheduleItem } from './moveClickHandlers'
import { scheduleAllOverdueOpenToToday, scheduleTodayToTomorrow, scheduleYesterdayOpenToToday } from './moveDayClickHandlers'
import { scheduleAllLastWeekThisWeek, scheduleAllThisWeekNextWeek } from './moveWeekClickHandlers'
import {
  applyUpdatedTaskParagraph,
  findSectionItems,
  getDashboardSettings,
  getDashboardSettingsForOpenWebView,
  getListOfEnabledSections,
  setPluginData,
} from './dashboardHelpers'
import { syncTagSectionsWithSettings } from './dashboardSettingsClean'
import { loadDashboardPluginSettings } from './dashboardPluginSettings'
import { copyUpdatedSectionItemData } from './dataGeneration'
import { externallyStartSearch } from './dataGenerationSearch'
// NB: REFRESH_ACTIONS_ALLOWED_ON_HANDLER_FAILURE is a runtime const (types.js:448), not a type,
// but it was listed in the `import type` block below. Rollup flattens all modules into one scope
// so the built plugin still resolved it - but the import was wrong, and any other consumer of
// this module (or a non-bundled build) would not have found it.
import { REFRESH_ACTIONS_ALLOWED_ON_HANDLER_FAILURE } from './types'
import type {
  MessageDataObject,
  TActionType,
  TBridgeClickHandlerResult,
  TParagraphForDashboard,
  TSectionCode,
} from './types'
import { clo, clof, logDebug, logError, logInfo, logWarn, JSP, logTimer } from '@helpers/dev'
import { createRunPluginCallbackUrl } from '@helpers/general'
import { sendToHTMLWindow, getGlobalSharedData, sendBannerMessage, sendToastMessage, themeHasChanged } from '@helpers/HTMLView'
import { getNoteByFilename } from '@helpers/note'
import { saveEditorIfNecessary } from '@helpers/NPEditorBasics'
import { isAppleRemindersCallbackURL } from '@helpers/NPReminders'
import { usersVersionHas } from '@helpers/NPVersions'
import { formatReactError } from '@helpers/react/reactDev'

/** Auto-dismiss for failure toasts shown before a section refresh (e.g. stale SEARCH click). */
const FAILURE_REFRESH_TOAST_TIMEOUT_MS = 10000

//-----------------------------------------------------------------

/**
 * Splice out SEARCH/SAVEDSEARCH sections that have no items (used after REMOVE_LINE_FROM_JSON).
 * Always checks both section types: one completion can remove the same line from SEARCH and SAVEDSEARCH in one pass.
 * @returns section codes removed from plugin JSON
 */
function removeEmptySearchOrSavedSections(sections: Array<any>, _handlerResult: TBridgeClickHandlerResult): Array<string> {
  const codesToMatch: Set<TSectionCode> = new Set(SEARCH_RELATED_SECTION_CODES)
  const removed: Array<string> = []
  for (let i = sections.length - 1; i >= 0; i--) {
    const sec = sections[i]
    if (!codesToMatch.has(sec.sectionCode)) continue
    if (!SEARCH_RELATED_SECTION_CODES.includes(sec.sectionCode)) continue
    const len = sec.sectionItems?.length ?? 0
    if (len === 0) {
      sections.splice(i, 1)
      removed.push(String(sec.sectionCode))
    }
  }
  return removed
}

/**
 * Splice matching rows out of in-memory `pluginData.sections` for `REMOVE_LINE_FROM_JSON`
 * (tasks/checklists, projects, or Apple Reminders).
 * Idempotent on the same `sections` reference. Call again on a **fresh** `getGlobalSharedData()` snapshot before `sendToHTMLWindow(UPDATE_DATA, ...)`:
 * the plugin<->webview bridge often returns a **deserialized copy**, so the first
 * pass may not mutate the object that gets posted to React (e.g. Wins rollup still seeing the removed `>>` row in DT).
 * @author @CursorAI
 * @param {Array<any>} sections - `pluginData.sections`
 * @param {MessageDataObject} data - bridge message (item para / project / reminder)
 * @param {boolean} isProject - project row vs task/checklist/reminder
 * @param {'initial' | 'payload'} pass - which pass (for logs)
 * @returns {number} number of rows removed
 */
function removeLineItemsFromPluginSections(
  sections: Array<any>,
  data: MessageDataObject,
  isProject: boolean,
  pass: 'initial' | 'payload',
): number {
  if (!Array.isArray(sections)) return 0

  /**
   * Splice sectionItems at the given indexes (highest itemIndex first so splices stay valid).
   * @param {Array<{ sectionIndex: number, itemIndex: number }>} indexes
   * @returns {number}
   */
  function spliceIndexes(indexes: Array<{ sectionIndex: number, itemIndex: number }>): number {
    let count = 0
    indexes.reverse().forEach((index) => {
      const { sectionIndex, itemIndex } = index
      logDebug('processActionOnReturn', `(${pass}) -> removing item ${data.item?.ID || '?'} from sections[${sectionIndex}].sectionItems[${itemIndex}]`)
      sections[sectionIndex].sectionItems.splice(itemIndex, 1)
      // Keep totalCount in step with local removals so section descriptions
      // ({countWithLimit}) show the current count, not "1 of 2" after a complete.
      if (typeof sections[sectionIndex].totalCount === 'number' && sections[sectionIndex].totalCount > 0) {
        sections[sectionIndex].totalCount -= 1
      }
      count += 1
    })
    return count
  }

  // First handle project items
  if (isProject) {
    const projFilename = data.item?.project?.filename
    if (!projFilename) {
      logWarn('processActionOnReturn', `removeLineItemsFromPluginSections(${pass}): missing project.filename`)
      return 0
    }
    logDebug('processActionOnReturn', `REMOVE_LINE_FROM_JSON (${pass}): for ID:${data?.item?.ID || ''} project filename:"${projFilename}"`)
    const indexes = findSectionItems(sections, ['itemType', 'project.filename'], { itemType: 'project', 'project.filename': projFilename })
    if (indexes.length) {
      logInfo(
        'processActionOnReturn',
        `(${pass}) -> found ${indexes.length} project item(s) to remove: ${String(
          indexes.map((i) => `s[${i.sectionIndex}_${sections[i.sectionIndex].sectionCode}]:si[${i.itemIndex}]`).join(', '),
        )}`,
      )
    }
    return spliceIndexes(indexes)
  }

  // Apple Reminders: match by stable Calendar reminder.id (row IDs are index-based and remapped on refresh)
  const isReminder = data.item?.itemType === 'reminder' || Boolean(data.item?.reminder?.id)
  if (isReminder) {
    const reminderId = data.item?.reminder?.id ?? ''
    logDebug('processActionOnReturn', `REMOVE_LINE_FROM_JSON (${pass}): reminder ID:${data?.item?.ID || ''} reminder.id:"${reminderId}"`)
    if (reminderId) {
      const indexes = findSectionItems(sections, ['itemType', 'reminder.id'], {
        itemType: 'reminder',
        'reminder.id': reminderId,
      })
      if (indexes.length) {
        logInfo(
          'processActionOnReturn',
          `(${pass}) -> found ${indexes.length} reminder item(s) to remove: ${String(
            indexes.map((i) => `s[${i.sectionIndex}_${sections[i.sectionIndex].sectionCode}]:si[${i.itemIndex}]`).join(', '),
          )}`,
        )
        return spliceIndexes(indexes)
      }
    }
    const fallbackIndexes = findSectionItems(sections, ['ID'], { ID: data.item?.ID ?? '' })
    if (fallbackIndexes.length) {
      logInfo('processActionOnReturn', `(${pass}) -> reminder fallback match by row ID found ${fallbackIndexes.length} item(s) to remove`)
      return spliceIndexes(fallbackIndexes)
    }
    logWarn('processActionOnReturn', `(${pass}) -> no reminder items found to remove for reminder.id="${reminderId}" rowID="${data.item?.ID || ''}"`)
    return 0
  }

  // Or handle task or checklist items
  const { content: oldContent = '', filename: oldFilename = '' } = data.item?.para ?? { content: 'error', filename: 'error' }
  const indexes = findSectionItems(sections, ['itemType', 'para.filename', 'para.content'], {
    itemType: /open|checklist/,
    'para.filename': oldFilename,
    'para.content': oldContent,
  })
  if (indexes.length) {
    logInfo('processActionOnReturn', `(${pass}) -> found ${indexes.length} items to remove: ${String(indexes.map((i) => `s[${i.sectionIndex}_${sections[i.sectionIndex].sectionCode}]:si[${i.itemIndex}]`).join(', '))}`)
    return spliceIndexes(indexes)
  }

  // Or Handle fallback for cases where content matching misses due to fast section refresh/rebuild.
  const fallbackIndexes = findSectionItems(sections, ['ID'], { ID: data.item?.ID ?? '' })
  if (fallbackIndexes.length) {
    logInfo('processActionOnReturn', `(${pass}) -> fallback match by ID found ${fallbackIndexes.length} item(s) to remove`)
    return spliceIndexes(fallbackIndexes)
  }
  logWarn('processActionOnReturn', `(${pass}) -> no items found to remove for content="${oldContent}" filename="${oldFilename}"`)
  return 0
}

/**
 * Somebody clicked on a something in the HTML React view
 * NOTE: processActionOnReturn will be called for each item after the CASES based on TBridgeClickHandlerResult
 * @param {MessageDataObject} data - details of the item clicked
 */
export async function bridgeClickDashboardItem(data: MessageDataObject) {
  try {
    const startTime = new Date()
    const actionType: TActionType = data.actionType
    const logMessage = data.logMessage ?? ''
    const filename = data.item?.para?.filename ?? '<no filename found>'
    let content = data.item?.para?.content ?? '<no content found>'
    const updatedContent = data.updatedContent ?? ''
    const isReminderItem = data.item?.itemType === 'reminder' || Boolean(data.item?.reminder?.id)
    // set default return value for each call; mostly overridden below with success
    let result: TBridgeClickHandlerResult = { success: false }

    logInfo(`************* bridgeClickDashboardItem: ${actionType}${logMessage ? `: "${logMessage}"` : ''} *************`)
    // clo(data, 'bridgeClickDashboardItem received data object; data=')
    if (actionType !== 'refreshEnabledSections' && !isReminderItem && (!content || !filename)) throw new Error('No content or filename provided for refresh')

    // Allow for a combination of button click and a content update
    if ((updatedContent || data.updatedTime !== undefined || data.updatedNotes !== undefined) && data.actionType !== 'updateItemContent' && data.actionType !== 'updateReminderContent') {
      if (isReminderItem) {
        logDebug('bCDI', `reminder content/time/notes updated with another button press; applying before ${String(data.actionType)}`)
        result = await doUpdateReminderContent(data)
        // Locals: Flow does not refine optional MessageDataObject fields after later writes to `data`.
        const reminderItem = data.item
        const updatedTimeRaw = data.updatedTime
        const updatedNotesRaw = data.updatedNotes
        if (result.success && reminderItem && reminderItem.reminder) {
          // Local binding: Flow drops `reminderItem.reminder` refinement after property writes on it.
          const reminder = reminderItem.reminder
          if (updatedContent) {
            reminder.title = updatedContent
          }
          if (updatedTimeRaw !== undefined) {
            reminder.time = updatedTimeRaw.trim() !== '' ? updatedTimeRaw.trim() : undefined
          }
          if (updatedNotesRaw !== undefined) {
            reminder.notes = updatedNotesRaw
          }
          if (result.updatedReminder) {
            reminderItem.reminder = { ...reminder, ...result.updatedReminder }
          }
        }
      } else if (updatedContent) {
        logDebug('bCDI', `content updated with another button press; need to update content first; new content: "${updatedContent}"`)
        result = doContentUpdate(data)
        if (result.success) {
          // update the content so it can be found in the cache now that it's changed - this is for all the cases below that don't use data for the content - TODO(later): ultimately delete this
          content = result.updatedParagraph?.content ?? content
          // update the data object with the new content so it can be found in the cache now that it's changed - this is for jgclark's new handlers that use data instead
          data.item?.para?.content ? (data.item.para.content = content) : null
          logDebug('bCDI / updateItemContent', `-> successful call to doContentUpdate()`)
          // The following line is important because it updates the React window with the changed content before the next action is taken
          // This will help Dashboard find the item to update in the JSON with the revised content
          await updateReactWindowFromLineChange(result, data, ['para.content'])
        }
      }
    }

    switch (actionType) {
      case 'refreshEnabledSections': {
        const sectionCodesToUse = data.sectionCodes ? data.sectionCodes : ALL_SECTION_CODES
        logInfo('bCDI / refreshEnabledSections', `sectionCodesToUse: ${String(sectionCodesToUse)}`)

        result = await incrementallyRefreshSomeSections({ ...data, sectionCodes: sectionCodesToUse }, false, true)
        break
      }
      case 'refreshSomeSections': {
        result = await refreshSomeSections(data)
        break
      }
      case 'incrementallyRefreshSomeSections': {
        // First launch / full Refresh: one section at a time so they pop in as generated.
        logInfo('bCDI / incrementallyRefreshSomeSections', `calling incrementallyRefreshSomeSections with data.sectionCodes = ${String(data.sectionCodes)} ...`)
        result = await incrementallyRefreshSomeSections(data)
        break
      }
      case 'windowReload': {
        // Used by 'Hard Refresh' button for devs.
        // Do not await invokePluginCommandByName('Show Dashboard') here. That nests showDashboardReact
        // inside this click handler. It logs installDependsOnPlugins and then stops, and the WebView
        // is never reloaded (the Hard Refresh icon keeps spinning). Open a fresh command and return.
        // Signature is showDashboardReact(callMode, perspectiveName, useDemoData) -- arg1 is perspective,
        // not demo mode. Empty perspective keeps the current one.
        const url = createRunPluginCallbackUrl('jgclark.Dashboard', 'Show Dashboard', ['full'])
        logInfo('bCDI / windowReload', `Restarting Dashboard via x-callback ${url}`)
        NotePlan.openURL(url)
        result = { success: true }
        return
      }
      case 'completeTask': {
        result = await doCompleteTask(data)
        break
      }
      case 'completeTaskThen': {
        result = await doCompleteTaskThen(data)
        break
      }
      case 'completeReminder': {
        result = await doCompleteReminder(data)
        break
      }
      case 'convertReminderToTask': {
        result = await doConvertReminderToTask(data)
        break
      }
      case 'cancelTask': {
        result = doCancelTask(data)
        break
      }
      case 'completeChecklist': {
        result = await doCompleteChecklist(data)
        break
      }
      case 'cancelChecklist': {
        result = doCancelChecklist(data)
        break
      }
      case 'deleteItem': {
        result = await doDeleteItem(data)
        break
      }
      case 'deleteReminder': {
        result = await doDeleteReminder(data)
        break
      }
      case 'unscheduleItem': {
        result = await doUnscheduleItem(data)
        break
      }
      case 'updateItemContent': {
        result = doContentUpdate(data)
        break
      }
      case 'updateReminderContent': {
        result = await doUpdateReminderContent(data)
        break
      }
      case 'rescheduleReminder': {
        result = await doRescheduleReminder(data)
        break
      }
      case 'changeParagraphType': {
        result = await doChangeParagraphType(data)
        break
      }
      case 'addTextNote': {
        result = await doAddComment(data)
        break
      }
      case 'cyclePriorityStateUp': {
        result = await doCyclePriorityStateUp(data)
        break
      }
      case 'cyclePriorityStateDown': {
        result = await doCyclePriorityStateDown(data)
        break
      }
      case 'setNextReviewDate': {
        result = await doSetNextReviewDate(data)
        break
      }
      case 'reviewFinished': {
        result = await doReviewFinished(data)
        break
      }
      case 'startReview': {
        result = await doStartReview(data) // Note: for a particular project
        break
      }
      case 'startReviews': {
        result = await doStartReviews() // Note: not for a particular project
        break
      }
      case 'cancelProject': {
        result = await doCancelProject(data)
        break
      }
      case 'completeProject': {
        result = await doCompleteProject(data)
        break
      }
      case 'togglePauseProject': {
        result = await doTogglePauseProject(data)
        break
      }
      case 'setNewReviewInterval': {
        result = await doSetNewReviewInterval(data)
        break
      }
      case 'addProgress': {
        result = await doAddProgressUpdate(data)
        break
      }
      case 'evaluateString': {
        result = await doEvaluateString(data)
        break
      }
      case 'windowResized': {
        // Note: Do not run processActionOnReturn - that calls themeHasChanged / getGlobalSharedData on the WebView,
        // which is already null when this fires from onViewWillDisappear.
        result = doWindowResized()
        return
      }
      case 'showNoteInEditorFromFilename': {
        result = await doShowNoteInEditorFromFilename(data)
        break
      }
      case 'showNoteInEditorFromTitle': {
        result = await doShowNoteInEditorFromTitle(data)
        break
      }
      case 'showLineInEditorFromFilename': {
        result = await doShowLineInEditorFromFilename(data)
        break
      }
      case 'openURL': {
        const urlToOpen = data.url || ''
        if (!urlToOpen) {
          result = { success: false, errorMsg: 'openURL: missing url' }
          break
        }
        // x-apple-reminderkit requires NotePlan >= 3.21.2 (build 1524); older builds block the scheme
        if (isAppleRemindersCallbackURL(urlToOpen) && !usersVersionHas('appleAppCallbacksAvailable')) {
          logWarn('bridgeClickDashboardItem', `openURL blocked: x-apple-reminderkit needs NotePlan >= 3.21.2 (got ${NotePlan.environment.version})`)
          result = { success: false, errorMsg: 'Opening Apple Reminders requires NotePlan 3.21.2 or later.' }
          break
        }
        logDebug('bridgeClickDashboardItem', `openURL: ${urlToOpen}`)
        NotePlan.openURL(urlToOpen)
        result = { success: true, actionsOnSuccess: [], errorMsg: '' }
        break
      }
      case 'moveToNote': {
        result = await doMoveToNote(data)
        break
      }
      case 'moveFromCalToCal': {
        result = await doMoveFromCalToCal(data)
        break
      }
      case 'rescheduleItem': {
        result = await doRescheduleItem(data)
        break
      }
      case 'dashboardSettingsChanged': {
        result = await doSaveDashboardSettingsFromBridge(data, 'dashboardSettings')
        break
      }
      case 'perspectiveSettingsChanged': {
        result = await doSavePerspectiveSettingsFromBridge(data)
        break
      }
      case 'addNewPerspective': {
        result = await doAddNewPerspective(data)
        break
      }
      case 'copyPerspective': {
        result = await doCopyPerspective(data)
        break
      }
      case 'deletePerspective': {
        result = await doDeletePerspective(data)
        break
      }
      case 'switchToPerspective': {
        result = await doSwitchToPerspective(data)
        break
      }
      case 'savePerspective': {
        result = await doSavePerspective(data)
        break
      }
      case 'savePerspectiveAndSwitch': {
        result = await doSavePerspectiveAndSwitchToPerspective(data)
        break
      }
      case 'savePerspectiveAs': {
        result = await doAddNewPerspective(data)
        break
      }
      case 'renamePerspective': {
        result = await doRenamePerspective(data)
        break
      }
      // case 'setSpecificDate': {
      //   result = await doSetSpecificDate(data)
      //   break
      // }
      case 'addChecklist': {
        result = await doAddItem(data)
        break
      }
      case 'addReminder': {
        result = await doAddReminder(data)
        break
      }
      case 'addTask': {
        result = await doAddItem(data)
        break
      }
      case 'addTaskAnywhere': {
        // Note: calls Quick Capture plugin /qath command which doesn't return anything
        await doAddTaskAnywhere()
        result = { success: true }
        break
      }
      // TEST:: removed this as it was not hooked up to any UI element
      // case 'addTaskToFuture': {
      //   result = await doAddItemToFuture(data)
      //   break
      // }
      case 'moveAllTodayToTomorrow': {
        result = await scheduleTodayToTomorrow(data)
        break
      }
      case 'moveOnlyShownTodayToTomorrow': {
        result = await scheduleTodayToTomorrow(data, true) // true = move only shown items
        break
      }
      case 'moveAllYesterdayToToday': {
        result = await scheduleYesterdayOpenToToday(data)
        break
      }
      case 'moveOnlyShownYesterdayToToday': {
        result = await scheduleYesterdayOpenToToday(data, true) // true = move only shown items
        break
      }
      case 'moveAllLastWeekThisWeek': {
        result = await scheduleAllLastWeekThisWeek(data)
        break
      }
      case 'moveOnlyShownLastWeekThisWeek': {
        result = await scheduleAllLastWeekThisWeek(data, true) // true = move only shown items
        break
      }
      case 'moveAllThisWeekNextWeek': {
        result = await scheduleAllThisWeekNextWeek(data)
        break
      }
      case 'moveOnlyShownThisWeekNextWeek': {
        result = await scheduleAllThisWeekNextWeek(data, true) // true = move only shown items
        break
      }
      case 'scheduleAllOverdueToday': {
        result = await scheduleAllOverdueOpenToToday(data)
        break
      }
      case 'scheduleOnlyShownOverdueToday': {
        result = await scheduleAllOverdueOpenToToday(data, true) // true = move only shown items
        break
      }
      case 'startSearch': {
        console.log(`pluginToHTMLBridge: startSearch: data:${JSP(data)}`)
        await externallyStartSearch(data.stringToEvaluate ?? '')
        result = {
          success: true,
          sectionCodes: ['SEARCH'],
          actionsOnSuccess: [],
          errorMsg: '',
        }
        break
      }
      case 'closeSearchSection': {
        result = {
          success: true,
          actionsOnSuccess: ['CLOSE_SEARCH_SECTION'],
          errorMsg: '',
        }
        break
      }
      case 'dismissWhatsNew': {
        const dismissed = await dismissWhatsNewForCurrentVersion()
        result = {
          success: dismissed,
          actionsOnSuccess: dismissed ? ['CLOSE_WHATSNEW_SECTION'] : [],
          errorMsg: dismissed ? '' : 'Could not save What\'s New dismiss setting',
        }
        break
      }

      default: {
        result = {
          success: false,
          errorMsg: `Can't yet handle type ${actionType}`,
        }
        logWarn('bridgeClickDashboardItem', `bridgeClickDashboardItem: can't yet handle type ${actionType}`)
      }
    }
    logTimer('bridgeClickDashboardItem', startTime, `for bridgeClickDashboardItem: "${data.actionType}" before processActionOnReturn()`, 1000)
    if (result) {
      await processActionOnReturn(result, data) // process all actions based on result of handler
    } else {
      logWarn('bridgeClickDashboardItem', `false result from call`)
    }
    logTimer('bridgeClickDashboardItem', startTime, `total runtime for bridgeClickDashboardItem: "${data.actionType}"`, 1000)
  } catch (error) {
    logError(pluginJson, `pluginToHTMLBridge / bridgeClickDashboardItem: ${JSP(error)}`)
  }
}

/**
 * One function to handle all actions on return from the various handlers.
 * On success: run all requested `actionsOnSuccess` (line updates, closes, refreshes, etc.).
 * On failure: run refresh-only actions (handlers often promise "I will refresh"), then show a toast (10s).
 * Toast (not banner) so the message appears before a slow SEARCH refresh finishes, and does not scroll the page.
 * Line mutations, done-count, theme, and perspective actions are skipped on failure.
 * For `REMOVE_LINE_FROM_JSON` after PROJ* list sync: do not send `UPDATE_DATA` using the `reactWindowData` captured at the start of that block;
 * always re-fetch via `getGlobalSharedData` after `updateProjectsListIfProjectSection` so the payload includes in-process `refreshSectionsByCode` merges (see `projectsListSync.js` / `writeAllProjectsList` skip flag).
 * @param {TBridgeClickHandlerResult} handlerResult
 * @param {MessageDataObject} data
 */
async function processActionOnReturn(handlerResultIn: TBridgeClickHandlerResult, data: MessageDataObject) {
  /** Shown after a failed action's refresh. Awaiting it first never resumed (This Year, 2026-12-12), so the refresh never started. */
  let failureToast: ?{ msg: string, level: string } = null
  try {
    // check to see if the theme has changed and if so, update it
    let config: any = await getDashboardSettings()
    // dashboardSettingsChanged already applies CHANGE_THEME + updates pluginData.themeName; avoid redundant full reload.
    const themeChanged = await themeHasChanged(WEBVIEW_WINDOW_ID, config.dashboardTheme)
    if (themeChanged && data.actionType !== 'dashboardSettingsChanged') {
      logDebug('processActionOnReturn', `Theme changed; forcing a refresh of the dashboard`)
      DataStore.invokePluginCommandByName('showDashboardReact', 'jgclark.Dashboard', ['full'])
    }
    if (!handlerResultIn) return
    const handlerResult = handlerResultIn
    const { success, updatedParagraph, errorMsg, errorMessageLevel } = handlerResult
    let enabledSections = getListOfEnabledSections(config)

    if (!success) {
      logDebug('processActionOnReturn', `-> failed (success false) ${errorMsg || ''}`)
      const errorLevel = errorMessageLevel || 'WARN'
      const toastMsg = errorMsg || `Sorry; something's gone wrong for "${data.actionType}"`
      // Handlers often return REFRESH_* with "I will refresh..." -- honour those only; skip line/mutation actions
      const wanted = (handlerResult.actionsOnSuccess ?? []).filter((a) => REFRESH_ACTIONS_ALLOWED_ON_HANDLER_FAILURE.includes(a))
      if (wanted.length === 0) {
        await sendBannerMessage(WEBVIEW_WINDOW_ID, toastMsg, errorLevel)
        return
      }
      // Refresh first. Awaiting the toast (even after the script returned 'ok') never resumed,
      // so Last Week and This Year stayed stale after "I will refresh this section."
      logInfo(
        'processActionOnReturn',
        `-> refresh then toast after failure: [${String(wanted)}] sectionCodes=${String(handlerResult.sectionCodes || [])}`,
      )
      failureToast = { msg: toastMsg, level: errorLevel }
      handlerResult.actionsOnSuccess = wanted
    }

    // Handle the different success cases (and failure-path refresh-only actions above)
    const actionsOnSuccess = handlerResult.actionsOnSuccess ?? []
    /** Used in TB follow-up: `sectionCodes` on the result often means metadata (e.g. PROJACT for list sync), not "refresh these sections again". */
    const hadExplicitRefreshSectionRequestAtStart = actionsOnSuccess.includes('REFRESH_SECTION_IN_JSON')
    if (actionsOnSuccess.length === 0) {
      logDebug('processActionOnReturn', `note: no post process actions to perform`)
      return
    }
    const isProject = data.item?.itemType === 'project'
    const isReminder = data.item?.itemType === 'reminder' || Boolean(data.item?.reminder?.id)
    const actsOnALine = actionsOnSuccess.some((str) => str.includes('LINE'))

    const filename: string = isProject ? data.item?.project?.filename ?? '' : data.item?.para?.filename ?? ''
    logDebug(
      'processActionOnReturn',
      isProject
        ? `item.ID: ${data.item?.ID ?? '?'} = PROJECT: ${data.item?.project?.title || 'no project title'}`
        : isReminder
          ? `item.ID: ${data.item?.ID ?? '?'} = REMINDER: "${data.item?.reminder?.title || ''}" id=${data.item?.reminder?.id || ''}`
          : `item.ID: ${data.item?.ID ?? '?'} = TASK: updatedParagraph "${updatedParagraph?.content ?? 'N/A'}"`,
    )
    // Reminders have no note filename; tasks/projects should
    if (actsOnALine && filename === '' && !isReminder) {
      logWarn('processActionOnReturn', `Starting with no filename`)
    }
    if (filename !== '') {
      // Stale SEARCH/open failures often happen after an in-Editor edit that is not on disk yet.
      // updateCache re-reads the file -- save first when this note is open in Editor.
      // Pass Editor.note (or a filename lookup). NotePlan rejects updateCache(Editor)
      // with "Argument does not match Objective-C Class", which used to skip the refresh below.
      const editorHasThisNote = Editor?.filename === filename
      if (editorHasThisNote) {
        await saveEditorIfNecessary()
      }
      const noteForCache = editorHasThisNote && Editor?.note ? Editor.note : getNoteByFilename(filename)
      if (noteForCache) {
        try {
          DataStore.updateCache(noteForCache, false)
        } catch (cacheErr) {
          logWarn('processActionOnReturn', `updateCache failed for '${filename}': ${cacheErr.message}`)
        }
      }
    }

    if (actionsOnSuccess.includes('REMOVE_LINE_FROM_JSON')) {
      // reactWindowData is used for in-place splices below; after await updateProjectsListIfProjectSection, shared pluginData may be replaced
      // by setPluginData from refreshSomeSections - do not use this reference for the final UPDATE_DATA without re-fetching (see end of block).
      const reactWindowData = await getGlobalSharedData(WEBVIEW_WINDOW_ID)
      const sections = reactWindowData.pluginData.sections
      logDebug('processActionOnReturn', `Starting REMOVE_LINE_FROM_JSON from active sections: ${String(sections.map((s) => s.sectionCode).join(','))}`)

      if (isProject && !data.item?.project?.filename) {
        throw new Error(`unable to find data.item.project.filename`)
      }
      removeLineItemsFromPluginSections(sections, data, isProject, 'initial')

      let updateMsg = `Removed item ${data.item?.ID || '?'}`

      // If this changes a note in the Projects List, advise the P+R plugin to update the Projects List
      const codesFromHandler: Array<TSectionCode> = Array.isArray(handlerResult.sectionCodes) ? handlerResult.sectionCodes : []
      const codesFromData: Array<TSectionCode> = Array.isArray(data.sectionCodes) ? data.sectionCodes : []
      const mergedForProjSync: Array<TSectionCode> = [...codesFromHandler, ...codesFromData]
      const projSectionForSync: ?TSectionCode =
        mergedForProjSync.find((c) => c === 'PROJACT' || c === 'PROJREVIEW') ??
        (data.item?.sectionCode === 'PROJACT' || data.item?.sectionCode === 'PROJREVIEW' ? data.item.sectionCode : null)
      if (filename !== '' && projSectionForSync != null) {
        try {
          logDebug('processActionOnReturn', `- calling updateProjectsListIfProjectSection(filename: ${filename}, projSectionForSync: ${projSectionForSync})`)
          await updateProjectsListIfProjectSection(filename, projSectionForSync)
        } catch (syncErr) {
          logError('processActionOnReturn', `updateProjectsListIfProjectSection after REMOVE_LINE_FROM_JSON: ${syncErr.message}`)
        }
      }
      logDebug('processActionOnReturn', `-> sending UPDATE_DATA after REMOVE_LINE_FROM_JSON`)

      // Re-fetch: reactWindowData was read before splices and before updateProjectsListIfProjectSection (which runs refreshSectionsByCode in-process).
      // Sending that stale object would overwrite merged PROJ* rows; fresh payload matches shared state after list sync + refresh.
      // Re-apply the same row removal on `freshPluginPayload`: getGlobalSharedData often returns a JSON **copy**, so splices on the first
      // snapshot do not affect the object that postMessage serializes; without this, React/Wins still see the completed line in DT.
      const freshPluginPayload = await getGlobalSharedData(WEBVIEW_WINDOW_ID)
      const payloadSections = freshPluginPayload?.pluginData?.sections
      if (Array.isArray(payloadSections)) {
        removeLineItemsFromPluginSections(payloadSections, data, isProject, 'payload')
        if (actionsOnSuccess.includes('REMOVE_SECTION_IF_EMPTY')) {
          const removedEmpty = removeEmptySearchOrSavedSections(payloadSections, handlerResult)
          if (removedEmpty.length) {
            logDebug('processActionOnReturn', `REMOVE_SECTION_IF_EMPTY: removed empty sections [${removedEmpty.join(',')}]`)
            updateMsg += `; removed empty [${removedEmpty.join(',')}]`
          }
        }
      } else {
        logWarn('processActionOnReturn', `REMOVE_LINE_FROM_JSON: fresh pluginData.sections missing; sending reactWindowData fallback`)
      }
      await sendToHTMLWindow(WEBVIEW_WINDOW_ID, 'UPDATE_DATA', freshPluginPayload ?? reactWindowData, updateMsg)
    } else if (actionsOnSuccess.includes('REMOVE_SECTION_IF_EMPTY')) {
      const reactWindowData = await getGlobalSharedData(WEBVIEW_WINDOW_ID)
      const sections = reactWindowData.pluginData.sections
      const removedEmpty = removeEmptySearchOrSavedSections(sections, handlerResult)
      if (removedEmpty.length) {
        logDebug('processActionOnReturn', `REMOVE_SECTION_IF_EMPTY (no REMOVE_LINE): removed [${removedEmpty.join(',')}]`)
        await sendToHTMLWindow(WEBVIEW_WINDOW_ID, 'UPDATE_DATA', reactWindowData, `REMOVE_SECTION_IF_EMPTY: [${removedEmpty.join(',')}]`)
      }
    }

    if (actionsOnSuccess.includes('UPDATE_LINE_IN_JSON')) {
      if (isProject) {
        // For Project items
        logDebug('processActionOnReturn', `UPDATE_LINE_IN_JSON for Project '${filename}': calling updateReactWindowFromLineChange()`)
        await updateReactWindowFromLineChange(handlerResult, data, ['filename', 'itemType', 'project'])
      } else if (isReminder) {
        const reactWindowData = await getGlobalSharedData(WEBVIEW_WINDOW_ID)
        let sections = reactWindowData.pluginData.sections
        const reminderId = data.item?.reminder?.id ?? ''
        const updatedReminder = handlerResult.updatedReminder
        if (!reminderId || !updatedReminder) {
          logWarn('processActionOnReturn', `UPDATE_LINE_IN_JSON reminder missing id or updatedReminder`)
        } else {
          const indexes = findSectionItems(sections, ['itemType', 'reminder.id'], {
            itemType: 'reminder',
            'reminder.id': reminderId,
          })
          if (indexes.length) {
            const itemsToUpdateStr = indexes.map((i) => `s[${i.sectionIndex}_${sections[i.sectionIndex].sectionCode}]:si[${i.itemIndex}]`).join(', ')
            logInfo('processActionOnReturn', `-> found ${indexes.length} reminder item(s) to update: ${itemsToUpdateStr}`)
            sections = copyUpdatedSectionItemData(indexes, ['itemType', 'reminder.title', 'reminder.notes', 'reminder.date', 'reminder.time', 'reminder.priority'], { reminder: updatedReminder }, sections)
            await sendToHTMLWindow(WEBVIEW_WINDOW_ID, 'UPDATE_DATA', reactWindowData, `Updated reminder items ${itemsToUpdateStr}`)
          } else {
            logWarn('processActionOnReturn', `-> no reminder items found to update for reminder.id="${reminderId}"`)
          }
        }
      } else {
        // Handle Task or Message types
        // Find all references to this content (could be in multiple sections)
        const reactWindowData = await getGlobalSharedData(WEBVIEW_WINDOW_ID)
        let sections = reactWindowData.pluginData.sections
        const { content: oldContent = '', filename: oldFilename = '' } = data.item?.para ?? { content: 'error', filename: 'error' }
        const clickedItemID = data.item?.ID ?? ''
        let indexes = findSectionItems(sections, ['itemType', 'para.filename', 'para.content'], {
          itemType: /open|checklist/,
          'para.filename': oldFilename,
          'para.content': oldContent,
        })
        // Same task can be shown in more than one section; content+filename finds those copies.
        // Fall back to the clicked row's ID when that match misses (content drifted since the click).
        if (!indexes.length && clickedItemID) {
          indexes = findSectionItems(sections, ['ID'], { ID: clickedItemID })
          if (indexes.length) {
            logDebug('processActionOnReturn', `-> content/filename match missed; updating by ID ${clickedItemID}`)
          }
        }

        if (!updatedParagraph) {
          logWarn('processActionOnReturn', `UPDATE_LINE_IN_JSON missing updatedParagraph for content="${oldContent}" filename="${oldFilename}"`)
        } else if (indexes.length) {
          const itemsToUpdateStr = indexes.map((i) => `s[${i.sectionIndex}_${sections[i.sectionIndex].sectionCode}]:si[${i.itemIndex}]`).join(', ')
          logInfo('processActionOnReturn', `-> found ${indexes.length} items to update: ${itemsToUpdateStr}`)
          // Note: simpler methods don't work here; need to use copyUpdatedSectionItemData() via applyUpdatedTaskParagraph()
          sections = applyUpdatedTaskParagraph(sections, indexes, updatedParagraph)
          await sendToHTMLWindow(WEBVIEW_WINDOW_ID, 'UPDATE_DATA', reactWindowData, `Updated items ${itemsToUpdateStr} following change in  ${data.item?.ID || '?'}`)
        } else {
          logWarn('processActionOnReturn', `-> no items found to update for content="${oldContent}" filename="${oldFilename}"`)
        }

      }
    }

    if (actionsOnSuccess.includes('APPLY_THEME')) {
      const themeName = String(handlerResult.dashboardThemeName ?? config.dashboardTheme ?? '')
      logDebug('processActionOnReturn', `APPLY_THEME for '${themeName}'`)
      const changeThemeDelivered = await applyDashboardThemeToWebView(themeName)
      if (changeThemeDelivered) {
        await setPluginData({ themeName }, `APPLY_THEME: updated pluginData.themeName`)
      } else if (!actionsOnSuccess.includes('REFRESH_ALL_ENABLED_SECTIONS')) {
        logInfo('processActionOnReturn', `APPLY_THEME failed; falling back to REFRESH_ALL_ENABLED_SECTIONS`)
        await incrementallyRefreshSomeSections({ ...data, sectionCodes: enabledSections })
      }
    }

    // Re-read settings after awaited work above (e.g. APPLY_THEME fallbacks, REMOVE_LINE / P+R sync) so enabled list + payload
    // match the latest persisted dashboardSettings before CLOSE / full refresh / perspective batch.
    let reactWindowDataForCloseOrRefresh = null
    if (
      actionsOnSuccess.includes('CLOSE_UNNEEDED_SECTIONS') ||
      actionsOnSuccess.includes('REFRESH_ALL_ENABLED_SECTIONS') ||
      actionsOnSuccess.includes('PERSPECTIVE_CHANGED') ||
      actionsOnSuccess.includes('ACTIVE_PERSPECTIVE_DEFINITION_CHANGED')
    ) {
      reactWindowDataForCloseOrRefresh = await getGlobalSharedData(WEBVIEW_WINDOW_ID)
      config = await getDashboardSettingsForOpenWebView(reactWindowDataForCloseOrRefresh?.pluginData?.dashboardSettings)
      enabledSections = getListOfEnabledSections(config)
    }

    if (actionsOnSuccess.includes('CLOSE_UNNEEDED_SECTIONS')) {
      // Identify which sections to close (only rows present in plugin JSON; synthetic sections e.g. WINS are injected in React only)
      const reactWindowData = reactWindowDataForCloseOrRefresh ?? (await getGlobalSharedData(WEBVIEW_WINDOW_ID))
      let sections = reactWindowData.pluginData.sections

      // WebView snapshot can lag behind settings just saved to disk; merge dashboard settings from source of truth
      // so client-only sections (e.g. WINS from `winsPriorityMarker`) update on the same `UPDATE_DATA` as section splices.
      // Re-attach perspectiveSettings from the plugin settings cache so a stale WebView copy cannot clear isModified
      // (e.g. after dashboardSettingsChanged on a named perspective, before the user saves the perspective).
      const persistedPluginSettings = await loadDashboardPluginSettings()
      const persistedPerspectiveSettings = persistedPluginSettings?.perspectiveSettings
      reactWindowData.pluginData = {
        ...(reactWindowData.pluginData || {}),
        dashboardSettings: config,
        ...(Array.isArray(persistedPerspectiveSettings) && persistedPerspectiveSettings.length > 0
          ? { perspectiveSettings: persistedPerspectiveSettings }
          : {}),
      }
      // Remove synthetic sections, which are React-only and should not persist in pluginData. 
      sections = sections.filter((section) => !SYNTHETIC_SECTION_CODES.includes(section.sectionCode))
      // Also sync TAG sections with current settings.
      sections = syncTagSectionsWithSettings(sections, config)
      // Note: No addNewTagSections() call needed here:
      // CLOSE_UNNEEDED_SECTIONS only removes/hides stale rows in pluginData; new TAG rows are generated by refresh flows.

      reactWindowData.pluginData.sections = sections
      // `getListOfEnabledSections` is a section-code list (not section-instance list), 
      // so keep synthetic WINS in enabledForClose for accurate client-only section logging when Wins is enabled.
      const enabledForClose: Array<TSectionCode> = [...enabledSections]
      if (config.showWinsSection !== false && !enabledForClose.includes('WINS')) {
        enabledForClose.push('WINS')
      }
      const enabledSectionIDs = enabledForClose.map((s) => sections.find((section) => section.sectionCode === s)?.ID ?? '')
      logDebug('processActionOnReturn', `CLOSE_UNNEEDED_SECTIONS: enabledForClose: [${String(enabledForClose)}] / [${String(enabledSectionIDs)}]`)

      // Section codes present in plugin JSON before any splice (used to explain empty removals when UI hides client-only sections)
      const sectionCodesInPluginJson = new Set(sections.map((s) => s.sectionCode))

      // Handle sections that are not enabled
      const sectionIDsToClose = sections.filter(section => !enabledForClose.includes(section.sectionCode)).map(section => section.ID)
      logDebug('processActionOnReturn', `CLOSE_UNNEEDED_SECTIONS: will close sections: [${sectionIDsToClose.join(',')}]`)
      const actuallyClosedCodes: Array<string> = []
      for (const sectionID of sectionIDsToClose) {
        const sectionIndex = sections.findIndex((section) => section.ID === sectionID)
        if (sectionIndex !== -1) {
          const code = sections[sectionIndex].sectionCode
          logDebug('processActionOnReturn', `Closing section ${String(code)} (ID: ${sectionID})`)
          sections.splice(sectionIndex, 1)
          actuallyClosedCodes.push(code)
        }
      }

      // Handle sections built only in React (`injectSyntheticWinsSection`), not in plugin `sections`
      const clientOnlyHiddenBySettings = SYNTHETIC_SECTION_CODES.filter(
        (code) => !enabledForClose.includes(code) && !sectionCodesInPluginJson.has(code),
      )
      const removedFromJson = actuallyClosedCodes.length ? actuallyClosedCodes.join(',') : 'none'
      const clientOnlyNote =
        clientOnlyHiddenBySettings.length > 0
          ? `; client-only section(s) hidden by settings: [${clientOnlyHiddenBySettings.join(',')}]`
          : ''
      await sendToHTMLWindow(
        WEBVIEW_WINDOW_ID,
        'UPDATE_DATA',
        reactWindowData,
        `CLOSE_UNNEEDED_SECTIONS: removed from plugin JSON: [${removedFromJson}]${clientOnlyNote}`,
      )
    }

    if (actionsOnSuccess.includes('CLOSE_SEARCH_SECTION')) {
      logDebug('processActionOnReturn', `CLOSE_SEARCH_SECTION: closing section: [SEARCH]`)
      const reactWindowData = await getGlobalSharedData(WEBVIEW_WINDOW_ID)
      const sectionToClose = 'SEARCH'
      const actuallyClosed: Array<string> = []
      const sectionIndex = reactWindowData.pluginData.sections.findIndex((section) => section.sectionCode === sectionToClose)
      if (sectionIndex !== -1) {
        logDebug('processActionOnReturn', `Closing section: ${sectionToClose}`)
        reactWindowData.pluginData.sections.splice(sectionIndex, 1)
        actuallyClosed.push(sectionToClose)
      }

      await sendToHTMLWindow(
        WEBVIEW_WINDOW_ID,
        'UPDATE_DATA',
        reactWindowData,
        `Closed section: [${actuallyClosed.join(',')}]`
      )
    }

    if (actionsOnSuccess.includes('CLOSE_WHATSNEW_SECTION')) {
      logDebug('processActionOnReturn', `CLOSE_WHATSNEW_SECTION: closing section: [WHATSNEW]`)
      const reactWindowData = await getGlobalSharedData(WEBVIEW_WINDOW_ID)
      const sectionToClose = 'WHATSNEW'
      const actuallyClosed: Array<string> = []
      const sectionIndex = reactWindowData.pluginData.sections.findIndex((section) => section.sectionCode === sectionToClose)
      if (sectionIndex !== -1) {
        logDebug('processActionOnReturn', `Closing section: ${sectionToClose}`)
        reactWindowData.pluginData.sections.splice(sectionIndex, 1)
        actuallyClosed.push(sectionToClose)
      }

      await sendToHTMLWindow(
        WEBVIEW_WINDOW_ID,
        'UPDATE_DATA',
        reactWindowData,
        `Closed section: [${actuallyClosed.join(',')}]`
      )
    }

    if (actionsOnSuccess.includes('INCREMENT_DONE_COUNT')) {
      const reactWindowData = await getGlobalSharedData(WEBVIEW_WINDOW_ID)
      // Update the total done count for all sections
      const incrementedCount = reactWindowData.pluginData.totalDoneCount + 1
      logDebug('processActionOnReturn', `INCREMENT_DONE_COUNT to ${String(incrementedCount)}`)
      reactWindowData.pluginData.totalDoneCount = incrementedCount
      await sendToHTMLWindow(WEBVIEW_WINDOW_ID, 'UPDATE_DATA', reactWindowData, `Incrementing done counts (ahead of proper background refresh)`)
    }

    // Save+Switch (or any result with both) must not queue two Reviews regenerations. Switch covers the list.
    if (actionsOnSuccess.includes('ACTIVE_PERSPECTIVE_DEFINITION_CHANGED') && actionsOnSuccess.includes('PERSPECTIVE_CHANGED')) {
      logInfo(
        'processActionOnReturn',
        `ACTIVE_PERSPECTIVE_DEFINITION_CHANGED skipped for Reviews (PERSPECTIVE_CHANGED will queue one regen)`,
      )
    } else if (actionsOnSuccess.includes('ACTIVE_PERSPECTIVE_DEFINITION_CHANGED')) {
      logDebug('processActionOnReturn', `ACTIVE_PERSPECTIVE_DEFINITION_CHANGED: queuing Reviews list regen (updated banner) before section refresh`)
      await syncReviewsAfterDashboardFolderFilterChange(data?.perspectiveName || handlerResult.perspectiveName || '')
    }

    if (actionsOnSuccess.includes('PERSPECTIVE_CHANGED')) {
      // doSwitchToPerspective already set firstRun + perspectiveChanging and wiped sections; regenerate next.
      // $FlowFixMe[constant-condition]
      if (PERSPECTIVE_SWITCH_USES_REPLACE_METHOD) {
        logDebug('processActionOnReturn', `PERSPECTIVE_CHANGED: calling batchReplaceSections (for ${String(enabledSections)}; PERSPECTIVE_SWITCH_USES_REPLACE_METHOD=true) ...`)
        await batchReplaceSections({ ...data, sectionCodes: enabledSections, skipPostRefreshHeavyWork: true })
        logDebug('processActionOnReturn', `PERSPECTIVE_CHANGED finished (firstRun/perspectiveChanging cleared in the replace payload)`)
      } else {
        logDebug('processActionOnReturn', `PERSPECTIVE_CHANGED: calling incrementallyRefreshSomeSections (for ${String(enabledSections)}; PERSPECTIVE_SWITCH_USES_REPLACE_METHOD=false) ...`)
        // Seed from doSwitch avoids getGlobalSharedData right after the wipe UPDATE_DATA (that get hung switches).
        await incrementallyRefreshSomeSections(
          { ...data, sectionCodes: enabledSections, skipPostRefreshHeavyWork: true },
          false,
          false,
          handlerResultIn.reactWindowData,
        )
        logDebug('processActionOnReturn', `PERSPECTIVE_CHANGED finished (firstRun/perspectiveChanging cleared on first + last incremental section)`)
      }

      // Reviews Rich list: queue via x-callback (invokePluginCommandByName blocks the JSContext even without await).
      // When the union flag is on and this switch did not change the destination scope's folders, render only.
      const reviewsConfig = await getReviewSettings(true)
      const useAllPerspectives = reviewsConfig?.FFlag_UseCacheOfAllPerspectives === true && reviewsConfig?.usePerspectives === true
      const renderOnly = useAllPerspectives && handlerResultIn.perspectiveScopeFoldersChanged !== true
      scheduleReviewsListAfterPerspectiveSwitch(data?.perspectiveName || handlerResultIn.perspectiveName || '', 'switch', renderOnly)
    }

    if (actionsOnSuccess.includes('REFRESH_ALL_ENABLED_SECTIONS')) {
      logDebug('processActionOnReturn', `REFRESH_ALL_ENABLED_SECTIONS: calling incrementallyRefreshSomeSections (for ${String(enabledSections)}) ...`)
      await incrementallyRefreshSomeSections({ ...data, sectionCodes: enabledSections })
    } else if (actionsOnSuccess.includes('REFRESH_ALL_SECTIONS')) {
      logDebug('processActionOnReturn', `REFRESH_ALL_SECTIONS: calling incrementallyRefreshSomeSections ...`)
      await incrementallyRefreshSomeSections({ ...data, sectionCodes: ALL_SECTION_CODES })
    } else if (actionsOnSuccess.includes('REFRESH_ALL_CALENDAR_SECTIONS')) {
      // Note: not used by anything, as at 2.4.0.b18
      logDebug('processActionOnReturn', `REFRESH_ALL_CALENDAR_SECTIONS: calling incrementallyRefreshSomeSections (for ${String(ALL_CALENDAR_SECTION_CODES)}) ..`)
      // $FlowFixMe[incompatible-type]
      await incrementallyRefreshSomeSections({ ...data, sectionCodes: ALL_CALENDAR_SECTION_CODES })
    } else if (!actionsOnSuccess.includes('PERSPECTIVE_CHANGED')) {
      // At least update TB section (if enabled) whenever any other success-path refresh did not already run.
      // Skip on handler failure: keep the originating-section refresh small so the promised toast cannot interrupt it.
      if (enabledSections.includes('TB') && success) {
        logDebug('processActionOnReturn', `Ensuring REFRESH_SECTION_IN_JSON includes TB ...`)
        if (!actionsOnSuccess.includes('REFRESH_SECTION_IN_JSON')) {
          actionsOnSuccess.push('REFRESH_SECTION_IN_JSON')
        }
        if (hadExplicitRefreshSectionRequestAtStart) {
          if (!handlerResult.sectionCodes) {
            handlerResult.sectionCodes = []
          }
          const codesForTb: Array<TSectionCode> = handlerResult.sectionCodes ?? []
          if (!codesForTb.includes('TB')) {
            handlerResult.sectionCodes = [...codesForTb, 'TB']
          }
        } else {
          // Do not re-use handlerResult.sectionCodes (e.g. ['PROJACT'] from completeTask for P+R sync): a second PROJACT refresh races updateDashboardIfOpen() from writeAllProjectsList and can remove next-action rows again.
          handlerResult.sectionCodes = ['TB']
        }
        logDebug('processActionOnReturn', `... -> ${String(handlerResult.sectionCodes)}`)
      }
    }

    const alreadyDidFullSectionRefresh =
      actionsOnSuccess.includes('REFRESH_ALL_ENABLED_SECTIONS') ||
      actionsOnSuccess.includes('REFRESH_ALL_SECTIONS') ||
      actionsOnSuccess.includes('REFRESH_ALL_CALENDAR_SECTIONS') ||
      actionsOnSuccess.includes('PERSPECTIVE_CHANGED')

    if (actionsOnSuccess.includes('REFRESH_SECTION_IN_JSON') && alreadyDidFullSectionRefresh) {
      logDebug('processActionOnReturn', `REFRESH_SECTION_IN_JSON skipped; a full section refresh already ran`)
    } else if (actionsOnSuccess.includes('REFRESH_SECTION_IN_JSON')) {
      // Prefer explicit handlerResult.sectionCodes, then fall back to data.sectionCodes, then enabled sections, then all sections.
      // This avoids cases (e.g. some addTask flows) where actions request a section refresh but no sectionCodes are provided.
      if (!handlerResult.sectionCodes) {
        logWarn('processActionOnReturn', `REFRESH_SECTION_IN_JSON: no sectionCodes provided from ${data.actionType} and ${filename}; falling back to ALL_SECTION_CODES. Will fallback to refreshing all sections.`)
      }
      // [undefined] is truthy-length and stringifies as empty. Drop those so the dialog's sectionCodes (Y, DT) are used.
      let wantedsectionCodes = (handlerResult.sectionCodes ?? []).filter((code) => Boolean(code))
      if (!wantedsectionCodes.length && data.sectionCodes && data.sectionCodes.length) {
        wantedsectionCodes = data.sectionCodes.filter((code) => Boolean(code))
      }
      if (!wantedsectionCodes.length && enabledSections && enabledSections.length) {
        wantedsectionCodes = enabledSections
      }
      if (!wantedsectionCodes.length) {
        wantedsectionCodes = ALL_SECTION_CODES
        logWarn('processActionOnReturn', `REFRESH_SECTION_IN_JSON: no sectionCodes provided; falling back to ALL_SECTION_CODES`)
      }
      logDebug('processActionOnReturn', `REFRESH_SECTION_IN_JSON: calling refreshSomeSections (for ['${String(wantedsectionCodes)}']) ...`)
      await refreshSomeSections({ ...data, sectionCodes: wantedsectionCodes })
    }

    if (actionsOnSuccess.includes('START_DELAYED_REFRESH_TIMER')) {
      logInfo('processActionOnReturn', `START_DELAYED_REFRESH_TIMER: 😳 NOT NOW setting startDelayedRefreshTimer in pluginData`)
      const reactWindowData = await getGlobalSharedData(WEBVIEW_WINDOW_ID)
      reactWindowData.pluginData.startDelayedRefreshTimer = true
      await sendToHTMLWindow(WEBVIEW_WINDOW_ID, 'UPDATE_DATA', reactWindowData, `Setting startDelayedRefreshTimer`)
    }

    if (failureToast) {
      logInfo('processActionOnReturn', `refresh finished; showing failure toast`)
      try {
        await sendToastMessage(WEBVIEW_WINDOW_ID, failureToast.msg, failureToast.level, FAILURE_REFRESH_TOAST_TIMEOUT_MS)
      } catch (toastErr) {
        logWarn('processActionOnReturn', `failure toast did not finish (${toastErr.message})`)
      }
    }

  } catch (error) {
    logError('processActionOnReturn', `error: ${JSP(error)}: \n${JSP(formatReactError(error))}`)
    clo(data.item, `- data.item at error:`)
  }
}

/**
 * Update React window data based on the result of handling item content update.
 * Purpose: provides a more responsive user experience, by updating the React window's data structure to reflect changes made to individual items without requiring a full refresh of all sections.
 * Called from processActionOnReturn() function following:
 * - Content Updates (Most Common)
 * - Item Type Changes
 * - Project Updates
 *
 * Note: REMOVE_LINE_FROM_JSON is now handled entirely in processActionOnReturn() to avoid duplication.
 *
 * @param {TBridgeClickHandlerResult} handlerResult The result of handling item content update.
 * @param {MessageDataObject} data The data of the item that was updated.
 * @param {Array<string>} fieldPathsToUpdate The field paths to update in React window data -- paths are in SectionItem fields (e.g. "ID" or "para.content")
 */
export async function updateReactWindowFromLineChange(handlerResult: TBridgeClickHandlerResult, data: MessageDataObject, fieldPathsToUpdate: Array<string>): Promise<void> {
  try {
    clo(handlerResult, 'updateReactWindowFLC: handlerResult')
    const { errorMsg, success, updatedParagraph, updatedReminder } = handlerResult
    const actionsOnSuccess = handlerResult.actionsOnSuccess ?? []
    const { ID } = data.item ?? { ID: '?' }
    if (!success) {
      throw new Error(`handlerResult indicates failure with item: ID ${ID}, so won't update window. ${errorMsg || ''}`)
    }
    const isProject = data.item?.itemType === 'project'
    const isReminder = data.item?.itemType === 'reminder' || Boolean(data.item?.reminder?.id)
    const reactWindowData = await getGlobalSharedData(WEBVIEW_WINDOW_ID)
    let sections = reactWindowData.pluginData.sections

    logDebug('updateReactWindowFLC', `for item ID: ${ID} will do [${String(actionsOnSuccess)}] ...`)

    if (updatedParagraph) {
      logDebug(`updateReactWindowFLC`, ` -> updatedParagraph: "${updatedParagraph.content}"`)
      const { content: oldContent = '', filename: oldFilename = '' } = data.item?.para ?? { content: 'error', filename: 'error' }
      // TEST:
      // const newPara: TParagraphForDashboard = makeDashboardParas([updatedParagraph])[0]
      const newPara: TParagraphForDashboard = updatedParagraph
      // get a reference so we can overwrite it later
      // find all references to this content (could be in multiple sections)
      const indexes = findSectionItems(sections, ['itemType', 'para.filename', 'para.content'], {
        itemType: /open|checklist/,
        'para.filename': oldFilename,
        'para.content': oldContent,
      })

      if (indexes.length) {
        logInfo('updateReactWindowFLC', `-> found ${indexes.length} items to update: ${String(indexes.map((i) => `s[${i.sectionIndex}_${sections[i.sectionIndex].sectionCode}]:si[${i.itemIndex}]`).join(', '))}`)
        // Apply the update to all the found sectionItems
        sections = copyUpdatedSectionItemData(indexes, fieldPathsToUpdate, { itemType: newPara.type, para: newPara }, sections)
        clo(reactWindowData.pluginData.sections[0]?.sectionItems[0], 'updateReactWindowFLC: NEW reactWindow JSON sectionItem before sendToHTMLWindow()')
      } else {
        throw new Error(`updateReactWindowFLC: unable to find item to update: ID ${ID} was looking for: content="${oldContent}" filename="${oldFilename}" : ${errorMsg || ''}`)
      }
    } else if (isProject) {
      // For Project items
      const { filename = '' } = data.item?.project ?? { filename: 'error' }
      logInfo('updateReactWindowFLC', `UPDATE_LINE_IN_JSON for '${ID}' = Project '${filename}'. Will sendToHTMLWindow()`)
    } else if (isReminder && updatedReminder) {
      const reminderId = data.item?.reminder?.id ?? ''
      const indexes = findSectionItems(sections, ['itemType', 'reminder.id'], {
        itemType: 'reminder',
        'reminder.id': reminderId,
      })
      if (indexes.length) {
        logInfo('updateReactWindowFLC', `-> found ${indexes.length} reminder item(s) to update`)
        sections = copyUpdatedSectionItemData(indexes, fieldPathsToUpdate, { reminder: updatedReminder }, sections)
      } else {
        throw new Error(`updateReactWindowFLC: unable to find reminder to update: ID ${ID} reminder.id="${reminderId}"`)
      }
    } else {
      // No updatedParagraph provided - this should only happen for project updates or other special cases
      throw new Error(`no updatedParagraph param was given, and its not a Project update. So cannot update react window content for: ID=${ID}. errorMsg=${errorMsg || '-'}`)
    }
    await sendToHTMLWindow(WEBVIEW_WINDOW_ID, 'UPDATE_DATA', reactWindowData, `Single item updated on ID ${ID}`)
  } catch (error) {
    logError('updateReactWindowFLC', error.message)
    clo(data.item, `- data.item at error:`)
  }
}
