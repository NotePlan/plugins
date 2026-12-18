/* eslint-disable require-await */
/* eslint-disable prefer-template */
// @flow
//-----------------------------------------------------------------------------
// Supporting functions that deal with the allProjects list.
// by @jgclark
// Last updated 2026-12-18 for v2.4.0.b4 by @jgclark + @Claude
//-----------------------------------------------------------------------------

import moment from 'moment/min/moment-with-locales'
import {
  generateNotesChangedRecentlyCache,
  getFilenamesChangedSince,
  isNotesChangedRecentlyCacheGenerationScheduled,
  updateNotesChangedRecentlyCacheIfTooOld,
} from '../../np.Shared/src/notesChangedRecentlyCache.js'
import pluginJson from '../plugin.json'
import {
  foldersToScanForChangedScopes,
  noteMatchesAnyScope,
  noteMatchesChangedScope,
  PERSPECTIVE_SCOPE_UNION_FILENAME,
  formatPerspectiveScopeUnionForLog,
  readPerspectiveScopeUnion,
  type TPerspectiveScopeUnion,
} from '../../jgclark.Dashboard/src/perspectiveScopeUnion.js'
import { Project, getNoteChangeTimeMsForCache } from './projectClass.js'
import { projectConstructorPrefsFromReviewConfig, type ProjectConstructorPrefs } from './projectClassHelpers.js'
import { calcReviewFieldsForProject, isProjectFinished } from './projectClassCalculations.js'
import {
  getProjectStatusHashtagForFilter,
  isProjectStatusFeatureEnabled,
  resolveDisplayStatusHashtag,
  STATUS_FRONTMATTER_KEY,
} from './projectStatus.js'
import {
  getMatchingProjectTypeTagsOnNote,
  getProjectTypeTagsFromNoteMetadata,
  noteHasProjectTypeTag,
  updateDashboardIfOpen,
  updateRichProjectListIfOpen,
} from './reviewHelpers.js'
import { getReviewSettings, type ReviewConfig } from './reviewSettings.js'
import { clo, JSP, logDebug, logError, logInfo, logTimer, logWarn, timer } from '@helpers/dev'
import { toISODateString } from '@helpers/dateTime'
import { getFolderDisplayName, getFolderFromFilename, getFoldersMatching, getFolderListMinusExclusions } from '@helpers/folders'
import { parseTeamspaceFilename } from '@helpers/teamspace'
import { displayTitle } from '@helpers/general'
import { RE_NOTE_FILE_EXTENSION } from '@helpers/NPFileExtensions'
import { getOpenEditorFromFilename } from '@helpers/NPEditor'
import { getFrontmatterAttribute } from '@helpers/NPFrontMatter'
import { getNoteFromFilename, getOrMakeRegularNoteInFolder } from '@helpers/NPnote'
import { runSyncWorkOnAsyncThread } from '@helpers/NPThreads'
import { smartPrependPara } from '@helpers/paragraph'
import { sortListBy } from '@helpers/sorting'

//-----------------------------------------------------------------------------

// Settings
const pluginID = 'jgclark.Reviews'
const allProjectsListFilename = `../${pluginID}/allProjectsList.json` // fully specified to ensure that it saves in the Reviews directory (which wasn't the case when called from Dashboard)
const ALL_PROJECTS_LIST_FILE_VERSION = 1
/**
 * When this device last merged changed notes into the list (or fully scanned). Deliberately a local preference:
 * see {@link getMergeSinceMs}. Everything else known about the list is stored in the file, so that it syncs with the rows.
 */
const localMergeTimePrefName = 'Reviews-lastAllProjectsLocalMergeTime'
// Where list details were kept before they moved into the file. Only read, and only for a list still in the old format.
const legacyFullScanPrefName = 'Reviews-lastAllProjectsFullScanTime'
const legacyPerspectivePrefName = 'Reviews-lastAllProjectsPerspective'
const legacyFolderFiltersPrefName = 'Reviews-lastAllProjectsFolderFilters'
const legacyScopeChangedAtPrefName = 'Reviews-lastAllProjectsScopeChangedAt'
const legacyUnionCoverageRecordVersionPrefName = 'Reviews-unionCoverageRecordVersion'
/** Stored as `unionCoverageVersion` when `scopeChangedAt` can be trusted to say which union scopes the list holds. */
const UNION_COVERAGE_RECORD_VERSION = 1
const MS_PER_HOUR = 1000 * 60 * 60
const MS_PER_DAY = MS_PER_HOUR * 24
const MAX_AGE_BEFORE_REFRESH_HOURS = 23 // refresh (incremental OK) when last merge of changed notes is older than this
const MAX_AGE_BEFORE_FULL_SCAN_DAYS = 5 // full vault enumerate at least this often, even if list was written recently
const MAX_AGE_FULL_SCAN_MS = MS_PER_DAY * MAX_AGE_BEFORE_FULL_SCAN_DAYS
const ERROR_FILENAME_PLACEHOLDER = 'error'
const ERROR_READING_PLACEHOLDER = '<error reading'
const SEQUENTIAL_TAG_DEFAULT = '#sequential'

/** Folder count from the latest enumerate, so finish logs can report how many were scanned. */
let lastEnumeratedFolderCount = 0

/**
 * INFO-level duration for an allProjects list rebuild, incremental update, or access.
 * @param {string} functionName
 * @param {Date} startTime
 * @param {string} operation
 * @param {string} details
 * @returns {void}
 */
function logAllProjectsListDuration(functionName: string, startTime: Date, operation: string, details: string = ''): void {
  const suffix = details !== '' ? ` ${details}` : ''
  logInfo(functionName, `⏱️ ${operation} in ${timer(startTime)}${suffix}`)
}

/**
 * Options for writes to allProjectsList.json that may also refresh open windows.
 * `skipUpdateDashboardIfOpen`: Dashboard PROJ* HTML actions refresh Dashboard in-process instead.
 * `skipRichProjectListIfOpen`: caller will render the Rich list in-process (avoids same-plugin invoke of renderProjectListsIfOpen).
 */
export type AllProjectsListWriteOptions = {
  skipUpdateDashboardIfOpen?: boolean,
  skipRichProjectListIfOpen?: boolean,
}

/**
 * What is known about the rows in allProjectsList.json. Stored in that file, so it stays with the rows when they sync to another device.
 * - `writtenAt`: last write of any kind, including one-row updates. For information only.
 * - `mergedAt`: all note changes before this are in the list. One-row updates must not change it.
 * - `fullScanAt`: last full vault enumerate
 * - `perspectiveName`, `folderFilters`, `scopeChangedAt`, `unionCoverageVersion`: what the list was built to cover
 */
export type AllProjectsListMeta = {
  writtenAt: number,
  mergedAt: number,
  fullScanAt: number,
  perspectiveName: string,
  folderFilters: string,
  scopeChangedAt: { [string]: number },
  unionCoverageVersion: number,
}

/** Times to record when a write brings the whole list up to date, not just some rows. */
type AllProjectsListTimes = {
  mergedAt?: number,
  fullScanAt?: number,
}

/**
 * Special folders always excluded from project lists (matches foldersToIgnore setting description).
 * Other @folders (e.g. @Demo) may still be included when excludeSpecialFolders is false.
 */
export const ALWAYS_EXCLUDED_PROJECT_FOLDERS: Array<string> = ['@Archive', '@Templates', '@Trash']

/**
 * Merge user foldersToIgnore with always-excluded special folders (@Archive, @Templates, @Trash).
 * @param {Array<string>} foldersToIgnore - User-configured folders to ignore
 * @returns {Array<string>} Combined ignore list with always-excluded folders first
 */
export function getEffectiveFoldersToIgnore(foldersToIgnore: Array<string> = []): Array<string> {
  const userIgnores = Array.isArray(foldersToIgnore) ? foldersToIgnore.filter(Boolean) : []
  const merged: Array<string> = [...ALWAYS_EXCLUDED_PROJECT_FOLDERS]
  for (const folder of userIgnores) {
    if (!merged.some((f) => f.toLowerCase() === folder.toLowerCase())) {
      merged.push(folder)
    }
  }
  return merged
}

/**
 * Stable key for matching a cached allProjectsList row to `new Project(note, tag, ...)`.
 * @param {string} filename
 * @param {string} tag - Same tag as passed to Project constructor (project type tag)
 * @returns {string}
 */
function makeProjectListCacheKey(filename: string, tag: string): string {
  return `${filename}\u0000${tag}`
}

/**
 * Parse allProjectsList.json file content. Accepts the current format (`{ version, meta, projects }`) and the
 * older bare array of rows. Returns null if missing, empty, or neither of those (e.g. `{}`).
 * @param {?string} content - Raw file content
 * @returns {?Array<any>} Parsed project rows, or null if unusable
 */
export function parseAllProjectsListFileContent(content: ?string): Array<any> | null {
  return parseAllProjectsListFile(content)?.rows ?? null
}

/**
 * Parse both rows and stored details. `meta` is null for a list in the older bare-array format.
 * @param {?string} content - Raw file content
 * @returns {?{ rows: Array<any>, meta: ?AllProjectsListMeta }}
 */
function parseAllProjectsListFile(content: ?string): ?{ rows: Array<any>, meta: ?AllProjectsListMeta } {
  if (content == null || content === '') {
    return null
  }
  try {
    const parsed = JSON.parse(content)
    if (Array.isArray(parsed)) return { rows: parsed, meta: null }
    if (parsed == null || !Array.isArray(parsed.projects)) return null
    return { rows: parsed.projects, meta: normaliseListMeta(parsed.meta) }
  } catch (error) {
    logWarn('parseAllProjectsListFile', error.message)
    return null
  }
}

/**
 * Make complete list details from stored values. Missing or bad values become "never" / "unknown", which lead to a rebuild.
 * @param {any} raw
 * @returns {AllProjectsListMeta}
 */
function normaliseListMeta(raw: any): AllProjectsListMeta {
  const numberOrZero = (value: mixed): number => (typeof value === 'number' ? value : 0)
  const scopeChangedAt: { [string]: number } = {}
  const rawScopes = raw?.scopeChangedAt
  if (rawScopes != null && typeof rawScopes === 'object' && !Array.isArray(rawScopes)) {
    for (const name of Object.keys(rawScopes)) {
      if (typeof rawScopes[name] === 'number') scopeChangedAt[name] = rawScopes[name]
    }
  }
  return {
    writtenAt: numberOrZero(raw?.writtenAt),
    mergedAt: numberOrZero(raw?.mergedAt),
    fullScanAt: numberOrZero(raw?.fullScanAt),
    perspectiveName: typeof raw?.perspectiveName === 'string' ? raw.perspectiveName : '',
    folderFilters: typeof raw?.folderFilters === 'string' ? raw.folderFilters : '',
    scopeChangedAt,
    unionCoverageVersion: numberOrZero(raw?.unionCoverageVersion),
  }
}

/**
 * Details of an old-format list, from this device's preferences.
 * The old generation time was also set by one-row updates, so can't be used as `mergedAt`. The last full scan can.
 * @returns {AllProjectsListMeta}
 */
function readLegacyListMeta(): AllProjectsListMeta {
  const rawScopes: mixed = DataStore.preference(legacyScopeChangedAtPrefName)
  let scopeChangedAt: mixed = rawScopes
  if (typeof rawScopes === 'string' && rawScopes !== '') {
    try {
      scopeChangedAt = JSON.parse(rawScopes)
    } catch (error) {
      logWarn('readLegacyListMeta', error.message)
      scopeChangedAt = null
    }
  }
  const fullScanAt: mixed = DataStore.preference(legacyFullScanPrefName)
  return normaliseListMeta({
    mergedAt: fullScanAt,
    fullScanAt,
    perspectiveName: DataStore.preference(legacyPerspectivePrefName),
    folderFilters: DataStore.preference(legacyFolderFiltersPrefName),
    scopeChangedAt,
    unionCoverageVersion: DataStore.preference(legacyUnionCoverageRecordVersionPrefName),
  })
}

/**
 * Read what is known about the list on disk.
 * @returns {AllProjectsListMeta}
 */
function readListMeta(): AllProjectsListMeta {
  if (!DataStore.fileExists(allProjectsListFilename)) return normaliseListMeta(null)
  const file = parseAllProjectsListFile(DataStore.loadData(allProjectsListFilename, true))
  if (file == null) return normaliseListMeta(null)
  return file.meta ?? readLegacyListMeta()
}

/**
 * Read the on-disk allProjects list for constructor cache hints only (no age-based regeneration).
 * @returns {Array<any>}
 */
function loadRawAllProjectsListSnapshot(): Array<any> {
  try {
    if (!DataStore.fileExists(allProjectsListFilename)) {
      return []
    }
    const content = DataStore.loadData(allProjectsListFilename, true)
    return parseAllProjectsListFileContent(content) ?? []
  } catch (error) {
    logWarn('loadRawAllProjectsListSnapshot', error.message)
    return []
  }
}

/**
 * Load allProjectsList.json for a single-note mutation without age/perspective regenerate.
 * Finish-review and similar paths only need to replace one row; calling {@link getAllProjectsFromList}
 * would otherwise start a full vault scan when the list is stale or the perspective stamp differs.
 * @returns {Array<Project>}
 */
function loadAllProjectsListForMutation(): Array<Project> {
  const rows = loadRawAllProjectsListSnapshot()
  return rows.map((project) => calcReviewFieldsForProject(project))
}

/**
 * Verb for CommandBar progress while rebuilding the project list.
 * 'Refreshing' when a non-empty list already exists; 'Generating' on first build.
 * @param {Array<any>} [snapshotRows] - optional pre-loaded snapshot (avoids a second disk read)
 * @returns {'Generating' | 'Refreshing'}
 */
function getProjectListProgressVerb(snapshotRows: ?Array<any> = null): 'Generating' | 'Refreshing' {
  const rows = snapshotRows != null ? snapshotRows : loadRawAllProjectsListSnapshot()
  return rows.length > 0 ? 'Refreshing' : 'Generating'
}

//-------------------------------------------------------------------------------
// Helper functions

/**
 * Check if a project is ready for review (works with both Project instances and plain objects from JSON)
 * @param {Project | any} project - Project instance or plain object
 * @returns {boolean} True if project is ready for review
 * @private
 */
function isProjectReadyForReview(project: Project | any): boolean {
  // Check if it's a Project instance with the getter
  if (typeof project.isReadyForReview === 'boolean') {
    return project.isReadyForReview
  }
  // For plain objects from JSON, check the condition directly
  return !project.isPaused && !project.isCompleted && project.nextReviewDays != null && !isNaN(project.nextReviewDays) && project.nextReviewDays <= 0
}

/**
 * Find the first project ready for review from a sorted list
 * @param {Array<Project>} projects - Sorted array of projects
 * @returns {?Project} First ready project or null
 * @private
 */
function findFirstReadyProject(projects: Array<Project>): ?Project {
  return projects.find((project) => isProjectReadyForReview(project)) ?? null
}

/**
 * Find projects ready for review, avoiding duplicates
 * @param {Array<Project>} projects - Sorted array of projects
 * @param {number} maxCount - Maximum number to return (0 = no limit)
 * @returns {Array<Project>} Array of ready projects
 * @private
 */
function findReadyProjects(projects: Array<Project>, maxCount: number = 0): Array<Project> {
  const projectsToReview: Array<Project> = []
  let lastFilename = ''

  for (const thisProject of projects) {
    const thisNoteFilename = thisProject.filename ?? ERROR_FILENAME_PLACEHOLDER

    // Skip if duplicate or not ready
    if (thisNoteFilename === lastFilename || !isProjectReadyForReview(thisProject)) {
      lastFilename = thisNoteFilename
      continue
    }

    // Verify note exists
    const thisNote = DataStore.projectNoteByFilename(thisNoteFilename)
    if (!thisNote) {
      logWarn('findReadyProjects', `Couldn't find note '${thisNoteFilename}' -- suggest you should re-run Project Lists to ensure this is up to date`)
      lastFilename = thisNoteFilename
      continue
    }

    projectsToReview.push(thisProject)
    lastFilename = thisNoteFilename

    // Stop if we've reached the limit
    if (maxCount > 0 && projectsToReview.length >= maxCount) {
      break
    }
  }

  return projectsToReview
}

