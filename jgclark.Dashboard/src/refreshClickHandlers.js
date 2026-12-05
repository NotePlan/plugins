// @flow
//-----------------------------------------------------------------------------
// clickHandlers.js
// Handler functions for refresh-related dashboard clicks that come over the bridge.
// The routing is in pluginToHTMLBridge.js/bridgeClickDashboardItem()
// Last updated 2026-11-03 for v2.6.0.b8 by @jgclark + @CursorAI
//-----------------------------------------------------------------------------

import { SYNTHETIC_SECTION_CODES, WEBVIEW_WINDOW_ID } from './constants'
import { updateDoneCountsFromChangedNotes } from './countDoneTasks'
import {
  getDashboardSettingsForOpenWebView,
  getDisplayListOfSectionCodes,
  getNotePlanSettings,
  handlerResult,
  mergeSections,
  setPluginData,
  isTBSectionEnabled,
  isUndatedOverdueRemindersEnabled,
} from './dashboardHelpers'
import { applyDemoModeGenerationOverrides, getSomeSectionsData, sectionCodesNeedRemindersFetch } from './dataGeneration'
import { getRemindersGeneratedData, type TRemindersGeneratedData } from './dataGenerationReminders'
import { syncTagSectionsWithSettings } from './dashboardSettingsClean'
import { endGeneration, tryBeginGeneration } from './generationLock'
import { uniqueSectionCodes } from './react/components/Section/sectionHelpers'
import { isTagMentionCacheGenerationScheduled } from './tagMentionCache'
import {
  scheduleDeferredPriorityNoteIndexCacheGeneration,
  shouldRunScheduledPriorityNoteIndexCacheGeneration,
} from './priorityNoteIndexCache'
import type { MessageDataObject, TBridgeClickHandlerResult, TPluginData, TSection } from './types'
// TAnyObject is a global from flow-typed/Noteplan.js (do not import from ./types)
import { mergeReminderDisplayById } from '@helpers/NPReminders'
import { clo, JSP, logDebug, logError, logInfo, logTimer, logWarn, timer } from '@helpers/dev'
import { createRunPluginCallbackUrl } from '@helpers/general'
import { getGlobalSharedData } from '@helpers/HTMLView'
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

/**
 * TAG names that appear more than once in the section list.
 * @param {Array<TSection>} sections
 * @returns {Array<string>}
 */
