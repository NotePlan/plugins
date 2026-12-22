// @flow
// Last updated 2026-12-19 for v3.0.0.b11 by @Claude
/* global describe, test, jest, expect, beforeAll, beforeEach */

import { CommandBar, DataStore, NotePlan } from '@mocks/index'
import { extendedSearch } from '../src/externalSearch'

const note = (filename: string, type: string, date: ?Date): any => ({ filename, type, date, title: filename, changedDate: new Date(), createdDate: new Date() })
const notes: { [string]: any } = {
  'Work/a.md': note('Work/a.md', 'Notes'),
  '20250115.md': note('20250115.md', 'Calendar', new Date(2025, 0, 15)),
  '20250315.md': note('20250315.md', 'Calendar', new Date(2025, 2, 15)),
}
const para = (filename: string): any => ({ note: notes[filename], type: 'open', content: 'budget', rawContent: '* budget', lineIndex: 1 })
const search = jest.fn<any, any>()
const showLoading = jest.fn<any, any>()
let settings: any

const run = async (terms: string, options: any = {}): Promise<Array<string>> => {
  const results = await extendedSearch(terms, options)
  return (results?.resultNoteAndLineArr ?? []).map((r) => r.noteFilename).sort()
}

beforeAll(() => {
  global.DataStore = {
    ...DataStore,
    settings: { _logLevel: 'none' },
    search,
    loadJSON: () => settings,
    noteByFilename: (filename: string) => notes[filename],
  }
  global.CommandBar = { ...CommandBar, showLoading, onAsyncThread: async () => {}, onMainThread: async () => {} }
})

describe('extendedSearch()', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    settings = { resultLimit: 500, sortOrder: 'note title' } // as saved by v2, so without useNativeSearch
    global.NotePlan = { ...NotePlan, environment: { ...NotePlan.environment, buildVersion: 1500 } }
    search.mockResolvedValue(Object.keys(notes).map(para))
  })

  test('passes the whole search string to native search, even if the setting is turned off', async () => {
    settings.useNativeSearch = false
    expect(await run('date:2025 budget -home')).toEqual(['20250115.md', '20250315.md', 'Work/a.md'])
    expect(search.mock.calls[0][0]).toBe('source:calendar,dated-notes date:2025 budget -home')
    expect(showLoading).not.toHaveBeenCalled()
  })

  test.each([
    ['date:this-week budget', { noteTypesToInclude: ['calendar'] }, 'source:calendar date:this-week budget'],
    ['date:this-week budget', { noteTypesToInclude: ['calendar'], fullWordSearching: true }, 'source:calendar date:this-week "budget"'],
    ['date:this-week budget', { noteTypesToInclude: ['notes'] }, 'source:dated-notes date:this-week budget'],
    ['source:notes date:this-week budget', {}, 'source:dated-notes date:this-week budget'],
    ['date:this-week source:calendar,notes budget', {}, 'date:this-week source:calendar,dated-notes budget'],
    ['date:all budget', {}, 'source:notes,calendar date:all budget'],
    ['source:events date:today budget', {}, 'source:events date:today budget'],
    ['source:notes is:open budget', {}, 'source:notes is:open budget'],
    ['budget', { noteTypesToInclude: ['calendar'] }, 'budget'],
  ])('[%s] with %j is sent to the API as [%s]', async (terms: string, options: any, expected: string) => {
    await run(terms, options)
    expect(search.mock.calls[0][0]).toBe(expected)
  })

  test.each([
    ['date:this-week budget', ['calendar'], true],
    ['is:open budget', ['notes', 'calendar'], false],
    ['date:all budget', ['notes', 'calendar'], false],
  ])('[%s] is sent to the API with types %j and dated tasks %j', async (terms: string, types: Array<string>, dated: boolean) => {
    await run(terms)
    expect(search.mock.calls[0][1]).toEqual(types)
    expect(search.mock.calls[0][4]).toBe(dated)
  })

  test.each([
    [{ foldersToExclude: ['work'] }, ['20250115.md', '20250315.md']],
    [{ foldersToExclude: ['Wor'] }, ['20250115.md', '20250315.md', 'Work/a.md']],
    [{ foldersToInclude: ['Home'] }, ['20250115.md', '20250315.md']],
    [{ foldersToInclude: ['Work'] }, ['20250115.md', '20250315.md', 'Work/a.md']],
    [{ noteTypesToInclude: ['calendar'] }, ['20250115.md', '20250315.md']],
    [{ noteTypesToInclude: ['notes'] }, ['Work/a.md']],
  ])('date searches with %j apply it to the results, as the API does not', async (options: any, expected: Array<string>) => {
    expect(await run('date:2025 budget', options)).toEqual(expected)
  })

  test('only drops lines with a URL if none of the terms are found outside it', async () => {
    const withContent = (filename: string, content: string): any => ({ ...para(filename), content, rawContent: `* ${content}` })
    search.mockResolvedValue([
      withContent('Work/a.md', 'budget for trip https://example.com/page'),
      withContent('20250115.md', 'see https://example.com/budget/trip'),
      withContent('20250315.md', '[budget trip](https://example.com/page)'),
    ])
    expect(await run('date:2025 budget trip')).toEqual(['20250315.md', 'Work/a.md'])
    expect(await run('budget')).toEqual(['20250315.md', 'Work/a.md'])
  })

  test.each([[null], [undefined], [{}], [{ sortOrder: 'updated (most recent first)' }]])('works when the saved settings are %j, with most recently updated note first', async (saved: any) => {
    settings = saved
    notes['20250315.md'].changedDate = new Date(2099, 0, 1)
    const results = await extendedSearch('budget', {})
    expect(results?.resultCount).toBe(3)
    expect(results?.resultNoteAndLineArr[0].noteFilename).toBe('20250315.md')
  })

  test('from and to dates limit results to Calendar notes in that range', async () => {
    expect(await run('budget', { fromDateStr: '2025-01-01', toDateStr: '2025-01-31' })).toEqual(['20250115.md'])
  })

  test('source: operator overrides note types, without changing the options passed in', async () => {
    const options = { noteTypesToInclude: ['notes', 'calendar'] }
    expect(await run('source:notes budget', options)).toEqual(['Work/a.md'])
    expect(options.noteTypesToInclude).toEqual(['notes', 'calendar'])
  })

  test('is: operator does not widen the paragraph types the caller asked for', async () => {
    expect(await run('is:done budget', { paraTypesToInclude: ['scheduled'] })).toEqual([])
  })

  test.each([[true, 0], [false, 2]])('with the older syntax and hideProgress %j, showLoading is called %i times', async (hideProgress: boolean, calls: number) => {
    global.NotePlan.environment.buildVersion = 1400
    expect(await run('budget', { hideProgress, fromDateStr: '2025-01-01', toDateStr: '2025-01-31' })).toEqual(['20250115.md'])
    expect(showLoading).toHaveBeenCalledTimes(calls)
  })
})
