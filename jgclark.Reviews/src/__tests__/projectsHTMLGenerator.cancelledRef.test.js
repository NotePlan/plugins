// @flow
/* eslint-disable */
/* globals describe, expect, test, beforeAll */

import { buildProjectLineForStyle, formatFinishedProjectRef } from '../projectsHTMLGenerator'
import { formatDurationString } from '../projectClassHelpers'

beforeAll(() => {
  global.DataStore = {
    preference: (key: string): any => (key === 'ignoreChecklistsInProgress' ? false : ''),
  }
})

/**
 * @param {any} overrides
 * @returns {any}
 */
function makeFinishedProject(overrides: any = {}): any {
  return {
    title: 'Shelved launch',
    folder: 'Projects',
    filename: 'Projects/Shelved launch.md',
    isCancelled: false,
    isCompleted: false,
    isPaused: false,
    lastProgressComment: '',
    nextActionsRawContent: [],
    percentComplete: NaN,
    numTotalItems: 0,
    numCompletedItems: 0,
    numOpenItems: 0,
    allProjectTags: ['#project'],
    ...overrides,
  }
}

const listConfig: any = {
  displayDates: true,
  displayProgress: true,
  displayNextActions: false,
  showFolderName: true,
}

describe('formatFinishedProjectRef', () => {
  test('prefers "after …" duration over a finish date', () => {
    expect(formatFinishedProjectRef('after 3m', '2026-09-10', 'cancelled')).toBe('after 3m')
  })

  test('skips a relative duration such as "a day ago" and uses the finish month', () => {
    expect(formatFinishedProjectRef('a day ago', '2026-09-10', 'cancelled')).toBe('in Sep')
  })

  test('uses the short finish month when there is no start-based duration', () => {
    expect(formatFinishedProjectRef('', '2026-11-04', 'cancelled')).toBe('in Nov')
  })

  test('falls back to the short word when duration and date are missing', () => {
    expect(formatFinishedProjectRef(null, '', 'cancelled')).toBe('cancelled')
  })
})

describe('formatDurationString', () => {
  test('returns "after …" from start to finish', () => {
    expect(formatDurationString('2026-04-01', '2026-01-01')).toBe('after 3m')
  })

  test.each([
    ['2026-01-13', 'after 12d'],
    ['2026-01-14', 'after 2w'], // 13 days
    ['2026-01-18', 'after 2w'], // 17 days
    ['2026-01-19', 'after 3w'], // 18 days
    ['2026-01-25', 'after 3w'], // 24 days
    ['2026-01-26', 'after 4w'], // 25 days
    ['2026-01-27', 'after 1m'], // 26 days
    ['2026-11-01', 'after 10m'],
    ['2026-12-01', 'after 1y'], // 11 months
    ['2028-01-01', 'after 2y'],
    ['2026-01-02', 'after 1d'],
  ])('uses compact days, weeks, months and years: finish %s -> %s', (finish, expected) => {
    expect(formatDurationString(finish, '2026-01-01')).toBe(expected)
  })

  test('returns empty when there is no start date (does not use "a day ago")', () => {
    expect(formatDurationString('2026-09-10')).toBe('')
    expect(formatDurationString('2026-09-10', '')).toBe('')
  })
})

describe('buildProjectLineForStyle list lines for finished projects', () => {
  test('cancelled summary line uses "after …" duration', () => {
    const line = buildProjectLineForStyle(
      makeFinishedProject({
        isCancelled: true,
        cancelledDate: '2026-09-10',
        cancelledDuration: 'after 3m',
      }),
      listConfig,
      'list',
    )
    expect(line).toContain('(after 3m)')
    expect(line).not.toContain('a day ago')
  })

  test('cancelled summary line with no start date uses the finish month', () => {
    const line = buildProjectLineForStyle(
      makeFinishedProject({
        isCancelled: true,
        cancelledDate: '2026-11-04',
        cancelledDuration: '',
      }),
      listConfig,
      'list',
    )
    expect(line).toContain('(in Nov)')
    expect(line).not.toContain('a day ago')
  })

  test('completed summary line uses "after …" duration', () => {
    const line = buildProjectLineForStyle(
      makeFinishedProject({
        isCompleted: true,
        completedDate: '2026-09-10',
        completedDuration: 'after 3m',
      }),
      listConfig,
      'list',
    )
    expect(line).toContain('(after 3m)')
    expect(line).not.toContain('a day ago')
  })
})
