// @flow
//--------------------------------------------------------------------------
// Dashboard React component to aggregate data and layout for the dashboard
// Called by WebView component.
// Last updated for 2026-11-01 for v2.6.0.b, @jgclark + @CursorAI
//--------------------------------------------------------------------------

//--------------------------------------------------------------------------
// Imports
//--------------------------------------------------------------------------
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import useRefreshTimer from '../customHooks/useRefreshTimer.jsx'
import useWatchForResizes from '../customHooks/useWatchForResizes.jsx'
import useMidnightRollover from '../customHooks/useMidnightRollover.jsx'
import { DONT_DEDUPE_SECTION_CODES, SECTION_PRIORITY_FOR_DEDUPING, DEFAULT_SECTION_DISPLAY_ORDER } from '../../constants.js'
import { copyUpdatedSectionItemData } from '../../dataGeneration.js'
import { injectSyntheticWinsSection } from '../../dataGenerationPriority'
import { findSectionItems } from '../../dashboardHelpers.js'
import { dashboardSettingDefs, dashboardFilterDefs } from '../../dashboardSettings.js'
import type { TActionButton, TSettingItem } from '../../types.js'
import { useAppContext } from './AppContext.jsx'
import Dialog from './Dialog.jsx'
import { getSectionsWithoutDuplicateLines, countTotalVisibleSectionItems, countSectionsThatWouldDisplay, sortSections, showSectionSettingItems, removeRemindersDuplicatedByLinkedTasks } from './Section/sectionHelpers.js'
import { calculateMaxPriorityAcrossAllSections } from './Section/useSectionSortAndFilter.jsx'
import Header from './Header'
import IdleTimer from './IdleTimer.jsx'
import Section from './Section/Section.jsx'
import '../css/Dashboard.css'
// JS import, not a CSS @import: rollup-plugin-postcss inlines this file. A CSS @import is left as a URL the webview cannot load.
import '../../../../np.Shared/requiredFiles/apple-switch.css'
import { getTestGroups } from './testing/tests'
import PerspectivesTable from './PerspectivesTable.jsx'
import DebugPanel from '@helpers/react/DebugPanel'
import { clo, clof, JSP, logDebug, logError, logInfo, logWarn } from '@helpers/dev'
import { refreshRelativeDatesISOCache } from '@helpers/NPdateTime'
export const standardSections: Array<TSettingItem> = showSectionSettingItems

//--------------------------------------------------------------------------
// Type Definitions
//--------------------------------------------------------------------------
declare var globalSharedData: {
  pluginData: {
    sections: Array<Object>,
  },
}

type Props = {
  pluginData: Object, // the data that was sent from the plugin in the field "pluginData"
}

