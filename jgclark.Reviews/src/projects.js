// @flow

//-----------------------------------------------------------------------------
// Commands for working with Project and Area notes, seen in NotePlan notes.
// by @jgclark
// Last updated 2026-12-31 for v2.4.0.b5 by @jgclark with Claude
//-----------------------------------------------------------------------------

import moment from 'moment'
import { updateAllProjectsListAfterChange } from './allProjectsListHelpers'
import { Project } from './projectClass'
import { getReviewSettings, type ReviewConfig } from './reviewSettings'
import { finishReviewForNote } from './reviews'
import { renderProjectListsIfOpen } from './reviewsList'
import { clo, JSP, logDebug, logError, logInfo, logWarn } from '@helpers/dev'
import { getOpenEditorFromFilename } from '@helpers/NPEditor'
import { archiveNoteUsingFolder } from '@helpers/NPnote'
import { usersVersionHas } from '@helpers/NPVersions'
import { getInputTrimmed, showMessageYesNo } from '@helpers/userInput'

//-----------------------------------------------------------------------------
// Types & Constants

const thisDayStr = moment().format('YYYY-MM-DD')
const ERROR_FILENAME_PLACEHOLDER = '<error>'
const ARCHIVE_PROMPT_YES = 'Yes'
const ARCHIVE_PROMPT_NO = 'No'

type ProjectCloseoutInputs = {
  willArchive: boolean,
  finalProgressComment: string,
}
const DEFAULT_PROJECT_CLOSEOUT_INPUTS: ProjectCloseoutInputs = {
  willArchive: true,
  finalProgressComment: '',
}

//-----------------------------------------------------------------------------
// Private functions

/**
 * Validate and get note from Editor or argument
 * @param {TNote?} noteArg - Optional note argument
 * @param {string} functionName - Name of calling function for error messages
 * @returns {TNote} Validated note
 * @throws {Error} If note is invalid
 * @private
 */
function validateAndGetNote(noteArg?: TNote, functionName: string = 'function'): TNote {
  const noteMaybe: ?TNote = noteArg ?? Editor?.note
  if (!noteMaybe) {
    throw new Error(`Not in an Editor and no note passed for ${functionName}.`)
  }
  const note: TNote = noteMaybe
  if (note.type === 'Calendar' || note.paragraphs.length < 2) {
    throw new Error(`Not in a Project note (at least 2 lines long) for ${functionName}. (Note title = '${note.title ?? ''}')`)
  }
  return note
}

/**
 * Update the allProjects list and re-render the Rich list in-process if it is open.
 * Do not call Editor.openNoteByFilename here: when the Rich list is in the main window that replaces it,
 * so the HTML refresh can miss the visible view, and a later archive can leave an empty note at the old path.
 * @param {TNote} note - Note whose filename is currently in allProjectsList.json
 * @param {ReviewConfig} config - Review configuration
 * @param {boolean} simplyDelete - When true, remove this filename from the list (archived notes are always excluded)
 * @param {number} scrollPos - Rich list scroll position (pixels)
 * @param {string} filenameForList - Filename to match in allProjectsList.json (use the pre-archive path after a move)
 * @returns {Promise<void>}
 * @private
 */
async function reloadAndUpdateLists(
  note: TNote,
  config: ReviewConfig,
  simplyDelete: boolean,
  scrollPos: number = 0,
  filenameForList: string = note.filename ?? ERROR_FILENAME_PLACEHOLDER,
): Promise<void> {
  DataStore.updateCache(note, true)
  await updateAllProjectsListAfterChange(
    filenameForList,
    simplyDelete,
    config,
    scrollPos,
    { skipRichProjectListIfOpen: true },
  )
  await renderProjectListsIfOpen(config, scrollPos)
}

/**
 * If an Editor pane is still showing the pre-archive path (often empty after a move), open the moved note in that pane.
 * @param {string} originalFilename
 * @param {string} newFilename
 * @returns {Promise<void>}
 * @private
 */
async function retargetOpenEditorAfterArchive(originalFilename: string, newFilename: string): Promise<void> {
  const openEditor = getOpenEditorFromFilename(originalFilename) || getOpenEditorFromFilename(newFilename)
  // $FlowFixMe[method-unbinding] existence check before call; TEditor always defines this when present
  if (!openEditor || typeof openEditor.openNoteByFilename !== 'function') {
    return
  }
  logDebug('retargetOpenEditorAfterArchive', `Opening archived note '${newFilename}' in existing Editor pane`)
  await openEditor.openNoteByFilename(newFilename, false, 0, 0, false, false)
}

