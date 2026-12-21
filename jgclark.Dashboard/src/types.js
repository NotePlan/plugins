// @flow
//-----------------------------------------------------------------------------
// Types for Dashboard code
// Last updated 2026-12-21 for v2.8.0.b3 by @Claude
//-----------------------------------------------------------------------------

// Types for Settings

import type { TReminder, TReminderDisplayById } from '@helpers/NPReminders'
import type { TSettingItem as TDialogSettingItem, TSettingItemType as TDialogSettingItemType } from '@helpers/react/DynamicDialog/DynamicDialog'
// DynamicDialog's own (un-widened) setting item, for things that are handed straight to DynamicDialog, e.g. action button form fields.
export type { TSettingItem as TDialogSettingItem } from '@helpers/react/DynamicDialog/DynamicDialog'

export type TDashboardLoggingConfig = {
  _logLevel: string,
  _logTimer: boolean,
}

export type TNotePlanSettings = {
  defaultFileExtension: string,
  doneDatesAvailable: boolean,
  timeblockMustContainString: string,
  currentTeamspaces?: Array<TTeamspace>,
  // NotePlan Markdown preferences for which list markers make a task (undefined if NotePlan returned nothing)
  isAsteriskTodo?: boolean, // "Recognize * as todo": a bare '* ' line is a task (else a bullet)
  isDashTodo?: boolean, // "Recognize - as todo": a bare '- ' line is a task (else a bullet)
  isNumbersTodo?: boolean, // "Recognize 1. as todo": a '1. ' line is a task (else a numbered line)
  defaultTodoCharacter?: string, // '*' or '-': the marker NotePlan writes for new tasks
}

/*
 * IMPORTANT:
 * Note: DO NOT USE THE WORD "SHOW" AT THE FRONT OF ANY SETTING NAME UNLESS IT IS A SECTION
 */
