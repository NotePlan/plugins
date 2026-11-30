// @flow
//-----------------------------------------------------------------------------
// Tidy plugin
// Jonathan Clark
// Last updated 2026-11-30 for v1.23.0, @jgclark + @CursorAI
//-----------------------------------------------------------------------------

// allow changes in plugin.json to trigger recompilation
import pluginJson from '../plugin.json'
import { JSP, logDebug, logError, logInfo } from '@helpers/dev'
import { pluginUpdated, updateSettingData } from '@helpers/NPConfiguration'
import { editSettings } from '@helpers/NPSettings'
import { findHeadingInNotes } from '@helpers/NPParagraph'

const pluginID = 'np.Tidy'

export {
  removeSectionFromAllNotes,
  removeSectionFromRecentNotes,
} from './tidyRemoveSections'
export {
  logNotesChangedInInterval,
  removeBlankNotes,
  removeDoneMarkers,
  removeDoneTimeParts,
  removeOrphanedBlockIDs,
  removeTodayTagsFromCompletedTodos,
  removeTriggersFromRecentCalendarNotes,
  tidyUpAll,
} from './tidyMain'
export { cancelIncompleteTasksInFolder, cancelIncompleteTasksInPastYear } from './cancelIncompleteTasks'
export { cleanUpNoteFilenames } from './cleanFilenames'
export { listConflicts, openConflictSideBySide, resolveConflictWithCurrentVersion, resolveConflictWithOtherVersion } from './conflicts'
export { listPotentialDoubles } from './doubledNotes'
export { combineDuplicateHeading, listDuplicateHeadings, openDuplicateHeading } from './duplicateHeadings'
export { listDuplicates } from './duplicates'
export { fixAllTitlePipes, fixTitlePipes, listTitleProblems, useFrontmatterTitle, useH1Title } from './titleProblems'
export {
  listEmbeddedMediaProblems,
  removeAllBrokenMediaLinks,
  removeBrokenMediaLink,
  removeUnusedAttachmentFolder,
} from './embeddedMedia'
export {
  removeEmptyElements,
  removeEmptyElementsFromRecentNotes,
  removeEmptyLines,
} from './emptyElements'
export { fileRootNotes } from './fileRoot'
export { listMissingDailyNotes } from './missingDailyNotes'
export { generateRepeatsFromRecentNotes } from './tidyRepeats'
export { listStubs } from './tidyStubs'
export { moveTopLevelTasksInEditor } from './topLevelTasks'

/**
 * Other imports/exports
 */
// eslint-disable-next-line import/order
export { onUpdateOrInstall, init, onSettingsUpdated } from './triggersHooks'
export { openCalendarNoteInSplit } from '@helpers/NPWindows'

// Note: not yet written or used:
// export { onOpen, onEditorWillSave } from './NPTriggers-Hooks'

/**
 * Update Settings/Preferences (for iOS etc)
 * Plugin entrypoint for command: "/<plugin>: Update Plugin Settings/Preferences"
 * @author @dwertheimer
 */
export async function updateSettings(): Promise<void> {
  try {
    logDebug(pluginJson, `updateSettings running`)
    await editSettings(pluginJson)
  } catch (error) {
    logError(pluginJson, JSP(error))
  }
}