function getDuplicateTagSectionNames(sections: Array<TSection>): Array<string> {
  const counts: Map<string, number> = new Map()
  sections.forEach((section) => {
    if (section.sectionCode !== 'TAG') return
    const name = section.name ?? ''
    counts.set(name, (counts.get(name) ?? 0) + 1)
  })
  return Array.from(counts.entries())
    .filter(([, count]) => count > 1)
    .map(([name]) => name)
}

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
 * @param {?TAnyObject} seedReactWindowData? - plugin-side window seed (perspective switch); skips getGlobalSharedData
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
    // Prefer a seed (perspective switch) so we never getGlobalSharedData right after a large UPDATE_DATA.
    // Otherwise one get for the whole pass; section updates carry this payload forward.
    let reactWindowData: ?TAnyObject = seedReactWindowData
    if (!reactWindowData) {
      reactWindowData = await getGlobalSharedData(WEBVIEW_WINDOW_ID)
    }
    reactWindowData = (await setPluginData(
      { refreshing: true },
      `Starting incremental refresh for sections ${String(sectionCodes)}`,
      reactWindowData,
    )) ?? reactWindowData

    const config = await getDashboardSettingsForOpenWebView(reactWindowData?.pluginData?.dashboardSettings)
    const demoMode = reactWindowData?.pluginData?.demoMode ?? false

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
    // On perspective switch, clear firstRun/perspectiveChanging on the *first* section so a mid-loop
    // hang does not leave the Refresh control stuck on "Generating".
    const endFlags: TAnyObject = { refreshing: false, firstRun: false, perspectiveChanging: false }
    if (setFullRefreshDate) endFlags.lastFullRefresh = new Date()
    const earlyClearGeneratingFlags: ?TAnyObject = skipPostRefreshHeavyWork
      ? { firstRun: false, perspectiveChanging: false }
      : null
    // Carry the plugin-side window payload across sections so each setPluginData does not
    // getGlobalSharedData after a large UPDATE_DATA (that round-trip can hang the JSContext).
    let carriedReactWindowData: ?TAnyObject = reactWindowData
    for (let i = 0; i < sectionCodes.length; i++) {
      const sectionCode = sectionCodes[i]
      logInfo(
        'incrementallyRefreshSomeSections',
        `Generating section ${String(i + 1)}/${String(sectionCodes.length)}: ${sectionCode}`,
      )
      let extraPatch: ?TAnyObject = null
      if (i === sectionCodes.length - 1) {
        extraPatch = endFlags
      } else if (i === 0 && earlyClearGeneratingFlags) {
        extraPatch = earlyClearGeneratingFlags
      }
      const sectionResult = await refreshSomeSections(
        { ...data, sectionCodes: [sectionCode] },
        calledByTrigger,
        cachedRemindersData,
        extraPatch,
        carriedReactWindowData,
        true,
      )
      if (sectionResult.reactWindowData) {
        carriedReactWindowData = sectionResult.reactWindowData
      }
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

    const reactWindowData = await getGlobalSharedData(WEBVIEW_WINDOW_ID)
    const demoMode = reactWindowData?.pluginData?.demoMode ?? false
    const config = await getDashboardSettingsForOpenWebView(reactWindowData?.pluginData?.dashboardSettings)
    const searchTermsForReplace: ?string = reactWindowData?.pluginData?.sections?.find((section) => section.sectionCode === 'SEARCH')?.searchTerms
    const { sections: newSections, reminderDisplayById } = await getSomeSectionsData(
      sectionCodes,
      demoMode,
      false,
      config,
      data.tagsToGenerate,
      null,
      searchTermsForReplace,
    )

    const pluginDataPatch: TAnyObject = { sections: newSections, refreshing: false, firstRun: false, perspectiveChanging: false }
    if (reminderDisplayById) {
      pluginDataPatch.reminderDisplayById = mergeReminderDisplayById(
        reactWindowData?.pluginData?.reminderDisplayById,
        reminderDisplayById,
      )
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
    let reactWindowData: ?TAnyObject = carriedReactWindowData ?? (await getGlobalSharedData(WEBVIEW_WINDOW_ID))
    if (!reactWindowData?.pluginData) {
      logDebug('refreshSomeSections', 'Dashboard shared data not ready yet (no pluginData); cannot refresh')
      return handlerResult(false, [], {
        errorMsg: 'Dashboard shared data not ready yet (no pluginData); refresh skipped',
        errorMessageLevel: 'INFO',
      })
    }
    const pluginData: TPluginData = reactWindowData.pluginData
    if (pluginData.dashboardSettings && !isTBSectionEnabled(pluginData.dashboardSettings) && sectionCodesToRefresh.includes('TB')) {
      sectionCodesToRefresh = sectionCodesToRefresh.filter((sectionCode) => sectionCode !== 'TB')
      logDebug('refreshSomeSections', `Filtered TB from requested sections as Time Block and Current Reminders are both disabled -> ${String(sectionCodesToRefresh)}`)
      if (sectionCodesToRefresh.length === 0) {
        logDebug('refreshSomeSections', 'No eligible sections remain after filtering; skipping refresh')
        if (extraPluginDataPatch) {
          reactWindowData = (await setPluginData(extraPluginDataPatch, 'No eligible sections after TB filter; applying extra pluginData patch', reactWindowData)) ?? reactWindowData
        }
        return handlerResult(true, [], { reactWindowData })
      }
    }
    if (sectionCodesToRefresh.includes('REM') && pluginData.dashboardSettings && !isUndatedOverdueRemindersEnabled(pluginData.dashboardSettings)) {
      sectionCodesToRefresh = sectionCodesToRefresh.filter((sectionCode) => sectionCode !== 'REM')
      logDebug('refreshSomeSections', `Filtered REM from requested sections as Undated/Overdue Reminders (or master Show Reminders) is disabled -> ${String(sectionCodesToRefresh)}`)
      if (sectionCodesToRefresh.length === 0) {
        logDebug('refreshSomeSections', 'No eligible sections remain after filtering; skipping refresh')
        if (extraPluginDataPatch) {
          reactWindowData = (await setPluginData(extraPluginDataPatch, 'No eligible sections after REM filter; applying extra pluginData patch', reactWindowData)) ?? reactWindowData
        }
        return handlerResult(true, [], { reactWindowData })
      }
    }
    // show refreshing message until done
    // `refreshing` is not always a boolean: it can also be an array of section codes while a refresh is in flight.
    // Only start a new refresh marker when there is no active refresh already underway; otherwise preserve the current state.
    if (pluginData.refreshing !== true && !Array.isArray(pluginData.refreshing)) {
      weSetRefreshing = true
      reactWindowData = (await setPluginData(
        { refreshing: sectionCodesToRefresh, currentMaxPriorityFromAllVisibleSections: 0 },
        `Starting refresh for sections ${sectionCodesToRefresh.toString()}`,
        reactWindowData,
      )) ?? reactWindowData
    }
    const config = await getDashboardSettingsForOpenWebView(pluginData.dashboardSettings)
    let existingSections = pluginData.sections

    // Now remove any referenced sections if separateSectionForReferencedNotes is now off
    if (!pluginData.dashboardSettings.separateSectionForReferencedNotes) {
      logDebug('refreshSomeSections', `Removing any referenced sections from inherited set of sections. Started with ${existingSections.length} sections [${getDisplayListOfSectionCodes(existingSections)}]`)
      existingSections = existingSections.filter((section) => !section.isReferenced)
      logDebug('refreshSomeSections', `removal -> ${existingSections.length} sections [${getDisplayListOfSectionCodes(existingSections)}]`)
    }

    // Optional hardening: synthetic sections are React-only; strip them from pluginData before merge.
    existingSections = existingSections.filter((section) => !SYNTHETIC_SECTION_CODES.includes(section.sectionCode))

    // Keep TAG rows in sync with current tagsToShow + showTagSection_* toggles, and dedupe by name.
    existingSections = syncTagSectionsWithSettings(existingSections, config)

    // Ad-hoc SEARCH regenerates inside getSomeSectionsData when we pass the open section's searchTerms.
    const searchTermsForRefresh: ?string = existingSections.find((section) => section.sectionCode === 'SEARCH')?.searchTerms

    // Force the wanted sections to refresh.
    // calledByTrigger (editor save) and an explicit flag (add dialog) both need the open editor:
    // DataStore paragraphs can omit a line that was just written into the note on screen.
    const useEditorWherePossible = calledByTrigger || data.useEditorWherePossible === true
    const { sections: newSections, reminderDisplayById } = await getSomeSectionsData(
      sectionCodesToRefresh,
      pluginData.demoMode,
      useEditorWherePossible,
      config,
      data.tagsToGenerate,
      cachedRemindersData,
      searchTermsForRefresh,
    )
    // logTimer('refreshSomeSections', startTime, `- after getSomeSectionsData(): [${getDisplayListOfSectionCodes(newSections)}]`)
    const mergedSections = mergeSections(existingSections, newSections)
    let mergedSectionsClean = mergedSections.filter((section) => !SYNTHETIC_SECTION_CODES.includes(section.sectionCode))
    mergedSectionsClean = syncTagSectionsWithSettings(mergedSectionsClean, config)
    const duplicateTagNames = getDuplicateTagSectionNames(mergedSectionsClean)
    if (duplicateTagNames.length > 0) {
      logWarn('refreshSomeSections', `Found duplicate TAG section names after merge: [${duplicateTagNames.join(', ')}] in [${getDisplayListOfSectionCodes(mergedSectionsClean)}]`)
    }
    // logTimer('refreshSomeSections', startTime, `- after mergeSections(): [${getDisplayListOfSectionCodes(mergedSectionsClean)}]`)

    const updates: TAnyObject = { sections: mergedSectionsClean }

    if (reminderDisplayById) {
      updates.reminderDisplayById = mergeReminderDisplayById(pluginData.reminderDisplayById, reminderDisplayById)
    } else if (cachedRemindersData?.displayById) {
      updates.reminderDisplayById = mergeReminderDisplayById(pluginData.reminderDisplayById, cachedRemindersData.displayById)
    }

    // Note: updating total done counts is being done elsewhere now

    // Refreshing flag for this payload:
    // - extraPluginDataPatch: parent incremental pass is finishing; its end flags (refreshing false, firstRun false, optional lastFullRefresh) go out with this section update.
    // - else weSetRefreshing: this call turned on the spinner -- always clear it (do not rely on the stale entry snapshot of pluginData.refreshing).
    // - else a parent already owns refreshing (true, or an array of codes); leave it alone.
    if (extraPluginDataPatch) {
      Object.assign(updates, extraPluginDataPatch)
    } else if (weSetRefreshing) {
      updates.refreshing = false
    }
    reactWindowData = (await setPluginData(
      updates,
      `Finished refreshSomeSections for [${String(sectionCodesToRefresh)}] (${timer(startTime)})`,
      reactWindowData,
    )) ?? reactWindowData

    // count sectionItems in all sections
    const totalSectionItems = mergedSectionsClean.reduce((acc, section) => acc + section.sectionItems.length, 0)
    // logDebug('refreshSomeSections', `Total section items: ${totalSectionItems} from [${sectionCodes.toString()}]`)
    logTimer('refreshSomeSections', startTime, `- to generate ${sectionCodesToRefresh.length} section(s) ${sectionCodesToRefresh.toString()}`, 2000)
    return handlerResult(true, [], { sectionItems: totalSectionItems, reactWindowData })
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
