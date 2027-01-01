// @flow
//---------------------------------------------------------------
// Journalling commands
// Jonathan Clark
// last update 2027-01-01 for v2.0.0.b25 by @jgclark with Claude
//---------------------------------------------------------------

import pluginJson from '../plugin.json'
import {
  buildNextPeriodNotePlanSectionHeadingTitle,
  formatPlannedItemLineForNextNote,
  getBigTaskMarkerFromConfig,
  getBigTaskPriorityFromConfig,
  getCurrentPeriodStringForReview,
  getEffectivePlannedItemAffixes,
  getJournalSettings,
  getPeriodAdjectiveFromType,
  getPlanItemsNameForPeriodType,
  getOpenEditorNoteForReview,
  getQuestionsForPeriod,
  getReviewPeriodTitleStringFromCalendarNote,
  getSectionHeadingForPeriod,
  normalizePlanningTaskLinesFromForm,
  shouldFocusCalendarNoteWhenReviewing,
  shouldUseOpenEditorCalendarNote,
  summaryTaskLineDedupeKey,
  taskContentIsSummaryWin,
} from './periodicReviewHelpers'
export { taskContentIsSummaryWin }
import type { PeriodicReviewConfigType, ParsedQuestionType } from './periodicReviewHelpers'
import {
  buildInitialReviewAnswersByFieldName,
  buildOutputFromReviewWindowAnswers,
  getBooleanClearDirectivesFromAnswers,
  getTemplateLineUpsertKeyFromOutputLine,
  mergeTemplateAnswerLineIntoExistingLine,
  parseQuestions,
} from './reviewQuestions'
import { stylesheetinksInHeader, faLinksInHeader, buildReviewHTML } from './reviewHTMLViewGenerator'
import {
  // convertISOToYYYYMMDD,
  getNextNPPeriodString,
  getPreviousNPPeriodString,
  getPeriodOfNPDateStr,
  RE_DONE_DATE_OR_DATE_TIME_DATE_CAPTURE,
} from '@helpers/dateTime'
import { clo, logDebug, logError, logWarn } from '@helpers/dev'
import { displayTitle } from '@helpers/general'
import { showHTMLV2 } from '@helpers/HTMLView'
import type { HtmlWindowOptions } from '@helpers/HTMLView'
import { getEventsForDay } from '@helpers/NPCalendar'
import { getFirstDateInPeriod, getLastDateInPeriod } from '@helpers/NPdateTime'
import { getNotesChangedInInterval } from '@helpers/NPnote'
import { generateCSSFromTheme } from '@helpers/NPThemeToCSS'
import { isParaAMatchForHeading } from '@helpers/headings'
import { findEndOfActivePartOfNote, findHeading, findHeadingStartsWith, findStartOfActivePartOfNote } from '@helpers/paragraph'
import { escapeRegExp } from '@helpers/regex'
import { getNumericPriorityFromPara } from '@helpers/sorting'
import { getInput, showMessage } from '@helpers/userInput'

//---------------------------------------------------------------
// Constants & Types

const REVIEW_WINDOW_CUSTOM_ID = 'jgclark.PeriodicReviews.period-review'
const REVIEW_WINDOW_CALLBACK_COMMAND = 'onReviewWindowAction'
const REVIEW_WINDOW_CLOSE_COMMAND = 'closePeriodicReviewWindow'
const REVIEW_WINDOW_CUSTOM_ID_FRAGMENT = 'period-review'

/** When true, open the next period calendar note in the editor while writing planning tasks (if it is not already loaded). */
const OPEN_NEXT_PERIOD_NOTE_AFTER_PLANNING = false

/**
 * True when this window object is still a live UI (not a cached closed HTMLView in htmlWindows).
 * @param {TEditor | HTMLView} win
 * @returns {boolean}
 */
function reviewWindowIsLive(win: TEditor | HTMLView): boolean {
  if (typeof win.isVisible === 'boolean') {
    return win.isVisible
  }
  return true
}

/**
 * Find the open periodic review window (HTML floating, main-window HTML, or Editor split).
 * Ignores cached closed HTMLViews (still listed in htmlWindows with isVisible === false).
 * @returns {TEditor | HTMLView | false}
 */
function findPeriodicReviewWindow(): TEditor | HTMLView | false {
  const targetId = REVIEW_WINDOW_CUSTOM_ID.toLowerCase()
  for (const htmlWindow of NotePlan.htmlWindows ?? []) {
    const customId = String(htmlWindow.customId ?? '').toLowerCase()
    if (customId === targetId || customId.includes(REVIEW_WINDOW_CUSTOM_ID_FRAGMENT)) {
      if (reviewWindowIsLive(htmlWindow)) {
        return htmlWindow
      }
    }
  }
  for (const editorWindow of NotePlan.editors ?? []) {
    const customId = String(editorWindow.customId ?? '').toLowerCase()
    if (customId === targetId || customId.includes(REVIEW_WINDOW_CUSTOM_ID_FRAGMENT)) {
      if (reviewWindowIsLive(editorWindow)) {
        return editorWindow
      }
    }
  }
  return false
}

/**
 * Ask NotePlan to run the close-only command after the current jsBridge invoke returns.
 * Do not call HTMLView.close() from onReviewWindowAction.
 * @returns {void}
 */
function scheduleDeferredClosePeriodicReviewWindow(): void {
  const callbackUrl =
    `noteplan://x-callback-url/runPlugin?pluginID=${encodeURIComponent(pluginJson['plugin.id'])}` +
    `&command=${encodeURIComponent(REVIEW_WINDOW_CLOSE_COMMAND)}`
  logDebug(pluginJson, 'scheduleDeferredClosePeriodicReviewWindow: requesting closePeriodicReviewWindow via x-callback')
  if (typeof NotePlan.openURL === 'function') {
    NotePlan.openURL(callbackUrl)
  } else {
    logWarn(pluginJson, 'scheduleDeferredClosePeriodicReviewWindow: NotePlan.openURL unavailable; cannot schedule deferred close')
  }
}

