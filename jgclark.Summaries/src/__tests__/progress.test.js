// @flow
/* globals describe, expect, test, jest, beforeEach */
/**
 * Unit tests for progressUpdate(): where its output goes.
 * Last updated 2026-12-28 for v1.3.1 by @jgclark with Claude
 */

import moment from 'moment/min/moment-with-locales'
import { progressUpdate } from '../progress'
import { makeProgressChartImageLink } from '../progressChartImage'
import { CommandBar, DataStore, Editor, NotePlan } from '@mocks/index'
import { replaceSection } from '@helpers/note'

jest.mock('@helpers/note', () => ({ ...jest.requireActual('@helpers/note'), replaceSection: jest.fn() }))
jest.mock('../progressChartImage', () => ({ makeProgressChartImageLink: jest.fn() }))
// Makes the note scan run on the main thread
jest.mock('@helpers/NPVersions', () => ({ ...jest.requireActual('@helpers/NPVersions'), usersVersionHas: () => false }))

const IMAGE_LINK = '![image](chart.png)'
const CURRENT_NOTE = { filename: 'Projects/current.md' }
const DAILY_NOTE = { filename: 'daily.md' }
const WEEKLY_NOTE = { filename: 'weekly.md' }

const mockReplaceSection: any = replaceSection
const mockMakeImage: any = makeProgressChartImageLink
const showLoading: any = jest.fn()
let settings: { [string]: mixed } = {}

/** Get the params saved in the 'Refresh' link */
function getRefreshArgs(text: string): Array<string> {
  const url = text.match(/\((noteplan:\/\/[^)]*)\)/)?.[1] ?? ''
  return [...url.matchAll(/arg\d=([^&]*)/g)].map((m) => decodeURIComponent(m[1]))
}

beforeEach(() => {
  settings = {
    _logLevel: 'none',
    headingLevel: 3,
    excludeToday: false,
    progressYesNoChars: '✓·',
    progressPeriod: 'last7d',
    progressDestination: 'current',
    progressHeading: 'Habits',
    progressRenderMode: "Image (with 'sparkline' graphs)",
    progressYesNo: '',
    progressHashtags: '',
    progressHashtagsAverage: '',
    progressHashtagsTotal: '',
    progressMentions: '',
    progressMentionsAverage: '',
    progressMentionsTotal: '@exercise',
    progressChecklistReferenceNote: '',
  }
  mockReplaceSection.mockReset()
  mockMakeImage.mockReset().mockResolvedValue(IMAGE_LINK)
  showLoading.mockReset()
  global.CommandBar = { ...CommandBar, showLoading }
  global.NotePlan = NotePlan
  global.Editor = { ...Editor, note: CURRENT_NOTE }
  global.DataStore = {
    ...DataStore,
    settings: { _logLevel: 'none' },
    loadJSON: () => Promise.resolve({ ...settings }),
    calendarNoteByDate: (_date: Date, timeframe: string) => (timeframe === 'week' ? WEEKLY_NOTE : DAILY_NOTE),
    calendarNotes: Array.from({ length: 10 }, (_, i: number) => ({
      type: 'Calendar',
      filename: `${moment().subtract(i, 'days').format('YYYYMMDD')}.md`,
      hashtags: [],
      content: 'Went for a run @exercise(5)',
      mentions: ['@exercise(5)'],
    })),
  }
})

describe("progressUpdate() with progressDestination: 'return'", () => {
  const returnParams = { period: 'last7d', progressDestination: 'return' }

  test('returns only the text when the heading is empty, and does not write to a note', async () => {
    const result = await progressUpdate({ ...returnParams, progressHeading: '' })
    expect(result).toMatch(/^`exercise .*` .*35/) // 7 days of 5
    expect(result).not.toContain('Refresh')
    expect(result).not.toContain('#')
    expect(mockReplaceSection).not.toHaveBeenCalled()
  })

  test('includes the heading and Refresh link when there is a heading', async () => {
    const result = await progressUpdate(returnParams)
    expect(result).toMatch(/^### Habits \[🔄 Refresh\]\(noteplan:.*\)\n`exercise /)
    expect(mockReplaceSection).not.toHaveBeenCalled()
  })

  test('uses text, not an image, and does not show the progress dialog', async () => {
    const result = await progressUpdate({ ...returnParams, progressRenderMode: 'Image (with bar charts)' })
    expect(result).toContain('`exercise ')
    expect(mockMakeImage).not.toHaveBeenCalled()
    expect(showLoading).not.toHaveBeenCalled()
  })

  test("keeps 'Text with no charts'", async () => {
    const result = await progressUpdate({ ...returnParams, progressHeading: '', progressRenderMode: 'Text with no charts' })
    expect(result).toMatch(/^\*\*exercise\*\*: /)
  })

  test('also works with params as a JSON string', async () => {
    const result = await progressUpdate(JSON.stringify({ ...returnParams, progressHeading: '' }))
    expect(result).toContain('`exercise ')
    expect(mockReplaceSection).not.toHaveBeenCalled()
  })

  test('its Refresh link writes text to the current note', async () => {
    const [paramsStr, source] = getRefreshArgs(await progressUpdate(returnParams))
    expect(source).toBe('refresh')
    expect(JSON.parse(paramsStr)).toMatchObject({ period: 'last7d', progressRenderMode: 'Text with bar charts' })
    expect(JSON.parse(paramsStr)).not.toHaveProperty('progressDestination')

    expect(await progressUpdate(paramsStr, source)).toBe('')
    expect(mockReplaceSection).toHaveBeenCalledTimes(1)
    expect(mockReplaceSection.mock.calls[0][0]).toBe(CURRENT_NOTE)
    expect(mockReplaceSection.mock.calls[0][4]).toContain('`exercise ')
    expect(mockMakeImage).not.toHaveBeenCalled()
  })

  test("a refresh whose params still include 'return' writes to the current note", async () => {
    expect(await progressUpdate(JSON.stringify(returnParams), 'refresh')).toBe('')
    expect(mockReplaceSection.mock.calls[0][0]).toBe(CURRENT_NOTE)
  })
})

describe('progressUpdate() from a template without it', () => {
  test.each([
    ['current', CURRENT_NOTE],
    ['daily', DAILY_NOTE],
    ['weekly', WEEKLY_NOTE],
  ])("still writes to the '%s' note, and returns an empty string", async (destination: string, note: { filename: string }) => {
    settings.progressDestination = destination
    expect(await progressUpdate({ period: 'last7d' })).toBe('')
    expect(mockReplaceSection).toHaveBeenCalledTimes(1)
    expect(mockReplaceSection.mock.calls[0][0]).toBe(note)
    expect(mockReplaceSection.mock.calls[0][4]).toContain(IMAGE_LINK)
    expect(showLoading).toHaveBeenCalled()
  })
})
