// @flow
// -----------------------------------------------------------------
// Extended @repeat(...) support, migrated from jgclark.RepeatExtensions plugin.
// Note: This is shared under /helpers so other plugins' bundles (e.g. Filer) do not import plugin paths.
// Note: Depends on ./NPEditorBasics only — not full NPEditor — to avoid Rollup circular dependency warnings.
// Refactored 2026-05-02, for RE plugin v1.1.3, by @Cursor & @jgclark
// last updated 2026-11-18, for RE plugin v1.2.2
// -----------------------------------------------------------------

import { getOpenEditorFromFilename, saveEditorIfNecessary } from './NPEditorBasics'
import {
  isDailyNote,
  isWeeklyNote,
  isMonthlyNote,
  isQuarterlyNote,
  isYearlyNote,
  RE_DATE_INTERVAL,
  RE_SCHEDULED_DAILY_NOTE_LINK,
  RE_SCHEDULED_WEEK_NOTE_LINK,
  RE_SCHEDULED_MONTH_NOTE_LINK,
  RE_SCHEDULED_QUARTERLY_NOTE_LINK,
  RE_SCHEDULED_YEARLY_NOTE_LINK,
  hyphenatedDateString,
  convertISODateFilenameToNPDayFilename,
  getTodaysDateHyphenated,
  RE_ANY_DUE_DATE_TYPE,
  RE_DONE_DATE_TIME,
  RE_DONE_DATE_TIME_CAPTURES,
  RE_DONE_DATE_OPT_TIME,
  RE_ISO_DATE,
  RE_NP_WEEK_SPEC,
  RE_NP_MONTH_SPEC,
  RE_NP_QUARTER_SPEC,
  RE_NP_YEAR_SPEC,
} from '@helpers/dateTime'
import { JSP, logDebug, logError, logInfo, logWarn } from '@helpers/dev'
import { calcOffsetDateStr, getFirstDateInPeriod } from '@helpers/NPdateTime'
import { removeDateTagsAndToday, stripTaskMarkersFromString } from '@helpers/stringTransforms'
import { textWithoutSyncedCopyTag } from '@helpers/syncedCopies'

/** Settings file path segment; must match jgclark.RepeatExtensions plugin id */
export const REPEAT_EXTENSIONS_PLUGIN_ID: string = 'jgclark.RepeatExtensions'

const LOG_CONTEXT = 'extendedRepeat'

//------------------------------------------------------------------
// Regexes + config type + settings + date math

// A concrete @repeat(...) base date can be given in any NP calendar-note date-spec: day, week, month, quarter or year
const CONCRETE_REPEAT_DATE_STR: string = `(?:${RE_ISO_DATE}|${RE_NP_WEEK_SPEC}|${RE_NP_MONTH_SPEC}|${RE_NP_QUARTER_SPEC}|${RE_NP_YEAR_SPEC})`
const RE_CONCRETE_REPEAT_DATE_FULL: RegExp = new RegExp(`^${CONCRETE_REPEAT_DATE_STR}$`) // validate a standalone date-spec string
const EXTENDED_REPEAT_STR: string = `@repeat\\(${RE_DATE_INTERVAL}(?:,\\s*${CONCRETE_REPEAT_DATE_STR})?\\)` // find @repeat()
export const RE_EXTENDED_REPEAT: RegExp = new RegExp(EXTENDED_REPEAT_STR) // find @repeat()
const EXTENDED_REPEAT_CAPTURE_STR: string = `@repeat\\((.*?)\\)` // find @repeat() and return part inside brackets
export const RE_EXTENDED_REPEAT_CAPTURE: RegExp = new RegExp(EXTENDED_REPEAT_CAPTURE_STR) // find @repeat() and return part inside brackets
export const RE_CANCELLED_TASK: RegExp = new RegExp(`[\\^\\n]\\s*?[\\*\\+\\-]\\s+\\[\\-\\]\\s`) // matches a task that has been cancelled, for use on rawContent, _which may be part of a multi-line string_

export type RepeatConfig = {
  deleteCompletedRepeat: boolean,
  dontLookForRepeatsInDoneOrArchive: boolean,
  allowRepeatsInCancelledParas: boolean,
  runTaskSorter: boolean,
  taskSortingOrder: string,
  _logLevel: string,
}

/**
 * Load Repeat Extensions settings from the plugin config JSON.
 */