/**
 * Get the primary project tag from a Project instance or project-like JSON object.
 * @param {Project | any} project
 * @returns {string}
 * @private
 */
function getLeadingProjectTag(project: Project | any): string {
  // Flow limitation, not something a real type can express: duck-typing a *class method* (`typeof x.method === 'function'`) always trips
  // [method-unbinding], and re-typing `project` as a structural object/interface only moves the same error to every call site (rows read
  // back from allProjectsList.json are plain objects, so the method genuinely may be absent).
  // Measured: replacing this param with `?{ +getLeadingProjectTag?: () => string, +allProjectTags?: mixed, ... }` turns this 1 suppressed
  // error into 6 real ones (2 each at the Project-instance call sites, lines ~510/952/1071) - a class method cannot flow into a
  // function-typed property slot. The suppression here is the narrowest available form.
  // $FlowFixMe[method-unbinding]
  if (project != null && typeof project.getLeadingProjectTag === 'function') {
    return project.getLeadingProjectTag()
  }
  const tags = Array.isArray(project?.allProjectTags) ? project.allProjectTags : []
  if (tags.length > 0 && typeof tags[0] === 'string' && tags[0].trim() !== '') {
    return tags[0].trim()
  }
  return '#project'
}

/**
 * Build sorting specification array based on config.
 * - firstTag mode: primary tag order per config.projectTypeTags > nextReviewDays > Title
 * - review mode: nextReviewDays > Title
 * - due mode: dueDays > Title
 * - title mode: Title
 * Where .displayGroupedByFolder is true, then add folder as first sort key.
 * @param {ReviewConfig} config - Review configuration
 * @returns {Array<string>} Array of field names to sort by
 */
export function buildSortingSpecification(
  config: ReviewConfig,
): Array<string> {
  const sortingSpec: Array<string> = []
  if (config.displayGroupedByFolder) {
    sortingSpec.push('folder')
  }
  switch (config.displayOrder) {
    case 'firstTag':
      sortingSpec.push('projectTagOrder', 'nextReviewDays', 'title')
      break
    case 'review':
      sortingSpec.push('nextReviewDays', 'title')
      break
    case 'due':
      sortingSpec.push('dueDays', 'title')
      break
    default:
    // For title and Unknown displayOrder: treat like title-only sort
      sortingSpec.push('title')
      break
  }
  return sortingSpec
}

/**
 * Set project.statusHashtag from the note's status frontmatter + lifecycle flags.
 * Used after finish-review updates and when backfilling older allProjectsList rows.
 * @param {any} project - Project instance or plain list row
 * @param {TNote} note
 * @returns {void}
 */
function syncStatusHashtagOnProjectFromNote(project: any, note: TNote): void {
  if (project == null || note == null) return
  if (!isProjectStatusFeatureEnabled()) {
    project.statusHashtag = ''
    return
  }
  // Prefer open Editor.frontmatterAttributes: setter writes land there before paragraphs / DataStore catch up.
  const openEditor = typeof note.filename === 'string' && note.filename !== ''
    ? getOpenEditorFromFilename(note.filename)
    : null
  const editorAttrs = openEditor && openEditor.frontmatterAttributes ? openEditor.frontmatterAttributes : null
  const noteAttrs = note.frontmatterAttributes && typeof note.frontmatterAttributes === 'object'
    ? note.frontmatterAttributes
    : null
  const attrs = editorAttrs != null
    ? { ...(noteAttrs || {}), ...editorAttrs }
    : noteAttrs

  // If the list row missed completed/cancelled (stale paragraph read), pull from attrs.
  if (attrs != null) {
    const completedRaw = attrs.completed ?? attrs.Completed
    if (completedRaw != null && String(completedRaw).trim() !== '') {
      project.isCompleted = true
      project.isCancelled = false
      if (project.completedDate == null || project.completedDate === '') {
        project.completedDate = String(completedRaw).trim()
      }
    }
    const cancelledRaw = attrs.cancelled ?? attrs.Cancelled
    if (cancelledRaw != null && String(cancelledRaw).trim() !== '') {
      project.isCancelled = true
      project.isCompleted = false
      if (project.cancelledDate == null || project.cancelledDate === '') {
        project.cancelledDate = String(cancelledRaw).trim()
      }
    }
  }

  const existingStatus =
    attrs != null && attrs[STATUS_FRONTMATTER_KEY] != null && String(attrs[STATUS_FRONTMATTER_KEY]) !== ''
      ? String(attrs[STATUS_FRONTMATTER_KEY])
      : getFrontmatterAttribute(note, STATUS_FRONTMATTER_KEY)
  project.statusHashtag = resolveDisplayStatusHashtag(existingStatus, {
    isCompleted: project.isCompleted === true,
    isCancelled: project.isCancelled === true,
    isPaused: project.isPaused === true,
  })
}

/**
 * When status is on, fill missing statusHashtag on list rows by reading each note (once).
 * Persists the list when any value was written so Filter + Order toggles work.
 * @param {Array<any>} projectInstances
 * @param {ReviewConfig} config
 * @returns {Promise<Array<any>>}
 */
async function backfillMissingStatusHashtagsIfNeeded(
  projectInstances: Array<any>,
  config: ReviewConfig,
): Promise<Array<any>> {
  if (config.useProjectStatus !== true || projectInstances.length === 0) {
    return projectInstances
  }
  const missingCount = projectInstances.filter((p) => p == null || p.statusHashtag == null || p.statusHashtag === '').length
  if (missingCount === 0) {
    return projectInstances
  }
  logInfo(
    'backfillMissingStatusHashtagsIfNeeded',
    `Backfilling statusHashtag on ${String(missingCount)}/${String(projectInstances.length)} list row(s) from notes`,
  )
  for (const project of projectInstances) {
    if (project == null) continue
    if (project.statusHashtag != null && project.statusHashtag !== '') continue
    const filename = typeof project.filename === 'string' ? project.filename : ''
    const note = filename !== '' ? getNoteFromFilename(filename) : null
    if (note != null) {
      syncStatusHashtagOnProjectFromNote(project, note)
    } else {
      project.statusHashtag = resolveDisplayStatusHashtag(null, {
        isCompleted: project.isCompleted === true,
        isCancelled: project.isCancelled === true,
        isPaused: project.isPaused === true,
      })
    }
  }
  await writeAllProjectsList(projectInstances, 0, true, config, true)
  logInfo('backfillMissingStatusHashtagsIfNeeded', `Persisted statusHashtag backfill to allProjectsList`)
  return projectInstances
}

function stringifyProjectObjects(objArray: Array<any>): string {
  /**
   * a function for JSON.stringify to pass through all except .note property
   * and convert Date objects to simple ISO date strings (YYYY-MM-DD)
   * This includes: startDate, dueDate, reviewedDate, completedDate, cancelledDate
   * The time portion is never used, so we only store the date part (YYYY-MM-DD)
   * Also normalizes any existing date strings to YYYY-MM-DD format
   * @returns {any}
   */
  const dateFieldNames = ['startDate', 'dueDate', 'reviewedDate', 'completedDate', 'cancelledDate', 'nextReviewDateStr']
  const RE_ISO_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z?$/
  
  function stringifyReplacer(key: string, value: any) {
    // Filtering out properties
    if (key === "note") {
      return undefined
    }
    // Remove any old nextReviewDate field (shouldn't exist, but handle legacy data)
    if (key === "nextReviewDate" && value != null) {
      return undefined // Remove this field entirely
    }
    // Only include icon and iconColor if they are set (not null/undefined/empty)
    if ((key === "icon" || key === "iconColor") && (value == null || value === '')) {
      return undefined // Don't include empty/null icon or iconColor
    }
    // Convert Date objects to simple ISO date strings (YYYY-MM-DD)
    // The time portion is never used, so we only store the date part
    if (value instanceof Date) {
      return toISODateString(value)
    }
    // Normalize date strings: if it's a date field and already a string, ensure it's in YYYY-MM-DD format
    // (handles old JSON files that might have full ISO datetime strings)
    if (dateFieldNames.includes(key) && typeof value === 'string' && value !== '') {
      // If it's a full ISO datetime string, extract just the date part
      if (RE_ISO_DATETIME.test(value)) {
        return value.substring(0, 10) // Extract YYYY-MM-DD from YYYY-MM-DDTHH:mm:ss.sssZ
      }
      // If it's already in YYYY-MM-DD format, return as-is
      if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return value
      }
    }
    return value
  }
  const output = JSON.stringify(objArray, stringifyReplacer, 0).replace(/},/g, '},\n')
  return output
}

/**
 * Stable fingerprint for folder include/exclude filters (Dashboard perspectives or Reviews settings).
 * @param {ReviewConfig} config
 * @returns {string}
 */
function getFolderFilterFingerprint(config: ReviewConfig): string {
  const include = Array.isArray(config.foldersToInclude) ? config.foldersToInclude.join('\u0001') : String(config.foldersToInclude ?? '')
  const ignore = Array.isArray(config.foldersToIgnore) ? config.foldersToIgnore.join('\u0001') : String(config.foldersToIgnore ?? '')
  const teamspaces = Array.isArray(config.includedTeamspaces) ? config.includedTeamspaces.join('\u0001') : String(config.includedTeamspaces ?? '')
  return `${include}\u0002${ignore}\u0002${teamspaces}`
}

/**
 * True when the project list should be built from every saved perspective.
 * @param {ReviewConfig} config
 * @returns {boolean}
 */
function usesAllPerspectivesUnion(config: ReviewConfig): boolean {
  return config?.FFlag_UseCacheOfAllPerspectives === true && config?.usePerspectives === true
}

/**
 * Load the Dashboard union file when the flag is on. Null means fall back to the active perspective.
 * @param {ReviewConfig} config
 * @returns {?TPerspectiveScopeUnion}
 */
function readUnionForConfig(config: ReviewConfig): ?TPerspectiveScopeUnion {
  if (!usesAllPerspectivesUnion(config)) return null
  const union = readPerspectiveScopeUnion()
  if (union == null) {
    logWarn('readUnionForConfig', 'FFlag_UseCacheOfAllPerspectives is on but perspectiveScopeUnion.json is missing or unreadable. Using the active perspective.')
  }
  return union
}

/**
 * Time since note changes were last merged into the whole list.
 * @param {AllProjectsListMeta} meta
 * @returns {number} milliseconds
 */
function getListAgeMs(meta: AllProjectsListMeta): number {
  return Date.now() - meta.mergedAt
}

/**
 * True when note changes were last merged longer ago than {@link MAX_AGE_BEFORE_REFRESH_HOURS}.
 * @param {AllProjectsListMeta} meta
 * @returns {boolean}
 */
function listIsOlderThanMaxAge(meta: AllProjectsListMeta): boolean {
  return getListAgeMs(meta) > MS_PER_HOUR * MAX_AGE_BEFORE_REFRESH_HOURS
}

/**
 * How far back an incremental merge must look for changed notes: the older of the list's own merge time and this device's.
 * If another device merged last, it may have done so before edits made on this device had synced to it.
 * @param {AllProjectsListMeta} meta
 * @returns {number} epoch milliseconds
 */
function getMergeSinceMs(meta: AllProjectsListMeta): number {
  const localPref: mixed = DataStore.preference(localMergeTimePrefName)
  const localMergedAt = typeof localPref === 'number' && localPref > 0 ? localPref : meta.fullScanAt
  return Math.min(meta.mergedAt, localMergedAt)
}

/**
 * List details with what `config` covers filled in, ready to store.
 * @param {AllProjectsListMeta} meta
 * @param {ReviewConfig} config
 * @returns {AllProjectsListMeta}
 */
function withCoverageFromConfig(meta: AllProjectsListMeta, config: ReviewConfig): AllProjectsListMeta {
  const perspectiveName = config.usePerspectives && config.perspectiveName ? config.perspectiveName : meta.perspectiveName
  const union = readUnionForConfig(config)
  if (union == null) {
    return { ...meta, perspectiveName, folderFilters: getFolderFilterFingerprint(config), scopeChangedAt: {}, unionCoverageVersion: 0 }
  }
  const scopeChangedAt: { [string]: number } = {}
  for (const scope of union.scopes) {
    scopeChangedAt[scope.name] = scope.changedAt
  }
  return { ...meta, perspectiveName, folderFilters: union.fingerprint, scopeChangedAt, unionCoverageVersion: UNION_COVERAGE_RECORD_VERSION }
}

/**
 * True when the stored per-scope record says which union scopes the list was built from.
 * Lists written before this record existed (or by older code) have no version stamp.
 * @param {AllProjectsListMeta} meta
 * @returns {boolean}
 */
function unionCoverageRecordIsTrusted(meta: AllProjectsListMeta): boolean {
  return meta.unionCoverageVersion === UNION_COVERAGE_RECORD_VERSION && Object.keys(meta.scopeChangedAt).length > 0
}

/**
 * True when the on-disk list must be rebuilt in full because it does not cover the union.
 * Once Projects has a trusted record of the scopes it applied, scopes missing from that record are
 * new or changed scopes, which the partial include handles. Inferring coverage from rows would
 * wrongly flag a perspective whose folders hold no project notes, and force a full scan every time.
 * Without a trusted record (older lists), fall back to {@link listMissesUnionScopeCoverage} once.
 * @param {Array<any>} rows
 * @param {TPerspectiveScopeUnion} union
 * @param {AllProjectsListMeta} [meta] - details of the list on disk, if already read
 * @returns {boolean}
 */
export function listNeedsUnionCoverageRepair(rows: Array<any>, union: TPerspectiveScopeUnion, meta: AllProjectsListMeta = readListMeta()): boolean {
  if (unionCoverageRecordIsTrusted(meta)) return false
  return listMissesUnionScopeCoverage(rows, union)
}

/**
 * True when a fresh list can take new folders from changed scopes instead of a full scan.
 * @param {ReviewConfig} config
 * @returns {boolean}
 */
export function shouldPartialIncludeChangedScopes(config: ReviewConfig): boolean {
  const union = readUnionForConfig(config)
  if (union == null) return false
  if (!DataStore.fileExists(allProjectsListFilename)) return false
  const parsed = parseAllProjectsListFileContent(DataStore.loadData(allProjectsListFilename, true))
  if (parsed == null || parsed.length === 0) return false
  const meta = readListMeta()
  // Incomplete union cache must take the full-generate path, not an empty partial.
  if (listNeedsUnionCoverageRepair(parsed, union, meta)) return false
  if (listIsOlderThanMaxAge(meta)) return false
  if (isAllProjectsFullScanOverdue(meta)) return false
  return meta.folderFilters !== union.fingerprint
}

/**
 * True when there has never been a full vault enumerate, or the last one is older than {@link MAX_AGE_BEFORE_FULL_SCAN_DAYS}.
 * @param {AllProjectsListMeta} meta
 * @returns {boolean}
 * @private
 */
function isAllProjectsFullScanOverdue(meta: AllProjectsListMeta): boolean {
  return meta.fullScanAt <= 0 || Date.now() - meta.fullScanAt > MAX_AGE_FULL_SCAN_MS
}

/**
 * Check if allProjects list file is too old, corrupt, needs a periodic full scan, or (when using Dashboard perspectives) out of date for the active perspective.
 * @param {ReviewConfig} config - Current review config
 * @returns {boolean} True if file needs regeneration
 * @private
 */