/**
 * Close the periodic review HTML window with a single `.close()` call.
 * Do not retry `.close()` / close-by-id in the same turn: HTMLViews often remain in
 * `NotePlan.htmlWindows` after close (cached). A second close() on that object crashes NotePlan.
 * @tests in jest file
 * @param {boolean} [allowDeferredRetry=true] - when the window is still live after one close, schedule the close-only command
 * @returns {boolean} true if the review window is gone or not live
 */
export function closePeriodicReviewWindow(allowDeferredRetry: boolean = true): boolean {
  const windowToClose = findPeriodicReviewWindow()
  if (!windowToClose) {
    logDebug(pluginJson, `closePeriodicReviewWindow: no live review window (customId '${REVIEW_WINDOW_CUSTOM_ID}')`)
    return true
  }

  const customId = String(windowToClose.customId ?? REVIEW_WINDOW_CUSTOM_ID)
  const windowId = String(windowToClose.id ?? '')
  const wasVisible = typeof windowToClose.isVisible === 'boolean' ? windowToClose.isVisible : undefined
  logDebug(
    pluginJson,
    `closePeriodicReviewWindow: closing customId='${customId}' id='${windowId}' isVisible=${String(wasVisible)} allowDeferredRetry=${String(allowDeferredRetry)}`,
  )
  try {
    windowToClose.close()
  } catch (err) {
    logWarn(pluginJson, `closePeriodicReviewWindow: close() threw: ${String((err && err.message) || err)}`)
  }

  const stillLive = findPeriodicReviewWindow()
  if (!stillLive) {
    logDebug(pluginJson, `closePeriodicReviewWindow: window no longer live customId='${customId}'`)
    return true
  }

  logWarn(
    pluginJson,
    `closePeriodicReviewWindow: window still live after one close() (customId='${customId}' id='${windowId}'); will not call close() again, as that can crash NotePlan.`,
  )
  if (allowDeferredRetry) {
    scheduleDeferredClosePeriodicReviewWindow()
  }
  return false
}

/**
 * Plugin entrypoint for the deferred close-only x-callback.
 * Does not schedule another deferred retry (avoids loops).
 * @returns {boolean}
 */
export function closePeriodicReviewWindowCommand(): boolean {
  return closePeriodicReviewWindow(false)
}

/** Paragraph types treated as tasks under a plan H2 (carry-over + rewrite). Includes cancelled so big-task plan lines stay in the summary as not done. */
const PLAN_SECTION_PARA_TYPES: Set<string> = new Set([
  'open',
  'done',
  'scheduled',
  'cancelled',
  'checklist',
  'checklistDone',
  'checklistCancelled',
  'checklistScheduled',
  'list'
])

/**
 * Find first matching H2 in the active part of the note.
 * @param {TNote} note
 * @param {string} headingTitle
 * @returns {TParagraph | null}
 */
function findPlanSectionHeadingPara(note: TNote, headingTitle: string): TParagraph | null {
  logDebug('findPlanSectionHeadingPara', `Looking for heading {${headingTitle}} ...`)
  const paras = note.paragraphs ?? []
  const last = Math.min(findEndOfActivePartOfNote(note), paras.length - 1)
  for (let i = 0; i <= last; i++) {
    const p = paras[i]
    if (p.type === 'title' && isParaAMatchForHeading(p, headingTitle, 2)) {
      logDebug('', `- found line ${String(i)}: {${p.rawContent}} `)
      return p
    }
  }
  return null
}

/**
 * Heading plus body paragraphs until the next H1/H2-style break (level &lt;= 2), for removal.
 * @param {TNote} note
 * @param {TParagraph} headingPara
 * @returns {Array<TParagraph>}
 */
function getParagraphsForPlanSection(note: TNote, headingPara: TParagraph): Array<TParagraph> {
  const toRemove: Array<TParagraph> = [headingPara]
  const paras = note.paragraphs ?? []
  const start = headingPara.lineIndex ?? 0
  for (let i = start + 1; i < paras.length; i++) {
    const p = paras[i]
    if (p.type === 'title' && (p.headingLevel ?? 99) <= 2) {
      break
    }
    toRemove.push(p)
  }
  return toRemove
}

/**
 * Remove a plan H2 block (heading + body) if present.
 * TODO: Probably can be simplified?
 * @param {TNote} note
 * @param {string} headingTitle
 * @returns {void}
 */
function removePlanSectionFromNoteIfPresent(note: TNote, headingTitle: string): void {
  const headingPara = findPlanSectionHeadingPara(note, headingTitle)
  if (headingPara == null) {
    return
  }
  const toRemove = getParagraphsForPlanSection(note, headingPara)
  const sorted = [...toRemove].sort((a, b) => (b.lineIndex ?? 0) - (a.lineIndex ?? 0))
  for (const p of sorted) {
    note.removeParagraph(p)
  }
}

/**
 * Insert optional plan heading and open tasks at the start of the active body.
 * Blank `headingTitle` skips the H2 and writes only task lines.
 * Uses `insertParagraph(..., 'open')`, which adds the task `*` marker -- pass full line text (prefix/suffix already applied), not a second task marker.
 * @param {TNote} note
 * @param {string} headingTitle empty string = no heading
 * @param {Array<string>} taskLines full paragraph content (not rawContent) per planned item (after prefix/suffix formatting)
 * @returns {void}
 */
function insertPlanSectionAtActiveStart(note: TNote, headingTitle: string, taskLines: Array<string>): void {
  const startIdx = findStartOfActivePartOfNote(note)
  if (Number.isNaN(startIdx)) {
    logWarn(pluginJson, 'insertPlanSectionAtActiveStart: invalid start index')
    return
  }
  const title = String(headingTitle ?? '').trim()
  let taskInsertIdx = startIdx
  if (title !== '') {
    note.insertHeading(title, startIdx, 2)
    taskInsertIdx = startIdx + 1
  }
  for (let i = 0; i < taskLines.length; i++) {
    note.insertParagraph(taskLines[i], taskInsertIdx + i, 'open')
  }
}

/**
 * Calendar note whose title (or derived period title) equals `title` (trimmed), if any.
 * @param {string} title
 * @param {string} [periodType='']
 * @returns {TNote | null}
 */
