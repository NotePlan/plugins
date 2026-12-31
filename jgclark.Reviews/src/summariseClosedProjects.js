// @flow
//-----------------------------------------------------------------------------
// "Summarise closed projects" command: list the projects completed or cancelled in a quarter or year.
// by @jgclark with Claude
// Last updated 2026-12-31 for v2.4.0.b6 by @jgclark with Claude
//-----------------------------------------------------------------------------

import moment from 'moment'
import { getEffectiveFoldersToIgnore } from './allProjectsListHelpers'
import { Project } from './projectClass'
import { formatDurationString, projectConstructorPrefsFromReviewConfig, type ProjectConstructorPrefs } from './projectClassHelpers'
import { buildProjectLineForStyle } from './projectsHTMLGenerator'
import { getMatchingProjectTypeTagsOnNote } from './reviewHelpers'
import { getReviewSettings, type ReviewConfig } from './reviewSettings'
import { stringListOrArrayToArray } from '@helpers/dataManipulation'
import { logDebug, logError, logInfo, timer } from '@helpers/dev'
import { getFolderDisplayName, getFolderFromFilename } from '@helpers/folders'
import { displayTitle } from '@helpers/general'
import { getOpenEditorFromFilename } from '@helpers/NPEditor'
import { isNoteAlreadyUnderArchiveRoot } from '@helpers/NPnote'
import { runSyncWorkOnAsyncThread } from '@helpers/NPThreads'
import { usersVersionHas } from '@helpers/NPVersions'
import { getFilenameWithoutTeamspaceID } from '@helpers/teamspace'
import { showMessage } from '@helpers/userInput'

//-----------------------------------------------------------------------------
// Types & Constants

const COMMAND_TITLE = 'Summarise closed projects'
const BUILT_IN_ARCHIVE_FOLDER = '@Archive'

const DESTINATION_PERIOD_NOTE = 'Quarterly/yearly note for that period'
const DESTINATION_CURRENT_NOTE = 'Current note'
const DESTINATION_CLIPBOARD = 'Copy to clipboard'

const ORDER_FOLDER = 'Folder'
const ORDER_TIME = 'Date completed/cancelled'

