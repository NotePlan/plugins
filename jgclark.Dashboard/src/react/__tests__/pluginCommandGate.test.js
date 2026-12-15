// @flow
/* globals describe, expect, test */

import {
  isCoalescedRefreshCommand,
  isLockFreeCommand,
  isOpenNoteCommand,
  isQueueableUserMutationCommand,
  isQueueableWhilePluginBusy,
  isRecoveryCommand,
  pluginDataLooksBusy,
} from '../pluginCommandGate.js'

describe('pluginCommandGate', () => {
  test('queues open-note clicks while the plugin is busy', () => {
    expect(isOpenNoteCommand('showLineInEditorFromFilename')).toBe(true)
    expect(isOpenNoteCommand('showNoteInEditorFromFilename')).toBe(true)
    expect(isOpenNoteCommand('showNoteInEditorFromTitle')).toBe(true)
    expect(isOpenNoteCommand('openURL')).toBe(true)
    expect(isQueueableWhilePluginBusy('showLineInEditorFromFilename')).toBe(true)
  })

  test('still queues row mutations and does not treat them as open-note', () => {
    expect(isQueueableUserMutationCommand('completeTask')).toBe(true)
    expect(isOpenNoteCommand('completeTask')).toBe(false)
    expect(isQueueableWhilePluginBusy('completeReminder')).toBe(true)
  })

  test('queues header Refresh and a task reschedule, and does not queue search', () => {
    expect(isQueueableWhilePluginBusy('startSearch')).toBe(false)
    expect(isCoalescedRefreshCommand('refreshEnabledSections')).toBe(true)
    expect(isQueueableWhilePluginBusy('refreshEnabledSections')).toBe(true)
    expect(isQueueableUserMutationCommand('rescheduleItem')).toBe(true)
    expect(isQueueableWhilePluginBusy('rescheduleItem')).toBe(true)
    expect(isQueueableUserMutationCommand('moveToNote')).toBe(true)
    expect(isQueueableWhilePluginBusy('moveToNote')).toBe(true)
    expect(isQueueableWhilePluginBusy('moveAllLastWeekThisWeek')).toBe(true)
  })

  // #805: Interactive Processing sends the next item's action while the previous one still runs.
  // Every action the task, reminder and project dialogs send must wait in the queue, not be dropped.
  test.each([
    'unscheduleItem',
    'cyclePriorityStateUp',
    'cyclePriorityStateDown',
    'changeParagraphType',
    'updateItemContent',
    'updateReminderContent',
    'rescheduleReminder',
    'setNextReviewDate',
    'reviewFinished',
    'togglePauseProject',
  ])('queues dialog action "%s" while the plugin is busy', (command) => {
    expect(isQueueableWhilePluginBusy(command)).toBe(true)
  })

  test('windowResized takes no in-flight lock', () => {
    expect(isLockFreeCommand('windowResized')).toBe(true)
    expect(isLockFreeCommand('rescheduleItem')).toBe(false)
  })

  test('treats Hard Refresh windowReload as a recovery command', () => {
    expect(isRecoveryCommand('windowReload')).toBe(true)
    expect(isRecoveryCommand('refreshEnabledSections')).toBe(false)
    expect(isQueueableWhilePluginBusy('windowReload')).toBe(false)
  })

  test('pluginDataLooksBusy treats a section-code refresh list as busy', () => {
    expect(pluginDataLooksBusy({ refreshing: ['SEARCH'] })).toBe(true)
    expect(pluginDataLooksBusy({ refreshing: true })).toBe(true)
    expect(pluginDataLooksBusy({ refreshing: false })).toBe(false)
    expect(pluginDataLooksBusy({ refreshing: [] })).toBe(false)
    expect(pluginDataLooksBusy(null)).toBe(false)
  })
})
