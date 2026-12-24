// @flow
//-----------------------------------------------------------------------------
// Settings for the dashboard - loaded/set in React Window
// Last updated 2026-12-24 for v2.8.0.b10 by @jgclark with Claude
//-----------------------------------------------------------------------------

import { DEFAULT_SECTION_DISPLAY_ORDER } from './constants.js'
import type { TSettingItem } from './types.js'
import { clo, clof, logDebug } from '@helpers/react/reactDev'

// Filters are rendered in the file filterDropdownItems
// Note that filters are automatically created for each section in the dashboard.
// The filters below are non-section switches that display in the filters menu.
export const dashboardFilterDefs: Array<TSettingItem> = [
  {
    label: 'Hide lower-priority items?',
    key: 'filterPriorityItems',
    type: 'switch',
    default: false,
    description: 'Whether to hide lower-priority items from appearing in a dashboard section, when there are also higher-priority items in that section.',
  },
  {
    label: 'Hide checklist items?',
    key: 'ignoreChecklistItems',
    type: 'switch',
    default: false,
  },
  {
    label: 'Hide duplicates?',
    key: 'hideDuplicates',
    type: 'switch',
    default: false,
    description: "Only display one instance of each item, even if it's in multiple sections",
  },
  {
    label: 'Exclude tasks that contain time blocks?',
    key: 'excludeTasksWithTimeblocks',
    type: 'switch',
    default: false,
    description: 'Whether to stop display of open tasks that contain a time block',
  },
  {
    label: 'Exclude checklists that contain time blocks?',
    key: 'excludeChecklistsWithTimeblocks',
    type: 'switch',
    default: false,
    description: 'Whether to stop display of open checklists that contain a time block',
  },
]

