// @flow
//-----------------------------------------------------------------------------
// Constants for Dashboard code.
// Check each of them when adding a new Section.
// Last updated 2026-12-21 for v2.8.0.b5 by @Claude
//-----------------------------------------------------------------------------
import pluginJson from '../plugin.json'
import type { TSearchFilterOptions, TSearchPanelOptions, TSectionDetails, TSectionCode } from './types'

// NOTE: Dashboard Settings are in the src/dashboardSettingsItems.js file

// Note: Needs to be set in plugin.json file for each sidebarView windowID
export const WEBVIEW_WINDOW_ID = `${pluginJson['plugin.id']}.main` // will be used as the customId for your window

export const ALL_SECTION_DETAILS: Array<TSectionDetails> = [
  { sectionCode: 'TB', sectionName: 'Current time blocks', showSettingName: 'showTimeBlockSection' },
  { sectionCode: 'REM', sectionName: 'Reminders', showSettingName: 'showRemindersSection' },
  { sectionCode: 'WINS', sectionName: 'Wins', showSettingName: 'showWinsSection' },
  { sectionCode: 'DT', sectionName: 'Today', showSettingName: 'showTodaySection' },
  { sectionCode: 'DY', sectionName: 'Yesterday', showSettingName: 'showYesterdaySection' },
  { sectionCode: 'DO', sectionName: 'Tomorrow', showSettingName: 'showTomorrowSection' },
  { sectionCode: 'LW', sectionName: 'Last Week', showSettingName: 'showLastWeekSection' },
  { sectionCode: 'W', sectionName: 'This Week', showSettingName: 'showWeekSection' },
  { sectionCode: 'M', sectionName: 'Month', showSettingName: 'showMonthSection' },
  { sectionCode: 'Q', sectionName: 'Quarter', showSettingName: 'showQuarterSection' },
  { sectionCode: 'Y', sectionName: 'Year', showSettingName: 'showYearSection' },
  // TAG types are treated specially (one for each tag a user wants to see).
  // Use getTagSectionDetails() to get them
  // sectionName set later to reflect the tagsToShow setting
  { sectionCode: 'TAG', sectionName: '', showSettingName: `showTagSection` },
  { sectionCode: 'PROJACT', sectionName: 'Active Projects', showSettingName: 'showProjectActiveSection' },
  { sectionCode: 'PROJREVIEW', sectionName: 'Projects to Review', showSettingName: 'showProjectReviewSection' },
  { sectionCode: 'PRIORITY', sectionName: 'Priority', showSettingName: 'showPrioritySection' },
  { sectionCode: 'OVERDUE', sectionName: 'Overdue', showSettingName: 'showOverdueSection' },
  { sectionCode: 'SEARCH', sectionName: 'Search', showSettingName: '' },
  { sectionCode: 'NOTES', sectionName: 'Notes', showSettingName: 'showNotesSection' }, // off by default
  // For possible future use:
  // { sectionCode: 'SAVEDSEARCH', sectionName: 'Saved Search', showSettingName: 'showSavedSearchSection' },
]

export const ALL_SECTION_CODES: Array<TSectionCode> = ALL_SECTION_DETAILS.map((s) => s.sectionCode)

/* Sections backed by Reviews `allProjectsList.json`. Exclude from editor-trigger "refresh all" so we do not double-refresh (and race) right after `updateDashboardIfOpen` from list writes. */
export const SECTION_CODES_FROM_ALL_PROJECTS_JSON: Array<TSectionCode> = ['PROJACT', 'PROJREVIEW']

export const ALL_CALENDAR_SECTION_CODES: Array<TSectionCode> = ['DT', 'DY', 'DO', 'LW', 'W', 'M', 'Q', 'Y']

export const DEFAULT_SECTION_DISPLAY_ORDER = ['WHATSNEW', 'SEARCH', 'SAVEDSEARCH', 'NOTES', 'WINS', 'TB', 'DT', 'DY', 'DO', 'LW', 'W', 'M', 'Q', 'Y', 'REM', 'TAG', 'OVERDUE', 'PRIORITY', 'PROJACT', 'PROJREVIEW']