function getCalendarNoteByTitle(title: string, periodType: string = ''): TNote | null {
  const want = String(title).trim()
  if (want === '') {
    return null
  }
  const notes = DataStore.calendarNotes ?? []
  const resolvedType = periodType !== '' ? periodType : getPeriodOfNPDateStr(want)
  const canDeriveTitle = resolvedType !== '' && resolvedType !== '(error)'
  for (const n of notes) {
    if (String(n.title ?? '').trim() === want) {
      return n
    }
    if (canDeriveTitle) {
      const derived = getReviewPeriodTitleStringFromCalendarNote(n, resolvedType)
      if (derived === want) {
        return n
      }
    }
  }
  return null
}

/**
 * Calendar note for a period title without requiring it to be focused in Editor.
 * Tries loaded calendar notes, then `DataStore.calendarNoteByDateString` (can create an empty future note),
 * then an open editor of the matching period kind whose title matches.
 * @tests in jest file
 * @param {string} periodString
 * @param {string} [periodType='']
 * @returns {?TNote}
 */
export function resolveCalendarNoteForPeriodTitle(periodString: string, periodType: string = ''): ?TNote {
  const want = String(periodString ?? '').trim()
  if (want === '') {
    return null
  }
  const fromList = getCalendarNoteByTitle(want, periodType)
  if (fromList) {
    return fromList
  }
  if (typeof DataStore.calendarNoteByDateString === 'function') {
    const fromApi = DataStore.calendarNoteByDateString(want)
    if (fromApi) {
      return fromApi
    }
  }
  if (periodType !== '') {
    const openNote = getOpenEditorNoteForReview(periodType)
    if (openNote != null) {
      const openTitle = getReviewPeriodTitleStringFromCalendarNote(openNote, periodType)
      if (openTitle === want) {
        return openNote
      }
    }
  }
  return null
}

/**
 * Return task lines for the review summary carry-over from:
 * - the H2 Save writes onto this note (`{planName} for {this period title}`), when `planSectionHeading` is non-empty and found
 * - otherwise any tasks in the active note with the configured big-task marker priority (blank planned-items heading, or heading missing)
 * Heading match is a partial includes() via `findHeading(..., true)`.
 * @tests in jest file
 * @param {TNote} note
 * @param {string} planSectionHeading e.g. 'Big Wins for 2026-09-24', or '' when planName is blank
 * @param {any} [config]
 * @returns {Array<{ content: string, isDone: boolean }>}
 */
export function extractPlanSectionItems(
  note: TNote,
  planSectionHeading: string = '',
  config?: any,
): Array<{ content: string, isDone: boolean }> {
  const paras = note.paragraphs ?? []
  const start = findStartOfActivePartOfNote(note)
  const end = findEndOfActivePartOfNote(note)
  const headingKey = String(planSectionHeading ?? '').trim()
  const out: Array<{ content: string, isDone: boolean }> = []

  if (headingKey !== '') {
    const headingPara = findHeading(note, headingKey, true)
    if (headingPara != null) {
      const heading = headingPara.content
      const headingStart = headingPara.lineIndex ?? 0
      logDebug('extractPlanSectionItems', `- matched heading '${heading}'`)
      logDebug('extractPlanSectionItems', `Found heading ${heading}, so processing lines ${String(headingStart + 1)}-${String(end)}`)
      for (let i = headingStart + 1; i <= end; i++) {
        const p = paras[i]
        if (p == null) {
          continue
        }
        if (p.type === 'title' && (p.headingLevel ?? 99) <= 2) {
          break
        }
        if (!PLAN_SECTION_PARA_TYPES.has(String(p.type))) {
          continue
        }
        const isDone = p.type === 'done' || p.type === 'checklistDone'
        out.push({ content: p.content, isDone })
      }
      return out
    }
    logDebug('extractPlanSectionItems', `Can't find a heading including '${headingKey}', so will now look for any other big-task items (${getBigTaskMarkerFromConfig(config)})`)
  }

  const bigTaskPriority = getBigTaskPriorityFromConfig(config ?? {})
  logDebug('extractPlanSectionItems', `Will look for priority ${String(bigTaskPriority)} tasks in lines ${String(start)}-${String(end)}`)
  for (let i = start; i <= end; i++) {
    const p = paras[i]
    if (p == null) {
      continue
    }
    if (!PLAN_SECTION_PARA_TYPES.has(String(p.type))) {
      continue
    }
    if (getNumericPriorityFromPara(p) !== bigTaskPriority) {
      continue
    }
    const isDone = p.type === 'done' || p.type === 'checklistDone'
    out.push({ content: p.content, isDone })
  }
  return out
}

/**
 * Write or clear planned tasks on the **next** calendar note.
 * When a planned-items heading name is set: replace any existing H2 with that title, then insert heading + tasks at active start.
 * When blank: write task lines only (no H2); does not remove a prior untitled block.
 * @param {PeriodicReviewConfigType} config
 * @param {string} periodString
 * @param {string} periodType
 * @param {string} planningFormText
 * @returns {Promise<void>}
 */
export async function writePlanningTasksToNextPeriodNote(
  config: PeriodicReviewConfigType,
  periodString: string,
  periodType: string,
  planningFormText: string,
): Promise<void> {
  try {
    const nextTitle = getNextNPPeriodString(periodString, periodType)
    if (nextTitle === '') {
      logWarn(pluginJson, `writePlanningTasksToNextPeriodNote: empty next period for "${periodString}" (${periodType})`)
      return
    }
    const planName = getPlanItemsNameForPeriodType(config, periodType)
    const headingTitle = buildNextPeriodNotePlanSectionHeadingTitle(planName, nextTitle)
    logDebug('writePlanningTasksToNextPeriodNote', `planName='${planName}' headingTitle='${headingTitle}' / nextTitle='${nextTitle}'`)
    let nextNote: ?TNote = resolveCalendarNoteForPeriodTitle(nextTitle, periodType)
    if (!nextNote && OPEN_NEXT_PERIOD_NOTE_AFTER_PLANNING) {
      logDebug('writePlanningTasksToNextPeriodNote', `Note '${nextTitle}' not found, so opening it in the editor`)
      await Editor.openNoteByTitle(nextTitle)
      nextNote = resolveCalendarNoteForPeriodTitle(nextTitle, periodType) ?? Editor.note
    }
    if (!nextNote) {
      logError(pluginJson, `writePlanningTasksToNextPeriodNote: could not find or create calendar note '${nextTitle}'`)
      return
    }

    const hasHeading = headingTitle !== ''
    logDebug(
      'writePlanningTasksToNextPeriodNote',
      `Using note '${nextTitle}'${OPEN_NEXT_PERIOD_NOTE_AFTER_PLANNING ? ' (opened in editor)' : ''}; will now write (or replace) plan section${hasHeading ? ` heading '${headingTitle}'` : ' (no heading)'}`,
    )
    const plannedPrefix = getBigTaskMarkerFromConfig(config)
    const normalizedLines = normalizePlanningTaskLinesFromForm(planningFormText, plannedPrefix)
    const { suffix: plannedSuffix } = getEffectivePlannedItemAffixes(config)
    const formattedLines = normalizedLines.map((body) => formatPlannedItemLineForNextNote(body, plannedPrefix, plannedSuffix))
    // Only replace an existing section when we have a named H2 to match.
    if (hasHeading) {
      removePlanSectionFromNoteIfPresent(nextNote, headingTitle)
    }
    if (formattedLines.length > 0) {
      insertPlanSectionAtActiveStart(nextNote, headingTitle, formattedLines)
    }
    DataStore.updateCache(nextNote, true)
  } catch (err) {
    logError(pluginJson, `writePlanningTasksToNextPeriodNote: ${err.message}`)
  }
}