// This section is an array that describes the order and type of the individual settings
// The current value for each TYPE of setting (or the fallback) is set later in this file in createDashboardSettingsItems()
// So to add a new setting of an existing type (e.g. heading, input, switch), just add it to this array.
// But to add a new TYPE of setting, add it here, and update the switch statement in createDashboardSettingsItems()
// so it knows how to render it and set the default value.
export const dashboardSettingDefs: Array<TSettingItem> = [
  {
    key: 'preferredWindowType',
    label: 'Default Dashboard Window Type',
    description:
      "(On NotePlan 3.20.1 and later) the Dashboard can be displayed in the main window, or in a new (floating) window, or in a split window. This setting controls the default way the Dashboard is displayed when it is opened with the '/Show Dashboard' command. It applies to all Perspectives (it is not saved per Perspective).",
    type: 'dropdown-select',
    options: ['New Window', 'Main Window', 'Split View'],
    default: 'Main Window',
    compactDisplay: true,
  },
  {
    type: 'heading',
    iconClass: 'fa-regular fa-layer-group',
    label: 'Perspectives',
    description:
      "A 'Perspective' is a named set of all your Dashboard settings below, and also includes which sections to show. Each 'Perspective' has a name, and can be updated and deleted. The '-' Perspective is a default, which can't be deleted.",
  },
  {
    key: 'usePerspectives',
    label: 'Enable Perspectives',
    description: '',
    type: 'switch',
    default: true,
    compactDisplay: true,
    controlsOtherKeys: [],
  },
  {
    type: 'separator',
  },
  {
    type: 'heading',
    iconClass: 'fa-regular fa-filter',
    label: 'What to Include and Exclude',
    description:
      "These settings control what Spaces, folders, Reminder lists and items are included and excluded in Dashboard's many sections. It will first use only the included Spaces. Then, it includes the folders from the next setting, and removes any specified from the following setting. Then calendar note terms (heading prefixes or task text) can focus which calendar items appear. Reminder Lists to Use sets which Apple Reminders lists this Perspective looks in, in the order they are offered when adding a reminder. Finally, individual lines in notes can be ignored by adding terms to the last setting.",
  },
  {
    key: 'includedTeamspaces',
    label: 'Spaces to Include',
    description:
      'Select which Spaces to include when searching for tasks and items. \'Private space\' includes all notes not in a Space. At least one must be selected.',
    handleDescriptionItself: true,
    type: 'teamspace-multiselect',
    default: ['private'],
    compactDisplay: true,
  },
  {
    key: 'includedFolders',
    label: 'Folders to Include',
    description:
      "Comma-separated list of folder(s) to include when selecting open items to show. The matches are partial, so 'Home' will include 'Home' and 'The Home Areas' etc. If left blank, all folders are included. Note: Calendar notes are always included, where relevant.",
    type: 'input',
    default: '',
    compactDisplay: true,
  },
  {
    key: 'excludedFolders',
    label: 'Folders to Exclude',
    description:
      "Comma-separated list of folder(s) to ignore when selecting open tasks/checklists to show. The matches are partial, so 'Work' will exclude 'Work' and 'Work/CompanyA' etc. To ignore notes at the top-level (not in a folder), include '/' in the list. (@Trash and @Templates are always ignored. Other special folders need to be specified where a section can show them, e.g. @Archive in a #tag section.)",
    type: 'input',
    default: '@Archive, @Templates, @Searches, @WindowSets',
    compactDisplay: true,
  },
  {
    key: 'includedCalendarSections',
    label: 'Calendar note terms to include',
    description:
      "Comma-separated list of terms for calendar notes only. A task is included if (1) any heading above it starts with one of these values (case-insensitive prefix; e.g. 'Wins' matches 'Wins for 2026 Q2'), or (2) the task text itself contains the term (e.g. #acme, @acme, or acme). The destination of a labeled markdown link [label](url) is ignored (the label is still matched), and the contents of [[note links]] are ignored. If left blank, all calendar items are included. Short terms can over-match. When this is set and Hide Duplicates is on, matching items stay in calendar / Overdue sections rather than only in a TAG section.",
    type: 'input',
    default: '',
    compactDisplay: true,
  },
  {
    key: 'ignoreItemsWithTerms',
    label: 'Exclude items containing term(s)',
    description:
      'If set, open tasks/checklists with any of these words (which many include #tags and @mentions) will be ignored, and not counted as open or closed. This is useful for situations where completing the item is outside your control, or you want to ignore it in a particular Perpsective. To include more than one word, separate them by commas.',
    type: 'input',
    default: '#waiting',
    compactDisplay: false,
    controlsOtherKeys: ['applyIgnoreTermsToCalendarHeadingSections'],
  },
  {
    key: 'applyIgnoreTermsToCalendarHeadingSections',
    label: 'Apply to sections under headings in Calendar notes?',
    description:
      'If turned on, then all content in Calendar notes under headings that contains any of those phrases will be ignored. (This applies to the preceding headings all the way up the H5->H1 hierarchy of section headings for that line.)',
    type: 'switch',
    default: false,
    compactDisplay: true,
    dependsOnKey: 'ignoreItemsWithTerms',
  },
  {
    type: 'separator',
  },

  {
    type: 'heading',
    iconClass: 'fa-regular fa-sliders',
    label: 'Display settings',
    description:
      'Settings that control how the Dashboard displays information. There are also toggles that control filtering of which Sections to show in the Filters dropdown menu.',
  },
  {
    label: "Show chosen 'Wins' priority marker as a separate section?",
    key: 'treatTopPriorityAsWins',
    type: 'switch',
    default: false,
    description:
      "Treat the chosen 'Wins' priority marker (see next setting) as indicating a particular priority item ('big win', 'big rock'), and if present, show any incomplete ones from the day and week (and month/quarter when those sections are on) as a separate **Wins** section. Lower-priority filtering (! / !! / !!!) still uses the highest among those tiers without being overridden by the 'Wins' marker.",
  },
  {
    label: '"Wins" priority marker',
    key: 'winsPriorityMarker',
    type: 'dropdown-select',
    options: ['>>', '!!!', '!!'],
    default: '>>',
    dependsOnKey: 'treatTopPriorityAsWins',
    compactDisplay: true,
    description:
      "The priority marker used to indicate a 'Win' / 'big rock' task. The marker is also excluded from the standard '! / !! / !!!' lower-priority filtering so that a Win is never demoted to a normal priority.",
  },
  {
    type: 'orderingPanel',
    label: 'Reorder Sections…',
    description: 'Click heading to open panel where you can drag and drop Section names to change the order they are displayed.',
  },
  {
    key: 'customSectionDisplayOrder',
    label: 'Custom Section Display Order',
    type: 'hidden',
    handleDescriptionItself: true,
    default: DEFAULT_SECTION_DISPLAY_ORDER,
  },
  {
    key: 'maxItemsToShowInSection',
    label: 'Max number of items to show in a section?',
    description: "The Dashboard isn't designed to show very large numbers of tasks. This sets the maximum number of items that will be shown at one time in each section.",
    type: 'number',
    default: 24,
    compactDisplay: true,
  },
  // hideEmptySections: after refresh/initial load, hide enabled sections that have no open items.
  // Completing the last item still shows the usual congrats message until the next refresh (see Section.jsx).
  {
    key: 'hideEmptySections',
    label: 'Hide sections with nothing left to do?',
    description:
      'When on, enabled sections with no open items are hidden after a refresh (or on first load). Completing the last item in a section still shows the usual "all done" message until the next refresh.',
    type: 'switch',
    default: false,
  },
  {
    key: 'autoUpdateAfterIdleTime', // aka "autoRefresh"
    label: 'Automatic Update interval',
    description: 'If set to any number > 0, the Dashboard will automatically refresh your data when the window is idle for a certain number of minutes.',
    type: 'number',
    default: 10,
    compactDisplay: true,
  },
  {
    key: 'dashboardTheme',
    label: 'Theme to use for Dashboard',
    description:
      'If this is set to a valid Theme name from among those you have installed, then it will be used instead of your current NotePlan Theme. Leave blank to use your current Theme.',
    type: 'input',
    default: '',
    compactDisplay: true,
  },
  {
    key: 'displayDensity',
    label: 'Display Density',
    description: 'Normal uses the standard spacing and text length. Compact keeps each task on one row (truncating text and note title as needed), uses smaller text and icons, tightens vertical spacing, and shows note title only in the RHS link (no folder or teamspace name).',
    type: 'dropdown-select',
    options: ['Normal', 'Compact'],
    default: 'Normal',
    compactDisplay: true,
  },
  {
    label: 'Show referenced items in separate section?',
    key: 'separateSectionForReferencedNotes',
    description: 'Whether to show items that are referenced to a Calendar note from other notes in a separate section than those in the Calendar note itself.',
    type: 'switch',
    default: false,
  },
  {
    key: 'displayDoneCounts',
    label: 'Show completed task count?',
    description:
      'Show the number of tasks completed today at the top of the Dashboard. For this to work, you need to have enabled "Append Completion Date" in the NotePlan Preferences/Todo section.',
    type: 'switch',
    default: true,
  },
  {
    key: 'showProgressInSections',
    label: 'How to show progress in Calendar sections?',
    description:
      "If set to 'number closed', then the number of tasks completed in that note will be shown in the section heading area. If set to 'number open', then the number of tasks still open will be shown instead.",
    type: 'dropdown-select',
    options: ['none', 'number closed', 'number open'],
    default: 'number closed',
    compactDisplay: true,
  },
  {
    label: 'Hide priority markers?',
    key: 'hidePriorityMarkers',
    type: 'switch',
    default: false,
    description: "Hide the '>>', '!!', '!', and '!!' priority markers (if your theme uses priorities markers)",
  },
  {
    label: 'Show note/reminder links?',
    key: 'showTaskContext', // was 'includeTaskContext' before v2.2.0
    type: 'switch',
    default: true,
    description: 'Whether to show the note link for an open task or checklist, or the Apple Reminders list link for an open reminder.',
    controlsOtherKeys: ['showFolderName'],
  },
  {
    label: 'Show folder name in note link?',
    key: 'showFolderName', // was 'includeFolderName' before v2.2.0
    dependsOnKey: 'showTaskContext',
    type: 'switch',
    default: true,
    description: 'Whether to include the folder name when showing a note link',
  },
  {
    label: 'Show scheduled date for tasks?',
    key: 'showScheduledDates', // was 'includeScheduledDates' before v2.2.0
    type: 'switch',
    default: true,
    description: 'Whether to display scheduled >dates for tasks in dashboard view',
  },
  {
    key: 'showDueDatesWithinDays',
    label: 'When to start showing Due dates?',
    description:
      "Show a flag chip when a task's Due date (written `!YYYY-MM-DD` or `!>YYYY-MM-DD`) is this many days away or sooner, including today and overdue. The `!date` is left off the task line while the chip is shown. Dates further ahead stay on the line. 0 shows the chip only for today and overdue.",
    type: 'number',
    default: 5,
    compactDisplay: true,
  },
  {
    key: 'parentChildMarkersEnabled',
    // label: 'Show parent/child markers on items?',
    // description: 'Add a small icon on items that either have indented sub-items, or is an indented child a parent item.',
    label: 'Show parent markers on items?',
    description: 'If set, adds an ellipsis icon on items that have indented lines, whether they are also shown or not.',
    type: 'switch',
    default: true,
  },
  {
    type: 'separator',
  },
  {
    type: 'heading',
    iconClass: 'fa-regular fa-arrow-right-arrow-left',
    label: 'Moving/Scheduling Items',
  },
  {
    key: 'rescheduleNotMove',
    label: '(Re)schedule items in place, rather than move?',
    description: 'When updating the due date on an open item in a calendar note, if set this will update its scheduled date in its current note, rather than move it.',
    type: 'switch',
    default: false,
    compactDisplay: true,
    controlsOtherKeys: ['useLiteScheduleMethod'],
  },
  {
    key: 'useLiteScheduleMethod',
    label: 'Use simplified (re)scheduling method?',
    description:
      "If set then the item simply has its '>date' updated in the note it is in. It does not show with the special 🕓 task icon, and a copy isn't added into the date its being scheduled to. Note: This is not the normal method NotePlan uses.",
    type: 'switch',
    default: false,
    dependsOnKey: 'rescheduleNotMove',
  },
  {
    key: 'newTaskSectionHeading',
    label: 'Section heading to add/move new tasks under',
    description:
      "When moving an item to a different calendar note, or adding a new item, this sets the Section heading to add it under. (Don't include leading #s.) If you leave this field blank, it will prompt you each time which heading to use. If you want new tasks to always appear at the top of the note, use '<<top of note>>'. Likewise for '<<bottom of note>>' if you want them to appear at the bottom. Or if you want the current hierarchy of headings to be maintained in the new note, use '<<carry forward>>'.",
    type: 'input',
    default: 'Tasks',
    compactDisplay: true,
  },
  {
    key: 'newTaskSectionHeadingLevel',
    label: 'Heading level for new Headings',
    description:
      'Heading level (1-5) to use when adding new headings in notes. Note: you can also set this to 0 which means add task under the heading, but only if it already exists.',
    type: 'number',
    default: 2,
    compactDisplay: true,
  },
  {
    key: 'moveSubItems',
    label: 'Move sub-items with the item?',
    description: 'If set, then indented sub-items of an item will be moved if the item is moved to a different note.',
    type: 'switch',
    default: true,
  },
  {
    key: 'useTodayDate',
    label: "Use '>today' to schedule tasks for today?",
    description: "When scheduling a task for today, if this is set this will use '>today' to schedule the task; if it is not set it will use the current date (>YYYY-MM-DD).",
    type: 'switch',
    default: true,
  },
  {
    key: 'moveOnlyShownItemsWhenFiltered',
    label: 'Do "Move all items" buttons only move shown items when filtering?',
    type: 'switch',
    default: true,
    description: 'When "Hide lower-priority items" is enabled, if this is also enabled, the "All → ..." buttons and Interactive Processing (">> N") will only include the items currently shown, excluding filtered lower-priority items. If disabled, they will include all items including filtered ones.',
  },
  {
    type: 'separator',
  },
  {
    type: 'heading',
    iconClass: 'fa-regular fa-file-lines',
    label: 'Notes Section',
    description: "This will show the contents of a specified note in its own section in the Dashboard. Only the body of the note is shown, not its title or any frontmatter. If you choose a template (a note in the @Templates folder), it is rendered each time the section refreshes."
  },
  {
    key: 'notesSectionFilename',
    label: 'Note to show',
    description:
      "Click to choose the note to show, or type part of its title or folder to search for it. If left blank, there is no note to show, and so no Notes section. (Choosing a note also turns on 'Show Notes' in the Filter menu.)",
    type: 'note-chooser', // saves the note's filename
    default: '',
    compactDisplay: true,
  },
  {
    type: 'separator',
  },
  {
    type: 'heading',
    iconClass: 'fa-regular fa-hashtag',
    label: 'Tag/Mention Section(s)',
  },
  {
    key: 'tagsToShow',
    label: '#tag/@mention(s) to show [in dedicated sections]',
    description:
      "Optional comma-separated list of #hashtag(s) and/or @mention(s) to show in a separate section(s). This is a good way to show all `#next` actions, or items to discuss with `@Bob` for example. Further, this can be used to turn this into a 'deferred' section, by setting the tag to show here the same tag that is also set to be ignored in the calendar sections above. NOTE: These tasks will only show in their separate section, unless you have the 'Hide Duplicates' option turned OFF.",
    type: 'input',
    default: '',
  },
  {
    key: 'includeFutureTagMentions',
    label: 'Include #tag/@mention(s) scheduled to future dates?',
    description:
      "If set, then #tag/@mention(s) scheduled to future dates will be included in the Tag/Mention section. This is useful if you want to see all the #next actions, or items to discuss with `@Bob` for example.",
    type: 'switch',
    default: false,
  },
  {
    type: 'separator',
  },
  {
    type: 'heading',
    iconClass: 'fa-regular fa-bell',
    label: 'Reminders Section',
  },
  {
    key: 'includedReminderLists',
    label: 'Reminder Lists to Use',
    description:
      "Comma-separated list of Apple Reminders lists to use in this Perspective. Names must match exactly from Reminders app. The add-reminder dialog lists them in this order and selects the first one. Leave blank to use the lists enabled in NotePlan's Preferences > Calendars > Reminders, in NotePlan's order (alphabetical). Lists named here are included even when NotePlan usually excludes them.",
    type: 'input',
    default: '',
    compactDisplay: true,
  },
  {
    key: 'hideTimedRemindersUntilDue',
    label: 'Hide timed reminders until their due time?',
    description: 'When on, timed reminders due later today are hidden until that time. When off, they appear in Timed Items immediately.',
    type: 'switch',
    default: true,
    compactDisplay: true,
  },
  {
    key: 'showUndatedOverdueReminders',
    label: 'Show Undated/Overdue Reminders?',
    description: 'Show undated reminders in the Reminders section, and past-dated reminders in Overdue (and related fallbacks).',
    type: 'switch',
    default: true,
    compactDisplay: true,
  },
  {
    key: 'showCurrentReminders',
    label: 'Show Current Reminders',
    type: 'hidden',
    default: true,
  },
  {
    type: 'separator',
  },
  {
    type: 'heading',
    iconClass: 'fa-regular fa-magnifying-glass',
    label: 'Search Section',
  },
  {
    key: 'foldersToExcludeFromSearch',
    label: 'Folders to exclude from searches',
    description:
      "Comma-separated list of folder(s) to leave out of all Dashboard searches. This includes their sub-folders, but not other folders with similar names. It applies to all Perspectives (it is not saved per Perspective). If a search has Perspective filtering turned on, then that Perspective's 'Folders to Exclude' are left out as well.",
    type: 'input',
    default: '@Archive, @Meta, @Searches, @Templates, @Trash',
    compactDisplay: true,
  },
  {
    type: 'separator',
  },
  {
    type: 'heading',
    iconClass: 'fa-regular fa-alarm-exclamation',
    label: 'Overdue Tasks Section',
  },
  {
    key: 'lookBackDaysForOverdue',
    label: 'Number of days to look back for Overdue tasks',
    description: 'If set to any number > 0, will restrict Overdue tasks to just this last number of days.',
    type: 'number',
    default: 31,
    compactDisplay: true,
  },
  {
    key: 'overdueSortOrder',
    label: 'Sort order for Tag/Mention and Overdue items',
    description:
      "The order to show items: 'priority' shows the higher priority (from `>>`, `!!!`, `!!` and `!` markers), 'earliest' by earliest modified date of the note, 'due date' by the due date (if present), or 'most recent' changed note.",
    type: 'dropdown-select',
    options: ['priority', 'earliest', 'due date', 'most recent'],
    default: 'priority',
    compactDisplay: true,
  },
  {
    type: 'separator',
  },
  {
    type: 'heading',
    iconClass: 'fa-regular fa-chart-gantt',
    label: 'Active Projects Section',
  },
  {
    key: 'showProjectActiveOnlyWithNextActions',
    label: 'Show only projects with next actions?',
    description: 'If enabled, only projects that have at least one next action will be shown in the Active Projects section. This includes any "Sequential" Projects with open tasks.',
    type: 'switch',
    default: false,
  },
  {
    type: 'separator',
  },
  {
    type: 'heading',
    iconClass: 'fa-regular fa-list-check',
    label: 'Interactive Processing settings',
  },
  {
    key: 'enableInteractiveProcessing',
    label: 'Enable interactive processing for each section?',
    description: 'If enabled, the Dashboard will display a button that will loop through all the open items in a given section and prompt you to act on them.',
    type: 'switch',
    default: true,
    controlsOtherKeys: ['interactiveProcessingHighlightTask', 'enableInteractiveProcessingTransitions'],
  },
  {
    key: 'interactiveProcessingHighlightTask',
    label: 'Open note and highlight task when processing?',
    description:
      'If enabled, the Dashboard will open the note in the Editor and highlight the task in the note when it is processed. If this is turned, off, you can always open the note by clicking the task title in the dialog window',
    type: 'switch',
    dependsOnKey: 'enableInteractiveProcessing',
    default: false,
  },
  {
    key: 'enableInteractiveProcessingTransitions',
    label: 'Show interactive processing transitions?',
    description: 'By default, interactive processing animates each change of item: the dialog grows in when it opens, and each new item slides in from the side. You can turn these off if you prefer.',
    type: 'switch',
    dependsOnKey: 'enableInteractiveProcessing',
    default: true,
  },
  {
    type: 'separator',
  },
  {
    type: 'heading',
    iconClass: 'fa-regular fa-file-lines',
    label: 'Logging',
    description: 'Please use the NotePlan Settings Pane for the Dashboard Plugin to change logging settings.',
  },
]