// change this order to change which duplicate items get kept - the first on the list. Should not include 'DONT_DEDUPE_SECTION_CODES' below.
// TB before REM/DT so timed reminders (due now) kept in Current time blocks are stripped from later sections when hideDuplicates is on.
// WINS before DT/W/M/Q so hideDuplicates keeps high priority Wins and strips them from period sections.
// TAG before DT/W/M/Q so hideDuplicates keeps TAG items and strips them from period sections.
export const SECTION_PRIORITY_FOR_DEDUPING = ['TB', 'REM', 'TAG', 'WINS', 'DT', 'DY', 'DO', 'LW', 'W', 'M', 'Q', 'Y', 'PRIORITY', 'OVERDUE']

// When 'Calendar note terms to include' is set, Hide Duplicates reorders so these sections beat TAG.
// Membership only - final order still comes from SECTION_PRIORITY_FOR_DEDUPING (WINS before calendar periods).
// See adjustDedupPriorityForCalendarFocus in sectionHelpers.js
// $FlowFixMe[incompatible-type]
export const SECTIONS_PRIORITY_BEFORE_TAG_WHEN_CALENDAR_FOCUS: Array<TSectionCode> = ['WINS', ...ALL_CALENDAR_SECTION_CODES, 'OVERDUE']

// Those sections we can't or shouldn't attempt to dedupe:
// - PROJREVIEW and PROJACT as they aren't about paragraphs, but notes
export const DONT_DEDUPE_SECTION_CODES = ['NOTES', 'WHATSNEW', 'PROJACT', 'PROJREVIEW', 'SEARCH', 'SAVEDSEARCH']

// Sections whose items always flow in one column (a single prose body reads badly split across columns).
export const SINGLE_COLUMN_SECTION_CODES: Array<TSectionCode> = ['NOTES', 'WHATSNEW']

// Enable interactive processing for these section codes.
// TB is Time Blocks / Timed Items / Timed Reminders (timed reminders live here).
export const INTERACTIVE_PROCESSING_POSSIBLE_SECTION_TYPES = ['DT', 'DY', 'DO', 'LW', 'W', 'M', 'Q', 'Y', 'TAG', 'OVERDUE', 'PRIORITY', 'REM', 'TB', 'PROJACT', 'PROJREVIEW']

// When the user toggles visibility of a calendar period section only, refresh these sections (if enabled).
// This ensures Wins / Priority / Overdue deduping stays correct.
export const SECTIONS_TO_REFRESH_AFTER_CHANGE_OF_VISIBILITY_OF_CALENDAR_SECTIONS: Array<TSectionCode> = ['WINS', 'PRIORITY', 'OVERDUE']

// Search panel switches, the first time it is used. Deliberately the widest search, unlike x-callback searches (below).
export const DEFAULT_SEARCH_PANEL_OPTIONS: TSearchPanelOptions = {
  noteTypesToInclude: ['notes', 'calendar'],
  applyCurrentFilteringToSearch: false,
  dontSearchFutureItems: false,
  caseSensitiveSearching: false,
  fullWordSearching: false,
}

// What x-callback searches use, as they don't come from the Search panel. These were the defaults of 2 Dashboard settings, removed in v2.8.0.b1.
export const XCALLBACK_SEARCH_FILTER_OPTIONS: TSearchFilterOptions = {
  applyCurrentFilteringToSearch: true,
  dontSearchFutureItems: true,
}

export const SEARCH_RELATED_SECTION_CODES: Array<TSectionCode> = ['SEARCH', 'SAVEDSEARCH']

// i.e. build in React front end, not in back end
export const SYNTHETIC_SECTION_CODES: Array <TSectionCode> = ['WINS']

