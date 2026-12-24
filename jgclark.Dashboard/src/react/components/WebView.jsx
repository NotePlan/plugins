/****************************************************************************************************************************
 *                             WEBVIEW COMPONENT
 * This is your top-level React component. All other React components should be imported and included below
 ****************************************************************************************************************************/
// @flow

/**
 * IMPORTANT
 * YOU MUST ROLL UP THESE FILES INTO A SINGLE FILE IN ORDER TO USE IT IN THE PLUGIN
 * RUN FROM THE SHELL: node 'jgclark.Dashboard/src/react/support/performRollup.node.js' --watch
 */

/****************************************************************************************************************************
 *                             NOTES
 * WebView should act as a "controlled component", as far as the data from the plugin is concerned.
 * Plugin-related data is always passed in via props, and never stored in state in this component
 *
 * FYI, if you do use state, it is highly recommended when setting state with hooks to use the functional form of setState
 * e.g. setTodos((prevTodos) => [...prevTodos, newTodo]) rather than setTodos([...todos, newTodo])
 * This has cost me a lot of time in debugging stale state issues
 */

/****************************************************************************************************************************
 *                             IMPORTS
 ****************************************************************************************************************************/

import React, { useEffect, useLayoutEffect, useRef, useState, type Node } from 'react'
import { type PassedData } from '../../reactMain.js'
import type { TPerspectiveDef, TReactSettings, TSettingItem } from '../../types'
import { createDashboardSettingsItems } from '../../dashboardSettings'
import { createFilterDropdownItems } from './Header/filterDropdownItems.js'
import Dashboard from './Dashboard.jsx'
import { AppProvider } from './AppContext.jsx'
import { dashboardSettingsDefaults } from '../support/settingsHelpers.js'
import { clo, logDebug, logError } from '@helpers/dev'
import {
  isCoalescedRefreshCommand,
  isLockFreeCommand,
  isQueueableWhilePluginBusy,
  isRecoveryCommand,
  pluginDataLooksBusy,
} from '../pluginCommandGate.js'
import { claimRequestForSending } from '../pluginRequestLifecycle.js'

/**
 * Reduces an array of dashboard settings or filter items into an object with keys and values
 * Sets to the value of the item or the checked value if it is a boolean field or an empty string if none of the above
 * @param {Array<TSettingItem>} items - The array of dashboard settings items.
 * @returns {Object} - The resulting object with settings including defaults.
 */
// function getSettingsObjectFromArray(items: Array<TSettingItem>): { [key: string]: any } {
//   return items.reduce((acc: { [key: string]: any }, item) => {
//     if (item.key) {
//       acc[item.key] = item.value || item.checked || ''
//     }
//     return acc
//   }, {})
// }

/**
 * Root element for the Plugin's React Tree
 * @param {any} data
 * @param {Function} dispatch - function to send data back to the Root Component and plugin
 */

type Props = {
  data: any /* passed in from the plugin as globalSharedData */,
  dispatch: Function,
  reactSettings: TReactSettings,
  setReactSettings: Function,
}