export type TDashboardSettings = {
  /* "GLOBAL" SETTINGS WHICH APPLY TO ALL PERSPECTIVES ------------------- */
  // Note: add dashboard-global keys to cleanDashboardSettingsInAPerspective() so they are not saved into perspective defs. Do NOT add them to ALLOWED_ROOT_KEYS (that set is only for settings.json root keys).
  usePerspectives: boolean,
  applyIgnoreTermsToCalendarHeadingSections: boolean,
  preferredWindowType: string, // 'New Window' | 'Main Window' | 'Split View'
  showFeatureFlagMenu?: boolean, // hidden; when true, shows Feature Flags menu outside DEV logging mode

  /* FEATURE FLAGS ------------------------------------------------------ */
  // DBW: TODO: Being more specific about "global" settings: save the searchSettings object to dashboardSettings
  FFlag_DebugPanel?: boolean, // to show debug pane
  FFlag_ShowTestingPanel?: boolean,
  FFlag_ForceInitialLoadForBrowserDebugging?: boolean, // to force full load in browser
  FFlag_HardRefreshButton?: boolean,
  FFlag_ShowSectionTimings?: boolean,
  FFlag_UsePriorityCache?: boolean, // Priority note-index cache; on unless explicitly false

  /* SETTINGS THAT ARE CALCULATED AND PASSED BY THE PLUGIN ------------- */
  defaultFileExtension?: string,
  doneDatesAvailable?: boolean,
  lastChange: string, // not really a setting, but a way to track the last change made
  migratedSettingsFromOriginalDashboard?: boolean,
  pluginID?: string,
  timeblockMustContainString?: string,
  triggerLogging?: boolean,

  /* PERSPECTIVE-SPECIFIC SETTINGS ------------------------------------- */
  // autoAddTrigger: boolean, // Note: removed in v2.1
  // sharedSettings: any, // Note: no longer needed after settings refactor
  // Note: if you add a new setting, make sure to
  // - update the dashboardSettingsDefaults object in dashboardSettings.js [TODO: this doesn't seem to be true anymore?]
  // - update the getDashboardSettings() function in dashboardHelpers.js if it is type number
  // - possibly update the cleanDashboardSettingsInAPerspective() function in perspectiveHelpers.js
  // Note: if you change a setting name, make sure to update the following:
  // - the onUpdateOrInstall() function in index.js to handle most of the migration
  // - the dashboardSettingsDefaults object in dashboardSettings.js
  // - the cleanDashboardSettingsInAPerspective() function in perspectiveHelpers.js
  // Note: if you remove a setting, add its key to RETIRED_DASHBOARD_SETTING_KEYS in constants.js, so that stored copies are cleaned up
  autoUpdateAfterIdleTime: number,
  dashboardTheme: string,
  displayDensity: string, // 'Normal' | 'Compact'
  displayDoneCounts: boolean,
  enableInteractiveProcessing: boolean,
  enableInteractiveProcessingTransitions: boolean,
  excludeChecklistsWithTimeblocks: boolean,
  excludedFolders: string, // Note: Run through stringListOrArrayToArray() before use
  excludeTasksWithTimeblocks: boolean,
  filterPriorityItems: boolean, // also kept in a DataStore.preference key
  foldersToExcludeFromSearch: string, // Dashboard-wide, not per Perspective. Note: Run through stringListOrArrayToArray() before use
  moveOnlyShownItemsWhenFiltered: boolean, // from v2.3.0
  hideDuplicates: boolean,
  // When true: hide enabled sections that have no open items after refresh/initial load.
  // Completing the last item still shows the congrats / empty message until the next refresh (see Section.jsx).
  hideEmptySections: boolean,
  hidePriorityMarkers: boolean,
  ignoreChecklistItems: boolean,
  ignoreItemsWithTerms: string, // Note: Run through stringListOrArrayToArray() before use
  includedCalendarSections: string, // Calendar note terms: heading prefixes and/or content substrings. Note: Run through stringListOrArrayToArray() before use
  includedFolders: string, // Note: Run through stringListOrArrayToArray() before use
  includedReminderLists: string, // CSV display order for this Perspective. Blank = NotePlan-enabled lists (their usual order). Run through stringListOrArrayToArray() before use.
  includedTeamspaces: Array<string>, // Array of teamspace IDs to include ('private' for Private space)
  showFolderName: boolean,
  showScheduledDates: boolean,
  /** Days ahead at which the due-date chip starts. 0 shows today and overdue only. */
  showDueDatesWithinDays: number,
  showTaskContext: boolean,
  includeFutureTagMentions: boolean, // from v2.3.0
  interactiveProcessingHighlightTask: boolean,
  lastModified?: string,
  lookBackDaysForOverdue: number,
  maxItemsToShowInSection: number,
  moveSubItems: boolean,
  newTaskSectionHeading: string,
  newTaskSectionHeadingLevel: number,
  notesSectionFilename: string, // filename of the note to show in the NOTES section. Blank = none.
  overdueSortOrder: string, // 'priority' | 'earliest' | 'most recent'
  parentChildMarkersEnabled: boolean,
  rescheduleNotMove: boolean,
  separateSectionForReferencedNotes: boolean,
  settingsMigrated: boolean,
  showProjectActiveOnlyWithNextActions: boolean, // from v2.4.0
  showProgressInSections: string, // 'none' | 'number completed' | 'number not completed'
  tagsToShow: string, // Note: Run through stringListOrArrayToArray() before use
  useLiteScheduleMethod: boolean,
  useTodayDate: boolean,
  // the following turn on/off different sections: they must start with 'show' and end with 'Section'
  showLastWeekSection: boolean,
  showMonthSection: boolean,
  showOverdueSection: boolean,
  showPrioritySection: boolean,
  showProjectReviewSection: boolean,
  showProjectActiveSection: boolean,
  showQuarterSection: boolean,
  showYearSection: boolean,
  showSavedSearchSection: boolean, // Note: the SEARCH Section doesn't need a setting. This is for future use for SAVEDSEARCH section(s).
  showSearchSection?: boolean, // always forced true when settings are assembled (see getDashboardSettingsDefaults() / dashboardHelpers); optional here because older stored settings won't have it

  showTimeBlockSection: boolean,
  showTodaySection: boolean,
  showTomorrowSection: boolean,
  showWeekSection: boolean,
  showYesterdaySection: boolean,
  showNotesSection: boolean,
  showWinsSection: boolean,
  showRemindersSection: boolean, // Filter master: Show Reminders - gates all reminder display
  showCurrentReminders: boolean, // hidden for now; inject reminders into Timed / Today / Yesterday / Tomorrow (requires showRemindersSection)
  showUndatedOverdueReminders: boolean, // Settings: REM (undated) + past-dated reminders in Overdue (requires showRemindersSection)
  hideTimedRemindersUntilDue: boolean, // Settings: when true, timed-today reminders stay out of TB until due time
  treatTopPriorityAsWins: boolean,
  winsPriorityMarker: string, // '>>', '!!!' or '!!' -- which priority marker to treat as a 'Win'/'big rock' when treatTopPriorityAsWins is true
  customSectionDisplayOrder: ?Array<TSectionCode>
}