// Treat these itemTypes as non-countable message rows: no Interactive / Move-all processing,
// and exclude them from section description counts (congrats, empty-state, filter notices, lookback notices).
export const TREAT_SINGLE_ITEM_TYPES_AS_ZERO_ITEMS = [
  'itemCongrats',
  'winsCongrats',
  'projectCongrats',
  'noSearchResults',
  'preLimitOverdues',
  'filterIndicator',
  'offerToFilter',
]

/* Font Awesome classes for the Item and Wins congrats messages (`section.FAIconClass`); use the same for `winsCongrats` message rows. */
export const WINS_SECTION_HEADER_FA_ICON_CLASS = 'fa-regular fa-trophy'
export const ITEM_CONGRATS_FA_ICON_CLASS = 'fa-light fa-champagne-glasses'

/**
 * Dashboard settings that no longer exist. Any stored values are removed, from both the live dashboardSettings and every
 * Perspective's copy, whenever settings are next saved (which includes plugin update). See dashboardSettingsClean.js.
 */
export const RETIRED_DASHBOARD_SETTING_KEYS: Array<string> = ['applyCurrentFilteringToSearch', 'dontSearchFutureItems', 'FFlag_DebugPanel', 'FFlag_ShowSearchPanel', 'FFlag_ShowTestingPanel', 'FFlag_UsePriorityCache', 'showInfoSection']

/**
 * Dashboard setting keys that can change without re-fetching section item lists.
 * Theme uses CHANGE_THEME. 
 * Display and React-only filters are applied from the settings payload `setPluginData` already sends.
 * `FFlag_*` keys are treated the same in the refresh planner.
 * Keys that do change section JSON are listed in:
 * - `DASHBOARD_SETTING_KEY_SECTION_CODES`,
 * - `DASHBOARD_VISIBILITY_SETTING_TO_SECTION_CODE`, or
 * - `DASHBOARD_SETTING_KEYS_REQUIRING_ALL_ENABLED_SECTIONS_REFRESH`.
 */
export const DASHBOARD_SETTING_KEYS_NOT_REQUIRING_DISPLAY_OR_CONTENT_REFRESH: Set<string> = new Set([
  ...RETIRED_DASHBOARD_SETTING_KEYS,
  'autoUpdateAfterIdleTime',
  'customSectionDisplayOrder',
  'dashboardTheme',
  'displayDensity',
  'displayDoneCounts',
  'enableInteractiveProcessing',
  'enableInteractiveProcessingTransitions',
  'excludeTasksWithTimeblocks',
  'filterPriorityItems',
  'foldersToExcludeFromSearch', // applies from the next search
  'hideDuplicates',
  'hideEmptySections',
  'hidePriorityMarkers',
  'interactiveProcessingHighlightTask',
  'lastModified',
  'moveOnlyShownItemsWhenFiltered',
  'moveSubItems',
  'newTaskSectionHeading',
  'newTaskSectionHeadingLevel',
  'parentChildMarkersEnabled',
  'preferredWindowType',
  'rescheduleNotMove',
  'settingsMigrated',
  'showFeatureFlagMenu',
  'showFolderName',
  'showProgressInSections',
  'showScheduledDates',
  'showTaskContext',
  'showWinsSection',
  'treatTopPriorityAsWins',
  'triggerLogging',
  'useLiteScheduleMethod',
  'useTodayDate',
  'winsPriorityMarker',
])

/* Sections that are made up of Paragraphs. (So not Project sections.) */
export const DASHBOARD_PARAGRAPH_SECTION_CODES: Array<TSectionCode> = ['TB', 'DT', 'DY', 'DO', 'LW', 'W', 'M', 'Q', 'Y', 'TAG', 'OVERDUE', 'PRIORITY', 'SEARCH']

/* Sections that can show Apple Reminders rows (the Reminders section plus hosts that inject reminders). */
export const DASHBOARD_REMINDER_HOST_SECTION_CODES: Array<TSectionCode> = ['TB', 'REM', 'DT', 'DY', 'DO', 'OVERDUE']

