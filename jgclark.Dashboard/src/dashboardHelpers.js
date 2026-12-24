// @flow
//-----------------------------------------------------------------------------
// Dashboard plugin helper functions
// Last updated 2026-12-24 for v2.8.1 by @jgclark with Claude
//-----------------------------------------------------------------------------

import pluginJson from '../plugin.json'
import { WEBVIEW_WINDOW_ID } from './constants'
import { normaliseDashboardNumberSettings } from './dashboardSettings'
import { getDashboardSettingsDefaults } from './dashboardSettingsDefaults'
import { loadDashboardPluginSettings, saveDashboardPluginSettings } from './dashboardPluginSettings'
import { removeInvalidTagSections } from './dashboardSettingsClean'
import { hasAnyEnabledTagToShow } from './react/components/Section/sectionHelpers'
import { getActivePerspectiveNameSync, getCurrentlyAllowedFolders } from './perspectivesShared'
import { normalizePreferredWindowType } from './preferredWindowType'
import { parseSettings, validateAndFlattenMessageObject } from './shared'
import type { ValidatedData } from './shared'
import type {
  MessageDataObject,
  TActionButton,
  TActionOnReturn,
  TBridgeClickHandlerResult,
  TDashboardPluginSettings,
  TDashboardSettings,
  TDashboardLoggingConfig,
  TItemType,
  TLinkedNoteIconInfo,
  TNotePlanSettings,
  TParagraphForDashboard,
  TSection,
  TSectionCode,
  TSectionItem,
  TDialogSettingItem,
} from './types'
import { getNestedValue, setNestedValue, stringListOrArrayToArray } from '@helpers/dataManipulation'
import {
  getISODateStringFromYYYYMMDD,
  getTimeStringFromHM,
  getNPWeekStr,
  getTodaysDateHyphenated,
  includesScheduledFutureDate,
  isDailyDateStr,
  isMonthlyDateStr,
  isQuarterlyDateStr,
  isWeeklyDateStr,
  RE_ISO_DATE,
  RE_YYYYMMDD_DATE,
} from '@helpers/dateTime'
import { hasDueDate, thisWeekIsInStartDueWeekSpan, todayIsBetweenStartAndDueDate } from '@helpers/dueStartDates'
import { DEFAULT_NOTE_FILE_EXTENSION } from '@helpers/NPFileExtensions'
import { findNoteLinksForDisplay } from '@helpers/HTMLView'
import { clo, clof, clvt, JSP, logDebug, logError, logInfo, logTimer, logWarn } from '@helpers/dev'
import { getRawTaskMarkerPreferences, type TRawTaskMarkerPreferences } from '@helpers/NPTaskMarkerPreferences'
import { getFoldersMatching, getFolderFromFilename } from '@helpers/folders'
import { createRunPluginCallbackUrl, displayTitle } from '@helpers/general'
import { getHeadingHierarchyForThisPara } from '@helpers/headings'
import { isHTMLWindowOpen } from '@helpers/NPWindows'
import { isNoteFromAllowedFolder } from '@helpers/note'
import { getDueDateOrStartOfCalendarDate, getNPWeekData } from '@helpers/NPdateTime'
import { getFrontmatterAttributes } from '@helpers/NPFrontMatter'
import { getNoteFromFilename, getReferencedParagraphs } from '@helpers/NPnote'
import { usersVersionHas } from '@helpers/NPVersions'
import { getIndentLevelFromRawContent } from '@helpers/paragraph'
import { childrenExcludingStalePhantoms, getParentTaskPara } from '@helpers/parentsAndChildren'
import { caseInsensitiveStartsWith, caseInsensitiveSubstringArrayIncludes } from '@helpers/search'
import { getNumericPriorityFromPara } from '@helpers/sorting'
import { eliminateDuplicateParagraphs } from '@helpers/syncedCopies'
import { getAllTeamspaceIDsAndTitles, getTeamspaceTitleFromNote } from '@helpers/NPTeamspace'
import {
  getEndTimeFromPara,
  getEndTimeObjFromParaContent,
  getStartTimeFromPara,
  getStartTimeObjFromParaContent,
  getTimeBlockString,
  isActiveOrFutureTimeBlockPara,
  normalizeTimeBlockStartToHHMM,
} from '@helpers/timeblocks'
import { isOpen, isOpenNotScheduled, isOpenOrScheduled, removeDuplicates } from '@helpers/utils'

//-----------------------------------------------------------------
// Constants
//-----------------------------------------------------------------

const pluginID = 'jgclark.Dashboard' // normally this could come from pluginJson, but not doing so in case it causes issues with Projects plugin that calls Dashboard.

// const NPSettings = getNotePlanSettings()

//-----------------------------------------------------------------
// Settings functions
//-----------------------------------------------------------------

/**
 * Return an Object that includes settings:
 * - that are about what sections to display and how they should look.
 * - that control other bits of Dashboard logic.
 * Note: this does not include logSettings or copies of NP app-level settings.
 * These can potentially be changed by setSetting(s) calls.
 */
/**
 * Dashboard settings for an open WebView: disk plus live pluginData (what the user sees), with invalid tag section keys stripped.
 * @author @CursorAI
 * @param {Partial<TDashboardSettings>} [pluginDataDashboardSettings]
 * @returns {Promise<TDashboardSettings>}
 */
export async function getDashboardSettingsForOpenWebView(pluginDataDashboardSettings?: Partial<TDashboardSettings>): Promise<TDashboardSettings> {
  const fromDisk = await getDashboardSettings()
  const merged =
    pluginDataDashboardSettings && Object.keys(pluginDataDashboardSettings).length > 0
      ? { ...fromDisk, ...pluginDataDashboardSettings }
      : fromDisk
  // removeInvalidTagSections() returns the loose indexed TAnyObject shape (it has to, because the
  // showTagSection_* keys are dynamic); the object it returns is still a full settings object.
  return (removeInvalidTagSections(merged): any)
}

export { removeStaleTagSections } from './dashboardSettingsClean'

export async function getDashboardSettings(): Promise<TDashboardSettings> {
  try {
    // Note: Cursor recommends breaking out the I/O into a separate function, to make testing easier.

    // Note: We think following (newer API call) is unreliable.
    // let pluginSettings = DataStore.settings
    // if (!pluginSettings || !pluginSettings.dashboardSettings) {
    //   clo(
    //     pluginSettings,
    //     `getDashboardSettings (newer API): DataStore.settings?.dashboardSettings not found; should be there by default. here's the full settings for ${pluginID} plugin: `,
    //   )

    // Fall back to the older way:
    const pluginSettings = await loadDashboardPluginSettings()
    // clo(pluginSettings, `getDashboardSettings (older lookup): pluginSettings loaded from settings.json`)
    // }
    if (!pluginSettings.dashboardSettings) {
      clo(pluginSettings,
        `getDashboardSettings (older lookup): dashboardSettings not found this way either; should be there by default. here's the full settings for ${
          pluginSettings.pluginID || ''
        } plugin: `)
    }

    let parsedDashboardSettings: TAnyObject = parseSettings(pluginSettings.dashboardSettings)

    // additional setting that always starts as true
    // parsedDashboardSettings.showSearchSection = true

    // On first run, dashboardSettings may be empty/undefined. Populate with defaults if needed.
    if (!parsedDashboardSettings || typeof parsedDashboardSettings !== 'object' || Object.keys(parsedDashboardSettings).length === 0) {
      logInfo('getDashboardSettings', `dashboardSettings is empty on first run, populating with defaults`)
      const defaults = getDashboardSettingsDefaults()
      parsedDashboardSettings = { ...defaults, showSearchSection: true }
      // Save the defaults back to DataStore so they persist
      await saveDashboardSettings(parsedDashboardSettings)
    } else {
      // Merge with defaults to ensure any new settings are added (existing settings take precedence)
      const defaults: TAnyObject = getDashboardSettingsDefaults()
      parsedDashboardSettings = { ...defaults, ...parsedDashboardSettings, showSearchSection: true }

      // Migration: Convert old showProjectSection to showProjectReviewSection
      // @jgclark 2026-01-23: Renamed PROJ to PROJREVIEW and added PROJACT
      if (parsedDashboardSettings.showProjectSection !== undefined && parsedDashboardSettings.showProjectReviewSection === undefined) {
        logInfo('getDashboardSettings', `Migrating showProjectSection to showProjectReviewSection`)
        parsedDashboardSettings.showProjectReviewSection = parsedDashboardSettings.showProjectSection
        // Don't delete the old setting yet, in case user wants to roll back
        // delete parsedDashboardSettings.showProjectSection
      }
    }

    // Ensure that all numeric settings are actually numbers, not strings.
    // This is defensive in case earlier versions or x-callbacks stored them as strings.
    parsedDashboardSettings = normaliseDashboardNumberSettings(parsedDashboardSettings)

    // Normalize short legacy Window/Main/Split labels to long NP UI labels
    parsedDashboardSettings.preferredWindowType = normalizePreferredWindowType(parsedDashboardSettings.preferredWindowType)

    // Note: I can't find the underlying issue, but we need to ensure number setting types are numbers, and not strings
    // const numberSettingTypes = dashboardSettingDefs.filter((ds) => ds.type === 'number')
    // for (const thisSetting of numberSettingTypes) {
    //   parsedDashboardSettings[thisSetting.key] = Number(parsedDashboardSettings[thisSetting.key])
    //   clvt(parsedDashboardSettings[thisSetting.key], `- numeric Setting '${String(thisSetting.key)}'`)
    // }

    // Warn if for some reason key numeric settings still aren't numbers after normalisation
    if (typeof parsedDashboardSettings.newTaskSectionHeadingLevel !== 'number'
      || typeof parsedDashboardSettings.maxItemsToShowInSection !== 'number') {
      logWarn('getDashboardSettings', `At least one parsedDashboardSettings field is not a number type when it should be ...`)
      clvt(parsedDashboardSettings.maxItemsToShowInSection, `getDashboardSettings - parsedDashboardSettings.maxItemsToShowInSection:`)
      clvt(parsedDashboardSettings.newTaskSectionHeadingLevel, `getDashboardSettings - parsedDashboardSettings.newTaskSectionHeadingLevel:`)
    }

    // Cast: parsedDashboardSettings is the loose indexed TAnyObject shape needed for the dynamic
    // showTagSection_* keys, but it holds a full TDashboardSettings after the merge with defaults above.
    return (parsedDashboardSettings: any)
  } catch (err) {
    logError('getDashboardSettings', `${err.name}: ${err.message}`)
    logWarn('getDashboardSettings', `Returning defaults after load error`)
    const defaults = getDashboardSettingsDefaults()
    return ({ ...defaults, showSearchSection: true }: any)
  }
}

/**
 * Save all dashboard settings. The settings object will be serialized by DataStore.saveJSON().
 * @param {TDashboardSettings} settings
 * @return {boolean} true if successful
 */
export async function saveDashboardSettings(settings: TDashboardSettings): Promise<boolean> {
  try {
    logDebug(`saveDashboardSettings saving settings in DataStore.settings`)
    const pluginSettings = await loadDashboardPluginSettings()
    pluginSettings.dashboardSettings = settings

    // Save settings using the reliable helper ("the long way")
    const res = await saveDashboardPluginSettings(pluginSettings)
    logDebug('saveDashboardSettings', `Apparently saved with result ${String(res)}. BUT BEWARE OF RACE CONDITIONS. DO NOT UPDATE THE REACT WINDOW DATA QUICKLY AFTER THIS.`)
    return res
  } catch (error) {
    logError('saveDashboardSettings', `Error: ${error.message}`)
    return false
  }
}

export { getDashboardSettingsDefaults, getDashboardSettingsDefaultsWithSectionsSetToFalse } from './dashboardSettingsDefaults'

/**
 * Get config settings from original plugin preferences system -- only to do with logging now
 */
export async function getLogSettings(): Promise<TDashboardLoggingConfig> {
  // logDebug(pluginJson, `Start of getLogSettings()`)
  try {
    // Get plugin settings
    const config: TDashboardPluginSettings = await DataStore.loadJSON(`../${pluginID}/settings.json`)

    if (config == null || Object.keys(config).length === 0) {
      throw new Error(`Cannot find settings for the '${pluginID}' plugin from original plugin preferences. Please make sure you have installed it from the Plugin Settings pane.`)
    }
    // Cast: Object.fromEntries() always widens to { [string]: mixed }, so the only way to recover the
    // real TDashboardLoggingConfig shape here would be to build the object key-by-key.
    const logBits: TDashboardLoggingConfig = (Object.fromEntries(Object.entries(config).filter(([key]) => key.startsWith('_log'))): any)
    return logBits
  } catch (err) {
    logError('getLogSettings', `Error: ${err.message}\nNote: will use default of INFO / no timing.`)
    return getLogSettingsDefaults()
  }
}

/**
 * Safe defaults when log settings cannot be loaded from settings.json.
 * @returns {TDashboardLoggingConfig}
 */
export function getLogSettingsDefaults(): TDashboardLoggingConfig {
  return { _logLevel: 'INFO', _logTimer: false }
}

/**
 * Read a NotePlan preference as a plain JS string (safe to pass through the React WebView bridge).
 * @param {string} prefKey
 * @returns {string}
 */
function getPlainPreferenceString(prefKey: string): string {
  try {
    const prefValue = DataStore.preference(prefKey)
    if (prefValue == null || prefValue === 'undefined') {
      return ''
    }
    return String(prefValue)
  } catch (err) {
    return ''
  }
}

/**
 * NotePlan's Markdown preferences for which list markers make a task, for the React window (which can't read
 * DataStore.preference() itself). Logged, so the values NotePlan really returns can be checked in the log.
 * @returns {TRawTaskMarkerPreferences}
 */
