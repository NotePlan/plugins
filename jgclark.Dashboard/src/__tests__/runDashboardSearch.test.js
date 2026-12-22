// @flow
// Last updated 2026-12-19 for v2.8.0.b1 by @Claude
/* global describe, test, jest, expect, beforeAll, beforeEach */

import { DataStore, Editor, CommandBar, NotePlan } from '@mocks/index'
import { extendedSearch } from '../../../jgclark.SearchExtensions/src/externalSearch'
import { cleanDashboardSettingsInAPerspective } from '../dashboardSettingsClean'
import { getDashboardSettingsDefaults } from '../dashboardSettingsDefaults'
import { runDashboardSearch } from '../dataGenerationSearch'
import type { TSearchPanelOptions } from '../types'

jest.mock('../../../jgclark.SearchExtensions/src/externalSearch', () => ({ extendedSearch: jest.fn() }))
jest.mock('../../../jgclark.SearchExtensions/src/searchHelpers', () => ({
  ...jest.requireActual('../../../jgclark.SearchExtensions/src/searchHelpers'),
  getSearchSettingsForOtherPlugins: () => ({ caseSensitiveSearching: true, fullWordSearching: true }),
}))

const config: any = {
  includedFolders: 'Work',
  excludedFolders: 'Home',
  foldersToExcludeFromSearch: getDashboardSettingsDefaults().foldersToExcludeFromSearch,
  ignoreItemsWithTerms: '',
  maxItemsToShowInSection: 10,
  usePerspectives: false,
}

const folders = ['/', '@Archive', '@Archive/Work', 'Admin', 'Admin/Work Finance', 'Home Areas', 'Home Areas/Health', 'Home Notes', 'Work', 'Work/Home Office']

beforeAll(() => {
  global.DataStore = { ...DataStore, settings: { _logLevel: 'none' }, folders }
  global.Editor = Editor
  global.CommandBar = CommandBar
  global.NotePlan = new NotePlan()
})

