// @flow
/* globals describe, expect, test */
import { addDaysISO, daysFromToday, formatShortDate, getCompleteThenLabel, getDueStatus, getTopAfterDialogGrows, findLatestLineContent, isSkipSwipe, itemHasWeekDate, mapRenderedOffsetToRaw, parseISODateLocal } from '../taskDialogHelpers.js'

const TODAY = '2026-11-19'
const LOCALE = 'en-US'

describe('taskDialogHelpers', () => {
  describe('parseISODateLocal', () => {
    test('parses a valid ISO day as local midnight', () => {
      const d = parseISODateLocal('2026-07-15')
      expect(d?.getFullYear()).toBe(2026)
      expect(d?.getMonth()).toBe(6)
      expect(d?.getDate()).toBe(15)
    })
    test('rejects empty, malformed and impossible dates', () => {
      expect(parseISODateLocal('')).toBeNull()
      expect(parseISODateLocal(null)).toBeNull()
      expect(parseISODateLocal('none')).toBeNull()
      expect(parseISODateLocal('2026-W45')).toBeNull()
      expect(parseISODateLocal('2026-02-31')).toBeNull()
    })
  })

  describe('daysFromToday', () => {
    test('negative for past dates', () => {
      expect(daysFromToday('2026-07-15', TODAY)).toBe(-127)
    })
    test('zero for today, positive for future', () => {
      expect(daysFromToday(TODAY, TODAY)).toBe(0)
      expect(daysFromToday('2026-11-20', TODAY)).toBe(1)
    })
    test('null for invalid input', () => {
      expect(daysFromToday('(error)', TODAY)).toBeNull()
    })
  })

  describe('formatShortDate', () => {
    test('omits the year when it matches today', () => {
      expect(formatShortDate('2026-07-15', TODAY, LOCALE)).toBe('Jul 15')
    })
    test('includes the year when it differs', () => {
      expect(formatShortDate('2025-12-01', TODAY, LOCALE)).toBe('Dec 1, 2025')
    })
    test('empty string for invalid input', () => {
      expect(formatShortDate('none', TODAY, LOCALE)).toBe('')
    })
  })

  describe('getCompleteThenLabel', () => {
    test('uses the due date when known', () => {
      expect(getCompleteThenLabel('2026-07-15', TODAY, LOCALE)).toBe('Done Jul 15')
    })
    test('falls back when there is no usable date', () => {
      expect(getCompleteThenLabel('', TODAY, LOCALE)).toBe('Done then')
      expect(getCompleteThenLabel('none', TODAY, LOCALE)).toBe('Done then')
      expect(getCompleteThenLabel(undefined, TODAY, LOCALE)).toBe('Done then')
    })
  })

  describe('addDaysISO', () => {
    test('adds and subtracts across month and year boundaries', () => {
      expect(addDaysISO(TODAY, 13)).toBe('2026-12-02')
      expect(addDaysISO(TODAY, -127)).toBe('2026-07-15')
      expect(addDaysISO('2026-12-31', 1)).toBe('2027-01-01')
    })
  })

  describe('getDueStatus', () => {
    test('overdue item scheduled with >date', () => {
      expect(getDueStatus('2026-07-15', 'Resolve thing >2026-07-15', 'Master Todos.md', TODAY, LOCALE)).toEqual({ text: '127 days overdue · scheduled Jul 15', isUrgent: true })
    })
    test('singular day', () => {
      expect(getDueStatus('2026-11-18', 'x >2026-11-18', 'a.md', TODAY, LOCALE)?.text).toBe('1 day overdue · scheduled Nov 18')
    })
    test('item in a past daily calendar note (no >date)', () => {
      expect(getDueStatus('2026-10-31', 'write post', '20261031.md', TODAY, LOCALE)).toEqual({ text: '19 days overdue · scheduled Oct 31', isUrgent: true })
    })
    test('scheduled today and in future', () => {
      expect(getDueStatus(TODAY, 'x >today', 'a.md', TODAY, LOCALE)).toEqual({ text: 'Scheduled for today', isUrgent: false })
      expect(getDueStatus('2026-12-02', 'x >2026-12-02', 'a.md', TODAY, LOCALE)).toEqual({ text: 'Scheduled Dec 2', isUrgent: false })
    })
    test('week/month/quarter scheduling reports the period, not days overdue', () => {
      expect(getDueStatus('2026-11-02', 'x >2026-W45', 'a.md', TODAY, LOCALE)).toEqual({ text: 'Scheduled for 2026-W45', isUrgent: false })
      expect(getDueStatus('2026-10-01', 'x >2026-Q4', 'a.md', TODAY, LOCALE)?.text).toBe('Scheduled for 2026-Q4')
    })
    test('item living in a weekly calendar note', () => {
      expect(getDueStatus('2026-11-02', 'x', '2026-W45.md', TODAY, LOCALE)?.text).toBe('Scheduled for 2026-W45')
    })
    test('nothing to say for unscheduled regular-note items', () => {
      expect(getDueStatus('', 'x', 'Projects/a.md', TODAY, LOCALE)).toBeNull()
      expect(getDueStatus('none', 'x', 'Projects/a.md', TODAY, LOCALE)).toBeNull()
    })
    describe('deadlines (!date) win over scheduled dates', () => {
      test('future deadline: not overdue even though the start date has passed', () => {
        expect(getDueStatus('2026-11-01', 'x >2026-11-01 !>2026-12-02', 'a.md', TODAY, LOCALE, 13)).toEqual({ text: 'Due Dec 2', isUrgent: false })
      })
      test('due today is urgent', () => {
        expect(getDueStatus('', 'x !2026-11-19', 'a.md', TODAY, LOCALE, 0)).toEqual({ text: 'Due today', isUrgent: true })
      })
      test('past deadline', () => {
        expect(getDueStatus('', 'x !2026-11-16', 'a.md', TODAY, LOCALE, -3)).toEqual({ text: '3 days overdue · due Nov 16', isUrgent: true })
      })
    })
  })

  describe('itemHasWeekDate', () => {
    test('scheduled >week in a project note', () => {
      expect(itemHasWeekDate('x >2026-W45', 'a.md')).toBe(true)
    })
    test('lives in a weekly note, including a teamspace path', () => {
      expect(itemHasWeekDate('write post', '2026-W45.md')).toBe(true)
      expect(itemHasWeekDate('write post', 'Team/2026-W45.md')).toBe(true)
    })
    test('a day schedule wins over the weekly note it currently sits in', () => {
      expect(itemHasWeekDate('x >2026-12-02', '2026-W45.md')).toBe(false)
    })
    test('day, month, and quarter dates are not week dates', () => {
      expect(itemHasWeekDate('x >2026-12-02', 'a.md')).toBe(false)
      expect(itemHasWeekDate('write post', '20261202.md')).toBe(false)
      expect(itemHasWeekDate('x >today', 'a.md')).toBe(false)
      expect(itemHasWeekDate('x >2026-11', 'a.md')).toBe(false)
      expect(itemHasWeekDate('x >2026-Q4', 'a.md')).toBe(false)
      expect(itemHasWeekDate('x', '2026-11.md')).toBe(false)
    })
  })

  describe('getTopAfterDialogGrows', () => {
    test('keeps the top exactly where it is when the taller dialog still fits', () => {
      expect(getTopAfterDialogGrows(270, 430, 899, 40, 12)).toBe(270)
      expect(getTopAfterDialogGrows(40, 430, 899, 40, 12)).toBe(40)
    })
    test('moves up only as far as needed to keep the bottom in view', () => {
      // bottom would be 600 + 430 = 1030; max top is 899 - 12 - 430 = 457
      expect(getTopAfterDialogGrows(600, 430, 899, 40, 12)).toBe(457)
    })
    test('never pushes above minTop, even if the bottom still overflows', () => {
      expect(getTopAfterDialogGrows(300, 900, 899, 40, 12)).toBe(40)
    })
    test('does not pull down a dialog that already started above minTop', () => {
      expect(getTopAfterDialogGrows(0, 900, 899, 40, 12)).toBe(0)
    })
  })
  describe('isSkipSwipe', () => {
    test('a quick leftward drag skips', () => {
      expect(isSkipSwipe(-120, 10, 250)).toBe(true)
    })
    test('rightward drags never skip (that edge swipe belongs to NotePlan)', () => {
      expect(isSkipSwipe(120, 0, 250)).toBe(false)
    })
    test('ignores short drags', () => {
      expect(isSkipSwipe(-40, 0, 200)).toBe(false)
    })
    test('ignores drags that are mostly vertical (scrolling)', () => {
      expect(isSkipSwipe(-90, 60, 200)).toBe(false)
    })
    test('ignores slow drags', () => {
      expect(isSkipSwipe(-150, 0, 1200)).toBe(false)
    })
  })

  describe('mapRenderedOffsetToRaw', () => {
    const raw = 'Call [Bob](https://example.com/people/bob) about #budget ^abc123'
    const rendered = 'Call Bob about #budget '
    test('plain text before any markup maps straight across', () => {
      expect(mapRenderedOffsetToRaw(rendered, raw, 2)).toBe(2) // 'Ca|ll'
    })
    test('inside link text lands inside the [link text]', () => {
      expect(mapRenderedOffsetToRaw(rendered, raw, 7)).toBe(raw.indexOf('Bob') + 2) // 'Bo|b'
    })
    test('after a link skips over its URL', () => {
      const at = rendered.indexOf('about') + 2 // 'ab|out'
      expect(mapRenderedOffsetToRaw(rendered, raw, at)).toBe(raw.indexOf('about') + 2)
    })
    test('repeated words map to the same occurrence', () => {
      const r = 'do it, then do it again'
      const w = '!! do it, then do it again ^x1y2z3'
      expect(mapRenderedOffsetToRaw(r, w, r.lastIndexOf('do it') + 5)).toBe(w.lastIndexOf('do it') + 5)
    })
    test('start and end map to start and end', () => {
      expect(mapRenderedOffsetToRaw(rendered, raw, 0)).toBe(0)
      expect(mapRenderedOffsetToRaw('abc', 'abc ^x', 3)).toBe(3)
    })
  })

  describe('findLatestLineContent', () => {
    const sections: any = [
      { sectionCode: 'DT', sectionItems: [{ ID: '0-0', para: { filename: '20261201.md', lineIndex: 3, content: 'other' } }] },
      { sectionCode: 'O', sectionItems: [{ ID: '1-0', para: { filename: '20261201.md', lineIndex: 5, content: '! new text' } }] },
    ]
    test('finds the line by filename and line number, whatever its ID', () => {
      expect(findLatestLineContent(sections, { filename: '20261201.md', lineIndex: 5 })).toBe('! new text')
    })
    test('returns null when the line is not in the data', () => {
      expect(findLatestLineContent(sections, { filename: '20261201.md', lineIndex: 9 })).toBeNull()
      expect(findLatestLineContent(sections, { filename: 'other.md', lineIndex: 5 })).toBeNull()
    })
    test('returns null without enough to match on', () => {
      expect(findLatestLineContent(null, { filename: 'a.md', lineIndex: 1 })).toBeNull()
      expect(findLatestLineContent(sections, { filename: '20261201.md' })).toBeNull()
    })
  })
})


