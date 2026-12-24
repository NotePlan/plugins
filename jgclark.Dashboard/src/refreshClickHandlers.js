// @flow
//-----------------------------------------------------------------------------
// clickHandlers.js
// Handler functions for refresh-related dashboard clicks that come over the bridge.
// The routing is in pluginToHTMLBridge.js/bridgeClickDashboardItem()
// Last updated 2026-12-24 for v2.8.1 by @jgclark with Claude
//-----------------------------------------------------------------------------

import { SYNTHETIC_SECTION_CODES, WEBVIEW_WINDOW_ID } from './constants'
import { updateDoneCountsFromChangedNotes } from './countDoneTasks'
import {
  getDashboardSettingsForOpenWebView,
  getNotePlanSettings,
  handlerResult,
  mergeRefreshedSectionsInWebView,
  setPluginData,
  isTBSectionEnabled,
  isUndatedOverdueRemindersEnabled,
} from './dashboardHelpers'
import { applyDemoModeGenerationOverrides, getSomeSectionsData, sectionCodesNeedRemindersFetch } from './dataGeneration'
import { getRemindersGeneratedData, type TRemindersGeneratedData } from './dataGenerationReminders'
import { endGeneration, tryBeginGeneration } from './generationLock'
import { getTagSectionDetails, uniqueSectionCodes } from './react/components/Section/sectionHelpers'
import { getProgressFlagsForSection } from './sectionProgressFlags'
import { isTagMentionCacheGenerationScheduled } from './tagMentionCache'
import {
  scheduleDeferredPriorityNoteIndexCacheGeneration,
  shouldRunScheduledPriorityNoteIndexCacheGeneration,
} from './priorityNoteIndexCache'
import type { MessageDataObject, TBridgeClickHandlerResult } from './types'
// TAnyObject is a global from flow-typed/Noteplan.js (do not import from ./types)
import { mergeReminderDisplayById } from '@helpers/NPReminders'
import { clo, JSP, logDebug, logError, logInfo, logTimer, logWarn, timer } from '@helpers/dev'
import { createRunPluginCallbackUrl } from '@helpers/general'
import { isHTMLWindowOpen, storeWindowRect } from '@helpers/NPWindows'

/**
 * Queue tag/mention cache rebuild via np.Shared x-callback (separate plugin invocation).
 * Inline `generateTagMentionCache` (even without await) can still block the JSContext after its first await.
 * @param {string} reason
 * @returns {void}
 */
function scheduleDeferredTagMentionCacheGeneration(reason: string): void {
  const url = createRunPluginCallbackUrl('np.Shared', 'generateTagMentionCache', [reason])
  logInfo('scheduleDeferredTagMentionCacheGeneration', `Queuing x-callback for: ${reason}`)
  // Clear schedule flag so a concurrent refresh end does not queue a second openURL before this runs.
  DataStore.setPreference('np.Shared.tagMentionCache.regenerateTagMentionCache', null)
  NotePlan.openURL(url)
}

/**
 * Dev / A-B toggle for perspective switch section loading.
 * - false (default): merge via `incrementallyRefreshSomeSections` (same progressive path as Refresh / startup)
 * - true: one-shot `batchReplaceSections` (single paint after the sections: [] wipe)
 */
export const PERSPECTIVE_SWITCH_USES_REPLACE_METHOD = false

/********************************************************************************
 *                             Data types + constants
 *********************************************************************************/

/********************************************************************************
 *                                   HANDLERS
- Handlers should use the standard return type of TBridgeClickHandlerResult
- handlerResult() can be used to create the result object
- Types are defined in types.js
    - type TActionOnReturn = 'UPDATE_CONTENT' | 'REMOVE_LINE' | 'REFRESH_JSON' | 'START_DELAYED_REFRESH_TIMER' etc.
 *********************************************************************************/

