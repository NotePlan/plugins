// @flow
// Last updated 2026-12-24 for v2.8.1 by @jgclark with Claude
/* global beforeEach, describe, expect, jest, test */

import { DataStore, NotePlan } from '@mocks/index'
import { doSaveDashboardSettingsFromBridge } from '../clickHandlers'
import { removeSectionsInWebView } from '../dashboardHelpers'
import { loadDashboardPluginSettings } from '../dashboardPluginSettings'

jest.mock('../dashboardHelpers', () => ({
  ...jest.requireActual('../dashboardHelpers'),
  removeSectionsInWebView: jest.fn(),
  setPluginData: jest.fn(),
}))
jest.mock('../dashboardPluginSettings', () => ({
  ...jest.requireActual('../dashboardPluginSettings'),
  loadDashboardPluginSettings: jest.fn(),
  saveDashboardPluginSettings: jest.fn(() => Promise.resolve(true)),
}))

const changeNote = async (from: string, to: string): Promise<any> => {
  ;(loadDashboardPluginSettings: any).mockResolvedValue({ dashboardSettings: { showNotesSection: true, notesSectionFilename: from }, perspectiveSettings: [] })
  return await doSaveDashboardSettingsFromBridge(
    ({ actionType: 'dashboardSettingsChanged', settings: { showNotesSection: true, notesSectionFilename: to }, perspectiveSettings: [] }: any),
    'dashboardSettings',
  )
}

describe('saving the "Note to show" setting', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    global.DataStore = { ...DataStore, settings: { _logLevel: 'none' } }
    global.NotePlan = new NotePlan()
  })

  test('clearing it removes the NOTES section', async () => {
    const result = await changeNote('Old.md', '')
    expect(result.success).toBe(true)
    expect(removeSectionsInWebView).toHaveBeenCalledWith(['NOTES'], expect.any(String))
  })

  test.each([
    ['Old.md', 'New.md'],
    ['', 'New.md'],
    ['', ' '],
  ])("changing it from '%s' to '%s' does not", async (from: string, to: string) => {
    const result = await changeNote(from, to)
    expect(result.success).toBe(true)
    expect(removeSectionsInWebView).not.toHaveBeenCalled()
  })
})