/**
 * What a function should accept when it only *reads* dashboard settings.
 *
 * `Partial<TDashboardSettings>` looks like the obvious choice, but object properties are
 * read-write and therefore invariant, so a full `TDashboardSettings` is NOT assignable to
 * `Partial<TDashboardSettings>` — Flow has to check `boolean | void ~> boolean` and fails, once
 * per required property, per call site. Read-only properties are covariant, so wrapping in
 * `$ReadOnly` accepts both a full settings object and a partial one.
 *
 * This is also the more honest description of what these functions receive: the settings object
 * is assembled at runtime by getDashboardSettingsDefaults() from a `TSettingItem` array, so Flow
 * cannot verify that any given "required" key is actually present, and older installs won't have
 * newer keys until defaults are merged in.
 *
 * Use this for parameters. Keep `TDashboardSettings` for the fully-populated object itself.
 */
export type TDashboardSettingsIn = $ReadOnly<Partial<TDashboardSettings>>

/** Keys allowed at the root of settings.json (from plugin.json + logging). */
export const ALLOWED_ROOT_KEYS: Set<string> = new Set([
  'pluginID',
  'dashboardSettings',
  'perspectiveSettings',
  '_logLevel',
  '_logFunctionRE',
  '_logTimer',
  'lastDismissedWhatsNewVersion', // top-level: What's New dismiss persists across perspectives
])

//-----------------------------------------------------------------------------
// Perspectives

// Type for a perspective definition; this includes (most) TDashboardSettings
export type TPerspectiveDef = {
  name: string,
  // TDashboardSettingsIn rather than Partial<TDashboardSettings> so that a fully-populated
  // settings object can be stored here. Properties are invariant, so `Partial<T>` rejected a
  // complete `T` — one error per required property, per assignment site. The field itself is
  // still writable; only its contents are read-only.
  dashboardSettings: TDashboardSettingsIn,
  isModified: boolean,
  isActive: boolean,
  lastModified?: number,
}

export type TPerspectiveSettings = Array<TPerspectiveDef>

// Type for all the plugin settings in the settings.json file
export type TDashboardPluginSettings = {
  ...TDashboardLoggingConfig,
  pluginID: string,
  dashboardSettings: Partial<TDashboardSettings>,
  perspectiveSettings: TPerspectiveSettings,
  /** Set when the user dismisses What's New; section stays hidden until a later version with plugin.showWhatsNew. */
  lastDismissedWhatsNewVersion?: string,
}

//-----------------------------------------------------------------------------
// Other types

export type TSectionCode = 'DT' | 'DY' | 'DO' | 'W' | 'LW' | 'M' | 'Q' | 'Y' | 'WINS' | 'TAG' | 'PRIORITY' | 'OVERDUE' | 'PROJACT' | 'PROJREVIEW' | 'TB' | 'SEARCH' | 'SAVEDSEARCH' | 'NOTES' | 'REM' | 'WHATSNEW'
// Note: NOTES added v2.8.0.b3 -- body of a note chosen per Perspective (replaced INFO, which was only for testing)
// Note: WINS added v2.4.0 (TEST:) as a synthetic section built from priority-4 items in current calendar sections.
// Note: REM added v2.5.0 from Apple Reminders
// Note: WHATSNEW added v2.7.0.b6 -- auto-shown release notes until dismissed
// Note: When adding a new section code, make sure to update the constants in constants.js and dashboardSettings.js files, and getSomeSectionsData in dataGeneration.js

/**
 * Logical (non-section) refresh token used by task/reminder dialogs.
 * Resolved at click time to the open item's actual sectionCode via resolveSectionCodesToRefresh.
 */
export type TLogicalSectionCode = 'ITEM_ORIG_SECTION'

/** Real section codes plus dialog-only logical tokens for sectionCodesToRefresh button defs. */
export type TSectionCodeOrLogical = TSectionCode | TLogicalSectionCode

export type TSectionDetails = { sectionCode: TSectionCode, sectionName: string, showSettingName: string }

/** Which results a Dashboard search leaves out, beyond what SearchExtensions does. */
export type TSearchFilterOptions = {
  applyCurrentFilteringToSearch: boolean,
  dontSearchFutureItems: boolean,
}

/** Choices made in the header's Search panel. They apply to that one search (and its refreshes). */
export type TSearchPanelOptions = {
  noteTypesToInclude: Array<'notes' | 'calendar'>,
  applyCurrentFilteringToSearch: boolean,
  dontSearchFutureItems: boolean,
  caseSensitiveSearching: boolean,
  fullWordSearching: boolean,
}