describe('runDashboardSearch', () => {
  beforeEach(() => {
    ;(extendedSearch: any).mockReset().mockResolvedValue({ searchTermsStr: 'budget', resultNoteAndLineArr: [] })
  })

  test('without panel options, applies Perspective filtering, leaves out future items, and uses Search Extensions settings', async () => {
    const sections = await runDashboardSearch('budget', config)
    const options = (extendedSearch: any).mock.calls[0][1]
    expect(options).toMatchObject({ noteTypesToInclude: ['notes', 'calendar'], caseSensitiveSearching: true, fullWordSearching: true })
    expect(options.toDateStr).not.toBe('')
    expect(sections[0].searchPanelOptions).toBeUndefined()
  })

  test('panel options are used instead, and are kept on the section for refreshes', async () => {
    const panelOptions: TSearchPanelOptions = {
      noteTypesToInclude: ['calendar'],
      applyCurrentFilteringToSearch: false,
      dontSearchFutureItems: false,
      caseSensitiveSearching: false,
      fullWordSearching: false,
    }
    const sections = await runDashboardSearch('budget', config, panelOptions)
    const options = (extendedSearch: any).mock.calls[0][1]
    expect(options).toMatchObject({ noteTypesToInclude: ['calendar'], foldersToInclude: [], toDateStr: '', caseSensitiveSearching: false, fullWordSearching: false, hideProgress: true })
    expect(options.foldersToExclude).not.toContain('Home')
    expect(sections[0].searchPanelOptions).toEqual(panelOptions)
  })

  test.each([
    [['notes', 'calendar'], 'No results found for search [budget]'],
    [['calendar'], 'No results found for search [budget] in Calendar notes'],
    [['notes'], 'No results found for search [budget] in Regular notes'],
  ])('no results message for note types %j', async (noteTypesToInclude: any, expected: string) => {
    const panelOptions: TSearchPanelOptions = {
      noteTypesToInclude,
      applyCurrentFilteringToSearch: false,
      dontSearchFutureItems: false,
      caseSensitiveSearching: false,
      fullWordSearching: false,
    }
    const sections = await runDashboardSearch('budget', config, panelOptions)
    expect(sections[0].sectionItems[0].message).toBe(expected)
  })

  test('a result with no note (e.g. a calendar event) is skipped, not treated as a failed search', async () => {
    ;(extendedSearch: any).mockResolvedValue({ searchTermsStr: 'budget', resultNoteAndLineArr: [{ noteFilename: '<error>', index: 0, line: 'budget meeting' }] })
    const sections = await runDashboardSearch('source:events budget', config)
    expect(sections).toHaveLength(1)
    expect(sections[0].sectionItems[0].itemType).toBe('noSearchResults')
  })

  test('by default, special folders and their subfolders are left out', async () => {
    const openedFilenames = new Set<string>()
    ;(global.DataStore: any).noteByFilename = (filename: string) => {
      openedFilenames.add(filename)
      return null
    }
    const filenames = ['@Searches/a.md', '@Trash/a.md', '@Templates/Sub/a.md', '@Meta/Sub/Deeper/a.md', '@Archive/a.md', '@Metadata/keep.md', 'Work/@Meta notes.md']
    ;(extendedSearch: any).mockResolvedValue({
      searchTermsStr: 'budget',
      resultNoteAndLineArr: filenames.map((noteFilename) => ({ noteFilename, index: 0, line: '* budget' })),
    })
    await runDashboardSearch('budget', config)
    expect((extendedSearch: any).mock.calls[0][1].foldersToExclude).toEqual(expect.arrayContaining(['@Archive', '@Meta', '@Searches', '@Templates', '@Trash']))
    expect([...openedFilenames]).toEqual(['@Metadata/keep.md', 'Work/@Meta notes.md'])
  })

  test.each([
    ['Old Work/, @Trash', ['Old Work', '@Trash']],
    ['', []],
  ])('setting the folders to exclude to "%s" is respected, even without Perspective filtering', async (foldersToExcludeFromSearch: string, expected: Array<string>) => {
    const panelOptions: TSearchPanelOptions = {
      noteTypesToInclude: ['notes'],
      applyCurrentFilteringToSearch: false,
      dontSearchFutureItems: false,
      caseSensitiveSearching: false,
      fullWordSearching: false,
    }
    await runDashboardSearch('budget', { ...config, foldersToExcludeFromSearch }, panelOptions)
    expect((extendedSearch: any).mock.calls[0][1].foldersToExclude).toEqual(expected)
  })

  describe('Perspective folders', () => {
    const filenames = ['root.md', '20260101.md', 'Admin/a.md', 'Admin/Work Finance/a.md', 'Home Areas/a.md', 'Home Areas/Health/a.md', 'Home Notes/a.md', 'Work/a.md', 'Work/Home Office/a.md']
    test.each([
      // Part-names match, anywhere in the folder path
      ['Home', '', ['@Archive', 'Admin'], ['root.md', '20260101.md', 'Home Areas/a.md', 'Home Areas/Health/a.md', 'Home Notes/a.md', 'Work/Home Office/a.md']],
      // Root folder and part of the included folders left out
      ['Home', '/, Home Notes', ['@Archive', 'Admin', 'Home Notes'], ['20260101.md', 'Home Areas/a.md', 'Home Areas/Health/a.md', 'Work/Home Office/a.md']],
      // Only a subfolder allowed, so its parent can't be left out of the search
      ['Finance', '/', ['@Archive', 'Home Areas', 'Home Notes', 'Work'], ['20260101.md', 'Admin/Work Finance/a.md']],
      ['', 'Health', ['@Archive', 'Home Areas/Health'], ['root.md', '20260101.md', 'Admin/a.md', 'Admin/Work Finance/a.md', 'Home Areas/a.md', 'Home Notes/a.md', 'Work/a.md', 'Work/Home Office/a.md']],
      ['', '', ['@Archive'], filenames],
    ])('include "%s", exclude "%s"', async (includedFolders: string, excludedFolders: string, foldersToExclude: Array<string>, expected: Array<string>) => {
      ;(global.DataStore: any).noteByFilename = (filename: string) => {
        const note: any = { filename, title: filename, type: filename === '20260101.md' ? 'Calendar' : 'Notes' }
        note.paragraphs = [{ note, filename, type: 'open', content: 'budget', rawContent: '* budget', lineIndex: 0, indents: 0, children: () => [] }]
        return note
      }
      ;(extendedSearch: any).mockResolvedValue({
        searchTermsStr: 'budget',
        resultNoteAndLineArr: filenames.map((noteFilename) => ({ noteFilename, index: 0, line: '* budget' })),
      })
      const sections = await runDashboardSearch('budget', { ...config, includedFolders, excludedFolders, foldersToExcludeFromSearch: '' })
      const options = (extendedSearch: any).mock.calls[0][1]
      expect(options.foldersToInclude).toEqual([])
      expect(options.foldersToExclude).toEqual(foldersToExclude)
      expect(sections[0].sectionItems.map((i) => i.para?.filename)).toEqual(expected)
    })
  })

  test('the folders to exclude are not saved in Perspectives', () => {
    expect(cleanDashboardSettingsInAPerspective(config)).not.toHaveProperty('foldersToExcludeFromSearch')
  })
})
