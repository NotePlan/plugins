// @flow
//-----------------------------------------------------------------------------
// Jonathan Clark
// Last updated 2026-11-30 for v1.23.0 by @jgclark
//-----------------------------------------------------------------------------

import pluginJson from '../plugin.json'
import { getSettings, runHeavySyncWork } from './tidyHelpers'
import { JSP, logDebug, logError, logInfo, logTimer, logWarn } from '@helpers/dev'
import {
  getFolderListMinusExclusions,
  getProjectNotesInFolder,
} from '@helpers/folders'
import {
  createPrettyRunPluginLink,
  displayFolderAndTitle,
  getTagParamsFromString,
} from '@helpers/general'
import { stripFoldedHeadingEllipsis } from '@helpers/headings'
import { nowLocaleShortDateTime } from '@helpers/NPdateTime'
import { noteOpenInEditor } from '@helpers/NPEditor'
import { findEndOfActivePartOfNote } from '@helpers/paragraph'
import { showMessage } from '@helpers/userInput'

//----------------------------------------------------------------------------
// Constants

const OUTPUT_TITLE = 'Duplicate headings'
const FALLBACK_OUTPUT_FILENAME = 'Duplicate Headings.md'

//----------------------------------------------------------------------------
// Type definitions

export type HeadingPara = {
  type: string,
  headingLevel: number,
  content: string,
  lineIndex: number,
}

/**
 * Heading fields the scan reads. Inexact so a line can also carry `rawContent`.
 */
type HeadingFields = {
  type: string,
  headingLevel: number,
  content: string,
  lineIndex: number,
  ...
}

export type HeadingAncestor = {
  level: number,
  text: string,
}

export type DuplicateHeadingGroup = {
  level: number,
  text: string,
  ancestors: Array<HeadingAncestor>,
  lineIndexes: Array<number>,
}

export type NoteLine = {
  ...HeadingPara,
  rawContent: string,
}

type noteDuplicateHeadings = {
  note: TNote,
  groups: Array<DuplicateHeadingGroup>,
}

//----------------------------------------------------------------------------
// Pure checks (no NotePlan API)

/**
 * Heading text on one line, wrapped in double quotes for a results bullet.
 * A trailing folded ellipsis is removed before quoting.
 * @param {string} text
 * @returns {string}
 */