//---------------------------------------------------------------

/**
 * Shared entry for period review commands: resolve calendar title string, then open the review flow.
 * @param {string} periodType
 * @param {() => string} getPeriodString
 * @returns {Promise<void>}
 */
async function runReviewQuestionsForCurrentPeriod(periodType: string, getPeriodString: () => string): Promise<void> {
  try {
    const thisPeriodStr = getPeriodString()
    logDebug(pluginJson, `Starting for ${periodType} (currently ${thisPeriodStr})`)
    await processReviewQuestions(thisPeriodStr, periodType, { preferOpenNoteOfMatchingPeriodType: true })
  } catch (error) {
    logError(pluginJson, error.message)
  }
}

/**
 * Gather answers to daily journal questions, and inserts at the cursor.
 */
export async function dailyReviewQuestions(): Promise<void> {
  await runReviewQuestionsForCurrentPeriod('day', () => getCurrentPeriodStringForReview('day'))
}

/**
 * Gather answers to weekly journal questions, and inserts at the cursor.
 */
export async function weeklyReviewQuestions(): Promise<void> {
  await runReviewQuestionsForCurrentPeriod('week', () => getCurrentPeriodStringForReview('week'))
}

/**
 * Gather answers to monthly journal questions, and inserts at the cursor.
 */
export async function monthlyReviewQuestions(): Promise<void> {
  await runReviewQuestionsForCurrentPeriod('month', () => getCurrentPeriodStringForReview('month'))
}

/**
 * Gather answers to quarterly journal questions, and inserts at the cursor.
 */
export async function quarterlyReviewQuestions(): Promise<void> {
  await runReviewQuestionsForCurrentPeriod('quarter', () => getCurrentPeriodStringForReview('quarter'))
}

/**
 * Gather answers to yearly journal questions, and inserts at the cursor.
 */
export async function yearlyReviewQuestions(): Promise<void> {
  await runReviewQuestionsForCurrentPeriod('year', () => getCurrentPeriodStringForReview('year'))
}

//---------------------------------------------------------
// Main review function, called by the plugin.json commands
//---------------------------------------------------------

/**
 * Process questions for the given period, and write to the current note.
 * If we're not in the correct note, offer to open it first.
 * @author @jgclark
 * @param {string} periodStringIn the calendar note title string for the review period
 * @param {string} periodType for journal questions: 'day', 'week', 'month', 'quarter', 'year'
 * @param {{ preferOpenNoteOfMatchingPeriodType?: boolean }} options when `preferOpenNoteOfMatchingPeriodType` is true (commands that target the "current" period), keep the editor focused if it already has any calendar note of that period type (e.g. do not switch a daily note from yesterday to today). When false or omitted, the open note is only reused if its title matches `periodStringIn` (needed for refresh / prev-next navigation).
 */
async function processReviewQuestions(
  periodStringIn: string = '',
  periodType: string,
  options?: {| preferOpenNoteOfMatchingPeriodType?: boolean |},
): Promise<void> {
  try {
    const periodAdjective = getPeriodAdjectiveFromType(periodType)
    const preferOpenSameKind = options?.preferOpenNoteOfMatchingPeriodType === true
    // Get configuration
    const config: PeriodicReviewConfigType = await getJournalSettings()
    let reviewNote: ?TNote = null

    // Reuse the editor note when it is a calendar note of the requested period *kind* (day/week/...).
    // For refresh / navigatePeriod we require an exact title match so we actually move to the requested period.
    const openEditorNote = getOpenEditorNoteForReview(periodType)
    const useOpenNote = shouldUseOpenEditorCalendarNote(openEditorNote, periodType, periodStringIn, preferOpenSameKind)
    if (useOpenNote && openEditorNote != null) {
      reviewNote = openEditorNote
      const openPeriodTitle = getReviewPeriodTitleStringFromCalendarNote(openEditorNote, periodType)
      const wantTitle = String(periodStringIn).trim()
      const titlesMatch = openPeriodTitle !== '' && openPeriodTitle === wantTitle
      logDebug(
        'processReviewQuestions',
        `Starting with open note '${displayTitle(openEditorNote)}' (${openPeriodTitle})` +
        (preferOpenSameKind && !titlesMatch ? ` -- keeping editor instead of '${String(periodStringIn)}'` : ''),
      )
    } else if (!shouldFocusCalendarNoteWhenReviewing(config)) {
      logDebug('processReviewQuestions', `openCalendarNoteWhenReviewing is false; resolving '${String(periodStringIn)}' without focusing Editor`)
      reviewNote = resolveCalendarNoteForPeriodTitle(periodStringIn, periodType)
    } else {
      // use the passed periodStringIn to open the correct note
      logDebug('processReviewQuestions', `Starting by opening current ${periodAdjective} note '${String(periodStringIn)}'`)
      reviewNote = await Editor.openNoteByTitle(periodStringIn)
    }
    if (!reviewNote) {
      // Warn user and stop.
      await showMessage(`Cannot open ${periodStringIn} note, so cannot continue. Please open the correct note first.`)
      throw new Error(`Cannot open ${periodStringIn} note, so cannot continue.`)
    }
    
    const periodFromNote = getReviewPeriodTitleStringFromCalendarNote(reviewNote, periodType)
    const periodString = periodFromNote !== '' ? periodFromNote : periodStringIn !== '' ? periodStringIn : ''
    logDebug('processReviewQuestions', `- Will use review note '${String(periodString)}' of period '${String(getPeriodOfNPDateStr(periodString))}'`)

    // Get questions and parse them
    const questionLines = await getQuestionsForPeriod(config, periodType)
    const numQs = questionLines.length
    if (!questionLines || numQs === 0 || questionLines[0] === '') {
      await showMessage(`No questions for ${periodType} found in the plugin settings, so cannot continue.`)
      throw new Error(`No questions for ${periodType} found in the plugin settings, so cannot continue.`)
    }
    logDebug(pluginJson, `Found ${numQs} question lines for ${periodType}`)
    // Parse questions (may result in multiple questions per line if '||' is used)
    const parsedQuestions = parseQuestions(questionLines)

    await displayQuestionsWindow(parsedQuestions, periodString, periodType, config, questionLines, reviewNote)

    // Write answers to note
    // Answers are applied in onReviewWindowAction when the user saves the HTML form.
  } catch (err) {
    if (err === 'cancelled') {
      logDebug(pluginJson, `Asking questions cancelled by user: stopping.`)
    } else {
      logDebug(pluginJson, err.message)
    }
  }
}