/**
 * Loop through sectionCodes and tell the React window to update by re-generating a subset of Sections.
 * Used on first launch (from reactWindowInitialisedSoStartGeneratingData after Dashboard.jsx reports ready) and on full Refresh,
 * so each section can pop in as it is generated.
 *
 * One UPDATE_DATA per section is intentional for that UX. Extra redraws used to come from:
 * - a React useEffect ping-pong after Today loaded (removed; plugin now generates the full enabled list)
 * - a trailing setPluginData for refreshing/firstRun after the last section (now folded into that last section update)
 * - callers using this for 1-3 section post-action refreshes (those now use refreshSomeSections)
 *
 * @param {MessageDataObject} data - set `skipPostRefreshHeavyWork` on perspective switch to skip done-count
 *   recount and to clear firstRun/perspectiveChanging on the first section
 * @param {boolean} calledByTrigger? (default: false)
 * @param {boolean} setFullRefreshDate? (default: false) - whether to set the lastFullRefresh date (default is no)
 * @param {?TAnyObject} seedReactWindowData? - plugin-side window seed (perspective switch); skips getGlobalSharedData. Its dashboardSettings take precedence over data._dashContext.dashboardSettings.
 * @returns {TBridgeClickHandlerResult}
 */
export async function incrementallyRefreshSomeSections(
  data: MessageDataObject,
  calledByTrigger: boolean = false,
  setFullRefreshDate: boolean = false,
  seedReactWindowData: ?TAnyObject = null,
): Promise<TBridgeClickHandlerResult> {
  // Before any await. A second command that waits here deadlocks the JSContext.
  if (!tryBeginGeneration()) {
    logInfo('incrementallyRefreshSomeSections', 'Generation already running; ignoring overlapping refresh')
    return handlerResult(true, [], { errorMsg: 'Generation already running; ignoring overlapping refresh', errorMessageLevel: 'INFO' })
  }
  try {
    const start = new Date()
    const incomingSectionCodes = data.sectionCodes
    if (!incomingSectionCodes || incomingSectionCodes.length === 0) {
      throw new Error('No sections to incrementally refresh. If this happens again, please report it to the developer.')
    }
    // Header Refresh used to send one TAG per visible tag section. One TAG already generates every wanted tag, so collapse duplicates here.
    const sectionCodes = uniqueSectionCodes(incomingSectionCodes)
    if (sectionCodes.length !== incomingSectionCodes.length) {
      logInfo('incrementallyRefreshSomeSections', `Collapsed duplicate section codes (${incomingSectionCodes.length} -> ${sectionCodes.length}): [${String(incomingSectionCodes)}] -> [${String(sectionCodes)}]`)
    }

    if (!isHTMLWindowOpen(WEBVIEW_WINDOW_ID)) {
      logInfo('incrementallyRefreshSomeSections', `- my window is not visible, so not refreshing`)
      return handlerResult(false, [], { errorMsg: 'Dashboard window not visible, so not refreshing', errorMessageLevel: 'INFO' })
    }

    // Opportunistic window size/position save (no WebView JS). Captures pure moves while open; closes the gap if
    // onViewWillDisappear never delivers windowResized (common for floating HTML windows).
    storeWindowRect(WEBVIEW_WINDOW_ID)

    const skipPostRefreshHeavyWork = data.skipPostRefreshHeavyWork === true
    logDebug(
      'incrementallyRefreshSomeSections',
      `Starting incremental refresh for sections [${String(sectionCodes)}] (skipPostRefreshHeavyWork=${String(skipPostRefreshHeavyWork)})`,
    )
    // Do not getGlobalSharedData here. A Refresh click reads the whole window back and never
    // resumes, so the button looks idle and no section is generated. Paint from the WebView copy.
    await setPluginData({ refreshing: true }, `Starting incremental refresh for sections ${String(sectionCodes)}`)

    const seedPluginData = seedReactWindowData?.pluginData
    const dashContext = data._dashContext
    // A plugin-side seed (perspective switch) is authoritative: the WebView's _dashContext snapshot was taken
    // before the plugin changed settings, so it would regenerate with the previous perspective's filters.
    const liveDashboardSettings = seedPluginData?.dashboardSettings || dashContext?.dashboardSettings
    const config = await getDashboardSettingsForOpenWebView((liveDashboardSettings: any))
    const demoMode = dashContext?.demoMode === true || seedPluginData?.demoMode === true
    const searchSectionFromSeed = Array.isArray(seedPluginData?.sections) ? seedPluginData.sections.find((section) => section.sectionCode === 'SEARCH') : null
    const sectionDataBase: MessageDataObject = {
      ...data,
      _dashContext: {
        demoMode,
        dashboardSettings: liveDashboardSettings,
        searchTerms: dashContext?.searchTerms ?? searchSectionFromSeed?.searchTerms ?? '',
        searchPanelOptions: dashContext?.searchPanelOptions ?? searchSectionFromSeed?.searchPanelOptions,
        themeName: dashContext?.themeName ?? '',
      },
    }

    // Prefetch Reminders once for the whole batch. Each per-section refresh would otherwise call
    // Calendar.remindersByLists again (TB, REM, DT, DY, DO, OVERDUE each trigger placement).
    let cachedRemindersData: ?TRemindersGeneratedData = null
    if (sectionCodesNeedRemindersFetch(sectionCodes, config)) {
      logDebug('incrementallyRefreshSomeSections', `Prefetching Reminders once for incremental refresh of ${String(sectionCodes.length)} sections`)
      const generationConfig = applyDemoModeGenerationOverrides(config, demoMode)
      cachedRemindersData = await getRemindersGeneratedData(generationConfig, demoMode)
    }

    // One UPDATE_DATA per section (progressive pop-in). Fold spinner/firstRun/lastFullRefresh into the last
    // section patch so React does not redraw everything again after the last section is already on screen.
    // Also clear perspectiveChanging here so perspective-switch can reuse this path without a trailing
    // setPluginData({ perspectiveChanging: false }) that would re-serialize the full section list.
    // Flags for the sections before the last: see getProgressFlagsForSection.
    const endFlags: TAnyObject = { refreshing: false, firstRun: false, perspectiveChanging: false }
    if (setFullRefreshDate) endFlags.lastFullRefresh = new Date()
    for (let i = 0; i < sectionCodes.length; i++) {
      const sectionCode = sectionCodes[i]
      logInfo(
        'incrementallyRefreshSomeSections',
        `Generating section ${String(i + 1)}/${String(sectionCodes.length)}: ${sectionCode}`,
      )
      const extraPatch = getProgressFlagsForSection(i, sectionCodes.length, skipPostRefreshHeavyWork, endFlags)
      await refreshSomeSections(
        { ...sectionDataBase, sectionCodes: [sectionCode] },
        calledByTrigger,
        cachedRemindersData,
        extraPatch,
        null,
        true,
      )
      logInfo(
        'incrementallyRefreshSomeSections',
        `Finished section ${String(i + 1)}/${String(sectionCodes.length)}: ${sectionCode}`,
      )
    }
    logTimer('incrementallyRefreshSomeSections', start, `- to generate ${sectionCodes.length} sections: ${sectionCodes.toString()}`)

    // Header done counts after sections have been sent (this scan can take >1s).
    // Skip on perspective switch: total is not perspective-scoped; scan would hold the JSContext after paint.
    if (!skipPostRefreshHeavyWork) {
      const NPSettings = await getNotePlanSettings()
      if (NPSettings.doneDatesAvailable) {
        const startTime = new Date()
        const totalDoneCount = await updateDoneCountsFromChangedNotes(`update done counts at end of incrementallyRefreshSomeSections (for [${sectionCodes.join(',')}])`)
        const changedData = {
          totalDoneCount: totalDoneCount,
          firstRun: false, // Ensure firstRun remains false after generation completes
        }
        await setPluginData(changedData, 'Updating doneCounts at end of incrementallyRefreshSomeSections')
        logTimer('incrementallyRefreshSomeSections', startTime, `- to calculate done counts at end of incrementallyRefreshSomeSections`, 200)
      }
    } else {
      logDebug('incrementallyRefreshSomeSections', `- skipping done counts (skipPostRefreshHeavyWork)`)
    }

    // Rebuild scheduled caches in a *separate* plugin invocation (x-callback). Inline generate*
    // (even without await) still runs a sync multi-second scan after its first await and beachballs
    // the JSContext, delaying the next WebView command (measured ~7s scan + stuck follow-up switch).
    if (isTagMentionCacheGenerationScheduled()) {
      logInfo('incrementallyRefreshSomeSections', `- scheduling deferred tag mention cache via x-callback`)
      scheduleDeferredTagMentionCacheGeneration('After incrementally refreshing some sections, as scheduled')
    }
    if (shouldRunScheduledPriorityNoteIndexCacheGeneration()) {
      logInfo('incrementallyRefreshSomeSections', `- scheduling deferred Priority note-index cache via x-callback`)
      scheduleDeferredPriorityNoteIndexCacheGeneration('After incrementally refreshing some sections, as scheduled')
    }

    return handlerResult(true)
  }
  catch (error) {
    // try to close the modal spinner and reset firstRun flag, if necessary
    await setPluginData({ refreshing: false, firstRun: false, perspectiveChanging: false }, `Error in incrementallyRefreshSomeSections; closing modal spinner`)
    logError('incrementallyRefreshSomeSections', error)
    return handlerResult(false, [], { errorMsg: error.message, errorMessageLevel: 'ERROR' })
  } finally {
    endGeneration()
  }
}