function shouldRegenerateAllProjectsList(config: ReviewConfig): boolean {
  if (!DataStore.fileExists(allProjectsListFilename)) {
    logInfo('shouldRegenerateAllProjectsList', `allProjectsList.json is missing; will regenerate`)
    return true
  }
  const content = DataStore.loadData(allProjectsListFilename, true)
  if (parseAllProjectsListFileContent(content) === null) {
    logWarn('shouldRegenerateAllProjectsList', `allProjectsList.json is missing, empty, or not a JSON array; will regenerate`)
    return true
  }
  const meta = readListMeta()
  // Periodic full scan must run even if incremental merges kept the list fresh.
  if (isAllProjectsFullScanOverdue(meta)) {
    logInfo(
      'shouldRegenerateAllProjectsList',
      `Last full scan older than ${String(MAX_AGE_BEFORE_FULL_SCAN_DAYS)}d or never; will regenerate`,
    )
    return true
  }
  if (listIsOlderThanMaxAge(meta)) {
    const listAgeHours = (getListAgeMs(meta) / MS_PER_HOUR).toFixed(2)
    logInfo(
      'shouldRegenerateAllProjectsList',
      `allProjects list last merged changes ${listAgeHours}h ago (max ${String(MAX_AGE_BEFORE_REFRESH_HOURS)}h); will refresh`,
    )
    return true
  }
  const unionForRegen = readUnionForConfig(config)
  if (unionForRegen) {
    if (meta.folderFilters !== unionForRegen.fingerprint) {
      logInfo(
        'shouldRegenerateAllProjectsList',
        `Perspective scope union changed; will update allProjects list`,
      )
      return true
    }
    return false
  }
  if (config.usePerspectives && config.perspectiveName) {
    const lastPerspective = meta.perspectiveName
    if (lastPerspective !== config.perspectiveName) {
      logInfo(
        'shouldRegenerateAllProjectsList',
        `Dashboard perspective changed ('${lastPerspective}' -> '${config.perspectiveName}'); will regenerate allProjects list`,
      )
      return true
    }
  }
  const fingerprint = getFolderFilterFingerprint(config)
  if (fingerprint !== meta.folderFilters) {
    logInfo(
      'shouldRegenerateAllProjectsList',
      `Folder filters changed (foldersToInclude/foldersToIgnore); will regenerate allProjects list`,
    )
    return true
  }
  return false
}

/**
 * Config for vault-wide project note discovery (e.g. metadata-term renames).
 * When Perspectives are on and Dashboard's perspectiveScopeUnion.json exists, force the
 * all-perspectives cache flag so discovery uses the full union -- not only the active
 * perspective's folders / allProjectsList subset.
 * @param {ReviewConfig} config
 * @returns {ReviewConfig}
 */
export function getConfigForVaultWideProjectRename(config: ReviewConfig): ReviewConfig {
  if (config.usePerspectives !== true) return config
  if (config.FFlag_UseCacheOfAllPerspectives === true) return config
  if (readPerspectiveScopeUnion() == null) return config
  return { ...config, FFlag_UseCacheOfAllPerspectives: true }
}

/**
 * True when allProjectsList.json is missing, unreadable, empty, or last had note changes merged longer ago than
 * {@link MAX_AGE_BEFORE_REFRESH_HOURS}. Ignores perspective / union fingerprint mismatches so a
 * list written a few minutes ago can be reused for metadata renames without a full re-enumerate.
 * @returns {boolean}
 */
function allProjectsListMissingOrAgeStaleForRename(): boolean {
  if (!DataStore.fileExists(allProjectsListFilename)) {
    logInfo('tryGetUniqueProjectNotesFromFreshAllProjectsList', `allProjectsList.json is missing`)
    return true
  }
  const content = DataStore.loadData(allProjectsListFilename, true)
  const parsed = parseAllProjectsListFileContent(content)
  if (parsed == null || parsed.length === 0) {
    logInfo('tryGetUniqueProjectNotesFromFreshAllProjectsList', `allProjectsList.json is empty or not a JSON array`)
    return true
  }
  const meta = readListMeta()
  if (listIsOlderThanMaxAge(meta)) {
    const fileAgeHours = (getListAgeMs(meta) / MS_PER_HOUR).toFixed(2)
    logInfo(
      'tryGetUniqueProjectNotesFromFreshAllProjectsList',
      `allProjectsList is ${fileAgeHours}h old (max ${String(MAX_AGE_BEFORE_REFRESH_HOURS)}h); too old to reuse for rename`,
    )
    return true
  }
  return false
}

/**
 * When allProjectsList.json exists and was written recently enough, return unique project notes
 * for every filename in the file (deduped). Does not filter to the active perspective and does
 * not require union/perspective fingerprint sync (unlike normal list reads).
 * Returns null when missing, corrupt, empty, or age-stale -- caller may fall back to
 * {@link enumerateMatchingProjectNoteTagPairs}.
 * @returns {?Array<TNote>}
 */
export function tryGetUniqueProjectNotesFromFreshAllProjectsList(): ?Array<TNote> {
  if (allProjectsListMissingOrAgeStaleForRename()) {
    return null
  }
  const rows = loadRawAllProjectsListSnapshot()
  const seen: Set<string> = new Set()
  const notes: Array<TNote> = []
  for (const row of rows) {
    const filename = typeof row?.filename === 'string' ? row.filename : ''
    if (filename === '' || seen.has(filename)) continue
    seen.add(filename)
    const note = resolveProjectNoteFromListFilename(filename)
    if (note != null) {
      notes.push(note)
    }
  }
  const fileAgeHours = (getListAgeMs(readListMeta()) / MS_PER_HOUR).toFixed(2)
  logInfo(
    'tryGetUniqueProjectNotesFromFreshAllProjectsList',
    `Reusing allProjectsList (${fileAgeHours}h old): ${String(notes.length)} unique note(s) from ${String(rows.length)} row(s)`,
  )
  return notes
}

/**
 * True when the on-disk list is missing whole union scopes (e.g. Home-only cache after a buggy
 * empty partial, or Space folders skipped because a private-only scope shared the same paths).
 * Infers coverage from rows, so a scope whose folders hold no project notes always looks missing:
 * callers should use {@link listNeedsUnionCoverageRepair}.
 * @param {Array<any>} rows
 * @param {TPerspectiveScopeUnion} union
 * @returns {boolean}
 */
export function listMissesUnionScopeCoverage(rows: Array<any>, union: TPerspectiveScopeUnion): boolean {
  const listFolders: Set<string> = new Set()
  let hasTeamspaceRow = false
  for (const row of rows) {
    const filename = typeof row?.filename === 'string' ? row.filename : ''
    if (filename === '') continue
    listFolders.add(getFolderFromFilename(filename))
    if (filename.includes('%%NotePlanCloud%%')) {
      hasTeamspaceRow = true
    }
  }
  for (const scope of union.scopes ?? []) {
    const folders = scope.folders ?? []
    if (folders.length === 0) continue
    const teamspaces = scope.teamspaces ?? ['private']
    const allowsSpace = teamspaces.some((teamspace) => teamspace !== 'private')
    const spaceFolders = folders.filter((folder) => folder.includes('%%NotePlanCloud%%'))
    const privateFolders = folders.filter((folder) => !folder.includes('%%NotePlanCloud%%'))
    if (allowsSpace && spaceFolders.length > 0 && !hasTeamspaceRow) {
      return true
    }
    if (privateFolders.length > 0 && !privateFolders.some((folder) => listFolders.has(folder))) {
      return true
    }
  }
  return false
}

/**
 * True when generateAllProjectsList must do a full vault enumerate (not incremental merge).
 * Reasons: force flag, missing/corrupt/empty baseline, perspective or folder fingerprint change, or last full scan older than {@link MAX_AGE_BEFORE_FULL_SCAN_DAYS}.
 * @param {ReviewConfig} config
 * @param {boolean} [forceFullGenerate]
 * @returns {boolean}
 */
export function shouldUseFullAllProjectsGenerate(config: ReviewConfig, forceFullGenerate: boolean = false): boolean {
  if (forceFullGenerate) {
    return true
  }
  if (!DataStore.fileExists(allProjectsListFilename)) {
    logInfo('shouldUseFullAllProjectsGenerate', `No allProjectsList.json; full generate`)
    return true
  }
  const content = DataStore.loadData(allProjectsListFilename, true)
  const parsed = parseAllProjectsListFileContent(content)
  if (parsed === null || parsed.length === 0) {
    logInfo('shouldUseFullAllProjectsGenerate', `Baseline missing/corrupt/empty; full generate`)
    return true
  }
  const meta = readListMeta()
  const unionForFull = readUnionForConfig(config)
  if (unionForFull) {
    if (listNeedsUnionCoverageRepair(parsed, unionForFull, meta)) {
      logInfo(
        'shouldUseFullAllProjectsGenerate',
        `allProjectsList is missing folders/Spaces from the perspective union; full generate`,
      )
      return true
    }
    if (meta.folderFilters !== unionForFull.fingerprint) {
      if (!listIsOlderThanMaxAge(meta) && !isAllProjectsFullScanOverdue(meta)) {
        logInfo('shouldUseFullAllProjectsGenerate', `Union fingerprint changed and list is fresh; partial folder include`)
        return false
      }
      logInfo('shouldUseFullAllProjectsGenerate', `Union fingerprint changed and list is stale; full generate`)
      return true
    }
    if (isAllProjectsFullScanOverdue(meta)) {
      logInfo(
        'shouldUseFullAllProjectsGenerate',
        `Last full scan older than ${String(MAX_AGE_BEFORE_FULL_SCAN_DAYS)}d or never; full generate`,
      )
      return true
    }
    // A list older than MAX_AGE_BEFORE_REFRESH_HOURS only needs an incremental merge.
    return false
  }
  if (config.usePerspectives && config.perspectiveName) {
    const lastPerspective = meta.perspectiveName
    if (lastPerspective !== config.perspectiveName) {
      logInfo(
        'shouldUseFullAllProjectsGenerate',
        `Perspective changed ('${lastPerspective}' -> '${config.perspectiveName}'); full generate`,
      )
      return true
    }
  }
  const fingerprint = getFolderFilterFingerprint(config)
  if (fingerprint !== meta.folderFilters) {
    logInfo('shouldUseFullAllProjectsGenerate', `Folder filters changed; full generate`)
    return true
  }
  if (isAllProjectsFullScanOverdue(meta)) {
    logInfo(
      'shouldUseFullAllProjectsGenerate',
      `Last full scan older than ${String(MAX_AGE_BEFORE_FULL_SCAN_DAYS)}d or never; full generate`,
    )
    return true
  }
  return false
}

/**
 * Ensure Shared notes-changed-recently cache is fresh enough for incremental list merge.
 * @returns {Promise<void>}
 */
async function ensureNotesChangedRecentlyCacheForReviews(): Promise<void> {
  await updateNotesChangedRecentlyCacheIfTooOld()
  if (isNotesChangedRecentlyCacheGenerationScheduled()) {
    await generateNotesChangedRecentlyCache('Reviews allProjects list refresh')
  }
}

/**
 * Filenames of project notes changed since last list generation (Shared cache ∪ local changedDate backstop).
 * @param {Date} sinceDate
 * @returns {Array<string>}
 */
function getChangedProjectFilenamesSince(sinceDate: Date): Array<string> {
  const fromShared = getFilenamesChangedSince(sinceDate, { noteTypes: ['Notes'] })
  const sinceMs = sinceDate.getTime()
  const fromLocal: Array<string> = []
  const projectNotes = DataStore.projectNotes ?? []
  for (const note of projectNotes) {
    if (note?.filename && note.changedDate != null && note.changedDate.getTime() >= sinceMs) {
      fromLocal.push(note.filename)
    }
  }
  const seen = new Set<string>()
  const out: Array<string> = []
  for (const filename of [...fromShared, ...fromLocal]) {
    if (filename && !seen.has(filename)) {
      seen.add(filename)
      out.push(filename)
    }
  }
  return out
}

/**
 * Incremental allProjectsList rebuild: merge notes changed since last generation onto the baseline snapshot.
 * @param {ReviewConfig} config
 * @param {boolean} showProgressToUser
 * @param {number} scrollPosForRichList
 * @param {boolean} skipUpdateDashboardIfOpen
 * @param {boolean} skipRichProjectListIfOpen
 * @returns {Promise<Array<Project>>}
 */
async function generateAllProjectsListIncremental(
  config: ReviewConfig,
  showProgressToUser: boolean,
  scrollPosForRichList: number,
  skipUpdateDashboardIfOpen: boolean,
  skipRichProjectListIfOpen: boolean,
): Promise<Array<Project>> {
  const startTime = moment().toDate() // also stored as mergedAt, so notes changed during the merge are picked up next time
  await ensureNotesChangedRecentlyCacheForReviews()

  const sinceDate = new Date(getMergeSinceMs(readListMeta()))
  const changedFilenames = getChangedProjectFilenamesSince(sinceDate)
  logInfo(
    'generateAllProjectsListIncremental',
    `Incremental merge: ${String(changedFilenames.length)} note(s) changed since ${sinceDate.toISOString()}`,
  )

  const snapshotRows = loadRawAllProjectsListSnapshot()
  const byKey: Map<string, any> = new Map()
  for (const row of snapshotRows) {
    if (row != null && typeof row.filename === 'string' && row.filename !== '') {
      byKey.set(makeProjectListCacheKey(row.filename, getLeadingProjectTag(row)), row)
    }
  }

  const projectTypeTags: Array<string> =
    config.projectTypeTags != null && typeof config.projectTypeTags === 'string'
      ? [config.projectTypeTags]
      : (config.projectTypeTags ?? [])
  const sequentialTagResolved = config.sequentialTag ? config.sequentialTag : SEQUENTIAL_TAG_DEFAULT
  const nextActionTags = config.nextActionTags ?? []
  const ctorPrefs = projectConstructorPrefsFromReviewConfig(config)

  const changedSet = new Set(changedFilenames)
  let rebuiltCount = 0
  let removedCount = 0
  let loadingShown = false
  try {
    if (showProgressToUser && changedFilenames.length > 0) {
      CommandBar.showLoading(true, `Refreshing Project Review list\n0/${String(changedFilenames.length)}`, 0)
      loadingShown = true
    }

    let index = 0
    for (const filename of changedFilenames) {
      index += 1
      const note = getNoteFromFilename(filename)
      if (loadingShown) {
        const label = note ? displayTitle(note) : getFolderDisplayName(getFolderFromFilename(filename))
        CommandBar.showLoading(true, `Refreshing Project Review list\n${String(index)}/${String(changedFilenames.length)}\n${label}`, index / changedFilenames.length)
      }

      // Drop existing rows for this filename before rebuild / delete
      for (const key of Array.from(byKey.keys())) {
        if (key.startsWith(`${filename}\u0000`)) {
          byKey.delete(key)
          removedCount += 1
        }
      }

      if (!note) {
        continue
      }

      const matchingTags = getMatchingProjectTypeTagsOnNote(note, projectTypeTags)
      for (const tag of matchingTags) {
        if (!isNoteInCurrentProjectSelection(note, config, tag)) {
          continue
        }
        const np = new Project(note, tag, true, nextActionTags, sequentialTagResolved, false, ctorPrefs)
        byKey.set(makeProjectListCacheKey(filename, tag), np)
        rebuiltCount += 1
      }
    }

    // Tombstone: drop baseline rows whose note no longer exists (unchanged filenames only)
    for (const [key, row] of Array.from(byKey.entries())) {
      const filename = typeof row?.filename === 'string' ? row.filename : ''
      if (filename === '' || changedSet.has(filename)) continue
      const note = getNoteFromFilename(filename)
      if (!note) {
        byKey.delete(key)
        removedCount += 1
      }
    }
  } finally {
    if (loadingShown) {
      CommandBar.showLoading(false)
    }
  }

  const merged: Array<Project> = []
  for (const row of byKey.values()) {
    // Rows may be Project instances or plain JSON objects; calcReviewFieldsForProject accepts both at runtime.
    merged.push(calcReviewFieldsForProject(({ ...row }: any)))
  }

  await writeAllProjectsList(merged, scrollPosForRichList, skipUpdateDashboardIfOpen, config, skipRichProjectListIfOpen, { mergedAt: startTime.getTime() })
  logAllProjectsListDuration(
    'generateAllProjectsListIncremental',
    startTime,
    'rebuilt',
    `(incremental: ${String(merged.length)} projects; rebuilt ${String(rebuiltCount)} row(s); removed ${String(removedCount)}; ${String(changedFilenames.length)} note(s) touched)`,
  )
  return merged
}