/** 
 * Local type definition for a derived dashboard setting rule.
 */
type TDerivedDashboardSettingRule = {
  apply: (priorSettings: { [string]: any }, nextSettings: { [string]: any }) => { [string]: any },
}

/**
 * When `treatTopPriorityAsWins` changes, mirror `showWinsSection` so WINS section visibility follows the feature toggle.
 * @param {{ [string]: any }} priorSettings
 * @param {{ [string]: any }} nextSettings
 * @returns {{ [string]: any }}
 */
function syncShowWinsSectionWithTreatTopPriorityChange(priorSettings: { [string]: any }, nextSettings: { [string]: any }): { [string]: any } {
  const priorTreat = priorSettings?.treatTopPriorityAsWins === true
  const nextTreat = nextSettings?.treatTopPriorityAsWins === true
  if (priorTreat === nextTreat) {
    return nextSettings
  }
  return { ...nextSettings, showWinsSection: nextTreat }
}

/**
 * Change-sensitive coupling rules between dashboard settings.
 * Add new rules here; they are applied by `applyDerivedDashboardSettings` (React reducer) and
 * `prepareDashboardSettingsForSave` (plugin persistence).
 */
export const DASHBOARD_DERIVED_SETTING_RULES: Array<TDerivedDashboardSettingRule> = [
  {
    apply: syncShowWinsSectionWithTreatTopPriorityChange,
  },
]