/**
 * Generate the given sectionCodes in one shot and replace pluginData.sections wholesale.
 * One setPluginData (no merge). Used for perspective switch: one paint after the sections: [] wipe,
 * so we do not re-serialize a growing list N times while the switch spinner hides pop-in.
 * Caller must pass the complete set of sectionCodes to show.
 *
 * Does not recount header done-task totals. That total is all completions today anywhere, not
 * perspective-scoped, so a switch cannot change it. The scan (`updateDoneCountsFromChangedNotes`)
 * is synchronous and often >1s; running it here kept the "Switching perspectives" spinner up after
 * the new sections were already on screen.
 *
 * Clears `perspectiveChanging` in the same payload as the new sections. A follow-up
 * `setPluginData({ perspectiveChanging: false })` would `getGlobalSharedData` (serialize the whole
 * window state back to the plugin) immediately after posting a large UPDATE_DATA, which blocks the
 * WebView from painting for several seconds.
 *
 * @param {MessageDataObject} data - must include sectionCodes
 * @returns {TBridgeClickHandlerResult}
 */
export async function batchReplaceSections(data: MessageDataObject): Promise<TBridgeClickHandlerResult> {
  if (!tryBeginGeneration()) {
    logInfo('batchReplaceSections', 'Generation already running; ignoring overlapping refresh')
    return handlerResult(true, [], { errorMsg: 'Generation already running; ignoring overlapping refresh', errorMessageLevel: 'INFO' })
  }
  try {
    const start = new Date()
    const { sectionCodes } = data
    if (!sectionCodes) {
      throw new Error('No sections to replace. If this happens again, please report it to the developer.')
    }

    // - add check for window visibility to prevent errors when window is not visible
    if (!isHTMLWindowOpen(WEBVIEW_WINDOW_ID)) {
      logInfo('batchReplaceSections', `- my window is not visible, so not replacing sections`)
      return handlerResult(false, [], { errorMsg: 'Dashboard window not visible, so not refreshing', errorMessageLevel: 'INFO' })
    }

    logDebug('batchReplaceSections', `Starting batch replace for sections [${String(sectionCodes)}]`)
    await setPluginData({ refreshing: true }, `Starting batch replace for sections ${String(sectionCodes)}`)

    const dashContext = data._dashContext
    const demoMode = dashContext?.demoMode === true
    const config = await getDashboardSettingsForOpenWebView((dashContext?.dashboardSettings: any))
    const searchTermsForReplace: ?string = dashContext?.searchTerms || null
    const { sections: newSections, reminderDisplayById } = await getSomeSectionsData(
      sectionCodes,
      demoMode,
      false,
      config,
      data.tagsToGenerate,
      null,
      searchTermsForReplace,
      dashContext?.searchPanelOptions,
    )

    // Replace the section list in the window. Do not read globalSharedData back first.
    const pluginDataPatch: TAnyObject = { sections: newSections, refreshing: false, firstRun: false, perspectiveChanging: false }
    if (reminderDisplayById) {
      pluginDataPatch.reminderDisplayById = reminderDisplayById
    }
    await setPluginData(
      pluginDataPatch,
      `Finished batch replace for [${String(sectionCodes)}] (${timer(start)})`,
    )
    logTimer('batchReplaceSections', start, `- to generate ${sectionCodes.length} sections: ${sectionCodes.toString()}`)

    // Do not recount header done counts here (not perspective-scoped; scan would hold the switch spinner). See JSDoc.

    // Never kick caches inline (same beachball as incremental). Queue x-callback after this command returns.
    if (isTagMentionCacheGenerationScheduled()) {
      logInfo('batchReplaceSections', `- scheduling deferred tag mention cache via x-callback`)
      scheduleDeferredTagMentionCacheGeneration('After batch replacing sections, as scheduled')
    }
    if (shouldRunScheduledPriorityNoteIndexCacheGeneration()) {
      logInfo('batchReplaceSections', `- scheduling deferred Priority note-index cache via x-callback`)
      scheduleDeferredPriorityNoteIndexCacheGeneration('After batch replacing sections, as scheduled')
    }
    return handlerResult(true)
  }
  catch (error) {
    await setPluginData({ refreshing: false, firstRun: false, perspectiveChanging: false }, `Error in batchReplaceSections; closing modal spinner`)
    logError('batchReplaceSections', error)
    return handlerResult(false, [], { errorMsg: error.message, errorMessageLevel: 'ERROR' })
  } finally {
    endGeneration()
  }
}