export async function getRepeatSettings(): Promise<any> {
  try {
    const config: RepeatConfig = await DataStore.loadJSON(`../${REPEAT_EXTENSIONS_PLUGIN_ID}/settings.json`)

    if (config == null || Object.keys(config).length === 0) {
      logError(LOG_CONTEXT, `getRepeatSettings() cannot find '${REPEAT_EXTENSIONS_PLUGIN_ID}' plugin settings. Stopping.`)
      await CommandBar.prompt(
        `Repeat Error`,
        `Cannot find settings for the '${REPEAT_EXTENSIONS_PLUGIN_ID}' plugin. Please make sure you have installed it from the Plugin Preferences pane.`,
        ['OK'],
      )
      return
    } else {
      return config
    }
  } catch (err) {
    logError(LOG_CONTEXT, `GetRepeatSettings(): ${err.name}: ${err.message}`)
    await CommandBar.prompt(`Repeat Error`, `Error: ${err.message}`, ['OK'])
  }
}

/**
 * Generate the new repeat date from the completed date or due date in 'currentContent' and 'completedDate' from 'noteToUse'.
 * @tests in jest file (repeatHelpers.test.js)
 */
export function generateNewRepeatDate(noteToUse: CoreNoteFields, currentContent: string, completedDate: string): string {
  const reRepeatArray = currentContent.match(RE_EXTENDED_REPEAT_CAPTURE) ?? []
  let dateIntervalString: string = reRepeatArray.length > 0 ? reRepeatArray[1] : ''

  let concreteBaseDate: string = ''
  if (dateIntervalString.includes(',')) {
    const [intervalPart, datePart] = dateIntervalString.split(',').map((s) => s.trim())
    // Only accept the split if the interval part is a valid interval (guards against malformed @repeat tags)
    if (new RegExp(`^${RE_DATE_INTERVAL}$`).test(intervalPart)) {
      dateIntervalString = intervalPart
      if (datePart && RE_CONCRETE_REPEAT_DATE_FULL.test(datePart)) {
        concreteBaseDate = datePart
      }
    }
  }

  let outputTimeframe = 'day'
  if (currentContent.match(RE_SCHEDULED_DAILY_NOTE_LINK) || isDailyNote(noteToUse)) {
    outputTimeframe = 'day'
  } else if (currentContent.match(RE_SCHEDULED_WEEK_NOTE_LINK) || isWeeklyNote(noteToUse)) {
    outputTimeframe = 'week'
  } else if (currentContent.match(RE_SCHEDULED_MONTH_NOTE_LINK) || isMonthlyNote(noteToUse)) {
    outputTimeframe = 'month'
  } else if (currentContent.match(RE_SCHEDULED_QUARTERLY_NOTE_LINK) || isQuarterlyNote(noteToUse)) {
    outputTimeframe = 'quarter'
  } else if (currentContent.match(RE_SCHEDULED_YEARLY_NOTE_LINK) || isYearlyNote(noteToUse)) {
    outputTimeframe = 'year'
  }
  logDebug('generateNewRepeatDate', `- date interval: '${dateIntervalString}', completedDate: ${completedDate}, outputTimeframe: ${outputTimeframe}`)

  let newRepeatDateStr = ''
  const output = currentContent

  if (dateIntervalString.length === 0) {
    logError('generateNewRepeatDate', 'No @repeat(interval) found in content; cannot compute new date')
    return completedDate
  }

  if (concreteBaseDate.length > 0) {
    if (dateIntervalString.startsWith('+')) {
      // + prefix takes precedence: concrete date is immaterial, fall through to completion-date branch
      logWarn('generateNewRepeatDate', `- concrete base date ${concreteBaseDate} ignored because + prefix takes precedence; scheduling from completion date`)
    } else {
      // No + prefix: concrete date wins over the note type, a scheduled >date, and the completion date.
      // 'base' keeps the concrete spec (week stays >YYYY-Www on a project note; a day spec stays a day).
      newRepeatDateStr = calcOffsetDateStr(concreteBaseDate, dateIntervalString, 'base')
      logDebug('generateNewRepeatDate', `- adding from concrete base date ${concreteBaseDate} -> ${newRepeatDateStr}`)
      return newRepeatDateStr
    }
  }

  if (dateIntervalString.startsWith('+')) {
    dateIntervalString = dateIntervalString.substring(1, dateIntervalString.length)
    newRepeatDateStr = calcOffsetDateStr(completedDate, dateIntervalString, outputTimeframe)
    logDebug('generateNewRepeatDate', `- adding from completed date -> ${newRepeatDateStr}`)
  } else {
    let dueDate = ''
    const dueDateArray = RE_SCHEDULED_DAILY_NOTE_LINK.test(output)
      ? output.match(RE_SCHEDULED_DAILY_NOTE_LINK)
      : RE_SCHEDULED_WEEK_NOTE_LINK.test(output)
      ? output.match(RE_SCHEDULED_WEEK_NOTE_LINK)
      : RE_SCHEDULED_MONTH_NOTE_LINK.test(output)
      ? output.match(RE_SCHEDULED_MONTH_NOTE_LINK)
      : RE_SCHEDULED_QUARTERLY_NOTE_LINK.test(output)
      ? output.match(RE_SCHEDULED_QUARTERLY_NOTE_LINK)
      : RE_SCHEDULED_YEARLY_NOTE_LINK.test(output)
      ? output.match(RE_SCHEDULED_YEARLY_NOTE_LINK)
      : []
    if (dueDateArray && dueDateArray[0] != null) {
      dueDate = dueDateArray[0].split('>')[1]
      logDebug('generateNewRepeatDate', `  due date match = ${dueDate}`)
    } else {
      dueDate = noteToUse.date ? hyphenatedDateString(noteToUse.date) : completedDate
      logDebug('generateNewRepeatDate', `- no due date match, so will use note/completed date ${dueDate}`)
    }
    newRepeatDateStr = calcOffsetDateStr(dueDate, dateIntervalString, outputTimeframe)
    logDebug('generateNewRepeatDate', `- adding from due date -> ${newRepeatDateStr}`)
  }
  return newRepeatDateStr
}