// details for a section
export type TSection = {
  ID: string,
  name: string, // display name 'Today', 'This Week', 'This Month' ... 'Projects', 'Done'
  showSettingName: string, // setting for whether to hide this section
  sectionCode: TSectionCode,
  isReferenced: boolean,
  description: string,
  sectionItems: Array<TSectionItem>,
  FAIconClass?: string, // CSS class to show FA Icons
  sectionTitleColorPart?: string, // `sidebarX` string to use in `var(--fg-...)` color, or if not given, will default to `var(--item-icon-color)`
  note?: TNoteForDashboard, // NOTES only: the note shown, for the link in the section heading
  sectionFilename?: string, // filename for relevant calendar note, or the NOTES section's note (or not given for other sections). Note: will not be a full Teamspace filepath
  actionButtons?: Array<TActionButton>,
  generatedDate?: Date, // note different from lastFullRefresh on whole project
  totalCount?: number, // for when not all possible items are passed in pluginData
  doneCounts?: TDoneCount, // number of tasks completed in the relevant calendar note (and potentially at a given priority)
  showColoredBackground?: boolean, // whether to show a colored background for the section
  searchTerms?: string, // SEARCH only: original query string so getSomeSectionsData can re-run this ad-hoc search on refresh.
  searchPanelOptions?: TSearchPanelOptions, // SEARCH only: choices made in the Search panel (if used), so a refresh re-runs the same search.
}

export type TItemType = 'open' | 'checklist' | 'itemCongrats' | 'winsCongrats' | 'project' | 'projectCongrats' | 'filterIndicator' | 'offerToFilter' | 'timeblock' | 'noSearchResults' | 'info' | 'richMarkdown' | 'preLimitOverdues' | 'error' | 'reminder'
// Note: If you add a new item type, make sure to update the ItemRow.jsx and StatusIcon.jsx components to display it properly
// Note: richMarkdown (v2.7.0.b6) holds pre-rendered HTML for NOTES / WHATSNEW

// an item within a section, with optional TParagraphForDashboard
export type TSectionItem = {
  ID: string,
  sectionCode: TSectionCode, // needed to make it much easier to walk up the tree. E.g. when updating the done count for the section.
  itemType: TItemType,
  para?: TParagraphForDashboard, // where it is a paragraph-type item (not 'project')
  project?: TProjectForDashboard,
  reminder?: TReminderForDashboard,
  message?: string, // for items that don't have a para or project or reminder
  html?: string, // pre-rendered HTML for richMarkdown items (NOTES / WHATSNEW)
  includesMermaid?: boolean, // when true, React should run Mermaid after paint
  updated?: boolean, // used to keep deletes from confusing the dialog which is waiting for updates to the same line
  // updated will be set by the copyUpdatedSectionItemData function when content is modified
  parentID?: string, // dashboard ID of the immediate parent task when that task is also in this section's items. Display indent uses this only if that ID is in the rows actually shown.
  parentMissingFromSection?: boolean, // child whose real parent was not among this section's items. Priority/cap filtering uses parentID instead, when the parent was removed later.
  settingsDialogAnchor?: string, // scroll to this element when the gear icon is clicked
  teamspaceTitle?: string, // if this is from a Teamspace note. TODO: should this move to the TParagraphForDashboard type?
}

// shared properties from note needed for paragraphs and projects
export type TNoteForDashboard = {
  filename: string, // Note: can have a Teamspace prefix, even for Calendar note
  isTeamspace?: boolean, // whether this is from a Teamspace note
  title?: string, // not present for Calendar notes in paragraphs, but required for projects
  icon?: string, // icon from note's frontmatter 'icon' attribute, if present. Note: this is not a full FA icon class like 'fa-regular fa-calendar-star', but just the icon name like 'calendar-star'
  iconColor?: string, // icon color from note's frontmatter 'icon-color' attribute, if present. Note: this is a tailwind color name, e.g. 'blue-500', not a CSS color name like 'blue' or '#0000FF'
}

// Frontmatter icon info for a note linked from mid-task [[wiki links]]
export type TLinkedNoteIconInfo = {
  icon?: string,
  iconColor?: string,
  filename?: string,
}