//-------------------------------------------------------------------------------
// Main functions

/**
 * Filter list of regular notes by folder inclusion and exclusion rules.
 * It selects notes whose filenames start with any of the paths in the filteredFolderListWithoutSubdirs array. If the filteredFolderListWithoutSubdirs array includes '/', it will match all files in the root (i.e. not in a folder).
 * Note: filteredFolderListWithoutSubdirs and foldersToIgnore expect the paths to be without a leading or trailing slash (apart from root folder '/').
 * And it excludes notes whose filenames include any of the paths specified in the foldersToIgnore array.
 * (Note ignored folders can be inside an included folder.)
 * Special case: ignoring '/' excludes only root-folder notes (filenames with no '/'), not every nested note.
 * Callers should pass getEffectiveFoldersToIgnore(...) so @Archive, @Templates and @Trash are always excluded.
 * @author @jgclark, aided by oCurr
 * @tests available in jest file
 * @param {$ReadOnlyArray<TNote>} notesArray - Array of regular notes to filter
 * @param {Array<string>} filteredFolderListWithoutSubdirs - Array of folder paths to include
 * @param {Array<string>} foldersToIgnore - Array of folder paths to exclude
 * @returns {Array<TNote>} Filtered array of project notes
 */
export function filterProjectNotesByFolders(
  notesArray: $ReadOnlyArray<TNote>,
  filteredFolderListWithoutSubdirs: Array<string>,
  foldersToIgnore: Array<string>,
): Array<TNote> {
  const folderSet = new Set(filteredFolderListWithoutSubdirs)
  // Root '/' must not become ignore path '/' via `${s}/`.replace('//','/'), or filename.includes('/') would exclude every nested note.
  const ignoreRoot = foldersToIgnore.some((s) => s === '/')
  const ignoreSet = new Set(
    foldersToIgnore
      .filter((s) => s !== '/')
      .map((s) => (s.endsWith('/') ? s : `${s}/`)),
  )
  return notesArray.filter((f) => {
    // Check if file is in any of the filtered folders
    // For root folder ('/'), match all files without a folder path
    // Also check if filename starts with any other folder path
    const isRootNote = !f.filename.includes('/')
    const isRootMatch = folderSet.has('/') && isRootNote
    const isFolderMatch = Array.from(folderSet).some((folder) => folder !== '/' && (f.filename === folder || f.filename.startsWith(`${folder}/`)))
    const isInFolder = isRootMatch || isFolderMatch
    const isIgnored =
      (ignoreRoot && isRootNote) || Array.from(ignoreSet).some((ignorePath) => f.filename.includes(ignorePath))
    return isInFolder && !isIgnored
  })
}

/**
 * Filter list of regular notes by teamspace inclusion rules.
 * It selects notes that belong to teamspaces (or private space) specified in the includedTeamspaces array.
 * @author @jgclark
 * @param {$ReadOnlyArray<TNote>} notesArray - Array of regular notes to filter
 * @param {Array<string>} includedTeamspaces - Array of teamspace IDs to include ('private' for Private space)
 * @returns {Array<TNote>} Filtered array of project notes
 */
export function filterProjectNotesByTeamspaces(
  notesArray: $ReadOnlyArray<TNote>,
  includedTeamspaces: Array<string>,
): Array<TNote> {
  return notesArray.filter(note => {
    if (note.isTeamspaceNote && note.teamspaceID) {
      // Teamspace note - check if its ID is in the allowed list
      return includedTeamspaces.includes(note.teamspaceID)
    } else {
      // Private note - check if 'private' is in the allowed list
      return includedTeamspaces.includes('private')
    }
  })
}

/**
 * Log the machine-readable list of project-type notes
 * @author @jgclark
 */
export async function logAllProjectsList(): Promise<void> {
  const content = DataStore.loadData(allProjectsListFilename, true) ?? `<error reading ${allProjectsListFilename}>`
  const allProjects = parseAllProjectsListFileContent(content)
  console.log(`Details of Projects List: ${JSON.stringify(readListMeta())}`)
  console.log(`Contents of Projects List (JSON):`)
  console.log(allProjects != null ? stringifyProjectObjects(allProjects) : String(content))
}

/**
 * INFO-log the perspective scope union, with Space folder paths shown by name.
 * Note: needs to be async to avoid NP throwing log error.
 * @returns {Promise<void>}
 */
export async function logPerspectiveScopeUnion(): Promise<void> {
  try {
    if (!DataStore.fileExists(PERSPECTIVE_SCOPE_UNION_FILENAME)) {
      logInfo('logPerspectiveScopeUnion', `${PERSPECTIVE_SCOPE_UNION_FILENAME} does not exist`)
      return
    }
    const union = readPerspectiveScopeUnion()
    if (union == null) {
      logInfo('logPerspectiveScopeUnion', '(empty or unreadable file)')
      return
    }
    logInfo('logPerspectiveScopeUnion', `Union of perspective folders:\n${formatPerspectiveScopeUnionForLog(union)}`)
  } catch (error) {
    logWarn('logPerspectiveScopeUnion', error.message)
  }
}

/**
 * Force a full rebuild of allProjectsList.json from the current union file.
 * Uses the union even when FFlag_UseCacheOfAllPerspectives is off, for this run only.
 * @returns {Promise<void>}
 */
export async function rebuildAllProjectsListForUnion(): Promise<void> {
  try {
    const config = await getReviewSettings()
    if (!config) {
      logWarn('rebuildAllProjectsListForUnion', 'No Reviews config found. Not rebuilding.')
      return
    }
    const union = readPerspectiveScopeUnion()
    if (union == null) {
      logWarn('rebuildAllProjectsListForUnion', `${PERSPECTIVE_SCOPE_UNION_FILENAME} is missing or unreadable. Not rebuilding.`)
      return
    }
    logInfo(
      'rebuildAllProjectsListForUnion',
      `Forcing full rebuild from union (${String(union.scopes.length)} scopes, fingerprint ${union.fingerprint}). Saved FFlag_UseCacheOfAllPerspectives=${String(config.FFlag_UseCacheOfAllPerspectives === true)}`,
    )
    const configForUnion: ReviewConfig = { ...config, usePerspectives: true, FFlag_UseCacheOfAllPerspectives: true }
    // Skip Rich list and Dashboard refresh. Those reads call getAllProjectsFromList, which starts another full generate while this one has not written the list yet.
    const startTime = new Date()
    const projects = await generateAllProjectsList(configForUnion, true, 0, true, true, true)
    logInfo(
      'rebuildAllProjectsListForUnion',
      `Rebuilt allProjectsList from union: ${String(projects.length)} projects from ${String(lastEnumeratedFolderCount)} folders in ${timer(startTime)}`,
    )
  } catch (error) {
    logError('rebuildAllProjectsListForUnion', JSP(error))
  }
}

export type ProjectNoteTagPair = {|
  note: TNote,
  projectTypeTag: string,
|}

/**
 * Build full folder include list using foldersToInclude / foldersToIgnore, always excluding
 * @Archive, @Templates and @Trash (other @folders may still be included).
 * When foldersToInclude is set, still apply foldersToIgnore (same as Dashboard's getFoldersMatching(includes, …, excludes)).
 * @param {ReviewConfig} config
 * @returns {Array<string>}
 */
function getFilteredFolderList(config: ReviewConfig): Array<string> {
  const effectiveIgnores = getEffectiveFoldersToIgnore(config.foldersToIgnore ?? [])
  const useIncludeBranch = (config.foldersToInclude?.length ?? 0) > 0
  return useIncludeBranch
    ? getFoldersMatching(config.foldersToInclude, false, effectiveIgnores).sort()
    : getFolderListMinusExclusions(effectiveIgnores, false, false).sort()
}

/**
 * Build folder include list with subdirectories collapsed (same rules as list generation).
 * @param {ReviewConfig} config
 * @returns {Array<string>}
 */
function getFilteredFolderListWithoutSubdirs(config: ReviewConfig): Array<string> {
  const filteredFolderList = getFilteredFolderList(config)
  return filteredFolderList.reduce((acc: Array<string>, f: string) => {
    // Root '/' is not a path prefix of other folders (unlike f.startsWith('/') which is false for
    // normal names, but we also require a trailing-/ boundary so 'Projects' does not swallow 'ProjectsX').
    const exists = acc.some((s) => s !== '/' && (f === s || f.startsWith(`${s}/`)))
    if (!exists) acc.push(f)
    return acc
  }, [])
}

/**
 * Return true when a note matches the current project selection (folder, teamspace, and tag rules).
 * @param {TNote} note
 * @param {ReviewConfig} config
 * @param {string} projectTypeTag
 * @returns {boolean}
 */
export function isNoteInCurrentProjectSelection(note: TNote, config: ReviewConfig, projectTypeTag: string): boolean {
  if (projectTypeTag === '') {
    return false
  }
  const unionForSelection = readUnionForConfig(config)
  if (unionForSelection) {
    const projectTypeTagsForUnion =
      config.projectTypeTags != null && typeof config.projectTypeTags === 'string'
        ? [config.projectTypeTags]
        : (config.projectTypeTags ?? [])
    // $FlowFixMe[incompatible-type]
    if (projectTypeTagsForUnion.length > 0 && !projectTypeTagsForUnion.includes(projectTypeTag)) {
      return false
    }
    return noteMatchesAnyScope(note.filename, note.isTeamspaceNote, note.teamspaceID, unionForSelection.scopes) && noteHasProjectTypeTag(note, projectTypeTag)
  }
  const projectTypeTags =
    config.projectTypeTags != null && typeof config.projectTypeTags === 'string'
      ? [config.projectTypeTags]
      : (config.projectTypeTags ?? [])
  // $FlowFixMe[incompatible-type]
  if (projectTypeTags.length > 0 && !projectTypeTags.includes(projectTypeTag)) {
    return false
  }

  const filteredFolderListWithoutSubdirs = getFilteredFolderListWithoutSubdirs(config)
  const folderFiltered = filterProjectNotesByFolders([note], filteredFolderListWithoutSubdirs, getEffectiveFoldersToIgnore(config.foldersToIgnore ?? []))
  if (folderFiltered.length === 0) {
    return false
  }

  if (config.usePerspectives && config.includedTeamspaces && config.includedTeamspaces.length > 0) {
    const teamspaceFiltered = filterProjectNotesByTeamspaces([note], config.includedTeamspaces)
    if (teamspaceFiltered.length === 0) {
      return false
    }
  }

  return noteHasProjectTypeTag(note, projectTypeTag)
}

/**
 * Append or replace one Project row in allProjectsList.json when the note is in current project selection.
 * Does not call generateAllProjectsList.
 * @param {TNote} note
 * @param {string} projectTypeTag
 * @param {ReviewConfig} config
 * @param {number} scrollPosForRichList
 * @param {AllProjectsListWriteOptions} options
 * @returns {Promise<boolean>} true when a row was written
 */
export async function addNewProjectToAllProjectsListIfInScope(
  note: TNote,
  projectTypeTag: string,
  config: ReviewConfig,
  scrollPosForRichList: number = 0,
  options?: AllProjectsListWriteOptions,
): Promise<boolean> {
  const startTime = moment().toDate()
  try {
    if (!isNoteInCurrentProjectSelection(note, config, projectTypeTag)) {
      // logDebug('addNewProjectToAllProjectsListIfInScope', `Note '${note.filename ?? '?'}' with tag '${projectTypeTag}' is outside current project selection; skipping list update`)
      logAllProjectsListDuration('addNewProjectToAllProjectsListIfInScope', startTime, 'updated', `(skipped; note outside current project selection)`)
      return false
    }

    // Do not use getAllProjectsFromList -- that can full-regenerate for age/perspective.
    let allProjects = loadAllProjectsListForMutation()
    const cacheKey = makeProjectListCacheKey(note.filename ?? '', projectTypeTag)
    allProjects = allProjects.filter((project) => makeProjectListCacheKey(project.filename ?? '', getLeadingProjectTag(project)) !== cacheKey)

    const newProject = new Project(
      note,
      projectTypeTag,
      true,
      config.nextActionTags,
      config.sequentialTag ?? SEQUENTIAL_TAG_DEFAULT,
      false,
      projectConstructorPrefsFromReviewConfig(config),
    )
    allProjects.push(newProject)
    logInfo('addNewProjectToAllProjectsListIfInScope', `- Added Project '${newProject.title ?? note.filename ?? '?'}' (${projectTypeTag}) to allProjects list`)
    // null configForMetadata: keep perspective/folder stamps from the last full/incremental generate
    await writeAllProjectsList(allProjects, scrollPosForRichList, options?.skipUpdateDashboardIfOpen === true, null, options?.skipRichProjectListIfOpen === true)
    logAllProjectsListDuration('addNewProjectToAllProjectsListIfInScope', startTime, 'updated', `(added '${newProject.title ?? note.filename ?? '?'}' with ${projectTypeTag}; list now ${String(allProjects.length)})`)
    return true
  } catch (error) {
    logError('addNewProjectToAllProjectsListIfInScope', JSP(error))
    // logAllProjectsListDuration('addNewProjectToAllProjectsListIfInScope', startTime, 'updated', `(error)`)
    return false
  }
}

/**
 * Build note/tag pairs from already-filtered notes within specified folders and project tags.
 * 
 * For each note, the function searches for the project type tag in any of the following locations:
 *   - The note's frontmatter fields (such as project metadata keys or status tags)
 *   - Any tags present anywhere in the note's body (e.g. #type or other configured project tags)
 * 
 * The tag can match anywhere it's recognized as a project "type tag" by the Reviews plugin,
 * and the resulting pairs represent Notes which are in the filtered list and which include one of 
 * the given projectTypeTags, organized per-folder.
 * 
 * Safe to execute inside runSyncWorkOnAsyncThread. If showProgressToUser is true, a CommandBar loading indicator
 * is shown, with progress advanced for each note scanned.
 * 
 * @param {Array<TNote>} filteredProjectNotes
 * @param {Array<string>} filteredFolderList
 * @param {Array<string>} projectTypeTags - List of tags to match, checked in frontmatter and body
 * @param {boolean} showProgressToUser
 * @param {'Generating' | 'Refreshing'} progressVerb - 'Refreshing' if updating existing list, else 'Generating'
 * @returns {Array<ProjectNoteTagPair>}
 */