//-------------------------------------------------------------
// Private functions
//-------------------------------------------------------------

/**
 * Paragraph text lines to scan for existing review answers: active part of the note (from start through end of active region, inclusive).
 * @tests in jest file
 * @param {TNote} note
 * @returns {Array<string>}
 */
export function getParagraphLineContentsForReviewScan(note: TNote): Array<string> {
  const paras = note.paragraphs ?? []
  const endOfActiveLineIndex = findEndOfActivePartOfNote(note)
  const endInclusive = Number.isNaN(endOfActiveLineIndex) ? -1 : Math.min(endOfActiveLineIndex, paras.length - 1)
  if (endInclusive < 0) {
    return []
  }
  return paras.slice(0, endInclusive + 1).map((p) => p.content)
}

/**
 * Collect done task lines for the review summary: wins (#win / #bigwin / configured big-task marker ('>>', '!!!', or '!!')) vs other completed tasks.
 * The HTML view merges them into one list (wins first; each line once).
 * - day: wins and completed are split (completed excludes win lines). Includes `done` and `checklistDone`.
 * - week: only wins are returned; `completed` is empty.
 * - month/quarter/year: no done-task summary lines are returned.
 * @param {string} periodType
 * @param {string} periodString
 * @returns {{ wins: Array<string>, completed: Array<string> }}
 */
function getDoneTasksForSummary(periodType: string, periodString: string, config: PeriodicReviewConfigType): {| wins: Array < string >, completed: Array < string > |} {
  try {
    const supportsDoneTaskSummary = periodType === 'day' || periodType === 'week'
    if (!supportsDoneTaskSummary) {
      return { wins: [], completed: [] }
    }
    const startISO = getFirstDateInPeriod(periodString)
    const endISO = getLastDateInPeriod(periodString)
    if (startISO === '(error)' || endISO === '(error)') {
      logWarn('getDoneTasksForSummary', `Could not parse period "${periodString}"`)
      return { wins: [], completed: [] }
    }
    const periodStartMs = new Date(`${startISO}T12:00:00`).getTime()
    const lookbackDaysRaw = Math.ceil((Date.now() - periodStartMs) / 86400000) + 1
    const lookbackDays = Math.min(Math.max(0, lookbackDaysRaw), 400)
    const isDailyPeriod = periodType === 'day'
    const notesToScan = getNotesChangedInInterval(lookbackDays, ['Calendar', 'Notes'])
    const wins: Array<string> = []
    const completed: Array<string> = []
    /** Same task line can appear on multiple notes (or with different surrounding whitespace); show each logical line once. */
    const seenKeys = new Set < string > ()

    for (const note of notesToScan) {
      for (const para of note.paragraphs) {
        if (para.type !== 'done' && para.type !== 'checklistDone') {
          continue
        }
        const doneDateMatch = para.content.match(RE_DONE_DATE_OR_DATE_TIME_DATE_CAPTURE)
        const doneDate = doneDateMatch?.[1] ?? ''
        if (doneDate === '') {
          continue
        }
        const isInPeriod = doneDate >= startISO && doneDate <= endISO
        if (!isInPeriod) {
          continue
        }
        const dedupeKey = summaryTaskLineDedupeKey(para.content)
        if (dedupeKey === '' || seenKeys.has(dedupeKey)) {
          continue
        }
        seenKeys.add(dedupeKey)
        const isWin = taskContentIsSummaryWin(para.content, config)
        if (!isDailyPeriod) {
          if (isWin) {
            wins.push(para.content)
          }
          continue
        }
        if (isWin) {
          wins.push(para.content)
        } else {
          completed.push(para.content)
        }
      }
    }

    return { wins, completed }
  } catch (error) {
    logError('getDoneTasksForSummary', error.message)
    return { wins: [], completed: [] }
  }
}

/**
 * Display all questions in the window.
 * Note: does not return the answers -- see separate function for that.
 * @param {Array<ParsedQuestionType>} parsedQuestions
 * @param {string} periodString
 * @param {string} periodType
 * @param {PeriodicReviewConfigType} config
 * @param {Array<string>} rawQuestionLines lines from getQuestionsForPeriod (same array passed to parseQuestions)
 * @param {TNote} calendarNote the calendar note to scan for answers
 * @returns {void}
 */