// reduced paragraph definition
export type TParagraphForDashboard = {
  ...TNoteForDashboard,
  noteType: NoteType /* Notes | Calendar */,
  type: ParagraphType, // paragraph type
  prefix?: string,
  content: string,
  rawContent: string,
  indents: number, // indent level (i.e. children will be 1+)
  lineIndex: number, // needed for child ordering processing
  priority: number, // -1 (not set), 0 (no additional priority) to 4
  blockId?: string,
  startTime?: string, // used to style time blocks
  endTime?: string,
  hasChild?: boolean, // whether it has child item(s)
  isAChild?: boolean, // whether it is a child item
  parentLineIndex?: number, // lineIndex of the immediate parent task in the same note, when isAChild
  parentFilename?: string, // filename of that parent task (same note)
  changedDate?: Date, // required for sorting items in display
  dueDate?: string, // ISO string of due date, or 'none', required for sorting items in display
  /** Icons for notes linked mid-content via [[title]] / [alias]([[title]]); keyed by title without #heading. */
  linkedNoteIcons?: { [string]: TLinkedNoteIconInfo },
  /**
   * Only ever set by demoData.js, which emulates the TParagraph.children() API on its fixture paras.
   * makeDashboardParas() never copies it, so it is absent on every para built from a real note.
   */
  children?: () => $ReadOnlyArray<{ content: string, indents: number }>,
}

// a reminder item within a section (alias of shared TReminder from @helpers/NPReminders)
export type TReminderForDashboard = TReminder

//-----------------------------------------------------------

// a project item within a section
export type TProjectForDashboard = {
  ...TNoteForDashboard,
  title: string /* of the note the task originally comes from (not the Calendar it might be referenced to) */,
  reviewInterval: string /* from the Project instance */,
  nextReviewDays: number /* from the Project instance */,
  percentComplete: number /* from the Project instance */,
  lastProgressComment: string /* from the Project instance */,
  nextActions?: Array<string>, // content of next action(s) from the Project instance (nextActionsRawContent)
}

// details for a UI button
export type TActionButton = {
  display: string,
  actionPluginID: string,
  actionName: TActionType,
  actionParam: string /* NB: all have to be passed as a string for simplicity. For "move all" buttons when filtering is active, may contain '|onlyShown' suffix */,
  postActionRefresh?: Array<TSectionCode>,
  tooltip: string,
  formFields?: Array<TDialogSettingItem>,
  submitOnEnter?: boolean,
  submitButtonText?: string,
  // When set, the WebView opens the header add dialog instead of sending this button to the plugin.
  openAddDialog?: {|
    itemKind: 'task' | 'checklist' | 'reminder',
    noteFilename?: string,
    defaultHeading?: string,
  |},
}

export type TActionType =
  | 'addChecklist'
  | 'addProgress'
  | 'addReminder'
  | 'addTask'
  | 'addTaskAnywhere'
  // | 'addTaskToFuture' // TEST: removed this in v2.4.0.b8as it was not hooked up to any UI element
  | 'cancelProject'
  | 'cancelTask'
  | 'completeProject'
  | 'completeReminder'
  | 'convertReminderToTask'
  | 'completeTask'
  | 'completeTaskThen'
  | 'completeChecklist'
  | 'cancelChecklist'
  | 'closeSearchSection'
  | 'dismissWhatsNew'
  | 'cyclePriorityStateUp'
  | 'cyclePriorityStateDown'
  | 'dashboardSettingsChanged'
  | 'deleteItem'
  | 'deleteReminder'
  | 'incrementallyRefreshSomeSections'
  | 'moveAllLastWeekThisWeek'
  | 'moveAllThisWeekNextWeek'
  | 'moveAllTodayToTomorrow'
  | 'moveAllYesterdayToToday'
  | 'moveOnlyShownLastWeekThisWeek' // from v2.3.0
  | 'moveOnlyShownThisWeekNextWeek' // from v2.3.0
  | 'moveOnlyShownTodayToTomorrow' // from v2.3.0
  | 'moveOnlyShownYesterdayToToday' // from v2.3.0
  | 'moveFromCalToCal'
  | 'moveToNote'
  | 'onClickDashboardItem'
  | 'perspectiveSettingsChanged'
  | 'refreshEnabledSections'
  | 'refreshSomeSections'
  | 'reviewFinished'
  | 'scheduleAllOverdueToday'
  | 'scheduleOnlyShownOverdueToday' // from v2.3.0
  | 'setNewReviewInterval'
  | 'setNextReviewDate'
  | 'showNoteInEditorFromFilename'
  | 'showNoteInEditorFromTitle'
  | 'showLineInEditorFromFilename'
  | 'showLineInEditorFromTitle'
  | 'openURL'
  | 'startReview' // from v2.4.0.b20, for projects
  | 'startReviews' // for projects
  | 'startSearch'
  | 'changeParagraphType' // was 'toggleType' before v2.5.2
  | 'togglePauseProject'
  | 'unknown'
  | 'unscheduleItem'
  | 'updateItemContent'
  | 'updateReminderContent'
  | 'rescheduleReminder'
  | 'rescheduleItem'
  | 'addNewPerspective'
  | 'commsBridgeTest'
  | 'copyPerspective'
  | 'deletePerspective'
  | 'renamePerspective'
  | 'savePerspective'
  | 'savePerspectiveAndSwitch'
  | 'savePerspectiveAs'
  | 'switchToPerspective'
  | 'evaluateString'
  | 'windowReload' // Used by 'Hard Refresh' button for devs
  | 'windowResized'
  | '(not yet set)'