// FIXME(@dbw): move reactSettings out of webview or move some of the calculations in Hooks below to a useEffect to limit rerenders.
// (Really needed: this is firing for every key press in the settings dialog, for example.)
export function WebView({ data, dispatch, reactSettings, setReactSettings }: Props): Node {
  /****************************************************************************************************************************
   *                             HOOKS
   ****************************************************************************************************************************/

  // Note: DBW says this initialisation code could be brought back into the plugin side; it only lives here as this was where we was first needing the data.

  // // set up dashboardSettings state using defaults as the base and then overriding with any values from the plugin saved settings
  // const dSettings = data.pluginData.dashboardSettings || {}
  // // logDebug('WebView', `found ${String(dSettings.length)} dSettings: ${JSON.stringify(dSettings, null, 2)}`)
  // const dSettingsItems = createDashboardSettingsItems(dSettings)
  // const settingsDefaults = getSettingsObjectFromArray(dSettingsItems)
  // const [sectionToggles, _otherToggles] = createFilterDropdownItems(dSettings)
  // const filterSettingsDefaults = getSettingsObjectFromArray(sectionToggles)
  // const otherSettingsDefaults = getSettingsObjectFromArray(_otherToggles)
  // const dashboardSettingsOrDefaults = { ...settingsDefaults, ...filterSettingsDefaults, ...otherSettingsDefaults, ...dSettings, lastChange: `_WebView_DashboardDefaultSettings` }
  // // logDebug('WebView', `dashboardSettingsOrDefaults: ${JSON.stringify(dashboardSettingsOrDefaults, null, 2)}`)

  const initialPerspectiveSettings: Array<TPerspectiveDef> = data.pluginData.perspectiveSettings || []

  /****************************************************************************************************************************
   *                             VARIABLES
   ****************************************************************************************************************************/

  // destructure all the startup data we expect from the plugin
  const { pluginData } = data

  if (!pluginData) throw new Error('WebView: pluginData must be called with an object')
  // logDebug(`Webview received pluginData:\n${JSON.stringify(pluginData, null, 2)}`)

  /**
   * Settings which are local to the React window
   */
  const defaultReactSettings = {
    dialogData: { isOpen: false, isTask: true, details: {} },
  }
  const dashboardSettingsOrDefaults = { ...dashboardSettingsDefaults, ...pluginData.dashboardSettings }

  /****************************************************************************************************************************
   *                             HANDLERS
   ****************************************************************************************************************************/

  /****************************************************************************************************************************
   *                             EFFECTS
   ****************************************************************************************************************************/

  /**
   * Set up the initial React Settings (runs only on load)
   */
  useEffect(() => {
    logDebug('WebView', `useEffect -> setReactSettings() for '_Webview_firstLoad'`)
    // clo(reactSettings, 'WebView useEffect -> reactSettings')
    setReactSettings((prev) => ({ ...prev, ...defaultReactSettings, lastChange: `_Webview_firstLoad` }))
  }, [])

  // Mount effects must not call the plugin in the same turn as the window opening.
  const suppressPluginCommandsRef = useRef(true)
  // NotePlan can start a second onMessageFromHTMLView while the first is at an await; both then
  // hang on getGlobalSharedData. Keep one plugin command in flight from this window.
  const pluginCommandInFlightRef = useRef(false)
  const pluginCommandSawBusyRef = useRef(false)
  // Latest pluginData for the watchdog. The timeout must not close over a stale refreshing flag.
  const pluginDataRef = useRef(pluginData)
  pluginDataRef.current = pluginData
  // FIFO queue: mutations must not overwrite each other while a refresh holds the lock.
  const pendingPluginCommandsRef = useRef<Array<{ command: string, dataToSend: any, additionalInfo: string, updateGlobalData: boolean }>>([])
  const pluginCommandWatchdogRef = useRef<?TimeoutID>(null)
  // Id of the command holding the lock. The plugin echoes it in COMMAND_DONE when that command has finished (#805).
  const inFlightCommandIdRef = useRef<?string>(null)
  const commandCounterRef = useRef(0)
  // True while WebView-side bridge work runs (e.g. the relative-week cache's Calendar calls). That traffic
  // runs on the plugin's JSContext, so a plugin command sent meanwhile can deadlock with it. Hold every
  // command (not only the queueable ones) until the work finishes, then flush the queue.
  const exclusiveBridgeWorkRef = useRef(false)

  useEffect(() => {
    const openGate = setTimeout(() => {
      suppressPluginCommandsRef.current = false
      logDebug('WebView', 'Plugin command gate open after startup')
    }, 0)
    return () => clearTimeout(openGate)
  }, [])

  /**
   * Scroll lives on `.dashboard-sections` (header stays fixed). Fall back to window for older layouts.
   * @returns {number} Current vertical scroll offset
   */
  const getDashboardScrollTop = (): number => {
    const sectionsEl = document.querySelector('.dashboard-sections')
    if (sectionsEl instanceof HTMLElement) return sectionsEl.scrollTop
    return window.scrollY
  }

  /**
   * Restore vertical scroll on the sections container (or window fallback).
   * @param {number} top - Scroll offset to apply
   * @returns {void}
   */
  const setDashboardScrollTop = (top: number): void => {
    const sectionsEl = document.querySelector('.dashboard-sections')
    if (sectionsEl instanceof HTMLElement) {
      sectionsEl.scrollTop = top
      return
    }
    window.scrollTo(0, top)
  }

  /**
   * When the data changes, console.log it so we know and scroll the window
   * Fires after components draw
   */
  useLayoutEffect(() => {
    if (data?.passThroughVars?.lastWindowScrollTop !== undefined && data.passThroughVars.lastWindowScrollTop !== getDashboardScrollTop()) {
      // debug && logDebug(`WebView`, `FYI data watch (for scroll): underlying data has changed, picked up by useEffect. Scrolling to ${String(data.lastWindowScrollTop)}`)
      setDashboardScrollTop(data.passThroughVars.lastWindowScrollTop)
    } else {
      // logDebug(`WebView`, `FYI, data watch (for scroll): underlying data has changed, picked up by useEffect. No scroll info to restore, so doing nothing.`)
    }
  }, [data])

  /****************************************************************************************************************************
   *                        HELPER FUNCTIONS
   ****************************************************************************************************************************/

  /**
   * Add the passthrough variables to the data object that will roundtrip to the plugin and come back in the data object
   * Because any data change coming from the plugin will force a React re-render, we can use this to store data that we want to persist
   * (e.g. lastWindowScrollTop)
   * @param {*} data
   * @returns
   */
  const addPassthroughVars = (data: PassedData): PassedData => {
    const newData = { ...data }
    if (!newData?.passThroughVars) newData.passThroughVars = { lastWindowScrollTop: (0: number) }
    newData.passThroughVars.lastWindowScrollTop = getDashboardScrollTop()
    return newData
  }

  const isPerspectiveSwitchCommand = (command: string): boolean =>
    command === 'switchToPerspective' || command === 'savePerspectiveAndSwitch'

  /**
   * Convenience function to send an action to the plugin and saving any passthrough data first in the Root data store
   * This is useful if you want to save data that you want to persist when the plugin sends data back to the Webview
   * For instance, saving where the scroll position was so that when data changes and the Webview re-renders, it can scroll back to where it was
   * @param {string} command
   * @param {any} dataToSend
   * @oaram {any} additionalInfo
   * @param {boolean} updateGlobalData - if false, don't save any passthrough data (eg scroll position, to try to limit redraws)
   * @returns {boolean} true if the command was sent or queued; false if gated/dropped
   */
  // Note: _dashContext.dashboardSettings is a snapshot taken at send time. When the plugin itself changes
  // settings while handling the command (e.g. switchToPerspective), the plugin must not regenerate from it.
  const withDashContext = (payload: any): any => {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return payload
    const sections = pluginData?.sections
    let searchTerms = ''
    let searchPanelOptions
    if (Array.isArray(sections)) {
      const searchSection = sections.find((section) => section && section.sectionCode === 'SEARCH')
      if (searchSection && typeof searchSection.searchTerms === 'string') searchTerms = searchSection.searchTerms
      searchPanelOptions = searchSection?.searchPanelOptions
    }
    return {
      ...payload,
      _dashContext: {
        demoMode: pluginData?.demoMode === true,
        dashboardSettings: pluginData?.dashboardSettings,
        searchTerms,
        searchPanelOptions,
        themeName: typeof pluginData?.themeName === 'string' ? pluginData.themeName : '',
      },
    }
  }

  const sendActionToPlugin = (command: string, dataToSend: any, additionalInfo: string = '', updateGlobalData: boolean = true): boolean => {
    if (suppressPluginCommandsRef.current) {
      logDebug('WebView', `Startup gate: not sending "${command}" (${additionalInfo})`)
      return false
    }
    const outbound = withDashContext(dataToSend)
    // Lookups (getNotes, getHeadings, getReminderAddOptions, ...) must not take the in-flight
    // lock (a 30s lock after a non-refresh command used to drop them). But they also must not
    // be injected into a live generation: a second onMessageFromHTMLView mid-await deadlocks
    // the JSContext (seen: PRIORITY async finished, then nested Executing function, then silence;
    // Hard Refresh / timer refresh then never left the WebView).
    const isPluginRequest = Boolean(outbound && outbound.__requestType === 'REQUEST')
    const generationBusy = pluginDataLooksBusy(pluginData)
    // Hold while our lock is set, or while pluginData still says a search/refresh is running.
    // The 30s watchdog used to clear the lock during a multi-minute search; the next task click
    // was then sent into that busy JSContext and never ran, so no note opened.
    const pluginBusy = pluginCommandInFlightRef.current || generationBusy

    // Hard Refresh must recover from a stuck refresh (refreshing=true forever). Drop pending
    // clicks -- the window is about to reload -- and clear the in-flight lock so we can send.
    if (isRecoveryCommand(command)) {
      pendingPluginCommandsRef.current = []
      pluginCommandInFlightRef.current = false
      pluginCommandSawBusyRef.current = false
      inFlightCommandIdRef.current = null
      if (pluginCommandWatchdogRef.current) {
        clearTimeout(pluginCommandWatchdogRef.current)
        pluginCommandWatchdogRef.current = null
      }
      logDebug('WebView', `Recovery command "${command}": clearing gate and sending (${additionalInfo})`)
    } else if (exclusiveBridgeWorkRef.current && !isLockFreeCommand(command)) {
      // Never drop a click here: the bridge work takes a second or two, then the queue is flushed.
      pendingPluginCommandsRef.current.push({ command, dataToSend: outbound, additionalInfo, updateGlobalData })
      logDebug('WebView', `Queued "${command}" (${String(pendingPluginCommandsRef.current.length)} pending) until WebView bridge work finishes (${additionalInfo})`)
      return true
    } else if (isPluginRequest && pluginBusy) {
      // Hold lookups while a command is in flight too, not only during a generation. A REQUEST that
      // reached the plugin while an item action was still awaiting deadlocked both (#805: IP sent
      // getItemChildren for the next item straight after the previous item's reschedule).
      pendingPluginCommandsRef.current.push({ command, dataToSend: outbound, additionalInfo, updateGlobalData })
      logDebug(
        'WebView',
        `Queued REQUEST "${command}" (${String(pendingPluginCommandsRef.current.length)} pending) until the plugin is free (${additionalInfo})`,
      )
      return true
    } else if (!isPluginRequest && !isLockFreeCommand(command) && pluginBusy) {
      if (isPerspectiveSwitchCommand(command) || isQueueableWhilePluginBusy(command)) {
        if (isCoalescedRefreshCommand(command)) {
          pendingPluginCommandsRef.current = pendingPluginCommandsRef.current.filter((pending) => pending.command !== command)
        }
        pendingPluginCommandsRef.current.push({ command, dataToSend: outbound, additionalInfo, updateGlobalData })
        logDebug('WebView', `Queued "${command}" (${String(pendingPluginCommandsRef.current.length)} pending) until the in-flight plugin command finishes (${additionalInfo})`)
        return true
      }
      logDebug('WebView', `Not sending "${command}" while another plugin command is in flight (${additionalInfo})`)
      return false
    }
    // Its caller has already reported a withdrawn request as failed, so it must not happen now.
    if (isPluginRequest && !claimRequestForSending(outbound.__correlationId)) {
      logDebug('WebView', `Not sending withdrawn REQUEST "${command}" (${additionalInfo})`)
      return false
    }
    if (!isPluginRequest && !isRecoveryCommand(command) && !isLockFreeCommand(command)) {
      commandCounterRef.current += 1
      const commandId = `${command}-${String(Date.now())}-${String(commandCounterRef.current)}`
      outbound._commandId = commandId
      inFlightCommandIdRef.current = commandId
      pluginCommandInFlightRef.current = true
      pluginCommandSawBusyRef.current = false
      const armPluginCommandWatchdog = () => {
        if (pluginCommandWatchdogRef.current) clearTimeout(pluginCommandWatchdogRef.current)
        // Last resort: the plugin normally sends COMMAND_DONE (#805). This covers a command that never finishes.
        // If pluginData is still busy, keep the lock so a queued open-note click is not fired
        // into a search that has not finished.
        // Section generation is single-flight in generationLock.js, not this watchdog.
        pluginCommandWatchdogRef.current = setTimeout(() => {
          if (!pluginCommandInFlightRef.current) return
          if (pluginDataLooksBusy(pluginDataRef.current)) {
            logDebug('WebView', 'Plugin command still busy; keeping the in-flight lock')
            armPluginCommandWatchdog()
            return
          }
          releasePluginCommandLockAndFlush('watchdog')
        }, 30000)
      }
      armPluginCommandWatchdog()
    }
    logDebug(`Webview`, `sendActionToPlugin: sending sendToPlugin with command:${command}: "${additionalInfo}" dataToSend:`, { messageObject: outbound })
    if (updateGlobalData) {
      const newData = addPassthroughVars(data) // save scroll position and other data in data object at root level
      dispatch('UPDATE_DATA', newData, additionalInfo) // save the data at the Root React Component level, which will give the plugin access to this data also
    }
    sendToPlugin([command, outbound, additionalInfo]) // send action to plugin
    return true
  }

  const releasePluginCommandLockAndFlush = (reason: string) => {
    const hadLock = pluginCommandInFlightRef.current
    if (!hadLock && pendingPluginCommandsRef.current.length === 0) return
    if (hadLock) {
      logDebug('WebView', `Releasing in-flight lock (${reason})`)
      pluginCommandInFlightRef.current = false
      pluginCommandSawBusyRef.current = false
      inFlightCommandIdRef.current = null
      if (pluginCommandWatchdogRef.current) {
        clearTimeout(pluginCommandWatchdogRef.current)
        pluginCommandWatchdogRef.current = null
      }
    }
    // A queued REQUEST does not take the lock, so keep going until a command takes it, the queue is
    // empty, or a generation is running (a send then re-queues its item, so stop to avoid looping).
    while (
      pendingPluginCommandsRef.current.length > 0 &&
      !pluginCommandInFlightRef.current &&
      !exclusiveBridgeWorkRef.current &&
      !pluginDataLooksBusy(pluginDataRef.current)
    ) {
      const pending = pendingPluginCommandsRef.current.shift()
      if (!pending) break
      logDebug(
        'WebView',
        `Flushing queued "${pending.command}" after ${reason} (${String(pendingPluginCommandsRef.current.length)} still pending)`,
      )
      sendActionToPlugin(pending.command, pending.dataToSend, pending.additionalInfo, pending.updateGlobalData)
    }
  }

  const latestReleaseAndFlushRef = useRef<(reason: string) => void>(releasePluginCommandLockAndFlush)
  latestReleaseAndFlushRef.current = releasePluginCommandLockAndFlush

  /**
   * Run WebView-side bridge work (calls that execute on the plugin's JSContext) without overlapping a plugin command.
   * Waits until no command is in flight or queued and no generation is running, then holds new commands
   * until `work` finishes, and flushes them afterwards. Gives up (skipping `work`) if the plugin stays busy.
   * @param {string} label - for logging
   * @param {() => Promise<void>} work
   * @param {number} maxWaitMs - how long to wait for the plugin to be idle (default 120s)
   * @returns {Promise<boolean>} true if `work` ran
   */
  const runExclusiveBridgeWork = async (label: string, work: () => Promise<void>, maxWaitMs: number = 120000): Promise<boolean> => {
    const pollMs = 500
    const startedAt = Date.now()
    const pluginIsIdle = (): boolean =>
      !suppressPluginCommandsRef.current &&
      !pluginCommandInFlightRef.current &&
      !exclusiveBridgeWorkRef.current &&
      pendingPluginCommandsRef.current.length === 0 &&
      !pluginDataLooksBusy(pluginDataRef.current)
    while (!pluginIsIdle()) {
      if (Date.now() - startedAt > maxWaitMs) {
        logDebug('WebView', `runExclusiveBridgeWork: plugin still busy after ${String(maxWaitMs)}ms; skipping "${label}"`)
        return false
      }
      await new Promise((resolve) => setTimeout(resolve, pollMs))
    }
    exclusiveBridgeWorkRef.current = true
    try {
      await work()
    } finally {
      exclusiveBridgeWorkRef.current = false
      // Use the latest render's flush: this closure can be seconds old, and an old sendActionToPlugin
      // would dispatch an out-of-date copy of the window data.
      latestReleaseAndFlushRef.current(`"${label}" finished`)
    }
    return true
  }

  // Release the in-flight lock once the plugin has started and then finished a generation/switch.
  useEffect(() => {
    const busy = pluginDataLooksBusy(pluginData)
    if (busy) {
      pluginCommandSawBusyRef.current = true
      return
    }
    if (pluginCommandInFlightRef.current && pluginCommandSawBusyRef.current) {
      releasePluginCommandLockAndFlush('plugin became idle')
      return
    }
    // Watchdog may already have cleared the lock while a long search was still running.
    // A task click queued because pluginData was busy still needs to be sent once idle.
    if (!pluginCommandInFlightRef.current && pendingPluginCommandsRef.current.length > 0) {
      releasePluginCommandLockAndFlush('plugin became idle with a queued command')
    }
  }, [pluginData.firstRun, pluginData.perspectiveChanging, pluginData.refreshing])

  // The plugin sends COMMAND_DONE when it has finished handling a command (routeRequestsFromReact.js).
  // Release then, unless a generation it started is still running: the idle effect above releases after that.
  // An id we are not waiting for (the lock was already released another way) is ignored.
  useEffect(() => {
    const onCommandDone = (event: MessageEvent) => {
      const message: any = event?.data
      if (!message || message.type !== 'COMMAND_DONE') return
      const commandId = message.payload?.commandId
      if (!commandId || commandId !== inFlightCommandIdRef.current) return
      if (pluginDataLooksBusy(pluginDataRef.current)) {
        pluginCommandSawBusyRef.current = true
        return
      }
      releasePluginCommandLockAndFlush(`plugin finished ${String(message.payload?.actionType ?? '')}`)
    }
    window.addEventListener('message', onCommandDone)
    return () => window.removeEventListener('message', onCommandDone)
  })

  /**
   * Send data back to the plugin to update the data in the plugin
   * This could cause a refresh of the WebView if the plugin sends back new data, so we want to save any passthrough data first
   * In that case, don't call this directly, use sendActionToPlugin() instead
   * @param {[command:string,data:any,additionalDetails:string]} param0
   */
  const sendToPlugin = ([command, data, additionalDetails = '']: [string, any, string]) => {
    if (!command) throw new Error('sendToPlugin: command must be called with a string')
    // logDebug(`Webview`,`sendToPlugin: ${JSON.stringify(command)} ${additionalDetails}`, command, data, additionalDetails)
    if (!data) throw new Error('sendToPlugin: data must be called with an object')
    // logDebug(`WebView: sendToPlugin: command:"${command}" data=${JSON.stringify(data)} `)
    dispatch('SEND_TO_PLUGIN', [command, data], `WebView sending: sendToPlugin: ${String(command)} ${additionalDetails} ${JSON.stringify(data)}`)
  }

  /**
   * Updates the pluginData with the provided new data (must be the whole pluginData object)
   *
   * @param {Object} newData - The new data to update the plugin with,
   * @param {string} messageForLog - An optional message to log with the update
   * @throws {Error} Throws an error if newData is not provided or if it does not have more keys than the current pluginData.
   * @return {void}
   */
  const updatePluginData = (newData: any, messageForLog?: string) => {
    if (!newData) throw new Error('updatePluginData: newData must be called with an object')
    if (Object.keys(newData).length < Object.keys(pluginData).length) {
      throw new Error('updatePluginData: newData must be called with an object that has more keys than the current pluginData. You must send a full pluginData object')
    }
    const newFullData = { ...data, pluginData: newData }
    dispatch('UPDATE_DATA', newFullData, messageForLog) // save the data at the Root React Component level, which will give the plugin access to this data also
  }
  /****************************************************************************************************************************
   *                             RENDER
   ****************************************************************************************************************************/

  // @flow

  return (
    // Note: AppProvider's Props type is AppContextType minus the two dispatchers it creates itself.
    <AppProvider
      sendActionToPlugin={sendActionToPlugin}
      runExclusiveBridgeWork={runExclusiveBridgeWork}
      sendToPlugin={sendToPlugin}
      dispatch={dispatch}
      pluginData={pluginData}
      updatePluginData={updatePluginData}
      reactSettings={reactSettings}
      setReactSettings={setReactSettings}
      dashboardSettings={dashboardSettingsOrDefaults}
      perspectiveSettings={initialPerspectiveSettings}
    >
      <Dashboard pluginData={pluginData} />
    </AppProvider>
  )
}