/**
 * Apply all derived-setting rules after a user edit (requires prior settings for change-sensitive rules).
 * @param {{ [string]: any }} priorSettings - settings before the change
 * @param {{ [string]: any }} nextSettings - settings after the change
 * @returns {{ [string]: any }}
 */
export function applyDerivedDashboardSettings(priorSettings: { [string]: any }, nextSettings: { [string]: any }): { [string]: any } {
  return DASHBOARD_DERIVED_SETTING_RULES.reduce(
    (settings, rule) => rule.apply(priorSettings, settings),
    nextSettings,
  )
}

/**
 * Parse a stored number setting. `0` is kept (`0 || fallback` is the fallback, which reset
 * look-back 0 to 7, idle refresh 0 to 10, and heading level 0 to 2). Blank / missing uses fallback.
 * @param {mixed} value
 * @param {number} fallback
 * @returns {number}
 */
export function coerceStoredIntSetting(value: mixed, fallback: number): number {
  if (value === null || value === undefined || value === '') return fallback
  const parsed = typeof value === 'number' ? value : parseInt(String(value), 10)
  return Number.isNaN(parsed) ? fallback : parsed
}

/**
 * Default for a number setting def, or `fallback` when that def has no numeric default.
 * @param {string} key
 * @param {number} fallback
 * @returns {number}
 */
