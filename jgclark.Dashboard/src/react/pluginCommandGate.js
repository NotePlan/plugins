// @flow
//--------------------------------------------------------------------------
// Which Dashboard WebView commands may be queued while the plugin is busy.
// Open-note clicks used to be dropped, so a task click during a long search did nothing.
// Last updated 2026-12-15 for v2.7.0.b8 (#805)
//--------------------------------------------------------------------------

/**
 * Commands that change a row. While the plugin is busy these wait in the queue
 * instead of being dropped. Date moves are included: they write the note, then
 * refresh sections, and a second move must not be discarded while the first is still in flight.
 * @type {Array<string>}
 */
const MUTATION_COMMANDS = [
  'completeTask',
  'completeTaskThen',
  'completeChecklist',
  'cancelTask',
  'cancelChecklist',
  'deleteItem',
  'completeReminder',
  'deleteReminder',
  'convertReminderToTask',
  // Date moves write the note, then refresh sections. A second move while the first
  // is still in flight must wait, or the click is dropped and that task stays on screen.
  'rescheduleItem',
  'moveFromCalToCal',
  // Note chooser is in the WebView. The move itself still has to wait out a refresh, or the click is dropped.
  'moveToNote',
  'moveAllLastWeekThisWeek',
  'moveAllThisWeekNextWeek',
  'moveAllTodayToTomorrow',
  'moveAllYesterdayToToday',
  // Other task-dialog row actions. Interactive Processing moves to the next item as soon as one is
  // sent, so a second one while the first still runs must wait, not be dropped (#805).
  'unscheduleItem',
  'cyclePriorityStateUp',
  'cyclePriorityStateDown',
  'changeParagraphType',
  'updateItemContent',
  'updateReminderContent',
  'rescheduleReminder',
  'addTextNote',
  // Project dialog actions: Interactive Processing on a Projects section has the same problem.
  'setNextReviewDate',
  'setNewReviewInterval',
  'reviewFinished',
  'startReview',
  'cancelProject',
  'completeProject',
  'togglePauseProject',
  'addProgress',
]

/**
 * Header Refresh commands. Only one queued copy is kept. A click during a Time Block
 * refresh must wait: the Refresh button stays active then, because `refreshing` is not set yet.
 * @type {Array<string>}
 */
const REFRESH_COMMANDS = ['refreshEnabledSections']

/**
 * Commands that open a note or URL. These must still run after a long search or refresh,
 * so a task click during that work is queued instead of dropped.
 * @type {Array<string>}
 */
const OPEN_NOTE_COMMANDS = [
  'showLineInEditorFromFilename',
  'showNoteInEditorFromFilename',
  'showNoteInEditorFromTitle',
  'openURL',
]

/**
 * True when this command changes a row and must not be dropped while a refresh holds the plugin.
 * @param {string} command
 * @returns {boolean}
 */
export function isQueueableUserMutationCommand(command: string): boolean {
  return MUTATION_COMMANDS.includes(command)
}

/**
 * True when this command opens a note or URL and must survive a long search/refresh.
 * @param {string} command
 * @returns {boolean}
 */
export function isOpenNoteCommand(command: string): boolean {
  return OPEN_NOTE_COMMANDS.includes(command)
}

/**
 * True when a user click should wait, rather than be sent into a busy plugin or dropped.
 * @param {string} command
 * @returns {boolean}
 */
/**
 * True for the header Refresh command. Keep one queued copy; a click while a
 * Time Block refresh holds the plugin must not be discarded. The button stays
 * active during that timer refresh, because `refreshing` is not set yet.
 * @param {string} command
 * @returns {boolean}
 */
export function isCoalescedRefreshCommand(command: string): boolean {
  return REFRESH_COMMANDS.includes(command)
}

/**
 * Commands the plugin handles synchronously without calling back into the WebView, so they need no
 * in-flight lock. `windowResized` used to take the lock and never release it (the plugin sends no
 * COMMAND_DONE for it), so resizing the window dropped the next click for 30s.
 * @param {string} command
 * @returns {boolean}
 */
export function isLockFreeCommand(command: string): boolean {
  return command === 'windowResized'
}

export function isQueueableWhilePluginBusy(command: string): boolean {
  return isQueueableUserMutationCommand(command) || isOpenNoteCommand(command) || isCoalescedRefreshCommand(command)
}

/**
 * True for Hard Refresh (`windowReload`): must still be sendable while a stuck generation
 * holds `refreshing` / the in-flight lock, otherwise the recovery button does nothing.
 * @param {string} command
 * @returns {boolean}
 */
export function isRecoveryCommand(command: string): boolean {
  return command === 'windowReload'
}

/**
 * True when pluginData says a generation, perspective switch, or section refresh is running.
 * @param {any} pluginDataIn
 * @returns {boolean}
 */
export function pluginDataLooksBusy(pluginDataIn: any): boolean {
  return Boolean(
    pluginDataIn?.firstRun ||
      pluginDataIn?.perspectiveChanging ||
      pluginDataIn?.refreshing === true ||
      (Array.isArray(pluginDataIn?.refreshing) && pluginDataIn.refreshing.length > 0),
  )
}