function headingLabel(text: string): string {
  const oneLine = text.replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim()
  const visible = stripFoldedHeadingEllipsis(oneLine).replace(/"/g, '\\"')
  return `"${visible}"`
}

/**
 * Parent bullet for a duplicate heading group, such as `H3 "Misc"` or `H3 "Misc" under H2 "Tasks"`.
 * @param {DuplicateHeadingGroup} group
 * @returns {string}
 */
export function formatDuplicateHeadingBullet(group: DuplicateHeadingGroup): string {
  const parent = group.ancestors.length === 0
    ? ''
    : ` under ${group.ancestors.map((item) => `H${String(item.level)} ${headingLabel(item.text)}`).join(' / ')}`
  return `H${String(group.level)} ${headingLabel(group.text)}${parent}`
}

/**
 * One occurrence line under a duplicate heading bullet.
 * Line numbers are 1-based. `openLink` and `combineLink` are the markdown pseudo-buttons.
 * @param {number} lineNumber
 * @param {string} openLink
 * @param {string} combineLink
 * @returns {string}
 */
export function formatDuplicateHeadingOccurrence(lineNumber: number, openLink: string, combineLink: string): string {
  return `Line ${String(lineNumber)}: ${openLink} ${combineLink}`
}

/**
 * Summary phrase for the top of the results note, without the timestamp.
 * @param {number} noteCount
 * @param {number} groupCount
 * @returns {string}
 */
export function duplicateHeadingSummary(noteCount: number, groupCount: number): string {
  const headingWord = groupCount === 1 ? 'duplicate heading' : 'duplicate headings'
  const noteWord = noteCount === 1 ? 'note' : 'notes'
  return `${String(groupCount)} ${headingWord} in ${String(noteCount)} ${noteWord}`
}

/**
 * Headings that repeat inside one parent section.
 * A match is two or more `title` paragraphs with the same level and the same trimmed text,
 * under the same parent heading (the same paragraph, not merely the same heading text).
 * Two `### Today` lines under two different `## Tasks` sections are not a match.
 * Blank heading text is skipped. Comparison is case-sensitive.
 * Headings after `endLineIndex` are ignored. Pass the line from `findEndOfActivePartOfNote`, which stops before `## Done` or `## Cancelled`.
 * @param {Array<HeadingFields>} paragraphs
 * @param {number} endLineIndex - last line to include; omit to include every line
 * @returns {Array<DuplicateHeadingGroup>}
 */
export function duplicateHeadingGroups(paragraphs: $ReadOnlyArray<HeadingFields>, endLineIndex: ?number): Array<DuplicateHeadingGroup> {
  const stack: Array<HeadingFields> = []
  const groups: Map<string, DuplicateHeadingGroup> = new Map()
  const order: Array<string> = []

  for (const para of paragraphs) {
    if (endLineIndex != null && para.lineIndex > endLineIndex) continue
    if (para.type !== 'title') continue
    const level = para.headingLevel
    if (typeof level !== 'number' || level < 1) continue
    const text = (para.content ?? '').trim()
    if (text === '') continue

    while (stack.length > 0 && stack[stack.length - 1].headingLevel >= level) {
      stack.pop()
    }
    const ancestorIds = stack.map((item) => item.lineIndex)
    const key = JSON.stringify([ancestorIds, level, text])
    const existing = groups.get(key)
    if (existing) {
      existing.lineIndexes.push(para.lineIndex)
    } else {
      const ancestors: Array<HeadingAncestor> = stack.map((item) => ({
        level: item.headingLevel,
        text: (item.content ?? '').trim(),
      }))
      groups.set(key, { level, text, ancestors, lineIndexes: [para.lineIndex] })
      order.push(key)
    }
    stack.push(para)
  }

  const output: Array<DuplicateHeadingGroup> = []
  for (const key of order) {
    const group = groups.get(key)
    if (group && group.lineIndexes.length >= 2) output.push(group)
  }
  return output
}

/**
 * Index of the first paragraph after this heading's section.
 * The section runs until the next heading at the same or a higher level, or the end of the note.
 * @param {$ReadOnlyArray<NoteLine>} lines
 * @param {number} startIdx
 * @returns {number}
 */
function sectionEndIndex(lines: $ReadOnlyArray<NoteLine>, startIdx: number): number {
  const level = lines[startIdx].headingLevel
  for (let i = startIdx + 1; i < lines.length; i++) {
    const line = lines[i]
    if (line.type === 'title' && line.headingLevel <= level) return i
  }
  return lines.length
}

/**
 * Fold every other copy of the keeper's duplicate heading into the keeper section.
 * Other copies' heading lines are dropped. Their body lines, including nested headings, are appended to the keeper section in document order.
 * Returns null when `keeperLineIndex` is not part of a duplicate group.
 * @param {$ReadOnlyArray<NoteLine>} lines
 * @param {number} keeperLineIndex
 * @param {number} endLineIndex - last active line; copies after it are left in place
 * @returns {Array<NoteLine> | null}
 */
export function combineDuplicateHeadingLines(lines: $ReadOnlyArray<NoteLine>, keeperLineIndex: number, endLineIndex: ?number): Array<NoteLine> | null {
  const group = duplicateHeadingGroups(lines, endLineIndex).find((item) => item.lineIndexes.includes(keeperLineIndex))
  if (!group) return null

  const indexByLine: Map<number, number> = new Map()
  for (let i = 0; i < lines.length; i++) indexByLine.set(lines[i].lineIndex, i)
  const keeperIdx = indexByLine.get(keeperLineIndex)
  if (keeperIdx == null) return null

  const keeperEnd = sectionEndIndex(lines, keeperIdx)
  const moved: Array<NoteLine> = []
  const removed: Set<number> = new Set()
  for (const lineIndex of group.lineIndexes) {
    if (lineIndex === keeperLineIndex) continue
    const start = indexByLine.get(lineIndex)
    if (start == null) continue
    const end = sectionEndIndex(lines, start)
    for (let i = start; i < end; i++) removed.add(i)
    for (let i = start + 1; i < end; i++) moved.push(lines[i])
  }

  const result: Array<NoteLine> = []
  let inserted = false
  for (let i = 0; i < lines.length; i++) {
    if (i === keeperEnd) {
      result.push(...moved)
      inserted = true
    }
    if (!removed.has(i)) result.push(lines[i])
  }
  if (!inserted) result.push(...moved)
  return result
}

/**
 * Heading fields the check reads, copied off a note's paragraphs.
 * @param {TNote} note
 * @returns {Array<HeadingPara>}
 */
function headingParasFromNote(note: TNote): Array<HeadingPara> {
  const paragraphs = note.paragraphs || []
  const out: Array<HeadingPara> = []
  for (const para of paragraphs) {
    out.push({
      type: para.type,
      headingLevel: para.headingLevel,
      content: para.content ?? '',
      lineIndex: para.lineIndex,
    })
  }
  return out
}

/**
 * Full lines of a note, including raw markdown, for a combine.
 * @param {TNote} note
 * @returns {Array<NoteLine>}
 */
function noteLinesFromNote(note: TNote): Array<NoteLine> {
  const paragraphs = note.paragraphs || []
  const out: Array<NoteLine> = []
  for (const para of paragraphs) {
    out.push({
      type: para.type,
      headingLevel: para.headingLevel,
      content: para.content ?? '',
      lineIndex: para.lineIndex,
      rawContent: para.rawContent ?? para.content ?? '',
    })
  }
  return out
}

/**
 * The open Editor for this filename, when there is one.
 * Writing the Editor keeps an open buffer from saving the old text back over the file.
 * @param {string} filename
 * @returns {?any}
 */
function openEditorForFilename(filename: string): ?any {
  const editors = NotePlan?.editors ?? []
  for (const editor of editors) {
    if (editor?.filename === filename) return editor
  }
  return null
}

//----------------------------------------------------------------------------

/**
 * Scan project notes for duplicate headings.
 * Ignores folders in `foldersToExclude`, plus Trash, and any filenames in `filenamesToSkip`.
 * Synchronous. Safe for runOnAsyncThread (read-only; showLoading allowed).
 * @param {Array<string>} foldersToExclude
 * @param {Array<string>} filenamesToSkip
 * @param {boolean} showProgress - when true, update CommandBar.showLoading during the scan
 * @returns {Array<noteDuplicateHeadings>}
 */
function findDuplicateHeadings(foldersToExclude: Array<string> = [], filenamesToSkip: Array<string> = [], showProgress: boolean = false): Array<noteDuplicateHeadings> {
  try {
    logDebug(pluginJson, `findDuplicateHeadings() starting`)

    const relevantFolderList = getFolderListMinusExclusions(foldersToExclude, false, false)
    const folderCount = relevantFolderList.length
    logDebug('findDuplicateHeadings', `- Found ${String(folderCount)} folders to check`)
    let notes: Array<TNote> = []
    for (let f = 0; f < folderCount; f++) {
      if (showProgress && f % 5 === 0) {
        CommandBar.showLoading(true, `Looking for duplicate headings (folder ${String(f + 1)} of ${String(folderCount)})...`, (f / folderCount) * 0.3)
      }
      notes = notes.concat(getProjectNotesInFolder(relevantFolderList[f]))
    }

    const output: Array<noteDuplicateHeadings> = []
    const total = notes.length
    for (let i = 0; i < total; i++) {
      if (showProgress && i % 25 === 0) {
        CommandBar.showLoading(true, `Looking for duplicate headings in note ${String(i)} of ${String(total)}...`, 0.3 + (i / total) * 0.7)
      }
      if (i > 0 && i % 250 === 0) {
        logDebug('findDuplicateHeadings', `- checked ${String(i)}/${String(total)} notes, found ${String(output.length)} with duplicate headings so far`)
      }
      const note = notes[i]
      if (filenamesToSkip.includes(note.filename)) continue
      const groups = duplicateHeadingGroups(headingParasFromNote(note), findEndOfActivePartOfNote(note))
      if (groups.length > 0) {
        output.push({ note, groups })
      }
    }
    output.sort((a, b) => (a.note.filename || '').localeCompare(b.note.filename || ''))
    logDebug('findDuplicateHeadings', `- finished: ${String(output.length)} notes with duplicate headings from ${String(total)} notes`)
    return output
  } catch (err) {
    logError(pluginJson, 'findDuplicateHeadings() ' + JSP(err))
    return []
  }
}

/**
 * Write frontmatter on the results note so its title matches the H1, and stamp the check time.
 * @param {TNote} note
 * @param {string} checkedAt
 */
function stampResultsNote(note: TNote, checkedAt: string): void {
  const fm = note.frontmatterAttributes || {}
  fm.title = OUTPUT_TITLE
  fm.icon = 'heading'
  fm['icon-color'] = 'orange-500'
  fm.updated = checkedAt
  note.frontmatterAttributes = fm
}

/**
 * Command to list notes that repeat a heading inside one section (replacing any earlier results note).
 * @param {string?} params
 */
export async function listDuplicateHeadings(params: string = ''): Promise<void> {
  let runSilently: boolean = false
  try {
    logDebug(pluginJson, `listDuplicateHeadings: Starting with params '${params}'`)
    const config = await getSettings()
    const outputFilename = config.duplicateHeadingsNoteFilename ?? FALLBACK_OUTPUT_FILENAME
    runSilently = await getTagParamsFromString(params ?? '', 'runSilently', false)
    logDebug('listDuplicateHeadings', `runSilently = ${String(runSilently)}`)

    if (!runSilently) {
      CommandBar.showLoading(true, `Looking for duplicate headings`)
    }
    const startTime = new Date()
    let holder: ?Array<noteDuplicateHeadings> = null
    /**
     * Synchronous heading scan. Safe for runOnAsyncThread (read-only; showLoading allowed).
     * @returns {true}
     */
    const syncFindDuplicateHeadings = (): true => {
      holder = findDuplicateHeadings(config.listFoldersToExclude, [outputFilename], !runSilently)
      return true
    }
    await runHeavySyncWork('listDuplicateHeadings', syncFindDuplicateHeadings)
    if (holder == null) {
      logWarn('listDuplicateHeadings', `async scan result missing; scanning on main thread`)
      syncFindDuplicateHeadings()
    }
    const found: Array<noteDuplicateHeadings> = holder ?? []
    if (!runSilently) {
      CommandBar.showLoading(false)
    }

    const groupCount = found.reduce((sum, row) => sum + row.groups.length, 0)
    if (groupCount === 0) {
      logTimer('listDuplicateHeadings', startTime, `No duplicate headings found`)
      if (!runSilently) {
        await showMessage(`No duplicate headings found! 🥳`)
      }
      const res = DataStore.moveNote(outputFilename, '@Trash')
      if (res) {
        logInfo('listDuplicateHeadings', `Moved existing duplicate-headings note '${outputFilename}' to @Trash.`)
      }
      return
    }
    logTimer('listDuplicateHeadings', startTime, `Found ${duplicateHeadingSummary(found.length, groupCount)}`)

    const checkedAt = nowLocaleShortDateTime()
    const xCallbackRefreshButton = createPrettyRunPluginLink('🔄 Click to refresh', 'np.Tidy', 'List duplicate headings', [])
    const outputArray = [
      `# ${OUTPUT_TITLE}`,
      `Found ${duplicateHeadingSummary(found.length, groupCount)} at ${checkedAt}. ${xCallbackRefreshButton}`,
      '',
    ]
    for (const row of found) {
      const n = row.note
      const where = displayFolderAndTitle(n, false)
      outputArray.push(`## ${where}`)
      for (const group of row.groups) {
        outputArray.push(`- ${formatDuplicateHeadingBullet(group)}`)
        for (const lineIndex of group.lineIndexes) {
          const openLink = createPrettyRunPluginLink('Open', 'np.Tidy', 'openDuplicateHeading', [n.filename, String(lineIndex)])
          const combineLink = createPrettyRunPluginLink('Combine here', 'np.Tidy', 'combineDuplicateHeading', [n.filename, String(lineIndex)])
          outputArray.push(`\t- ${formatDuplicateHeadingOccurrence(lineIndex + 1, openLink, combineLink)}`)
        }
      }
      outputArray.push('')
    }

    const outputText = outputArray.join('\n')
    let noteToUse: ?TNote
    if (!noteOpenInEditor(outputFilename)) {
      noteToUse = await Editor.openNoteByFilename(outputFilename, false, 0, 0, true, true, outputText)
    } else {
      noteToUse = DataStore.projectNoteByFilename(outputFilename)
      if (noteToUse) noteToUse.content = outputText
    }
    if (!noteToUse) {
      throw new Error(`Couldn't find note '${outputFilename}' to write to`)
    }
    stampResultsNote(noteToUse, checkedAt)
  } catch (err) {
    if (!runSilently) {
      try {
        CommandBar.showLoading(false)
      } catch (_) {
        // ignore cleanup failures
      }
    }
    logError('listDuplicateHeadings', JSP(err))
  }
}

/**
 * x-callback: open the note in a split with the cursor on this heading line.
 * @param {string} filename
 * @param {string} lineIndexArg - 0-based paragraph lineIndex
 */
export async function openDuplicateHeading(filename: string = '', lineIndexArg: string = ''): Promise<void> {
  try {
    const lineIndex = Number(lineIndexArg)
    logDebug('openDuplicateHeading', `filename='${filename}' lineIndex=${String(lineIndex)}`)
    const note = DataStore.projectNoteByFilename(filename)
    if (!note || !Number.isInteger(lineIndex)) {
      await showMessage(`Couldn't find that heading. I will re-run the command.`)
      await listDuplicateHeadings('')
      return
    }
    const para = (note.paragraphs || []).find((item) => item.lineIndex === lineIndex)
    const highlightStart = para && para.contentRange ? para.contentRange.start : 0
    await Editor.openNoteByFilename(filename, false, highlightStart, highlightStart, true, false)
  } catch (err) {
    logError('openDuplicateHeading', JSP(err))
  }
}

/**
 * x-callback: keep the heading at this line, append the other copies' sections under it, and delete those copies.
 * Leaves the results note as it is.
 * @param {string} filename
 * @param {string} lineIndexArg - 0-based paragraph lineIndex of the copy to keep
 */
export async function combineDuplicateHeading(filename: string = '', lineIndexArg: string = ''): Promise<void> {
  try {
    CommandBar.showLoading(true, 'Combining duplicate headings')
    const lineIndex = Number(lineIndexArg)
    logDebug('combineDuplicateHeading', `filename='${filename}' lineIndex=${String(lineIndex)}`)
    const note = DataStore.projectNoteByFilename(filename)
    if (!note || !Number.isInteger(lineIndex)) {
      CommandBar.showLoading(false)
      await showMessage(`Couldn't find that heading.`)
      return
    }
    const combined = combineDuplicateHeadingLines(noteLinesFromNote(note), lineIndex, findEndOfActivePartOfNote(note))
    if (combined == null) {
      CommandBar.showLoading(false)
      await showMessage(`That heading is no longer a duplicate.`)
      return
    }
    const original = note.content ?? ''
    const joined = combined.map((line) => line.rawContent).join('\n')
    const updated = original.endsWith('\n') ? `${joined}\n` : joined
    const editor = openEditorForFilename(filename)
    if (editor) editor.content = updated
    else note.content = updated
    CommandBar.showLoading(false)
  } catch (err) {
    CommandBar.showLoading(false)
    logError('combineDuplicateHeading', JSP(err))
  }
}