export type TControlString =
  | 't'
  | '+1d'
  | '+1b'
  | '+2d'
  | '+0w'
  | '+1w'
  | '+2w'
  | '+3w'
  | '+0m'
  | '+0q'
  | 'canceltask'
  | 'movetonote'
  | 'priup'
  | 'pridown'
  | 'open'
  | 'done'
  | 'list'
  | 'checklist'
  | 'checklistDone'
  | 'text'
  | 'commpletethen'
  | 'unsched'
  | 'start'
  | 'finish'
  | 'nr+1w'
  | 'nr+2w'
  | 'nr+1m'
  | 'nr+1q'

// for passing messages from React Window to plugin
export type MessageDataObject = {
  actionType: TActionType, // main verb
  item?: TSectionItem, // optional (but only because REFRESH doesn't need any data)
  controlStr?: TControlString, // further detail on actionType
  updatedContent?: string, // where we have made an update in React window
  updatedTime?: string, // optional HH:MM for reminder edits from the dialog
  updatedNotes?: string, // optional notes for reminder edits from the dialog
  newSettings?: string /* either reactSettings or dashboardSettings depending on actionType */,
  modifierKey?: any /* used when modifier key is pressed with an action */,
  openChildren?: boolean /* task dialog: start with the lines underneath the item shown (clicked the row's ellipsis) */,
  sectionCodes?: Array<TSectionCode>, // needed for processActionOnReturn to be able to refresh some but not all sections
  tagsToGenerate?: Array<string>, // optional subset of tag/mention names when refreshing TAG (exact match to tagsToShow entries)
  toFilename?: string,
  newDimensions?: { width: number, height: number },
  reason?: string /* why windowResized was requested (e.g. resize, willDisappear) */,
  settings?: TDashboardSettings | TPerspectiveSettings,
  perspectiveSettings?: TPerspectiveSettings,
  filename?: string /* only used when actionType = 'showNoteInEditorFromFilename', otherwise filename comes from the item */,
  destFilename?: string /* moveToNote: note chosen in the Dashboard dialog */,
  destHeading?: string /* moveToNote: heading label from that dialog */,
  newNoteTitle?: string /* moveToNote: create this note instead of using destFilename */,
  newHeading?: string /* moveToNote: create this heading in the destination */,
  removeScheduledDate?: boolean /* moveToNote: strip >date from the line */,
  url?: string /* for openURL - http/https/mailto/noteplan; also x-apple-reminderkit when appleAppCallbacksAvailable */,
  logMessage?: string,
  userInputObj?: TAnyObject,
  perspectiveName?: string,
  switchToPerspectiveName?: string /* only used when actionType = 'savePerspectiveAndSwitchToPerspective': the perspective to switch to after saving */,
  stringToEvaluate?: string,
  searchPanelOptions?: TSearchPanelOptions /* only used when actionType = 'startSearch' from the Search panel */,
  /**
   * When true (perspective switch): skip done-count recount at end of
   * incrementallyRefreshSomeSections, and clear firstRun/perspectiveChanging on the first section
   * so a mid-loop hang does not leave the Refresh control stuck on Generating.
   * Scheduled caches still queue via x-callback (never inline).
   */
  skipPostRefreshHeavyWork?: boolean,
  /**
   * When true, section generation reads Editor.paragraphs if that note is the open editor.
   * DataStore paragraphs can lag a line just written into the open note.
   */
  useEditorWherePossible?: boolean,
  /**
   * Small snapshot the WebView attaches to every command: live settings, demo mode,
   * the open search query, and theme name. Section refresh uses this instead of
   * reading the whole window back into the plugin.
   */
  _dashContext?: {
    demoMode?: boolean,
    dashboardSettings?: TDashboardSettings,
    searchTerms?: string,
    searchPanelOptions?: TSearchPanelOptions,
    themeName?: string,
  },
}

/**
 * Each called function should use this standard return object
 */