type PlacedRepeat = {
  newPara: ?TParagraph,
  noteContainingNewPara: CoreNoteFields,
}

/**
 * Insert the next open repeat in the same place a completion would:
 * the sync source note, this project note, or the future calendar note.
 * `newRepeatContentIn` must not already include the scheduled >date. That marker is added when the task stays in the current note.
 * @param {string} newRepeatContentIn - open task text, without a scheduled >date
 * @param {string} newRepeatDateStrIn - next repeat date
 * @param {TParagraph} origPara - completed or cancelled paragraph
 * @param {CoreNoteFields} origNote - note that holds origPara
 * @param {boolean} noteIsOpenInEditor - true when origNote is the open Editor
 * @returns {Promise<PlacedRepeat>} the new paragraph and the note that received it
 */
async function insertNewRepeatParagraph(
  newRepeatContentIn: string,
  newRepeatDateStrIn: string,
  origPara: TParagraph,
  origNote: CoreNoteFields,
  noteIsOpenInEditor: boolean,
): Promise<PlacedRepeat> {
  let newRepeatContent = newRepeatContentIn
  let newRepeatDateStr = newRepeatDateStrIn
  const newParaLineIndex = origPara.lineIndex
  let newPara: ?TParagraph = null
  let noteContainingNewPara: ?CoreNoteFields = null

  const syncCopyParas: Array<TParagraph> = DataStore.referencedBlocks(origPara)
  const origParaIsSynced = syncCopyParas.length >= 1
  const syncCopiesInRegularNotes = origParaIsSynced ? syncCopyParas.filter((p) => p?.note?.type === 'Notes') : []
  logDebug('generateRepeatForPara', `- found ${syncCopiesInRegularNotes.length} syncCopiesInRegularNotes`)

  const insertInOpenEditor =
    noteIsOpenInEditor &&
    typeof Editor !== 'undefined' &&
    Editor != null &&
    Editor.filename != null &&
    origNote.filename === Editor.filename

  if (syncCopiesInRegularNotes.length > 0 && !insertInOpenEditor) {
    const syncSourceNote: ?TNote = syncCopiesInRegularNotes[0]?.note
    if (syncSourceNote == null) {
      throw new Error(`generateRepeatForPara: Cannot get syncSourceNote for origPara: "${origPara.content}" in ${origNote.filename}`)
    }
    const syncCopyPara = syncCopiesInRegularNotes[0]
    logDebug('generateRepeatForPara', `- adding repeat to regular note where origPara is synced (${syncSourceNote.filename})`)
    newRepeatContent += ` >${newRepeatDateStr}`
    await syncSourceNote.insertParagraphBeforeParagraph(newRepeatContent, syncCopyPara, 'open')
    const syncNewLineIndex = syncCopyPara.lineIndex
    newPara = syncSourceNote.paragraphs[syncNewLineIndex]
    noteContainingNewPara = syncSourceNote
  } else if (origNote.type === 'Notes') {
    if (syncCopiesInRegularNotes.length > 0) {
      logDebug('generateRepeatForPara', `- adding repeat in open Editor for synced block in ${origNote.filename}`)
    } else {
      logDebug('generateRepeatForPara', `- adding repeat to regular note ${origNote.filename}`)
    }
    newRepeatContent += ` >${newRepeatDateStr}`
    if (noteIsOpenInEditor) {
      noteContainingNewPara = Editor
      await Editor.insertParagraphBeforeParagraph(newRepeatContent, origPara, 'open')
      newPara = Editor.paragraphs[newParaLineIndex]
    } else {
      noteContainingNewPara = origNote
      await origNote.insertParagraphBeforeParagraph(newRepeatContent, origPara, 'open')
      newPara = origNote.paragraphs[newParaLineIndex]
    }
  } else {
    if (newRepeatDateStr.match(RE_ISO_DATE)) {
      newRepeatDateStr = convertISODateFilenameToNPDayFilename(newRepeatDateStr)
    }
    noteContainingNewPara = await DataStore.calendarNoteByDateString(newRepeatDateStr)
    if (noteContainingNewPara != null) {
      logDebug('generateRepeatForPara', `- adding repeat to FUTURE calendar note for ${newRepeatDateStr}`)
      await noteContainingNewPara.appendTodo(newRepeatContent)
      newPara = noteContainingNewPara.paragraphs[noteContainingNewPara.paragraphs.length - 1]
    } else {
      newRepeatContent += ` >${newRepeatDateStr}`
      if (noteIsOpenInEditor) {
        logDebug('generateRepeatForPara', `- adding repeat to Editor calendar note for ${newRepeatDateStr}`)
        await Editor.insertParagraphBeforeParagraph(newRepeatContent, origPara, 'open')
        newPara = Editor.paragraphs[newParaLineIndex]
        noteContainingNewPara = Editor
      } else {
        logDebug('generateRepeatForPara', `- adding repeat to calendar note for ${newRepeatDateStr} (not open in Editor)`)
        await origNote.insertParagraphBeforeParagraph(newRepeatContent, origPara, 'open')
        newPara = origNote.paragraphs[newParaLineIndex]
        noteContainingNewPara = origNote
      }
    }
  }

  if (!noteContainingNewPara) {
    throw new Error(`generateRepeatForPara: Couldn't get noteContainingNewPara for newRepeatContent: "${newRepeatContent}" in ${newRepeatDateStr}`)
  }

  if (newPara) {
    newPara.indents = origPara.indents
    noteContainingNewPara.updateParagraph(newPara)
  }

  return { newPara, noteContainingNewPara }
}