export function getTaskMarkerPreferences(): TRawTaskMarkerPreferences {
  // Raw (unset stays undefined): the React side falls back to how NotePlan typed the note's own lines before defaults
  const prefs = getRawTaskMarkerPreferences()
  logDebug('getTaskMarkerPreferences', `isAsteriskTodo=${String(prefs.isAsteriskTodo)} isDashTodo=${String(prefs.isDashTodo)} isNumbersTodo=${String(prefs.isNumbersTodo)} defaultTodoCharacter=${String(prefs.defaultTodoCharacter)}`)
  return prefs
}

/**
 * Get config settings from NotePlan's app-level preferences, which we need available for when NotePlan object isn't available to React.
 */
export function getNotePlanSettings(): TNotePlanSettings {
  try {
    // Extend settings with value we might want to use when DataStore isn't available etc.
    return {
      // Note: this is a workaround for a bug in NotePlan where the timeblockTextMustContainString preference is sometimes undefined.
      // String() coerces NP bridged String objects (e.g. emoji markers) to plain strings for WebView bridge serialization.
      timeblockMustContainString: getPlainPreferenceString('timeblockTextMustContainString'),
      defaultFileExtension: DataStore.defaultFileExtension,
      doneDatesAvailable: !!DataStore.preference('isAppendCompletionLinks'),
      currentTeamspaces: getAllTeamspaceIDsAndTitles(),
      ...getTaskMarkerPreferences(),
    }
  } catch (err) {
    logError('getNotePlanSettings', `Error: ${err.message}\nNote: will use default values instead.`)
    return getNotePlanSettingsDefaults()
  }
}

/**
 * Safe defaults when NotePlan app preferences cannot be read.
 * @returns {TNotePlanSettings}
 */
export function getNotePlanSettingsDefaults(): TNotePlanSettings {
  return {
    timeblockMustContainString: '',
    defaultFileExtension: DEFAULT_NOTE_FILE_EXTENSION,
    doneDatesAvailable: false,
    currentTeamspaces: [],
  }
}

//-----------------------------------------------------------------
// Helper functions for these main functions
// Note: some of these are exported, but only to allow jest testing
//-----------------------------------------------------------------

/**
 * Deep-clone `dashboardSettings` before `saveSettings` when later diffs must reflect the pre-save state.
 * `saveSettings` / shared caches may mutate the loaded object in place, which can make `compareObjects` falsely empty.
 * @param {mixed} raw - value from `getSettings(...).dashboardSettings` (object, JSON string, or null/undefined)
 * @returns {{ [string]: any }}
 */
export function cloneDashboardSettingsBeforeSave(raw: mixed): { [string]: any } {
  if (raw == null) return {}
  try {
    const parsed = typeof raw === 'string' ? parseSettings(raw) : raw
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return JSON.parse(JSON.stringify(parsed))
    }
  } catch {
    /* keep empty */
  }
  return {}
}

/**
 * Safely get a note from a paragraph, trying p.note first, then looking up by filename.
 * @param {TParagraph} para - paragraph to get note from
 * @returns {TNote | null} the note, or null if not found
 */
function getNoteFromPara(para: TParagraph): TNote | null {
  return para.note ?? getNoteFromFilename(para.filename ?? '') ?? null
}

/**
 * Get the priority delta from the note's frontmatter attributes, if present.
 * @param {TNote} note
 * @returns {number} the priority delta
 */
function getPriorityDeltaFromNote(note: TNote): number {
  try {
    const FMAttributes = getFrontmatterAttributes(note)
    const priorityDeltaStr = FMAttributes['note-priority-delta'] ?? ''
    // logDebug('getPriorityDeltaFromNote', `- priorityDelta for ${note.filename} is ${priorityDeltaStr}`)
    return priorityDeltaStr ? parseInt(priorityDeltaStr) : 0
  } catch (error) {
    logError('getPriorityDeltaFromNote', error.message)
    return 0
  }
}

/**
 * Get matching calendar notes for a given date string, including teamspace notes.
 * @param {string} NPCalendarFilenameStr - Calendar note filename (date string). Note: for daily notes this can be either YYYYMMDD or YYYY-MM-DD.
 * @returns {{matchingNotes: Array<TNote>, possTimePeriodNote: TNote | null}} Object with matching notes array and private calendar note
 */
function getMatchingCalendarNotes(NPCalendarFilenameStr: string): { matchingNotes: Array<TNote>, possTimePeriodNote: ?TNote } {
  const matchingNotes: Array<TNote> = []
  const possTimePeriodNote = DataStore.calendarNoteByDateString(NPCalendarFilenameStr)
  if (possTimePeriodNote) {
    matchingNotes.push(possTimePeriodNote)
  } else {
    logInfo('getMatchingCalendarNotes', `No matching calendar note found for ${NPCalendarFilenameStr}`)
  }

  if (usersVersionHas('teamspaceNotes')) {
    for (const teamspace of DataStore.teamspaces) {
      // Get note for this teamspace
      // Note: as I report in https://discord.com/channels/763107030223290449/1439735396652028146 this seems to return even when note doesn't exist yet.
      const note = DataStore.calendarNoteByDateString(NPCalendarFilenameStr, teamspace.filename)
      // Given above, we need to check if the note has any paragraphs, before using it.
      if (note && note.paragraphs.length > 0) {
        matchingNotes.push(note)
        logDebug('getMatchingCalendarNotes', `- found non-empty matching teamspace calendar note for ${NPCalendarFilenameStr} in ${teamspace.filename}`)
      }
    }
    // logDebug('getMatchingCalendarNotes', `Found ${String(matchingNotes.length)} matching Teamspace calendar notes for ${NPCalendarFilenameStr}`)
  }

  return { matchingNotes, possTimePeriodNote }
}

/**
 * Get paragraphs from calendar notes, using editor if available.
 * @param {Array<TNote>} notes - Notes to get paragraphs from
 * @param {boolean} useEditorWherePossible - Whether to use editor paragraphs if note is open
 * @param {string} calendarPeriodName - Name of calendar period for logging
 * @param {Date} startTime - Timer start time for logging
 * @returns {Array<TParagraph>} Array of paragraphs from the notes
 */
function getParagraphsFromCalendarNotes(
  notes: Array<TNote>,
  useEditorWherePossible: boolean,
  calendarPeriodName: string,
  startTime: Date
): Array<TParagraph> {
  let parasToUse: Array<TParagraph> = []
  for (const note of notes) {
    // Note: this takes 100-110ms for me
    let thisNoteParas: Array<TParagraph> = []

    // If note of interest is open in editor, then use latest version available, as the DataStore version could be stale.
    if (useEditorWherePossible && Editor && Editor.note?.filename === note.filename) {
      thisNoteParas = Editor.paragraphs
      logTimer('getParagraphsFromCalendarNotes', startTime, `Using EDITOR (${Editor.filename}) for the current time period: ${calendarPeriodName} which has ${String(Editor.paragraphs.length)} paras`)
    } else {
      // read note from DataStore in the usual way
      thisNoteParas = note.paragraphs
    }
    logDebug('getParagraphsFromCalendarNotes', `- found ${String(thisNoteParas.length)} paras for ${note.filename}`)
    if (thisNoteParas.length) {
      parasToUse = parasToUse.concat(thisNoteParas)
    }
  }

  // Log if content contains TEST
  // if (parasToUse.some((para) => para.content.includes('TEST'))) {
  //   const testParas = parasToUse.filter((p) => p.content.includes('TEST'))
  //   const testOutput = testParas.map((p) => `- ${String(p.lineIndex)}: ${p.rawContent}`).join('\n')
  //   logInfo('getParagraphsFromCalendarNotes', `FYI 👉 found TEST in paragraph(s):\n${testOutput}`)
  // }
  return parasToUse
}

/**
 * Filter paragraphs to only include open tasks/checklists and optionally timeblocks.
 * @tests in jest file
 * @param {Array<TParagraph>} paras - Paragraphs to filter
 * @param {boolean} alsoReturnTimeblockLines - Whether to include timeblock lines
 * @param {string} mustContainString - String that timeblocks must contain
 * @returns {Array<TParagraph>} Filtered paragraphs
 */
export function filterToOpenParagraphs(
  paras: Array<TParagraph>,
  alsoReturnTimeblockLines: boolean,
  mustContainString: string
): Array<TParagraph> {
  return alsoReturnTimeblockLines
    ? paras.filter((p) => isOpen(p) || isActiveOrFutureTimeBlockPara(p, mustContainString))
    : paras.filter((p) => isOpen(p))
}

/**
 * Filter paragraphs by checklist settings.
 * @param {Array<TParagraph>} paras - Paragraphs to filter
 * @param {TDashboardSettings} dashboardSettings - Dashboard settings
 * @param {string} mustContainString - String that timeblocks must contain
 * @returns {Array<TParagraph>} Filtered paragraphs
 */
function filterByChecklistSettings(
  paras: Array<TParagraph>,
  dashboardSettings: TDashboardSettings,
  mustContainString: string
): Array<TParagraph> {
  let filteredParas = paras

  // Filter out checklists, if requested
  if (dashboardSettings.ignoreChecklistItems) {
    filteredParas = filteredParas.filter((p) => !(p.type === 'checklist'))
    logDebug('filterByChecklistSettings', `- after filtering out checklists: ${filteredParas.length} para(s)`)
  }

  // Filter out checklists with timeblocks, if requested
  if (dashboardSettings.excludeChecklistsWithTimeblocks) {
    filteredParas = filteredParas.filter((p) => !(p.type === 'checklist' && isActiveOrFutureTimeBlockPara(p, mustContainString)))
  }

  return filteredParas
}

/**
 * Normalize calendar date input (YYYYMMDD, filename/path containing YYYYMMDD, or YYYY-MM-DD) to YYYY-MM-DD for daily notes.
 * Week/month/quarter/year keys are returned unchanged.
 * @param {string} npcStr - from getOpenItemParasForTimePeriod / DataStore APIs
 * @returns {string}
 */
function hyphenatedCalendarDayKeyFromNPDateInput(npcStr: string): string {
  const ymd = new RegExp(RE_YYYYMMDD_DATE).exec(npcStr)
  if (ymd) {
    return getISODateStringFromYYYYMMDD(ymd[0])
  }
  const iso = new RegExp(RE_ISO_DATE).exec(npcStr)
  if (iso) {
    return iso[0]
  }
  return npcStr
}

/**
 * Open tasks from a due-marker search, after the same teamspace, folder, ignore, and calendar-section filters as Overdue.
 * Calendar notes stay allowed (a slash-less filename is folder `/`).
 * @param {$ReadOnlyArray<TParagraph>} hits
 * @param {TDashboardSettings} dashboardSettings
 * @param {string} logName
 * @returns {Array<TParagraph>}
 */
export function filterDueMarkerSearchHits(
  hits: $ReadOnlyArray<TParagraph>,
  dashboardSettings: TDashboardSettings,
  logName: string,
): Array<TParagraph> {
  const startTime = new Date()
  const openHits: Array<TParagraph> = []
  for (const p of hits) {
    const checklistHidden = Boolean(dashboardSettings.ignoreChecklistItems) && (p.type === 'checklist' || p.type === 'checklistScheduled')
    if (checklistHidden || !isOpenOrScheduled(p)) continue
    openHits.push(p)
  }
  const afterTeamspace = filterParasByAllowedTeamspaces(openHits, dashboardSettings, startTime, logName)
  const allowedFolders = getCurrentlyAllowedFolders(dashboardSettings)
  const afterFolder = afterTeamspace.filter((p) => {
    const note = p.note
    return note != null && isNoteFromAllowedFolder(note, allowedFolders, true)
  })
  const afterIgnore = filterParasByIgnoreTerms(afterFolder, dashboardSettings, startTime, logName)
  const afterIncluded = filterParasByIncludedCalendarSections(afterIgnore, dashboardSettings, startTime, logName)
  const afterExcluded = filterParasByExcludedCalendarSections(afterIncluded, dashboardSettings, startTime, logName)
  // Casts: removeDuplicates() is typed over a generic indexed object, not TParagraph.
  return (removeDuplicates((afterExcluded: any), ['content']): any)
}

/**
 * Filter paragraphs by scheduling rules (not scheduled except for current date/today).
 * @tests in jest file
 * @param {Array<TParagraph>} paras - Paragraphs to filter
 * @param {string} NPCalendarFilenameStr - Calendar note filename (date string)
 * @param {string} latestDate - Latest date to consider (today or note date)
 * @returns {Array<TParagraph>} Filtered paragraphs
 */