//--------------------------------------------------------------------------
// Dashboard Component Definition
//--------------------------------------------------------------------------
const Dashboard = ({ pluginData }: Props): React.Node => {
  //----------------------------------------------------------------------
  // Context
  //----------------------------------------------------------------------
  const context = useAppContext()
  const contextRef = useRef(context)

  // Update ref when context changes (necessary for DebugPanel context variables)
  useEffect(() => {
    contextRef.current = context
  }, [context])

  // Define getContext function
  const getContext = () => contextRef.current

  const { reactSettings, setReactSettings, sendActionToPlugin, dashboardSettings, perspectiveSettings, updatePluginData, dispatch } = context

  const { sections: origSections, lastFullRefresh } = pluginData
  // When the plugin splices rows in-place (e.g. REMOVE_LINE_FROM_JSON), `pluginData.sections` often keeps the same array reference;
  // synthetic WINS and dedupe would stay stale unless we also depend on row counts.
  const pluginSectionsShapeKey = origSections.map((s) => `${s.sectionCode}:${s.sectionItems?.length ?? 0}`).join('|')
  // const enabledSectionCodes: Array<TSectionCode> = getListOfEnabledSections(dashboardSettings)

  const logSettings = pluginData.logSettings

  const isRefreshing =
    pluginData.refreshing === true || (Array.isArray(pluginData.refreshing) && pluginData.refreshing.length > 0)

  //----------------------------------------------------------------------
  // Hooks
  //----------------------------------------------------------------------
  // Resizing window is only possible on macOS.
  if (pluginData.platform === 'macOS') {
    useWatchForResizes(sendActionToPlugin)
  }
  // 5s hack timer to work around cache not being reliable (only runs for users, not DEVs, and not in Demo mode)
  const shortDelayTimerIsOn = logSettings._logLevel !== 'DEV' && !pluginData.demoMode
  const { refreshTimer, cancelRefreshTimer } = useRefreshTimer({ maxDelay: 5000, enabled: shortDelayTimerIsOn })

  //----------------------------------------------------------------------
  // Refs
  //----------------------------------------------------------------------
  const containerRef = useRef<?HTMLDivElement>(null)
  // Dedupe empty-state banner: only fire when transitioning into "nothing to show", not on every re-render while empty
  const hadDisplayableSectionsRef = useRef < boolean > (true)

  //----------------------------------------------------------------------
  // State
  //----------------------------------------------------------------------
  const [dropdownMenuOpen, setDropdownMenuOpen] = useState(false)
  const [isViewVisible, setIsViewVisible] = useState(true)

  // Order the display of sections, and count the total number of items to show
  const { sections, totalSectionItems } = useMemo(() => {
    let workingSections = origSections.slice()
    // If wanted, inject the synthetic Wins section built from priority-4 items in current calendar sections
    workingSections = injectSyntheticWinsSection(workingSections, dashboardSettings)
    // Drop Apple Reminder rows when the same item is already shown as a NotePlan task (@remind link)
    workingSections = removeRemindersDuplicatedByLinkedTasks(workingSections.slice())
    if (workingSections.length >= 1 && dashboardSettings?.hideDuplicates) {
      // FIXME: this seems to be called for every section, even on refresh when only 1 section is requested

      // Sections other than the standard task-based ones need to be ignored here
      // $FlowFixMe[incompatible-type]
      const dedupedSections = getSectionsWithoutDuplicateLines(workingSections.slice(), ['filename', 'content'], SECTION_PRIORITY_FOR_DEDUPING, DONT_DEDUPE_SECTION_CODES, dashboardSettings)
      workingSections = dedupedSections
    }

    // $FlowFixMe[incompatible-type]
    const sortedSections = sortSections(workingSections.slice(), DEFAULT_SECTION_DISPLAY_ORDER, dashboardSettings?.customSectionDisplayOrder, dashboardSettings?.tagsToShow)
    const totalVisibleAfterSort = countTotalVisibleSectionItems(sortedSections, dashboardSettings)
    // logDebug('Dashboard:sortSections', `after sort: ${sortedSections.length} (${getDisplayListOfSectionCodes(sortedSections)}) with ${String(countTotalSectionItems(sortedSections, DONT_DEDUPE_SECTION_CODES))} items`)

    return {
      sections: sortedSections,
      totalSectionItems: totalVisibleAfterSort,
    }
  }, [
    origSections,
    pluginSectionsShapeKey,
    dashboardSettings,
    dashboardSettings?.customSectionDisplayOrder,
    dashboardSettings?.hideDuplicates,
    dashboardSettings?.showWinsSection,
    dashboardSettings?.treatTopPriorityAsWins,
    dashboardSettings?.winsPriorityMarker,
  ])

  // For PerspectivesTable
  const settingDefs = useMemo(
    () => [
      { label: 'Sections', key: 'sections', type: 'heading' },
      ...standardSections,
      { label: 'Filters', key: 'filters', type: 'heading' },
      ...dashboardFilterDefs,
      ...dashboardSettingDefs,
    ],
    [],
  )

  // Disable auto-update in Demo mode
  const autoUpdateEnabled = parseInt(dashboardSettings?.autoUpdateAfterIdleTime || '0') > 0 && !pluginData.demoMode && isViewVisible

  // Pause IdleTimer while any of the edit/settings dialogs or dropdown menus are open (DialogForTaskItems, DialogForProjectItems, Dashboard Settings, Header dropdowns)
  const dialogsOpen =
    (reactSettings?.dialogData?.isOpen ?? false) ||
    (reactSettings?.settingsDialog?.isOpen ?? false) ||
    dropdownMenuOpen

  const showDebugPanel = (pluginData?.logSettings?._logLevel === 'DEV' && dashboardSettings?.FFlag_DebugPanel) || false
  const testGroups = useMemo(() => getTestGroups(getContext), [getContext])

  //----------------------------------------------------------------------
  // Constants
  //----------------------------------------------------------------------

  const dashboardContainerStyle = {
    maxWidth: '100%',
    width: '100%',
  }

  //----------------------------------------------------------------------
  // Effects
  //----------------------------------------------------------------------

  // When no sections would render show an INFO banner to confirm this, avoiding the appearance of a bug.
  // Skip while refreshing or mid perspective-switch (switch clears sections to [] before replace/incremental regen sets refreshing).
  useEffect(() => {
    if (pluginData.firstRun || isRefreshing || pluginData.perspectiveChanging || !dashboardSettings) return

    const displayableCount = countSectionsThatWouldDisplay(sections, dashboardSettings)
    if (displayableCount > 0) {
      hadDisplayableSectionsRef.current = true
      return
    }

    // Already shown a banner for this empty stretch
    if (!hadDisplayableSectionsRef.current) return
    hadDisplayableSectionsRef.current = false

    logInfo('Dashboard', 'No sections to display; showing INFO banner')
    dispatch(
      'SHOW_BANNER',
      {
        type: 'INFO',
        msg: 'Your current settings and filters mean there are no items to show.',
        timeout: 7500,
      },
      'no sections to display',
    )
  }, [sections, dashboardSettings, dispatch, isRefreshing, pluginData.firstRun, pluginData.perspectiveChanging, pluginSectionsShapeKey])

  // Force the window to be focused on load so that we can capture clicks on hover
  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.style.cssText = `${containerRef.current.style.cssText} outline: none;`
      containerRef.current.focus()
    }
  }, [])

  // Log an error if dashboardSettings is undefined (should never happen)
  useEffect(() => {
    if (!dashboardSettings) {
      // Fallback or initialization logic for dashboardSettings
      logError('Dashboard', 'dashboardSettings is undefined')
    }
  }, [dashboardSettings])

  // During DEV, temporary code to output variable changes to Chrome DevTools console
  const logChanges = (label: string, value: any) =>
    !window.webkit ? logDebug(`Dashboard`, `${label}${!value || Object.keys(value).length === 0 ? ' (not intialized yet)' : ' changed vvv'}`, value) : null
  useEffect(() => {
    dashboardSettings && Object.keys(dashboardSettings).length > 0 ? logChanges('dashboardSettings', dashboardSettings) : null
  }, [dashboardSettings])

  useEffect(() => {
    logChanges('reactSettings', reactSettings)
  }, [reactSettings])

  useEffect(() => {
    logChanges('pluginData', pluginData)
  }, [pluginData])

  // Sections are loaded before the window opens. Do not call the plugin from this effect:
  // a command started from the WebView while the open path is still settling can leave the
  // JSContext unable to run later clicks (perspective switch included).
  useEffect(() => {
    // Note: This executes before globalSharedData is saved into state
    logInfo('Dashboard/useEffect [] (startup only)', `${sections.length} sections (${origSections.length} origSections): [${sections.map((s) => s.sectionCode).join(', ')}]`)
    if (pluginData.firstRun) {
      logInfo('Dashboard', `Clearing Generating in the window without calling the plugin`)
      updatePluginData({ ...pluginData, firstRun: false }, 'Startup: clear Generating')
    }
  }, [])

  // Relative-week ISO cache after the window is quiet. Calendar bridge traffic during open contended
  // with plugin commands on the same JSContext.
  const relativeDatesRefreshedAfterGenerationRef = useRef(false)
  useEffect(() => {
    if (pluginData.firstRun || relativeDatesRefreshedAfterGenerationRef.current) return
    relativeDatesRefreshedAfterGenerationRef.current = true
    const timeoutId = setTimeout(() => {
      refreshRelativeDatesISOCache().catch((err) => {
        logWarn('Dashboard', `refreshRelativeDatesISOCache failed: ${err?.message ?? String(err)}`)
      })
    }, 2000)
    return () => clearTimeout(timeoutId)
  }, [pluginData.firstRun])

  // Keep the window/tab title in sync. In Main Window / Split View, NotePlan's chrome uses the
  // title from showInMainWindow and does not reliably follow document.title changes that append
  // item counts -- keep a stable "Dashboard" there (empty titles show as "Untitled").
  useEffect(() => {
    const preferred = dashboardSettings?.preferredWindowType
    const isMainOrSplit = preferred === 'Main Window' || preferred === 'Split View' || preferred === 'Main' || preferred === 'Split'
    const windowTitle = isMainOrSplit ? 'Dashboard' : `Dashboard - ${totalSectionItems} items`
    if (document.title !== windowTitle) {
      // logDebug('Dashboard', `in useEffect, setting title to: ${windowTitle}`)
      document.title = windowTitle
    }
  }, [pluginData.sections, totalSectionItems, dashboardSettings?.preferredWindowType])

  // Update dialogData when pluginData changes, e.g. when the dialog is open for a task and you are changing things like priority
  useEffect(() => {
    if (!reactSettings?.dialogData || !reactSettings.dialogData.isOpen || !reactSettings.dialogData.isTask) return
    const { dialogData } = reactSettings
    const { details: dialogItemDetails } = dialogData
    if (!dialogData.isOpen || !dialogItemDetails) return
    // Note, dialogItemDetails (aka dialogData.details) is a MessageDataObject
    if (!dialogData?.details?.item) return
    if (dialogItemDetails?.item?.ID) {
      const { ID: openItemInDialogID } = dialogItemDetails.item
      // logDebug('Dashboard', `in useEffect on dialog details change, openItemInDialogID: ${openItemInDialogID}`)
      const sectionIndexes = findSectionItems(sections, ['ID'], { ID: openItemInDialogID })
      // logDebug('Dashboard', `JSON data changed; sectionIndexes: ${JSP(sectionIndexes, 2)}`)
      if (!sectionIndexes?.length) return
      const matchingIndex = sectionIndexes[0] // there can only be max one match b/c of the ID matching
      // clo(matchingIndex,`Dashboard: matchingIndex`)
      const { sectionIndex, itemIndex } = matchingIndex
      // clo(sections[sectionIndex].sectionItems, `Dashboard : sections[${sectionIndex}] length=${sections[sectionIndex].sectionItems.length}`)
      const newSectionItem = sections[sectionIndex].sectionItems[itemIndex]
      // clo(newSectionItem, `Dashboard: newSectionItem`)
      // clo(`Dashboard: in useEffect on dialog details change, previous dialogData=${JSP(reactSettings?.dialogData)}\n...incoming data=${JSP(newSectionItem, 2)}`)
      // used to do the JSON.stringify to compare, but now that an .updated field is used, they will be different
      if (newSectionItem && newSectionItem.updated && JSON.stringify(newSectionItem) !== JSON.stringify(dialogData?.details?.item)) {
        // hasChild on a just-edited line used to flip true when children() was stale. See makeDashboardParas.
        newSectionItem?.para?.hasChild ? logDebug('Dashboard', `in useEffect on dialog details change, newSectionItem: ${JSP(newSectionItem, 2)}\n...will update dialogData`) : null
        // logDebug('Dashboard', `in useEffect on ${newSectionItem.ID} dialog details change`)
        newSectionItem.updated = false
        setReactSettings((prev) => {
          const newData = {
            ...prev,
            dialogData: {
              ...prev.dialogData,
              details: {
                ...prev.dialogData.details, // to save the clickPosition
                item: newSectionItem,
              },
            },
            lastChange: '_Dialog was open, and data changed underneath',
          }
          // logDebug('Dashboard', `in useEffect on ${newSectionItem.ID} dialog details change, setting reactSettings to: ${JSP(newData, 2)}`)
          return newData
        })
        const updatedSections = copyUpdatedSectionItemData(sectionIndexes, ['updated'], { updated: false }, sections)
        const newPluginData = { ...pluginData, sections: updatedSections }
        updatePluginData(newPluginData, `Dialog updated data then reset for ${newSectionItem.ID}`)
      } else {
        // logDebug('Dashboard', `Dialog details change, newSectionItem: ${newSectionItem.ID}: ${newSectionItem.para?.content ?? '<no para.content>'}`)
      }
    }
  }, [pluginData, setReactSettings, reactSettings?.dialogData])

  // Catch startDelayedRefreshTimer from plugin
  useEffect(() => {
    if (pluginData.startDelayedRefreshTimer) {
      logDebug('Dashboard', `plugin sent pluginData.startDelayedRefreshTimer=true, setting up delayed timer.`)
      updatePluginData({ ...pluginData, startRefreshTimer: false }, 'Got message from plugin; resetting refresh timer')
      if (!reactSettings?.interactiveProcessing) refreshTimer() // start the cache-busting timer if !interactiveProcessing
    }
  }, [pluginData.startDelayedRefreshTimer])

  // Recalculate maximum priority when sections or dashboard settings change (e.g. filters, cancel/complete REMOVE_LINE) so the global threshold can raise and lower without a full refresh.
  // Depend on pluginSectionsShapeKey too: plugin splices often keep the same sections array reference.
  useEffect(() => {
    const newMaxPriority = calculateMaxPriorityAcrossAllSections(sections, {
      treatTopPriorityAsWins: dashboardSettings?.treatTopPriorityAsWins === true,
      winsPriorityMarker: dashboardSettings?.winsPriorityMarker || '>>',
    })
    if (newMaxPriority !== pluginData.currentMaxPriorityFromAllVisibleSections) {
      logDebug('Dashboard', `New max priority after sections/dashboardSettings change: ${newMaxPriority}`)
      updatePluginData({ ...pluginData, currentMaxPriorityFromAllVisibleSections: newMaxPriority }, `Recalculated max priority: ${newMaxPriority}`)
    }
  }, [sections, pluginSectionsShapeKey, dashboardSettings, pluginData.currentMaxPriorityFromAllVisibleSections])

  // Hidden demo/screenshot helpers (`openDemo*Dialog`): open edit dialog for pluginData.openDialogForItemID, then clear it.
  useEffect(() => {
    const itemID = pluginData.openDialogForItemID
    if (!itemID || reactSettings?.dialogData?.isOpen) return
    let foundItem = null
    for (const section of sections) {
      const match = section.sectionItems?.find((i) => i.ID === itemID)
      if (match) {
        foundItem = match
        break
      }
    }
    if (!foundItem) {
      // Sections may still be empty during first paint; keep the request until items exist.
      if (!sections.some((s) => (s.sectionItems?.length ?? 0) > 0)) {
        logDebug('Dashboard', `openDialogForItemID="${itemID}" waiting for sections to populate`)
        return
      }
      logWarn('Dashboard', `openDialogForItemID="${itemID}" not found in ${sections.length} sections; clearing request`)
      updatePluginData({ ...pluginData, openDialogForItemID: undefined }, `Clear missing openDialogForItemID ${itemID}`)
      return
    }
    const isProject = foundItem.itemType === 'project'
    const sectionCode = foundItem.sectionCode || ''
    logDebug('Dashboard', `Opening dialog for item ID="${itemID}" itemType=${String(foundItem.itemType)}`)
    setReactSettings((prev) => ({
      ...prev,
      lastChange: `_Dashboard-DemoDialogOpen-${itemID}`,
      dialogData: {
        isOpen: true,
        isTask: !isProject,
        details: {
          item: foundItem,
          actionType: '(not yet set)',
          sectionCodes: sectionCode ? [sectionCode] : [],
        },
        clickPosition: { clientY: 320, clientX: 420 },
      },
    }))
    updatePluginData({ ...pluginData, openDialogForItemID: undefined }, `Opened dialog for ${itemID}; cleared openDialogForItemID`)
  }, [pluginData.openDialogForItemID, pluginData, reactSettings?.dialogData?.isOpen, sections, setReactSettings, updatePluginData])

  //----------------------------------------------------------------------
  // Handlers
  //----------------------------------------------------------------------

  const handleDialogClose = (xWasClicked: boolean = false) => {
    logDebug('Dashboard', `handleDialogClose() called with xWasClicked=${String(xWasClicked)}`)
    setReactSettings((prevSettings) => ({
      ...prevSettings,
      dialogData: {
        ...prevSettings.dialogData,
        isOpen: false,
        isTask: true,
      },
    }))
  }

  const autoRefresh = useCallback(() => {
    logDebug('Dashboard', `${new Date().toString()} Auto-Refresh time!`)
    const actionType = 'refreshEnabledSections'
    sendActionToPlugin(actionType, { actionType }, 'Auto-Refresh time!', true)
  }, [sendActionToPlugin])

  // Trigger a once-per-day refresh of enabled sections, independent of idle auto-update settings.
  const handleDateRollover = useCallback(() => {
    const actionType = 'refreshEnabledSections'
    logDebug('Dashboard', 'Date rollover detected; sending refreshEnabledSections')
    sendActionToPlugin(actionType, { actionType }, 'Date rollover detected; sending refreshEnabledSections', true)
  }, [sendActionToPlugin])

  // Skip the appear event that fires while the window is first shown. A refresh then is redundant
  // (sections were loaded before open) and used to contend with the open path.
  const skipOpeningAppearRef = useRef(true)
  const refreshVisibleDashboard = useCallback(() => {
    logDebug('Dashboard', 'onViewDidAppear event handler called for Dashboard window')
    setIsViewVisible(true)
    if (skipOpeningAppearRef.current) {
      skipOpeningAppearRef.current = false
      logInfo('Dashboard', 'Window just opened; not starting a refresh from this appear event')
      return
    }
    const actionType = 'refreshEnabledSections'
    sendActionToPlugin(actionType, { actionType }, 'Dashboard window became visible; sending action refreshEnabledSections', true)
  }, [sendActionToPlugin])

  const pauseHiddenDashboard = useCallback(() => {
    logDebug('Dashboard', 'onViewWillDisappear event handler called for Dashboard window')
    setIsViewVisible(false)
    cancelRefreshTimer()
  }, [cancelRefreshTimer])

  useEffect(() => {
    window.addEventListener('onViewDidAppear', refreshVisibleDashboard)
    window.addEventListener('onViewWillDisappear', pauseHiddenDashboard)

    return () => {
      window.removeEventListener('onViewDidAppear', refreshVisibleDashboard)
      window.removeEventListener('onViewWillDisappear', pauseHiddenDashboard)
    }
  }, [pauseHiddenDashboard, refreshVisibleDashboard])

  useMidnightRollover({
    enabled: !pluginData.demoMode,
    userIsInteracting: dialogsOpen,
    isViewVisible,
    onDateRollover: handleDateRollover,
  })

  const hidePerspectivesTable = () => {
    setReactSettings((prevReactSettings) => ({ ...prevReactSettings, perspectivesTableVisible: false }))
  }

  // Maintain a stable button handler reference for each section to avoid unnecessary re-renders.
  const handleSectionButtonClick = useCallback((_button: TActionButton): void => { }, [])

  //----------------------------------------------------------------------
  // Render
  //----------------------------------------------------------------------

  return (
    <>
    <div
      style={dashboardContainerStyle}
      tabIndex={0}
      ref={containerRef}
        className={`dashboard-app ${pluginData.platform ?? ''}${dashboardSettings?.displayDensity === 'Compact' ? ' density-compact' : ''}`.trim()}
    >
      {autoUpdateEnabled && (
          <IdleTimer
            idleTime={parseInt(dashboardSettings?.autoUpdateAfterIdleTime ? dashboardSettings.autoUpdateAfterIdleTime : '15') * 60 * 1000}
            onIdleTimeout={autoRefresh}
            userIsInteracting={dialogsOpen}
          />
      )}
      {/* Note: this is where I might want to put further periodic data generation functions: completed task counter etc. */}
      {reactSettings?.perspectivesTableVisible && (
        // $FlowFixMe[incompatible-type]
        <PerspectivesTable perspectives={perspectiveSettings} settingDefs={settingDefs} onSave={hidePerspectivesTable} onCancel={hidePerspectivesTable} />
      )}
      <div className="dashboard">
          <Header lastFullRefresh={lastFullRefresh} onDropdownMenuOpenChange={setDropdownMenuOpen} />
          <main className="dashboard-sections">
          {sections.map((section, index) => (
            <Section key={`${section.sectionCode}-${index}`} section={section} onButtonClick={handleSectionButtonClick} isViewVisible={isViewVisible} />
          ))}
        </main>
        <Dialog
          onClose={handleDialogClose}
          isOpen={reactSettings?.dialogData?.isOpen ?? false}
          isTask={reactSettings?.dialogData?.isTask ?? false}
          details={reactSettings?.dialogData?.details ?? {}}
        />
      </div>
      {pluginData?.logSettings?._logLevel === 'DEV' && (
          <DebugPanel
            isVisible={showDebugPanel}
            getContext={getContext}
            testGroups={(testGroups: any)}
            defaultExpandedKeys={['Context Variables', 'perspectiveSettings']}
          />
      )}
      </div>
      {/* Note: the Tooltip Portal is deliberately outside the Dashboard Container, not that it seems to have any effect on the tooltip z-index issue. */}
      <div id="tooltip-portal"></div>
    </>
  )
}

export default Dashboard