async function displayQuestionsWindow(
  parsedQuestions: Array<ParsedQuestionType>,
  periodString: string,
  periodType: string,
  config: PeriodicReviewConfigType,
  rawQuestionLines: Array<string>,
  calendarNote: TNote,
): Promise<void> {
  const periodAdjective = getPeriodAdjectiveFromType(periodType)
  // Get the data sources we need for the review window
  const { wins: summaryWinTasks, completed: summaryCompletedTasks } = getDoneTasksForSummary(periodType, periodString, config)
  const calendarSet: Array<string> = config.calendarSet ?? []
  // logDebug(pluginJson, `calendarSet: [${String(calendarSet)}]`)
  const eventsForPeriod: Array<TCalendarItem> = (periodType === 'day') ? await getEventsForDay(periodString, calendarSet, { h: 0, m: 0 }, { h: 23, m: 59 }, true) ?? [] : []
  const scanLines = getParagraphLineContentsForReviewScan(calendarNote)
  const initialAnswers = buildInitialReviewAnswersByFieldName(parsedQuestions, scanLines)
  const planName = getPlanItemsNameForPeriodType(config, periodType)
  const planSectionHeading = buildNextPeriodNotePlanSectionHeadingTitle(planName, periodString)
  const carryOverPlanItems = extractPlanSectionItems(calendarNote, planSectionHeading, config)

  // Build the HTML body for the review window from this data
  const htmlBody = buildReviewHTML(
    config,
    parsedQuestions,
    rawQuestionLines,
    summaryWinTasks,
    summaryCompletedTasks,
    periodString,
    periodType,
    eventsForPeriod,
    REVIEW_WINDOW_CALLBACK_COMMAND,
    planName,
    initialAnswers,
    carryOverPlanItems,
  )

  // Set the options and then open the review window
  const preferredWindowType = config.preferredWindowType ?? 'New Window'
  const windowOptions: HtmlWindowOptions = {
    customId: REVIEW_WINDOW_CUSTOM_ID,
    windowTitle: `${periodAdjective} Review`,
    headerTags: `${faLinksInHeader}${stylesheetinksInHeader}`,
    savedFilename: `../../jgclark.PeriodicReviews/period-review-${periodType}.html`,
    showInMainWindow: preferredWindowType !== 'New Window',
    splitView: preferredWindowType === 'Split View',
    showReloadButton: true,
    reloadPluginID: pluginJson['plugin.id'],
    reloadCommandName: REVIEW_WINDOW_CALLBACK_COMMAND,
    icon: 'clipboard-list',
    iconColor: 'blue-600',
    autoTopPadding: true,
    makeModal: false,
    reuseUsersWindowRect: true,
    width: 600,
    height: 700,
    shouldFocus: true,
    generalCSSIn: generateCSSFromTheme(''),
  }
  const openSuccess = await showHTMLV2(htmlBody, windowOptions)
  if (!openSuccess) {
    throw new Error('Unable to open single-window review form')
  }

  // That's it. The answers will be written to the note by the callback function.
}

/**
 * Determine which answer lines should update existing lines in a review section, and which should append.
 * @tests in jest file
 * @param {Array<TParagraph>} paragraphs
 * @param {string} sectionHeading
 * @param {Array<string>} rawAnswerLines
 * @param {Array<ParsedQuestionType>} parsedQuestions
 * @param {Array<{ lineKey: string, tokensToClear: Array<string> }>} booleanClearDirectives
 * @returns {{ updates: Array<{ para: TParagraph, content: string }>, appendLines: Array<string> }}
 */
export function partitionReviewAnswerLinesForMixedUpsert(
  paragraphs: Array<TParagraph>,
  sectionHeading: string,
  rawAnswerLines: Array<string>,
  parsedQuestions: Array<ParsedQuestionType>,
  booleanClearDirectives: Array<{| lineKey: string, tokensToClear: Array<string> |}> = [],
): {| updates: Array<{| para: TParagraph, content: string |}>, appendLines: Array<string> |} {
  const normalize = (input: string): string => String(input ?? '').trim().replace(/\s+/g, ' ').toLowerCase()
  const headingLC = normalize(sectionHeading)
  const sectionHeadingPara = paragraphs.find((p) => p.type === 'title' && normalize(String(p.content ?? '')).startsWith(headingLC))
  const headingLineIndex = sectionHeadingPara?.lineIndex ?? -1
  const sectionEndLineIndex = headingLineIndex >= 0
    ? paragraphs.find((p) => p.type === 'title' && (p.headingLevel ?? 99) <= 2 && (p.lineIndex ?? -1) > headingLineIndex)?.lineIndex ?? paragraphs.length
    : -1
  const updates: Array<{| para: TParagraph, content: string |}> = []
  const appendLines: Array<string> = []
  const usedLineIndexes: Set<number> = new Set()
  for (const answerLine of rawAnswerLines) {
    const trimmedLine = String(answerLine ?? '').trim()
    if (trimmedLine === '') {
      continue
    }
    const lineMatchKey = getTemplateLineUpsertKeyFromOutputLine(trimmedLine, parsedQuestions)
    if (lineMatchKey === '' || headingLineIndex < 0) {
      appendLines.push(answerLine)
      continue
    }
    const paraToUpdate = paragraphs.find((p) => {
      const lineIndex = p.lineIndex ?? -1
      if (usedLineIndexes.has(lineIndex)) {
        return false
      }
      if (lineIndex <= headingLineIndex || lineIndex >= sectionEndLineIndex || p.type === 'title') {
        return false
      }
      return normalize(String(p.content ?? '')).startsWith(lineMatchKey)
    })
    if (paraToUpdate) {
      usedLineIndexes.add(paraToUpdate.lineIndex ?? -1)
      const mergedContent = mergeTemplateAnswerLineIntoExistingLine(
        String(paraToUpdate.content ?? ''),
        trimmedLine,
        parsedQuestions,
        lineMatchKey,
      )
      updates.push({ para: paraToUpdate, content: mergedContent })
    } else {
      appendLines.push(answerLine)
    }
  }
  for (const directive of booleanClearDirectives) {
    const lineKeyNormalized = normalize(directive.lineKey)
    if (lineKeyNormalized === '' || headingLineIndex < 0 || directive.tokensToClear.length === 0) {
      continue
    }
    let updateEntry = updates.find((u) => normalize(String(u.content ?? '')).startsWith(lineKeyNormalized))
    if (updateEntry == null) {
      const paraToUpdate = paragraphs.find((p) => {
        const lineIndex = p.lineIndex ?? -1
        if (lineIndex <= headingLineIndex || lineIndex >= sectionEndLineIndex || p.type === 'title') {
          return false
        }
        return normalize(String(p.content ?? '')).startsWith(lineKeyNormalized)
      })
      if (paraToUpdate == null) {
        continue
      }
      updateEntry = { para: paraToUpdate, content: String(paraToUpdate.content ?? '') }
      updates.push(updateEntry)
    }
    let nextContent = String(updateEntry.content ?? '')
    for (const token of directive.tokensToClear) {
      const tokenRE = new RegExp(`(?:^|\\s)${escapeRegExp(token)}(?=\\s|$)`, 'g')
      nextContent = nextContent.replace(tokenRE, ' ')
    }
    nextContent = nextContent.replace(/\s+/g, ' ').trim()
    updateEntry.content = nextContent
  }
  return { updates, appendLines }
}