export function numberSettingDefault(key: string, fallback: number): number {
  const def = [...dashboardFilterDefs, ...dashboardSettingDefs].find((d) => d.key === key)
  return typeof def?.default === 'number' ? def.default : fallback
}

/**
 * Normalise all dashboard settings that are defined as type 'number' so they
 * are stored as actual numbers, not strings or other types.
 * This helps avoid subtle bugs where numeric settings are accidentally
 * persisted as strings (e.g. from React inputs or x-callbacks).
 *
 * @param {TAnyObject} settingsIn - raw dashboard settings object
 * @returns {TAnyObject} cloned settings object with numeric fields coerced to numbers where possible
 */
export function normaliseDashboardNumberSettings(settingsIn: TAnyObject): TAnyObject {
  try {
    if (!settingsIn || typeof settingsIn !== 'object') {
      return settingsIn
    }

    const numberSettingDefs: Array<TSettingItem> = [...dashboardFilterDefs, ...dashboardSettingDefs].filter(
      (def) => def.type === 'number' && def.key,
    )

    const settingsOut: TAnyObject = { ...settingsIn }

    numberSettingDefs.forEach((def) => {
      if (!def.key) {
        return
      }
      const key: string = def.key
      const rawValue: any = settingsOut[key]
      if (rawValue === null || rawValue === undefined) {
        return
      }
      if (typeof rawValue === 'number') {
        return
      }

      const coerced = Number(rawValue)
      if (!Number.isNaN(coerced)) {
        settingsOut[key] = coerced
      }
    })

    return settingsOut
  } catch (error) {
    logDebug('normaliseDashboardNumberSettings', `Error normalising settings: ${String(error?.message || error)}`)
    return settingsIn
  }
}