function buildMatchingProjectNoteTagPairsSync(
  filteredProjectNotes: Array<TNote>,
  filteredFolderList: Array<string>,
  projectTypeTags: Array<string>,
  showProgressToUser: boolean,
  progressVerb: 'Generating' | 'Refreshing' = 'Generating',
): Array<ProjectNoteTagPair> {
  const pairs: Array<ProjectNoteTagPair> = []
  const tags = projectTypeTags != null && projectTypeTags.length > 0 ? projectTypeTags : []
  const totalFolders = filteredFolderList.length
  const listLabel = `${progressVerb} Project Review list`

  // Index notes by folder once so progress can advance per note (not once per folder).
  const notesByFolder: Map<string, Array<TNote>> = new Map()
  for (const note of filteredProjectNotes) {
    const folderPath = getFolderFromFilename(note.filename)
    const existing = notesByFolder.get(folderPath)
    if (existing) {
      existing.push(note)
    } else {
      notesByFolder.set(folderPath, [note])
    }
  }
  let totalNotes = 0
  for (const folder of filteredFolderList) {
    totalNotes += notesByFolder.get(folder)?.length ?? 0
  }
  logInfo('enumerateMatchingProjectNoteTagPairs', `Scanning ${String(totalNotes)} note(s) in ${String(totalFolders)} folder(s)`)

  let loadingShown = false
  try {
    if (showProgressToUser && totalFolders > 0) {
      if (totalNotes > 0) {
        CommandBar.showLoading(true, `${listLabel}\n0/${String(totalFolders)} folders`, 0)
      } else {
        CommandBar.showLoading(true, `${listLabel}\n0/${String(totalFolders)} folders`)
      }
      loadingShown = true
    }
    let notesProcessed = 0
    for (const folder of filteredFolderList) {
      const folderDisplayName = getFolderDisplayName(folder)
      const projectNotesInFolder = notesByFolder.get(folder) ?? []
      if (projectNotesInFolder.length === 0) {
        // Keep folder counter text moving; ring stays on notes-based fraction.
        if (loadingShown) {
          const progressFraction = totalNotes > 0 ? notesProcessed / totalNotes : 0
          CommandBar.showLoading(true, `${listLabel}:\nscanning notes in folder '${folderDisplayName}'`, progressFraction)
        }
        continue
      }
      for (const n of projectNotesInFolder) {
        notesProcessed += 1
        for (const tag of tags) {
          if (noteHasProjectTypeTag(n, tag)) {
            pairs.push({ note: n, projectTypeTag: tag })
          }
        }
        // Update ring per note so % tracks notes, not folders (even when one folder has many notes).
        if (loadingShown && totalNotes > 0) {
          CommandBar.showLoading(true, `${listLabel}:\nscanning notes in folder '${folderDisplayName}'`, notesProcessed / totalNotes)
        }
      }
    }
  } finally {
    if (loadingShown) {
      CommandBar.showLoading(false)
    }
  }
  return pairs
}

/**
 * Enumerate project notes that match the same folder, tag, and teamspace rules as `allProjectsList.json` / `getAllMatchingProjects`.
 * Does not instantiate `Project` or read the projects-list cache.
 * Heavy nested matching runs on an async thread when NotePlan supports it (3.21.3+).
 * @author @jgclark
 * @param {ReviewConfig} config - Validated review config (caller must not pass null)
 * @param {boolean} showProgressToUser - When true, shows the CommandBar progress dialog. Does not choose a thread.
 * @param {'Generating' | 'Refreshing'} progressVerb - Progress dialog verb when showProgressToUser (default: Generating)
 * @returns {Promise<Array<ProjectNoteTagPair>>}
 */
export async function enumerateMatchingProjectNoteTagPairs(
  config: ReviewConfig,
  showProgressToUser: boolean = false,
  progressVerb: 'Generating' | 'Refreshing' = 'Generating',
): Promise<Array<ProjectNoteTagPair>> {
  logDebug('enumerateMatchingProjectNoteTagPairs', `Starting for tags [${String(config.projectTypeTags)}], showProgressToUser=${String(showProgressToUser)}`)

  const startTime = moment().toDate() // use moment to ensure we get a date in the local timezone

  const unionForEnumerate = readUnionForConfig(config)
  const effectiveIgnores = getEffectiveFoldersToIgnore(config.foldersToIgnore ?? [])
  let filteredFolderList: Array<string> = []
  let filteredProjectNotes: Array<TNote> = []

  if (unionForEnumerate) {
    const scopeFolders = new Set<string>()
    for (const scope of unionForEnumerate.scopes) {
      for (const folder of scope.folders ?? []) {
        scopeFolders.add(folder)
      }
    }
    filteredFolderList = Array.from(scopeFolders).sort()
    const projectNotes = DataStore.projectNotes ?? []
    filteredProjectNotes = projectNotes.filter((note) => noteMatchesAnyScope(note.filename, note.isTeamspaceNote, note.teamspaceID, unionForEnumerate.scopes))
    logDebug('enumerateMatchingProjectNoteTagPairs', `using union of ${String(unionForEnumerate.scopes.length)} perspectives: ${String(filteredProjectNotes.length)} notes in ${String(filteredFolderList.length)} folders`)
  } else {
    filteredFolderList = getFilteredFolderList(config)

    logDebug('enumerateMatchingProjectNoteTagPairs', `${config.usePerspectives ? `using Perspective '${config.perspectiveName ?? '?'}': ` : ''}foldersToInclude=[${String(config.foldersToInclude)}] foldersToIgnore=[${String(effectiveIgnores)}]`)
    const filteredFolderListWithoutSubdirs = getFilteredFolderListWithoutSubdirs(config)
    logDebug('enumerateMatchingProjectNoteTagPairs', `-> ${String(filteredFolderListWithoutSubdirs.length)} filteredFolderListWithoutSubdirs: ${String(filteredFolderListWithoutSubdirs)}`)

    // Filter the list of project notes from the DataStore.
    filteredProjectNotes = filterProjectNotesByFolders(
      DataStore.projectNotes,
      filteredFolderListWithoutSubdirs,
      effectiveIgnores,
    )

    // If using Perspectives, also filter by teamspaces
    if (config.usePerspectives && config.includedTeamspaces && config.includedTeamspaces.length > 0) {
      filteredProjectNotes = filterProjectNotesByTeamspaces(
        filteredProjectNotes,
        config.includedTeamspaces,
      )
      logDebug('enumerateMatchingProjectNoteTagPairs', `- after teamspace filter: ${filteredProjectNotes.length} project notes`)
    }
  }

  lastEnumeratedFolderCount = filteredFolderList.length
  logTimer('enumerateMatchingProjectNoteTagPairs', startTime, `- filteredProjectNotes: ${filteredProjectNotes.length} potential project notes`)

  const projectTypeTags = config.projectTypeTags != null ? config.projectTypeTags : []
  // Side-channel: do not return large arrays from runOnAsyncThread (can hang the Promise).
  let pairsHolder: ?Array<ProjectNoteTagPair> = null
  await runSyncWorkOnAsyncThread('enumerateMatchingProjectNoteTagPairs', () => {
    pairsHolder = buildMatchingProjectNoteTagPairsSync(filteredProjectNotes, filteredFolderList, projectTypeTags, showProgressToUser, progressVerb)
    return true
  })
  const pairs: Array<ProjectNoteTagPair> =
    pairsHolder != null
      ? pairsHolder
      : buildMatchingProjectNoteTagPairsSync(filteredProjectNotes, filteredFolderList, projectTypeTags, showProgressToUser, progressVerb)
  if (pairsHolder == null) {
    logWarn('enumerateMatchingProjectNoteTagPairs', `- async result missing; built pairs on main thread`)
  }

  logTimer('enumerateMatchingProjectNoteTagPairs', startTime, `- found ${pairs.length} note/tag pairs`)
  return pairs
}

/**
 * Sync: construct Project instances from note/tag pairs, using allProjectsList cache hits when unchanged.
 * Safe for `runSyncWorkOnAsyncThread` (read-only; migrate flag is false). `showLoading` is allowed.
 * @param {Array<ProjectNoteTagPair>} pairs
 * @param {Map<string, any>} projectListRowByKey
 * @param {Array<string>} nextActionTags
 * @param {string} sequentialTagResolved
 * @param {ProjectConstructorPrefs} ctorPrefs
 * @param {boolean} showProgressToUser
 * @param {'Generating' | 'Refreshing'} progressVerb - When Refreshing, progress text uses that verb instead of Building
 * @returns {Array<Project>}
 */
function buildProjectsFromPairsSync(
  pairs: Array<ProjectNoteTagPair>,
  projectListRowByKey: Map<string, any>,
  nextActionTags: Array<string>,
  sequentialTagResolved: string,
  ctorPrefs: ProjectConstructorPrefs,
  showProgressToUser: boolean = false,
  progressVerb: 'Generating' | 'Refreshing' = 'Generating',
): Array<Project> {
  const projectInstances: Array<Project> = []
  const total = pairs.length
  const listLabel = progressVerb === 'Refreshing' ? 'Refreshing Project Review list' : 'Building Project Review list'
  let loadingShown = false
  try {
    if (showProgressToUser && total > 0) {
      CommandBar.showLoading(true, `${listLabel}\n0/${String(total)}`, 0)
      loadingShown = true
    }
    let index = 0
    for (const { note: n, projectTypeTag: tag } of pairs) {
      index += 1
      if (loadingShown) {
        const title = (n.title ?? '').trim() !== '' ? (n.title ?? '').trim() : n.filename
        CommandBar.showLoading(true, `${listLabel}\n${String(index)}/${String(total)}\n${title}`, index / total)
      }
      // checkEditor false: this loop runs inside runOnAsyncThread, which must not touch Editor.
      const currentMs = getNoteChangeTimeMsForCache(n, false)
      const cacheKey = makeProjectListCacheKey(n.filename, tag)
      const cachedRow = projectListRowByKey.get(cacheKey)
      let np: Project
      if (
        currentMs != null &&
        cachedRow != null &&
        typeof cachedRow.noteChangedAtMs === 'number' &&
        cachedRow.noteChangedAtMs === currentMs
      ) {
        // logDebug('getAllMatchingProjects', `- Cache hit for ${tag} '${n.filename}'`)
        const cloned = { ...cachedRow }
        cloned.note = n
        np = calcReviewFieldsForProject(cloned)
      } else {
        logDebug('getAllMatchingProjects', `- Cache MISS, so calling Project constructor for ${tag} '${n.filename}'`)
        np = new Project(n, tag, false, nextActionTags, sequentialTagResolved, false, ctorPrefs)
      }
      projectInstances.push(np)
    }
  } finally {
    if (loadingShown) {
      CommandBar.showLoading(false)
    }
  }
  return projectInstances
}

/**
 * Return as Project instances all projects that match config items 'foldersToInclude', 'foldersToIgnore', and 'projectTypeTags'.
 * Note: These may be taken from the Perspective settings before being passed to this function.
 * Project construction runs on an async thread when NotePlan supports it (3.21.3+).
 * @author @jgclark
 * @param {ReviewConfig} configIn
 * @param {boolean} showProgressToUser - When true, shows the CommandBar progress dialog. Does not choose a thread. Default false.
 * @returns {Array<Project>}
 */
async function getAllMatchingProjects(
  configIn: ReviewConfig,
  showProgressToUser: boolean = false,
): Promise<Array<Project>> {
  // get config from passed config if possible
  const config = configIn ? configIn : await getReviewSettings()
  if (!config) throw new Error('No config found. Stopping.')

  logDebug('getAllMatchingProjects', `Starting for tags [${String(config.projectTypeTags)}], showProgressToUser=${String(showProgressToUser)}`)
  // logDebug('getAllMatchingProjects', `- foldersToInclude: [${String(config.foldersToInclude)}]`)
  // logDebug('getAllMatchingProjects', `- foldersToIgnore: [${String(config.foldersToIgnore)}]`)

  const startTime = moment().toDate() // use moment to ensure we get a date in the local timezone

  // Load snapshot first so progress dialogs can say Refreshing vs Generating, and for constructor cache hits.
  const snapshotRows = loadRawAllProjectsListSnapshot()
  const progressVerb = getProjectListProgressVerb(snapshotRows)

  const pairs = await enumerateMatchingProjectNoteTagPairs(config, showProgressToUser, progressVerb)

  const projectListRowByKey: Map<string, any> = new Map()
  for (const row of snapshotRows) {
    if (row != null && typeof row.filename === 'string' && row.filename !== '') {
      const tagForKey = getLeadingProjectTag(row)
      projectListRowByKey.set(makeProjectListCacheKey(row.filename, tagForKey), row)
    }
  }

  const sequentialTagResolved = config.sequentialTag ? config.sequentialTag : SEQUENTIAL_TAG_DEFAULT
  const nextActionTags = config.nextActionTags ?? []
  const ctorPrefs = projectConstructorPrefsFromReviewConfig(config)
  // Side-channel: do not return large Project arrays from runOnAsyncThread.
  let projectInstancesHolder: ?Array<Project> = null
  await runSyncWorkOnAsyncThread('getAllMatchingProjects build', () => {
    projectInstancesHolder = buildProjectsFromPairsSync(pairs, projectListRowByKey, nextActionTags, sequentialTagResolved, ctorPrefs, showProgressToUser, progressVerb)
    return true
  })
  const projectInstances: Array<Project> =
    projectInstancesHolder != null
      ? projectInstancesHolder
      : buildProjectsFromPairsSync(pairs, projectListRowByKey, nextActionTags, sequentialTagResolved, ctorPrefs, showProgressToUser, progressVerb)
  if (projectInstancesHolder == null) {
    logWarn('getAllMatchingProjects', `- async result missing; built projects on main thread`)
  }

  logTimer('getAllMatchingProjects', startTime, `- found ${projectInstances.length} available matching project notes`)
  return projectInstances
}

//-------------------------------------------------------------------------------
// Main functions

/**
 * Add projects from folders that are new on changed scopes. Does not remove rows.
 * @param {ReviewConfig} config
 * @param {boolean} showProgressToUser
 * @param {number} scrollPosForRichList
 * @param {boolean} skipUpdateDashboardIfOpen
 * @param {boolean} skipRichProjectListIfOpen
 * @returns {Promise<Array<Project>>}
 */
async function generateAllProjectsListPartialForChangedScopes(
  config: ReviewConfig,
  showProgressToUser: boolean,
  scrollPosForRichList: number,
  skipUpdateDashboardIfOpen: boolean,
  skipRichProjectListIfOpen: boolean,
): Promise<Array<Project>> {
  const startTime = moment().toDate()
  const union = readUnionForConfig(config)
  if (union == null) {
    return generateAllProjectsListNow(config, showProgressToUser, scrollPosForRichList, skipUpdateDashboardIfOpen, skipRichProjectListIfOpen, true)
  }
  const lastChangedAt = readListMeta().scopeChangedAt
  const foldersToScan = foldersToScanForChangedScopes(union.scopes, lastChangedAt)
  const changedNames = union.scopes
    .filter((scope) => {
      const stored = lastChangedAt[scope.name]
      return typeof stored !== 'number' || scope.changedAt > stored
    })
    .map((scope) => scope.name)
  logInfo(
    'generateAllProjectsListPartialForChangedScopes',
    `Changed scopes [${changedNames.join(', ')}]; folders to scan [${foldersToScan.join(', ')}]`,
  )

  const snapshotRows = loadRawAllProjectsListSnapshot()
  const byKey: Map<string, any> = new Map()
  for (const row of snapshotRows) {
    if (row != null && typeof row.filename === 'string' && row.filename !== '') {
      byKey.set(makeProjectListCacheKey(row.filename, getLeadingProjectTag(row)), row)
    }
  }

  const projectTypeTags: Array<string> =
    config.projectTypeTags != null && typeof config.projectTypeTags === 'string'
      ? [config.projectTypeTags]
      : (config.projectTypeTags ?? [])
  const sequentialTagResolved = config.sequentialTag ? config.sequentialTag : SEQUENTIAL_TAG_DEFAULT
  const nextActionTags = config.nextActionTags ?? []
  const ctorPrefs = projectConstructorPrefsFromReviewConfig(config)
  const notes = (DataStore.projectNotes ?? []).filter((note) => {
    const folder = getFolderFromFilename(note.filename ?? '')
    if (!foldersToScan.includes(folder)) return false
    return noteMatchesChangedScope(note.filename, note.isTeamspaceNote, note.teamspaceID, union.scopes, changedNames)
  })

  let added = 0
  for (const note of notes) {
    const matchingTags = getMatchingProjectTypeTagsOnNote(note, projectTypeTags)
    for (const tag of matchingTags) {
      const np = new Project(note, tag, true, nextActionTags, sequentialTagResolved, false, ctorPrefs)
      byKey.set(makeProjectListCacheKey(note.filename ?? '', tag), np)
      added += 1
    }
  }

  const merged: Array<Project> = []
  for (const row of byKey.values()) {
    merged.push(calcReviewFieldsForProject(({ ...row }: any)))
  }
  await writeAllProjectsList(merged, scrollPosForRichList, skipUpdateDashboardIfOpen, config, skipRichProjectListIfOpen)
  logAllProjectsListDuration(
    'generateAllProjectsListPartialForChangedScopes',
    startTime,
    'updated',
    `(partial: added ${String(added)} row(s) from ${String(foldersToScan.length)} folder(s); list now ${String(merged.length)})`,
  )
  return merged
}

