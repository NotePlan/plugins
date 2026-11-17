// @flow
/* eslint-disable no-unused-vars */
/* global jest, describe, test, expect, beforeAll */
import { CustomConsole } from '@jest/console'
import { DataStore, Editor, simpleFormatter } from '@mocks/index'
import { buildDuplicateLines, describeNextPeriod, paragraphsInActivePart } from '../src/smartDuplicate'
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
      const built = buildDuplicateLines(sample(), 'open', 'New')
      const text = built.rawLines.join('\n')
      expect(text).toContain('title: New')
      expect(text).toContain('# New')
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
      )
      expect(built.rawLines).toEqual(['New', '* [ ] Finished', '+ [ ] Box', '* [ ] Stopped'])
      expect(built.needsFrontmatterTitle).toBe(true)
      expect(built.rawLines.join('\n')).not.toContain('^abc123')
    })
  })
})