export type TActionOnReturn =
  | 'APPLY_THEME'
  | 'CLOSE_UNNEEDED_SECTIONS'
  | 'CLOSE_SEARCH_SECTION'
  | 'CLOSE_WHATSNEW_SECTION'
  | 'INCREMENT_DONE_COUNT'
  | 'PERSPECTIVE_CHANGED'
  | 'REMOVE_SECTION_IF_EMPTY'
  | 'REMOVE_LINE_FROM_JSON'
  | 'REFRESH_SECTION_IN_JSON'
  | 'REFRESH_ALL_SECTIONS'
  | 'REFRESH_ALL_ENABLED_SECTIONS'
  | 'REFRESH_ALL_CALENDAR_SECTIONS'
  | 'ACTIVE_PERSPECTIVE_DEFINITION_CHANGED'
  | 'START_DELAYED_REFRESH_TIMER'
  | 'UPDATE_LINE_IN_JSON'

/**
 * Actions allowed after a handler reports success=false (show banner, then still refresh as promised).
 * Line mutations / theme / perspective actions must not run on the failure path.
 */
export const REFRESH_ACTIONS_ALLOWED_ON_HANDLER_FAILURE: Array<TActionOnReturn> = [
  'REFRESH_SECTION_IN_JSON',
  'REFRESH_ALL_SECTIONS',
  'REFRESH_ALL_ENABLED_SECTIONS',
  'REFRESH_ALL_CALENDAR_SECTIONS',
  'START_DELAYED_REFRESH_TIMER',
]

export type TBridgeClickHandlerResult = {
  success: boolean,
  updatedParagraph?: TParagraphForDashboard, // TODO: TEST: this becoming TParagraphForDashboard not TParagraph
  updatedReminder?: TReminderForDashboard,
  actionsOnSuccess?: Array<TActionOnReturn>, // actions to perform after return
  sectionCodes?: Array<TSectionCode>, // needed for processActionOnReturn to be able to refresh some but not all sections
  /** When APPLY_THEME is in actionsOnSuccess, the theme name to regenerate CSS for. */
  dashboardThemeName?: string,
  perspectiveName?: string,
  /** Set by a perspective switch when the destination scope's resolved folders changed. */
  perspectiveScopeFoldersChanged?: boolean,
  errorMsg?: string,
  errorMessageLevel?: 'WARN' | 'ERROR' | 'INFO',
  /**
   * Plugin-side copy of the React window payload after setPluginData (incremental carry-forward).
   * Avoids getGlobalSharedData between sections once the WebView is busy painting.
   */
  reactWindowData?: TAnyObject,
}

export type TClickPosition = {
  clientX: number,
  clientY: number,
}

export type TDialogData = {
  isOpen: boolean,
  isTask?: boolean,
  clickPosition?: TClickPosition,
  details?: MessageDataObject,
}

export type TReactSettings = {
  lastChange?: string /* settings will be sent to plugin for saving unless lastChange starts with underscore */,
  dialogData?: TDialogData,
  interactiveProcessing?: TInteractiveProcessing,
  perspectivesTableVisible?: boolean,
  settingsDialog?: {
    isOpen: boolean,
    scrollTarget?: string,
  },
}

export type TPluginData = {
  dashboardSettings: any,
  perspectiveSettings: any,
  logSettings: any /* logging settings from plugin preferences */,
  notePlanSettings: any /* for copies of some app settings */,
  refreshing?: Array<TSectionCode> | boolean /* true if all, or array of sectionCodes if some */,
  firstRun?: boolean /* true if this is the first time the data is being displayed */,
  perspectiveChanging?: boolean /* true while switching perspective (blocks settings sync-back; UI uses firstRun "Generating" on RefreshControl) */,
  sections: Array<TSection>,
  lastFullRefresh: Date /* localized date string new Date().toLocaleString() */,
  themeName: string /* the theme name used when generating the dashboard */,
  platform: string /* the platform used when generating the dashboard */,
  version: string /* version of this plugin */,
  pushFromServer: {
    /* see below for documentation */
    dashboardSettings?: boolean,
    perspectiveSettings?: boolean,
  },
  /** Live dashboard snapshot after switch/save; used for `*` when `isModified` is false (merge carryover ≠ raw def). */
  dashboardSettingsBaseline?: TDashboardSettingsIn,
  /**
   * Hidden demo/screenshot helper: when set (e.g. `REM-3`), React opens the matching item dialog then clears this field.
   */
  openDialogForItemID?: string,
  demoMode: boolean /* use fake content for demo/test purposes */,
  totalDoneCount?: number,
  startDelayedRefreshTimer?: boolean /* start the delayed refresh timer hack set in post processing commands */,
  currentMaxPriorityFromAllVisibleSections: number, /* the highest priority seen in the current section (to help display filtering) */
  mainWindowModeSupported: boolean /* true if the current platform and version of NotePlan supports main window mode -- TODO(later): remove this when NP > 3.23 or so. */,
  appleAppCallbacksAvailable?: boolean /* true if NotePlan.openURL allows x-apple-reminderkit (NP >= 3.21.2 build 1524) */,
  /** State of the Search panel's switches when the window opened: as last used, or the defaults */
  searchPanelOptions?: TSearchPanelOptions,
  /** id -> { color, time } for @remind(UUID) markers in task rows; built when Reminders are fetched */
  reminderDisplayById?: TReminderDisplayById,
}