/**
 * Generate JSON representation of all project notes as Project objects that match the main folder and 'projectTypeTags' settings.
 * Uses an incremental merge from the Shared notes-changed-recently cache when safe; otherwise a full vault enumerate.
 * A full scan is forced at least every {@link MAX_AGE_BEFORE_FULL_SCAN_DAYS} days (and when baseline/fingerprint requires it).
 * A refresh (incremental when possible) runs when changed notes were last merged more than {@link MAX_AGE_BEFORE_REFRESH_HOURS} hours ago.
 * Not ordered in any particular way.
 * Output is written to file location set by `allProjectsListFilename`.
 * Note: Full enumerate can take between 600 and 3,333 ms/project for JGC's large vault in Sep 2026.
 * @author @jgclark
 * @param {any} configIn
 * @param {boolean} showProgressToUser - When true, shows the CommandBar progress dialog. Does not choose a thread. Default false.
 * @param {number} scrollPosForRichList - passed through to `writeAllProjectsList` for Rich list HTML scroll (pixels)
 * @param {boolean} skipUpdateDashboardIfOpen
 * @param {boolean} skipRichProjectListIfOpen
 * @param {boolean} forceFullGenerate - when true, always full enumerate (e.g. settings rebuild)
 * @returns {Promise<Array<Project>>} Object containing array of all Projects, the same as what was written to disk
 */
let generateAllProjectsListInFlight: ?Promise<Array<Project>> = null

/**
 * One full or incremental rebuild at a time. A second caller waits for the run already
 * in progress. Starting another scan here never reaches the list write, so the age check
 * stays stale and the next Dashboard open starts yet another scan.
 */
export async function generateAllProjectsList(
  configIn: any,
  showProgressToUser: boolean = false,
  scrollPosForRichList: number = 0,
  skipUpdateDashboardIfOpen: boolean = false,
  skipRichProjectListIfOpen: boolean = false,
  forceFullGenerate: boolean = false,
): Promise<Array<Project>> {
  const alreadyRunning = generateAllProjectsListInFlight
  if (alreadyRunning) {
    logInfo('generateAllProjectsList', 'Already rebuilding allProjectsList; waiting for that run instead of starting another')
    return alreadyRunning
  }
  const run = generateAllProjectsListNow(
    configIn,
    showProgressToUser,
    scrollPosForRichList,
    skipUpdateDashboardIfOpen,
    skipRichProjectListIfOpen,
    forceFullGenerate,
  )
  generateAllProjectsListInFlight = run
  try {
    return await run
  } finally {
    if (generateAllProjectsListInFlight === run) generateAllProjectsListInFlight = null
  }
}

async function generateAllProjectsListNow(
  configIn: any,
  showProgressToUser: boolean = false,
  scrollPosForRichList: number = 0,
  skipUpdateDashboardIfOpen: boolean = false,
  skipRichProjectListIfOpen: boolean = false,
  forceFullGenerate: boolean = false,
): Promise<Array<Project>> {
  try {
    const config = configIn ? configIn : await getReviewSettings()
    if (!config) throw new Error('No config found. Stopping.')

    logDebug(
      'generateAllProjectsList',
      `starting with usePerspectives=${String(config.usePerspectives)} perspective='${config.perspectiveName ?? '-'}' foldersToInclude=[${String(config.foldersToInclude)}] foldersToIgnore=[${String(config.foldersToIgnore)}] forceFull=${String(forceFullGenerate)}`,
    )

    if (!forceFullGenerate && shouldPartialIncludeChangedScopes(config)) {
      logInfo('generateAllProjectsList', `Union fingerprint changed; adding folders that are new to changed scopes`)
      return await generateAllProjectsListPartialForChangedScopes(
        config,
        showProgressToUser,
        scrollPosForRichList,
        skipUpdateDashboardIfOpen,
        skipRichProjectListIfOpen,
      )
    }

    if (!shouldUseFullAllProjectsGenerate(config, forceFullGenerate)) {
      logInfo('generateAllProjectsList', `Using incremental merge (Shared notes-changed-recently + local backstop)`)
      return await generateAllProjectsListIncremental(
        config,
        showProgressToUser,
        scrollPosForRichList,
        skipUpdateDashboardIfOpen,
        skipRichProjectListIfOpen,
      )
    }

    const startTime = moment().toDate()

    // Get all project notes as Project instances
    const projectInstances = await getAllMatchingProjects(config, showProgressToUser)
    logInfo('generateAllProjectsList', `enumerated ${projectInstances.length} project instance(s) from ${String(lastEnumeratedFolderCount)} folders (full scan)`)

    // Diagnostic: Project Generation Log (gated by _logTimer / DEV). Remove after v2.1.0.
    if (config._logTimer === true || config._logLevel === 'DEV') {
      const logNote: ?TNote = await getOrMakeRegularNoteInFolder('Project Generation Log', '@Meta')
      if (logNote) {
        const perspName = config.usePerspectives ? config.perspectiveName : '_no_'
        const newLogLine = `${new Date().toLocaleString().slice(0, 17)}: Reviews: (generateAllProjectsList with ${perspName} perspective) -> ${projectInstances.length} Project(s) generated, in ${timer(startTime)}`
        smartPrependPara(logNote, newLogLine, 'list')
      }
    }

    await writeAllProjectsList(projectInstances, scrollPosForRichList, skipUpdateDashboardIfOpen, config, skipRichProjectListIfOpen, {
      mergedAt: startTime.getTime(),
      fullScanAt: startTime.getTime(),
    })
    const perProjectMs =
      projectInstances.length > 0 ? Math.round((moment().toDate() - startTime) / projectInstances.length) : 0
    logAllProjectsListDuration(
      'generateAllProjectsList',
      startTime,
      'rebuilt',
      `(full: ${String(projectInstances.length)} projects from ${String(lastEnumeratedFolderCount)} folders @ ${String(perProjectMs)}ms/project)`,
    )
    return projectInstances
  } catch (error) {
    logError('generateAllProjectsList', JSP(error))
    return []
  }
}

/**
 * Sync: re-parse every snapshot row into Project instances (or keep stale row if note missing).
 * Safe for `runSyncWorkOnAsyncThread` (read-only; migrate flag is false). `showLoading` is allowed.
 * @param {Array<any>} snapshotRows
 * @param {Array<string>} nextActionTags
 * @param {string} sequentialTagResolved
 * @param {ProjectConstructorPrefs} ctorPrefs
 * @param {boolean} showProgressToUser
 * @returns {{ rebuilt: Array<Project>, keptStale: number }}
 */
function recalculateProjectsFromSnapshotSync(
  snapshotRows: Array<any>,
  nextActionTags: Array<string>,
  sequentialTagResolved: string,
  ctorPrefs: ProjectConstructorPrefs,
  showProgressToUser: boolean,
): { rebuilt: Array<Project>, keptStale: number } {
  const rebuilt: Array<Project> = []
  let keptStale = 0
  const total = snapshotRows.length
  let loadingShown = false
  try {
    if (showProgressToUser && total > 0) {
      CommandBar.showLoading(true, `Rescanning project list\n0/${String(total)}`, 0)
      loadingShown = true
    }
    let index = 0
    for (const row of snapshotRows) {
      index += 1
      const filename = typeof row?.filename === 'string' ? row.filename : ''
      if (loadingShown) {
        const label =
          (typeof row?.title === 'string' && row.title.trim() !== '')
            ? row.title.trim()
            : (filename !== '' ? getFolderDisplayName(getFolderFromFilename(filename)) : `item ${String(index)}`)
        CommandBar.showLoading(true, `Rescanning project list\n${String(index)}/${String(total)}\n${label}`, index / total)
      }
      if (filename === '') {
        logWarn('recalculateAllProjectsListItems', `Skipping row with no filename`)
        continue
      }
      const note = getNoteFromFilename(filename)
      if (!note) {
        logWarn('recalculateAllProjectsListItems', `Couldn't load '${filename}'; keeping previous list row`)
        rebuilt.push(calcReviewFieldsForProject({ ...row }))
        keptStale += 1
        continue
      }
      // checkEditor false: this loop runs inside runOnAsyncThread, which must not touch Editor.
      rebuilt.push(new Project(
        note,
        getLeadingProjectTag(row),
        false,
        nextActionTags,
        sequentialTagResolved,
        false,
        ctorPrefs,
      ))
    }
  } finally {
    if (loadingShown) {
      CommandBar.showLoading(false)
    }
  }
  return { rebuilt, keptStale }
}

/**
 * Re-parse every note already stored in allProjectsList.json using current next-action and progress-calculation settings.
 * Does not enumerate the vault (unlike {@link generateAllProjectsList}). If the list file is missing or empty, falls back to a full generate.
 * Note: This is taking 577ms/project for JGC in Sep 2026
 * Heavy re-parse runs on an async thread when NotePlan supports it (3.21.3+).
 * @author @jgclark
 * @param {ReviewConfig} configIn
 * @param {boolean} showProgressToUser - When true, shows the CommandBar progress dialog. Does not choose a thread. Default false.
 * @param {number} scrollPosForRichList - passed through to `writeAllProjectsList` for Rich list HTML scroll (pixels)
 * @param {boolean} skipUpdateDashboardIfOpen
 * @param {boolean} skipRichProjectListIfOpen
 * @returns {Promise<Array<Project>>} Project instances written to disk
 */
export async function recalculateAllProjectsListItems(
  configIn: ReviewConfig,
  showProgressToUser: boolean = false,
  scrollPosForRichList: number = 0,
  skipUpdateDashboardIfOpen: boolean = false,
  skipRichProjectListIfOpen: boolean = false,
): Promise<Array<Project>> {
  try {
    const config = configIn ? configIn : await getReviewSettings()
    if (!config) throw new Error('No config found. Stopping.')

    const startTime = moment().toDate()
    const snapshotRows = loadRawAllProjectsListSnapshot()
    if (snapshotRows.length === 0) {
      logInfo('recalculateAllProjectsListItems', `No existing allProjects list rows; falling back to full generate`)
      return await generateAllProjectsList(config, showProgressToUser, scrollPosForRichList, skipUpdateDashboardIfOpen, skipRichProjectListIfOpen)
    }

    logInfo('recalculateAllProjectsListItems', `Recalculating ${String(snapshotRows.length)} existing allProjects list item(s)`)
    const sequentialTagResolved = config.sequentialTag ? config.sequentialTag : SEQUENTIAL_TAG_DEFAULT
    const nextActionTags = config.nextActionTags ?? []
    const ctorPrefs = projectConstructorPrefsFromReviewConfig(config)
    // Side-channel: do not return large Project arrays from runOnAsyncThread.
    let recalcHolder: ?{ rebuilt: Array<Project>, keptStale: number } = null
    await runSyncWorkOnAsyncThread('recalculateAllProjectsListItems', () => {
      recalcHolder = recalculateProjectsFromSnapshotSync(snapshotRows, nextActionTags, sequentialTagResolved, ctorPrefs, showProgressToUser)
      return true
    })
    const { rebuilt, keptStale } =
      recalcHolder != null
        ? recalcHolder
        : recalculateProjectsFromSnapshotSync(snapshotRows, nextActionTags, sequentialTagResolved, ctorPrefs, showProgressToUser)
    if (recalcHolder == null) {
      logWarn('recalculateAllProjectsListItems', `- async result missing; recalculated on main thread`)
    }

    await writeAllProjectsList(rebuilt, scrollPosForRichList, skipUpdateDashboardIfOpen, config, skipRichProjectListIfOpen)
    logAllProjectsListDuration('recalculateAllProjectsListItems', startTime, 'updated', `(recalculated ${String(rebuilt.length)} existing items @ ${String(Math.round((moment().toDate() - startTime) / rebuilt.length))}ms/project; kept stale ${String(keptStale)})`)
    return rebuilt
  } catch (error) {
    logError('recalculateAllProjectsListItems', JSP(error))
    if (showProgressToUser) {
      CommandBar.showLoading(false)
    }
    return []
  }
}

/**
 * Write the list of project instances to the allProjects list file.
 * The list's details (see {@link AllProjectsListMeta}) are written in the same file. After a successful save: refreshes the Rich project list (if open), then by default invokes Dashboard PROJ* refresh via {@link updateDashboardIfOpen}.
 *
 * **Same-plugin invoke race (Dashboard bundle):** When this code runs inside the Dashboard plugin (e.g. HTML bridge completing a PROJ* task), `updateDashboardIfOpen` uses `DataStore.invokePluginCommandByName('refreshSectionsByCode', 'jgclark.Dashboard', ...)`.
 * That can return before the webview refresh finishes. The bridge may then send `UPDATE_DATA` using a snapshot taken *before* the refresh, overwriting merged PROJ* data so the new next-action never appears even though `allProjectsList.json` is correct.
 * Callers in that situation pass `skipUpdateDashboardIfOpen: true` and run `refreshSectionsByCode` **in-process** after this function returns (see Dashboard `projectsListSync.js`).
 *
 * @author @jgclark
 * @param {Array<Project>} projectInstances - List of project instances to write
 * @param {number} scrollPosForRichList - Rich Project List HTML scroll (pixels) when `updateRichProjectListIfOpen` runs
 * @param {boolean} skipUpdateDashboardIfOpen - when true, skip `updateDashboardIfOpen` so the caller can refresh Dashboard synchronously (avoids the race above). Default false for normal Reviews-driven writes.
 * @param {ReviewConfig | null} configForMetadata - when set, records that the list covers this config's perspective and folders. When null, keeps what was recorded before.
 * @param {boolean} skipRichProjectListIfOpen - when true, skip `updateRichProjectListIfOpen` (caller will render once in-process, e.g. `generateProjectListsAndRenderIfOpen`)
 * @param {AllProjectsListTimes} times - set only by a full scan or incremental merge. Other writes must leave it out, or notes changed since the last merge would be missed.
 */
export async function writeAllProjectsList(
  projectInstances: Array<Project>,
  scrollPosForRichList: number = 0,
  skipUpdateDashboardIfOpen: boolean = false,
  configForMetadata: ?ReviewConfig = null,
  skipRichProjectListIfOpen: boolean = false,
  times: AllProjectsListTimes = {},
): Promise<void> {
  try {
    if (!Array.isArray(projectInstances)) {
      logError('writeAllProjectsList', `Refusing to write: expected array of projects, got ${typeof projectInstances}`)
      return
    }
    // write summary to allProjects JSON file, using a replacer to suppress .note
    logDebug('writeAllProjectsList', `Writing ${projectInstances.length} projects to ${allProjectsListFilename} ...`)
    const writtenAt = Date.now()
    const metaWithTimes: AllProjectsListMeta = { ...readListMeta(), ...times, writtenAt }
    const meta = configForMetadata ? withCoverageFromConfig(metaWithTimes, configForMetadata) : metaWithTimes
    const fileContent = `{"version":${String(ALL_PROJECTS_LIST_FILE_VERSION)},"meta":${JSON.stringify(meta)},\n"projects":${stringifyProjectObjects(projectInstances)}}`
    const res = DataStore.saveData(fileContent, allProjectsListFilename, true)

    // If this appears to have worked:
    // - note when this device last merged, if it did
    // - refresh Rich Project List if open first (Reviews re-render completes before next step)
    // - then update Dashboard PROJ* sections if open (so Dashboard reflects the same JSON after P+R UI)
    if (res) {
      if (times.mergedAt != null) {
        DataStore.setPreference(localMergeTimePrefName, times.mergedAt)
      }
      logDebug('writeAllProjectsList', `- done at ${String(writtenAt)}`)

      // Order matters: Rich list first, then Dashboard - avoids stale PROJ*; refreshSomeSections does not write JSON (no loop).
      if (!skipRichProjectListIfOpen) {
        await updateRichProjectListIfOpen(scrollPosForRichList)
      }
      if (!skipUpdateDashboardIfOpen) {
        await updateDashboardIfOpen()
      }
    } else {
      throw new Error(`Error writing JSON to '${allProjectsListFilename}'`)
    }
  } catch (error) {
    logError('writeAllProjectsList', JSP(error))
  }
}