/**
 * Write the collected answers to the note:
 * Add the finished review text to the current calendar note, appending after the configured heading for that period.
 * If the heading doesn't exist, then append it first.
 * @param {string} periodString the calendar note title string for the review period
 * @param {string} periodType for journal questions: 'day', 'week', 'month', 'quarter', 'year'
 * @param {string} answersText the text to insert into the journal
 */
async function writeAnswersToNote(
  periodStringIn: string = '',
  periodTypeIn: string = '',
  answersTextIn: string = '',
  parsedQuestionsIn: Array<ParsedQuestionType> = [],
  answersByIndexIn: { [string]: string | boolean } = {},
): Promise<void> {
  try {
    const config: PeriodicReviewConfigType = await getJournalSettings()
    let periodString = periodStringIn ?? ''
    if (periodString === '') {
      periodString = Editor.note?.title ?? ''
    }
    const allowedPeriodTypes = ['day', 'week', 'month', 'quarter', 'year']
    const isRecognizedPeriodType = allowedPeriodTypes.includes(periodTypeIn)
    const periodType = isRecognizedPeriodType ? periodTypeIn : ''
    let answersText = answersTextIn ?? ''
    // Backward-compatibility: earlier function signature was (periodString, answersText).
    if (!isRecognizedPeriodType && periodTypeIn !== '' && answersText === '') {
      answersText = periodTypeIn
    }
    if (answersText === '') {
      const result = await getInput('No answers were collected from the review window. Please enter them manually here:', 'OK', 'Enter answers', '')
      if (result === false) {
        throw new Error('No answers were collected from the review window')
      } else {
        answersText = String(result)
      }
    }

    const resolvedPeriodType = periodType !== '' ? periodType : getPeriodOfNPDateStr(periodString)
    const outputNote = resolveCalendarNoteForPeriodTitle(periodString, resolvedPeriodType)
    if (!outputNote) {
      logError(pluginJson, `writeAnswersToNote: could not find calendar note '${periodString}' (${resolvedPeriodType}); not writing to Editor`)
      return
    }
    const sectionHeading = getSectionHeadingForPeriod(config, resolvedPeriodType)
    logDebug(pluginJson, `Appending answers to heading '${sectionHeading}' in note ${displayTitle(outputNote)}`)
    const matchedHeading = findHeadingStartsWith(outputNote, sectionHeading)
    const headingToUse = matchedHeading ? matchedHeading : sectionHeading
    // Get the boolean clear directives for unchecked boolean answers. 
    // Note: @Cursor says this more complex upsert functionality is needed as we want to be able to clear boolean tokens on existing lines. @jgclark doesn't understand this, but has left it as it works.
    const booleanClearDirectives = getBooleanClearDirectivesFromAnswers(parsedQuestionsIn, answersByIndexIn)
    const { updates, appendLines } = partitionReviewAnswerLinesForMixedUpsert(
      outputNote.paragraphs ?? [],
      headingToUse,
      answersText.split(/\r?\n/),
      parsedQuestionsIn,
      booleanClearDirectives,
    )
    for (const { para, content } of updates) {
      para.content = content
      outputNote.updateParagraph(para)
    }
    if (appendLines.length > 0) {
      outputNote.addParagraphBelowHeadingTitle(
        appendLines.join('\n'),
        'empty',
        headingToUse,
        true,
        true)
    }
    DataStore.updateCache(outputNote, true)
  } catch (err) {
    logError(pluginJson, `writeAnswersToNote: ${err.message}`)
  }
}

//---------------------------------------------------------
// Callback function for HTML single-window review actions
//---------------------------------------------------------

/**
 * Normalize review callback payload from the HTML bridge or x-callback-url (string or object per plugin.json).
 * @param {mixed} payload
 * @returns {any}
 */
function parseReviewWindowPayload(payload: mixed): any {
  if (payload == null || payload === '') {
    return {}
  }
  if (typeof payload === 'object' && !Array.isArray(payload)) {
    return payload
  }
  if (typeof payload === 'string') {
    const trimmed = payload.trim()
    if (trimmed === '') {
      return {}
    }
    return JSON.parse(trimmed)
  }
  return {}
}

/**
 * Normalize args from DataStore.invokePluginCommandByName: usually (actionName, payload), but some bridges pass one array [actionName, payload].
 * @param {mixed} actionNameIn
 * @param {mixed} payloadIn
 * @returns {{ actionName: string, payload: mixed }}
 */
function normalizeReviewWindowInvokeArgs(actionNameIn: mixed, payloadIn: mixed): { actionName: string, payload: mixed } {
  if (Array.isArray(actionNameIn)) {
    return {
      actionName: String(actionNameIn[0] ?? ''),
      payload: actionNameIn.length >= 2 ? actionNameIn[1] : payloadIn,
    }
  }
  return {
    actionName: typeof actionNameIn === 'string' ? actionNameIn : String(actionNameIn ?? ''),
    payload: payloadIn,
  }
}

/**
 * Callback function for HTML single-window review actions.
 * Must return a value when invoked via DataStore.invokePluginCommandByName or NotePlan can fail silently after logging execution.
 * @param {mixed} actionNameIn
 * @param {mixed} payload -- JSON string or object (NotePlan may pass either)
 * @returns {Promise<{||}>}
 */
