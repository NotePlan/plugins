// @flow
// Last updated 2026-12-21 for v2.8.0.b3 by @Claude
/* global describe, test, jest, expect, beforeAll, beforeEach */

import { DataStore, Editor, CommandBar, NotePlan } from '@mocks/index'
import { doSaveDashboardSettingsFromBridge, doShowNoteInEditorFromFilename } from '../clickHandlers'
import { bridgeClickDashboardItem } from '../pluginToHTMLBridge'
import { refreshSomeSections } from '../refreshClickHandlers'

jest.mock('../clickHandlers', () => ({
  ...jest.requireActual('../clickHandlers'),
  doSaveDashboardSettingsFromBridge: jest.fn(),
  doShowNoteInEditorFromFilename: jest.fn(),
}))
jest.mock('../refreshClickHandlers', () => ({ ...jest.requireActual('../refreshClickHandlers'), refreshSomeSections: jest.fn() }))

// What the window sends with each action: its settings from before this change
const staleContext = { demoMode: false, searchTerms: 'budget', themeName: 'Test', dashboardSettings: { showNotesSection: true, notesSectionFilename: 'Old.md' } }
const refreshNotes = { success: true, actionsOnSuccess: ['REFRESH_SECTION_IN_JSON'], sectionCodes: ['NOTES'] }

beforeAll(() => {
  global.DataStore = { ...DataStore, settings: { _logLevel: 'none' } }
  global.Editor = { ...Editor, currentTheme: { name: 'Test' } }
  global.CommandBar = CommandBar
  global.NotePlan = new NotePlan()
})

describe('section refresh after an action', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  test("a settings save does not refresh from the window's older settings", async () => {
    ;(doSaveDashboardSettingsFromBridge: any).mockResolvedValue({ ...refreshNotes })
    await bridgeClickDashboardItem(({ actionType: 'dashboardSettingsChanged', settings: { notesSectionFilename: 'New.md' }, _dashContext: staleContext }: any))
    expect(refreshSomeSections).toHaveBeenCalledTimes(1)
    const data = (refreshSomeSections: any).mock.calls[0][0]
    expect(data.sectionCodes).toContain('NOTES')
    expect(data._dashContext).toEqual({ ...staleContext, dashboardSettings: undefined })
  })

  test("other actions still use the window's settings", async () => {
    ;(doShowNoteInEditorFromFilename: any).mockResolvedValue({ ...refreshNotes })
    await bridgeClickDashboardItem(({ actionType: 'showNoteInEditorFromFilename', filename: 'a.md', _dashContext: staleContext }: any))
    expect((refreshSomeSections: any).mock.calls[0][0]._dashContext).toEqual(staleContext)
  })
})
