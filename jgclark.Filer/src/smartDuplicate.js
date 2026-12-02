// @flow
/* eslint-disable prefer-template */
//-----------------------------------------------------------------------------
// Smart duplicate note from an existing one.
// Last updated 2026-11-17 for v1.8.0 by @CusorAI & @jgclark
//-----------------------------------------------------------------------------

import moment from 'moment/min/moment-with-locales'
import pluginJson from '../plugin.json'
import { sortTasks } from '../../dwertheimer.TaskSorting/src/sortTasks'
import { removeEmptyElements } from '../../np.Tidy/src/emptyElements'
import { migrateProjectMetadataLineInNote } from '../../jgclark.Reviews/src/reviewHelpers'
import { getFilerSettings } from './filerHelpers'
import {
  calcOffsetDate,
  MOMENT_FORMAT_NP_QUARTER,
  MOMENT_FORMAT_NP_YEAR,
  RE_DATE,
  RE_NP_MONTH_SPEC,
  RE_NP_QUARTER_SPEC,
  RE_NP_WEEK_SPEC,
  RE_NP_YEAR_SPEC,
  RE_SCHEDULED_DATES_G,
} from '@helpers/dateTime'
import { JSP, logDebug, logError, logInfo, logWarn } from '@helpers/dev'
import { getFolderFromFilename } from '@helpers/folders'
import { displayTitle } from '@helpers/general'
import { endOfFrontmatterLineIndex, getFrontmatterAttributes, noteHasFrontMatter, updateFrontMatterVars } from '@helpers/NPFrontMatter'
import { calcOffsetDateStr } from '@helpers/NPdateTime'
import { archiveNoteUsingFolder } from '@helpers/NPnote'
import { findEndOfActivePartOfNote, stripDoneMentions } from '@helpers/paragraph'
import { stripBlockIDsFromString } from '@helpers/stringTransforms'
import { showMessage } from '@helpers/userInput'

//-----------------------------------------------------------------------------

const COPY_OPEN = 'Only keep open items'
const COPY_REOPEN = 'Reopen completed items'
const SORT_PRIORITY = 'Priority'
const SORT_DATE = 'Date'
const SORT_NONE = 'No sorting'

export type CopyMode = 'open' | 'reopen'

export type DuplicateLine = {|
  type: string,
  content: string,
  rawContent: string,
  indents: number,
  headingLevel: number,
  blockId: string,
  lineIndex: number,
|}

export type NextPeriodInfo = {|
  notePeriod: 'quarter' | 'year',
  sourcePeriodStr: string,
  nextPeriodStr: string,
  nextPeriodStartDateStr: string,
  nextPeriodEndDateStr: string,
  datedSourceTitle: string,
  nextTitleOffer: string,
  titleAlreadyHadPeriod: boolean,
|}

export type DuplicateBuild = {|
  rawLines: Array<string>,
  needsFrontmatterTitle: boolean,
|}

type PeriodMatch = {| text: string, index: number |}

/**
 * Rename title of regular note, by changing line 0 (or 1 if frontmatter) to be the new title
 * @param {TNote} note
 * @param {string} newTitle
 */
export function renameNoteTitle(note: TNote, newTitle: string): void {
  const origTitle = note.title ?? '(error)'
  if (noteHasFrontMatter(note)) updateFrontMatterVars(note, { title: newTitle }, false)
  syncH1(note, newTitle)
  logDebug('renameNoteTitle', `CHECK: note title is now ${displayTitle(note)} (was: ${origTitle})`)
}

/**
 * Year and quarter choices for a note whose title has no period.
 * Half-year choices stay commented out until a half-year date format exists.
 * @param {any} todayMom
 * @returns {Array<{label: string, value: string}>}
 */