export async function onReviewWindowAction(actionNameIn: mixed, payload: mixed = ''): Promise<{||}> {
  const { actionName, payload: payloadResolved } = normalizeReviewWindowInvokeArgs(actionNameIn, payload)
  logDebug(pluginJson, `onReviewWindowAction action=${actionName}`)
  // logDebug(pluginJson, `onReviewWindowAction payloadLength=${String(payload?.length ?? 0)} payloadPreview="${String(payload ?? '').slice(0, 100)}"`)
  if (actionName === 'cancel') {
    logDebug('Journalling/onReviewWindowAction', `Cancelled by user.`)
    // Do not HTMLView.close() here: this handler runs nested in jsBridge after awaits elsewhere on submit.
    scheduleDeferredClosePeriodicReviewWindow()
    return {}
  }

  if (actionName === 'openSettings') {
    try {
      logDebug('Journalling/onReviewWindowAction', `Opening plugin configuration view`)
      await NotePlan.showConfigurationView()
    } catch (err) {
      logError(pluginJson, `onReviewWindowAction: could not open plugin settings: ${err.message}`)
    }
    return {}
  }

  if (actionName === 'refresh') {
    let refreshPayload: any = {}
    try {
      refreshPayload = parseReviewWindowPayload(payloadResolved)
    } catch (err) {
      logError(pluginJson, `onReviewWindowAction: refresh could not parse payload: ${err.message}`)
      return {}
    }
    const periodType = String(refreshPayload.periodType ?? '')
    const periodString = String(refreshPayload.periodString ?? '')
    if (periodType === '' || periodString === '') {
      logWarn(pluginJson, 'onReviewWindowAction: refresh missing periodType or periodString')
      return {}
    }
    logDebug('Journalling/onReviewWindowAction', `Refresh: reopening review for ${periodType} ${periodString}`)
    await processReviewQuestions(periodString, periodType)
    return {}
  }

  if (actionName === 'navigatePeriod') {
    let navPayload: any = {}
    try {
      navPayload = parseReviewWindowPayload(payloadResolved)
    } catch (err) {
      logError(pluginJson, `onReviewWindowAction: navigatePeriod could not parse payload: ${err.message}`)
      return {}
    }
    const periodType = String(navPayload.periodType ?? '')
    const periodString = String(navPayload.periodString ?? '')
    const direction = String(navPayload.direction ?? '')
    if (periodType === '' || periodString === '' || (direction !== 'prev' && direction !== 'next')) {
      logWarn(pluginJson, 'onReviewWindowAction: navigatePeriod missing periodType, periodString, or valid direction')
      return {}
    }
    const targetPeriodString =
      direction === 'next' ? getNextNPPeriodString(periodString, periodType) : getPreviousNPPeriodString(periodString, periodType)
    if (targetPeriodString === '') {
      logWarn(pluginJson, `onReviewWindowAction: navigatePeriod could not compute ${direction} period from "${periodString}" (${periodType})`)
      return {}
    }
    logDebug('Journalling/onReviewWindowAction', `Navigate ${direction}: reopening review for ${periodType} ${targetPeriodString}`)
    await processReviewQuestions(targetPeriodString, periodType)
    return {}
  }

  const configMaybe: ?PeriodicReviewConfigType = await getJournalSettings()
  if (configMaybe == null || typeof configMaybe !== 'object') {
    logError(pluginJson, 'onReviewWindowAction: no journal settings loaded; cannot save review')
    return {}
  }
  const config: PeriodicReviewConfigType = configMaybe
  const isSubmit = actionName === 'submit'
  let safePayload: any = {}
  try {
    // Allow callback payloads as JSON string (x-callback / jsBridge) or as an object (native bridge).
    safePayload = parseReviewWindowPayload(payloadResolved)
    clo(safePayload, `onReviewWindowAction: parsed payload`)
    let answers = safePayload.answers ?? {}
    // Get the period type and string from the hidden fields in the payload
    let periodType = safePayload.periodType ?? ''
    let periodString = safePayload.periodString ?? ''
    // Backward-compatibility: older bridges flattened q_* plus period fields at top level.
    if ((periodType === '' || periodString === '') && typeof safePayload === 'object' && safePayload != null) {
      periodType = periodType || String(safePayload.periodType ?? '')
      periodString = periodString || String(safePayload.periodString ?? '')
    }
    if ((answers == null || Object.keys(answers).length === 0) && typeof safePayload === 'object' && safePayload != null) {
      const extractedAnswers: { [string]: any } = {}
      const keys = Object.keys(safePayload)
      for (const key of keys) {
        if (key.startsWith('q_')) {
          extractedAnswers[key] = (safePayload: any)[key]
        }
      }
      answers = extractedAnswers
    }
    const planningRaw =
      answers.planning_tasks ?? (typeof safePayload === 'object' && safePayload != null ? (safePayload: any).planning_tasks : undefined)
    const planningText = typeof planningRaw === 'string' ? planningRaw : String(planningRaw ?? '')
    const currentBigTaskMarker = getBigTaskMarkerFromConfig(config)
    const hasPlanningContent = normalizePlanningTaskLinesFromForm(planningText, currentBigTaskMarker).length > 0
    const questionLines = await getQuestionsForPeriod(config, periodType)
    const parsedQuestions = parseQuestions(questionLines)
    const output = buildOutputFromReviewWindowAnswers(parsedQuestions, questionLines, periodString, periodType, answers)
    if (output !== '') {
      await writeAnswersToNote(periodString, periodType, output, parsedQuestions, answers)
    } else if (!hasPlanningContent) {
      logWarn(pluginJson, 'No template question answers were collected from the review window')
    }
    await writePlanningTasksToNextPeriodNote(config, periodString, periodType, planningText)
    // Close via a separate command after this jsBridge invoke returns. Closing HTMLView from this
    // async nested handler (and then running a WebView setTimeout) has crashed NotePlan.
    if (isSubmit) {
      scheduleDeferredClosePeriodicReviewWindow()
    }
    logDebug('Journalling/onReviewWindowAction', `Finished.`)
    return {}
  } catch (err) {
    logError(pluginJson, `onReviewWindowAction: ${err.message}`)
    // Leave the window open on error so the user can fix/retry (WebView unlocks Save after a short timeout).
    return {}
  }
}