/**
 * Tell the React window to update by re-generating a subset of Sections.
 * Returns them all in one shot vs incrementallyRefreshSomeSections which updates one at a time.
 *
 * NOTE: We now call getDashboardSettingsForOpenWebView() instead of getDashboardSettings() in order to always use
 * the live, in-memory settings as configured in the React window (which may include unsaved or temporarily overridden values),
 * rather than re-reading from disk or plugin settings. 
 * This ensures that section refreshes accurately reflect any UI-changes made by the user that haven't yet been persisted, 
 * keeping the view consistent with the current dashboard experience (rather than the stale settings on disk).
 *
 * @param {MessageDataObject} data
 * @param {boolean} calledByTrigger? (default: false)
 * @param {?TRemindersGeneratedData} cachedRemindersData? - prefetched Reminders payload reused across an incremental batch
 * @param {?TAnyObject} extraPluginDataPatch? - folded into this call's setPluginData (used by incrementallyRefreshSomeSections on the last section so spinner / firstRun / lastFullRefresh do not need a trailing extra redraw)
 * @param {?TAnyObject} carriedReactWindowData? - plugin-side window payload from a prior section in an incremental loop (skips getGlobalSharedData)
 * @param {boolean} callerHoldsGenerationLock? - true when incrementallyRefreshSomeSections already took the lock
 * @returns {TBridgeClickHandlerResult}
 */
