// @flow
/* eslint-disable no-unused-vars */
/* global jest, it, describe, test, expect, beforeAll, beforeEach */
import { CustomConsole, simpleFormatter } from '@jest/console'
import { Calendar, Clipboard, CommandBar, DataStore, Editor, NotePlan } from '@mocks/index'
import { findEndOfActivePartOfNote } from '@helpers/paragraph'
import {
  combineDuplicateHeadingLines,
  duplicateHeadingGroups,
  duplicateHeadingSummary,
  formatDuplicateHeadingBullet,
  formatDuplicateHeadingOccurrence,
  type DuplicateHeadingGroup,
  type HeadingPara,
  type NoteLine,
} from '../src/duplicateHeadings'

beforeAll(() => {
  global.Calendar = Calendar
  global.Clipboard = Clipboard
  global.CommandBar = CommandBar
  global.DataStore = DataStore
  global.Editor = Editor
  global.NotePlan = new NotePlan()
  global.console = new CustomConsole(process.stdout, process.stderr, simpleFormatter)
  DataStore.settings['_logLevel'] = 'none'
})

/**
 * A heading paragraph for the pure check.
 * @param {number} level
 * @param {string} content
 * @param {number} lineIndex
 * @returns {HeadingPara}
 */
function title(level: number, content: string, lineIndex: number): HeadingPara {
  return { type: 'title', headingLevel: level, content, lineIndex }
}

/**
 * A non-heading paragraph. It must not reset the open section.
 * @param {number} lineIndex
 * @returns {HeadingPara}
 */
function body(lineIndex: number): HeadingPara {
  return { type: 'text', headingLevel: 0, content: 'body', lineIndex }
}

/**
 * `findEndOfActivePartOfNote` only reads `paragraphs`. The fixtures are not full notes.
 * @param {any} paragraphs
 * @returns {number}
 */
function activeEnd(paragraphs: any): number {
  const note: any = { paragraphs }
  return findEndOfActivePartOfNote(note)
}