/**
 * pushFromServer was designed especially for dashboardSettings, because dashboardSettings can change in the front-end (via user action) which then need to be noticed and sent to the back-end, or can be sent to the front end from the back-end (plugin) in which case they should just be accepted but not sent back to the plugin.
 * Initially I was doing this with the  lastChange  message, and if that message started with a "_" it meant this is coming from the plugin and should not be sent back.
 * But that seemed too non-obvious. So I added this pushFromServer variable which is set when the plugin wants to send updates to the front-end but does not want those updates to be sent back erroneously.
 * Specifically,
 * - the initial data send in reactMain or the clickHandlers in clickHandlers and perspectiveClickHandlers set data that is changed and then set pluginData.pushFromServer.dashboardData = true  and send it to the front-end using setPluginData()
 * - the change is picked up by the first useEffect in useSyncDashboardSettingsWithPlugin and then that var is set to false and stored locally in pluginData without sending it back to the plugin
 */

// TODO: figure out how to make this superclass of TSettingItemType from DynamicDialog.jsx -- applies to teamspace-multiselect (and orderingPanel at the moment) which are Dashboard-specific items.
export type TSettingItemType = 'switch' | 'input' | 'input-readonly' | 'combo' | 'number' | 'text' | 'separator' | 'heading' | 'header' | 'hidden' | 'perspectiveList' | 'orderingPanel' | 'teamspace-multiselect'

/**
 * DynamicDialog's TSettingItem, but with `type` widened to also allow the Dashboard-only values above
 * ('header', 'perspectiveList', 'teamspace-multiselect') that DynamicDialog's own TSettingItemType
 * doesn't list. Everything inside the Dashboard imports TSettingItem from here, so it gets this
 * widened version; only calls straight into DynamicDialog need a cast.
 * TODO: remove this widening once those three values are added to TSettingItemType in DynamicDialog.jsx (see above).
 */
export type TSettingItem = { ...TDialogSettingItem, type: TDialogSettingItemType | TSettingItemType }

// Intersection (not object spread): with exact_by_default, `...TSectionItem` can drop required fields like ID for Flow.
export type TItemToProcess = TSectionItem & { processed?: boolean }

export type TInteractiveProcessing =
  | {
      sectionName: string,
      currentIPIndex: number,
      totalTasks: number,
      clickPosition: TClickPosition,
      startingUp?: boolean,
      visibleItems?: Array<TItemToProcess>,
    }
  | false

/**
 * Done-count summary for a note or rolled-up total.
 * `completedTasks` is the primary display count (context-dependent: header = all completed today;
 * DT section progress = forToday affinity; DY/W/M/Q/Y = completions in that period's calendar note).
 * Optional breakdown fields are filled when scanning today's completions across changed notes.
 */
export type TDoneCount = {
  completedTasks: number,
  lastUpdated: Date, // last updated date for the count
  // Optional affinity breakdown for tasks completed today (from todaysChangedNoteList.json):
  forToday?: number, // periodAffinity today + @done(today)
  forOtherPeriod?: number, // affinity yesterday/week/month/quarter/year + @done(today)
  completedWins?: number, // completed at winsPriorityMarker priority + matching @done filter
}

/**
 * One note's entry in todaysChangedNoteList.json (plus optional affinity buckets).
 */
export type TDoneTodayNotes = {
  filename: string,
  counts: TDoneCount,
}

/**
 * Filter for which @done(...) dates to count in a note.
 * - true: only @done(today) (default, backwards compatible)
 * - false: any @done(...) date
 * - string: ISO YYYY-MM-DD to match
 * - { start, end }: inclusive ISO date range
 */
export type TDoneDateFilter = boolean | string | { start: string, end: string }