/**
 * True when the new repeat was inserted into the note that held the completed line.
 * A future calendar note or a sync source does not shift that line.
 * @param {CoreNoteFields} noteContainingNewPara - note that received the new repeat
 * @param {CoreNoteFields} origNote - note that holds the completed line
 * @param {boolean} noteIsOpenInEditor - true when origNote is the open Editor
 * @returns {boolean}
 */
function repeatInsertedInOriginalNote(noteContainingNewPara: CoreNoteFields, origNote: CoreNoteFields, noteIsOpenInEditor: boolean): boolean {
  if (noteContainingNewPara === origNote) {
    return true
  }
  if (noteIsOpenInEditor && noteContainingNewPara === Editor) {
    return true
  }
  const destName = noteContainingNewPara.filename
  const origName = origNote.filename
  return destName != null && origName != null && destName === origName
}

/**
 * Remove the original repeat paragraph when "Delete completed item?" is on.
 * NotePlan does not refresh lineIndex on the paragraph object after an insert, so
 * removeParagraph(origPara) deletes nothing. The index passed in is the completed
 * line after the insert: original index + 1 in the same note, original index otherwise.
 * Sets Editor.skipNextRepeatDeletionCheck so NotePlan allows deleting a line that still has @repeat(...).
 * Editor.removeParagraphAtIndex runs only when that note is the open editor.
 * @param {CoreNoteFields} origNote - note that holds the completed line
 * @param {boolean} noteIsOpenInEditor - true when origNote is the open Editor
 * @param {boolean} shouldDelete - Repeat Extensions deleteCompletedRepeat setting
 * @param {number} lineIndex - line index of the completed paragraph after the insert
 */