describe('duplicateHeadingGroups', () => {
  test('matches two identical H2s at the top of a note', () => {
    const groups = duplicateHeadingGroups([
      title(2, 'Tasks', 3),
      body(4),
      title(2, 'Tasks', 11),
    ])
    expect(groups).toEqual([
      { level: 2, text: 'Tasks', ancestors: [], lineIndexes: [3, 11] },
    ])
  })

  test('matches two identical H2s under the same H1', () => {
    const groups = duplicateHeadingGroups([
      title(1, 'Note', 0),
      title(2, 'Tasks', 1),
      title(2, 'Tasks', 4),
    ])
    expect(groups).toEqual([
      {
        level: 2,
        text: 'Tasks',
        ancestors: [{ level: 1, text: 'Note' }],
        lineIndexes: [1, 4],
      },
    ])
  })

  test('matches two identical H3s under the same H2', () => {
    const groups = duplicateHeadingGroups([
      title(2, 'Tasks', 0),
      title(3, 'Today', 1),
      body(2),
      title(3, 'Today', 3),
    ])
    expect(groups).toEqual([
      {
        level: 3,
        text: 'Today',
        ancestors: [{ level: 2, text: 'Tasks' }],
        lineIndexes: [1, 3],
      },
    ])
  })

  test('does not match the same H3 under two H2s with different names', () => {
    const groups = duplicateHeadingGroups([
      title(2, 'Tasks', 0),
      title(3, 'Today', 1),
      title(2, 'Notes', 2),
      title(3, 'Today', 3),
    ])
    expect(groups).toEqual([])
  })

  test('does not match the same H3 under two different H2 sections that share a name', () => {
    const groups = duplicateHeadingGroups([
      title(2, 'Tasks', 0),
      title(3, 'Today', 1),
      title(2, 'Tasks', 2),
      title(3, 'Today', 3),
    ])
    expect(groups).toEqual([
      { level: 2, text: 'Tasks', ancestors: [], lineIndexes: [0, 2] },
    ])
  })

  test('does not match the same H2 under two different H1s', () => {
    const groups = duplicateHeadingGroups([
      title(1, 'One', 0),
      title(2, 'Tasks', 1),
      title(1, 'Two', 2),
      title(2, 'Tasks', 3),
    ])
    expect(groups).toEqual([])
  })

  test('matches two identical H1s', () => {
    const groups = duplicateHeadingGroups([
      title(1, 'Note', 0),
      body(2),
      title(1, 'Note', 5),
    ])
    expect(groups).toEqual([
      { level: 1, text: 'Note', ancestors: [], lineIndexes: [0, 5] },
    ])
  })

  test('treats a case difference as a different heading', () => {
    expect(duplicateHeadingGroups([
      title(2, 'Tasks', 0),
      title(2, 'tasks', 1),
    ])).toEqual([])
  })

  test('trims heading text before comparing', () => {
    const groups = duplicateHeadingGroups([
      title(2, 'Tasks', 0),
      title(2, ' Tasks ', 2),
    ])
    expect(groups).toEqual([
      { level: 2, text: 'Tasks', ancestors: [], lineIndexes: [0, 2] },
    ])
  })

  test('skips blank headings', () => {
    expect(duplicateHeadingGroups([
      title(2, '  ', 0),
      title(2, '', 1),
      title(2, 'Tasks', 2),
    ])).toEqual([])
  })

  test('keeps every line when a heading is repeated more than twice', () => {
    const groups = duplicateHeadingGroups([
      title(2, 'Tasks', 0),
      title(2, 'Tasks', 2),
      title(2, 'Tasks', 4),
    ])
    expect(groups).toEqual([
      { level: 2, text: 'Tasks', ancestors: [], lineIndexes: [0, 2, 4] },
    ])
  })

  test('closes a deeper heading before comparing the next sibling', () => {
    const groups = duplicateHeadingGroups([
      title(2, 'Tasks', 0),
      title(3, 'Today', 1),
      title(4, 'Detail', 2),
      title(3, 'Today', 3),
    ])
    expect(groups).toEqual([
      {
        level: 3,
        text: 'Today',
        ancestors: [{ level: 2, text: 'Tasks' }],
        lineIndexes: [1, 3],
      },
    ])
  })

  test('ignores a repeated heading after ## Done', () => {
    const paras = [
      title(2, 'Tasks', 0),
      body(1),
      title(2, 'Tasks', 2),
      title(2, 'Done', 3),
      title(2, 'Tasks', 4),
    ]
    const end = activeEnd(paras)
    expect(end).toBe(2)
    expect(duplicateHeadingGroups(paras, end)).toEqual([
      { level: 2, text: 'Tasks', ancestors: [], lineIndexes: [0, 2] },
    ])
  })

  test('ignores a repeated heading after ## Cancelled when there is no Done heading', () => {
    const paras = [
      title(2, 'Tasks', 0),
      title(2, 'Cancelled', 1),
      title(2, 'Tasks', 2),
    ]
    const end = activeEnd(paras)
    expect(end).toBe(0)
    expect(duplicateHeadingGroups(paras, end)).toEqual([])
  })

  test('ignores headings after a folded Done heading', () => {
    const paras = [
      title(2, 'Tasks', 0),
      title(2, 'Done …', 1),
      title(2, 'Tasks', 2),
      title(2, 'Tasks', 3),
    ]
    const end = activeEnd(paras)
    expect(duplicateHeadingGroups(paras, end)).toEqual([])
  })
})

describe('formatDuplicateHeadingBullet', () => {
  test('starts with the level and heading text', () => {
    const group: DuplicateHeadingGroup = {
      level: 3,
      text: 'Misc',
      ancestors: [],
      lineIndexes: [107, 203],
    }
    expect(formatDuplicateHeadingBullet(group)).toBe('H3 "Misc"')
  })

  test('adds the parent path when the heading sits under another heading', () => {
    const group: DuplicateHeadingGroup = {
      level: 3,
      text: 'Today',
      ancestors: [{ level: 2, text: 'Tasks' }],
      lineIndexes: [4, 8],
    }
    expect(formatDuplicateHeadingBullet(group)).toBe('H3 "Today" under H2 "Tasks"')
  })

  test('drops a trailing folded ellipsis from the heading and its parent', () => {
    const group: DuplicateHeadingGroup = {
      level: 3,
      text: 'Misc…',
      ancestors: [{ level: 2, text: 'Tasks...' }],
      lineIndexes: [4, 8],
    }
    expect(formatDuplicateHeadingBullet(group)).toBe('H3 "Misc" under H2 "Tasks"')
  })

  test('escapes a double quote inside the heading text', () => {
    const group: DuplicateHeadingGroup = {
      level: 2,
      text: 'Say "hi"',
      ancestors: [],
      lineIndexes: [0, 1],
    }
    expect(formatDuplicateHeadingBullet(group)).toBe('H2 "Say \\"hi\\""')
  })
})