export async function refreshSomeSections(
  data: MessageDataObject,
  calledByTrigger: boolean = false,
  cachedRemindersData?: ?TRemindersGeneratedData,
  extraPluginDataPatch?: ?TAnyObject,
  carriedReactWindowData?: ?TAnyObject,
  callerHoldsGenerationLock: boolean = false,
): Promise<TBridgeClickHandlerResult> {
  // Track whether *this* call turned on the section spinner, so we always clear it even if the
  // entry snapshot of pluginData.refreshing would make the old end-check skip clearing.
  let weSetRefreshing = false
  const acquiredHere = callerHoldsGenerationLock ? false : tryBeginGeneration()
  if (!callerHoldsGenerationLock && !acquiredHere) {
    logInfo('refreshSomeSections', 'Generation already running; ignoring overlapping refresh')
    return handlerResult(true, [], { reactWindowData: carriedReactWindowData })
  }
  try {
    const startTime = new Date()
    let sectionCodesToRefresh = data.sectionCodes
    if (!sectionCodesToRefresh) {
      throw new Error('No sections to refresh. If this happens again, please report it to the developer.')
    }

    logDebug('refreshSomeSections', `Starting for ${String(sectionCodesToRefresh)}`)
    // Save window size and position first, before any WebView JS - this is often the last successful plugin entry while still open.
    if (isHTMLWindowOpen(WEBVIEW_WINDOW_ID)) {
      storeWindowRect(WEBVIEW_WINDOW_ID)
    }
    if (!isHTMLWindowOpen(WEBVIEW_WINDOW_ID)) {
      logDebug('refreshSomeSections', 'Dashboard window is not open; cannot refresh')
      return handlerResult(false, [], {
        errorMsg: 'Dashboard window is not open; refresh skipped',
        errorMessageLevel: 'INFO',
      })
    }
    const dashContext = data._dashContext
    const config = await getDashboardSettingsForOpenWebView((dashContext?.dashboardSettings: any))
    const demoMode = dashContext?.demoMode === true
    if (!isTBSectionEnabled(config) && sectionCodesToRefresh.includes('TB')) {
      sectionCodesToRefresh = sectionCodesToRefresh.filter((sectionCode) => sectionCode !== 'TB')
      logDebug('refreshSomeSections', `Filtered TB from requested sections as Time Block and Current Reminders are both disabled -> ${String(sectionCodesToRefresh)}`)
      if (sectionCodesToRefresh.length === 0) {
        logDebug('refreshSomeSections', 'No eligible sections remain after filtering; skipping refresh')
        if (extraPluginDataPatch) {
          await setPluginData(extraPluginDataPatch, 'No eligible sections after TB filter; applying extra pluginData patch')
        }
        return handlerResult(true, [], {})
      }
    }
    if (sectionCodesToRefresh.includes('REM') && !isUndatedOverdueRemindersEnabled(config)) {
      sectionCodesToRefresh = sectionCodesToRefresh.filter((sectionCode) => sectionCode !== 'REM')
      logDebug('refreshSomeSections', `Filtered REM from requested sections as Undated/Overdue Reminders (or master Show Reminders) is disabled -> ${String(sectionCodesToRefresh)}`)
      if (sectionCodesToRefresh.length === 0) {
        logDebug('refreshSomeSections', 'No eligible sections remain after filtering; skipping refresh')
        if (extraPluginDataPatch) {
          await setPluginData(extraPluginDataPatch, 'No eligible sections after REM filter; applying extra pluginData patch')
        }
        return handlerResult(true, [], {})
      }
    }
    // Parent incremental refresh already set refreshing=true. A lone refresh (Time Block timer,
    // or the section refresh after a move) turns the marker on here so the button shows work in progress.
    if (!callerHoldsGenerationLock) {
      weSetRefreshing = true
      await setPluginData(
        { refreshing: sectionCodesToRefresh, currentMaxPriorityFromAllVisibleSections: 0 },
        `Starting refresh for sections ${sectionCodesToRefresh.toString()}`,
      )
    }

    const enabledTagNames = getTagSectionDetails(config)
      .filter((detail) => (config: $ReadOnly<TAnyObject>)[detail.showSettingName] !== false)
      .map((detail) => detail.sectionName)
    const searchTermsForRefresh: ?string = dashContext?.searchTerms || null

    // calledByTrigger (editor save) and an explicit flag (move / add dialog) both need the open editor:
    // DataStore paragraphs can omit a line that was just written into the note on screen.
    const useEditorWherePossible = calledByTrigger || data.useEditorWherePossible === true
    const { sections: newSections, reminderDisplayById } = await getSomeSectionsData(
      sectionCodesToRefresh,
      demoMode,
      useEditorWherePossible,
      config,
      data.tagsToGenerate,
      cachedRemindersData,
      searchTermsForRefresh,
      dashContext?.searchPanelOptions,
    )

    const updates: TAnyObject = {}
    // - extraPluginDataPatch: parent incremental pass is finishing; its end flags go out with this section.
    // - else weSetRefreshing: this call turned the spinner on, so clear it with the new rows.
    if (extraPluginDataPatch) {
      Object.assign(updates, extraPluginDataPatch)
    } else if (weSetRefreshing) {
      updates.refreshing = false
    }
    let reminderPatch: ?TAnyObject = reminderDisplayById || cachedRemindersData?.displayById || null
    if (reminderPatch) {
      reminderPatch = mergeReminderDisplayById(null, reminderPatch)
    }
    const mergeResult = await mergeRefreshedSectionsInWebView(
      newSections,
      updates,
      {
        dropReferenced: !config.separateSectionForReferencedNotes,
        enabledTagNames,
        syntheticSectionCodes: SYNTHETIC_SECTION_CODES,
      },
      reminderPatch,
      `Finished refreshSomeSections for [${String(sectionCodesToRefresh)}] (${timer(startTime)})`,
    )
    if (mergeResult !== 'ok') {
      logWarn('refreshSomeSections', `WebView section merge returned "${mergeResult}"`)
      // The merge also carries the end flags. Send them on their own, or `refreshing` stays set and
      // the WebView queues every later command (e.g. adding a task) until a Hard Refresh.
      if (Object.keys(updates).length > 0) {
        await setPluginData(updates, 'Section merge failed; applying its flags only')
      }
    }

    const totalSectionItems = newSections.reduce((acc, section) => acc + (section.sectionItems?.length ?? 0), 0)
    logTimer('refreshSomeSections', startTime, `- to generate ${sectionCodesToRefresh.length} section(s) ${sectionCodesToRefresh.toString()}`, 2000)
    return handlerResult(true, [], { sectionItems: totalSectionItems })
  }
  catch (error) {
    // try to close the modal spinner
    await setPluginData({ refreshing: false }, `Error in refreshSomeSections; closing modal spinner`)
    logError('refreshSomeSections', error.message)
    return handlerResult(false, [], { errorMsg: error.message, errorMessageLevel: 'ERROR' })
  } finally {
    if (acquiredHere) endGeneration()
  }
}