/**
 * Convert free text to yes/no boolean with safe default.
 * @param {mixed} value
 * @param {boolean} defaultValue
 * @returns {boolean}
 * @private
 */
function parseBooleanChoice(value: mixed, defaultValue: boolean = false): boolean {
  const raw = String(value ?? '').trim().toLowerCase()
  if (['yes', 'y', 'true', '1', 'archive'].includes(raw)) return true
  if (['no', 'n', 'false', '0', 'keep'].includes(raw)) return false
  return defaultValue
}

/**
 * Parse form result for complete/cancel project closeout form.
 * @param {CommandBarFormResult} formResult
 * @returns {?ProjectCloseoutInputs}
 * @private
 */
function parseProjectCloseoutFormValues(formResult: CommandBarFormResult): ?ProjectCloseoutInputs {
  try {
    if (formResult == null || typeof formResult !== 'object') {
      throw new Error('formResult is null or not an object')
    }
    if (formResult.submitted === false) {
      logDebug('parseProjectCloseoutFormValues', `User didn't submit form`)
      return null
    }
    const fieldMap: { [string]: mixed } = formResult.values ?? {}
    const willArchive = parseBooleanChoice(fieldMap.archiveProject, false)
    const finalProgressComment = String(fieldMap.finalProgressComment ?? '').trim()
    return { willArchive, finalProgressComment }
  } catch (error) {
    logError('parseProjectCloseoutFormValues', `Error parsing form result: ${error.message}`)
    return null
  }
}

/**
 * Collect closeout decisions for complete/cancel project.
 * Uses a single CommandBar form when available in current NotePlan; otherwise falls back to prompts.
 * @param {'completed' | 'cancelled'} actionType
 * @param {string} projectTitle
 * @returns {Promise<?ProjectCloseoutInputs>}
 * @private
 */
async function promptProjectCloseoutInputs(actionType: 'completed' | 'cancelled', projectTitle: string): Promise<?ProjectCloseoutInputs> {
  const actionWord = actionType === 'completed' ? 'Complete' : 'Cancel'
  const commandBarWithForm: any = CommandBar
  if (usersVersionHas('commandBarForms') && typeof commandBarWithForm.showForm === 'function') {
    try {
      const formResult = await commandBarWithForm.showForm({
        title: `${actionWord} Project '${projectTitle}'`,
        submitText: `${actionWord} Project`,
        fields: [
          { type: 'bool', key: 'archiveProject', title: 'Archive project note?', default: true, required: true },
          { type: 'string', key: 'finalProgressComment', title: 'Final progress comment (optional)', description: "Optional final comments to add as a 'Progress' line", required: false, placeholder: 'Optional final comments' },
        ],
      })
      if (formResult == null || formResult.submitted !== true) {
        logDebug('promptProjectCloseoutInputs', `User cancelled the form input; continuing closeout with defaults and no final progress comment`)
        return DEFAULT_PROJECT_CLOSEOUT_INPUTS
      }
      const parsed = parseProjectCloseoutFormValues(formResult)
      if (parsed) {
        return parsed
      }
      logWarn('promptProjectCloseoutInputs', `Could not parse showForm result; continuing closeout with defaults and no final progress comment`)
      return DEFAULT_PROJECT_CLOSEOUT_INPUTS
    } catch (error) {
      logWarn('promptProjectCloseoutInputs', `CommandBar.showForm failed (${error.message}); using separate prompts`)
    }
  }

  const archivePrompt = actionType === 'completed'
    ? 'Archive this completed project note?'
    : 'Archive this cancelled project note?'
  const willArchive = await showMessageYesNo(archivePrompt, [ARCHIVE_PROMPT_YES, ARCHIVE_PROMPT_NO]) === ARCHIVE_PROMPT_YES

  const finalCommentRaw: string | false = await getInputTrimmed(
    'Final progress comment? (optional; leave blank for none)',
    'OK',
    `${actionWord} Project`,
  )
  const finalProgressComment = (finalCommentRaw)
    ? String(finalCommentRaw).trim()
    : ''

  return { willArchive, finalProgressComment }
}

/**
 * Archive a note if requested
 * @param {TNote} note - Note to archive
 * @param {ReviewConfig} config - Review configuration
 * @param {boolean} willArchive - Whether to archive
 * @returns {?string} New filename if archived, null otherwise
 * @private
 */
