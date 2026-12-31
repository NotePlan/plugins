// @flow
/* globals describe, expect, test, beforeAll, beforeEach, jest */

import moment from 'moment'
import {
  fillInMissingDates,
  getDefaultSummaryPeriod,
  getPreArchiveFilename,
  getSummaryPeriods,
  isFilenameInFolderFilters,
  makeClosedProjectLine,
  makeSummaryLines,
  mightBeClosedInPeriod,
  sortClosedProjects,
  summariseClosedProjects,
  writeLinesUnderHeading,
} from '../summariseClosedProjects'
import { projectConstructorPrefsFromReviewConfig } from '../projectClassHelpers'
import { getReviewSettings } from '../reviewSettings'
import { Note } from '@mocks/index'

jest.mock('../reviewSettings', () => ({ ...jest.requireActual('../reviewSettings'), getReviewSettings: jest.fn() }))
jest.mock('@helpers/NPVersions', () => ({ usersVersionHas: (feature: string): boolean => feature !== 'runOnAsyncThread' }))
jest.mock('@helpers/userInput', () => ({ ...jest.requireActual('@helpers/userInput'), showMessage: jest.fn() }))

const config: any = {
  archiveFolder: '@Archive',
  foldersToInclude: [],
  foldersToIgnore: [],
  projectTypeTags: ['#project'],
  finishedListHeading: 'Finished Projects/Areas',
  displayDates: true,
}

/**
 * @param {string} title
 * @param {string} folder
 * @param {string} finishedDate
 * @param {any} overrides
 * @returns {any}
 */
function makeClosed(title: string, folder: string, finishedDate: string, overrides: any = {}): any {
  return { project: { title, folder: '@Archive/x', isCompleted: true, completedDate: finishedDate, nextActionsRawContent: [], ...overrides }, folder, finishedDate }
}

/**
 * @param {string} filename
 * @param {string} title
 * @param {any} attributes
 * @returns {any}
 */
function makeProjectNote(filename: string, title: string, attributes: any): any {
  const fmLines = Object.keys(attributes).map((k) => `${k}: ${attributes[k]}`)
  const paragraphs = ['---', `title: ${title}`, ...fmLines, '---', 'Some text'].map((content, lineIndex) => ({
    content,
    rawContent: content,
    lineIndex,
    type: content === '---' ? 'separator' : 'text',
    indents: 0,
    heading: '',
  }))
  const note: any = new Note({
    filename,
    title,
    type: 'Notes',
    paragraphs,
    frontmatterAttributes: { title, ...attributes },
    mentions: [],
    hashtags: ['#project'],
    changedDate: new Date(),
  })
  // NotePlan gives values as text, but the mock parses them as YAML, which changes dates and drops '#project'
  note.frontmatterAttributes = { title, ...attributes }
  return note
}

beforeAll(() => {
  global.DataStore = {
    preference: (key: string): any => (key === 'ignoreChecklistsInProgress' ? false : ''),
    settings: { _logLevel: 'none' },
    projectNotes: [],
    teamspaces: [{ filename: '%%NotePlanCloud%%/1b91b194-4c76-4a48-8d4d-4c499d64a919', title: 'Plugins' }],
    loadJSON: jest.fn(),
  }
  global.NotePlan = { editors: [], environment: { buildVersion: 9999, version: '3.99' } }
  global.Editor = { note: null }
  global.CommandBar = { showLoading: jest.fn(), showForm: jest.fn() }
  global.Clipboard = { string: '' }
})

describe('getSummaryPeriods', () => {
  test('gives the current and last quarter and year, across a year boundary', () => {
    const periods = getSummaryPeriods(moment('2027-01-03'))
    expect(periods.map((p) => [p.label, p.startDate, p.endDate])).toEqual([
      ['This quarter (2027-Q1)', '2027-01-01', '2027-03-31'],
      ['Last quarter (2026-Q4)', '2026-10-01', '2026-12-31'],
      ['This year (2027)', '2027-01-01', '2027-12-31'],
      ['Last year (2026)', '2026-01-01', '2026-12-31'],
    ])
  })
})