const RE_QUARTER_HEADING = /^Closed (\d+ )?in Q[1-4]$/ // count is optional, as earlier versions didn't write it
const RE_HEADING_STARTS_WITH_VERB = /^(Finished|Closed|Completed|Ended)\b/i
const RE_HEADING_LINE = /^(#{1,5})\s+(.*)$/
const RE_LINE_ENDING = /\t\([^()]*\)$/ // e.g. '\t(after 3m)'

export type SummaryPeriod = {
  label: string, // shown in the form
  unit: 'quarter' | 'year',
  dateString: string, // NotePlan calendar date string, e.g. '2026-Q4' or '2026'
  startDate: string, // ISO date, inclusive
  endDate: string, // ISO date, inclusive
}

type NoteToCheck = {
  note: TNote,
  filename: string,
  currentFolder: string,
  originalFolder: string, // before archiving, or '' if that isn't known
}

export type FolderFilters = {
  foldersToInclude: Array<string>,
  foldersToIgnore: Array<string>,
}

export type SummaryOrder = 'folder' | 'time'

export type ClosedProject = {
  project: Project,
  finishedDate: string, // ISO date
  folder: string, // folder before archiving, or '' if that isn't known
}

//-----------------------------------------------------------------------------
// Helpers

/**
 * The current and just-finished quarters and years.
 * @tests in jest file
 * @param {moment} now
 * @returns {Array<SummaryPeriod>}
 */
export function getSummaryPeriods(now: moment = moment()): Array<SummaryPeriod> {
  const makePeriod = (name: string, unit: 'quarter' | 'year', dateInPeriod: moment): SummaryPeriod => {
    const dateString = dateInPeriod.format(unit === 'quarter' ? 'YYYY-[Q]Q' : 'YYYY')
    return {
      label: `${name} (${dateString})`,
      unit,
      dateString,
      startDate: dateInPeriod.clone().startOf(unit).format('YYYY-MM-DD'),
      endDate: dateInPeriod.clone().endOf(unit).format('YYYY-MM-DD'),
    }
  }
  return [
    makePeriod('This quarter', 'quarter', now),
    makePeriod('Last quarter', 'quarter', now.clone().subtract(1, 'quarter')),
    makePeriod('This year', 'year', now),
    makePeriod('Last year', 'year', now.clone().subtract(1, 'year')),
  ]
}

/**
 * Pick the period the user is most likely to want at this time of year:
 * this year in Nov-Dec, last year in Jan, last quarter in the first month of the other quarters, otherwise this quarter.
 * @tests in jest file
 * @param {moment} now
 * @returns {SummaryPeriod}
 */
export function getDefaultSummaryPeriod(now: moment = moment()): SummaryPeriod {
  const [thisQuarter, lastQuarter, thisYear, lastYear] = getSummaryPeriods(now)
  const month = now.month() + 1 // moment months start at 0
  if (month >= 11) return thisYear
  if (month === 1) return lastYear
  if ([4, 7, 10].includes(month)) return lastQuarter
  return thisQuarter
}

/**
 * Get the filename a note had before it was archived, by removing the archive folder from the front.
 * A Space has its own archive folder, which comes after the Space's ID in the filename. The ID is kept.
 * folderKnown is false when the note is directly in the archive folder, as then its original folder isn't recorded.
 * @tests in jest file
 * @param {string} filename
 * @param {string} archiveFolder - from settings. The built-in '@Archive' is always checked as well.
 * @returns {{ filename: string, folderKnown: boolean }}
 */
export function getPreArchiveFilename(filename: string, archiveFolder: string): { filename: string, folderKnown: boolean } {
  const roots = [archiveFolder ?? '', BUILT_IN_ARCHIVE_FOLDER].map((f) => f.trim().replace(/\/+$/, '')).filter((f) => f !== '')
  const pathInSpace = getFilenameWithoutTeamspaceID(filename) // unchanged for private notes
  const spacePrefix = filename.slice(0, filename.length - pathInSpace.length)
  const root = roots.find((r) => isNoteAlreadyUnderArchiveRoot(pathInSpace, r))
  if (root == null) return { filename, folderKnown: true }
  const remainder = pathInSpace.slice(root.length).replace(/^\/+/, '')
  return { filename: `${spacePrefix}${remainder}`, folderKnown: remainder.includes('/') }
}

/**
 * Is this (pre-archive) filename covered by the include and exclude folder lists? (@Templates and @Trash are always excluded.)
 * Uses the same rules as the project list: matches anywhere in the folder path, ignoring case; excludes win over includes;
 * and root folder notes are covered unless '/' is excluded. Works on the path alone, as the original folder may no longer exist.
 * @tests in jest file
 * @param {string} filename
 * @param {FolderFilters} filters
 * @returns {boolean}
 */
export function isFilenameInFolderFilters(filename: string, filters: FolderFilters): boolean {
  const folder = getFolderFromFilename(filename)
  const ignores = getEffectiveFoldersToIgnore(filters.foldersToIgnore)
  if (folder === '/') return !ignores.includes('/')
  const includes = filters.foldersToInclude.filter((f) => f !== '')
  const folderToMatch = `${folder}/`.toLowerCase()
  const matchesAny = (folders: Array<string>): boolean => folders.some((f) => f !== '/' && folderToMatch.includes(f.toLowerCase()))
  return (includes.length === 0 || matchesAny(includes)) && !matchesAny(ignores)
}

/**
 * Get 'Folders to Include' and 'Folders to Exclude' as saved in this plugin's settings.
 * getReviewSettings() can't be used for this, as it replaces them with those from the current Perspective.
 * @returns {Promise<FolderFilters>}
 */
async function getFolderFiltersFromSettings(): Promise<FolderFilters> {
  const rawSettings: ?{ [string]: any } = await DataStore.loadJSON('../jgclark.Reviews/settings.json')
  if (rawSettings == null) throw new Error(`Can't read the folder lists from the plugin settings`)
  return {
    foldersToInclude: stringListOrArrayToArray(rawSettings.foldersToInclude ?? [], ','),
    foldersToIgnore: stringListOrArrayToArray(rawSettings.foldersToIgnore ?? [], ','),
  }
}

/**
 * Sort by original folder (then date), or by date completed/cancelled (then folder). Title is the final tie-breaker.
 * @tests in jest file
 * @param {Array<ClosedProject>} closedProjects
 * @param {SummaryOrder} order
 * @returns {Array<ClosedProject>} new sorted array
 */
export function sortClosedProjects(closedProjects: Array<ClosedProject>, order: SummaryOrder): Array<ClosedProject> {
  const folderSortKey = (cp: ClosedProject): string => (cp.folder === '' ? '' : getFolderDisplayName(cp.folder, false))
  const byFolder = (a: ClosedProject, b: ClosedProject): number => folderSortKey(a).localeCompare(folderSortKey(b))
  const byDate = (a: ClosedProject, b: ClosedProject): number => a.finishedDate.localeCompare(b.finishedDate)
  const byTitle = (a: ClosedProject, b: ClosedProject): number => a.project.title.localeCompare(b.project.title)
  return closedProjects.slice().sort((a, b) =>
    order === 'folder'
      ? byFolder(a, b) || byDate(a, b) || byTitle(a, b)
      : byDate(a, b) || byFolder(a, b) || byTitle(a, b))
}

/**
 * Make the summary line for one closed project. Folder appears before the title, where it is known.
 * Always says how long the project took, or failing that the month it was closed.
 * @tests in jest file
 * @param {ClosedProject} closedProject
 * @param {ReviewConfig} config
 * @returns {string}
 */
export function makeClosedProjectLine(closedProject: ClosedProject, config: ReviewConfig): string {
  const { project, finishedDate, folder } = closedProject
  project.folder = folder
  project.isPaused = false // a closed project can still carry an old #paused tag
  // Work out e.g. 'after 3m'. If it can't be, or it was closed the day it started, the line gives the month closed instead.
  const duration = project.startDate && project.startDate < finishedDate ? formatDurationString(finishedDate, project.startDate) : ''
  project.completedDuration = duration
  project.cancelledDuration = duration
  return buildProjectLineForStyle(
    project,
    { ...config, showFolderName: folder !== '', displayDates: true }, // displayDates is meant for the project lists. Is a copy, as config may be frozen from loadJSON
    'list') // list = for summary note, without [x] etc.
}

/**
 * Make the main heading, e.g. 'Finished 12 Projects/Areas in 2026'.
 * The count goes after the first word of the user's heading if that's a word like 'Finished', otherwise at the start.
 * @tests in jest file
 * @param {string} baseHeading - from the 'Finished List Heading' setting
 * @param {string} count
 * @param {string} periodStr
 * @returns {string}
 */
export function makeSummaryHeading(baseHeading: string, count: string, periodStr: string): string {
  const base = baseHeading.trim()
  const baseWithCount = RE_HEADING_STARTS_WITH_VERB.test(base) ? base.replace(RE_HEADING_STARTS_WITH_VERB, (verb) => `${verb} ${count}`) : `${count} ${base}`
  return `${baseWithCount} in ${periodStr}`
}

/**
 * Remove the count from a heading, so that headings can be matched whatever their count, or if they have none.
 * The period isn't affected, as it is at the end.
 * @param {string} heading
 * @returns {string}
 */
function getHeadingWithoutCount(heading: string): string {
  return heading.trim().replace(/(^|\s)\d+\s/, '$1')
}

/**
 * Make the output lines for a sorted list of closed projects.
 * A year's list in time order also gets an H3 heading for each quarter in which something was closed, e.g. '### Closed 4 in Q3'.
 * @tests in jest file
 * @param {Array<ClosedProject>} sortedProjects
 * @param {ReviewConfig} config
 * @param {boolean} addQuarterHeadings
 * @returns {Array<string>}
 */
export function makeSummaryLines(sortedProjects: Array<ClosedProject>, config: ReviewConfig, addQuarterHeadings: boolean): Array<string> {
  const lines: Array<string> = []
  const getQuarter = (c: ClosedProject): string => moment(c.finishedDate, 'YYYY-MM-DD').format('[Q]Q')
  let lastQuarter = ''
  for (const closedProject of sortedProjects) {
    const quarter = getQuarter(closedProject)
    if (addQuarterHeadings && quarter !== lastQuarter) {
      const count = sortedProjects.filter((c) => getQuarter(c) === quarter).length
      lines.push(`### Closed ${String(count)} in ${quarter}`)
      lastQuarter = quarter
    }
    lines.push(makeClosedProjectLine(closedProject, config))
  }
  return lines
}

/**
 * Get the note's content with these lines added to the end of the section with this heading.
 * If the section isn't there, returns null. The count in the existing heading is ignored when finding it, and is updated.
 * So that running the command again doesn't duplicate anything, leaves out from the section any lines for the same projects
 * (even if the part in brackets at the end differs), and any quarter headings that then have nothing left under them.
 * Anything the user has added is kept.
 * @tests in jest file
 * @param {string} content
 * @param {Array<string>} lines
 * @param {string} heading
 * @returns {?string}
 */
export function updateSectionInContent(content: string, lines: Array<string>, heading: string): ?string {
  const noteLines = content.split('\n')
  const getHeading = (line: string): ?{ level: number, text: string } => {
    const match = line.match(RE_HEADING_LINE)
    return match ? { level: match[1].length, text: match[2].trim() } : null
  }
  const headingIndex = noteLines.findIndex((l) => getHeadingWithoutCount(getHeading(l)?.text ?? '') === getHeadingWithoutCount(heading))
  if (headingIndex < 0) return null
  const headingLevel = getHeading(noteLines[headingIndex])?.level ?? 2
  const nextIndex = noteLines.findIndex((l, i) => i > headingIndex && (getHeading(l)?.level ?? Infinity) <= headingLevel)
  const endIndex = nextIndex < 0 ? noteLines.length : nextIndex

  const newLines = new Set(lines.map((l) => l.trim().replace(RE_LINE_ENDING, '')))
  const keptLines: Array<string> = []
  let quarterHeadingIndex = -1 // where in keptLines there's a quarter heading with nothing to keep found under it so far
  const dropEmptyQuarterHeading = () => {
    if (quarterHeadingIndex >= 0) keptLines.splice(quarterHeadingIndex, 1)
    quarterHeadingIndex = -1
  }
  for (const line of noteLines.slice(headingIndex + 1, endIndex)) {
    const lineHeading = getHeading(line)
    if (lineHeading) {
      dropEmptyQuarterHeading()
      if (lineHeading.level === 3 && RE_QUARTER_HEADING.test(lineHeading.text)) quarterHeadingIndex = keptLines.length
    } else if (newLines.has(line.trim().replace(RE_LINE_ENDING, ''))) {
      continue
    } else if (line.trim() !== '') {
      quarterHeadingIndex = -1
    }
    keptLines.push(line)
  }
  dropEmptyQuarterHeading()

  // Add the new lines before any blank lines at the end of the section
  let insertIndex = keptLines.length
  while (insertIndex > 0 && keptLines[insertIndex - 1].trim() === '') insertIndex--
  return [
    ...noteLines.slice(0, headingIndex),
    `${'#'.repeat(headingLevel)} ${heading}`,
    ...keptLines.slice(0, insertIndex),
    ...lines,
    ...keptLines.slice(insertIndex),
    ...noteLines.slice(endIndex),
  ].join('\n')
}

/**
 * Add lines to the end of the section with this heading, creating the heading if needed.
 * An existing section is changed in a single write of the whole note. Doing it with removeParagraphs(), updateParagraph() and
 * insertParagraphAfterParagraph() isn't safe in an open Editor: after the first change, NotePlan can use out-of-date positions
 * for the next, which garbled the heading and lost the list.
 * @tests in jest file
 * @param {TNote} note - not an Editor, as Editor.content leaves out the frontmatter
 * @param {Array<string>} lines
 * @param {string} heading
 * @returns {void}
 */
export function writeLinesUnderHeading(note: TNote, lines: Array<string>, heading: string): void {
  const newContent = updateSectionInContent(note.content ?? '', lines, heading)
  if (newContent != null) {
    note.content = newContent
    return
  }
  note.addParagraphBelowHeadingTitle(
    lines.join('\n'),
    'text', // bullet character gets included in the passed in string
    heading,
    true, // append
    true // do create heading if not found already
  )
}

/**
 * Get the note to write to. If it's open in an Editor, first saves any changes there that aren't in the note yet, so they aren't lost.
 * @param {TNote} note
 * @returns {Promise<TNote>}
 */
async function getSavedNote(note: TNote): Promise<TNote> {
  const editor = getOpenEditorFromFilename(note.filename)
  if (!editor || !editor.note) return note
  // Editor.content leaves out any frontmatter, so compare the end
  const isSaved = (): boolean => (editor.note?.content ?? '').endsWith(editor.content ?? '')
  if (!isSaved()) {
    logDebug('getSavedNote', `Saving open Editor for '${note.filename}'`)
    await editor.save()
    if (!isSaved()) throw new Error(`'${displayTitle(note)}' has changes that couldn't be saved first, so it hasn't been changed. Please try again.`)
  }
  return editor.note ?? note
}

/**
 * Quick check for whether a note might be a project closed in the period, without reading its paragraphs or making a Project.
 * Looks for a date in the period in the completed/cancelled frontmatter fields, or in old-style mentions, either in the
 * combined project field or in NotePlan's cached list of the note's mentions.
 * Can say yes to notes that turn out not to match, so a Project still needs to be made to be sure.
 * @tests in jest file
 * @param {TNote} note
 * @param {SummaryPeriod} period
 * @param {ProjectConstructorPrefs} prefs
 * @returns {boolean}
 */
export function mightBeClosedInPeriod(note: TNote, period: SummaryPeriod, prefs: ProjectConstructorPrefs): boolean {
  const names = [prefs.completedMentionStr, prefs.cancelledMentionStr].map(bareDateName)
  const isInPeriod = (d: string): boolean => d >= period.startDate && d <= period.endDate
  return getNamedDates(note, names, prefs.projectMetadataFrontmatterKey).some(isInPeriod)
}

/**
 * Get the name of a date from its setting, without any leading '@', as older versions of the settings had it and newer ones don't.
 * @param {string} settingValue
 * @returns {string}
 */
function bareDateName(settingValue: string): string {
  return settingValue.replace(/^[@#]/, '').toLowerCase()
}

/**
 * Get all ISO dates a note has for any of the given names, without reading its paragraphs. In order, looks at:
 * 1. frontmatter fields (e.g. 'start: 2026-01-31')
 * 2. old-style mentions in the combined project field (e.g. 'project: #project @start(2026-01-31)')
 * 3. NotePlan's cached list of the note's mentions, for old-style metadata lines.
 * @tests in jest file
 * @param {TNote} note
 * @param {Array<string>} names - in order of preference, in lower case and without '@'
 * @param {string} combinedKey - name of the combined project field
 * @returns {Array<string>}
 */
export function getNamedDates(note: TNote, names: Array<string>, combinedKey: string): Array<string> {
  const attributes: { +[string]: mixed } = note.frontmatterAttributes ?? {} // read once, as each read is a call to NotePlan
  const fields: Map<string, string> = new Map(Object.keys(attributes).map((key) => [key.toLowerCase(), String(attributes[key] ?? '')]))
  const embeddedMentions = (fields.get(combinedKey.toLowerCase()) ?? '').match(/@[\w\-.]+\([^)]*\)/g) ?? []
  const allMentions = [...embeddedMentions, ...(note.mentions ?? [])].map((m) => m.toLowerCase())
  const texts = [
    ...names.map((name) => fields.get(name) ?? ''),
    ...names.flatMap((name) => allMentions.filter((m) => m.startsWith(`@${name}(`))),
  ]
  return texts.map((text) => (text.match(/\d{4}-\d{2}-\d{2}/) ?? [''])[0]).filter((d) => d !== '')
}

/**
 * Fill in any start, completed or cancelled date that the Project constructor didn't find.
 * It only looks for the names currently in the settings, but the default start name has changed from 'start' to 'started',
 * and it doesn't find old-style mentions (e.g. '@completed(...)') if the setting doesn't include the '@'.
 * @tests in jest file
 * @param {Project} project
 * @param {TNote} note
 * @param {ProjectConstructorPrefs} prefs
 * @returns {void}
 */
export function fillInMissingDates(project: Project, note: TNote, prefs: ProjectConstructorPrefs): void {
  const findDate = (names: Array<string>): ?string => getNamedDates(note, names, prefs.projectMetadataFrontmatterKey)[0]
  if (!project.startDate) project.startDate = findDate([bareDateName(prefs.startMentionStr), 'started', 'start'])
  if (!project.cancelledDate) project.cancelledDate = findDate([bareDateName(prefs.cancelledMentionStr)])
  if (!project.completedDate) project.completedDate = findDate([bareDateName(prefs.completedMentionStr)])
  project.isCancelled = Boolean(project.cancelledDate) // takes precedence if there are both
  project.isCompleted = !project.isCancelled && Boolean(project.completedDate)
}

/**
 * Find all projects completed or cancelled in the period, including those since archived.
 * Uses the 'Folders to Include' and 'Folders to Exclude' settings, whatever the current Perspective.
 * Reads the notes directly, as allProjectsList leaves out archived notes.
 * Does the cheapest checks first, as reading paragraphs and making Projects is slow.
 * @param {SummaryPeriod} period
 * @param {ReviewConfig} config
 * @returns {Promise<Array<ClosedProject>>}
 */
async function findClosedProjects(period: SummaryPeriod, config: ReviewConfig): Promise<Array<ClosedProject>> {
  const loadingMessage = `Finding projects closed in ${period.dateString}`
  const found: Map<string, ClosedProject> = new Map() // keyed by filename, so a re-run batch can't add duplicates

  CommandBar.showLoading(true, loadingMessage, 0)
  try {
    // Stage 1: select notes by folder, then by date changed
    const selectStartTime = new Date()
    const folderFilters = await getFolderFiltersFromSettings()
    const originalFolders: Map<string, ?string> = new Map() // current folder -> folder before archiving ('' if not known), or null if not wanted
    const getOriginalFolder = (filename: string, currentFolder: string): ?string => {
      if (!originalFolders.has(currentFolder)) {
        const original = getPreArchiveFilename(filename, config.archiveFolder)
        const originalFolder = original.folderKnown ? getFolderFromFilename(original.filename) : ''
        originalFolders.set(currentFolder, !original.folderKnown || isFilenameInFolderFilters(original.filename, folderFilters) ? originalFolder : null)
      }
      return originalFolders.get(currentFolder)
    }
    // Closing a project changes its note, so any note not changed since the period started can be skipped
    const periodStart = moment(period.startDate).toDate()
    const allNotes = DataStore.projectNotes
    const notesToCheck: Array<NoteToCheck> = []
    for (const note of allNotes) {
      const filename = note.filename
      const currentFolder = getFolderFromFilename(filename)
      const originalFolder = getOriginalFolder(filename, currentFolder)
      if (originalFolder == null) continue
      const changedDate = note.changedDate
      if (changedDate != null && changedDate < periodStart) continue
      notesToCheck.push({ note, filename, currentFolder, originalFolder })
    }
    notesToCheck.sort((a, b) => a.currentFolder.localeCompare(b.currentFolder)) // so progress dialog goes folder by folder
    logInfo('findClosedProjects', `${timer(selectStartTime)} to select ${String(notesToCheck.length)} of ${String(allNotes.length)} notes, by folder and changed since ${period.startDate}`)

    // Stage 2: quick check for closing dates, then make Projects only for those that pass
    const readStartTime = new Date()
    const ctorPrefs = projectConstructorPrefsFromReviewConfig(config)
    const projectTypeTags = config.projectTypeTags ?? []
    let numCandidates = 0
    let candidatesMs = 0
    await runSyncWorkOnAsyncThread(
      'findClosedProjects',
      (batch: Array<NoteToCheck>, startIndex: number) => {
        let lastFolder = ''
        for (let i = 0; i < batch.length; i++) {
          const { note, filename, currentFolder, originalFolder } = batch[i]
          if (currentFolder !== lastFolder) {
            // Note: showLoading is safe to call on the async thread
            CommandBar.showLoading(true, `${loadingMessage}\nreading folder '${getFolderDisplayName(currentFolder)}'`, (startIndex + i) / notesToCheck.length)
            lastFolder = currentFolder
          }
          if (!mightBeClosedInPeriod(note, period, ctorPrefs)) continue

          const candidateStartMs = Date.now()
          numCandidates++
          const tag = getMatchingProjectTypeTagsOnNote(note, projectTypeTags)[0]
          if (tag != null) {
            // checkEditor false: must not touch Editor on the async thread
            const project = new Project(note, tag, false, [], '', false, ctorPrefs)
            fillInMissingDates(project, note, ctorPrefs)
            const finishedDate = (project.isCancelled ? project.cancelledDate : project.completedDate) ?? ''
            if (finishedDate !== '' && finishedDate >= period.startDate && finishedDate <= period.endDate) {
              found.set(filename, { project, finishedDate, folder: originalFolder })
            }
          }
          candidatesMs += Date.now() - candidateStartMs
        }
      },
      { items: notesToCheck },
    )
    logInfo('findClosedProjects', `${timer(readStartTime)} to read ${String(notesToCheck.length)} notes, of which ${candidatesMs.toLocaleString()}ms was on ${String(numCandidates)} possible closed projects -> ${String(found.size)} found`)
  } finally {
    CommandBar.showLoading(false)
  }
  return Array.from(found.values())
}

//-----------------------------------------------------------------------------
// Command

/**
 * Write a list of the projects completed or cancelled in the current or just-finished quarter or year.
 * One form asks for the period, where to write the list, and its order.
 * @author @jgclark with Claude
 * @returns {Promise<void>}
 */
export async function summariseClosedProjects(): Promise<void> {
  try {
    if (!usersVersionHas('commandBarForms')) {
      await showMessage('This command needs NotePlan v3.21 or later (Command Bar forms). Please update NotePlan.', 'OK', COMMAND_TITLE)
      logInfo('summariseClosedProjects', `NotePlan version does not support Command Bar forms.`)
      return
    }
    const config: ?ReviewConfig = await getReviewSettings()
    if (!config) {
      logError('summariseClosedProjects', 'Error getting review settings.')
      return
    }

    // Get this before showing the form, so we write to the note the user was in when they ran the command
    const currentNote: ?TNote = Editor?.note
    const currentNoteChoice = currentNote ? `${DESTINATION_CURRENT_NOTE} (${displayTitle(currentNote)})` : ''
    const periods = getSummaryPeriods()

    const formResult = await CommandBar.showForm({
      title: COMMAND_TITLE,
      submitText: 'Summarise',
      fields: [
        { type: 'string', key: 'period', title: 'Projects closed in', choices: periods.map((p) => p.label), default: getDefaultSummaryPeriod().label, required: true },
        {
          type: 'string',
          key: 'destination',
          title: 'Write list to',
          choices: [DESTINATION_PERIOD_NOTE, ...(currentNote ? [currentNoteChoice] : []), DESTINATION_CLIPBOARD],
          default: DESTINATION_PERIOD_NOTE,
          description: `The list goes under the heading '${makeSummaryHeading(config.finishedListHeading, '<count>', '<period>')}'`,
          required: true,
        },
        { type: 'string', key: 'order', title: 'Order projects by', choices: [ORDER_FOLDER, ORDER_TIME], default: ORDER_TIME, required: true },
      ],
    })
    if (formResult == null || formResult.submitted !== true) {
      logDebug('summariseClosedProjects', 'User cancelled the form')
      return
    }
    const values: { [string]: mixed } = formResult.values ?? {}
    const period = periods.find((p) => p.label === values.period)
    if (!period) {
      throw new Error(`Unexpected period '${String(values.period)}' returned from form`)
    }
    const order: SummaryOrder = values.order === ORDER_FOLDER ? 'folder' : 'time'
    const destination = String(values.destination ?? '')

    // Work out destination before the scan, so that any problem is found early
    let destinationNote: ?TNote = null
    if (destination === DESTINATION_PERIOD_NOTE) {
      destinationNote = DataStore.calendarNoteByDateString(period.dateString)
    } else if (currentNote && destination === currentNoteChoice) {
      destinationNote = currentNote
    }
    if (destination !== DESTINATION_CLIPBOARD && !destinationNote) {
      throw new Error(`Cannot find note to write to for destination '${destination}' and period ${period.dateString}`)
    }

    const closedProjects = sortClosedProjects(await findClosedProjects(period, config), order)
    if (closedProjects.length === 0) {
      logInfo('summariseClosedProjects', `No projects closed in ${period.dateString}`)
      await showMessage(`No projects were completed or cancelled in ${period.dateString}.`, 'OK', COMMAND_TITLE)
      return
    }
    const writeStartTime = new Date()
    const addQuarterHeadings = order === 'time' && period.unit === 'year'
    const lines = makeSummaryLines(closedProjects, config, addQuarterHeadings)
    const heading = makeSummaryHeading(config.finishedListHeading, String(closedProjects.length), period.dateString)
    const countStr = `${String(closedProjects.length)} closed project${closedProjects.length === 1 ? '' : 's'}`

    if (destinationNote) {
      const noteToWrite = await getSavedNote(destinationNote)
      writeLinesUnderHeading(noteToWrite, lines, heading)
      DataStore.updateCache(noteToWrite, true)
      logInfo('summariseClosedProjects', `${timer(writeStartTime)} to write ${countStr} for ${period.dateString} to '${destinationNote.filename}'`)
      await showMessage(`Added ${countStr} for ${period.dateString} to '${displayTitle(destinationNote)}'.`, 'OK', COMMAND_TITLE)
    } else {
      Clipboard.string = [`## ${heading}`, ...lines].join('\n')
      logInfo('summariseClosedProjects', `${timer(writeStartTime)} to copy ${countStr} for ${period.dateString} to clipboard`)
      await showMessage(`Copied ${countStr} for ${period.dateString} to the clipboard.`, 'OK', COMMAND_TITLE)
    }
  } catch (error) {
    logError('summariseClosedProjects', error.message)
    await showMessage(`Sorry, the summary couldn't be written: ${error.message}`, 'OK', COMMAND_TITLE)
  }
}