export const createDashboardSettingsItems = (allSettings: TAnyObject /*, pluginSettings: TAnyObject */): Array<TSettingItem> => {
  return dashboardSettingDefs.map((setting) => {
    // clof(setting, 'createDashboardSettingsItems: setting',true)
    const thisKey = setting.key ?? ''
    switch (setting.type) {
      case 'separator':
        return {
          type: 'separator',
          key: thisKey,
        }
      case 'heading':
        return {
          type: 'heading',
          label: setting.label || '',
          description: setting.description || '',
          iconClass: setting.iconClass,
          key: thisKey,
        }
      case 'header': // Note: deliberately the same as 'heading' above.
        return {
          type: 'heading',
          label: setting.label || '',
          description: setting.description || '',
          iconClass: setting.iconClass,
          key: thisKey,
        }
      case 'switch':
        return {
          type: 'switch',
          label: setting.label || '',
          key: thisKey,
          checked: allSettings[thisKey] ?? setting.default,
          description: setting.description,
          controlsOtherKeys: setting.controlsOtherKeys,
          dependsOnKey: setting.dependsOnKey,
        }
      case 'input':
        return {
          type: 'input',
          label: setting.label || '',
          key: thisKey,
          value: allSettings[thisKey] ?? setting.default,
          description: setting.description,
          compactDisplay: setting.compactDisplay ?? false,
          dependsOnKey: setting.dependsOnKey,
        }
      case 'input-readonly':
        return {
          type: 'input-readonly',
          label: setting.label || '',
          key: thisKey,
          value: allSettings[thisKey] ?? setting.default,
          description: setting.description,
          compactDisplay: setting.compactDisplay ?? false,
          dependsOnKey: setting.dependsOnKey,
        }
      case 'number':
        return {
          type: 'number',
          label: setting.label || '',
          key: thisKey,
          value: allSettings[thisKey] ?? setting.default,
          description: setting.description,
          compactDisplay: setting.compactDisplay ?? false,
          dependsOnKey: setting.dependsOnKey,
        }
      case 'dropdown-select':
        return {
          type: 'dropdown-select',
          label: setting.label || '',
          key: thisKey,
          value: allSettings[thisKey] ?? setting.default,
          options: setting.options,
          description: setting.description,
          compactDisplay: setting.compactDisplay ?? false,
          dependsOnKey: setting.dependsOnKey,
        }
      case 'note-chooser':
        return {
          type: 'note-chooser',
          label: setting.label || '',
          key: thisKey,
          value: allSettings[thisKey] ?? setting.default,
          description: setting.description,
          compactDisplay: setting.compactDisplay ?? false,
          dependsOnKey: setting.dependsOnKey,
        }
      case 'teamspace-multiselect':
        return {
          type: 'teamspace-multiselect',
          label: setting.label || '',
          key: thisKey,
          value: allSettings[thisKey] ?? setting.default,
          description: setting.description,
          compactDisplay: setting.compactDisplay ?? false,
          dependsOnKey: setting.dependsOnKey,
          handleDescriptionItself: setting.handleDescriptionItself ?? false,
        }
      case 'hidden':
        return {
          type: 'hidden',
          label: setting.label || '',
          key: thisKey,
          value: allSettings[thisKey] ?? setting.default,
          description: setting.description,
        }
      case 'perspectiveList':
        return {
          type: 'perspectiveList',
          dependsOnKey: setting.dependsOnKey,
        }
      case 'orderingPanel':
        return {
          type: 'orderingPanel',
          label: setting.label || 'Reorder Sections',
          description: setting.description || '',
          key: thisKey,
        }
      default:
        return {
          type: 'text',
          label: setting.label || '',
          key: thisKey || '',
          value: allSettings[thisKey] ?? setting.default,
          description: setting.description,
          dependsOnKey: setting.dependsOnKey,
        }
    }
  })
}
