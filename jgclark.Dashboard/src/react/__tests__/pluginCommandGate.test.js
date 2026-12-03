// @flow
/* globals describe, expect, test */

import {
  isOpenNoteCommand,
  isQueueableUserMutationCommand,
  isQueueableWhilePluginBusy,
  isSectionRefreshCommand,
  pluginDataLooksBusy,
  watchdogMustKeepLock,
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

  test('does not queue refresh or search commands', () => {
    expect(isQueueableWhilePluginBusy('startSearch')).toBe(false)
    expect(isQueueableWhilePluginBusy('refreshEnabledSections')).toBe(false)
  })

  test('section refresh stays locked until it finishes, even before refreshing is visible', () => {
    expect(isSectionRefreshCommand('refreshSomeSections')).toBe(true)
    expect(isSectionRefreshCommand('refreshEnabledSections')).toBe(true)
    expect(isSectionRefreshCommand('incrementallyRefreshSomeSections')).toBe(true)
    expect(isSectionRefreshCommand('completeTask')).toBe(false)
    expect(watchdogMustKeepLock('refreshSomeSections', { refreshing: false })).toBe(true)
    expect(watchdogMustKeepLock('refreshEnabledSections', null)).toBe(true)
    expect(watchdogMustKeepLock('completeTask', { refreshing: false })).toBe(false)
    expect(watchdogMustKeepLock('startSearch', { refreshing: true })).toBe(true)
  })

  test('pluginDataLooksBusy treats a section-code refresh list as busy', () => {
    expect(pluginDataLooksBusy({ refreshing: ['SEARCH'] })).toBe(true)
    expect(pluginDataLooksBusy({ refreshing: true })).toBe(true)
    expect(pluginDataLooksBusy({ refreshing: false })).toBe(false)
    expect(pluginDataLooksBusy({ refreshing: [] })).toBe(false)
    expect(pluginDataLooksBusy(null)).toBe(false)
  })
})