export function getTimePeriodChoices(todayMom: any = moment()): Array<{| label: string, value: string |}> {
  const relativeDates = []
  let thisDateStr = ''
  thisDateStr = moment(todayMom).startOf('year').format(MOMENT_FORMAT_NP_YEAR)
  relativeDates.push({ label: `this year (${thisDateStr})`, value: thisDateStr })
  thisDateStr = moment(todayMom).subtract(1, 'year').startOf('year').format(MOMENT_FORMAT_NP_YEAR)
  relativeDates.push({ label: `last year (${thisDateStr})`, value: thisDateStr })
  thisDateStr = moment(todayMom).add(1, 'year').startOf('year').format(MOMENT_FORMAT_NP_YEAR)
  relativeDates.push({ label: `next year (${thisDateStr})`, value: thisDateStr })

  // Possible TODO: offer half-year options.
  // thisDateStr = calcOffsetDateStrUsingCalendarType(todayDateStr, '0h', 'offset')
  // relativeDates.push({ label: `this half-year (${thisDateStr})`, value: thisDateStr })
  // thisDateStr = calcOffsetDateStrUsingCalendarType(todayDateStr, '-1h', 'offset')
  // relativeDates.push({ label: `last half-year (${thisDateStr})`, value: thisDateStr })
  // thisDateStr = calcOffsetDateStrUsingCalendarType(todayDateStr, '+1h', 'offset')
  // relativeDates.push({ label: `next half-year (${thisDateStr})`, value: thisDateStr })

  thisDateStr = moment(todayMom).startOf('quarter').format(MOMENT_FORMAT_NP_QUARTER)
  relativeDates.push({ label: `this quarter (${thisDateStr})`, value: thisDateStr })
  thisDateStr = moment(todayMom).subtract(1, 'quarter').startOf('quarter').format(MOMENT_FORMAT_NP_QUARTER)
  relativeDates.push({ label: `last quarter (${thisDateStr})`, value: thisDateStr })
  thisDateStr = moment(todayMom).add(1, 'quarter').startOf('quarter').format(MOMENT_FORMAT_NP_QUARTER)
  relativeDates.push({ label: `next quarter (${thisDateStr})`, value: thisDateStr })
  return relativeDates
}

function lastMatch(text: string, pattern: string): PeriodMatch | null {
  const re = new RegExp(pattern, 'g')
  let found = null
  let match
  while ((match = re.exec(text)) !== null) {
    found = match
  }
  if (!found || found.index == null) return null
  return { text: found[0], index: found.index }
}

function replaceMatch(text: string, match: PeriodMatch, replacement: string): string {
  return text.slice(0, match.index) + replacement + text.slice(match.index + match.text.length)
}

function periodKind(token: string): 'quarter' | 'year' | null {
  if (new RegExp(RE_NP_QUARTER_SPEC).test(token) && token.match(new RegExp(`^${RE_NP_QUARTER_SPEC}$`))) return 'quarter'
  if (new RegExp(`^${RE_NP_YEAR_SPEC}$`).test(token)) return 'year'
  return null
}

/**
 * Work out the next quarter or year from a title, or from a chosen source period when the title has none.
 * Quarter tokens (`2025-Q4`) win over a bare year. The last matching token in the title is the one that moves.
 * @param {string} sourceTitle
 * @param {string} chosenSourcePeriod value from the form, such as `2025` or `2025-Q4`. Ignored when the title already has a period.
 * @returns {NextPeriodInfo | null}
 */
export function describeNextPeriod(sourceTitle: string, chosenSourcePeriod: string = ''): NextPeriodInfo | null {
  const quarterInTitle = lastMatch(sourceTitle, RE_NP_QUARTER_SPEC)
  const yearInTitle = quarterInTitle ? null : lastMatch(sourceTitle, RE_NP_YEAR_SPEC)
  const titleMatch = quarterInTitle || yearInTitle
  let token = ''
  let titleAlreadyHadPeriod = false
  if (titleMatch) {
    token = titleMatch.text
    titleAlreadyHadPeriod = true
  } else if (chosenSourcePeriod) {
    const chosenKind = periodKind(chosenSourcePeriod)
    if (!chosenKind) return null
    token = chosenSourcePeriod
  } else {
    return null
  }

  const notePeriod = periodKind(token)
  if (notePeriod == null) return null

  // Half-year titles are not advanced. The helpers this branch needed are not in dateTime.js.
  // } else if ((new RegExp(RE_NP_HALFYEAR_SPEC)).test(datedSourceTitle)) {
  //   notePeriod = 'half-year'
  //   sourcePeriodStr = datedSourceTitle.match(/\D(\d{4}H[1-2])(\D|$)/)[1]
  //   nextPeriodStr = calcOffsetDateStrUsingCalendarType(sourcePeriodStr, "+1h")
  //   ;[nextPeriodStartDateStr, nextPeriodEndDateStr] = getHalfYearRangeDate(nextPeriodStr)

  const nextDate = calcOffsetDate(token, notePeriod === 'quarter' ? '+1q' : '+1y')
  if (!nextDate) return null
  const format = notePeriod === 'quarter' ? MOMENT_FORMAT_NP_QUARTER : MOMENT_FORMAT_NP_YEAR
  const nextPeriodStr = moment(nextDate).format(format)
  const unit = notePeriod === 'quarter' ? 'quarter' : 'year'
  const nextPeriodStartDateStr = moment(nextPeriodStr, format).startOf(unit).format('YYYY-MM-DD')
  const nextPeriodEndDateStr = moment(nextPeriodStr, format).endOf(unit).format('YYYY-MM-DD')
  const datedSourceTitle = titleAlreadyHadPeriod ? sourceTitle : `${sourceTitle} (${token})`
  const nextTitleOffer = titleAlreadyHadPeriod && titleMatch ? replaceMatch(sourceTitle, titleMatch, nextPeriodStr) : sourceTitle
  return {
    notePeriod,
    sourcePeriodStr: token,
    nextPeriodStr,
    nextPeriodStartDateStr,
    nextPeriodEndDateStr,
    datedSourceTitle,
    nextTitleOffer,
    titleAlreadyHadPeriod,
  }
}

