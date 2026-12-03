// @flow

// -----------------------------------------------------------------------------
// Plugin to help move selected pargraphs to other notes
// Jonathan Clark
// Last updated 2026-11-16, for v1.8.0, by @jgclark
// -----------------------------------------------------------------------------

import pluginJson from '../plugin.json' // allow changes in plugin.json to trigger recompilation
import { JSP, logDebug, logInfo, logError, logWarn, timer } from "@helpers/dev"
import { showMessage } from '@helpers/userInput'

export { archiveNote, unarchiveNote } from './archive'
export { addIDAndAddToOtherNote } from './IDs'
export { moveCompletedItemsToDoneSectionCommand } from './moveCompletedToDone'
export {
  moveParas,
  moveParaBlock,
  moveParasToCalendarDate,
  moveParasToCalendarWeekly,
  moveParasToNextMonthly,
  moveParasToNextQuarterly,
  moveParasToNextWeekly,
  moveParasToThisMonthly,
  moveParasToThisQuarterly,
  moveParasToThisWeekly,
  moveParasToToday,
  moveParasToTomorrow,
} from './moveItems'
export {
  copyNoteLinks,
  copyRecentNoteLinks,
  moveNoteLinks,
  moveRecentNoteLinks,
} from './noteLinks'
export { smartDuplicateRegularNote } from './smartDuplicate'

const pluginID = "jgclark.Filer"

export function init(): void {
  try {
    // Check for the latest version of the plugin, and if a minor update is available, install it and show a message
    DataStore.installOrUpdatePluginsByID([pluginJson['plugin.id']], false, false, false)
  } catch (error) {
    logError(pluginID, JSP(error))
  }
}

export async function onSettingsUpdated(): Promise<void> {
  // empty, but avoids NotePlan error
}

export async function onUpdateOrInstall(_testUpdate: boolean = false): Promise<void> {
  try {
    // Tell user the plugin has been updated
    if (pluginJson['plugin.lastUpdateInfo'] !== undefined) {
      await showMessage(pluginJson['plugin.lastUpdateInfo'], 'OK, thanks', `Plugin ${pluginJson['plugin.name']}\nupdated to v${pluginJson['plugin.version']}`)
    }
  } catch (error) {
    logError(pluginID, error.message)
  }
}