export function filterBySchedulingRules(
  paras: Array<TParagraph>,
  NPCalendarFilenameStr: string,
  latestDate: string
): Array<TParagraph> {
  const todayHyphenated = getTodaysDateHyphenated()
  const theNoteDateHyphenated = hyphenatedCalendarDayKeyFromNPDateInput(NPCalendarFilenameStr)
  const isToday = theNoteDateHyphenated === todayHyphenated
  const thisNoteDateSched = `>${theNoteDateHyphenated}`
  const currentWeekKeys = new Set([getNPWeekStr(new Date())])
  const npWeek = getNPWeekData(new Date())
  if (npWeek?.weekString) currentWeekKeys.add(npWeek.weekString)
  const isThisWeekNote = isWeeklyDateStr(theNoteDateHyphenated) && currentWeekKeys.has(theNoteDateHyphenated)

  // Keep only items not scheduled (other than >today or whatever calendar note we're on).
  // A start-to-due window (`!` or `!>`) that includes today stays, even though the line is not scheduled to today.
  // A start-week-to-due-week span that includes this week stays in this week's note.
  const inTodayWindow = (content: string): boolean => isToday && todayIsBetweenStartAndDueDate(content)
  const inWeekSpan = (content: string): boolean => isThisWeekNote && thisWeekIsInStartDueWeekSpan(content)
  for (const p of paras) {
    if (hasDueDate(p.content || '')) {
      const keepForSchedule = isOpenNotScheduled(p) || p.content.includes(thisNoteDateSched) || (isToday && p.content.includes('>today')) || inTodayWindow(p.content) || inWeekSpan(p.content)
      const dropForFuture = includesScheduledFutureDate(p.content, latestDate) && !inTodayWindow(p.content) && !inWeekSpan(p.content)
      const logName = isThisWeekNote ? 'getThisWeekSectionData' : 'getTodaySectionData'
      logDebug(logName, `- due line isToday=${String(isToday)} isThisWeek=${String(isThisWeekNote)} keep=${String(keepForSchedule && !dropForFuture)} {${p.content}} note ${NPCalendarFilenameStr}`)
    }
  }
  let filteredParas = paras.filter((p) => isOpenNotScheduled(p) || p.content.includes(thisNoteDateSched) || (isToday && p.content.includes('>today')) || inTodayWindow(p.content) || inWeekSpan(p.content))
  // logTimer('filterBySchedulingRules', startTime, `- after not-scheduled-apart-from-today filter: ${filteredParas.length} paras`)

  // Filter out any future-scheduled tasks from this calendar note. The same in-window tasks stay.
  filteredParas = filteredParas.filter((p) => !includesScheduledFutureDate(p.content, latestDate) || inTodayWindow(p.content) || inWeekSpan(p.content))

  return filteredParas
}

/**
 * Apply all filters to open paragraphs from calendar notes.
 * @param {Array<TParagraph>} parasToUse - Paragraphs to filter
 * @param {TDashboardSettings} dashboardSettings - Dashboard settings
 * @param {boolean} alsoReturnTimeblockLines - Whether to include timeblock lines
 * @param {string} mustContainString - String that timeblocks must contain
 * @param {string} NPCalendarFilenameStr - Calendar note filename (date string)
 * @param {Date} startTime - Timer start time for logging
 * @returns {Array<TParagraph>} Filtered paragraphs
 */
function filterOpenParagraphs(
  parasToUse: Array<TParagraph>,
  dashboardSettings: TDashboardSettings,
  alsoReturnTimeblockLines: boolean,
  mustContainString: string,
  NPCalendarFilenameStr: string,
  startTime: Date
): Array<TParagraph> {
  const todayHyphenated = getTodaysDateHyphenated()
  const theNoteDateHyphenated = hyphenatedCalendarDayKeyFromNPDateInput(NPCalendarFilenameStr)
  const latestDate = todayHyphenated > theNoteDateHyphenated ? todayHyphenated : theNoteDateHyphenated
  // logDebug('filterOpenParagraphs', `timeframe:${calendarPeriodName}: theNoteDateHyphenated: ${theNoteDateHyphenated}, todayHyphenated: ${todayHyphenated}, isToday: ${String(isToday)}`)

  // Keep only non-empty open tasks and checklists, and now add in other timeblock lines if wanted
  let openParas = filterToOpenParagraphs(parasToUse, alsoReturnTimeblockLines, mustContainString)
  logDebug('filterOpenParagraphs', `- ${openParas.length} paras after initial pull`)
  // clof(openParas, 'filterOpenParagraphs: openParas', ['type', 'content'])

  // Filter by checklist settings
  openParas = filterByChecklistSettings(openParas, dashboardSettings, mustContainString)

  // Filter out any blank lines
  openParas = openParas.filter((p) => p.content.trim() !== '')

  // Filter by scheduling rules
  openParas = filterBySchedulingRules(openParas, NPCalendarFilenameStr, latestDate)

  // Filter out anything from 'ignoreItemsWithTerms' setting
  openParas = filterParasByIgnoreTerms(openParas, dashboardSettings, startTime, 'filterOpenParagraphs')

  // Filter out anything not matching 'includedCalendarSections' setting, if set
  openParas = filterParasByIncludedCalendarSections(openParas, dashboardSettings, startTime, 'filterOpenParagraphs')

  // Filter out anything matching 'ignoreItemsWithTerms' setting, if set
  openParas = filterParasByExcludedCalendarSections(openParas, dashboardSettings, startTime, 'filterOpenParagraphs')

  return openParas
}

/**
 * Get and filter referenced paragraphs from other notes.
 * @param {?TNote} possTimePeriodNote - The calendar note to get references from
 * @param {TDashboardSettings} dashboardSettings - Dashboard settings
 * @param {boolean} alsoReturnTimeblockLines - Whether to include timeblock lines
 * @param {string} mustContainString - String that timeblocks must contain
 * @param {Array<string>} allowedTeamspaceIDs - Allowed teamspace IDs
 * @param {Date} startTime - Timer start time for logging
 * @returns {Array<TParagraph>} Filtered referenced paragraphs
 */
function getReferencedOpenParagraphs(
  possTimePeriodNote: ?TNote,
  dashboardSettings: TDashboardSettings,
  alsoReturnTimeblockLines: boolean,
  mustContainString: string,
  allowedTeamspaceIDs: Array<string>,
  startTime: Date
): Array<TParagraph> {
  let refOpenParas: Array<TParagraph> = []

  if (!possTimePeriodNote) {
    return refOpenParas
  }

  const note = possTimePeriodNote
  logDebug('getReferencedOpenParagraphs', `-> getting referenced paras for ${note.filename}`)
  // Note: This isn't returning referenced child paragraphs. Error noted in NPNote.js
  const refParas = getReferencedParagraphs(note, false)
  // logDebug('getReferencedOpenParagraphs', `-> found ${String(refParas.length)} referenced paras for ${note.filename}: ${refParas.map((p) => `#${p.lineIndex}: ${p.rawContent}`).join('\n')}`)
  refOpenParas = alsoReturnTimeblockLines
    ? refParas.filter((p) => isOpen(p) || isActiveOrFutureTimeBlockPara(p, mustContainString))
    : refParas.filter((p) => isOpen(p))
  logTimer('getReferencedOpenParagraphs', startTime, `- after initial pull of getReferencedParagraphs() ${alsoReturnTimeblockLines ? '+ timeblocks ' : ''}: ${refOpenParas.length} para(s)`)

  if (refOpenParas.length === 0) {
    return refOpenParas
  }

  // Filter by checklist settings
  refOpenParas = filterByChecklistSettings(refOpenParas, dashboardSettings, mustContainString)

  // Get list of allowed folders (using both include and exclude settings)
  const allowedFoldersInCurrentPerspective = getCurrentlyAllowedFolders(dashboardSettings)
  logDebug('getReferencedOpenParagraphs: refOpenParas', refOpenParas.map((p) => p.note?.filename ?? '<no note>'))

  // Filter by teamspace first
  refOpenParas = refOpenParas.filter((p) => {
    const note = getNoteFromPara(p)
    if (!note) return false
    return isNoteFromAllowedTeamspace(note, allowedTeamspaceIDs)
  })
  logTimer('getReferencedOpenParagraphs', startTime, `- after teamspace filter on refOpenParas: ${refOpenParas.length} para(s)`)

  // Then filter by folders
  refOpenParas = refOpenParas.filter((p) => {
    const note = getNoteFromPara(p)
    return note ? isNoteFromAllowedFolder(note, allowedFoldersInCurrentPerspective, true) : false
  })
  logTimer('getReferencedOpenParagraphs', startTime, `- after folder filter on refOpenParas: ${refOpenParas.length} para(s)`)

  // Remove possible dupes from sync'd lines: returning the first Regular note copy found, otherwise the first copy found
  refOpenParas = eliminateDuplicateParagraphs(refOpenParas, 'first', true)
  logTimer('getReferencedOpenParagraphs', startTime, `- after 'eliminate sync dupes' filter: ${refOpenParas.length} para(s)`)

  // Filter out anything from 'ignoreItemsWithTerms' setting
  refOpenParas = filterParasByIgnoreTerms(refOpenParas, dashboardSettings, startTime, 'getReferencedOpenParagraphs')

  // Referenced items can come from other calendar notes (e.g. daily → this week via >YYYY-Www).
  // Apply the same calendar-section include/exclude filters used for in-note calendar paras.
  refOpenParas = filterParasByIncludedCalendarSections(refOpenParas, dashboardSettings, startTime, 'getReferencedOpenParagraphs')
  refOpenParas = filterParasByExcludedCalendarSections(refOpenParas, dashboardSettings, startTime, 'getReferencedOpenParagraphs')

  // note-priority-delta is applied in makeDashboardParas() (via getNoteFromPara) when combineOrSeparateResults runs.

  // Log if content contains TEST
  // if (refOpenParas.some((para) => para.content.includes('TEST'))) {
  //   const testParas = refOpenParas.filter((p) => p.content.includes('TEST'))
  //   const testOutput = testParas.map((p) => `- ${String(p.lineIndex)}: ${p.rawContent}`).join('\n')
  //   logInfo('getReferencedOpenParagraphs', `FYI 👉 found TEST in paragraph(s):\n${testOutput}`)
  // }

  return refOpenParas
}

/**
 * Combine or separate results based on dashboard settings.
 * @param {Array<TParagraph>} openParas - Open paragraphs from calendar notes
 * @param {Array<TParagraph>} refOpenParas - Referenced open paragraphs
 * @param {TDashboardSettings} dashboardSettings - Dashboard settings
 * @param {string} calendarPeriodName - Name of calendar period for logging
 * @param {Date} startTime - Timer start time for logging
 * @returns {[Array<TParagraphForDashboard>, Array<TParagraphForDashboard>]} Tuple of dashboard paragraphs
 */
function combineOrSeparateResults(
  openParas: Array<TParagraph>,
  refOpenParas: Array<TParagraph>,
  dashboardSettings: TDashboardSettings,
  calendarPeriodName: string,
  startTime: Date
): [Array<TParagraphForDashboard>, Array<TParagraphForDashboard>] {
  // Decide whether to return two separate arrays, or one combined one
  // Note: sorting now happens later in useSectionSortAndFilter
  if (dashboardSettings.separateSectionForReferencedNotes) {
    // Extend TParagraph with the task's priority + start/end time from time block (if present)
    const openDashboardParas = makeDashboardParas(openParas)
    const refOpenDashboardParas = makeDashboardParas(refOpenParas)
    logTimer('combineOrSeparateResults', startTime, `- found and extended ${String(openDashboardParas.length ?? 0)}+${String(refOpenDashboardParas.length ?? 0)} referenced items for ${calendarPeriodName} (SEPARATE OUTPUT)`)

    return [openDashboardParas, refOpenDashboardParas]
  } else {
    let combinedParas = openParas.concat(refOpenParas)
    // Remove possible dupes from sync'd lines: returning the first Regular note copy found, otherwise the first copy found
    combinedParas = eliminateDuplicateParagraphs(combinedParas, 'regular-notes', true)

    // Extend TParagraph with the task's priority + start/end time from time block (if present)
    const combinedDashboardParas = makeDashboardParas(combinedParas)
    logTimer('combineOrSeparateResults', startTime, `- found and extended ${String(combinedDashboardParas.length ?? 0)} items for ${calendarPeriodName} (COMBINED OUTPUT)`)

    return [combinedDashboardParas, []]
  }
}

//-----------------------------------------------------------------
// Main functions
//-----------------------------------------------------------------

/**
 * Get open item paragraphs for a time period from calendar notes and referenced notes.
 * @param {string} NPCalendarFilenameStr - Calendar note filename (date string). Note: for daily notes this can be either YYYYMMDD or YYYY-MM-DD.
 * @param {string} calendarPeriodName - Name of calendar period for logging
 * @param {TDashboardSettings} dashboardSettings - Dashboard settings
 * @param {boolean} useEditorWherePossible - Whether to use editor paragraphs if note is open
 * @param {boolean} alsoReturnTimeblockLines - Whether to include timeblock lines
 * @returns {[Array<TParagraphForDashboard>, Array<TParagraphForDashboard>]} Tuple of dashboard paragraphs
 */
export function getOpenItemParasForTimePeriod(
  NPCalendarFilenameStr: string,
  calendarPeriodName: string,
  dashboardSettings: TDashboardSettings,
  useEditorWherePossible: boolean = false,
  alsoReturnTimeblockLines: boolean = false,
): [Array<TParagraphForDashboard>, Array<TParagraphForDashboard>] {
  try {
    const NPSettings = getNotePlanSettings()
    const mustContainString = NPSettings.timeblockMustContainString
    const startTime = new Date() // for timing only

    // Get matching calendar notes (including teamspace notes)
    const { matchingNotes, possTimePeriodNote } = getMatchingCalendarNotes(NPCalendarFilenameStr)

    // Filter notes by allowed teamspaces
    const allowedTeamspaceIDs = resolveAllowedTeamspaceIDs(dashboardSettings)
    const filteredMatchingNotes = matchingNotes.filter((note) => isNoteFromAllowedTeamspace(note, allowedTeamspaceIDs))
    logDebug('getOpenItemParasForTimePeriod', `- after teamspace filter: ${filteredMatchingNotes.length} of ${matchingNotes.length} notes`)

    // Get paragraphs from calendar notes
    const parasToUse = getParagraphsFromCalendarNotes(filteredMatchingNotes, useEditorWherePossible, calendarPeriodName, startTime)

    // Note: No longer running in background thread, as I found in v1.x it more than doubled the time taken to run this section.

    // Filter open paragraphs
    const openParas = filterOpenParagraphs(
      parasToUse,
      dashboardSettings,
      alsoReturnTimeblockLines,
      mustContainString,
      NPCalendarFilenameStr,
      startTime
    )
    // logDebug('getOpenItemParasForTimePeriod', `- after 'filterOpenParagraphs' filter: ${openParas.length} paras`)

    // Get referenced paragraphs from other notes
    const refOpenParas = getReferencedOpenParagraphs(
      possTimePeriodNote,
      dashboardSettings,
      alsoReturnTimeblockLines,
      mustContainString,
      allowedTeamspaceIDs,
      startTime
    )

    // Combine or separate results based on settings
    return combineOrSeparateResults(openParas, refOpenParas, dashboardSettings, calendarPeriodName, startTime)
  } catch (err) {
    logError('getOpenItemParasForTimePeriod', `Error: ${err.message} from ${NPCalendarFilenameStr}`)
    return [[], []] // for completeness
  }
}