/**
 * Lines whose index is at or before the end of the active part.
 * `findEndOfActivePartOfNote` is inclusive. An end of -1 means the archive heading is the first line.
 * @param {Array<any>} paras
 * @param {number} endIndex
 * @returns {Array<any>}
 */
export function paragraphsInActivePart(paras: $ReadOnlyArray<any>, endIndex: number): Array<any> {
  if (typeof endIndex !== 'number' || Number.isNaN(endIndex) || endIndex < 0) return []
  return paras.filter((p) => p.lineIndex <= endIndex)
}

function isOpenTaskLine(line: DuplicateLine): boolean {
  return line.type === 'open' || line.type === 'scheduled' || line.type === 'checklist' || line.type === 'checklistScheduled'
}

function isClosedTaskLine(line: DuplicateLine): boolean {
  const closed = line.type === 'done' || line.type === 'cancelled' || line.type === 'checklistDone' || line.type === 'checklistCancelled'
  return closed && line.content.trim() !== ''
}

function isHeadingLine(line: DuplicateLine): boolean {
  return line.type === 'title' && line.headingLevel >= 1
}

function consumeClosed(lines: $ReadOnlyArray<DuplicateLine>, index: number): {| kept: Array<DuplicateLine>, next: number |} {
  const parent = lines[index]
  const parentIndent = parent.indents || 0
  let i = index + 1
  const childKept = []
  while (i < lines.length) {
    const child = lines[i]
    if (isHeadingLine(child) || (child.indents || 0) <= parentIndent) break
    if (isClosedTaskLine(child)) {
      const nested = consumeClosed(lines, i)
      childKept.push(...nested.kept)
      i = nested.next
      continue
    }
    if (isOpenTaskLine(child)) {
      childKept.push(child)
      const openIndent = child.indents || 0
      i += 1
      while (i < lines.length) {
        const under = lines[i]
        if (isHeadingLine(under) || (under.indents || 0) <= openIndent) break
        if (isClosedTaskLine(under)) {
          const nested = consumeClosed(lines, i)
          childKept.push(...nested.kept)
          i = nested.next
        } else {
          childKept.push(under)
          i += 1
        }
      }
      continue
    }
    i += 1
  }
  const keepParent = parent.blockId === '' && childKept.length > 0
  return { kept: keepParent ? [parent, ...childKept] : childKept, next: i }
}

function selectLines(lines: $ReadOnlyArray<DuplicateLine>, mode: CopyMode): Array<DuplicateLine> {
  if (mode === 'reopen') return lines.map((line) => line)
  const kept = []
  let i = 0
  while (i < lines.length) {
    if (isClosedTaskLine(lines[i])) {
      const closed = consumeClosed(lines, i)
      kept.push(...closed.kept)
      i = closed.next
    } else {
      kept.push(lines[i])
      i += 1
    }
  }
  return kept
}

function reopenRawLine(raw: string, type: string): string {
  let opened = raw
  if (type === 'done' || type === 'cancelled') {
    opened = raw.replace(/^(\s*)([*\-])\s+\[[xX\-]\]/, '$1$2 [ ]')
  } else if (type === 'checklistDone' || type === 'checklistCancelled') {
    opened = raw.replace(/^(\s*)\+\s+\[[xX\-]\]/, '$1+ [ ]')
  }
  return stripDoneMentions(opened)
}

function isTaskLine(line: DuplicateLine): boolean {
  return isOpenTaskLine(line) || isClosedTaskLine(line)
}

function shiftScheduledDates(raw: string, interval: string): string {
  const re = new RegExp(RE_SCHEDULED_DATES_G.source, 'g')
  return raw.replace(re, (match, datePart, offset, whole) => {
    if (datePart === 'today') return match
    if (String(whole).charAt(offset + match.length) === '<') return match
    const next = calcOffsetDateStr(String(datePart), interval)
    if (next === '' || next === '(error)') return match
    return `>${next}`
  })
}

function renderLine(line: DuplicateLine, mode: CopyMode, interval: string): DuplicateLine {
  const reopened = mode === 'reopen' && isClosedTaskLine(line) ? reopenRawLine(line.rawContent, line.type) : line.rawContent
  let rawContent = stripBlockIDsFromString(reopened)
  if (isTaskLine(line)) rawContent = shiftScheduledDates(rawContent, interval)
  return {
    type: line.type,
    content: line.content,
    rawContent,
    indents: line.indents,
    headingLevel: line.headingLevel,
    blockId: '',
    lineIndex: line.lineIndex,
  }
}