function deleteOriginalRepeatIfConfigured(origNote: CoreNoteFields, noteIsOpenInEditor: boolean, shouldDelete: boolean, lineIndex: number): void {
  if (!shouldDelete) {
    return
  }
  // One property write. Tidy must not call Editor insert, remove, or save on the background thread.
  Editor.skipNextRepeatDeletionCheck = true
  if (noteIsOpenInEditor) {
    Editor.removeParagraphAtIndex(lineIndex)
  } else {
    origNote.removeParagraphAtIndex(lineIndex)
  }
}

//------------------------------------------------------------------
// Generate paragraphs

/**
 * Generate a repeat task for a single paragraph that contains a completed task with extended @repeat(interval) tag.
 * @param {boolean} allowedToUseEditor - If false, never use Editor.* funcs (e.g. Tidy onAsyncThread).
 * @param {boolean} skipEditorSave - If true, never call Editor.save() (e.g. onEditorWillSave trigger, where a mid-flow save can persist @done stripping but drop the new repeat line).
 */
export async function generateRepeatForPara(
  origPara: TParagraph,
  origNote: ?CoreNoteFields, // nullable: callers pass `para.note`, which is `?TNote`; the `if (!origNote) throw` guard below is what makes it safe
  config: RepeatConfig,
  allowedToUseEditor: boolean = true,
  skipEditorSave: boolean = false,
): Promise<TParagraph | null> {
  try {
    if (!origPara) {
      throw new Error(`generateRepeatForPara: passed origPara is null`)
    }
    if (!origNote) {
      throw new Error(`generateRepeatForPara: passed origNote is null`)
    }
    const line = origPara.content ?? ''
    if (!RE_EXTENDED_REPEAT.test(line)) {
      throw new Error(`generateRepeatForPara: passed line '${line}' does not contain an extended @repeat(...)`)
    }
    if (!RE_DONE_DATE_TIME.test(line)) {
      throw new Error(`generateRepeatForPara: passed line '${line}' does not contain a datetime to shorten`)
    }

    let noteIsOpenInEditor = false
    if (allowedToUseEditor) {
      const possibleEditorNote: TEditor | false = getOpenEditorFromFilename(origNote.filename)
      noteIsOpenInEditor = possibleEditorNote !== false && possibleEditorNote.filename === origNote.filename
      logDebug('generateRepeatForPara', `Starting for "${origPara.content}" in ${origNote.filename}. noteIsOpenInEditor: ${String(noteIsOpenInEditor)}`)
    } else {
      logDebug('generateRepeatForPara', `Starting for "${origPara.content}" in ${origNote.filename}, and will NOT use Editor.* funcs.`)
    }
    let lineWithoutDoneTime = ''
    let completedDate = ''

    const doneMatch = line.match(RE_DONE_DATE_TIME_CAPTURES)
    if (!doneMatch || doneMatch[1] == null) {
      throw new Error(`generateRepeatForPara: could not parse @done(date time) in line '${line}'`)
    }
    completedDate = doneMatch[1]
    logDebug('generateRepeatForPara', `- found newly completed task: "${line}"`)

    // Replace only the @done(...) mention. Do not use line.replace(completedTime): the same " HH:mm" text could appear earlier in the line (e.g. "at 09:45 AM") and would be stripped first, leaving @done(...) unchanged.
    lineWithoutDoneTime = line.replace(RE_DONE_DATE_TIME_CAPTURES, `@done(${completedDate})`)
    logDebug('generateRepeatForPara', `- lineWithoutDoneTime: "${lineWithoutDoneTime}"`)
    origPara.content = lineWithoutDoneTime
    if (noteIsOpenInEditor) {
      Editor.updateParagraph(origPara)
      logDebug('generateRepeatForPara', `- after change origPara.content in Editor: "${origPara.content}"`)
    } else {
      origNote.updateParagraph(origPara)
    }

    let newRepeatDateStr = generateNewRepeatDate(origNote, origPara.content, completedDate)
    if (newRepeatDateStr === completedDate) {
      logWarn(`generateRepeatForPara`, `newRepeatDateStr ${newRepeatDateStr} is same as completedDate ${completedDate}`)
    }

    let newRepeatContent = removeDateTagsAndToday(lineWithoutDoneTime, true)
    // stripDoneDateTimeMentions only matches @done(YYYY-MM-DD HH:MM...); after shortening, orig line has @done(YYYY-MM-DD) which must not be copied to the new open task
    newRepeatContent = newRepeatContent.replace(new RegExp(RE_DONE_DATE_OPT_TIME.source, 'gi'), '')
    newRepeatContent = stripTaskMarkersFromString(newRepeatContent)
    newRepeatContent = textWithoutSyncedCopyTag(newRepeatContent).trim()

    // If the @repeat tag contains a concrete base date, advance it by the same interval so future
    // completions continue to calculate from the correct anchor (as a daily ISO date, independent
    // of the outputTimeframe used for the scheduled >date marker).
    const capturedRepeat = origPara.content.match(RE_EXTENDED_REPEAT_CAPTURE)
    if (capturedRepeat && capturedRepeat[1].includes(',')) {
      const [intervalOnly, oldConcreteDate] = capturedRepeat[1].split(',').map((s) => s.trim())
      if (oldConcreteDate && RE_CONCRETE_REPEAT_DATE_FULL.test(oldConcreteDate) && new RegExp(`^${RE_DATE_INTERVAL}$`).test(intervalOnly.replace(/^\+/, ''))) {
        const intervalForCalc = intervalOnly.startsWith('+') ? intervalOnly.substring(1) : intervalOnly
        const newConcreteDate = calcOffsetDateStr(oldConcreteDate, intervalForCalc, 'base')
        newRepeatContent = newRepeatContent.replace(`@repeat(${capturedRepeat[1]})`, `@repeat(${intervalOnly}, ${newConcreteDate})`)
        logDebug('generateRepeatForPara', `- advanced concrete base date from ${oldConcreteDate} to ${newConcreteDate}`)
      }
    }

    logDebug('generateRepeatForPara', `- newRepeatContent: "${newRepeatContent}"`)

    // Capture before insert. NotePlan leaves this lineIndex unchanged, and the mock updates it.
    const completedLineIndex = origPara.lineIndex
    const placed = await insertNewRepeatParagraph(newRepeatContent, newRepeatDateStr, origPara, origNote, noteIsOpenInEditor)
    const newPara = placed.newPara
    const noteContainingNewPara = placed.noteContainingNewPara

    // Same-note insert puts the new task at completedLineIndex and shifts the completed line down by one.
    // A future calendar append or a sync-source insert does not shift it.
    if (config.deleteCompletedRepeat) {
      const deleteIndex = repeatInsertedInOriginalNote(noteContainingNewPara, origNote, noteIsOpenInEditor) ? completedLineIndex + 1 : completedLineIndex
      deleteOriginalRepeatIfConfigured(origNote, noteIsOpenInEditor, true, deleteIndex)
    } else {
      origPara.content = lineWithoutDoneTime
      if (noteIsOpenInEditor) {
        Editor.updateParagraph(origPara)
      } else {
        origNote.updateParagraph(origPara)
      }
    }

    const newParaInOpenEditor =
      noteIsOpenInEditor &&
      noteContainingNewPara != null &&
      typeof Editor !== 'undefined' &&
      Editor != null &&
      Editor.filename != null &&
      (noteContainingNewPara === Editor || noteContainingNewPara.filename === Editor.filename)

    if (newParaInOpenEditor && !skipEditorSave) {
      await saveEditorIfNecessary()
    }

    return newPara ?? null
  } catch (error) {
    logError(LOG_CONTEXT, `generateRepeatForPara(): ${JSP(error)}`)
    return null
  }
}