/**
 * Whether the master "Show Reminders" Filter toggle is on.
 * Missing showRemindersSection means ON (default); only an explicit false disables all reminder display.
 * @param {TDashboardSettings} config
 * @returns {boolean}
 */
export function isRemindersMasterEnabled(config: TDashboardSettings): boolean {
  return config.showRemindersSection !== false
}

/**
 * Whether current (day/TB) reminder injection is enabled.
 * Requires master Show Reminders ON. Missing showCurrentReminders means ON (default); only an explicit false disables it.
 * Covers Timed / Today / Yesterday / Tomorrow reminder placement.
 * @param {TDashboardSettings} config
 * @returns {boolean}
 */
export function isCurrentRemindersEnabled(config: TDashboardSettings): boolean {
  return isRemindersMasterEnabled(config) && config.showCurrentReminders !== false
}

/**
 * Whether undated REM section and overdue reminder injection are enabled.
 * Requires master Show Reminders ON. Missing showUndatedOverdueReminders means ON (default); only an explicit false disables it.
 * @param {TDashboardSettings} config
 * @returns {boolean}
 */
export function isUndatedOverdueRemindersEnabled(config: TDashboardSettings): boolean {
  return isRemindersMasterEnabled(config) && config.showUndatedOverdueReminders !== false
}

/**
 * TB (Time Blocks / Timed Items / Timed Reminders) is wanted when either Time Block or Current Reminders is enabled.
 * NotePlan timeblocks only appear when showTimeBlockSection is on; timed reminders appear when Current Reminders is on.
 * @param {TDashboardSettings} config
 * @returns {boolean}
 */
export function isTBSectionEnabled(config: TDashboardSettings): boolean {
  const timeBlockOn = Boolean(config.showTimeBlockSection)
  return timeBlockOn || isCurrentRemindersEnabled(config)
}

/**
 * Whether a heading option is a pseudo-option (top/bottom/insert-new) rather than a real note heading.
 * @param {string} heading
 * @returns {boolean}
 */
export function isPseudoHeadingOption(heading: string): boolean {
  if (!heading || typeof heading !== 'string') return true
  const h = heading.toLowerCase()
  return (
    h.includes('top of note') ||
    h.includes('bottom of note') ||
    h.includes('insert new heading') ||
    heading.includes('⏫') ||
    heading.includes('⏬') ||
    heading.includes('➕')
  )
}

/**
 * Strip markdown heading markers and trim for comparison.
 * @param {string} heading
 * @returns {string}
 */