function frontmatterEndIndex(lines: $ReadOnlyArray<DuplicateLine>): number {
  if (lines.length < 2 || lines[0].rawContent.trim() !== '---') return -1
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].rawContent.trim() === '---') return i
  }
  return -1
}

function omitTriggers(lines: $ReadOnlyArray<DuplicateLine>): Array<DuplicateLine> {
  const fmEnd = frontmatterEndIndex(lines)
  if (fmEnd < 0) return lines.map((line) => line)
  const out = []
  let skipping = false
  for (let i = 0; i < lines.length; i++) {
    const inside = i > 0 && i < fmEnd
    if (inside && /^triggers\s*:/i.test(lines[i].rawContent)) {
      skipping = true
      continue
    }
    if (inside && skipping) {
      if (/^\s+\S/.test(lines[i].rawContent) || /^\s*-\s/.test(lines[i].rawContent)) continue
      skipping = false
    }
    if (i === fmEnd) skipping = false
    out.push(lines[i])
  }
  return out
}

function isHashH1(raw: string): boolean {
  return /^#\s+\S/.test(raw) && !/^##/.test(raw)
}

function titleFieldLine(title: string): DuplicateLine {
  return {
    type: 'text',
    content: `title: ${title}`,
    rawContent: `title: ${title}`,
    indents: 0,
    headingLevel: 0,
    blockId: '',
    lineIndex: -1,
  }
}

function h1Line(title: string): DuplicateLine {
  return {
    type: 'title',
    content: title,
    rawContent: `# ${title}`,
    indents: 0,
    headingLevel: 1,
    blockId: '',
    lineIndex: -1,
  }
}

function separatorLine(): DuplicateLine {
  return {
    type: 'separator',
    content: '---',
    rawContent: '---',
    indents: 0,
    headingLevel: 0,
    blockId: '',
    lineIndex: -1,
  }
}

function applyTitles(linesIn: $ReadOnlyArray<DuplicateLine>, newTitle: string): {| lines: Array<DuplicateLine>, needsFrontmatterTitle: boolean |} {
  const lines = linesIn.map((line) => ({ ...line }))
  let fmEnd = frontmatterEndIndex(lines)
  if (fmEnd < 0) {
    lines.unshift(separatorLine(), titleFieldLine(newTitle), separatorLine())
    fmEnd = frontmatterEndIndex(lines)
  } else if (fmEnd > 0) {
    let titleIdx = -1
    for (let i = 1; i < fmEnd; i++) {
      if (/^title\s*:/i.test(lines[i].rawContent)) {
        titleIdx = i
        break
      }
    }
    if (titleIdx >= 0) lines[titleIdx] = titleFieldLine(newTitle)
    else lines.splice(fmEnd, 0, titleFieldLine(newTitle))
    fmEnd = frontmatterEndIndex(lines)
  }
  const bodyStart = fmEnd >= 0 ? fmEnd + 1 : 0
  let h1Index = -1
  let insertAt = bodyStart
  for (let i = bodyStart; i < lines.length; i++) {
    const line = lines[i]
    if (line.type === 'empty' || line.type === 'separator' || line.rawContent.trim() === '') continue
    if (isHashH1(line.rawContent) || (line.type === 'title' && line.headingLevel === 1)) h1Index = i
    insertAt = i
    break
  }
  if (h1Index >= 0) {
    const raw = lines[h1Index].rawContent
    lines[h1Index] = {
      ...lines[h1Index],
      type: 'title',
      headingLevel: 1,
      content: newTitle,
      rawContent: /^#\s/.test(raw) ? `# ${newTitle}` : newTitle,
    }
  } else {
    lines.splice(insertAt, 0, h1Line(newTitle))
  }
  return { lines, needsFrontmatterTitle: false }
}

function duplicationNoteText(mode: CopyMode, sourceTitle: string): string {
  const link = `[[${sourceTitle}]]`
  if (mode === 'reopen') {
    return `Note: _This has been smart duplicated from ${link} carrying over its notes and re-opened all tasks/checklists._ You will want to check any dated items.`
  }
  return `Note: _This has been smart duplicated from ${link} carrying over its notes and open items_.`
}

function findH1Index(lines: $ReadOnlyArray<DuplicateLine>): number {
  const fmEnd = frontmatterEndIndex(lines)
  const start = fmEnd >= 0 ? fmEnd + 1 : 0
  for (let i = start; i < lines.length; i++) {
    const line = lines[i]
    if (line.type === 'empty' || line.type === 'separator' || line.rawContent.trim() === '') continue
    if (isHashH1(line.rawContent) || (line.type === 'title' && line.headingLevel === 1)) return i
    return -1
  }
  return -1
}

