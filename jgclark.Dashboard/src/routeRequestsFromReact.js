// @flow
//--------------------------------------------------------------------------
// Router for REQUEST/RESPONSE pattern from React
// Routes requests to appropriate handlers in requestHandlers folder
// Uses newCommsRouter from @helpers/react/routerUtils for shared scaffolding
//--------------------------------------------------------------------------

import pluginJson from '../plugin.json'
import { WEBVIEW_WINDOW_ID } from './constants'
import { addReminder } from './requestHandlers/addReminder'
import { addTaskToNote } from './requestHandlers/addTaskToNote'
import { getReminderAddOptions } from './requestHandlers/getReminderAddOptions'
import { getItemChildren, updateItemChildren } from './requestHandlers/itemChildren'
import { doWindowResized } from './clickHandlers'
import { bridgeClickDashboardItem } from './pluginToHTMLBridge'
import { sendToHTMLWindow } from '@helpers/HTMLView'
import { logDebug, logError } from '@helpers/dev'
import { newCommsRouter } from '@helpers/react/routerUtils'

// RequestResponse type definition
export type RequestResponse = {
  success: boolean,
  message?: string,
  data?: any,
}

/**
 * Route REQUEST type actions to appropriate handlers
 * Uses async/await pattern - handlers can return values directly (no Promise.resolve needed)
 * Use await to support both sync and async handlers
 * @param {string} actionType - The action/command type
 * @param {any} data - Request data
 * @returns {Promise<RequestResponse>}
 */
async function routeRequest(actionType: string, data: any): Promise<RequestResponse> {
  try {
    logDebug(pluginJson, `[Dashboard/routeRequestsFromReact] routeRequest: actionType="${actionType}"`)

    switch (actionType) {
      case 'addTaskToNote': {
        return await addTaskToNote(data, pluginJson)
      }
      case 'addReminder': {
        return await addReminder(data, pluginJson)
      }
      case 'getReminderAddOptions': {
        return await getReminderAddOptions(data, pluginJson)
      }
      case 'getItemChildren': {
        return getItemChildren(data, pluginJson)
      }
      case 'updateItemChildren': {
        return await updateItemChildren(data, pluginJson)
      }
      default: {
        // Return "not found" to trigger shared handler fallback
        return {
          success: false,
          message: `Unknown request type: "${actionType}"`,
          data: null,
        }
      }
    }
  } catch (error) {
    logError(pluginJson, `[Dashboard/routeRequestsFromReact] routeRequest ERROR: actionType="${actionType}", error="${error.message}"`)
    return {
      success: false,
      message: `Error handling request: ${error.message}`,
      data: null,
    }
  }
}

/**
 * Tell the WebView that this command has finished, so it can release its one-command-at-a-time lock
 * at once instead of waiting for its 30s watchdog (#805). The WebView ignores an id it is not waiting for.
 * Sent last, after any section updates, so a queued command is not sent while this one still runs.
 * @param {?string} commandId - the `_commandId` the WebView put on the command
 * @param {string} actionType - for the log
 */
async function sendCommandDone(commandId: ?string, actionType: string): Promise<void> {
  if (!commandId) return
  try {
    await sendToHTMLWindow(WEBVIEW_WINDOW_ID, 'COMMAND_DONE', { commandId, actionType })
  } catch (error) {
    logError(pluginJson, `[Dashboard/routeRequestsFromReact] sendCommandDone ERROR for "${actionType}": ${error.message}`)
  }
}

/**
 * Handle non-REQUEST actions (using sendActionToPlugin)
 * @param {string} actionType - The action type
 * @param {any} data - Action data
 * @returns {Promise<any>}
 */
async function handleNonRequestAction(actionType: string, data: any): Promise<any> {
  try {
    const dataToSend = { ...data }
    if (!dataToSend.actionType) dataToSend.actionType = actionType
    logDebug(pluginJson, `[Dashboard/routeRequestsFromReact] handleNonRequestAction: "${actionType}"`)

    // Window size/position save: do NOT call getGlobalSharedData / sendToHTMLWindow. On hide/close the WebView is
    // already null (NP logs "The web view is null..."), so the usual router preamble would throw and
    // skip doWindowResized entirely. Plugin-side storeWindowRect only needs the HTMLWindow / customId.
    if (actionType === 'windowResized' || dataToSend.actionType === 'windowResized') {
      logDebug(pluginJson, `[Dashboard/routeRequestsFromReact] windowResized short-path (reason=${String(dataToSend.reason ?? '')})`)
      doWindowResized()
      return {}
    }

    try {
      switch (actionType) {
        case 'SHOW_BANNER': {
          await sendToHTMLWindow(WEBVIEW_WINDOW_ID, 'SHOW_BANNER', dataToSend)
          break
        }
        // Note: SO THAT JGCLARK DOESN'T HAVE TO RE-INVENT THE WHEEL HERE, WE WILL JUST CALL THE PRE-EXISTING FUNCTION bridgeDashboardItem
        // every time.
        // Do not await getGlobalSharedData here first. That round trip from a WebView-invoked command often never
        // resumes on NotePlan Beta, and the previous passThroughVars merge was never written back anyway.
        default: {
          await bridgeClickDashboardItem(dataToSend)
          break
        }
      }
    } finally {
      await sendCommandDone(dataToSend._commandId, actionType)
    }

    return {} // this return value is ignored but needs to exist or we get an error
  } catch (error) {
    logError(pluginJson, `[Dashboard/routeRequestsFromReact] handleNonRequestAction ERROR: actionType="${actionType}", error="${error.message}"`)
    return {}
  }
}

/**
 * Router function that receives requests from the React Window and routes them to the appropriate function
 * Uses newCommsRouter for shared REQUEST/RESPONSE handling with automatic fallback to np.Shared handlers
 * @author @dwertheimer
 */
export const onMessageFromHTMLView: (actionType: string, data: any) => Promise<any> = newCommsRouter({
  routerName: 'Dashboard/routeRequestsFromReact',
  defaultWindowId: WEBVIEW_WINDOW_ID,
  routeRequest: routeRequest,
  handleNonRequestAction: handleNonRequestAction,
  pluginJson: pluginJson,
  useSharedHandlersFallback: true, // Enable automatic fallback to np.Shared handlers
})
