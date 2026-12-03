// @flow
/* eslint-disable no-unused-vars */
/* global jest, describe, test, expect, beforeAll */
import { CustomConsole } from '@jest/console'
import { DataStore, Editor, simpleFormatter } from '@mocks/index'
import { applyProjectFrontmatter, buildDuplicateLines, describeNextPeriod, paragraphsInActivePart } from '../src/smartDuplicate'
import type { DuplicateLine } from '../src/smartDuplicate'

beforeAll(() => {
  global.DataStore = DataStore
  global.Editor = Editor
  global.console = new CustomConsole(process.stdout, process.stderr, simpleFormatter)
  DataStore.settings['_logLevel'] = 'none'
})

function line(overrides: any): DuplicateLine {
  return {
    type: 'text',
    content: '',
    rawContent: '',
    indents: 0,
    headingLevel: 0,
    blockId: '',
    lineIndex: 0,
    ...overrides,
  }
}

describe('smartDuplicate', () => {
  describe('describeNextPeriod()', () => {
    test('advances a quarter token and replaces only that token', () => {
      const result = describeNextPeriod('Goals 2025-Q4')
      expect(result).not.toBeNull()
      if (!result) return
      expect(result.notePeriod).toBe('quarter')
      expect(result.sourcePeriodStr).toBe('2025-Q4')
      expect(result.nextPeriodStr).toBe('2026-Q1')
      expect(result.nextPeriodStartDateStr).toBe('2026-01-01')
      expect(result.nextPeriodEndDateStr).toBe('2026-03-31')
      expect(result.nextTitleOffer).toBe('Goals 2026-Q1')
      expect(result.datedSourceTitle).toBe('Goals 2025-Q4')
      expect(result.titleAlreadyHadPeriod).toBe(true)
    })

    test('a quarter token is not treated as a year', () => {
      const result = describeNextPeriod('Goals 2025-Q1')
      expect(result && result.nextPeriodStr).toBe('2025-Q2')
      expect(result && result.nextTitleOffer).toBe('Goals 2025-Q2')
    })

    test('advances a year token', () => {
      const result = describeNextPeriod('Goals 2025')
      expect(result).not.toBeNull()
      if (!result) return
      expect(result.notePeriod).toBe('year')
      expect(result.nextPeriodStr).toBe('2026')
      expect(result.nextPeriodStartDateStr).toBe('2026-01-01')
      expect(result.nextPeriodEndDateStr).toBe('2026-12-31')
      expect(result.nextTitleOffer).toBe('Goals 2026')
    })

    test('a title with no period uses the chosen source period and leaves the offer unchanged', () => {
      const result = describeNextPeriod('Goals', '2025-Q1')
      expect(result).not.toBeNull()
      if (!result) return
      expect(result.titleAlreadyHadPeriod).toBe(false)
      expect(result.datedSourceTitle).toBe('Goals (2025-Q1)')
      expect(result.nextPeriodStr).toBe('2025-Q2')
      expect(result.nextTitleOffer).toBe('Goals')
      expect(result.nextPeriodStartDateStr).toBe('2025-04-01')
      expect(result.nextPeriodEndDateStr).toBe('2025-06-30')
    })

    test('returns null when there is no period to read', () => {
      expect(describeNextPeriod('Goals')).toBeNull()
    })
  })

  describe('paragraphsInActivePart()', () => {
    test('keeps the line at the end index and drops a later archive section', () => {
      const paras = [{ lineIndex: 0 }, { lineIndex: 1 }, { lineIndex: 2 }]
      expect(paragraphsInActivePart(paras, 1).map((p) => p.lineIndex)).toEqual([0, 1])
      expect(paragraphsInActivePart(paras, -1)).toEqual([])
    })
  })

  describe('buildDuplicateLines()', () => {
    function sample(): Array<DuplicateLine> {
      return [
        line({ type: 'separator', content: '---', rawContent: '---', lineIndex: 0 }),
        line({ content: 'title: Old', rawContent: 'title: Old', lineIndex: 1 }),
        line({ content: 'triggers: every day', rawContent: 'triggers: every day', lineIndex: 2 }),
        line({ type: 'separator', content: '---', rawContent: '---', lineIndex: 3 }),
        line({ type: 'title', content: 'Old', rawContent: '# Old', headingLevel: 1, lineIndex: 4 }),
        line({ type: 'title', content: 'Tasks', rawContent: '## Tasks', headingLevel: 2, lineIndex: 5 }),
        line({ type: 'done', content: 'Finished parent', rawContent: '* [x] Finished parent', lineIndex: 6 }),
        line({ type: 'list', content: 'note under closed', rawContent: '\t- note under closed', indents: 1, lineIndex: 7 }),
        line({ type: 'open', content: 'Still open', rawContent: '\t* [ ] Still open ^abc123', indents: 1, blockId: '^abc123', lineIndex: 8 }),
        line({ type: 'done', content: 'Synced closed', rawContent: '* [x] Synced closed ^bbbbbb', blockId: '^bbbbbb', lineIndex: 9 }),
        line({ type: 'open', content: 'Under synced', rawContent: '\t* [ ] Under synced', indents: 1, lineIndex: 10 }),
        line({ type: 'title', content: 'Empty', rawContent: '## Empty', headingLevel: 2, lineIndex: 11 }),
      ]
    }

    test('only keep open items drops closed lines, including a closed line with a block ID, and keeps an open child', () => {
      const built = buildDuplicateLines(sample(), 'open', 'New', 'Goals 2025', 'quarter')
      const text = built.rawLines.join('\n')
      expect(text).toContain('title: New')
      expect(text).toContain('# New\nNote: _This has been smart duplicated from [[Goals 2025]] carrying over its notes and open items_.')
      expect(text).not.toContain('triggers:')
      expect(text).toContain('* [x] Finished parent')
      expect(text).toContain('* [ ] Still open')
      expect(text).not.toContain('^abc123')
      expect(text).not.toContain('note under closed')
      expect(text).not.toContain('Synced closed')
      expect(text).toContain('* [ ] Under synced')
      expect(text).toContain('## Empty')
      expect(text).not.toContain('Placeholder')
      expect(built.needsFrontmatterTitle).toBe(false)
    })

    test('reopen rewrites completed markers and still strips block IDs', () => {
      const built = buildDuplicateLines(
        [
          line({ type: 'title', content: 'Old', rawContent: 'Old', headingLevel: 1, lineIndex: 0 }),
          line({ type: 'done', content: 'Finished', rawContent: '* [x] Finished ^abc123', blockId: '^abc123', lineIndex: 1 }),
          line({ type: 'checklistDone', content: 'Box', rawContent: '+ [x] Box', lineIndex: 2 }),
          line({ type: 'cancelled', content: 'Stopped', rawContent: '* [-] Stopped', lineIndex: 3 }),
        ],
        'reopen',
        'New',
        'Goals 2025',
        'year',
      )
      expect(built.rawLines).toEqual([
        '---',
        'title: New',
        '---',
        'New',
        'Note: _This has been smart duplicated from [[Goals 2025]] carrying over its notes and re-opened all tasks/checklists._ You will want to check any dated items.',
        '* [ ] Finished',
        '+ [ ] Box',
        '* [ ] Stopped',
      ])
      expect(built.needsFrontmatterTitle).toBe(false)
      expect(built.rawLines.join('\n')).not.toContain('^abc123')
    })

    test('reopening removes @done and shifts scheduled dates by the note period', () => {
      const lines = [
        line({ type: 'title', content: 'Old', rawContent: '# Old', headingLevel: 1, lineIndex: 0 }),
        line({
          type: 'done',
          content: 'Call @done(2026-05-03)',
          rawContent: '* [x] Call @done(2026-05-03 10:30 AM) >2025-11-17',
          lineIndex: 1,
        }),
        line({ type: 'open', content: 'Plan', rawContent: '* [ ] Plan >2025-Q4', lineIndex: 2 }),
        line({ type: 'open', content: 'This year', rawContent: '* [ ] This year >2025', lineIndex: 3 }),
      ]
      const quarter = buildDuplicateLines(lines, 'reopen', 'New', 'Goals 2025-Q4', 'quarter')
      expect(quarter.rawLines).toContain('* [ ] Call >2026-02-17')
      expect(quarter.rawLines.join('\n')).not.toContain('@done')
      expect(quarter.rawLines).toContain('* [ ] Plan >2026-Q1')
      const year = buildDuplicateLines(lines, 'open', 'New', 'Goals 2025', 'year')
      expect(year.rawLines).toContain('* [ ] Plan >2026-Q4')
      expect(year.rawLines).toContain('* [ ] This year >2026')
    })

    test('wraps date tokens in headings under the H1 and leaves the H1 title plain', () => {
      const built = buildDuplicateLines(
        [
          line({ type: 'title', content: 'Old 2025-Q4', rawContent: '# Old 2025-Q4', headingLevel: 1, lineIndex: 0 }),
          line({
            type: 'title',
            content: 'Dates 2026-Q4 2026-W50 @2026-05 @2026',
            rawContent: '## Dates 2026-Q4 2026-W50 @2026-05 @2026',
            headingLevel: 2,
            lineIndex: 1,
          }),
          line({ type: 'title', content: 'Day @2026-05-03', rawContent: '### Day @2026-05-03', headingLevel: 3, lineIndex: 2 }),
        ],
        'open',
        'Goals 2027-Q1',
        'Old 2025-Q4',
        'quarter',
      )
      const text = built.rawLines.join('\n')
      expect(text).toContain('# Goals 2027-Q1')
      expect(text).not.toContain('# [?')
      expect(text).toContain('## Dates [? 2026-Q4 ?] [? 2026-W50 ?] [? @2026-05 ?] [? @2026 ?]')
      expect(text).toContain('### Day [? @2026-05-03 ?]')
    })

    test('prepends the source onto an existing Previous line', () => {
      const built = buildDuplicateLines(
        [
          line({ type: 'title', content: 'Area 2026', rawContent: '# Area 2026', headingLevel: 1, lineIndex: 0 }),
          line({ content: 'Previous: [[Area 2025]]', rawContent: 'Previous: [[Area 2025]]', lineIndex: 1 }),
          line({ content: 'Aim', rawContent: 'Aim', lineIndex: 2 }),
        ],
        'open',
        'Area 2027',
        'Area 2026',
        'year',
        true,
      )
      expect(built.rawLines).toContain('Previous: [[Area 2026]]・[[Area 2025]]')
      const h1 = built.rawLines.indexOf('# Area 2027')
      expect(built.rawLines[h1 + 1].startsWith('Note:')).toBe(true)
      expect(built.rawLines[h1 + 2]).toBe('Previous: [[Area 2026]]・[[Area 2025]]')
      expect(built.rawLines[h1 + 3]).toBe('Aim')
    })

    test('adds a Previous line directly under the H1 when the source has none', () => {
      const built = buildDuplicateLines(
        [
          line({ type: 'title', content: 'Area 2026', rawContent: '# Area 2026', headingLevel: 1, lineIndex: 0 }),
          line({ content: 'Aim', rawContent: 'Aim', lineIndex: 1 }),
        ],
        'open',
        'Area 2027',
        'Area 2026',
        'year',
        true,
      )
      const h1 = built.rawLines.indexOf('# Area 2027')
      expect(built.rawLines[h1 + 1].startsWith('Note:')).toBe(true)
      expect(built.rawLines[h1 + 2]).toBe('Previous: [[Area 2026]]')
      expect(built.rawLines[h1 + 3]).toBe('Aim')
    })

    test('puts the duplication note, then Previous, then Next directly under the H1', () => {
      const built = buildDuplicateLines(
        [
          line({ type: 'title', content: 'Area 2026', rawContent: '# Area 2026', headingLevel: 1, lineIndex: 0 }),
          line({ content: 'Aim', rawContent: 'Aim', lineIndex: 1 }),
          line({ content: 'Next: [[Area 2027]]', rawContent: 'Next: [[Area 2027]]', lineIndex: 2 }),
          line({ content: 'Previous: [[Area 2025]]', rawContent: 'Previous: [[Area 2025]]', lineIndex: 3 }),
        ],
        'open',
        'Area 2027',
        'Area 2026',
        'year',
        true,
      )
      const h1 = built.rawLines.indexOf('# Area 2027')
      expect(built.rawLines[h1 + 1].startsWith('Note:')).toBe(true)
      expect(built.rawLines[h1 + 2]).toBe('Previous: [[Area 2026]]・[[Area 2025]]')
      expect(built.rawLines[h1 + 3]).toBe('Next: [[Area 2027]]')
      expect(built.rawLines[h1 + 4]).toBe('Aim')
    })

    test('keeps tab indentation when reopening a nested task', () => {
      const built = buildDuplicateLines(
        [
          line({ type: 'title', content: 'Old', rawContent: '# Old', headingLevel: 1, lineIndex: 0 }),
          line({ type: 'open', content: 'Parent', rawContent: '* Parent', lineIndex: 1 }),
          line({ type: 'done', content: 'Child @done(2026-01-01)', rawContent: '\t* [x] Child @done(2026-01-01)', indents: 1, lineIndex: 2 }),
          line({ type: 'checklistDone', content: 'Nested', rawContent: '\t\t+ [x] Nested @done', indents: 2, lineIndex: 3 }),
        ],
        'reopen',
        'New',
        'Old',
        'year',
      )
      expect(built.rawLines).toContain('\t* [ ] Child')
      expect(built.rawLines).toContain('\t\t+ [ ] Nested')
    })
  })

  describe('applyProjectFrontmatter()', () => {
    test('adds a year to existing start and due, sets reviewed, and drops completed', () => {
      const result = applyProjectFrontmatter(
        [
          '---',
          'project: #project',
          'start: 2025-08-09',
          'due: 2026-01-30',
          'reviewed: 2026-02-14',
          'completed: 2026-04-26',
          'title: Yearly Planning 2027',
          '---',
          '# Yearly Planning 2027',
        ],
        '+1y',
        '2026-12-01',
      )
      expect(result).toEqual([
        '---',
        'project: #project',
        'start: 2026-08-09',
        'due: 2027-01-30',
        'reviewed: 2026-12-01',
        'title: Yearly Planning 2027',
        '---',
        '# Yearly Planning 2027',
      ])
    })

    test('adds a quarter to an existing due date', () => {
      const result = applyProjectFrontmatter(
        ['---', 'due: 2026-01-30', '---', '# Area'],
        '+1q',
        '2026-12-01',
      )
      expect(result[1]).toBe('due: 2026-04-30')
    })

    test('leaves start and due alone when the source has neither', () => {
      const result = applyProjectFrontmatter(
        ['---', 'title: Area 2027', '---', '# Area 2027'],
        '+1y',
        '2026-12-01',
      )
      expect(result).toEqual(['---', 'title: Area 2027', 'reviewed: 2026-12-01', '---', '# Area 2027'])
    })
  })
})