function wrapHeadingDateTokens(text: string): string {
  const re = new RegExp(`@${RE_DATE}|@${RE_NP_MONTH_SPEC}|${RE_NP_QUARTER_SPEC}|${RE_NP_WEEK_SPEC}|@${RE_NP_YEAR_SPEC}`, 'g')
  return text.replace(re, (token) => `[? ${token} ?]`)
}

function markDatesInHeadings(linesIn: $ReadOnlyArray<DuplicateLine>): Array<DuplicateLine> {
  const h1Index = findH1Index(linesIn)
  return linesIn.map((line, i) => {
    if (line.type !== 'title' || i === h1Index) return line
    const rawContent = wrapHeadingDateTokens(line.rawContent)
    if (rawContent === line.rawContent) return line
    return {
      ...line,
      rawContent,
      content: wrapHeadingDateTokens(line.content),
    }
  })
}

const LINK_JOIN = '・'

function textLine(raw: string): DuplicateLine {
  return {
    type: 'text',
    content: raw,
    rawContent: raw,
    indents: 0,
    headingLevel: 0,
    blockId: '',
    lineIndex: -1,
  }
}

function isSequenceLinkLine(raw: string, label: string): boolean {
  return new RegExp(`^\\s*${label}\\s*:`, 'i').test(raw)
}

function prependNoteLink(raw: string, label: string, title: string): string {
  const link = `[[${title}]]`
  const match = raw.match(new RegExp(`^(\\s*)(${label})(\\s*:\\s*)(.*)$`, 'i'))
  if (!match) return `${label}: ${link}`
  const rest = match[4].trim()
  if (rest === link || rest.startsWith(`${link}${LINK_JOIN}`)) return raw
  const body = rest === '' ? link : `${link}${LINK_JOIN}${rest}`
  return `${match[1]}${match[2]}: ${body}`
}

function applySequenceLink(linesIn: $ReadOnlyArray<DuplicateLine>, label: string, title: string): Array<DuplicateLine> {
  const lines = linesIn.map((line) => ({ ...line }))
  const existing = lines.findIndex((line) => isSequenceLinkLine(line.rawContent, label))
  if (existing >= 0) {
    const raw = prependNoteLink(lines[existing].rawContent, label, title)
    lines[existing] = { ...lines[existing], rawContent: raw, content: raw }
    return lines
  }
  const h1Index = findH1Index(lines)
  const insertAt = h1Index >= 0 ? h1Index + 1 : 0
  lines.splice(insertAt, 0, textLine(`${label}: [[${title}]]`))
  return lines
}

function isDuplicationNoteLine(raw: string): boolean {
  return raw.startsWith('Note: _This has been smart duplicated')
}

/**
 * Put the duplication note directly under the H1, then any Previous line, then any Next line.
 * Other lines keep their order.
 * @param {Array<DuplicateLine>} linesIn
 * @returns {Array<DuplicateLine>}
 */
function orderIntroLines(linesIn: $ReadOnlyArray<DuplicateLine>): Array<DuplicateLine> {
  const h1Index = findH1Index(linesIn)
  if (h1Index < 0) return linesIn.map((line) => line)
  const notes = []
  const previous = []
  const next = []
  const rest = []
  linesIn.forEach((line, index) => {
    if (index <= h1Index) {
      rest.push(line)
      return
    }
    if (isDuplicationNoteLine(line.rawContent)) notes.push(line)
    else if (isSequenceLinkLine(line.rawContent, 'Previous')) previous.push(line)
    else if (isSequenceLinkLine(line.rawContent, 'Next')) next.push(line)
    else rest.push(line)
  })
  rest.splice(h1Index + 1, 0, ...notes, ...previous, ...next)
  return rest
}

function insertDuplicationNote(linesIn: $ReadOnlyArray<DuplicateLine>, mode: CopyMode, sourceTitle: string): Array<DuplicateLine> {
  const lines = linesIn.map((line) => line)
  const h1Index = findH1Index(lines)
  const raw = duplicationNoteText(mode, sourceTitle)
  const noteLine: DuplicateLine = {
    type: 'text',
    content: raw,
    rawContent: raw,
    indents: 0,
    headingLevel: 0,
    blockId: '',
    lineIndex: -1,
  }
  const insertAt = h1Index >= 0 ? h1Index + 1 : 0
  lines.splice(insertAt, 0, noteLine)
  return lines
}

/**
 * Filter, reopen, strip block IDs, set both titles, drop triggers, and add the duplication note under the H1.
 * Does not mutate the input lines.
 * @param {Array<DuplicateLine>} lines active paragraphs only
 * @param {CopyMode} mode
 * @param {string} newTitle
 * @param {string} sourceTitle title of the note this copy came from, used in the [[note link]]
 * @param {string} notePeriod 'quarter' or 'year': scheduled dates on copied tasks move forward by that much
 * @param {boolean} linkNotes when true, prepend [[sourceTitle]] onto the copy's Previous: line
 * @returns {DuplicateBuild}
 */