/**
 * Update the Project object in allProjects list with matching filename
 * @author @jgclark
 * @param {Project} projectToUpdate
 */
export async function updateProjectInAllProjectsList(projectToUpdate: Project): Promise<void> {
  const startTime = moment().toDate()
  try {
    const allProjects = await getAllProjectsFromList()
    logDebug('updateProjectInAllProjectsList', `Starting with ${allProjects.length} projectInstances`)

    // find the Project with matching filename
    const projectIndex = allProjects.findIndex((project) => project.filename === projectToUpdate.filename)
    if (projectIndex === -1) {
      logWarn('updateProjectInAllProjectsList', `- couldn't find project with filename '${projectToUpdate.filename}' to update`)
      // logAllProjectsListDuration('updateProjectInAllProjectsList', startTime, 'updated', `(skipped; '${projectToUpdate.filename}' not in list)`)
      return
    }
    allProjects[projectIndex] = projectToUpdate
    logDebug('updateProjectInAllProjectsList', `- will update project #${String(projectIndex+1)} filename ${projectToUpdate.filename}`)

    // write to allProjects JSON file
    await writeAllProjectsList(allProjects)
    logDebug('updateProjectInAllProjectsList', `- done writing to allProjects list 🔸`)
    logAllProjectsListDuration('updateProjectInAllProjectsList', startTime, 'updated', `(replaced '${projectToUpdate.filename}'; list now ${String(allProjects.length)})`)
  } catch (error) {
    logError('updateProjectInAllProjectsList', JSP(error))
    // logAllProjectsListDuration('updateProjectInAllProjectsList', startTime, 'updated', `(error)`)
  }
}

/**
 * Get all Project object instances from JSON list of all available project notes. Doesn't come ordered.
 * First checks when changed notes were last merged into the list, and refreshes it if more than 'MAX_AGE_BEFORE_REFRESH_HOURS' hours ago.
 * @author @jgclark
 * @returns {Promise<Array<Project>>} allProjects Object, the same as what is written to disk
 */
export async function getAllProjectsFromList(): Promise<Array<Project>> {
  try {
    logDebug('getAllProjectsFromList', `Starting ...`)
    const config = await getReviewSettings()
    const startTime = moment().toDate()
    if (!config) {
      logError('getAllProjectsFromList', 'No Reviews config found')
      logAllProjectsListDuration('getAllProjectsFromList', startTime, 'accessed', `(no Reviews config)`)
      return []
    }
    let projectInstances: Array<Project>

    // Check if file exists and is fresh enough
    if (shouldRegenerateAllProjectsList(config)) {
      if (DataStore.fileExists(allProjectsListFilename)) {
        const fileAgeHours = (getListAgeMs(readListMeta()) / MS_PER_HOUR).toFixed(2)
        logDebug('getAllProjectsFromList', `- Regenerating allProjects list (age ${fileAgeHours}h, corrupt file, and/or perspective change)`)
      } else {
        logDebug('getAllProjectsFromList', `- Generating allProjects list as can't find it`)
      }
      // Show the progress dialog. Skip Rich/Dashboard side effects (callers refresh UI themselves).
      projectInstances = await generateAllProjectsList(config, true, 0, true, true)
      // If regenerate failed (returns []), keep the on-disk list so callers do not see a sudden empty Rich list.
      if (projectInstances.length === 0) {
        const fallback = loadRawAllProjectsListSnapshot()
        if (fallback.length > 0) {
          logWarn(
            'getAllProjectsFromList',
            `Regenerate returned 0 projects but on-disk list has ${String(fallback.length)}; using disk snapshot`,
          )
          projectInstances = fallback.map((project) => calcReviewFieldsForProject(project))
        }
      }
    } else {
      // Read from the list
      const fileAgeHours = (getListAgeMs(readListMeta()) / MS_PER_HOUR).toFixed(2)
      logDebug('getAllProjectsFromList', `- Reading from current allProjectsList (as only ${fileAgeHours} hours old)`)
      const content = DataStore.loadData(allProjectsListFilename, true) ?? `${ERROR_READING_PLACEHOLDER} ${allProjectsListFilename}>`
      const parsed = parseAllProjectsListFileContent(content)
      if (parsed === null) {
        logWarn('getAllProjectsFromList', `allProjectsList.json is not a valid array; regenerating`)
        projectInstances = await generateAllProjectsList(config, true, 0, true, true)
      } else {
        // Make objects from this (except .note)
        // Date fields (startDate, dueDate, etc.) are stored as ISO strings (YYYY-MM-DD) and left as strings
        projectInstances = parsed
        // Recalculate review fields for all projects since nextReviewDays may be stale
        logDebug('getAllProjectsFromList', `- Recalculating review fields for ${projectInstances.length} projects loaded from JSON`)
        projectInstances = projectInstances.map((project) => calcReviewFieldsForProject(project))
        projectInstances = await backfillMissingStatusHashtagsIfNeeded(projectInstances, config)
      }
    }
    logTimer(`getAllProjectsFromList`, startTime, `- read ${projectInstances.length} Projects from allProjects list`)
    logAllProjectsListDuration('getAllProjectsFromList', startTime, 'accessed', `(${String(projectInstances.length)} projects)`)

    return projectInstances
  }
  catch (error) {
    logError('getAllProjectsFromList', error.message)
    return []
  }
}

/**
 * Get the Project object instance from JSON list that matches by filename.
 * @author @jgclark
 * @param {string} filename
 * @returns {?Project}
 */
export async function getSpecificProjectFromList(filename: string): Promise<?Project> {
  try {
    logDebug('getSpecificProjectFromList', `Starting with filename '${filename}' ...`)
    const allProjects = await getAllProjectsFromList() ?? []
    logDebug('getSpecificProjectFromList', `- for ${allProjects.length} projects`)

    // find the Project with matching filename
    const projectInstance: ?Project = allProjects.find((project) => project.filename === filename)
    logDebug(`getSpecificProjectFromList`, `- read ${String(allProjects.length)} Projects from allProjects list`)
    return projectInstance
  }
  catch (error) {
    logError(pluginJson, `getSpecificProjectFromList: ${error.message}`)
    return null
  }
}

/**
 * Resolve a project note from a Rich-list filename without creating a new empty note.
 * After complete/cancel + archive, the list can still hold the pre-move path; try that path,
 * then the same path under `@Archive/`, then the note title (searching all folders).
 * @param {string} filename - Filename from the Rich list click payload
 * @returns {?TNote} Existing note, or null if it cannot be found
 */
export function resolveProjectNoteFromListFilename(filename: string): ?TNote {
  if (!filename) {
    return null
  }
  const direct = getNoteFromFilename(filename)
  if (direct) {
    return direct
  }
  if (!filename.startsWith('@Archive/')) {
    const archived = getNoteFromFilename(`@Archive/${filename}`)
    if (archived) {
      return archived
    }
  }
  const titleGuess = filename.split('/').pop()?.replace(RE_NOTE_FILE_EXTENSION, '') ?? ''
  if (titleGuess === '') {
    return null
  }
  const byTitle = DataStore.projectNoteByTitle(titleGuess, true, true)
  if (byTitle && byTitle.length > 0) {
    const archivedMatch = byTitle.find((n) => (n.filename ?? '').startsWith('@Archive/'))
    return archivedMatch ?? byTitle[0]
  }
  return null
}

/**
 * Filter the list of Projects by finished/paused/due/status according to config.
 * Used by filterAndSortProjectsList(); can be used when only filtering is needed.
 * When useProjectStatus is on: skip finished/paused switches; optionally apply hiddenStatusTags
 * (Rich list passes skipStatusMembershipFilter so completed/paused rows stay in the DOM for client toggles).
 * @param {Array<Project>} projectInstancesIn projects to filter (e.g. from getAllProjectsFromList)
 * @param {ReviewConfig} config
 * @param {boolean?} dedupeList? (Optional, default is false)
 * @param {{ skipStatusMembershipFilter?: boolean }?} options
 * @returns {Promise<Array<Project>>} filtered projects (unsorted)
 */
export async function filterProjectsList(
  projectInstancesIn: Array<Project>,
  config: ReviewConfig,
  dedupeList?: boolean = false,
  options?: { skipStatusMembershipFilter?: boolean } = {},
): Promise<Array<Project>> {
  try {
    let projectInstances = projectInstancesIn
    const useProjectStatus = config.useProjectStatus === true
    const skipStatusMembership = options?.skipStatusMembershipFilter === true

    if (useProjectStatus) {
      // Status hashtag toggles replace finished/paused; membership filter for Markdown / non-Rich callers
      if (!skipStatusMembership) {
        const hiddenStatusTags: Array<string> = Array.isArray(config.hiddenStatusTags) ? config.hiddenStatusTags : []
        if (hiddenStatusTags.length > 0) {
          projectInstances = projectInstances.filter((pi) => !hiddenStatusTags.includes(getProjectStatusHashtagForFilter(pi)))
          logDebug('filterProjectsList', `- after filtering hidden status tags, ${projectInstances.length} projects`)
        }
      }
    } else {
      // Filter out finished projects if required
      const displayFinished = config.displayFinished ?? false
      if (!displayFinished) {
        projectInstances = projectInstances.filter((pi) => !isProjectFinished(pi))
        logDebug('filterProjectsList', `- after filtering out finished, ${projectInstances.length} projects`)
      }

      // Filter out paused projects if required
      const displayPaused = config.displayPaused ?? true
      if (!displayPaused) {
        projectInstances = projectInstances.filter((pi) => !pi.isPaused)
        logDebug('filterProjectsList', `- after filtering out paused, ${projectInstances.length} projects`)
      }
    }

    // Filter out non-due projects if required
    const displayOnlyDue = config.displayOnlyDue ?? false
    if (displayOnlyDue) {
      projectInstances = projectInstances.filter((pi) => pi.nextReviewDays <= 0)
      logDebug('filterProjectsList', `- after filtering out non-due, ${projectInstances.length} projects`)
    }

    // Dedupe the list if required
    if (dedupeList) {
      // Remove repeated projects with the same filename (keeping the first occurrence)
      const seenFilenames = new Set < string > ()
      projectInstances = projectInstances.filter((pi) => {
        if (seenFilenames.has(pi.filename ?? '')) {
          return false
        } else {
          seenFilenames.add(pi.filename ?? '')
          return true
        }
      })
      logDebug('filterAndSortProjectsList', `- after deduplication, ${projectInstances.length} projects`)
    }
    return projectInstances
  }
  catch (error) {
    logError('filterProjectsList', `error: ${error.message}`)
    return []
  }
}

/**
 * Sort a list of Projects by config-driven keys (see buildSortingSpecification), unless overridden by parameter 'sortingOrder'.
 * Mutates each project to add projectTagOrder (index in config.projectTypeTags for firstTag sort; for debug logging otherwise).
 * @param {Array<Project>} projectInstances projects to sort (e.g. from filterProjectsList)
 * @param {ReviewConfig} config
 * @param {Array<string>?} sortingOrder array of field names to sort by; if given overrides the default sorting order from the Reviews plugin. (Optional)
 * @returns {Array<Project>} sorted projects
 */
export function sortProjectsList(
  projectInstances: Array<Project>,
  config: ReviewConfig,
  sortingOrder: Array<string> = [],
): Array<Project> {
  // logDebug('sortProjectsList', `Starting with input sortingOrder: [${String(sortingOrder)}]`)
  const projectTypeTagsForOrder =
    config.projectTypeTags != null && typeof config.projectTypeTags === 'string' ? [config.projectTypeTags] : (config.projectTypeTags ?? [])
  // Set projectTagOrder (sort key for firstTag mode: order matches config.projectTypeTags); now declared on the Project class
  projectInstances.forEach((pi) => {
    // $FlowFixMe[incompatible-type]
    pi.projectTagOrder = projectTypeTagsForOrder.indexOf(getLeadingProjectTag(pi))
  })

  const sortingSpecification = (sortingOrder.length > 0) ? sortingOrder : buildSortingSpecification(config)
  // logDebug('sortProjectsList', `- sorting by ${String(sortingSpecification)}`)
  const sortedProjectInstances = sortListBy(projectInstances, sortingSpecification)
  return sortedProjectInstances
}

/**
 * True when a filename is inside the active perspective's folders and teamspaces.
 * Used to narrow a union list down to the perspective on screen.
 * @param {string} filename
 * @param {ReviewConfig} config
 * @returns {boolean}
 */
function filenameMatchesActivePerspective(filename: string, config: ReviewConfig): boolean {
  if (filename === '') return false
  const filteredFolderListWithoutSubdirs = getFilteredFolderListWithoutSubdirs(config)
  const folderFiltered = filterProjectNotesByFolders(
    // $FlowFixMe[incompatible-type] only filename is read
    ([{ filename }]: any),
    filteredFolderListWithoutSubdirs,
    getEffectiveFoldersToIgnore(config.foldersToIgnore ?? []),
  )
  if (folderFiltered.length === 0) return false
  if (config.usePerspectives && config.includedTeamspaces && config.includedTeamspaces.length > 0) {
    const parsed = parseTeamspaceFilename(filename)
    const teamspaceFiltered = filterProjectNotesByTeamspaces(
      // $FlowFixMe[incompatible-type] teamspace filter reads isTeamspaceNote and teamspaceID
      ([{ filename, isTeamspaceNote: parsed.isTeamspace === true, teamspaceID: parsed.teamspaceID }]: any),
      config.includedTeamspaces,
    )
    if (teamspaceFiltered.length === 0) return false
  }
  return true
}

/**
 * Filter and sort the list of Projects. Used by renderProjectLists().
 * @param {ReviewConfig} config
 * @param {string?} tag to filter by (optional)
 * @param {Array<string>?} sortingOrder array of field names to sort by; if given overrides the default sorting order from the Reviews plugin. (Optional)
 * @param {boolean?} dedupeList if true, deduplicate the list by removing projects with multiple 'tags'. (Optional, default is false)
 * @param {{ skipStatusMembershipFilter?: boolean }?} filterOptions - Rich list sets skipStatusMembershipFilter so status toggles can show/hide client-side
 * @returns {Promise<[Array<Project>, number]>} [sorted projects, count after tag filter only - i.e. length before folder/due/paused/dedupe filters; use tuple[0].length for rows in the sorted list]
 */
