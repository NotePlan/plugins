// @flow
/* globals describe, expect, test, beforeEach, jest */

// Checks that saving display filters doesn't write the current Perspective's folders over the user's own settings.

import { getReviewSettings } from '../reviewSettings'
import { saveDisplayFilters, saveHiddenProjectTypeTags, saveHiddenStatusTags, toggleDisplayOnlyDue } from '../reviewsList'

jest.mock('../../../jgclark.Dashboard/src/perspectiveHelpers', () => ({
  ...jest.requireActual('../../../jgclark.Dashboard/src/perspectiveHelpers'),
  loadPerspectiveDefsFromPluginSettings: jest.fn(() => []),
  getActivePerspectiveDef: jest.fn(() => ({ name: 'Test', dashboardSettings: { includedFolders: 'Test', excludedFolders: 'Home' } })),
}))
jest.mock('@helpers/NPWindows', () => ({ ...jest.requireActual('@helpers/NPWindows'), isHTMLWindowOpen: (): boolean => false }))

const ownFolders = { foldersToInclude: ['Work', 'Church'], foldersToIgnore: ['Old'] }
let saved: any = {}

beforeEach(() => {
  saved = { usePerspectives: true, FFlag_UseCacheOfAllPerspectives: true, outputStyle: 'Rich', displayOnlyDue: false, displayOrder: 'due', ...ownFolders }
  global.DataStore = {
    settings: { _logLevel: 'none' },
    preference: (): any => undefined,
    setPreference: jest.fn(),
    loadJSON: jest.fn(() => ({ ...saved })),
    saveJSON: jest.fn((obj: any) => {
      saved = obj
      return true
    }),
  }
  global.NotePlan = { environment: { version: '3.99', buildVersion: 9999, platform: 'macOS' }, htmlWindows: [], editors: [] }
})

describe('saving display filters when using Perspectives', () => {
  test('the config in use does have the Perspective folders', async () => {
    expect((await getReviewSettings())?.foldersToInclude).toEqual(['Test'])
  })
  test('saveDisplayFilters', async () => {
    await saveDisplayFilters({ displayOnlyDue: true, displayFinished: true, displayPaused: false, displayNextActions: true, displayOrder: 'title' })
    expect(saved).toMatchObject({ ...ownFolders, displayOnlyDue: true, displayOrder: 'title' })
    expect(saved.includedTeamspaces).toBe(undefined)
  })
  test('hidden tags', async () => {
    await saveHiddenProjectTypeTags(['#area'])
    await saveHiddenStatusTags(['#paused'])
    expect(saved).toMatchObject({ ...ownFolders, hiddenProjectTypeTags: ['#area'], hiddenStatusTags: ['#paused'] })
  })
  test('toggle command', async () => {
    await toggleDisplayOnlyDue()
    expect(saved).toMatchObject({ ...ownFolders, displayOnlyDue: true })
  })
})