function normalizeHeadingTextForMatch(heading: string): string {
  return heading.replace(/^#{1,5}\s*/, '').trim()
}

/**
 * Score how well a heading matches a perspective name (higher is better; 0 = no match).
 * @param {string} perspectiveName
 * @param {string} heading
 * @returns {number}
 */
export function scoreHeadingPerspectiveMatch(perspectiveName: string, heading: string): number {
  const p = perspectiveName.trim().toLowerCase()
  const h = normalizeHeadingTextForMatch(heading).toLowerCase()
  if (!p || !h || p === '-') return 0
  if (p === h) return 100
  // Starts-with either direction (e.g. "Home" / "Home tasks")
  if ((h.startsWith(p) || p.startsWith(h)) && Math.min(p.length, h.length) >= 2) return 80
  // Substring either direction when the shorter term is meaningful (e.g. "Wider Ministry" / "Ministry")
  const shorter = p.length <= h.length ? p : h
  const longer = p.length <= h.length ? h : p
  if (shorter.length >= 3 && longer.includes(shorter)) return 60
  // Token overlap (split on whitespace / common separators)
  const pTokens = p.split(/[\s/_:-]+/).filter((t) => t.length >= 3)
  const hTokens = h.split(/[\s/_:-]+/).filter((t) => t.length >= 3)
  if (pTokens.some((pt) => hTokens.includes(pt))) return 50
  return 0
}

/**
 * Pick the best Under Heading pre-select for add-task dialogs: near-match to the active Perspective,
 * otherwise the first real (non-pseudo) heading.
 * @param {Array<string>} headings - options as shown in the dropdown (may include pseudo-headings)
 * @param {string} perspectiveName - active Perspective name (or '-' / empty)
 * @returns {{ heading: string, reason: string, score: number }}
 */
export function pickDefaultHeadingForAddTaskDialog(
  headings: Array<string>,
  perspectiveName: string,
): { heading: string, reason: string, score: number } {
  const realHeadings = headings.filter((h) => h && String(h).trim() !== '' && !isPseudoHeadingOption(h))
  logDebug('pickDefaultHeadingForAddTaskDialog', `Input: perspectiveName="${perspectiveName}", headings=[${headings.join(' | ')}], realHeadings=[${realHeadings.join(' | ')}]`)

  let bestHeading = ''
  let bestScore = 0
  if (perspectiveName && perspectiveName !== '-') {
    for (const heading of realHeadings) {
      const score = scoreHeadingPerspectiveMatch(perspectiveName, heading)
      if (score > bestScore) {
        bestScore = score
        bestHeading = heading
      }
    }
  }

  if (bestHeading) {
    logDebug('pickDefaultHeadingForAddTaskDialog', `Result: matched "${bestHeading}" (score ${String(bestScore)}) for perspective "${perspectiveName}"`)
    return { heading: bestHeading, reason: 'perspective-match', score: bestScore }
  }

  const fallback = realHeadings[0] || ''
  logDebug('pickDefaultHeadingForAddTaskDialog', `Result: no near match for perspective "${perspectiveName}"; falling back to first real heading "${fallback}"`)
  return { heading: fallback, reason: fallback ? 'first-real-heading' : 'none', score: 0 }
}

/**
 * Default heading for new-task form fields.
 * When headings are provided, prefers a near-match to the active Perspective, else the first real heading.
 * Without headings, falls back to newTaskSectionHeading (empty when that setting is <<carry forward>>).
 * @param {TDashboardSettings} config
 * @param {Array<string>} headings - optional dropdown options from the destination note
 * @returns {string}
 */
export function getDefaultHeadingForNewTask(config: TDashboardSettings, headings: Array<string> = []): string {
  if (headings.length > 0) {
    const perspectiveName = getActivePerspectiveNameSync()
    const { heading } = pickDefaultHeadingForAddTaskDialog(headings, perspectiveName)
    if (heading) return heading
  }
  return config.newTaskSectionHeading !== '<<carry forward>>' ? config.newTaskSectionHeading : ''
}

/**
 * Build form fields for add-task / add-checklist dialogs (task input + optional heading dropdown).
 * @param {Array<string>} headings
 * @param {TDashboardSettings} config
 * @returns {Array<TDialogSettingItem>}
 */
export function buildAddTaskFormFields(headings: Array<string>, config: TDashboardSettings): Array<TDialogSettingItem> {
  const formFieldsBase: Array<TDialogSettingItem> = [{ type: 'input', label: 'Task:', key: 'text', focus: true }]
  if (!headings.length) return formFieldsBase
  const defaultHeadingToAddTo = getDefaultHeadingForNewTask(config, headings)
  return formFieldsBase.concat(
    ([
      {
        type: 'dropdown-select',
        label: 'Under Heading:',
        key: 'heading',
        // Cast: TSettingItem.options (in helpers/react/DynamicDialog) is Array<TOptionObject>, but
        // dropdown-select also accepts a plain Array<string>. Arrays are invariant so this can't be widened here.
        options: (headings: any),
        noWrapOptions: true,
        value: defaultHeadingToAddTo,
      },
    ]: Array<TDialogSettingItem>),
  )
}

/**
 * One heading button that opens the header add dialog on Task, with this calendar note selected.
 * @param {{
 *   filename: string,
 *   defaultHeading?: string,
 *   colorClass: string,
 *   tooltip: string,
 *   postActionRefresh?: Array<TSectionCode>,
 *   iconVariant?: 'plus' | 'arrow-right',
 * }} opts
 * @returns {Array<TActionButton>}
 */
export function buildAddTaskButton(opts: {
  filename: string,
  defaultHeading?: string,
  colorClass: string,
  tooltip: string,
  postActionRefresh?: Array<TSectionCode>,
  iconVariant?: 'plus' | 'arrow-right',
}): Array<TActionButton> {
  const iconVariant = opts.iconVariant || 'plus'
  const taskIcon = iconVariant === 'arrow-right' ? 'fa-circle-arrow-right' : 'fa-circle-plus'
  const taskButton: TActionButton = {
    actionName: 'addTask',
    actionPluginID: pluginID,
    tooltip: opts.tooltip,
    display: `<i class= "fa-regular fa-fw  ${taskIcon} ${opts.colorClass}" ></i> `,
    actionParam: opts.filename,
    openAddDialog: {
      itemKind: 'task',
      noteFilename: opts.filename,
      defaultHeading: opts.defaultHeading || '',
    },
  }
  if (opts.postActionRefresh) {
    taskButton.postActionRefresh = opts.postActionRefresh
  }
  return [taskButton]
}

/**
 * Get list of section codes, that are enabled in the display settings.
 * @param {TDashboardSettings} config
 * @returns {Array<TSectionCode>}
 */
export function getListOfEnabledSections(config: TDashboardSettings): Array<TSectionCode> {
  // Work out which sections to show
  // TODO(later): ideally somehow make this automatically work for all new sections added in the future
  const sectionsToShow: Array<TSectionCode> = []
  // WHATSNEW is auto-managed (plugin.showWhatsNew + dismiss version); generation may still omit it when dismissed
  if (pluginJson['plugin.showWhatsNew'] === true) sectionsToShow.push('WHATSNEW')
  // TB when Time Block and/or Current Reminders enabled (timed reminders live in TB)
  if (isTBSectionEnabled(config)) sectionsToShow.push('TB')
  // Default ON when missing so upgrades without the key still show undated Reminders
  if (isUndatedOverdueRemindersEnabled(config)) sectionsToShow.push('REM')
  if (config.showTodaySection || config.showTodaySection === undefined) sectionsToShow.push('DT')
  if (config.showYesterdaySection) sectionsToShow.push('DY')
  if (config.showTomorrowSection) sectionsToShow.push('DO')
  if (config.showLastWeekSection) sectionsToShow.push('LW')
  if (config.showWeekSection) sectionsToShow.push('W')
  if (config.showMonthSection) sectionsToShow.push('M')
  if (config.showQuarterSection) sectionsToShow.push('Q')
  if (config.showYearSection) sectionsToShow.push('Y')
  if (config.showProjectActiveSection) sectionsToShow.push('PROJACT')
  if (config.showProjectReviewSection) sectionsToShow.push('PROJREVIEW')
  // Require at least one tag with showTagSection_* enabled (not merely tagsToShow set).
  if (hasAnyEnabledTagToShow(config)) sectionsToShow.push('TAG')
  if (config.showOverdueSection) sectionsToShow.push('OVERDUE')
  if (config.showPrioritySection) sectionsToShow.push('PRIORITY')
  if (config.showNotesSection) sectionsToShow.push('NOTES')
  sectionsToShow.push('SEARCH')
  logDebug('getListOfEnabledSections', `sectionsToShow: ${String(sectionsToShow)}`)
  return sectionsToShow
}

/**
 * Safely call Paragraph.children() when the API exposes it. Otherwise returns [].
 * @param {TParagraph} para
 * @returns {Array<TParagraph>}
 */
function getChildrenFromPara(para: TParagraph): Array<TParagraph> {
  if (typeof (para: any).children === 'function' && (para: any).children != null) {
    return (para.children(): any) ?? []
  }
  return []
}

/**
 * Read this paragraph again after updateParagraph(). children() and contentRange on the
 * object just written are stale until the note is loaded again.
 * @param {TParagraph} para
 * @returns {TParagraph}
 */
export function rereadParagraph(para: TParagraph): TParagraph {
  const filename = para?.filename || para?.note?.filename || ''
  if (!filename) return para
  const note = getNoteFromFilename(filename)
  const paras = note?.paragraphs
  if (!paras || paras.length === 0 || typeof para.lineIndex !== 'number') return para
  const atIndex = paras[para.lineIndex]
  if (atIndex && atIndex.lineIndex === para.lineIndex) return atIndex
  for (let i = 0; i < paras.length; i++) {
    if (paras[i] && paras[i].lineIndex === para.lineIndex) return paras[i]
  }
  return para
}

/**
 * Read frontmatter icon / icon-color from a note (same fields as source-note icons on dashboard paras).
 * @param {TNote} note
 * @returns {TLinkedNoteIconInfo}
 */
export function getLinkedNoteIconInfoFromNote(note: TNote): TLinkedNoteIconInfo {
  const info: TLinkedNoteIconInfo = { filename: note.filename }
  try {
    const FMAttributes: { [key: string]: string } = getFrontmatterAttributes(note)
    const iconValue = FMAttributes['icon']
    if (iconValue) {
      info.icon = String(iconValue)
    }
    const iconColorValue = FMAttributes['icon-color']
    if (iconColorValue) {
      info.iconColor = String(iconColorValue)
    }
  } catch (error) {
    // If frontmatter parsing fails, keep filename only
  }
  return info
}

/**
 * Resolve a wiki-link title (without #heading) to a note, if it exists.
 * @param {string} title
 * @returns {?TNote}
 */
function resolveNoteByNoteLinkTitle(title: string): ?TNote {
  if (
    isDailyDateStr(title) ||
    isWeeklyDateStr(title) ||
    isMonthlyDateStr(title) ||
    isQuarterlyDateStr(title)
  ) {
    return DataStore.calendarNoteByDateString(title) ?? null
  }
  const notes = DataStore.projectNoteByTitle(title, true, false)
  return notes && notes.length > 0 ? notes[0] : null
}

/**
 * Build a title → icon map for [[wiki links]] in content. Uses refresh-scoped cache to avoid repeat DataStore hits.
 * @param {string} content
 * @param {Map<string, TLinkedNoteIconInfo>} cache
 * @returns {{ [string]: TLinkedNoteIconInfo } | void}
 */
function buildLinkedNoteIconsForContent(
  content: string,
  cache: Map<string, TLinkedNoteIconInfo>,
): { [string]: TLinkedNoteIconInfo } | void {
  if (!content.includes('[[')) {
    return undefined
  }
  const noteLinks = findNoteLinksForDisplay(content)
  if (noteLinks.length === 0) {
    return undefined
  }
  const linkedNoteIcons: { [string]: TLinkedNoteIconInfo } = {}
  for (const noteLink of noteLinks) {
    const titleKey = noteLink.noteTitleInner.split('#')[0]
    if (!titleKey || linkedNoteIcons[titleKey]) {
      continue
    }
    const cached = cache.get(titleKey)
    if (cached) {
      linkedNoteIcons[titleKey] = cached
      continue
    }
    const linkedNote = resolveNoteByNoteLinkTitle(titleKey)
    const info: TLinkedNoteIconInfo = linkedNote
      ? getLinkedNoteIconInfoFromNote(linkedNote)
      : {}
    cache.set(titleKey, info)
    linkedNoteIcons[titleKey] = info
  }
  return Object.keys(linkedNoteIcons).length > 0 ? linkedNoteIcons : undefined
}

/**
 * Return an optimised set of fields based on each paragraph (plus filename + computed priority + title - many).
 * Note: can range from 7-70ms/para in JGC tests.
 *
 * @param {Array<TParagraph>} origParas
 * @returns {Array<TParagraphForDashboard>} dashboardParas
 */
export function makeDashboardParas(origParas: Array<TParagraph>, checkForPriorityDelta: boolean = true): Array<TParagraphForDashboard> {
  try {
    const timer = new Date()
    // Refresh-scoped cache so duplicate wiki-link titles across paras only hit DataStore once
    const linkedNoteIconCache: Map<string, TLinkedNoteIconInfo> = new Map()

    const dashboardParas: Array<TParagraphForDashboard> = origParas.reduce((acc: Array<TParagraphForDashboard>, p: TParagraph) => {
      if (!p) {
        throw new Error(`p is undefined`)
      }
      const note = getNoteFromPara(p)

      // Derive a reliable indent level from rawContent to work around Paragraph.indents API bug
      const computedIndentLevel = getIndentLevelFromRawContent(p.rawContent ?? '')
      const effectiveIndents = p.indents === 0 && computedIndentLevel > 0 ? computedIndentLevel : p.indents
      // Warn if the effective indents differ from the API indents, as this is a known bug in the NotePlan API (v3.8.1) where indents are sometimes reported as 0 for indented lines.
      if (effectiveIndents !== p.indents) {
        logWarn('makeDashboardParas', `👉👉👉 Found .indents mismatch for line ${p.lineIndex}: API indents=${p.indents}, effectiveIndents=${effectiveIndents}, rawContent:{${p.rawContent}}`)
      }

      // Set default priorityDelta to 0
      let priorityDelta = 0
      if (note) {
        // Note: seems to be a quick operation (1ms), but leaving a timer for now to indicate if >10ms
        const apiChildren = getChildrenFromPara(p)
        const anyChildren = childrenExcludingStalePhantoms(apiChildren)
        const hasChild = anyChildren.length > 0
        const parentTask = getParentTaskPara(p, note)
        const isAChild = parentTask != null

        // Note: debugging why sometimes hasChild is wrong
        // Dec 2026 think we found this, as a weakness in .children() API call, see Issue #800. So turning off the logging.
        // TODO(later): remove this debugging, when Issue #800 is fixed.
        // if (hasChild && p.content.toUpperCase().includes('TEST')) {
        //   logDebug('makeDashboardParas', `FYI 👉 makeDashboardParas: found indented children for #${p.lineIndex}:in "${note.filename}" (indents:${effectiveIndents}) {${p.rawContent}}`)
        //   clo(p.contentRange, `contentRange for paragraph`)
        //   clof(anyChildren, `Children of paragraph`, ['lineIndex', 'indents', 'content'])
        //   clo(anyChildren[0].contentRange, `contentRange for child[0]`)
        // }
        if (checkForPriorityDelta) {
          priorityDelta = getPriorityDeltaFromNote(note)
        }


        // Get icon and icon-color from note's frontmatter, if present.
        let noteIcon: ?string
        let noteIconColor: ?string
        try {
          const FMAttributes: { [key: string]: string } = getFrontmatterAttributes(note)
          const iconValue = FMAttributes['icon']
          if (iconValue) {
            noteIcon = String(iconValue)
          }
          const iconColorValue = FMAttributes['icon-color']
          if (iconColorValue) {
            noteIconColor = String(iconColorValue)
          }
        } catch (error) {
          // If frontmatter parsing fails, just continue without icon/icon-color
        }

        const dueDateStr = getDueDateOrStartOfCalendarDate(p)
        const startTime = getStartTimeObjFromParaContent(p.content)
        const startTimeStr = startTime ? getTimeStringFromHM(startTime.hours, startTime.mins) : 'none'
        const endTime = getEndTimeObjFromParaContent(p.content)
        const endTimeStr =
          endTime && Number.isFinite(endTime.hours) && Number.isFinite(endTime.mins) ? getTimeStringFromHM(endTime.hours, endTime.mins) : undefined
        // Get title, but don't add the 👥 icon and teamspace name for Teamspace notes. Fallback is to use the note.title, which will be ISO-8601 date for Calendar notes.
        const noteTitle = note.type === 'Notes' ? displayTitle(note, false) : note.title
        const linkedNoteIcons = buildLinkedNoteIconsForContent(p.content, linkedNoteIconCache)
        const outputPara: TParagraphForDashboard = {
          filename: p?.filename ?? '',
          noteType: p?.noteType ?? note?.type ?? 'Notes',
          title: noteTitle,
          type: p.type,
          prefix: p.rawContent.replace(p.content, ''),
          content: p.content,
          rawContent: p.rawContent,
          indents: effectiveIndents,
          lineIndex: p.lineIndex,
          priority: getNumericPriorityFromPara(p) + priorityDelta,
          startTime: startTimeStr,
          endTime: endTimeStr,
          changedDate: note?.changedDate,
          hasChild: hasChild,
          isAChild: isAChild,
          dueDate: dueDateStr,
          isTeamspace: note.isTeamspaceNote,
          icon: noteIcon,
          iconColor: noteIconColor,
          ...(linkedNoteIcons ? { linkedNoteIcons } : {}),
        }
        if (parentTask) {
          outputPara.parentLineIndex = parentTask.lineIndex
          outputPara.parentFilename = parentTask.filename || p.filename || note.filename || ''
        }
        // if (p.content.includes('TEST')) {
        //   logInfo('makeDashboardParas', `👉👉👉 ${JSP(outputPara)}`)
        // }
        acc.push(outputPara)
      } else {
        logWarn('makeDashboardParas', `No note found for para {${p.content}} - probably an API teamspace bug?`)
      }
      return acc
    }, [])
    // Cast: JS coerces both Dates to numbers here, but Flow has no type for "Date used as a number",
    // so `Date - Date` is always unsafe-arithmetic unless one side is cast.
    logTimer('makeDashboardParas', timer, `- done for ${origParas.length} paras (i.e. average ${(((new Date(): any) - timer) / origParas.length).toFixed(1)}ms/para)`)
    return dashboardParas
  } catch (error) {
    logError('makeDashboardParas', error.message)
    return []
  }
}

/**
 * Test to see if the current line contents is allowed in the current settings/Perspective, by whether it has any 'ignore' terms (word/tag/mention).
 * Note: the match is case insensitive.
 * @param {string} lineContent
 * @param {string} ignoreItemsWithTerms CSV list of terms to ignore
 * @returns {boolean} true if disallowed
 */
export function isLineDisallowedByIgnoreTerms(lineContent: string, ignoreItemsWithTerms: string): boolean {
  // Note: can't use simple .split(',') as it does unexpected things with empty strings
  const ignoreTermsArr = stringListOrArrayToArray(ignoreItemsWithTerms, ',')
  // logDebug('isLineDisallowedByIgnoreTerms', `using ${String(ignoreTermsArr.length)} exclusions [${ignoreTermsArr.toString()}]`)

  const matchFound = caseInsensitiveSubstringArrayIncludes(lineContent, ignoreTermsArr)
  if (matchFound) {
    logDebug('isLineDisallowedByIgnoreTerms', `- DID find excluding term(s) [${ignoreTermsArr.toString()}] in '${String(lineContent)}'`)
  }
  return matchFound
}

/**
 * Resolve which teamspaces this config should read notes from, discarding IDs that
 * no longer exist.
 *
 * Why this exists: `includedTeamspaces` is a plain list of IDs, and 'private' has to
 * appear in it for your own notes to be read at all. So a list holding only teamspace
 * IDs silently hides every private note -- which for most users is every note they
 * have. That is survivable while the IDs are real, because it is what you asked for.
 * It is not survivable when the IDs are stale: signing out of Spaces (or leaving them)
 * leaves a list that matches nothing, the Dashboard shows no tasks at all, and the
 * settings UI reports "You are not a member of any Spaces" so there is nothing to
 * click to undo it. Seen in the wild: 6 unreachable IDs, no 'private', zero tasks.
 *
 * When nothing in the list is reachable, the only sensible reading is private notes.
 * @param {TDashboardSettings} dashboardSettings
 * @returns {Array<string>} teamspace IDs to allow, possibly healed to ['private']
 */
export function resolveAllowedTeamspaceIDs(dashboardSettings: TDashboardSettings): Array<string> {
  const configured = dashboardSettings.includedTeamspaces
  // Absent means "private only"; an explicitly empty list means "don't filter".
  // Both are long-standing behaviour, so leave them alone.
  if (!configured) return ['private']
  if (configured.length === 0) return configured

  let existingIDs: Array<string> = []
  try {
    existingIDs = getAllTeamspaceIDsAndTitles().map((t) => t.id)
  } catch (err) {
    // No teamspace API / not signed in: treat every configured ID as unreachable
    existingIDs = []
  }
  const reachable = configured.filter((id) => id === 'private' || existingIDs.includes(id))
  if (reachable.length > 0) return reachable

  logWarn(
    'resolveAllowedTeamspaceIDs',
    `includedTeamspaces lists ${String(configured.length)} teamspace(s) but none are reachable and 'private' is not among them, so no note could ever match. Falling back to private notes. Check the "Spaces to Include" setting; you may be signed out of Spaces.`,
  )
  return ['private']
}

/**
 * Check if a note is from an allowed teamspace based on dashboard settings.
 * If no teamspaces specified, allow all (backward compatibility).
 * @param {TNote} note - note to check
 * @param {Array<string>} allowedTeamspaceIDs - array of allowed teamspace IDs (and 'private' must be specified)
 * @returns {boolean} true if note is from an allowed teamspace
 */
export function isNoteFromAllowedTeamspace(note: TNote, allowedTeamspaceIDs: Array<string>): boolean {
  if (!allowedTeamspaceIDs || allowedTeamspaceIDs.length === 0) {
    // If no teamspaces specified, allow all (backward compatibility)
    return true
  }

  if (note.isTeamspaceNote && note.teamspaceID) {
    // Teamspace note - check if its ID is in the allowed list
    return allowedTeamspaceIDs.includes(note.teamspaceID)
  } else {
    // Private note - check if 'private' is in the allowed list
    return allowedTeamspaceIDs.includes('private')
  }
}

/**
 * Filter notes to only include those from allowed teamspaces based on dashboard settings.
 * @param {Array<TNote>} notes - notes to filter
 * @param {TDashboardSettings} dashboardSettings - dashboard settings containing teamspace filters
 * @returns {Array<TNote>} filtered notes
 */
export function filterNotesByAllowedTeamspaces(
  notes: Array<TNote>,
  dashboardSettings: TDashboardSettings
): Array<TNote> {
  const allowedTeamspaceIDs = resolveAllowedTeamspaceIDs(dashboardSettings)
  return notes.filter((note) => isNoteFromAllowedTeamspace(note, allowedTeamspaceIDs))
}

/**
 * Filter paragraphs to only include those from relevant folders based on dashboard settings.
 * @param {Array<TParagraph>} paras - paragraphs to filter
 * @param {TDashboardSettings} dashboardSettings - dashboard settings containing folder filters
 * @param {Date} startTime - timer start time for logging
 * @param {string} functionName - name of calling function for logging
 * @returns {Array<TParagraph>} filtered paragraphs
 */
export function filterParasByRelevantFolders(
  paras: Array<TParagraph>,
  dashboardSettings: TDashboardSettings,
  startTime: Date,
  functionName: string
): Array<TParagraph> {
  const includedFolders = dashboardSettings.includedFolders ? stringListOrArrayToArray(dashboardSettings.includedFolders, ',').map((folder) => folder.trim()) : []
  const excludedFolders = dashboardSettings.excludedFolders ? stringListOrArrayToArray(dashboardSettings.excludedFolders, ',').map((folder) => folder.trim()) : []
  const validFolders = getFoldersMatching(includedFolders, true, excludedFolders)
  const filteredParas = paras.filter((p) => validFolders.includes(getFolderFromFilename(p.filename ?? '')))
  logTimer(functionName, startTime, `- ${filteredParas.length} paras after validFolders filter`)
  return filteredParas
}

/**
 * Filter paragraphs to only include those from allowed teamspaces based on dashboard settings.
 * @param {$ReadOnlyArray<TParagraph>} paras - paragraphs to filter (read-only, so DataStore.listOverdueTasks() results can be passed directly)
 * @param {TDashboardSettings} dashboardSettings - dashboard settings containing teamspace filters
 * @param {Date} startTime - timer start time for logging
 * @param {string} functionName - name of calling function for logging
 * @returns {Array<TParagraph>} filtered paragraphs
 */
export function filterParasByAllowedTeamspaces(
  paras: $ReadOnlyArray<TParagraph>,
  dashboardSettings: TDashboardSettings,
  startTime: Date,
  functionName: string
): Array<TParagraph> {
  const allowedTeamspaceIDs = resolveAllowedTeamspaceIDs(dashboardSettings)
  const filteredParas = paras.filter((p) => {
    const note = getNoteFromPara(p)
    if (!note) {
      // If we can't determine the note, exclude it to be safe
      return false
    }
    return isNoteFromAllowedTeamspace(note, allowedTeamspaceIDs)
  })
  logTimer(functionName, startTime, `- ${filteredParas.length} paras after allowedTeamspaces filter`)
  return filteredParas
}

/**
 * Filter paragraphs to exclude those containing terms from ignoreItemsWithTerms setting.
 * @tests in jest file
 * @param {Array<TParagraph>} paras - paragraphs to filter
 * @param {TDashboardSettings} dashboardSettings - dashboard settings containing ignore terms
 * @param {Date} startTime - timer start time for logging
 * @param {string} functionName - name of calling function for logging
 * @returns {Array<TParagraph>} filtered paragraphs
 */
export function filterParasByIgnoreTerms(
  paras: Array<TParagraph>,
  dashboardSettings: TDashboardSettings,
  startTime: Date,
  functionName: string
): Array<TParagraph> {
  if (!dashboardSettings.ignoreItemsWithTerms) {
    return paras
  }

  const filteredParas = paras.filter((p) => !isLineDisallowedByIgnoreTerms(p.content, dashboardSettings.ignoreItemsWithTerms))
  logTimer(functionName, startTime, `- ${filteredParas.length} paras after ignoreItemsWithTerms (${dashboardSettings.ignoreItemsWithTerms}) filter`)
  return filteredParas
}

/**
 * Task text used for calendar-term substring matching.
 * Drops [[note link]] contents, then reduces [label](url) to the label.
 * Bare URLs stay. Fresh regexes avoid a shared lastIndex.
 * @param {string} content
 * @returns {string}
 */
function contentForCalendarTermMatch(content: string): string {
  const withoutNoteLinks = content.replace(/\[\[[^\[]+\]\]/g, '')
  return withoutNoteLinks.replace(/\[(.+?)\]\([^)]*?\)/g, '$1')
}

/**
 * Filter paragraphs to only include those matching included calendar note terms.
 * Applies only to calendar notes (project notes always pass through).
 * A calendar task is kept if either:
 * - any heading in its hierarchy matches a term as a case-insensitive prefix, or
 * - its content contains a term as a case-insensitive substring (so `#acme`, `@acme`, or `acme` all work).
 * The content check ignores [[note link]] contents and the destination of a labeled markdown link. The link label is still matched. Bare URLs are still matched.
 * Blank / unset setting keeps all paragraphs.
 * Note: resolves the source note via filename when `para.note` is missing (typical backlink / referenced shape).
 * @tests in jest file
 * @param {Array<TParagraph>} paras - paragraphs to filter
 * @param {TDashboardSettings} dashboardSettings - dashboard settings containing included calendar sections/terms
 * @param {Date} startTime - timer start time for logging
 * @param {string} functionName - name of calling function for logging
 * @returns {Array<TParagraph>} filtered paragraphs
 */
export function filterParasByIncludedCalendarSections(
  paras: Array<TParagraph>,
  dashboardSettings: TDashboardSettings,
  startTime: Date,
  functionName: string
): Array<TParagraph> {
  if (!dashboardSettings.includedCalendarSections) {
    return paras
  }
  const includedCalendarSections = stringListOrArrayToArray(dashboardSettings.includedCalendarSections, ',')
    .map((s) => s.trim())
    .filter((s) => s !== '')
  if (includedCalendarSections.length === 0) {
    return paras
  }

  // TEST: this is where TB defeat happens for headings
  const filteredParas = paras.filter((p) => {
    // only apply to calendar notes (resolve via filename when backlinks lack .note)
    const note = getNoteFromPara(p)
    if (!note || note.type !== 'Calendar') return true

    // Keep if task content contains any of the filter terms (e.g. #acme, @acme, or acme).
    // Ignore [[note links]] and the URL of [label](url); the label is still searched.
    const contentLower = contentForCalendarTermMatch(p.content || '').toLowerCase()
    if (includedCalendarSections.some((inc) => contentLower.includes(inc.toLowerCase()))) {
      return true
    }

    // Or if any heading in the hierarchy matches as a case-insensitive prefix
    const theseHeadings = getHeadingHierarchyForThisPara(p)
    return theseHeadings.some((h) =>
      includedCalendarSections.some((inc) => caseInsensitiveStartsWith(inc, h.trim(), false))
    )
  })
  logTimer(functionName, startTime, `- ${filteredParas.length} paras after includedCalendarSections filter`)
  return filteredParas
}

/**
 * Filter paragraphs to exclude those with disallowed terms in Calendar note section headings.
 * @tests in jest file
 * @param {Array<TParagraph>} paras - paragraphs to filter
 * @param {TDashboardSettings} dashboardSettings - dashboard settings containing ignore terms
 * @param {Date} startTime - timer start time for logging
 * @param {string} functionName - name of calling function for logging
 * @returns {Array<TParagraph>} filtered paragraphs
 */
export function filterParasByExcludedCalendarSections(
  paras: Array<TParagraph>,
  dashboardSettings: TDashboardSettings,
  startTime: Date,
  functionName: string
): Array<TParagraph> {
  if (!dashboardSettings.ignoreItemsWithTerms || !dashboardSettings.applyIgnoreTermsToCalendarHeadingSections) {
    return paras
  }
  const thisNote = paras[0]?.note
  // TEST: Does this work for Teamspace notes? Teamspace notes are reported as 'unknown' here
  logDebug('filterParasByExcludedCalendarSections', `Starting for note ${thisNote?.filename ?? '(unknown)'}`)

  const filteredParas = paras.filter((p) => {
    // only apply to calendar notes (resolve via filename when backlinks lack .note)
    const note = getNoteFromPara(p)
    if (!note || note.type !== 'Calendar') return true
    // Apply to all H4/H3/H2 headings in the hierarchy for this para
    const theseHeadings = getHeadingHierarchyForThisPara(p)
    let isAllowed = true
    for (const thisHeading of theseHeadings) {
      if (isLineDisallowedByIgnoreTerms(thisHeading, dashboardSettings.ignoreItemsWithTerms)) {
        isAllowed = false
        break
      }
    }
    return isAllowed
  })
  logTimer(functionName, startTime, `- ${filteredParas.length} paras after filtering out calendar headings`)
  return filteredParas
}

/**
 * Note: Not currently used.
 * Extend the paragraph objects with a .startTime property which comes from the start time of a time block, or else 'none' (which will then sort after times).
 * Copes with 'AM' and 'PM' suffixes. Note: Not fully internationalised (but then I don't think the rest of NP accepts non-Western numerals)
 * @tests in dashboardHelpers.test.js
 * Note: only TParagraphForDashboard declares a `.startTime` field, so that (not TParagraph) is the input type.
 * @param {Array<TParagraphForDashboard>} paras to extend
 * @returns {Array<TParagraphForDashboard>} paras extended by .startTime
 */
export function extendParasToAddStartTimes(paras: Array<TParagraphForDashboard>): Array<TParagraphForDashboard> {
  try {
    // logDebug('extendParaToAddStartTime', `starting with ${String(paras.length)} paras`)
    const extendedParas: Array<TParagraphForDashboard> = []
    for (const p of paras) {
      const thisTimeStr = getTimeBlockString(p.content)
      const extendedPara = p
      if (thisTimeStr !== '') {
        const startTimeStr = normalizeTimeBlockStartToHHMM(thisTimeStr.split(/[-–~]/)[0])
        // logDebug('extendParaToAddStartTime', `found timeStr: ${thisTimeStr} from timeblock ${thisTimeStr}`)
        extendedPara.startTime = startTimeStr
      } else {
        extendedPara.startTime = 'none'
      }
      extendedParas.push(extendedPara)
    }

    return extendedParas
  } catch (error) {
    logError('extendParaToAddTimeBlock', `${JSP(error)}`)
    return []
  }
}

/**
 * Set startTime and optional endTime on a dashboard para from its content timeblock.
 * Used by demo-data paths that do not go through makeDashboardParas.
 * @param {TParagraphForDashboard} para
 * @returns {void}
 */
export function setTimeFieldsOnDashboardPara(para: TParagraphForDashboard): void {
  // Casts: the helpers take an exact `{ content: string }`, so a wider TParagraphForDashboard is
  // rejected on exactness alone even though only `content` is read.
  para.startTime = getStartTimeFromPara((para: any))
  const endTime = getEndTimeFromPara((para: any))
  if (endTime) {
    para.endTime = endTime
  }
}

/**
 * WARNING: DEPRECATED in favour of newer makePluginCommandButton() in HTMLView.js
 * Make HTML for a 'fake' button that is used to call (via x-callback) one of this plugin's commands.
 * Note: this is not a real button, bcause at the time I started this real <button> wouldn't work in NP HTML views, and Eduard didn't know why.
 * @param {string} buttonText to display on button
 * @param {string} pluginName of command to call
 * @param {string} commandName to call when button is 'clicked'
 * @param {string} commandArgs (may be empty)
 * @param {string?} tooltipText to hover display next to button
 * @returns {string}
 */
export function makeFakeCallbackButton(buttonText: string, pluginName: string, commandName: string, commandArgs: string, tooltipText: string = ''): string {
  const xcallbackURL = createRunPluginCallbackUrl(pluginName, commandName, commandArgs)
  const output = tooltipText
    ? `<span class="fake-button tooltip"><a class="button" href="${xcallbackURL}">${buttonText}</a><span class="tooltiptext">${tooltipText}</span></span>`
    : `<span class="fake-button"><a class="button" href="${xcallbackURL}">${buttonText}</a></span>`
  return output
}

/**************************************************************
 *  SUPPORT FUNCTIONS previously in clickHandlers.js
 ************************************************************/

/**
 * Convenience function to create the standardized handler result object
 * @param {boolean} success - whether the action was successful
 * @param {Array<TActionOnReturn>} actionsOnSuccess - actions to be taken if success was true
 * @param {any} otherSettings - an object with any other settings, e.g. updatedParagraph
 * @returns {TBridgeClickHandlerResult}
 */
export function handlerResult(success: boolean, actionsOnSuccess?: Array<TActionOnReturn> = [], otherSettings?: any = {}): TBridgeClickHandlerResult {
  return {
    ...otherSettings,
    success,
    actionsOnSuccess,
  }
}

/**
 * Validate/flatten MessageDataObject for a bridge click handler.
 * On failure returns a failure result the caller should return immediately
 * (avoids operating on sentinel filenames after validation errors).
 * @param {MessageDataObject} data
 * @param {string} logPrefix - function name for logging
 * @param {Array<TSectionCode>=} fallbackSectionCodes - section codes to refresh when item.sectionCode is missing (e.g. project handlers)
 * @returns {{ ok: true, data: ValidatedData } | { ok: false, result: TBridgeClickHandlerResult }}
 */
export function validateMessageDataForHandler(
  data: MessageDataObject,
  logPrefix: string,
  fallbackSectionCodes?: Array<TSectionCode>,
): { ok: true, data: ValidatedData } | { ok: false, result: TBridgeClickHandlerResult } {
  try {
    return { ok: true, data: validateAndFlattenMessageObject(data) }
  } catch (error) {
    logError(logPrefix, `Validation failed: ${error.message}`)
    const sectionCode = data?.item?.sectionCode
    const sectionCodes: Array<TSectionCode> | void = sectionCode
      ? [sectionCode]
      : fallbackSectionCodes && fallbackSectionCodes.length > 0
        ? fallbackSectionCodes
        : undefined
    return {
      ok: false,
      result: handlerResult(false, sectionCodes ? ['REFRESH_SECTION_IN_JSON'] : [], {
        sectionCodes,
        errorMsg: `Couldn't process this item (${error.message}).`,
        errorMessageLevel: 'ERROR',
      }),
    }
  }
}

/**
 * Merge fields into `globalSharedData.pluginData` inside the WebView and post UPDATE_DATA.
 * Never serializes window state back to the plugin (avoids getGlobalSharedData hangs after large paints).
 * @param {TAnyObject} changeObject
 * @param {string} changeMessage
 * @returns {Promise<string>} 'ok' | 'no-data' | 'no-window' | 'no-api' | 'err:...'
 */
export async function patchPluginDataInWebView(changeObject: TAnyObject, changeMessage: string = ''): Promise<string> {
  if (typeof HTMLView === 'undefined' || typeof HTMLView.runJavaScript !== 'function') {
    logWarn('patchPluginDataInWebView', 'HTMLView API is not available; cannot patch pluginData')
    return 'no-api'
  }
  if (!isHTMLWindowOpen(WEBVIEW_WINDOW_ID)) {
    logWarn('patchPluginDataInWebView', `Window ${WEBVIEW_WINDOW_ID} is not open; skipping patch`)
    return 'no-window'
  }
  // Double-stringify so the object literal embeds safely inside the runJavaScript source.
  const changeJsonLiteral = JSON.stringify(JSON.stringify(changeObject))
  const messageLiteral = JSON.stringify(changeMessage)
  const jsCode = `
    (function() {
      try {
        if (typeof globalSharedData === 'undefined' || !globalSharedData || !globalSharedData.pluginData) {
          return 'no-data';
        }
        const changes = JSON.parse(${changeJsonLiteral});
        globalSharedData.pluginData = Object.assign({}, globalSharedData.pluginData, changes);
        const payload = Object.assign({}, globalSharedData, {
          lastUpdated: { msg: 'UPDATE_DATA ' + ${messageLiteral}, date: new Date().toLocaleString() },
        });
        window.postMessage({ type: 'UPDATE_DATA', payload: payload }, '*');
        return 'ok';
      } catch (e) {
        return 'err:' + (e && e.message ? e.message : String(e));
      }
    })();
  `
  const result: mixed = await HTMLView.runJavaScript(jsCode, WEBVIEW_WINDOW_ID)
  const resultStr = result == null ? '' : String(result)
  logDebug('patchPluginDataInWebView', `result=${resultStr} changeMessage="${changeMessage}"`)
  return resultStr
}

export type TSectionRefreshMergeOptions = {
  dropReferenced: boolean,
  enabledTagNames: Array<string>,
  syntheticSectionCodes: Array<any>,
}

/**
 * Merge refreshed sections into the list already on screen.
 * Self-contained so it can be sent into the WebView with Function.toString().
 * The plugin must not read `globalSharedData` back: that round trip never resumes.
 * @param {Array<any>} existingSections
 * @param {Array<any>} newSections
 * @param {TSectionRefreshMergeOptions} options
 * @returns {Array<any>}
 */
export function mergeSectionsForRefresh(existingSections: Array<any>, newSections: Array<any>, options: TSectionRefreshMergeOptions): Array<any> {
  const syntheticCodes = options.syntheticSectionCodes || []
  const enabledTagNames = options.enabledTagNames || []
  let sections = Array.isArray(existingSections)
    ? existingSections.filter((section) => section && syntheticCodes.indexOf(section.sectionCode) < 0)
    : []
  if (options.dropReferenced) {
    sections = sections.filter((section) => !section.isReferenced)
  }
  sections = sections.filter((section) => section.sectionCode !== 'TAG' || enabledTagNames.indexOf(section.name) >= 0)
  const seenNames = []
  const reversed = []
  for (let i = sections.length - 1; i >= 0; i--) {
    const section = sections[i]
    if (section.sectionCode === 'TAG') {
      if (seenNames.indexOf(section.name) >= 0) continue
      seenNames.push(section.name)
    }
    reversed.push(section)
  }
  sections = reversed.reverse()
    ; (newSections || []).forEach((newSection) => {
      let index = sections.findIndex((section) => section.ID === newSection.ID)
      if (index < 0 && newSection.sectionCode === 'TAG') {
        index = sections.findIndex((section) => section.sectionCode === 'TAG' && section.name === newSection.name)
      }
      if (index > -1) sections[index] = newSection
      else sections.push(newSection)
    })
  return sections
}

/**
 * Merge `newSections` into the open Dashboard and post UPDATE_DATA.
 * Returns a short status string. Does not return the section list.
 * @param {Array<any>} newSections
 * @param {TAnyObject} extraPatch - pluginData fields applied after the merge (refreshing, lastFullRefresh, ...)
 * @param {TSectionRefreshMergeOptions} options
 * @param {?TAnyObject} reminderDisplayById
 * @param {string} changeMessage
 * @returns {Promise<string>}
 */
export async function mergeRefreshedSectionsInWebView(
  newSections: Array<any>,
  extraPatch: TAnyObject,
  options: TSectionRefreshMergeOptions,
  reminderDisplayById: ?TAnyObject,
  changeMessage: string,
): Promise<string> {
  if (typeof HTMLView === 'undefined' || typeof HTMLView.runJavaScript !== 'function') {
    logWarn('mergeRefreshedSectionsInWebView', 'HTMLView API is not available; cannot merge sections')
    return 'no-api'
  }
  if (!isHTMLWindowOpen(WEBVIEW_WINDOW_ID)) {
    logWarn('mergeRefreshedSectionsInWebView', `Window ${WEBVIEW_WINDOW_ID} is not open; skipping merge`)
    return 'no-window'
  }
  const incomingLiteral = JSON.stringify(JSON.stringify(newSections || []))
  const extraLiteral = JSON.stringify(JSON.stringify(extraPatch || {}))
  const optionsLiteral = JSON.stringify(JSON.stringify(options))
  const reminderLiteral = JSON.stringify(JSON.stringify(reminderDisplayById || null))
  const messageLiteral = JSON.stringify(changeMessage)
  // Release builds are minified, which renames mergeSectionsForRefresh, so its source must be
  // assigned to a name fixed in this string rather than called by its original name.
  const jsCode = `
    (function() {
      try {
        if (typeof globalSharedData === 'undefined' || !globalSharedData || !globalSharedData.pluginData) {
          return 'no-data';
        }
        const mergeSections = (${mergeSectionsForRefresh.toString()});
        const incoming = JSON.parse(${incomingLiteral});
        const extra = JSON.parse(${extraLiteral});
        const opts = JSON.parse(${optionsLiteral});
        const reminderPatch = JSON.parse(${reminderLiteral});
        const pd = globalSharedData.pluginData;
        pd.sections = mergeSections(pd.sections, incoming, opts);
        if (reminderPatch && typeof reminderPatch === 'object') {
          pd.reminderDisplayById = Object.assign({}, pd.reminderDisplayById || {}, reminderPatch);
        }
        Object.assign(pd, extra);
        const payload = Object.assign({}, globalSharedData, {
          lastUpdated: { msg: 'UPDATE_DATA ' + ${messageLiteral}, date: new Date().toLocaleString() },
        });
        window.postMessage({ type: 'UPDATE_DATA', payload: payload }, '*');
        return 'ok';
      } catch (e) {
        return 'err:' + (e && e.message ? e.message : String(e));
      }
    })();
  `
  const result: mixed = await HTMLView.runJavaScript(jsCode, WEBVIEW_WINDOW_ID)
  const resultStr = result == null ? '' : String(result)
  logInfo('mergeRefreshedSectionsInWebView', `result=${resultStr} changeMessage="${changeMessage}" sections=${String((newSections || []).length)}`)
  return resultStr
}

/**
 * Remove matching rows inside the open Dashboard and post UPDATE_DATA.
 * Used after a task move so Last Week drops the line without reading the window back.
 * @param {TAnyObject} spec
 * @param {string} changeMessage
 * @returns {Promise<string>} 'ok:N' or an error status
 */
export async function removeDisplayedItemsInWebView(spec: TAnyObject, changeMessage: string): Promise<string> {
  if (typeof HTMLView === 'undefined' || typeof HTMLView.runJavaScript !== 'function') {
    logWarn('removeDisplayedItemsInWebView', 'HTMLView API is not available; cannot remove items')
    return 'no-api'
  }
  if (!isHTMLWindowOpen(WEBVIEW_WINDOW_ID)) {
    logWarn('removeDisplayedItemsInWebView', `Window ${WEBVIEW_WINDOW_ID} is not open; skipping remove`)
    return 'no-window'
  }
  const specLiteral = JSON.stringify(JSON.stringify(spec || {}))
  const messageLiteral = JSON.stringify(changeMessage)
  const jsCode = `
    (function() {
      try {
        if (typeof globalSharedData === 'undefined' || !globalSharedData || !globalSharedData.pluginData) {
          return 'no-data';
        }
        const spec = JSON.parse(${specLiteral});
        const sections = globalSharedData.pluginData.sections || [];
        let removed = 0;
        const matches = (item) => {
          if (!item) return false;
          if (spec.kind === 'project') {
            return item.itemType === 'project' && item.project && item.project.filename === spec.projectFilename;
          }
          if (spec.kind === 'reminder') {
            if (spec.reminderId && item.itemType === 'reminder' && item.reminder && item.reminder.id === spec.reminderId) return true;
            return spec.rowId && item.ID === spec.rowId;
          }
          if (spec.kind === 'task') {
            const typeOk = item.itemType === 'open' || item.itemType === 'checklist';
            if (typeOk && item.para && item.para.filename === spec.filename && item.para.content === spec.content) return true;
            return spec.rowId && item.ID === spec.rowId;
          }
          return false;
        };
        sections.forEach((section) => {
          if (!section || !Array.isArray(section.sectionItems)) return;
          for (let i = section.sectionItems.length - 1; i >= 0; i--) {
            if (!matches(section.sectionItems[i])) continue;
            section.sectionItems.splice(i, 1);
            if (typeof section.totalCount === 'number' && section.totalCount > 0) section.totalCount -= 1;
            removed += 1;
          }
        });
        if (spec.removeEmptySearch && Array.isArray(spec.emptySectionCodes)) {
          for (let i = sections.length - 1; i >= 0; i--) {
            const section = sections[i];
            if (!section || spec.emptySectionCodes.indexOf(section.sectionCode) < 0) continue;
            const len = section.sectionItems ? section.sectionItems.length : 0;
            if (len === 0) sections.splice(i, 1);
          }
        }
        globalSharedData.pluginData.sections = sections;
        const payload = Object.assign({}, globalSharedData, {
          lastUpdated: { msg: 'UPDATE_DATA ' + ${messageLiteral}, date: new Date().toLocaleString() },
        });
        window.postMessage({ type: 'UPDATE_DATA', payload: payload }, '*');
        return 'ok:' + String(removed);
      } catch (e) {
        return 'err:' + (e && e.message ? e.message : String(e));
      }
    })();
  `
  const result: mixed = await HTMLView.runJavaScript(jsCode, WEBVIEW_WINDOW_ID)
  const resultStr = result == null ? '' : String(result)
  logInfo('removeDisplayedItemsInWebView', `result=${resultStr} changeMessage="${changeMessage}"`)
  return resultStr
}

/**
 * Remove whole sections (by sectionCode) inside the open Dashboard and post UPDATE_DATA.
 * Used to close a section (e.g. What's New after Dismiss) without reading the window back.
 * @param {Array<string>} sectionCodes
 * @param {string} changeMessage
 * @returns {Promise<string>} 'ok:N' (N sections removed) or an error status
 */
export async function removeSectionsInWebView(sectionCodes: Array<string>, changeMessage: string): Promise<string> {
  if (typeof HTMLView === 'undefined' || typeof HTMLView.runJavaScript !== 'function') {
    logWarn('removeSectionsInWebView', 'HTMLView API is not available; cannot remove sections')
    return 'no-api'
  }
  if (!isHTMLWindowOpen(WEBVIEW_WINDOW_ID)) {
    logWarn('removeSectionsInWebView', `Window ${WEBVIEW_WINDOW_ID} is not open; skipping remove`)
    return 'no-window'
  }
  const codesLiteral = JSON.stringify(JSON.stringify(sectionCodes || []))
  const messageLiteral = JSON.stringify(changeMessage)
  const jsCode = `
    (function() {
      try {
        if (typeof globalSharedData === 'undefined' || !globalSharedData || !globalSharedData.pluginData) {
          return 'no-data';
        }
        const codes = JSON.parse(${codesLiteral});
        const before = Array.isArray(globalSharedData.pluginData.sections) ? globalSharedData.pluginData.sections : [];
        const after = before.filter((section) => !section || codes.indexOf(section.sectionCode) < 0);
        const removed = before.length - after.length;
        if (removed === 0) return 'ok:0';
        globalSharedData.pluginData.sections = after;
        const payload = Object.assign({}, globalSharedData, {
          lastUpdated: { msg: 'UPDATE_DATA ' + ${messageLiteral}, date: new Date().toLocaleString() },
        });
        window.postMessage({ type: 'UPDATE_DATA', payload: payload }, '*');
        return 'ok:' + String(removed);
      } catch (e) {
        return 'err:' + (e && e.message ? e.message : String(e));
      }
    })();
  `
  const result: mixed = await HTMLView.runJavaScript(jsCode, WEBVIEW_WINDOW_ID)
  const resultStr = result == null ? '' : String(result)
  logInfo('removeSectionsInWebView', `result=${resultStr} changeMessage="${changeMessage}"`)
  return resultStr
}

/**
 * Convenience function to update pluginData in the React window.
 * Always merges inside the WebView (`patchPluginDataInWebView`) so the plugin never calls
 * `getGlobalSharedData` / re-serializes the full window (that hung perspective switch after large paints).
 * Optional `baseReactWindowData` is only updated locally for incremental carry-forward (section merge).
 * @param {TAnyObject} changeObject - the fields inside pluginData to update
 * @param {string} changeMessage
 * @param {?TAnyObject} baseReactWindowData - prior window payload to mutate locally for carry-forward
 * @returns {Promise<?TAnyObject>} the carried window data (for further merges), or a shell / null
 * @usage await setPluginData({ refreshing: false, lastFullRefresh: new Date() }, 'Finished Refreshing all sections')
 */
export async function setPluginData(
  changeObject: TAnyObject,
  changeMessage: string = '',
  baseReactWindowData: ?TAnyObject = null,
): Promise<?TAnyObject> {
  const patchResult = await patchPluginDataInWebView(changeObject, changeMessage)
  if (patchResult !== 'ok') {
    logWarn('setPluginData', `patchPluginDataInWebView returned "${patchResult}" for "${changeMessage}"`)
    return baseReactWindowData
  }
  if (baseReactWindowData) {
    baseReactWindowData.pluginData = { ...(baseReactWindowData.pluginData || {}), ...changeObject }
    return baseReactWindowData
  }
  // Shell for callers that want to continue without a follow-up get (e.g. perspective switch seed).
  return { pluginData: { ...changeObject } }
}

/**
 * Merge newSections into existingSections by section ID.
 * For TAG sections, also match by tag name so a refresh that changed ID scheme (TAG_0 -> TAG:#work)
 * or a partial per-tag refresh still replaces the right row.
 * @param {Array<TSection>} existingSections
 * @param {Array<TSection>} newSections
 * @returns {Array<TSection>}
 */
export function mergeSections(existingSections: Array<TSection>, newSections: Array<TSection>): Array<TSection> {
  newSections.forEach((newSection) => {
    let existingIndex = existingSections.findIndex((existingSection) => existingSection.ID === newSection.ID)
    if (existingIndex < 0 && newSection.sectionCode === 'TAG') {
      existingIndex = existingSections.findIndex(
        (existingSection) => existingSection.sectionCode === 'TAG' && existingSection.name === newSection.name,
      )
    }
    if (existingIndex > -1) {
      existingSections[existingIndex] = newSection
    } else {
      existingSections.push(newSection)
    }
  })

  return existingSections
}

/**
 * Helper function to create a sectionItem object from its constituent parts.
 *
 * @param {string} id - The ID of the sectionItem.
 * @param {string} sectionCode - The section code of the sectionItem.
 * @param {TParagraphForDashboard} p - The paragraph data for the sectionItem.
 * @param {string?} theType - The type of the sectionItem (if not given, will use the para's type)
 * @returns {SectionItem} A sectionItem object.
 */
export function createSectionItemObject(
  id: string,
  sectionCode: string,
  p: TParagraphForDashboard,
  theType?: TItemType
): TSectionItem {
  try {
    if (!p) {
      throw new Error(`In ID ${id}, para is null`)
    } else if (!p.filename || !p.type) {
      throw new Error(`In ID ${id}, para is missing filename or type`)
    }
    const itemObj: TSectionItem = {
      ID: id,
      // Cast: createSectionItemsFromParas() also passes the '<CODE>_REF' referenced-section variants
      // (e.g. 'DT_REF'), which TSectionCode does not list. Widening TSectionCode is the real fix.
      sectionCode: (sectionCode: any),
      // Cast: p.type is the full NotePlan ParagraphType ('title', 'text', 'done', ...), which is wider
      // than TItemType. Only open/checklist paras reach here, but narrowing needs a runtime guard.
      itemType: theType ?? (p.type: any),
      para: p,
      teamspaceTitle: '',
    }
    const thisNote = getNoteFromFilename(p.filename)
    if (thisNote) {
      const possTeamspaceTitle = getTeamspaceTitleFromNote(thisNote)
      if (possTeamspaceTitle !== '') {
        itemObj.teamspaceTitle = possTeamspaceTitle
        logDebug('createSectionItemObject', `- added teamspaceTitle ${possTeamspaceTitle}`)
      }
    } else {
      logWarn('createSectionItemObject', `- cannot get note from para {${p.content}} -- probably a Teamspace API problem`)
    }
    return itemObj
  } catch (error) {
    logError('createSectionItemObject', `${error.message} from {${p?.content}}`)
    // Casts as above: sectionCode may be a '<CODE>_REF' variant, and p.type is the wider ParagraphType.
    return { ID: id, sectionCode: (sectionCode ?? '': any), itemType: theType ?? (p.type: any) ?? 'error', para: p }
  }
}

/**
 * Make a sectionItem for each open item (para) of interest.
 * Note: sometimes non-open items are included, e.g. other types of timeblocks. They need to be filtered out first.
 * @param {Array<TParagraphForDashboard>} sortedOrCombinedParas
 * @param {string} sectionCode - The section code to use for item IDs and sectionCode field (e.g., 'DT', 'M', 'TAG-0')
 * @returns {Array<TSectionItem>}
 */
export function createSectionItemsFromParas(sortedOrCombinedParas: Array<TParagraphForDashboard>, sectionCode: string): Array<TSectionItem> {
  let itemCounter = 0
  const items: Array<TSectionItem> = []

  for (const socp of sortedOrCombinedParas) {
    const thisID = `${sectionCode}-${itemCounter}`
    // For title paragraphs with timeblocks, set itemType to 'timeblock' for consistent display
    const itemType = ['title', 'list'].includes(socp.type) ? 'timeblock' : undefined
    const thisSectionItemObject = createSectionItemObject(thisID, sectionCode, socp, itemType)
    items.push(thisSectionItemObject)
    itemCounter++
  }

  // Link each child to its real parent paragraph when that paragraph is also in this section.
  // A child whose parent was filtered out of the section keeps isAChild and gets no parentID,
  // so the display can show it flush with the orphan marker instead of under the previous task.
  const idByNoteLine: Map<string, string> = new Map()
  for (const item of items) {
    const filename = item.para?.filename ?? ''
    const lineIndex = item.para?.lineIndex
    if (filename !== '' && typeof lineIndex === 'number') {
      idByNoteLine.set(`${filename}|${String(lineIndex)}`, item.ID)
    }
  }
  for (const item of items) {
    const para = item.para
    if (!para?.isAChild || typeof para.parentLineIndex !== 'number') continue
    const parentFilename = para.parentFilename || para.filename || ''
    const parentID = idByNoteLine.get(`${parentFilename}|${String(para.parentLineIndex)}`)
    if (parentID && parentID !== item.ID) item.parentID = parentID
    else item.parentMissingFromSection = true
  }
  return items
}

export function getDisplayListOfSectionCodes(sections: Array<TSection>): string {
  const outputList = []
  sections.forEach((s) => {
    if (s.sectionCode === 'TAG') {
      outputList.push(`${s.sectionCode}(${s.name})`)
    } else {
      outputList.push(s.sectionCode)
    }
  })
  return outputList.join(',')
}


/**
 * Finds all items within the provided sections that match the given field/value pairs.
 *
 * @param {Array<TSection>} sections - An array of section objects containing sectionItems.
 * @param {Array<string>} fieldPathsToMatch - An array of field paths (e.g., 'para.filename', 'itemType') to match against.
 * @param {Object<string, string|RegExp>} fieldValues - An object containing the field values to match against. Values can be strings or regular expressions.
 * @returns {Array<SectionItemIndex>} An array of objects containing the section index and item index for each matching item.
 * @example const indexes = findSectionItems(sections, ['itemType', 'filename', 'para.content'], { itemType: /open|checklist/, filename: oldFilename, 'para.content': oldContent }) // find all references to this content (could be in multiple sections)
 * @author @dwertheimer
 */
export function findSectionItems(
  sections: Array<TSection>,
  fieldPathsToMatch: Array<string>,
  fieldValues: { [key: string]: string | RegExp }
): Array<{ sectionIndex: number; itemIndex: number }> {
  logDebug('findSectionItems', `-> looking for items with ${fieldPathsToMatch.join(', ')} = ${JSP(fieldValues)}`)
  const matches: Array<{ sectionIndex: number; itemIndex: number }> = []
  sections.forEach((section, sectionIndex) => {
    section.sectionItems.forEach((item, itemIndex) => {
      const isMatch = fieldPathsToMatch.every((fieldPath) => {
        const itemFieldValue = getNestedValue(item, fieldPath)
        if (!itemFieldValue) {
          logDebug(`findSectionItems: ${fieldPath} is undefined in ${JSP(item)} -- may be ok if you are looking for a task and this is a review item`)
          return false
        }
        const fieldValue = fieldValues[fieldPath]
        if (fieldValue instanceof RegExp) {
          return fieldValue.test(itemFieldValue)
        } else {
          // logDebug(`findSectionItems:`,
          //   `${item.ID} itemFieldValue: ${itemFieldValue} ${
          //     itemFieldValue ? (itemFieldValue === fieldValue ? 'equals' : 'does not equal') : 'is undefined'
          //   } fieldValue: ${fieldValue}`,
          // )
          return itemFieldValue ? itemFieldValue === fieldValue : false
        }
      })

      if (isMatch) {
        matches.push({ sectionIndex, itemIndex })
      }
    })
  })

  return matches
}

/**
 * Fields copied onto an existing task/checklist row after the underlying paragraph changes.
 * Includes note identity so a calendar -> regular "Move to Note" updates the row in place
 * (filename, note type, title), not only the task text.
 */
export const TASK_LINE_UPDATE_FIELD_PATHS: Array<string> = [
  'para.filename',
  'para.noteType',
  'para.title',
  'para.content',
  'para.rawContent',
  'para.prefix',
  'para.type',
  'para.priority',
  'para.dueDate',
  'para.lineIndex',
  'para.indents',
  'para.changedDate',
  'para.isTeamspace',
  'para.icon',
  'para.iconColor',
  'para.startTime',
  'para.endTime',
  'para.hasChild',
  'para.isAChild',
  'para.parentLineIndex',
  'para.parentFilename',
  'para.linkedNoteIcons',
]

/**
 * Write an updated dashboard paragraph onto the matching section rows.
 * Empty icon / title / linked-note icons are written too, so a move off a calendar note
 * does not keep the old note's icon or title.
 * @param {Array<TSection>} sections
 * @param {Array<{ sectionIndex: number, itemIndex: number }>} indexes
 * @param {TParagraphForDashboard} updatedParagraph
 * @returns {Array<TSection>}
 */
export function applyUpdatedTaskParagraph(
  sections: Array<TSection>,
  indexes: Array<{ sectionIndex: number, itemIndex: number }>,
  updatedParagraph: TParagraphForDashboard,
): Array<TSection> {
  const paraForUpdate: { [string]: any } = {
    ...updatedParagraph,
    title: updatedParagraph.title ?? '',
    prefix: updatedParagraph.prefix ?? '',
    icon: updatedParagraph.icon ?? '',
    iconColor: updatedParagraph.iconColor ?? '',
    linkedNoteIcons: updatedParagraph.linkedNoteIcons ?? null,
  }
  const fieldPaths = TASK_LINE_UPDATE_FIELD_PATHS.slice()
  const updatedValues: { [string]: any } = { para: paraForUpdate }
  if (updatedParagraph.type === 'open' || updatedParagraph.type === 'checklist') {
    updatedValues.itemType = updatedParagraph.type
    fieldPaths.unshift('itemType')
  }
  return copyUpdatedSectionItemData(indexes, fieldPaths, updatedValues, sections)
}

/**
 * Copies specified fields from a provided object into the corresponding sectionItems in the sections array.
 *
 * @param {Array<{ sectionIndex: number, itemIndex: number }>} results - An array of results from the findSectionItems function, containing section and item indices.
 * @param {Array<string>} fieldPathsToReplace - An array of field paths (maybe nested) within TSectionItem (e.g. ['itemType', 'para.filename']) to copy from the provided object.
 * @param {Object} updatedValues - The object containing the field values to be copied -- the keys are the field paths (can be strings with dots, e.g. para.filename) and the values are the values to copy.
 * @param {Array<TSection>} sections - The original sections array to be modified.
 * @returns {Array<TSection>} The modified sections array with the specified fields copied into the corresponding sectionItems.
 */
export function copyUpdatedSectionItemData(
  results: Array<{ sectionIndex: number, itemIndex: number }>,
  fieldPathsToReplace: Array<string>,
  updatedValues: { [key: string]: any },
  sections: Array<TSection>,
): Array<TSection> {
  results.forEach(({ sectionIndex, itemIndex }) => {
    const sectionItem = sections[sectionIndex].sectionItems[itemIndex]

    fieldPathsToReplace.forEach((fieldPath) => {
      // const [firstField, ...remainingPath] = fieldPath.split('.')
      const value = getNestedValue(updatedValues, fieldPath)
      if (value !== undefined) {
        setNestedValue(sectionItem, fieldPath, value)
      }
    })
    sectionItem.updated = true
  })

  return sections
}

/**
 * Test whether a TSectionItem should be treated as a Win based on the configured `winsPriorityMarker`.
 * The three user-facing markers map 1:1 to NotePlan's `paragraph.priority` values, so the check is
 * purely numeric:
 *  - `'>>'`  -> priority === 4
 *  - `'!!!'` -> priority === 3
 *  - `'!!'`  -> priority === 2
 * Falls back to the `>>` rule (priority 4) when the marker is missing or unrecognised.
 * @param {TSectionItem} item
 * @param {string} winsPriorityMarker - one of '>>', '!!!', '!!'
 * @returns {boolean}
 */
export function isWinItem(item: TSectionItem, winsPriorityMarker: string): boolean {
  const priority = item.para?.priority ?? 0
  switch (winsPriorityMarker) {
    case '!!!':
      return priority === 3
    case '!!':
      return priority === 2
    case '>>':
    default:
      return priority === 4
  }
}