/**
 * Generate a repeat task for a cancelled paragraph that contains an extended @repeat(interval) tag.
 * Uses the same destination as a completion (project note, future calendar note, or sync source).
 * When config.deleteCompletedRepeat is set, the cancelled line is removed.
 * @param {TParagraph} origPara - newly cancelled paragraph
 * @param {CoreNoteFields} noteToUse - note that holds origPara
 * @param {boolean} noteIsOpenInEditor - true when noteToUse is the open Editor
 * @param {RepeatConfig} config - Repeat Extensions settings; delete defaults off when omitted
 */
export async function generateRepeatForCancelledPara(
  origPara: TParagraph,
  noteToUse: CoreNoteFields,
  noteIsOpenInEditor: boolean,
  config?: RepeatConfig,
): Promise<TParagraph | null> {
  try {
    const line = origPara.content ?? ''
    if (line === '') {
      return null
    }

    const cancelledDate = getTodaysDateHyphenated()
    const newRepeatDateStr = generateNewRepeatDate(noteToUse, line, cancelledDate)

    let newRepeatContent = line
      .replace(RE_ANY_DUE_DATE_TYPE, '')
      .replace(/@done\(.*\)/, '')
      .replace(/^\s*?\*\s\[\-\]\s/, '')
      .replace(/^\s*?\-\s\[-\]\s/, '')
      .replace(/^\s*?\+\s\[+\]\s/, '')
    newRepeatContent = textWithoutSyncedCopyTag(newRepeatContent).trim()
    newRepeatContent = stripTaskMarkersFromString(newRepeatContent)

    // Advance the concrete base date in @repeat(...) if present
    const capturedRepeat = origPara.content.match(RE_EXTENDED_REPEAT_CAPTURE)
    if (capturedRepeat && capturedRepeat[1].includes(',')) {
      const [intervalOnly, oldConcreteDate] = capturedRepeat[1].split(',').map((s) => s.trim())
      if (oldConcreteDate && RE_CONCRETE_REPEAT_DATE_FULL.test(oldConcreteDate) && new RegExp(`^${RE_DATE_INTERVAL}$`).test(intervalOnly.replace(/^\+/, ''))) {
        const intervalForCalc = intervalOnly.startsWith('+') ? intervalOnly.substring(1) : intervalOnly
        const newConcreteDate = calcOffsetDateStr(oldConcreteDate, intervalForCalc, 'base')
        newRepeatContent = newRepeatContent.replace(`@repeat(${capturedRepeat[1]})`, `@repeat(${intervalOnly}, ${newConcreteDate})`)
        logDebug('generateRepeatForCancelledPara', `- advanced concrete base date from ${oldConcreteDate} to ${newConcreteDate}`)
      }
    }

    const completedLineIndex = origPara.lineIndex
    const placed = await insertNewRepeatParagraph(newRepeatContent, newRepeatDateStr, origPara, noteToUse, noteIsOpenInEditor)
    const deleteIndex = repeatInsertedInOriginalNote(placed.noteContainingNewPara, noteToUse, noteIsOpenInEditor) ? completedLineIndex + 1 : completedLineIndex
    deleteOriginalRepeatIfConfigured(noteToUse, noteIsOpenInEditor, config?.deleteCompletedRepeat === true, deleteIndex)

    return placed.newPara ?? null
  } catch (error) {
    logError(LOG_CONTEXT, `generateRepeatForCancelledPara(): ${JSP(error)}`)
    return null
  }
}