function archiveNoteIfRequested(note: TNote, config: ReviewConfig, willArchive: boolean): ?string {
  if (!willArchive) {
    return null
  }

  const newFilename = (config.archiveUsingFolderStructure)
    ? archiveNoteUsingFolder(note, config.archiveFolder)
    : DataStore.moveNote(note.filename, config.archiveFolder)

  return newFilename
}

/**
 * Handle post-processing after completing or cancelling a project: optionally move it to the archive,
 * then update the review list and Rich list from the post-move state.
 * Archive runs first so the list/HTML never keep a stale pre-move filename.
 * The Rich list is rendered in-process (not via same-plugin invoke) so the already-open window actually refreshes.
 * @param {TNote} note - Note being processed
 * @param {ReviewConfig} config - Review configuration
 * @param {string} actionType - Type of action ('completed' or 'cancelled')
 * @returns {Promise<void>}
 * @private
 */
async function handleProjectCompletionOrCancellation(
  note: TNote,
  config: ReviewConfig,
  actionType: 'completed' | 'cancelled',
  closeoutInputs: ProjectCloseoutInputs,
  scrollPos: number = 0,
): Promise<void> {
  const { willArchive } = closeoutInputs
  const originalFilename = note.filename ?? ERROR_FILENAME_PLACEHOLDER

  // Archive first so allProjects / Rich list never keep the old path after a move
  const newFilename = archiveNoteIfRequested(note, config, willArchive)
  const didArchive = willArchive && Boolean(newFilename)
  if (didArchive && newFilename) {
    DataStore.updateCache(note, true)
  }

  await reloadAndUpdateLists(note, config, didArchive, scrollPos, originalFilename)

  if (didArchive && newFilename) {
    await retargetOpenEditorAfterArchive(originalFilename, newFilename)
    logInfo(`handleProjectCompletionOrCancellation`, `Project ${actionType} and moved to @Archive (at ${newFilename}), review list updated, and window updated.`)
  } else if (willArchive && !newFilename) {
    logWarn(`handleProjectCompletionOrCancellation`, `Project ${actionType} but archive move did not return a new filename; list updated in place.`)
  } else {
    logInfo(`handleProjectCompletionOrCancellation`, `Project ${actionType}, review list updated, and window updated.`)
  }
}

/**
 * Run complete/cancel project closeout flow with shared logic.
 * @param {'completed' | 'cancelled'} actionType
 * @param {TNote?} noteArg
 * @param {number} scrollPos
 * @returns {Promise<void>}
 * @private
 */
async function runProjectCloseoutAction(
  actionType: 'completed' | 'cancelled',
  noteArg?: TNote,
  scrollPos: number = 0,
): Promise<void> {
  const actionVerb = actionType === 'completed' ? 'completeProject' : 'cancelProject'
  const actionNoun = actionType === 'completed' ? 'completing' : 'cancelling'
  const config: ?ReviewConfig = await getReviewSettings()
  if (!config) {
    logError(`project/${actionVerb}`, 'Error getting review settings.')
    return
  }
  const note = validateAndGetNote(noteArg, actionVerb)
  const thisProject = new Project(note)
  const closeoutInputs = await promptProjectCloseoutInputs(actionType, thisProject.title)
  if (!closeoutInputs) {
    logDebug(`project/${actionVerb}`, `User cancelled ${actionVerb} closeout prompt`)
    return
  }

  if (closeoutInputs.finalProgressComment !== '') {
    await thisProject.addProgressLine('Final progress comment for', {
      comment: closeoutInputs.finalProgressComment,
      progressDateStr: thisDayStr,
      percentStr: '',
    })
  }

  const success = actionType === 'completed'
    ? await thisProject.completeProject()
    : await thisProject.cancelProject()

  if (!success) {
    logError(`project/${actionVerb}`, `Error ${actionNoun} project.`)
    return
  }

  await handleProjectCompletionOrCancellation(note, config, actionType, closeoutInputs, scrollPos)
}

//-----------------------------------------------------------------------------
/**
 * Add progress to a Project note in the Editor (or passed by noteArg)
 * @author @jgclark
 * @param {TNote?} noteArg 
 */
export async function addProgressUpdate(noteArg?: TNote, scrollPos: number = 0): Promise<void> {
  try {
    logDebug('addProgressUpdate', `Starting for ${noteArg ? 'passed note' : 'Editor'}`)

    // Validate note (using try-catch to handle gracefully)
    let note: TNote
    try {
      note = validateAndGetNote(noteArg, 'addProgressUpdate')
    } catch (error) {
      logWarn('addProgressUpdate', error.message)
      return
    }

    // Construct a Project class object from this note
    const thisProject = new Project(note)
    // Add progress line to note, and then update reviewed date
    await thisProject.addProgressLine()
    await finishReviewForNote(note, scrollPos)
  } catch (error) {
    logError('addProgressUpdate', JSP(error))
  }
}