describe('getDefaultSummaryPeriod', () => {
  test('gives the right default for each month', () => {
    const defaults = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((m) => getDefaultSummaryPeriod(moment(`2026-${String(m).padStart(2, '0')}-15`)).dateString)
    expect(defaults).toEqual(['2025', '2026-Q1', '2026-Q1', '2026-Q1', '2026-Q2', '2026-Q2', '2026-Q2', '2026-Q3', '2026-Q3', '2026-Q3', '2026', '2026'])
  })
})

describe('getPreArchiveFilename', () => {
  test('leaves notes outside the archive alone', () => {
    expect(getPreArchiveFilename('Work/A.md', '@Archive')).toEqual({ filename: 'Work/A.md', folderKnown: true })
    expect(getPreArchiveFilename('Old Stuff/A.md', 'Old')).toEqual({ filename: 'Old Stuff/A.md', folderKnown: true })
  })
  test('removes the built-in or custom archive folder', () => {
    expect(getPreArchiveFilename('@Archive/Work/Sub/A.md', 'Old')).toEqual({ filename: 'Work/Sub/A.md', folderKnown: true })
    expect(getPreArchiveFilename('Old/Work/A.md', 'Old')).toEqual({ filename: 'Work/A.md', folderKnown: true })
  })
  test("removes a Space's own archive folder, but keeps the Space ID", () => {
    const space = '%%NotePlanCloud%%/1b91b194-4c76-4a48-8d4d-4c499d64a919'
    const noteID = 'a847dbe4-c4cc-4ba3-aa62-35bf6baea68a'
    expect(getPreArchiveFilename(`${space}/@Archive/Dashboard v2.8/${noteID}`, '@Archive')).toEqual({ filename: `${space}/Dashboard v2.8/${noteID}`, folderKnown: true })
    expect(getPreArchiveFilename(`${space}/@Archive/${noteID}`, '@Archive')).toEqual({ filename: `${space}/${noteID}`, folderKnown: false })
    expect(getPreArchiveFilename(`${space}/Dashboard v2.8/${noteID}`, '@Archive')).toEqual({ filename: `${space}/Dashboard v2.8/${noteID}`, folderKnown: true })
    expect(getPreArchiveFilename(`@Archive/${space}/Dashboard v2.8/${noteID}`, '@Archive')).toEqual({ filename: `${space}/Dashboard v2.8/${noteID}`, folderKnown: true })
  })
  test('folder is unknown for a note directly in the archive', () => {
    expect(getPreArchiveFilename('@Archive/A.md', '@Archive')).toEqual({ filename: 'A.md', folderKnown: false })
  })
})

describe('isFilenameInFolderFilters', () => {
  /**
   * @param {string} filename
   * @param {Array<string>} foldersToInclude
   * @param {Array<string>} foldersToIgnore
   * @returns {boolean}
   */
  function check(filename: string, foldersToInclude: Array<string>, foldersToIgnore: Array<string>): boolean {
    return isFilenameInFolderFilters(filename, { foldersToInclude, foldersToIgnore })
  }
  test('covers all folders when both lists are empty, other than templates', () => {
    expect(check('Work/A.md', [], [])).toBe(true)
    expect(check('@Templates/A.md', [], [])).toBe(false)
  })
  test('applies both lists, with excludes winning', () => {
    expect(check('Work/Sub/A.md', ['work'], ['Private'])).toBe(true)
    expect(check('Work/Private/A.md', ['Work'], ['Private'])).toBe(false)
    expect(check('Home/A.md', ['Work'], ['Private'])).toBe(false)
  })
  test('covers root notes unless root is excluded', () => {
    expect(check('A.md', ['Work'], [])).toBe(true)
    expect(check('A.md', [], ['/'])).toBe(false)
    expect(check('Work/A.md', [], ['/'])).toBe(true)
  })
})