//------------------------------------------------------------------
// markComplete bridge (keeps NPParagraph free of plugin paths)

/**
 * If the paragraph has extended @repeat(...), load Repeat Extensions settings (or defaults)
 * and run generate repeat logic. No-op when there is no extended repeat tag.
 */
export async function invokeExtendedRepeatIfNeededAfterMarkComplete(para: TParagraph): Promise<void> {
  if (!RE_EXTENDED_REPEAT.test(para.content)) {
    return
  }

  let repeatConfig: RepeatConfig
  const installedPlugins = DataStore.installedPlugins()
  const repeatsIsInstalled = Boolean(Array.isArray(installedPlugins) ? installedPlugins.find((p) => p.id === REPEAT_EXTENSIONS_PLUGIN_ID) : null)
  if (!repeatsIsInstalled) {
    logWarn('markComplete', `Repeat Extensions plugin is not installed and configured, so will use safe defaults`)
    repeatConfig = {
      deleteCompletedRepeat: false,
      dontLookForRepeatsInDoneOrArchive: true,
      runTaskSorter: false,
      taskSortingOrder: '',
      allowRepeatsInCancelledParas: false,
      _logLevel: 'INFO',
    }
  } else {
    const loaded = await getRepeatSettings()
    if (loaded == null || typeof loaded !== 'object') {
      logWarn('markComplete', `getRepeatSettings() returned no config; skipping extended repeat generation.`)
      return
    }
    repeatConfig = loaded
  }

  const repeatDate = getFirstDateInPeriod(para.content)
  logInfo('markComplete', `will call Repeat Extensions plugin to fire /rpt trigger for date ${repeatDate}`)
  const res = await generateRepeatForPara(para, para.note, repeatConfig)
  if (!res) {
    logWarn('markComplete', `Call to generate repeat for para {${para.content}} failed.`)
  }
}