export function buildDuplicateLines(
  lines: $ReadOnlyArray<DuplicateLine>,
  mode: CopyMode,
  newTitle: string,
  sourceTitle: string,
  notePeriod: 'quarter' | 'year',
  linkNotes: boolean = false,
): DuplicateBuild {
  const interval = notePeriod === 'quarter' ? '+1q' : '+1y'
  const selected = selectLines(lines, mode).map((line) => renderLine(line, mode, interval))
  const withoutTriggers = omitTriggers(selected)
  const titled = applyTitles(withoutTriggers, newTitle)
  const marked = markDatesInHeadings(titled.lines)
  const withNote = insertDuplicationNote(marked, mode, sourceTitle)
  const linked = linkNotes ? applySequenceLink(withNote, 'Previous', sourceTitle) : withNote
  const ordered = orderIntroLines(linked)
  return {
    rawLines: ordered.map((line) => line.rawContent),
    needsFrontmatterTitle: titled.needsFrontmatterTitle,
  }
}

/**
 * Add the note's quarter or year to an existing frontmatter date.
 * An empty or unreadable value is left unchanged.
 * @param {string} value
 * @param {string} interval `+1q` or `+1y`
 * @returns {string}
 */
function shiftFrontmatterDate(value: string, interval: string): string {
  const trimmed = value.trim()
  if (trimmed === '') return ''
  const next = calcOffsetDateStr(trimmed, interval)
  if (next === '' || next === '(error)') return trimmed
  return next
}

/**
 * Move copied project dates forward and set reviewed to today.
 * start and due are rewritten only when those keys are already in the frontmatter,
 * by adding the same quarter or year used for the new note. A completed field is dropped.
 * The NotePlan frontmatter cache is often empty on a note that was just created, so this
 * has to happen in the text before that cache is read.
 * @param {Array<string>} rawLines
 * @param {string} interval `+1q` or `+1y`
 * @param {string} reviewed
 * @returns {Array<string>}
 */
export function applyProjectFrontmatter(rawLines: Array<string>, interval: string, reviewed: string): Array<string> {
  if (rawLines.length < 2 || rawLines[0].trim() !== '---') return rawLines.slice()
  let end = -1
  for (let i = 1; i < rawLines.length; i++) {
    if (rawLines[i].trim() === '---') {
      end = i
      break
    }
  }
  if (end < 0) return rawLines.slice()
  const out = []
  let wroteReviewed = false
  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i]
    if (i > 0 && i < end) {
      const match = line.match(/^(\s*)([A-Za-z0-9_-]+)\s*:(.*)$/)
      if (match) {
        const key = match[2].toLowerCase()
        if (key === 'completed') continue
        if (key === 'start' || key === 'due') {
          const shifted = shiftFrontmatterDate(match[3], interval)
          out.push(shifted === '' ? line : `${match[1]}${match[2]}: ${shifted}`)
          continue
        }
        if (key === 'reviewed') {
          out.push(`${match[1]}${match[2]}: ${reviewed}`)
          wroteReviewed = true
          continue
        }
      }
    }
    out.push(line)
  }
  if (!wroteReviewed) {
    const close = out.findIndex((line, index) => index > 0 && line.trim() === '---')
    if (close > 0) out.splice(close, 0, `reviewed: ${reviewed}`)
  }
  return out
}

function duplicateLineFromParagraph(p: TParagraph): DuplicateLine {
  return {
    type: p.type,
    content: p.content ?? '',
    rawContent: p.rawContent ?? p.content ?? '',
    indents: p.indents || 0,
    headingLevel: p.headingLevel || 0,
    blockId: p.blockId || '',
    lineIndex: typeof p.lineIndex === 'number' ? p.lineIndex : 0,
  }
}

function doneHeadingNames(configuredName: string): Array<string> {
  const name = configuredName.trim() || 'Done'
  if (name.toLowerCase() === 'completed') return [name]
  return [name, 'Completed']
}

function sortKeyFromLabel(label: string): 'priority' | 'date' | 'none' {
  if (label === SORT_DATE) return 'date'
  if (label === SORT_NONE) return 'none'
  return 'priority'
}

function defaultSortLabel(settings: any): string {
  const raw = settings && typeof settings.smartDuplicateDefaultSort === 'string' ? settings.smartDuplicateDefaultSort : 'priority'
  if (raw === 'date') return SORT_DATE
  if (raw === 'none') return SORT_NONE
  return SORT_PRIORITY
}

function attributeKey(attrs: { [string]: string }, name: string): string {
  const found = Object.keys(attrs).find((key) => key.toLowerCase() === name)
  return found || ''
}