describe('sortClosedProjects', () => {
  const projects = [makeClosed('C', 'Work', '2026-10-05'), makeClosed('A', 'Home', '2026-12-01'), makeClosed('B', 'Work', '2026-10-01')]
  test('by folder, then date', () => {
    expect(sortClosedProjects(projects, 'folder').map((p) => p.project.title)).toEqual(['A', 'B', 'C'])
  })
  test('by time', () => {
    expect(sortClosedProjects(projects, 'time').map((p) => p.project.title)).toEqual(['B', 'C', 'A'])
  })
})

describe('makeClosedProjectLine', () => {
  test('uses the original folder', () => {
    expect(makeClosedProjectLine(makeClosed('A', 'Work', '2026-10-05'), config)).toBe('- Work / [[A]]\t(Completed in Oct)')
  })
  test('says how long it took, if the start date is known, even if dates are not shown in project lists', () => {
    const c = { ...config, displayDates: false }
    expect(makeClosedProjectLine(makeClosed('A', 'Work', '2026-10-05', { startDate: '2026-07-01' }), c)).toBe('- Work / [[A]]\t(Completed after 3 months)')
    const cancelled = { startDate: '2026-07-01', isCompleted: false, isCancelled: true }
    expect(makeClosedProjectLine(makeClosed('A', 'Work', '2026-10-05', cancelled), c)).toBe('- ~~Work / [[A]]~~\t(Cancelled after 3 months)')
  })
  test('gives the month if closed on or before the start date', () => {
    expect(makeClosedProjectLine(makeClosed('A', '', '2026-10-05', { startDate: '2026-10-05' }), config)).toBe('- [[A]]\t(Completed in Oct)')
  })
  test('has no folder when it is not known', () => {
    expect(makeClosedProjectLine(makeClosed('A', '', '2026-10-05'), config)).toBe('- [[A]]\t(Completed in Oct)')
  })
})

describe('mightBeClosedInPeriod', () => {
  const period = getSummaryPeriods(moment('2026-12-31'))[0]
  const check = (frontmatterAttributes: any, mentions: any = []): boolean => {
    const note: any = {
      frontmatterAttributes,
      mentions,
      get paragraphs(): any {
        throw new Error('should not read paragraphs')
      },
    }
    return mightBeClosedInPeriod(note, period, projectConstructorPrefsFromReviewConfig(config))
  }
  test('uses completed and cancelled fields', () => {
    expect(check({ project: '#project', completed: '2026-10-01' })).toBe(true)
    expect(check({ project: '#project', Cancelled: '2026-12-31' })).toBe(true)
    expect(check({ project: '#project', completed: '2026-09-30' })).toBe(false)
    expect(check({ project: '#project', reviewed: '2026-12-01' })).toBe(false)
  })
  test('uses old-style mentions', () => {
    expect(check({ project: '#project @completed(2026-11-01)' })).toBe(true)
    expect(check({}, ['@review(1w)', '@cancelled(2026-11-01)'])).toBe(true)
    expect(check({}, ['@reviewed(2026-11-01)', '@completed(2025-11-01)'])).toBe(false)
  })
  test('copes with no frontmatter or mentions', () => {
    expect(check(undefined, null)).toBe(false)
  })
})

describe('fillInMissingDates', () => {
  const getDates = (frontmatterAttributes: any, mentions: Array<string>, settings: any, project: any = {}): any => {
    const note: any = { frontmatterAttributes, mentions }
    fillInMissingDates(project, note, projectConstructorPrefsFromReviewConfig({ ...config, ...settings }))
    return project
  }
  const newSettings = { startMentionStr: 'started', completedMentionStr: 'completed', cancelledMentionStr: 'cancelled' }
  test("finds 'start' or 'started' whichever is in the settings", () => {
    expect(getDates({ start: '2026-01-02' }, [], newSettings).startDate).toBe('2026-01-02')
    expect(getDates({ started: '2026-01-02' }, [], { startMentionStr: '@start' }).startDate).toBe('2026-01-02')
    expect(getDates({ project: '#project @start(2026-01-02)' }, [], newSettings).startDate).toBe('2026-01-02')
  })
  test('finds old-style mentions when the settings have no @', () => {
    const project = getDates({}, ['@started(2026-01-02)', '@cancelled(2026-03-04)'], newSettings)
    expect(project).toMatchObject({ startDate: '2026-01-02', cancelledDate: '2026-03-04', isCancelled: true, isCompleted: false })
  })
  test('keeps dates already found', () => {
    expect(getDates({ start: '2026-01-02' }, [], newSettings, { startDate: '2025-01-01' }).startDate).toBe('2025-01-01')
  })
})