/* Sections that show current (timed / today / yesterday / tomorrow) reminders. */
export const DASHBOARD_CURRENT_REMINDER_SECTION_CODES: Array<TSectionCode> = ['TB', 'DT', 'DY', 'DO']

/* Sections whose _generators_ apply limit to `maxItemsToShowInSection`. Other sections apply that cap at _display time_ (in React). */
export const DASHBOARD_BACKEND_ITEM_LIMIT_SECTION_CODES: Array<TSectionCode> = ['PRIORITY', 'SEARCH', 'SAVEDSEARCH', 'REM', 'OVERDUE']

/**
 * Setting key to the section codes to regenerate, whether the value turned on or off.
 * `showRemindersSection` is here, not in the visibility map: turning it off must strip reminder rows from host sections.
 */
export const DASHBOARD_SETTING_KEY_SECTION_CODES: { [string]: Array<TSectionCode> } = {
  showRemindersSection: DASHBOARD_REMINDER_HOST_SECTION_CODES,
  includedReminderLists: DASHBOARD_REMINDER_HOST_SECTION_CODES,
  showCurrentReminders: DASHBOARD_CURRENT_REMINDER_SECTION_CODES,
  showUndatedOverdueReminders: ['REM', 'OVERDUE'],
  hideTimedRemindersUntilDue: ['TB'],
  lookBackDaysForOverdue: ['OVERDUE'],
  overdueSortOrder: ['OVERDUE', 'TAG'],
  includeFutureTagMentions: ['TAG'],
  tagsToShow: ['TAG'],
  notesSectionFilename: ['NOTES'],
  showProjectActiveOnlyWithNextActions: ['PROJACT'],
  separateSectionForReferencedNotes: ALL_CALENDAR_SECTION_CODES,
  applyIgnoreTermsToCalendarHeadingSections: ALL_CALENDAR_SECTION_CODES,
  includedCalendarSections: ['PRIORITY', 'OVERDUE', ...ALL_CALENDAR_SECTION_CODES],
  ignoreItemsWithTerms: DASHBOARD_PARAGRAPH_SECTION_CODES,
  ignoreChecklistItems: DASHBOARD_PARAGRAPH_SECTION_CODES,
  excludeChecklistsWithTimeblocks: ['TB', ...ALL_CALENDAR_SECTION_CODES],
  maxItemsToShowInSection: DASHBOARD_BACKEND_ITEM_LIMIT_SECTION_CODES,
}

/**
 * Show-setting to the one section to generate when that setting is turned on.
 * Turning it off is `CLOSE_UNNEEDED_SECTIONS` only.
 * Calendar period show-settings are not here: they also refresh Wins / Priority / Overdue.
 * Cursor says this is needed as well ALL_SECTION_DETAILS above.
 */
export const DASHBOARD_VISIBILITY_SETTING_TO_SECTION_CODE: { [string]: TSectionCode } = {
  showTimeBlockSection: 'TB',
  showPrioritySection: 'PRIORITY',
  showOverdueSection: 'OVERDUE',
  showNotesSection: 'NOTES',
  showSavedSearchSection: 'SAVEDSEARCH',
  showProjectActiveSection: 'PROJACT',
  showProjectReviewSection: 'PROJREVIEW',
}

/**
 * Setting keys that change which notes every section can see. Refresh every enabled section.
 * Same list as Reviews note scope (`DASHBOARD_NOTE_SCOPE_SETTING_KEYS`).
 */
export const DASHBOARD_SETTING_KEYS_REQUIRING_ALL_ENABLED_SECTIONS_REFRESH: Array<string> = ['includedFolders', 'excludedFolders', 'includedTeamspaces']

// Sections that can inject congrats / empty messages after refresh when hideEmptySections is off.
// WINS is omitted: empty Wins only shows congrats after local completion of defined wins (Section.jsx).
export const CAN_HAVE_EMPTY_SECTION_MESSAGES = ['DT', 'W', 'M', 'Q', 'TAG', 'PROJACT', 'PROJREVIEW']