export async function filterAndSortProjectsList(
  config: ReviewConfig,
  tag: string = '',
  sortingOrder: Array<string> = [],
  dedupeList?: boolean = false,
  filterOptions?: { skipStatusMembershipFilter?: boolean } = {},
): Promise<[Array<Project>, number]> {
  const allProjectInstances = await getAllProjectsFromList()
  logInfo('filterAndSortProjectsList', `Starting with tag '${tag}' for ${allProjectInstances.length} projects`)
  
  // Filter out projects that are not tagged with the tag
  let projectInstancesForTag = (tag !== '')
    ? allProjectInstances.filter((pi) => pi.allProjectTags.includes(tag))
    : allProjectInstances

  if (usesAllPerspectivesUnion(config)) {
    projectInstancesForTag = projectInstancesForTag.filter((project) => filenameMatchesActivePerspective(project.filename ?? '', config))
    logDebug('filterAndSortProjectsList', `- after active perspective filter: ${String(projectInstancesForTag.length)} projects`)
  }

  const filteredProjectList = await filterProjectsList(projectInstancesForTag, config, dedupeList, filterOptions)

  const sortedProjectList = sortProjectsList(filteredProjectList, config, sortingOrder) 
  logInfo('filterAndSortProjectsList', `- filtered ${filteredProjectList.length} projects, sorted ${sortedProjectList.length} projects (before perspective filters: ${String(projectInstancesForTag.length)})`)
  return [sortedProjectList, projectInstancesForTag.length]
}

//-------------------------------------------------------------------------------

/**
 * Update the allProjects list after completing a review or completing/cancelling a whole project.
 * Persists via {@link writeAllProjectsList}, which normally notifies Dashboard. Will notify Dashboard to update itself unless skipped (see below).
 * Note: Called by nextReview, skipReview, skipReviewForNote, completeProject, cancelProject, pauseProject, finishReview, plus Dashboard when completing/cancelling items in project next-action items.
 *
 * Loads the on-disk list directly (no age/perspective regenerate). A stale list or a Home→Review
 * perspective stamp must not turn finish-review into a full vault scan; only the changed row is rebuilt.
 * Full regenerate remains the fallback when the note is in scope but cannot be added incrementally.
 *
 * **`options.skipUpdateDashboardIfOpen`:** When the Dashboard HTML bridge calls this after `REMOVE_LINE_FROM_JSON`, pass `{ skipUpdateDashboardIfOpen: true }` so `writeAllProjectsList` does not call `updateDashboardIfOpen`.
 * The bridge then calls `refreshSectionsByCode` in-process so PROJ* merges complete before `processActionOnReturn` re-fetches shared data and sends `UPDATE_DATA` (avoids same-plugin invoke ordering; see `writeAllProjectsList` JSDoc).
 *
 * @author @jgclark
 * @param {string} filename of note that has been updated
 * @param {boolean} simplyDelete the project line?
 * @param {ReviewConfig} config
 * @param {number} scrollPosForRichList - Rich list HTML scroll when list is refreshed after write (default 0)
 * @param {AllProjectsListWriteOptions} options - optional; use `skipUpdateDashboardIfOpen: true` only from Dashboard list-sync path after PROJ* line changes. Use `skipRichProjectListIfOpen: true` when the caller will render the Rich list in-process.
 */
export async function updateAllProjectsListAfterChange(
  filename: string,
  simplyDelete: boolean,
  config: ReviewConfig,
  scrollPosForRichList: number = 0,
  options?: AllProjectsListWriteOptions,
): Promise<void> {
  const startTime = moment().toDate()
  try {
    if (filename === '') {
      throw new Error('Empty filename passed')
    }
    logInfo('updateAllProjectsListAfterChange', `--------- ${simplyDelete ? 'simplyDelete' : 'update'} for '${filename}'`)

    // Snapshot only -- getAllProjectsFromList would regenerate when age > 23h or perspective stamp differs.
    let allProjects = loadAllProjectsListForMutation()

    // Find right project to update
    const reviewedProject = allProjects.find((project) => project.filename === filename)
    if (!reviewedProject) {
      // simplyDelete after archive: list may already lack the pre-move path (or regenerate just failed).
      // Do not kick off another generate -- that can return [] and empty the Rich list.
      if (simplyDelete) {
        logWarn(
          'updateAllProjectsListAfterChange',
          `Couldn't find '${filename}' to delete in allProjects list; nothing to remove`,
        )
        logAllProjectsListDuration('updateAllProjectsListAfterChange', startTime, 'updated', `(skipped delete; '${filename}' not in list)`)
        return
      }

      logDebug('updateAllProjectsListAfterChange', `Couldn't find '${filename}' to update in allProjects list; trying incremental add if in scope`)
      // After a move/archive the caller may still pass the old path; resolve under @Archive / by title.
      const noteForAdd = resolveProjectNoteFromListFilename(filename)
      const rawProjectTypeTags = config.projectTypeTags
      const projectTypeTags: Array<string> =
        rawProjectTypeTags != null && typeof rawProjectTypeTags === 'string'
          ? [rawProjectTypeTags]
          : Array.isArray(rawProjectTypeTags)
            ? rawProjectTypeTags
            : []
      // Only tags this note actually has. Trying every configured tag (#goal, #project, #area)
      // re-scans folders for tags that cannot match, and logged a warning per miss.
      const tagsOnNote =
        noteForAdd == null ? [] : getMatchingProjectTypeTagsOnNote(noteForAdd, projectTypeTags)
      const tagsToTry =
        noteForAdd == null
          ? []
          : tagsOnNote.length > 0
            ? tagsOnNote
            : projectTypeTags.length > 0
              ? []
              : getProjectTypeTagsFromNoteMetadata(noteForAdd)

      // Out of folder/Space/tag selection: regenerating cannot add the note either, so stop.
      // This is normal when finishing a review on a note outside the active perspective
      // (for example a teamspace note while Home only includes private "Home").
      if (noteForAdd) {
        const inScopeTags = tagsToTry.filter((tag) => isNoteInCurrentProjectSelection(noteForAdd, config, tag))
        if (inScopeTags.length === 0) {
          logInfo(
            'updateAllProjectsListAfterChange',
            `Note '${displayTitle(noteForAdd)}' is outside the current folder/Space/tag selection; project list left unchanged`,
          )
          logAllProjectsListDuration('updateAllProjectsListAfterChange', startTime, 'updated', `(skipped; outside current selection for '${filename}')`)
          return
        }

        let added = false
        for (const tag of inScopeTags) {
          if (await addNewProjectToAllProjectsListIfInScope(noteForAdd, tag, config, scrollPosForRichList, options)) {
            added = true
          }
        }
        if (added) {
          logAllProjectsListDuration('updateAllProjectsListAfterChange', startTime, 'updated', `(incrementally added '${filename}')`)
          return
        }
      }

      logWarn('updateAllProjectsListAfterChange', `Incremental add failed while note appears in scope; will regenerate whole list.`)
      await generateAllProjectsList(config, false, scrollPosForRichList)
      logAllProjectsListDuration('updateAllProjectsListAfterChange', startTime, 'updated', `(delegated to full rebuild for '${filename}')`)
      return
    }

    const reviewedTitle = reviewedProject.title ?? ERROR_FILENAME_PLACEHOLDER
    logInfo('updateAllProjectsListAfterChange', `- Found '${reviewedTitle}' to update in allProjects list`)

    let updatedProject: ?Project = null
    // add updated item back into the list (unless we simply need to delete)
    if (!simplyDelete) {
      // Use teamspace-aware resolution (same idea as @helpers/NPParagraph completeItem). DataStore.noteByFilename(filename, 'Notes')
      // without teamspaceID returns null for teamspace paths, so we used to return early without writeAllProjectsList - leaving allProjectsList.json stale and PROJACT without the new next action.
      const reviewedNote = getNoteFromFilename(filename)
      if (!reviewedNote) {
        logWarn('updateAllProjectsListAfterChange', `Couldn't load note '${filename}' via getNoteFromFilename; not changing allProjects list`)
        // logAllProjectsListDuration('updateAllProjectsListAfterChange', startTime, 'updated', `(skipped; could not load '${filename}')`)
        return
      }
      // Force-refresh so just-written status: / completed: are visible (false was leaving stale attrs).
      DataStore.updateCache(reviewedNote, true)
      updatedProject = new Project(
        reviewedNote,
        getLeadingProjectTag(reviewedProject),
        true,
        config.nextActionTags,
        config.sequentialTag ?? SEQUENTIAL_TAG_DEFAULT,
        false,
        projectConstructorPrefsFromReviewConfig(config),
      )
      // Ensure statusHashtag is set even if frontmatterAttributes lagged during construct.
      syncStatusHashtagOnProjectFromNote(updatedProject, reviewedNote)
      logInfo(
        'updateAllProjectsListAfterChange',
        `- Built updated Project '${reviewedTitle}' for list (statusHashtag=${String(updatedProject.statusHashtag || '')})`,
      )
    }

    // Remove old row, then append rebuilt Project (if any), then persist - only after we know we can load the note for updates.
    allProjects = allProjects.filter((project) => project.filename !== filename)
    logInfo('updateAllProjectsListAfterChange', `- Removed '${reviewedTitle}' from in-memory list before re-add`)

    if (updatedProject) {
      allProjects.push(updatedProject)
      logInfo('updateAllProjectsListAfterChange', `- Added Project '${reviewedTitle}'`)
    }
    // re-form the file. null configForMetadata: do not stamp active perspective onto a list that may
    // still be from another scope (avoids hiding a needed full regenerate on the next list open).
    await writeAllProjectsList(allProjects, scrollPosForRichList, options?.skipUpdateDashboardIfOpen === true, null, options?.skipRichProjectListIfOpen === true)
    // logInfo('updateAllProjectsListAfterChange', `- done writing ${allProjects.length} items to updated list 🔸`)
    logAllProjectsListDuration('updateAllProjectsListAfterChange', startTime, 'updated', `(${simplyDelete ? 'deleted' : 'replaced'} '${filename}'; list now ${String(allProjects.length)})`)
  }
  catch (error) {
    logError('updateAllProjectsListAfterChange', JSP(error))
    // logAllProjectsListDuration('updateAllProjectsListAfterChange', startTime, 'updated', `(error)`)
  }
}

//-------------------------------------------------------------------------------

/**
 * Work out the next note to review (if any).
 * Note: v2, using the allProjects JSON file (not ordered but detailed), rather than the older full-review-list
 * Note: there is now a multi-note variant of this below
 * @author @jgclark
 * @return { ?TNote } next note to review (if any)
 */
export async function getNextNoteToReview(): Promise<?TNote> {
  try {
    logDebug(pluginJson, `getNextNoteToReview() starting ...`)
    const config: ?ReviewConfig = await getReviewSettings()
    if (!config) { throw new Error('Stopping as I can\'t get the Review settings.') }

    // Get all available Projects -- not filtering by projectTag here
    const [allProjectsSorted, _numberProjectsUnfiltered] = await filterAndSortProjectsList(config)

    if (!allProjectsSorted || allProjectsSorted.length === 0) {
      // Depending where this is called from, this may be quite possible or more of an error. With Perspective, review this.
      logInfo('getNextNoteToReview', '- No active projects found, so stopping.')
      return null
    }
    logDebug('getNextNoteToReview', `- ${allProjectsSorted.length} in projects list`)

    // Find first project ready for review
    const nextProject = findFirstReadyProject(allProjectsSorted)
    if (nextProject) {
      const thisNoteFilename = nextProject.filename ?? ERROR_FILENAME_PLACEHOLDER
      logDebug('getNextNoteToReview', `- Next to review -> '${thisNoteFilename}'`)
      const nextNote = DataStore.projectNoteByFilename(thisNoteFilename)
      if (!nextNote) {
        logWarn('getNextNoteToReview', `Couldn't find note '${thisNoteFilename}' -- please re-run Project Lists to ensure this is up to date`)
        return null
      } else {
        logDebug('getNextNoteToReview', `-> ${displayTitle(nextNote)}`)
        return nextNote
      }
    }

    // If we get here then there are no projects needed for review
    logInfo('getNextNoteToReview', `No notes ready or overdue for review 🎉`)
    return null
  } catch (error) {
    logError(pluginJson, `reviews/getNextNoteToReview: ${error.message}`)
    return null
  }
}

/**
 * Get list of the next Project(s) ready to review (if any).
 * Note: v2, using the allProjects JSON file (not ordered but detailed).
 * Note: This is a variant of the original singular version above, and is only used by jgclark.Dashboard/src/dataGenerationProjects.js
 * @author @jgclark
 * @param { number } numToReturn first n notes to return, or 0 indicating no limit. (Optional, default is 0)
 * @return { Array<Project> } next Projects to review, up to numToReturn. Can be an empty array. Note: not a TNote but Project object.
 */
export async function getNextProjectsToReview(numToReturn: number = 0): Promise<Array<Project>> {
  try {
    const config: ?ReviewConfig = await getReviewSettings(true)
    if (!config) {
      // Shouldn't get here, but this is a safety check.
      logDebug('reviews/getNextProjectsToReview', 'No config found, so assume jgclark.Reviews plugin is not installed. Stopping.')
      return []
    }
    logDebug('reviews/getNextProjectsToReview', `Called with numToReturn:${String(numToReturn)}`)

    // Get all available Projects -- not filtering by projectTag here
    const [allProjectsSorted, _numberProjectsUnfiltered] = await filterAndSortProjectsList(config)

    if (!allProjectsSorted || allProjectsSorted.length === 0) {
      logWarn('reviews/getNextProjectsToReview', `No active projects found, so stopping`)
      return []
    }

    // Find projects ready for review, avoiding duplicates
    const projectsToReview = findReadyProjects(allProjectsSorted, numToReturn)

    if (projectsToReview.length > 0) {
      logDebug('reviews/getNextProjectsToReview', `- Returning ${projectsToReview.length} project notes ready for review`)
    } else {
      logDebug('reviews/getNextProjectsToReview', `- No project notes ready for review 🎉`)
    }
    return projectsToReview
  }
  catch (error) {
    logError('reviews/getNextProjectsToReview', JSP(error))
    return []
  }
}

/**
 * Get list of all active Project(s). This is filtered according to the plugin settings, which may come from the Perspective set by the Dashboard.
 * It is sorted per buildSortingSpecification (folder when grouped, then first-tag / dates / title per displayOrder), unless sortingOrder is given instead.
 * If a project has multiple 'projectTags' it can appear multiple times in the list. If you don't want this (e.g. for Dashboard), then send flag 'dedupeList' to true.
 * @author @jgclark
 * @param { Array<string> } sortingOrder - array of field names to sort by; if given overrides the default sorting order from the Reviews plugin. (Optional)
 * @return { Array<Project> } all Projects for current perspective. Can be an empty array. Note: not a TNote but Project object.
 */
export async function getAllActiveProjects(
  sortingOrder: Array<string> = [],
  dedupeList: boolean = false,
): Promise<Array<Project>> {
  try {
    const config: ?ReviewConfig = await getReviewSettings(true)
    if (!config) {
      // Shouldn't get here, but this is a safety check.
      logDebug('reviews/getAllActiveProjects', 'No config found, so assume jgclark.Reviews plugin is not installed. Stopping.')
      return []
    }
    logDebug('reviews/getAllActiveProjects', `Starting for perspective ${config.perspectiveName}`)

    // Get all active Projects, filtered/sorted/deduped as specified according to the current perspective settings (which are overriden in config) and these parameters.
    const [allActiveProjectsSorted, _numberProjectsUnfiltered] = await filterAndSortProjectsList(config, '', sortingOrder, dedupeList)
    if (!allActiveProjectsSorted || allActiveProjectsSorted.length === 0) {
      logWarn('getNextNoteToReview', `No active projects found, so stopping`)
      return []
    }
    if (allActiveProjectsSorted.length > 0) {
      logDebug('reviews/getAllActiveProjects', `- Returning ${allActiveProjectsSorted.length} projects for current perspective`)
    } else {
      logDebug('reviews/getAllActiveProjects', `- No projects found for current perspective 🎉`)
    }
    return allActiveProjectsSorted
  }
  catch (error) {
    logError('reviews/getAllActiveProjects', JSP(error))
    return []
  }
}