/**
 * Complete a Project/Area in the Editor (or passed by noteArg), by:
 * - adding @completed(<today's date>) to the current note in the Editor
 * - add '#archive' flag to metadata line
 * - remove from this plugin's review list
 * - offer to move it to the @Archive
 * @author @jgclark
 * @param {TNote?} noteArg 
 */
export async function completeProject(noteArg?: TNote, scrollPos: number = 0): Promise<void> {
  try {
    logDebug('project/completeProject', `Starting for ${noteArg ? 'passed note' : 'Editor'}`)
    await runProjectCloseoutAction('completed', noteArg, scrollPos)
  } catch (error) {
    logError('project/completeProject', error.message)
  }
}

/**
 * Bridge function, may be useful for Dashboard
 * @param {string} filename 
 */
export async function completeProjectByFilename(filename: string): Promise<void> {
  try {
    logDebug('project/completeProjectByFilename', `Starting for filename '${filename}'`)
    const note = DataStore.projectNoteByFilename(filename)
    if (note) {
      await completeProject(note)
    } else {
      logWarn('completeProjectByFilename', `Note not found for filename '${filename}'`)
    }
  } catch (error) {
    logError('completeProjectByFilename', error.message)
  }
}

/**
 * Cancel the Project/Area note in the Editor, by:
 * - adding @cancelled(<today's date>) to the current note in the Editor
 * - add '#archive' flag to metadata line
 * - remove from this plugin's review list
 * - offer to move it to the @Archive
 * @author @jgclark
 * @param {TNote?} noteArg 
 */
export async function cancelProject(noteArg?: TNote, scrollPos: number = 0): Promise<void> {
  try {
    logDebug('project/cancelProject', `Starting for ${noteArg ? 'passed note' : 'Editor'}`)
    await runProjectCloseoutAction('cancelled', noteArg, scrollPos)
  } catch (error) {
    logError('cancelProject', error.message)
  }
}

/**
 * Bridge function, may be useful for Dashboard
 * @param {string} filename 
 */
export async function cancelProjectByFilename(filename: string): Promise<void> {
  try {
    logDebug('cancelProjectByFilename', `Starting for filename '${filename}'`)
    const note = DataStore.projectNoteByFilename(filename)
    if (note) {
      await cancelProject(note)
    } else {
      logWarn('cancelProjectByFilename', `Note not found for filename '${filename}'`)
    }
  } catch (error) {
    logError('cancelProjectByFilename', error.message)
  }
}

/**
 * Toggle Un/Pause of a Project/Area note:
 * - call the instance's togglePauseProject()
 * - update the full-review-list
 * @author @jgclark
 * @param {TNote?} noteArg 
 */
export async function togglePauseProject(noteArg?: TNote, scrollPos: number = 0): Promise<void> {
  try {
    logDebug('togglePauseProject', `Starting for ${noteArg ? 'passed note' : 'Editor'}`)

    const config: ?ReviewConfig = await getReviewSettings()
    if (!config) {
      logError('togglePauseProject', 'Error getting review settings.')
      return
    }
    const note = validateAndGetNote(noteArg, 'togglePauseProject')
    const thisProject = new Project(note)

    // Call the class' method to update its metadata
    const success = await thisProject.togglePauseProject()

    // If this has worked, then handle post-processing
    if (success) {
      // Reload note and update lists (no archiving for pause)
      await reloadAndUpdateLists(note, config, false, scrollPos)
      logInfo('togglePauseProject', 'Project pause now toggled, review list updated, and window updated.')
    } else {
      logError('togglePauseProject', 'Error toggling pause.')
    }
  } catch (error) {
    logError('togglePauseProject', error.message)
  }
}

/**
 * Bridge function, may be useful for Dashboard
 * @param {string} filename 
 */
export async function togglePauseProjectByFilename(filename: string): Promise<void> {
  try {
    logDebug('togglePauseProjectByFilename', `Starting for filename '${filename}'`)
    const note = DataStore.projectNoteByFilename(filename)
    if (note) {
      await togglePauseProject(note)
    } else {
      logWarn('togglePauseProjectByFilename', `Note not found for filename '${filename}'`)
    }
  } catch (error) {
    logError('togglePauseProjectByFilename', error.message)
  }
}