function prependSequenceLinkOnNote(note: TNote, label: string, title: string): void {
  const paras = note.paragraphs || []
  const existing = paras.find((para) => isSequenceLinkLine(para.rawContent || para.content || '', label))
  if (existing) {
    const raw = prependNoteLink(existing.rawContent || existing.content || '', label, title)
    if (raw === (existing.rawContent || existing.content || '')) return
    existing.content = raw
    note.updateParagraph(existing)
    return
  }
  const hasFm = noteHasFrontMatter(note)
  const fmEnd = hasFm ? endOfFrontmatterLineIndex(note) : -1
  let insertAt = hasFm ? fmEnd + 1 : 0
  for (let i = insertAt; i < paras.length; i++) {
    const para = paras[i]
    if (para.type === 'empty' || para.type === 'separator') continue
    if (para.type === 'title' && para.headingLevel === 1) insertAt = para.lineIndex + 1
    break
  }
  note.insertParagraph(`${label}: [[${title}]]`, insertAt, 'text')
}

function syncH1(note: TNote, newTitle: string): void {
  const hasFm = noteHasFrontMatter(note)
  const fmEnd = hasFm ? endOfFrontmatterLineIndex(note) : -1
  const start = hasFm ? fmEnd + 1 : 0
  const paras = note.paragraphs || []
  let h1 = null
  for (let i = start; i < paras.length; i++) {
    const para = paras[i]
    if (para.type === 'empty' || para.type === 'separator') continue
    if (para.type === 'title' && para.headingLevel === 1) {
      h1 = para
      break
    }
    if ((para.type === 'title' && para.headingLevel > 1) || para.rawContent.trim() !== '') break
  }
  if (h1) {
    if (h1.content !== newTitle) {
      h1.content = newTitle
      note.updateParagraph(h1)
    }
    return
  }
  note.insertParagraph(`# ${newTitle}`, start, 'text')
}

/**
 * Smartly duplicate the currently open regular note.
 * One command-bar form asks for the new title, the source period when the title has none,
 * whether to keep only open items or reopen completed ones, how to sort, and whether to archive or split.
 * The copy strips block IDs, sets the H1 and the frontmatter title, and leaves triggers off the new note
 * until every other step has finished.
 * @author @jgclark
 */