describe('formatDuplicateHeadingOccurrence', () => {
  test('puts Open and Combine here after the line number', () => {
    expect(formatDuplicateHeadingOccurrence(108, '[Open](open)', '[Combine here](combine)')).toBe(
      'Line 108: [Open](open) [Combine here](combine)',
    )
  })
})

/**
 * A full note line for the combine check.
 * @param {string} type
 * @param {number} level
 * @param {string} content
 * @param {number} lineIndex
 * @param {string} rawContent
 * @returns {NoteLine}
 */
function noteLine(type: string, level: number, content: string, lineIndex: number, rawContent: string): NoteLine {
  return { type, headingLevel: level, content, lineIndex, rawContent }
}

describe('combineDuplicateHeadingLines', () => {
  test('appends a later copy under the keeper and drops that copy\'s heading', () => {
    const lines = [
      noteLine('title', 2, 'Tasks', 0, '## Tasks'),
      noteLine('text', 2, 'buy milk', 1, 'buy milk'),
      noteLine('title', 2, 'Tasks', 2, '## Tasks'),
      noteLine('text', 2, 'buy bread', 3, 'buy bread'),
      noteLine('title', 2, 'Notes', 4, '## Notes'),
    ]
    const combined = combineDuplicateHeadingLines(lines, 0)
    expect(combined?.map((line) => line.rawContent)).toEqual([
      '## Tasks',
      'buy milk',
      'buy bread',
      '## Notes',
    ])
  })

  test('appends an earlier copy under the keeper', () => {
    const lines = [
      noteLine('title', 2, 'Tasks', 0, '## Tasks'),
      noteLine('text', 2, 'buy bread', 1, 'buy bread'),
      noteLine('title', 2, 'Tasks', 2, '## Tasks'),
      noteLine('text', 2, 'buy milk', 3, 'buy milk'),
      noteLine('title', 2, 'Notes', 4, '## Notes'),
    ]
    const combined = combineDuplicateHeadingLines(lines, 2)
    expect(combined?.map((line) => line.rawContent)).toEqual([
      '## Tasks',
      'buy milk',
      'buy bread',
      '## Notes',
    ])
  })

  test('moves nested headings that belong to the other copy', () => {
    const lines = [
      noteLine('title', 2, 'Tasks', 0, '## Tasks'),
      noteLine('title', 3, 'Misc', 1, '### Misc'),
      noteLine('text', 3, 'a', 2, 'a'),
      noteLine('title', 3, 'Misc', 3, '### Misc'),
      noteLine('text', 3, 'b', 4, 'b'),
      noteLine('title', 4, 'deep', 5, '#### deep'),
      noteLine('text', 4, 'c', 6, 'c'),
      noteLine('title', 2, 'Next', 7, '## Next'),
    ]
    const combined = combineDuplicateHeadingLines(lines, 1)
    expect(combined?.map((line) => line.rawContent)).toEqual([
      '## Tasks',
      '### Misc',
      'a',
      'b',
      '#### deep',
      'c',
      '## Next',
    ])
  })

  test('leaves a copy after ## Done in place', () => {
    const lines = [
      noteLine('title', 2, 'Tasks', 0, '## Tasks'),
      noteLine('text', 2, 'buy milk', 1, 'buy milk'),
      noteLine('title', 2, 'Tasks', 2, '## Tasks'),
      noteLine('text', 2, 'buy bread', 3, 'buy bread'),
      noteLine('title', 2, 'Done', 4, '## Done'),
      noteLine('title', 2, 'Tasks', 5, '## Tasks'),
      noteLine('text', 2, 'archived', 6, 'archived'),
    ]
    const end = activeEnd(lines)
    const combined = combineDuplicateHeadingLines(lines, 0, end)
    expect(combined?.map((line) => line.rawContent)).toEqual([
      '## Tasks',
      'buy milk',
      'buy bread',
      '## Done',
      '## Tasks',
      'archived',
    ])
  })

  test('returns null when the line is not part of a duplicate group', () => {
    const lines = [
      noteLine('title', 2, 'Tasks', 0, '## Tasks'),
      noteLine('title', 2, 'Notes', 1, '## Notes'),
    ]
    expect(combineDuplicateHeadingLines(lines, 0)).toBeNull()
  })
})

describe('duplicateHeadingSummary', () => {
  test('uses the singular when there is one heading in one note', () => {
    expect(duplicateHeadingSummary(1, 1)).toBe('1 duplicate heading in 1 note')
  })

  test('uses the plural when there are several', () => {
    expect(duplicateHeadingSummary(2, 3)).toBe('3 duplicate headings in 2 notes')
  })
})