describe('makeSummaryLines', () => {
  const projects = [makeClosed('A', '', '2026-02-05'), makeClosed('B', '', '2026-09-30'), makeClosed('C', '', '2026-08-01')]
  test('adds a heading for each quarter with something closed, if wanted', () => {
    expect(makeSummaryLines(sortClosedProjects(projects, 'time'), config, true)).toEqual([
      '### Closed in Q1',
      '- [[A]]\t(Completed in Feb)',
      '### Closed in Q3',
      '- [[C]]\t(Completed in Aug)',
      '- [[B]]\t(Completed in Sep)',
    ])
  })
  test('no quarter headings otherwise', () => {
    expect(makeSummaryLines(projects, config, false).some((l) => l.startsWith('#'))).toBe(false)
  })
})

describe('writeLinesUnderHeading', () => {
  /**
   * Minimal note that keeps its text, so results can be checked as a whole
   * @param {Array<string>} startLines
   * @returns {any}
   */
  function makeTextNote(startLines: Array<string>): any {
    let current: Array<string> = startLines
    const note: any = {
      get paragraphs(): Array<any> {
        return current.map((rawContent, lineIndex) => {
          const match = rawContent.match(/^(#+)\s+(.*)$/)
          return { rawContent, lineIndex, type: match ? 'title' : 'text', headingLevel: match ? match[1].length : 0, content: match ? match[2] : rawContent }
        })
      },
      removeParagraphs: (paras: Array<any>) => {
        const indexes = paras.map((p) => p.lineIndex)
        current = current.filter((_l, i) => !indexes.includes(i))
      },
      insertParagraphAfterParagraph: (content: string, para: any) => {
        current = [...current.slice(0, para.lineIndex + 1), ...content.split('\n'), ...current.slice(para.lineIndex + 1)]
      },
      addParagraphBelowHeadingTitle: (content: string, _type: string, heading: string) => {
        current = [...current, `## ${heading}`, ...content.split('\n')]
      },
      getLines: (): Array<string> => current,
    }
    return note
  }
  const byQuarter = ['### Closed in Q1', '- [[A]]', '### Closed in Q3', '- [[B]]']

  test('creates the heading, and running again changes nothing', () => {
    const note = makeTextNote(['# 2026'])
    writeLinesUnderHeading(note, byQuarter, 'Finished')
    const expected = ['# 2026', '## Finished', ...byQuarter]
    expect(note.getLines()).toEqual(expected)
    writeLinesUnderHeading(note, byQuarter, 'Finished')
    expect(note.getLines()).toEqual(expected)
  })
  test('changing order removes the quarter headings, and leaves other sections alone', () => {
    const note = makeTextNote(['## Finished', ...byQuarter, '', '## Other', '### Closed in Q1', '- [[A]]'])
    writeLinesUnderHeading(note, ['- [[B]]', '- [[A]]'], 'Finished')
    expect(note.getLines()).toEqual(['## Finished', '- [[B]]', '- [[A]]', '', '## Other', '### Closed in Q1', '- [[A]]'])
  })
  test("keeps the user's own lines, and the quarter heading they are under", () => {
    const note = makeTextNote(['## Finished', '### Closed in Q1', '- [[A]]', 'my comment', '### Closed in Q3', '- [[B]]'])
    writeLinesUnderHeading(note, byQuarter, 'Finished')
    expect(note.getLines()).toEqual(['## Finished', '### Closed in Q1', 'my comment', ...byQuarter])
  })
})

describe('summariseClosedProjects', () => {
  const now = moment()
  const today = now.format('YYYY-MM-DD')
  const mon = now.format('MMM')
  const lastYear = now.clone().subtract(1, 'year').format('YYYY-MM-DD')

  beforeEach(() => {
    // $FlowFixMe[prop-missing] jest mock
    getReviewSettings.mockResolvedValue({ ...config, usePerspectives: true, foldersToInclude: ['Elsewhere'], foldersToIgnore: ['Home', 'Work'], includedTeamspaces: ['some-id'] })
    global.DataStore.loadJSON.mockResolvedValue({ foldersToInclude: ['Home', 'Work'], foldersToIgnore: ['Secret'] })
    global.Clipboard.string = ''
    global.DataStore.projectNotes = [
      makeProjectNote('@Archive/Work/Done.md', 'Done', { project: '#project', start: lastYear, completed: today }),
      makeProjectNote('%%NotePlanCloud%%/1b91b194-4c76-4a48-8d4d-4c499d64a919/@Archive/Work v2/a847dbe4-c4cc-4ba3-aa62-35bf6baea68a', 'In Space', { project: '#project', completed: today }),
      makeProjectNote('Home/Dropped.md', 'Dropped', { project: '#project', cancelled: today }),
      makeProjectNote('@Archive/Work/Secret/Hidden.md', 'Hidden', { project: '#project', completed: today }),
      makeProjectNote('Garden/Shed.md', 'Shed', { project: '#project', completed: today }),
      makeProjectNote('Home/Older.md', 'Older', { project: '#project', completed: lastYear }),
      makeProjectNote('Home/Active.md', 'Active', { project: '#project' }),
      makeProjectNote('Home/Other.md', 'Other', { completed: today }),
    ]
  })

  test('copies this quarter\'s closed projects, including archived ones, using the folder settings and not the Perspective', async () => {
    global.CommandBar.showForm.mockResolvedValue({
      submitted: true,
      values: { period: getSummaryPeriods()[0].label, destination: 'Copy to clipboard', order: 'Folder' },
    })
    await summariseClosedProjects()
    expect(global.Clipboard.string).toBe(`## Finished Projects/Areas in ${now.format('YYYY-[Q]Q')}\n- [👥 Plugins] Work v2 / [[In Space]]\t(Completed in ${mon})\n- ~~Home / [[Dropped]]~~\t(Cancelled in ${mon})\n- Work / [[Done]]\t(Completed after a year)`)
  })

  test('writes to the current note under a heading that includes the period', async () => {
    const note: any = { filename: 'Home/Log.md', title: 'Log', type: 'Notes', paragraphs: [], addParagraphBelowHeadingTitle: jest.fn() }
    global.Editor.note = note
    global.CommandBar.showForm.mockImplementation((form: any) => ({
      submitted: true,
      values: { period: getSummaryPeriods()[2].label, destination: form.fields[1].choices[1], order: form.fields[2].choices[1] },
    }))
    await summariseClosedProjects()
    global.Editor.note = null
    expect(note.addParagraphBelowHeadingTitle.mock.calls[0][2]).toBe(`Finished Projects/Areas in ${now.format('YYYY')}`)
    expect(note.addParagraphBelowHeadingTitle.mock.calls[0][0].startsWith(`### Closed in ${now.format('[Q]Q')}\n- `)).toBe(true)
    expect(global.CommandBar.showLoading.mock.calls.some((c) => String(c[1]).endsWith("reading folder '@Archive/Work'"))).toBe(true)
  })

  test('writes nothing when the form is cancelled', async () => {
    global.CommandBar.showForm.mockResolvedValue({ submitted: false, values: {} })
    await summariseClosedProjects()
    expect(global.Clipboard.string).toBe('')
  })
})