export async function smartDuplicateRegularNote(): Promise<void> {
  try {
    const sourceNote = Editor.note ?? null
    if (!sourceNote) {
      await showMessage('Open a regular note first.', 'OK', 'Smart Duplicate Note')
      logWarn(pluginJson, 'smartDuplicateRegularNote: no note open in the Editor, so stopping.')
      return
    }
    if (sourceNote.type !== 'Notes') {
      await showMessage('Smart duplicate only runs on a regular note, not a calendar note.', 'OK', 'Smart Duplicate Note')
      logWarn(pluginJson, 'smartDuplicateRegularNote: calendar notes are not duplicated, so stopping.')
      return
    }
    if (typeof CommandBar.showForm !== 'function') {
      await showMessage('Smart duplicate needs NotePlan 3.21 or later for the command bar form.', 'OK', 'Smart Duplicate Note')
      return
    }

    const config = await getFilerSettings(true)
    if (!config) return

    const sourceTitle = sourceNote.title ?? ''
    const embedded = describeNextPeriod(sourceTitle, '')
    const periodChoices = getTimePeriodChoices(moment())
    const fields: Array<any> = [
      {
        type: 'string',
        key: 'title',
        title: 'Title of new note',
        default: embedded ? embedded.nextTitleOffer : sourceTitle,
        required: true,
      },
    ]
    if (!embedded) {
      fields.push({
        type: 'string',
        key: 'sourcePeriod',
        title: 'Period covered by this note',
        choices: periodChoices.map((choice) => choice.label),
        default: periodChoices[0] ? periodChoices[0].label : '',
        required: true,
      })
    }
    fields.push(
      {
        type: 'string',
        key: 'copyMode',
        title: 'What to copy',
        choices: [COPY_OPEN, COPY_REOPEN],
        default: COPY_OPEN,
        required: true,
      },
      {
        type: 'string',
        key: 'sortSections',
        title: 'Sort sections',
        choices: [SORT_PRIORITY, SORT_DATE, SORT_NONE],
        default: defaultSortLabel(config),
        required: true,
      },
      {
        type: 'bool',
        key: 'preserveHeadings',
        title: 'Preserve structure of headings?',
        default: false,
      },
      {
        type: 'bool',
        key: 'linkNotes',
        title: 'Link notes together with Previous: and Next: note links?',
        default: false,
      },
      {
        type: 'bool',
        key: 'archiveSource',
        title: 'Archive the source note',
        default: false,
      },
      {
        type: 'bool',
        key: 'openSplit',
        title: 'Open the new note in a split to the right of the source',
        default: false,
      },
    )

    const formResult = await CommandBar.showForm({
      title: 'Smart Duplicate Note',
      submitText: 'Duplicate',
      fields,
    })
    if (formResult == null || formResult.submitted !== true) {
      logWarn('smartDuplicateRegularNote', 'The user cancelled the operation.')
      return
    }

    const values = formResult.values || {}
    const newTitle = String(values.title || '').trim()
    if (newTitle === '') {
      logWarn('smartDuplicateRegularNote', 'No title given, so stopping.')
      return
    }
    const chosenLabel = String(values.sourcePeriod || '')
    const chosen = periodChoices.find((choice) => choice.label === chosenLabel)
    const period = embedded || describeNextPeriod(sourceTitle, chosen ? chosen.value : '')
    if (!period) {
      logError('smartDuplicateRegularNote', 'Could not work out the source period. Stopping.')
      return
    }
    logDebug('smartDuplicateRegularNote', `period ${period.notePeriod} ${period.sourcePeriodStr} -> ${period.nextPeriodStr}, new title '${newTitle}'`)

    if (!period.titleAlreadyHadPeriod && period.datedSourceTitle !== sourceTitle) {
      logDebug('smartDuplicateRegularNote', `updating source title to '${period.datedSourceTitle}'`)
      renameNoteTitle(sourceNote, period.datedSourceTitle)
    }

    const sourceAttrs = getFrontmatterAttributes(sourceNote)
    const triggerKey = attributeKey(sourceAttrs, 'triggers')
    const triggerValue = triggerKey ? String(sourceAttrs[triggerKey] ?? '') : ''

    const doneName = typeof config.doneSectionHeadingName === 'string' ? config.doneSectionHeadingName : 'Done'
    const endIndex = findEndOfActivePartOfNote(sourceNote, doneHeadingNames(doneName))
    if (typeof endIndex !== 'number' || Number.isNaN(endIndex)) {
      logError('smartDuplicateRegularNote', 'Could not find the end of the active part. Stopping.')
      return
    }
    const active = paragraphsInActivePart(sourceNote.paragraphs || [], endIndex).map(duplicateLineFromParagraph)
    const mode: CopyMode = values.copyMode === COPY_REOPEN ? 'reopen' : 'open'
    const linkNotes = values.linkNotes === true
    const built = buildDuplicateLines(active, mode, newTitle, period.datedSourceTitle, period.notePeriod, linkNotes)
    if (linkNotes) prependSequenceLinkOnNote(sourceNote, 'Next', newTitle)
    const reviewed = moment().format('YYYY-MM-DD')
    const dateInterval = period.notePeriod === 'quarter' ? '+1q' : '+1y'
    const content = applyProjectFrontmatter(built.rawLines, dateInterval, reviewed).join('\n')
    const currentFolder = getFolderFromFilename(sourceNote.filename)
    const newFilename = (await DataStore.newNoteWithContent(content, currentFolder)) ?? ''
    if (newFilename === '') {
      throw new Error('Could not create the new note')
    }
    logInfo('smartDuplicateRegularNote', `-> NEW note with filename: ${newFilename}`)

    // A new split is added to the right of the note already open, so the source stays on the left.
    const openInSplit = values.openSplit === true
    const opened = await Editor.openNoteByFilename(newFilename, false, 0, 0, openInSplit)
    if (!opened) {
      throw new Error(`Error trying to open new note with filename ${newFilename}`)
    }

    // null keeps the user's "strip all empty lines" setting. The checkbox keeps headings that have no content.
    await removeEmptyElements(newFilename, null, values.preserveHeadings === true)
    let dest: TNote = DataStore.noteByFilename(newFilename, 'Notes') ?? opened

    migrateProjectMetadataLineInNote(dest)
    dest = DataStore.noteByFilename(newFilename, 'Notes') ?? dest
    syncH1(dest, newTitle)

    const sortKey = sortKeyFromLabel(String(values.sortSections || ''))
    if (sortKey === 'priority') {
      await sortTasks(false, ['-priority', 'content'], false, false, true, true, dest)
    } else if (sortKey === 'date') {
      await sortTasks(false, ['due', 'content'], false, false, true, true, dest)
    }

    // TODO(later): Allow a different archive root folder, as in Reviews.
    if (values.archiveSource === true) {
      const archived = archiveNoteUsingFolder(sourceNote)
      logDebug('smartDuplicateRegularNote', `result of archiving '${displayTitle(sourceNote)}': ${String(archived)}`)
    }

    if (triggerKey !== '') {
      dest = DataStore.noteByFilename(newFilename, 'Notes') ?? dest
      updateFrontMatterVars(dest, { triggers: triggerValue }, false)
      logDebug('smartDuplicateRegularNote', `copied triggers onto '${displayTitle(dest)}'`)
    }
  } catch (err) {
    logError(pluginJson, `smartDuplicateRegularNote: ${JSP(err)}`)
  }
}
