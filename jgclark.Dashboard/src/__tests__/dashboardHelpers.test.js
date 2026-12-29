/* globals describe, expect, test, jest, beforeEach */
// Tests written by Cursor, directed by JGC. Last updated 2026-12-29 for v2.8.1 by @jgclark with Claude

import { CustomConsole } from '@jest/console'
import {
  applyUpdatedTaskParagraph,
  cloneDashboardSettingsBeforeSave,
  filterToOpenParagraphs,
  filterBySchedulingRules,
  filterParasByIgnoreTerms,
  filterParasByIncludedCalendarSections,
  filterParasByExcludedCalendarSections,
  isPseudoHeadingOption,
  isWinItem,
  makeDashboardParas,
  mergeSections,
  rereadParagraph,
  pickDefaultHeadingForAddTaskDialog,
  scoreHeadingPerspectiveMatch,
} from '../dashboardHelpers.js'
import { DataStore, Editor, CommandBar, NotePlan, Paragraph, Note, simpleFormatter } from '@mocks/index'
import * as timeblocks from '@helpers/timeblocks'
import * as dateTime from '@helpers/dateTime'
import { getNPWeekData } from '@helpers/NPdateTime'
import * as dev from '@helpers/dev'
import * as headings from '@helpers/headings'
import * as NPFrontMatter from '@helpers/NPFrontMatter'
import * as NPnote from '@helpers/NPnote'
import * as parentsAndChildren from '@helpers/parentsAndChildren'
import { clo, logDebug } from '@helpers/dev'

// Make DataStore and Editor available globally for the source code
global.DataStore = DataStore
global.Editor = Editor
global.CommandBar = CommandBar
global.NotePlan = NotePlan
global.console = new CustomConsole(process.stdout, process.stderr, simpleFormatter)
DataStore.settings['_logLevel'] = 'none'

// tests start here

const PLUGIN_NAME = `jgclark.Dashboard`
const FILENAME = `dashboardHelpers`

describe(`${PLUGIN_NAME}`, () => {
  describe(`${FILENAME}`, () => {
    beforeEach(() => {
      // Restore all mocks before each test
      jest.restoreAllMocks()

      // Mock logTimer and logDebug to avoid console output during tests
      jest.spyOn(dev, 'logTimer').mockImplementation(() => { })
      jest.spyOn(dev, 'logDebug').mockImplementation(() => { })
    })

    describe('mergeSections()', () => {
      test('replaces by ID when IDs match', () => {
        const existing = [{ ID: 'DT', sectionCode: 'DT', name: 'Today', sectionItems: [] }]
        const incoming = [{ ID: 'DT', sectionCode: 'DT', name: 'Today', sectionItems: [{ ID: 'DT-0' }] }]
        const merged = mergeSections(existing, incoming)
        expect(merged).toHaveLength(1)
        expect(merged[0].sectionItems).toHaveLength(1)
      })

      test('for TAG, replaces by name when ID scheme changed (TAG_0 -> TAG:#work)', () => {
        const existing = [
          { ID: 'TAG_0', sectionCode: 'TAG', name: '#work', sectionItems: [{ ID: 'old' }] },
          { ID: 'DT', sectionCode: 'DT', name: 'Today', sectionItems: [] },
        ]
        const incoming = [{ ID: 'TAG:#work', sectionCode: 'TAG', name: '#work', sectionItems: [{ ID: 'new' }] }]
        const merged = mergeSections(existing, incoming)
        expect(merged).toHaveLength(2)
        expect(merged.find((s) => s.name === '#work')?.ID).toBe('TAG:#work')
        expect(merged.find((s) => s.name === '#work')?.sectionItems[0].ID).toBe('new')
        expect(merged.find((s) => s.sectionCode === 'DT')).toBeTruthy()
      })

      test('appends TAG section when name is new', () => {
        const existing = [{ ID: 'TAG:#work', sectionCode: 'TAG', name: '#work', sectionItems: [] }]
        const incoming = [{ ID: 'TAG:@home', sectionCode: 'TAG', name: '@home', sectionItems: [] }]
        const merged = mergeSections(existing, incoming)
        expect(merged).toHaveLength(2)
        expect(merged.map((s) => s.name)).toEqual(['#work', '@home'])
      })
    })

    describe('isPseudoHeadingOption()', () => {
      test('detects top / bottom / insert-new pseudo headings', () => {
        expect(isPseudoHeadingOption('⏫ (top of note)')).toBe(true)
        expect(isPseudoHeadingOption('⏬ (bottom of note)')).toBe(true)
        expect(isPseudoHeadingOption('➕#️⃣ (first insert new heading at the start of the note)')).toBe(true)
        expect(isPseudoHeadingOption('➕#️⃣ (first insert new heading under the title)')).toBe(true)
        expect(isPseudoHeadingOption('Home')).toBe(false)
        expect(isPseudoHeadingOption('### CCC')).toBe(false)
      })
    })

    describe('scoreHeadingPerspectiveMatch()', () => {
      test('exact match scores highest', () => {
        expect(scoreHeadingPerspectiveMatch('CCC', 'CCC')).toBe(100)
        expect(scoreHeadingPerspectiveMatch('ccc', '### CCC')).toBe(100)
      })

      test('close matches score above zero', () => {
        expect(scoreHeadingPerspectiveMatch('Home', 'Home tasks')).toBe(80)
        expect(scoreHeadingPerspectiveMatch('Wider Ministry', 'Ministry')).toBe(60)
      })

      test('unrelated names score zero', () => {
        expect(scoreHeadingPerspectiveMatch('NotePlan', 'Journal')).toBe(0)
        expect(scoreHeadingPerspectiveMatch('-', 'Home')).toBe(0)
      })
    })

    describe('pickDefaultHeadingForAddTaskDialog()', () => {
      const headings = [
        '⏫ (top of note)',
        '➕#️⃣ (first insert new heading at the start of the note)',
        'Home',
        'Ministry',
        'CCC',
        'Journal for 10.9.26',
        '⏬ (bottom of note)',
      ]

      test('picks exact perspective match among real headings', () => {
        const result = pickDefaultHeadingForAddTaskDialog(headings, 'CCC')
        expect(result.heading).toBe('CCC')
        expect(result.reason).toBe('perspective-match')
        expect(result.score).toBe(100)
      })

      test('picks close match when no exact match', () => {
        const result = pickDefaultHeadingForAddTaskDialog(headings, 'Wider Ministry')
        expect(result.heading).toBe('Ministry')
        expect(result.reason).toBe('perspective-match')
        expect(result.score).toBe(60)
      })

      test('falls back to first real heading when no near match', () => {
        const result = pickDefaultHeadingForAddTaskDialog(headings, 'NotePlan')
        expect(result.heading).toBe('Home')
        expect(result.reason).toBe('first-real-heading')
        expect(result.score).toBe(0)
      })

      test('falls back to first real heading when perspective is -', () => {
        const result = pickDefaultHeadingForAddTaskDialog(headings, '-')
        expect(result.heading).toBe('Home')
        expect(result.reason).toBe('first-real-heading')
      })

      test('returns empty when only pseudo headings exist', () => {
        const result = pickDefaultHeadingForAddTaskDialog(['⏫ (top of note)', '⏬ (bottom of note)'], 'CCC')
        expect(result.heading).toBe('')
        expect(result.reason).toBe('none')
      })
    })

    describe('filterToOpenParagraphs()', () => {
      test('should return empty array when input is empty', () => {
        const result = filterToOpenParagraphs([], false, '')
        expect(result).toEqual([])
      })

      test('should filter to only open paragraphs when alsoReturnTimeblockLines is false', () => {
        // Setup
        const openPara = new Paragraph({ type: 'open', content: 'Open task' })
        const checklistPara = new Paragraph({ type: 'checklist', content: 'Checklist item' })
        const donePara = new Paragraph({ type: 'done', content: 'Done task' })
        const textPara = new Paragraph({ type: 'text', content: 'Text paragraph' })
        const paras = [openPara, checklistPara, donePara, textPara]

        const result = filterToOpenParagraphs(paras, false, '')
        expect(result).toHaveLength(2)
        expect(result).toContain(openPara)
        expect(result).toContain(checklistPara)
        expect(result).not.toContain(donePara)
        expect(result).not.toContain(textPara)
      })

      test('should exclude blank open paragraphs', () => {
        // Setup
        const openPara = new Paragraph({ type: 'open', content: 'Open task' })
        const blankOpenPara = new Paragraph({ type: 'open', content: '   ' })
        const paras = [openPara, blankOpenPara]

        const result = filterToOpenParagraphs(paras, false, '')
        expect(result).toHaveLength(1)
        expect(result).toContain(openPara)
        expect(result).not.toContain(blankOpenPara)
      })

      test('should include open paragraphs when alsoReturnTimeblockLines is true', () => {
        // Setup
        const openPara = new Paragraph({ type: 'open', content: 'Open task' })
        const checklistPara = new Paragraph({ type: 'checklist', content: 'Checklist item' })
        const donePara = new Paragraph({ type: 'done', content: 'Done task' })
        const paras = [openPara, checklistPara, donePara]

        // Mock isActiveOrFutureTimeBlockPara to return false for all
        jest.spyOn(timeblocks, 'isActiveOrFutureTimeBlockPara').mockReturnValue(false)

        const result = filterToOpenParagraphs(paras, true, '')
        expect(result).toHaveLength(2)
        expect(result).toContain(openPara)
        expect(result).toContain(checklistPara)
        expect(result).not.toContain(donePara)
      })

      test('should include active/future timeblock paragraphs when alsoReturnTimeblockLines is true', () => {
        // Setup
        const openPara = new Paragraph({ type: 'open', content: 'Open task' })
        const timeblockPara = new Paragraph({ type: 'text', content: '10:00-11:00 Meeting' })
        const donePara = new Paragraph({ type: 'done', content: 'Done task' })
        const paras = [openPara, timeblockPara, donePara]

        // Mock isActiveOrFutureTimeBlockPara to return true for timeblockPara
        jest.spyOn(timeblocks, 'isActiveOrFutureTimeBlockPara').mockImplementation((p) => {
          return p === timeblockPara && p.content.includes('10:00')
        })

        const result = filterToOpenParagraphs(paras, true, '')
        expect(result).toHaveLength(2)
        expect(result).toContain(openPara)
        expect(result).toContain(timeblockPara)
        expect(result).not.toContain(donePara)
      })

      test('should use mustContainString parameter when checking timeblocks', () => {
        // Setup
        const timeblockWithString = new Paragraph({ type: 'text', content: '10:00-11:00 Meeting @work' })
        const timeblockWithoutString = new Paragraph({ type: 'text', content: '10:00-11:00 Meeting' })
        const paras = [timeblockWithString, timeblockWithoutString]

        // Mock isActiveOrFutureTimeBlockPara to check mustContainString
        jest.spyOn(timeblocks, 'isActiveOrFutureTimeBlockPara').mockImplementation((p, mustContainString) => {
          return p.content.includes(mustContainString) && p.content.includes('10:00')
        })

        const result = filterToOpenParagraphs(paras, true, '@work')
        expect(result).toHaveLength(1)
        expect(result).toContain(timeblockWithString)
        expect(result).not.toContain(timeblockWithoutString)
      })

      test('should return paragraphs that are either open OR active timeblocks', () => {
        // Setup
        const openPara = new Paragraph({ type: 'open', content: 'Open task' })
        const timeblockPara = new Paragraph({ type: 'text', content: '10:00-11:00 Meeting @work' })
        const donePara = new Paragraph({ type: 'done', content: 'Done task' })
        const paras = [openPara, timeblockPara, donePara]

        // Mock isActiveOrFutureTimeBlockPara
        jest.spyOn(timeblocks, 'isActiveOrFutureTimeBlockPara').mockImplementation((p, mustContainString) => {
          return p === timeblockPara && p.content.includes(mustContainString)
        })

        const result = filterToOpenParagraphs(paras, true, '@work')
        expect(result).toHaveLength(2)
        expect(result).toContain(openPara)
        expect(result).toContain(timeblockPara)
        expect(result).not.toContain(donePara)
      })

      test('should handle mixed paragraph types correctly', () => {
        // Setup
        const openPara = new Paragraph({ type: 'open', content: 'Open task' })
        const checklistPara = new Paragraph({ type: 'checklist', content: 'Checklist item' })
        const scheduledPara = new Paragraph({ type: 'scheduled', content: 'Scheduled task' })
        const donePara = new Paragraph({ type: 'done', content: 'Done task' })
        const cancelledPara = new Paragraph({ type: 'cancelled', content: 'Cancelled task' })
        const textPara = new Paragraph({ type: 'text', content: 'Text paragraph' })
        const paras = [openPara, checklistPara, scheduledPara, donePara, cancelledPara, textPara]

        // Mock isActiveOrFutureTimeBlockPara to return false for all
        jest.spyOn(timeblocks, 'isActiveOrFutureTimeBlockPara').mockReturnValue(false)

        const result = filterToOpenParagraphs(paras, false, '')
        expect(result).toHaveLength(2)
        expect(result).toContain(openPara)
        expect(result).toContain(checklistPara)
        expect(result).not.toContain(scheduledPara)
        expect(result).not.toContain(donePara)
        expect(result).not.toContain(cancelledPara)
        expect(result).not.toContain(textPara)
      })

      test('should preserve order of filtered paragraphs', () => {
        // Setup
        const para1 = new Paragraph({ type: 'open', content: 'First task' })
        const para2 = new Paragraph({ type: 'done', content: 'Done task' })
        const para3 = new Paragraph({ type: 'checklist', content: 'Checklist item' })
        const para4 = new Paragraph({ type: 'text', content: 'Text paragraph' })
        const para5 = new Paragraph({ type: 'open', content: 'Second task' })
        const paras = [para1, para2, para3, para4, para5]

        const result = filterToOpenParagraphs(paras, false, '')
        expect(result).toHaveLength(3)
        expect(result[0]).toBe(para1)
        expect(result[1]).toBe(para3)
        expect(result[2]).toBe(para5)
      })
    })

    describe('filterBySchedulingRules()', () => {
      test('should return empty array when input is empty', () => {
        jest.spyOn(dateTime, 'getTodaysDateHyphenated').mockReturnValue('2025-01-25')
        jest.spyOn(dateTime, 'includesScheduledFutureDate').mockReturnValue(false)

        const result = filterBySchedulingRules([], '2025-01-25', '2025-01-25')
        expect(result).toEqual([])
      })

      test('should keep open paragraphs without scheduled dates', () => {
        // Setup
        const today = '2025-01-25'
        const openPara = new Paragraph({ type: 'open', content: 'Open task without date' })
        const checklistPara = new Paragraph({ type: 'checklist', content: 'Checklist item' })
        const paras = [openPara, checklistPara]

        jest.spyOn(dateTime, 'getTodaysDateHyphenated').mockReturnValue(today)
        jest.spyOn(dateTime, 'includesScheduledFutureDate').mockReturnValue(false)

        const result = filterBySchedulingRules(paras, today, today)
        expect(result).toHaveLength(2)
        expect(result).toContain(openPara)
        expect(result).toContain(checklistPara)
      })

      test('should keep paragraphs scheduled for the note date', () => {
        // Setup
        const noteDate = '2025-01-25'
        const today = '2025-01-25'
        const scheduledPara = new Paragraph({ type: 'open', content: 'Task scheduled >2025-01-25' })
        const unscheduledPara = new Paragraph({ type: 'open', content: 'Task without date' })
        const paras = [scheduledPara, unscheduledPara]

        jest.spyOn(dateTime, 'getTodaysDateHyphenated').mockReturnValue(today)
        jest.spyOn(dateTime, 'includesScheduledFutureDate').mockReturnValue(false)

        const result = filterBySchedulingRules(paras, noteDate, today)
        expect(result).toHaveLength(2)
        expect(result).toContain(scheduledPara)
        expect(result).toContain(unscheduledPara)
      })

      test('should keep paragraphs with >today when note date is today', () => {
        // Setup
        const today = '2025-01-25'
        const todayPara = new Paragraph({ type: 'open', content: 'Task scheduled >today' })
        const otherPara = new Paragraph({ type: 'open', content: 'Task without date' })
        const paras = [todayPara, otherPara]

        jest.spyOn(dateTime, 'getTodaysDateHyphenated').mockReturnValue(today)
        jest.spyOn(dateTime, 'includesScheduledFutureDate').mockReturnValue(false)

        const result = filterBySchedulingRules(paras, today, today)
        expect(result).toHaveLength(2)
        expect(result).toContain(todayPara)
        expect(result).toContain(otherPara)
      })

      // JGC has not verified the logic of this one
      test('should keep >today and >YYYY-MM-DD when NPCalendarFilenameStr is unhyphenated YYYYMMDD for today', () => {
        const today = '2025-01-25'
        const todayPara = new Paragraph({ type: 'open', content: 'Task scheduled >today' })
        const isoPara = new Paragraph({ type: 'open', content: 'Task scheduled >2025-01-25' })
        const paras = [todayPara, isoPara]

        jest.spyOn(dateTime, 'getTodaysDateHyphenated').mockReturnValue(today)
        jest.spyOn(dateTime, 'includesScheduledFutureDate').mockReturnValue(false)

        const result = filterBySchedulingRules(paras, '20250125', today)
        expect(result).toHaveLength(2)
        expect(result).toContain(todayPara)
        expect(result).toContain(isoPara)
      })

      test('should not keep paragraphs with >today when note date is not today', () => {
        // Setup
        const today = '2025-01-25'
        const noteDate = '2025-01-24'
        const todayPara = new Paragraph({ type: 'open', content: 'Task scheduled >today' })
        const unscheduledPara = new Paragraph({ type: 'open', content: 'Task without date' })
        const paras = [todayPara, unscheduledPara]

        jest.spyOn(dateTime, 'getTodaysDateHyphenated').mockReturnValue(today)
        jest.spyOn(dateTime, 'includesScheduledFutureDate').mockReturnValue(false)

        const result = filterBySchedulingRules(paras, noteDate, today)
        expect(result).toHaveLength(1)
        expect(result).toContain(unscheduledPara)
        expect(result).not.toContain(todayPara)
      })

      // JGC has not verified the logic of this one
      test('should not keep >today when NPCalendarFilenameStr is unhyphenated YYYYMMDD for a non-today note', () => {
        const today = '2025-01-25'
        const todayPara = new Paragraph({ type: 'open', content: 'Task scheduled >today' })
        const unscheduledPara = new Paragraph({ type: 'open', content: 'Task without date' })
        const paras = [todayPara, unscheduledPara]

        jest.spyOn(dateTime, 'getTodaysDateHyphenated').mockReturnValue(today)
        jest.spyOn(dateTime, 'includesScheduledFutureDate').mockReturnValue(false)

        const result = filterBySchedulingRules(paras, '20250124', today)
        expect(result).toHaveLength(1)
        expect(result).toContain(unscheduledPara)
        expect(result).not.toContain(todayPara)
      })

      test('should filter out future scheduled paragraphs', () => {
        // Setup
        const today = '2025-01-25'
        const noteDate = '2025-01-25'
        const futurePara = new Paragraph({ type: 'open', content: 'Task scheduled >2025-01-26' })
        const todayPara = new Paragraph({ type: 'open', content: 'Task scheduled >2025-01-25' })
        const unscheduledPara = new Paragraph({ type: 'open', content: 'Task without date' })
        const paras = [futurePara, todayPara, unscheduledPara]

        jest.spyOn(dateTime, 'getTodaysDateHyphenated').mockReturnValue(today)
        jest.spyOn(dateTime, 'includesScheduledFutureDate').mockImplementation((content, _latestDate) => {
          return content.includes('>2025-01-26')
        })

        const result = filterBySchedulingRules(paras, noteDate, today)
        expect(result).toHaveLength(2)
        expect(result).toContain(todayPara)
        expect(result).toContain(unscheduledPara)
        expect(result).not.toContain(futurePara)
      })

      test('should filter out scheduled paragraphs that are not open', () => {
        // Setup
        const today = '2025-01-25'
        // Note: Paragraphs scheduled for the note date will pass the first filter even if not open
        // But paragraphs that are not open and not scheduled for the note date should be filtered out
        const scheduledPara = new Paragraph({ type: 'scheduled', content: 'Scheduled task >2025-01-26' }) // Different date
        const donePara = new Paragraph({ type: 'done', content: 'Done task >2025-01-26' }) // Different date
        const openPara = new Paragraph({ type: 'open', content: 'Open task' })
        const paras = [scheduledPara, donePara, openPara]

        jest.spyOn(dateTime, 'getTodaysDateHyphenated').mockReturnValue(today)
        jest.spyOn(dateTime, 'includesScheduledFutureDate').mockReturnValue(false)

        const result = filterBySchedulingRules(paras, today, today)
        expect(result).toHaveLength(1)
        expect(result).toContain(openPara)
        expect(result).not.toContain(scheduledPara)
        expect(result).not.toContain(donePara)
      })

      test('should handle mixed scenarios correctly', () => {
        // Setup
        const today = '2025-01-25'
        const noteDate = '2025-01-25'
        const openUnscheduled = new Paragraph({ type: 'open', content: 'Open task' })
        const openToday = new Paragraph({ type: 'open', content: 'Task >today' })
        const openNoteDate = new Paragraph({ type: 'open', content: 'Task >2025-01-25' })
        const openFuture = new Paragraph({ type: 'open', content: 'Task >2025-01-26' })
        // Note: scheduledPara has the note date in content, so it will pass the first filter
        // even though it's not open, because the function keeps paragraphs scheduled for the note date
        const scheduledPara = new Paragraph({ type: 'scheduled', content: 'Scheduled >2025-01-25' })
        const paras = [openUnscheduled, openToday, openNoteDate, openFuture, scheduledPara]

        jest.spyOn(dateTime, 'getTodaysDateHyphenated').mockReturnValue(today)
        jest.spyOn(dateTime, 'includesScheduledFutureDate').mockImplementation((content, _latestDate) => {
          return content.includes('>2025-01-26')
        })

        const result = filterBySchedulingRules(paras, noteDate, today)
        // scheduledPara will be kept because it has the note date in content
        expect(result).toHaveLength(4)
        expect(result).toContain(openUnscheduled)
        expect(result).toContain(openToday)
        expect(result).toContain(openNoteDate)
        expect(result).toContain(scheduledPara)
        expect(result).not.toContain(openFuture)
      })

      test('should use latestDate parameter for future date filtering', () => {
        // Setup
        const today = '2025-01-25'
        const noteDate = '2025-01-24'
        const latestDate = '2025-01-24' // Use note date as latest
        const futurePara = new Paragraph({ type: 'open', content: 'Task >2025-01-25' })
        const unscheduledPara = new Paragraph({ type: 'open', content: 'Task without date' })
        const paras = [futurePara, unscheduledPara]

        jest.spyOn(dateTime, 'getTodaysDateHyphenated').mockReturnValue(today)
        jest.spyOn(dateTime, 'includesScheduledFutureDate').mockImplementation((content, _latestDateParam) => {
          // Should use latestDate parameter (2025-01-24), so >2025-01-25 is future
          return content.includes('>2025-01-25')
        })

        const result = filterBySchedulingRules(paras, noteDate, latestDate)
        expect(result).toHaveLength(1)
        expect(result).toContain(unscheduledPara)
        expect(result).not.toContain(futurePara)
      })

      test('should preserve order of filtered paragraphs', () => {
        // Setup
        const today = '2025-01-25'
        const para1 = new Paragraph({ type: 'open', content: 'First task' })
        const para2 = new Paragraph({ type: 'scheduled', content: 'Scheduled task' })
        const para3 = new Paragraph({ type: 'open', content: 'Second task >2025-01-25' })
        const para4 = new Paragraph({ type: 'done', content: 'Done task' })
        const para5 = new Paragraph({ type: 'open', content: 'Third task' })
        const paras = [para1, para2, para3, para4, para5]

        jest.spyOn(dateTime, 'getTodaysDateHyphenated').mockReturnValue(today)
        jest.spyOn(dateTime, 'includesScheduledFutureDate').mockReturnValue(false)

        const result = filterBySchedulingRules(paras, today, today)
        expect(result).toHaveLength(3)
        expect(result[0]).toBe(para1)
        expect(result[1]).toBe(para3)
        expect(result[2]).toBe(para5)
      })

      test('should keep a start-week to due-week span in the current weekly note', () => {
        if (typeof global.Calendar === 'undefined' || typeof global.Calendar.weekNumber !== 'function') global.Calendar = {}
        const thisWeek = dateTime.getNPWeekStr(new Date())
        const startWeek = getNPWeekData(new Date(), -1, 'week')
        const dueWeek = getNPWeekData(new Date(), 1, 'week')
        expect(startWeek).not.toBeNull()
        expect(dueWeek).not.toBeNull()
        const spanPara = new Paragraph({ type: 'open', content: `Task >${startWeek.weekString} !>${dueWeek.weekString}` })
        const futureOnly = new Paragraph({ type: 'open', content: `Later >${dueWeek.weekString} !>${dueWeek.weekString}` })

        const result = filterBySchedulingRules([spanPara, futureOnly], thisWeek, dateTime.getTodaysDateHyphenated())
        expect(result).toContain(spanPara)
        expect(result).not.toContain(futureOnly)
      })
    })

    describe('filterParasByIgnoreTerms()', () => {
      test('should return all paragraphs when ignoreItemsWithTerms is not set', () => {
        // Setup
        const para1 = new Paragraph({ type: 'open', content: 'Task with @work' })
        const para2 = new Paragraph({ type: 'open', content: 'Task with #project' })
        const paras = [para1, para2]
        const dashboardSettings = {}
        const startTime = new Date()
        const functionName = 'testFunction'

        const result = filterParasByIgnoreTerms(paras, dashboardSettings, startTime, functionName)
        expect(result).toHaveLength(2)
        expect(result).toContain(para1)
        expect(result).toContain(para2)
      })

      test('should return all paragraphs when ignoreItemsWithTerms is empty string', () => {
        // Setup
        const para1 = new Paragraph({ type: 'open', content: 'Task with @work' })
        const para2 = new Paragraph({ type: 'open', content: 'Task with #project' })
        const paras = [para1, para2]
        const dashboardSettings = { ignoreItemsWithTerms: '' }
        const startTime = new Date()
        const functionName = 'testFunction'

        const result = filterParasByIgnoreTerms(paras, dashboardSettings, startTime, functionName)
        expect(result).toHaveLength(2)
        expect(result).toContain(para1)
        expect(result).toContain(para2)
      })

      test('should filter out paragraphs containing ignore term (case-insensitive)', () => {
        // Setup
        const para1 = new Paragraph({ type: 'open', content: 'Task with @work' })
        const para2 = new Paragraph({ type: 'open', content: 'Task with @HOME' })
        const para3 = new Paragraph({ type: 'open', content: 'Task without ignore term' })
        const paras = [para1, para2, para3]
        const dashboardSettings = { ignoreItemsWithTerms: '@work' }
        const startTime = new Date()
        const functionName = 'testFunction'

        const result = filterParasByIgnoreTerms(paras, dashboardSettings, startTime, functionName)
        expect(result).toHaveLength(2)
        expect(result).toContain(para2)
        expect(result).toContain(para3)
        expect(result).not.toContain(para1)
      })

      test('should filter out paragraphs containing any of multiple ignore terms', () => {
        // Setup
        const para1 = new Paragraph({ type: 'open', content: 'Task with @work' })
        const para2 = new Paragraph({ type: 'open', content: 'Task with #project' })
        const para3 = new Paragraph({ type: 'open', content: 'Task with @home' })
        const para4 = new Paragraph({ type: 'open', content: 'Task without ignore terms' })
        const paras = [para1, para2, para3, para4]
        const dashboardSettings = { ignoreItemsWithTerms: '@work,#project' }
        const startTime = new Date()
        const functionName = 'testFunction'

        const result = filterParasByIgnoreTerms(paras, dashboardSettings, startTime, functionName)
        expect(result).toHaveLength(2)
        expect(result).toContain(para3)
        expect(result).toContain(para4)
        expect(result).not.toContain(para1)
        expect(result).not.toContain(para2)
      })

      test('should handle case-insensitive matching', () => {
        // Setup
        const para1 = new Paragraph({ type: 'open', content: 'Task with @WORK' })
        const para2 = new Paragraph({ type: 'open', content: 'Task with @Work' })
        const para3 = new Paragraph({ type: 'open', content: 'Task with @work' })
        const para4 = new Paragraph({ type: 'open', content: 'Task without term' })
        const paras = [para1, para2, para3, para4]
        const dashboardSettings = { ignoreItemsWithTerms: '@work' }
        const startTime = new Date()
        const functionName = 'testFunction'

        const result = filterParasByIgnoreTerms(paras, dashboardSettings, startTime, functionName)
        expect(result).toHaveLength(1)
        expect(result).toContain(para4)
        expect(result).not.toContain(para1)
        expect(result).not.toContain(para2)
        expect(result).not.toContain(para3)
      })

      test('should filter out paragraphs with partial matches', () => {
        // Setup
        const para1 = new Paragraph({ type: 'open', content: 'Task with @workmeeting' })
        const para2 = new Paragraph({ type: 'open', content: 'Task with my@work tag' })
        const para3 = new Paragraph({ type: 'open', content: 'Task without term' })
        const paras = [para1, para2, para3]
        const dashboardSettings = { ignoreItemsWithTerms: '@work' }
        const startTime = new Date()
        const functionName = 'testFunction'

        const result = filterParasByIgnoreTerms(paras, dashboardSettings, startTime, functionName)
        expect(result).toHaveLength(1)
        expect(result).toContain(para3)
        expect(result).not.toContain(para1)
        expect(result).not.toContain(para2)
      })

      test('should handle hashtags and mentions', () => {
        // Setup
        const para1 = new Paragraph({ type: 'open', content: 'Task with #project tag' })
        const para2 = new Paragraph({ type: 'open', content: 'Task with @john mention' })
        const para3 = new Paragraph({ type: 'open', content: 'Task without special terms' })
        const paras = [para1, para2, para3]
        const dashboardSettings = { ignoreItemsWithTerms: '#project,@john' }
        const startTime = new Date()
        const functionName = 'testFunction'

        const result = filterParasByIgnoreTerms(paras, dashboardSettings, startTime, functionName)
        expect(result).toHaveLength(1)
        expect(result).toContain(para3)
        expect(result).not.toContain(para1)
        expect(result).not.toContain(para2)
      })

      test('should preserve order of filtered paragraphs', () => {
        // Setup
        const para1 = new Paragraph({ type: 'open', content: 'First task' })
        const para2 = new Paragraph({ type: 'open', content: 'Task with @work' })
        const para3 = new Paragraph({ type: 'open', content: 'Third task' })
        const para4 = new Paragraph({ type: 'open', content: 'Task with @work again' })
        const para5 = new Paragraph({ type: 'open', content: 'Fifth task' })
        const paras = [para1, para2, para3, para4, para5]
        const dashboardSettings = { ignoreItemsWithTerms: '@work' }
        const startTime = new Date()
        const functionName = 'testFunction'

        const result = filterParasByIgnoreTerms(paras, dashboardSettings, startTime, functionName)
        expect(result).toHaveLength(3)
        expect(result[0]).toBe(para1)
        expect(result[1]).toBe(para3)
        expect(result[2]).toBe(para5)
      })

      test('should handle empty paragraphs array', () => {
        // Setup
        const paras = []
        const dashboardSettings = { ignoreItemsWithTerms: '@work' }
        const startTime = new Date()
        const functionName = 'testFunction'

        const result = filterParasByIgnoreTerms(paras, dashboardSettings, startTime, functionName)
        expect(result).toEqual([])
      })

      test('should handle whitespace in ignore terms', () => {
        // Setup
        const para1 = new Paragraph({ type: 'open', content: 'Task with @work' })
        const para2 = new Paragraph({ type: 'open', content: 'Task without term' })
        const paras = [para1, para2]
        const dashboardSettings = { ignoreItemsWithTerms: ' @work , #project ' }
        const startTime = new Date()
        const functionName = 'testFunction'

        const result = filterParasByIgnoreTerms(paras, dashboardSettings, startTime, functionName)
        expect(result).toHaveLength(1)
        expect(result).toContain(para2)
        expect(result).not.toContain(para1)
      })
    })

    describe('filterParasByIncludedCalendarSections()', () => {
      test('should return all paragraphs when includedCalendarSections is not set', () => {
        // Setup
        const calendarNote = new Note({ filename: '2025-01-25.md', type: 'Calendar' })
        const para1 = new Paragraph({ type: 'open', content: 'Task 1', note: calendarNote })
        const para2 = new Paragraph({ type: 'open', content: 'Task 2', note: calendarNote })
        const paras = [para1, para2]
        const dashboardSettings = {}
        const startTime = new Date()
        const functionName = 'testFunction'

        const result = filterParasByIncludedCalendarSections(paras, dashboardSettings, startTime, functionName)
        expect(result).toHaveLength(2)
        expect(result).toContain(para1)
        expect(result).toContain(para2)
      })

      test('should return all paragraphs when includedCalendarSections is empty string', () => {
        // Setup
        const calendarNote = new Note({ filename: '2025-01-25.md', type: 'Calendar' })
        const para1 = new Paragraph({ type: 'open', content: 'Task 1', note: calendarNote })
        const para2 = new Paragraph({ type: 'open', content: 'Task 2', note: calendarNote })
        const paras = [para1, para2]
        const dashboardSettings = { includedCalendarSections: '' }
        const startTime = new Date()
        const functionName = 'testFunction'

        const result = filterParasByIncludedCalendarSections(paras, dashboardSettings, startTime, functionName)
        expect(result).toHaveLength(2)
        expect(result).toContain(para1)
        expect(result).toContain(para2)
      })

      test('should keep paragraphs from included calendar sections', () => {
        // Setup
        const calendarNote = new Note({ filename: '2025-01-25.md', type: 'Calendar' })
        const para1 = new Paragraph({ type: 'open', content: 'Task 1', note: calendarNote })
        const para2 = new Paragraph({ type: 'open', content: 'Task 2', note: calendarNote })
        const paras = [para1, para2]
        const dashboardSettings = { includedCalendarSections: 'Work,Personal' }
        const startTime = new Date()
        const functionName = 'testFunction'

        // Mock getHeadingHierarchyForThisPara to return headings
        jest.spyOn(headings, 'getHeadingHierarchyForThisPara').mockImplementation((p) => {
          if (p === para1) return ['Work']
          if (p === para2) return ['Personal']
          return []
        })

        const result = filterParasByIncludedCalendarSections(paras, dashboardSettings, startTime, functionName)
        expect(result).toHaveLength(2)
        expect(result).toContain(para1)
        expect(result).toContain(para2)
      })

      test('should filter out paragraphs not from included calendar sections', () => {
        // Setup
        const calendarNote = new Note({ filename: '2025-01-25.md', type: 'Calendar' })
        const para1 = new Paragraph({ type: 'open', content: 'Task 1', note: calendarNote })
        const para2 = new Paragraph({ type: 'open', content: 'Task 2', note: calendarNote })
        const para3 = new Paragraph({ type: 'open', content: 'Task 3', note: calendarNote })
        const paras = [para1, para2, para3]
        const dashboardSettings = { includedCalendarSections: 'Work' }
        const startTime = new Date()
        const functionName = 'testFunction'

        // Mock getHeadingHierarchyForThisPara to return headings
        jest.spyOn(headings, 'getHeadingHierarchyForThisPara').mockImplementation((p) => {
          if (p === para1) return ['Work']
          if (p === para2) return ['Personal']
          if (p === para3) return ['Other']
          return []
        })

        const result = filterParasByIncludedCalendarSections(paras, dashboardSettings, startTime, functionName)
        expect(result).toHaveLength(1)
        expect(result).toContain(para1)
        expect(result).not.toContain(para2)
        expect(result).not.toContain(para3)
      })

      test('should keep paragraphs if any heading matches included sections', () => {
        // Setup
        const calendarNote = new Note({ filename: '2025-01-25.md', type: 'Calendar' })
        const para1 = new Paragraph({ type: 'open', content: 'Task 1', note: calendarNote })
        const paras = [para1]
        const dashboardSettings = { includedCalendarSections: 'Work,Personal' }
        const startTime = new Date()
        const functionName = 'testFunction'

        // Mock getHeadingHierarchyForThisPara to return multiple headings
        jest.spyOn(headings, 'getHeadingHierarchyForThisPara').mockImplementation((p) => {
          if (p === para1) return ['Work', 'Project A']
          return []
        })

        const result = filterParasByIncludedCalendarSections(paras, dashboardSettings, startTime, functionName)
        expect(result).toHaveLength(1)
        expect(result).toContain(para1)
      })

      test('should keep paragraphs when calendar heading is a dated extension of included section name', () => {
        const calendarNote = new Note({ filename: '2025-01-25.md', type: 'Calendar' })
        const para1 = new Paragraph({ type: 'open', content: 'Task 1', note: calendarNote })
        const paras = [para1]
        const dashboardSettings = { includedCalendarSections: 'Wins' }
        const startTime = new Date()
        const functionName = 'testFunction'

        jest.spyOn(headings, 'getHeadingHierarchyForThisPara').mockImplementation((p) => {
          if (p === para1) return ['Wins for 2025-01-25']
          return []
        })

        const result = filterParasByIncludedCalendarSections(paras, dashboardSettings, startTime, functionName)
        expect(result).toHaveLength(1)
        expect(result).toContain(para1)
      })

      test('should match included calendar section prefix case-insensitively', () => {
        const calendarNote = new Note({ filename: '2025-01-25.md', type: 'Calendar' })
        const para1 = new Paragraph({ type: 'open', content: 'Task 1', note: calendarNote })
        const paras = [para1]
        const dashboardSettings = { includedCalendarSections: 'HOME' }
        const startTime = new Date()
        const functionName = 'testFunction'

        jest.spyOn(headings, 'getHeadingHierarchyForThisPara').mockImplementation((p) => {
          if (p === para1) return ['home']
          return []
        })

        const result = filterParasByIncludedCalendarSections(paras, dashboardSettings, startTime, functionName)
        expect(result).toHaveLength(1)
        expect(result).toContain(para1)
      })

      test('should not match when configured value is not a heading prefix', () => {
        const calendarNote = new Note({ filename: '2025-01-25.md', type: 'Calendar' })
        const para1 = new Paragraph({ type: 'open', content: 'Task 1', note: calendarNote })
        const paras = [para1]
        const dashboardSettings = { includedCalendarSections: 'Home' }
        const startTime = new Date()
        const functionName = 'testFunction'

        jest.spyOn(headings, 'getHeadingHierarchyForThisPara').mockImplementation((p) => {
          if (p === para1) return ['The Home Areas']
          return []
        })

        const result = filterParasByIncludedCalendarSections(paras, dashboardSettings, startTime, functionName)
        expect(result).toHaveLength(0)
      })

      test('should keep non-calendar note paragraphs regardless of settings', () => {
        // Setup
        const projectNote = new Note({ filename: 'project.md', type: 'Notes' })
        const calendarNote = new Note({ filename: '2025-01-25.md', type: 'Calendar' })
        const para1 = new Paragraph({ type: 'open', content: 'Project task', note: projectNote })
        const para2 = new Paragraph({ type: 'open', content: 'Calendar task', note: calendarNote })
        const paras = [para1, para2]
        const dashboardSettings = { includedCalendarSections: 'Work' }
        const startTime = new Date()
        const functionName = 'testFunction'

        // Mock getHeadingHierarchyForThisPara
        jest.spyOn(headings, 'getHeadingHierarchyForThisPara').mockImplementation((p) => {
          if (p === para2) return ['Personal']
          return []
        })

        const result = filterParasByIncludedCalendarSections(paras, dashboardSettings, startTime, functionName)
        // para1 should be kept (non-calendar), para2 should be filtered out (calendar, not in included sections)
        expect(result).toHaveLength(1)
        expect(result).toContain(para1)
        expect(result).not.toContain(para2)
      })

      test('should handle paragraphs with no headings', () => {
        // Setup
        const calendarNote = new Note({ filename: '2025-01-25.md', type: 'Calendar' })
        const para1 = new Paragraph({ type: 'open', content: 'Task 1', note: calendarNote })
        const paras = [para1]
        const dashboardSettings = { includedCalendarSections: 'Work' }
        const startTime = new Date()
        const functionName = 'testFunction'

        // Mock getHeadingHierarchyForThisPara to return empty array
        jest.spyOn(headings, 'getHeadingHierarchyForThisPara').mockReturnValue([])

        const result = filterParasByIncludedCalendarSections(paras, dashboardSettings, startTime, functionName)
        expect(result).toHaveLength(0)
      })

      test('should preserve order of filtered paragraphs', () => {
        // Setup
        const calendarNote = new Note({ filename: '2025-01-25.md', type: 'Calendar' })
        const para1 = new Paragraph({ type: 'open', content: 'Task 1', note: calendarNote })
        const para2 = new Paragraph({ type: 'open', content: 'Task 2', note: calendarNote })
        const para3 = new Paragraph({ type: 'open', content: 'Task 3', note: calendarNote })
        const paras = [para1, para2, para3]
        const dashboardSettings = { includedCalendarSections: 'Work' }
        const startTime = new Date()
        const functionName = 'testFunction'

        // Mock getHeadingHierarchyForThisPara
        jest.spyOn(headings, 'getHeadingHierarchyForThisPara').mockImplementation((p) => {
          if (p === para1) return ['Work']
          if (p === para2) return ['Personal']
          if (p === para3) return ['Work']
          return []
        })

        const result = filterParasByIncludedCalendarSections(paras, dashboardSettings, startTime, functionName)
        expect(result).toHaveLength(2)
        expect(result[0]).toBe(para1)
        expect(result[1]).toBe(para3)
      })

      test('should keep calendar paragraphs when content contains the term even if heading does not match', () => {
        const calendarNote = new Note({ filename: '2025-01-25.md', type: 'Calendar' })
        const para1 = new Paragraph({ type: 'open', content: 'Call client #acme', note: calendarNote })
        const para2 = new Paragraph({ type: 'open', content: 'Personal errand', note: calendarNote })
        const paras = [para1, para2]
        const dashboardSettings = { includedCalendarSections: 'acme' }
        const startTime = new Date()
        const functionName = 'testFunction'

        jest.spyOn(headings, 'getHeadingHierarchyForThisPara').mockReturnValue(['Inbox'])

        const result = filterParasByIncludedCalendarSections(paras, dashboardSettings, startTime, functionName)
        expect(result).toHaveLength(1)
        expect(result).toContain(para1)
        expect(result).not.toContain(para2)
      })

      test('should match content terms case-insensitively including #tag form', () => {
        const calendarNote = new Note({ filename: '2025-01-25.md', type: 'Calendar' })
        const para1 = new Paragraph({ type: 'open', content: 'Ship #ACME release', note: calendarNote })
        const paras = [para1]
        const dashboardSettings = { includedCalendarSections: '#acme' }
        const startTime = new Date()
        const functionName = 'testFunction'

        jest.spyOn(headings, 'getHeadingHierarchyForThisPara').mockReturnValue(['Other'])

        const result = filterParasByIncludedCalendarSections(paras, dashboardSettings, startTime, functionName)
        expect(result).toHaveLength(1)
        expect(result).toContain(para1)
      })

      test('should keep paragraph when heading matches even if content does not contain the term', () => {
        const calendarNote = new Note({ filename: '2025-01-25.md', type: 'Calendar' })
        const para1 = new Paragraph({ type: 'open', content: 'Untagged task under Acme heading', note: calendarNote })
        const paras = [para1]
        const dashboardSettings = { includedCalendarSections: 'Acme' }
        const startTime = new Date()
        const functionName = 'testFunction'

        jest.spyOn(headings, 'getHeadingHierarchyForThisPara').mockReturnValue(['Acme Tasks'])

        const result = filterParasByIncludedCalendarSections(paras, dashboardSettings, startTime, functionName)
        expect(result).toHaveLength(1)
        expect(result).toContain(para1)
      })

      test('should keep paragraph when either heading or content matches (OR)', () => {
        const calendarNote = new Note({ filename: '2025-01-25.md', type: 'Calendar' })
        const paraHeading = new Paragraph({ type: 'open', content: 'No tag here', note: calendarNote })
        const paraContent = new Paragraph({ type: 'open', content: 'Tagged #acme elsewhere', note: calendarNote })
        const paraNeither = new Paragraph({ type: 'open', content: 'Home chore', note: calendarNote })
        const paras = [paraHeading, paraContent, paraNeither]
        const dashboardSettings = { includedCalendarSections: 'acme' }
        const startTime = new Date()
        const functionName = 'testFunction'

        jest.spyOn(headings, 'getHeadingHierarchyForThisPara').mockImplementation((p) => {
          if (p === paraHeading) return ['acme']
          return ['Inbox']
        })

        const result = filterParasByIncludedCalendarSections(paras, dashboardSettings, startTime, functionName)
        expect(result).toHaveLength(2)
        expect(result).toContain(paraHeading)
        expect(result).toContain(paraContent)
        expect(result).not.toContain(paraNeither)
      })

      test('should ignore the URL of a labeled markdown link when matching content terms', () => {
        const calendarNote = new Note({ filename: '2025-01-25.md', type: 'Calendar' })
        const para = new Paragraph({
          type: 'open',
          content: '[Review](noteplan://x-callback-url/runPlugin?pluginID=jgclark.PeriodicReviews&command=Weekly%20Review)',
          note: calendarNote,
        })
        const paras = [para]
        const dashboardSettings = { includedCalendarSections: 'NotePlan' }
        const startTime = new Date()
        const functionName = 'testFunction'

        jest.spyOn(headings, 'getHeadingHierarchyForThisPara').mockReturnValue(['Inbox'])

        const result = filterParasByIncludedCalendarSections(paras, dashboardSettings, startTime, functionName)
        expect(result).toHaveLength(0)
        expect(result).not.toContain(para)
      })

      test('should match a calendar term in a markdown link label', () => {
        const calendarNote = new Note({ filename: '2025-01-25.md', type: 'Calendar' })
        const para = new Paragraph({
          type: 'open',
          content: '[NotePlan docs](https://example.com)',
          note: calendarNote,
        })
        const paras = [para]
        const dashboardSettings = { includedCalendarSections: 'NotePlan' }
        const startTime = new Date()
        const functionName = 'testFunction'

        jest.spyOn(headings, 'getHeadingHierarchyForThisPara').mockReturnValue(['Inbox'])

        const result = filterParasByIncludedCalendarSections(paras, dashboardSettings, startTime, functionName)
        expect(result).toHaveLength(1)
        expect(result).toContain(para)
      })

      test('should ignore note link contents when matching content terms', () => {
        const calendarNote = new Note({ filename: '2025-01-25.md', type: 'Calendar' })
        const para = new Paragraph({
          type: 'open',
          content: 'Review [[NotePlan project]]',
          note: calendarNote,
        })
        const paras = [para]
        const dashboardSettings = { includedCalendarSections: 'NotePlan' }
        const startTime = new Date()
        const functionName = 'testFunction'

        jest.spyOn(headings, 'getHeadingHierarchyForThisPara').mockReturnValue(['Inbox'])

        const result = filterParasByIncludedCalendarSections(paras, dashboardSettings, startTime, functionName)
        expect(result).toHaveLength(0)
        expect(result).not.toContain(para)
      })

      test('should keep a task when the term sits outside a note link', () => {
        const calendarNote = new Note({ filename: '2025-01-25.md', type: 'Calendar' })
        const para = new Paragraph({
          type: 'open',
          content: 'NotePlan [[other]]',
          note: calendarNote,
        })
        const paras = [para]
        const dashboardSettings = { includedCalendarSections: 'NotePlan' }
        const startTime = new Date()
        const functionName = 'testFunction'

        jest.spyOn(headings, 'getHeadingHierarchyForThisPara').mockReturnValue(['Inbox'])

        const result = filterParasByIncludedCalendarSections(paras, dashboardSettings, startTime, functionName)
        expect(result).toHaveLength(1)
        expect(result).toContain(para)
      })

      test('should filter calendar paras that only have filename (no .note) like backlink refs', () => {
        // Referenced/scheduled items often arrive without .note; resolve via filename instead
        const calendarNote = new Note({ filename: '20260701.md', type: 'Calendar' })
        const para = new Paragraph({
          type: 'open',
          content: 'Tim & Cheryl Stone are new Officers coming in ^sifack >2026-W33',
          filename: '20260701.md',
        })
        // Ensure .note is absent (backlink shape)
        // $FlowFixMe[prop-missing]
        para.note = undefined
        const paras = [para]
        const dashboardSettings = { includedCalendarSections: 'ZZZ' }
        const startTime = new Date()
        const functionName = 'testFunction'

        jest.spyOn(NPnote, 'getNoteFromFilename').mockReturnValue(calendarNote)
        jest.spyOn(headings, 'getHeadingHierarchyForThisPara').mockReturnValue(['1CB Leavers Breakfast for Pitts (Beach Arms, 08:00)'])

        const result = filterParasByIncludedCalendarSections(paras, dashboardSettings, startTime, functionName)
        expect(result).toHaveLength(0)
        expect(result).not.toContain(para)
      })
    })

    describe('filterParasByExcludedCalendarSections()', () => {
      test('should return all paragraphs when ignoreItemsWithTerms is not set', () => {
        // Setup
        const calendarNote = new Note({ filename: '2025-01-25.md', type: 'Calendar' })
        const para1 = new Paragraph({ type: 'open', content: 'Task with @work', note: calendarNote })
        const paras = [para1]
        const dashboardSettings = {}
        const startTime = new Date()
        const functionName = 'testFunction'

        const result = filterParasByExcludedCalendarSections(paras, dashboardSettings, startTime, functionName)
        expect(result).toHaveLength(1)
        expect(result).toContain(para1)
      })

      test('should return all paragraphs when applyIgnoreTermsToCalendarHeadingSections is false', () => {
        // Setup
        const calendarNote = new Note({ filename: '2025-01-25.md', type: 'Calendar' })
        const para1 = new Paragraph({ type: 'open', content: 'Task with @work', note: calendarNote })
        const paras = [para1]
        const dashboardSettings = {
          ignoreItemsWithTerms: '@work',
          applyIgnoreTermsToCalendarHeadingSections: false,
        }
        const startTime = new Date()
        const functionName = 'testFunction'

        const result = filterParasByExcludedCalendarSections(paras, dashboardSettings, startTime, functionName)
        expect(result).toHaveLength(1)
        expect(result).toContain(para1)
      })

      test('should filter out paragraphs with disallowed terms in headings', () => {
        // Setup
        const calendarNote = new Note({ filename: '2025-01-25.md', type: 'Calendar' })
        const para1 = new Paragraph({ type: 'open', content: 'Task 1', note: calendarNote })
        const para2 = new Paragraph({ type: 'open', content: 'Task 2', note: calendarNote })
        const paras = [para1, para2]
        const dashboardSettings = {
          ignoreItemsWithTerms: '@work',
          applyIgnoreTermsToCalendarHeadingSections: true,
        }
        const startTime = new Date()
        const functionName = 'testFunction'

        // Mock getHeadingHierarchyForThisPara to return headings
        jest.spyOn(headings, 'getHeadingHierarchyForThisPara').mockImplementation((p) => {
          if (p === para1) return ['Work @work']
          if (p === para2) return ['Personal']
          return []
        })

        const result = filterParasByExcludedCalendarSections(paras, dashboardSettings, startTime, functionName)
        expect(result).toHaveLength(1)
        expect(result).toContain(para2)
        expect(result).not.toContain(para1)
      })

      test('should keep paragraphs if no headings contain disallowed terms', () => {
        // Setup
        const calendarNote = new Note({ filename: '2025-01-25.md', type: 'Calendar' })
        const para1 = new Paragraph({ type: 'open', content: 'Task 1', note: calendarNote })
        const para2 = new Paragraph({ type: 'open', content: 'Task 2', note: calendarNote })
        const paras = [para1, para2]
        const dashboardSettings = {
          ignoreItemsWithTerms: '@work',
          applyIgnoreTermsToCalendarHeadingSections: true,
        }
        const startTime = new Date()
        const functionName = 'testFunction'

        // Mock getHeadingHierarchyForThisPara to return headings without disallowed terms
        jest.spyOn(headings, 'getHeadingHierarchyForThisPara').mockImplementation((p) => {
          if (p === para1) return ['Work']
          if (p === para2) return ['Personal']
          return []
        })

        const result = filterParasByExcludedCalendarSections(paras, dashboardSettings, startTime, functionName)
        expect(result).toHaveLength(2)
        expect(result).toContain(para1)
        expect(result).toContain(para2)
      })

      test('should check all headings in hierarchy', () => {
        // Setup
        const calendarNote = new Note({ filename: '2025-01-25.md', type: 'Calendar' })
        const para1 = new Paragraph({ type: 'open', content: 'Task 1', note: calendarNote })
        const para2 = new Paragraph({ type: 'open', content: 'Task 2', note: calendarNote })
        const paras = [para1, para2]
        const dashboardSettings = {
          ignoreItemsWithTerms: '@work',
          applyIgnoreTermsToCalendarHeadingSections: true,
        }
        const startTime = new Date()
        const functionName = 'testFunction'

        // Mock getHeadingHierarchyForThisPara to return multiple headings
        jest.spyOn(headings, 'getHeadingHierarchyForThisPara').mockImplementation((p) => {
          if (p === para1) return ['Work', 'Project A'] // No @work
          if (p === para2) return ['Work', 'Project @work'] // Has @work in second heading
          return []
        })

        const result = filterParasByExcludedCalendarSections(paras, dashboardSettings, startTime, functionName)
        expect(result).toHaveLength(1)
        expect(result).toContain(para1)
        expect(result).not.toContain(para2)
      })

      test('should keep non-calendar note paragraphs regardless of settings', () => {
        // Setup
        const projectNote = new Note({ filename: 'project.md', type: 'Notes' })
        const calendarNote = new Note({ filename: '2025-01-25.md', type: 'Calendar' })
        const para1 = new Paragraph({ type: 'open', content: 'Project task', note: projectNote })
        const para2 = new Paragraph({ type: 'open', content: 'Calendar task', note: calendarNote })
        const paras = [para1, para2]
        const dashboardSettings = {
          ignoreItemsWithTerms: '@work',
          applyIgnoreTermsToCalendarHeadingSections: true,
        }
        const startTime = new Date()
        const functionName = 'testFunction'

        // Mock getHeadingHierarchyForThisPara
        jest.spyOn(headings, 'getHeadingHierarchyForThisPara').mockImplementation((p) => {
          if (p === para2) return ['Work @work']
          return []
        })

        const result = filterParasByExcludedCalendarSections(paras, dashboardSettings, startTime, functionName)
        // para1 should be kept (non-calendar), para2 should be filtered out (calendar, heading has @work)
        expect(result).toHaveLength(1)
        expect(result).toContain(para1)
        expect(result).not.toContain(para2)
      })

      test('should handle paragraphs with no headings', () => {
        // Setup
        const calendarNote = new Note({ filename: '2025-01-25.md', type: 'Calendar' })
        const para1 = new Paragraph({ type: 'open', content: 'Task 1', note: calendarNote })
        const paras = [para1]
        const dashboardSettings = {
          ignoreItemsWithTerms: '@work',
          applyIgnoreTermsToCalendarHeadingSections: true,
        }
        const startTime = new Date()
        const functionName = 'testFunction'

        // Mock getHeadingHierarchyForThisPara to return empty array
        jest.spyOn(headings, 'getHeadingHierarchyForThisPara').mockReturnValue([])

        const result = filterParasByExcludedCalendarSections(paras, dashboardSettings, startTime, functionName)
        // Paragraphs with no headings should be kept (no headings to check)
        expect(result).toHaveLength(1)
        expect(result).toContain(para1)
      })

      test('should handle case-insensitive matching in headings', () => {
        // Setup
        const calendarNote = new Note({ filename: '2025-01-25.md', type: 'Calendar' })
        const para1 = new Paragraph({ type: 'open', content: 'Task 1', note: calendarNote })
        const para2 = new Paragraph({ type: 'open', content: 'Task 2', note: calendarNote })
        const paras = [para1, para2]
        const dashboardSettings = {
          ignoreItemsWithTerms: '@work',
          applyIgnoreTermsToCalendarHeadingSections: true,
        }
        const startTime = new Date()
        const functionName = 'testFunction'

        // Mock getHeadingHierarchyForThisPara
        jest.spyOn(headings, 'getHeadingHierarchyForThisPara').mockImplementation((p) => {
          if (p === para1) return ['Work @WORK']
          if (p === para2) return ['Personal']
          return []
        })

        const result = filterParasByExcludedCalendarSections(paras, dashboardSettings, startTime, functionName)
        expect(result).toHaveLength(1)
        expect(result).toContain(para2)
        expect(result).not.toContain(para1)
      })

      test('should preserve order of filtered paragraphs', () => {
        // Setup
        const calendarNote = new Note({ filename: '2025-01-25.md', type: 'Calendar' })
        const para1 = new Paragraph({ type: 'open', content: 'Task 1', note: calendarNote })
        const para2 = new Paragraph({ type: 'open', content: 'Task 2', note: calendarNote })
        const para3 = new Paragraph({ type: 'open', content: 'Task 3', note: calendarNote })
        const paras = [para1, para2, para3]
        const dashboardSettings = {
          ignoreItemsWithTerms: '@work',
          applyIgnoreTermsToCalendarHeadingSections: true,
        }
        const startTime = new Date()
        const functionName = 'testFunction'

        // Mock getHeadingHierarchyForThisPara
        jest.spyOn(headings, 'getHeadingHierarchyForThisPara').mockImplementation((p) => {
          if (p === para1) return ['Work']
          if (p === para2) return ['Work @work']
          if (p === para3) return ['Personal']
          return []
        })

        const result = filterParasByExcludedCalendarSections(paras, dashboardSettings, startTime, functionName)
        expect(result).toHaveLength(2)
        expect(result[0]).toBe(para1)
        expect(result[1]).toBe(para3)
      })
    })

    describe('makeDashboardParas()', () => {
      test('applies note-priority-delta when para has filename but no .note (referenced/backlink shape)', () => {
        const sourceNote = new Note({ filename: 'Taxes.md', title: 'Taxes', type: 'Notes' })
        jest.spyOn(NPnote, 'getNoteFromFilename').mockReturnValue(sourceNote)
        jest.spyOn(NPFrontMatter, 'getFrontmatterAttributes').mockReturnValue({ 'note-priority-delta': '2' })
        jest.spyOn(parentsAndChildren, 'getParentTaskPara').mockReturnValue(null)
        const para = new Paragraph({ type: 'open', content: 'Pay HMRC', filename: 'Taxes.md' })
        para.note = undefined
        para.children = () => []

        const result = makeDashboardParas([para])
        expect(result).toHaveLength(1)
        expect(result[0].priority).toBe(2)
      })

      // hasChild comes from the note's lines, so each case gives children() the opposite (wrong) answer.
      const hasChildFor = (lines: Array<{ rawContent: string, indents: number, type?: string }>, staleChildren: Array<any>): ?boolean => {
        const paragraphs = lines.map(
          (l, lineIndex) => new Paragraph({ type: l.type ?? 'open', content: l.rawContent.trim().replace(/^\* /, ''), rawContent: l.rawContent, indents: l.indents, filename: 'Test.md', lineIndex }),
        )
        const sourceNote = new Note({ filename: 'Test.md', title: 'Test', type: 'Notes', paragraphs })
        jest.spyOn(NPnote, 'getNoteFromFilename').mockReturnValue(sourceNote)
        jest.spyOn(NPFrontMatter, 'getFrontmatterAttributes').mockReturnValue({})
        jest.spyOn(parentsAndChildren, 'getParentTaskPara').mockReturnValue(null)
        const para = paragraphs[0]
        para.note = undefined
        para.children = () => staleChildren
        return makeDashboardParas([para])[0].hasChild
      }

      test('ignores a phantom child from children() when the next line is a sibling', () => {
        const lines = [{ rawContent: '* ! Parent', indents: 0 }, { rawContent: '* Sibling', indents: 0 }]
        expect(hasChildFor(lines, [{ content: '', rawContent: '', indents: 0, lineIndex: 1 }])).toBe(false)
        expect(hasChildFor(lines, [{ content: 'ling', rawContent: 'ling', indents: 0, lineIndex: 1 }])).toBe(false)
      })

      test('reads the lines of each note only once', () => {
        const paragraphs = [0, 1, 2].map((lineIndex) => new Paragraph({ type: 'open', content: `Task ${lineIndex}`, rawContent: `* Task ${lineIndex}`, indents: 0, filename: 'Test.md', lineIndex }))
        paragraphs.forEach((p) => (p.note = undefined))
        const sourceNote = new Note({ filename: 'Test.md', title: 'Test', type: 'Notes', paragraphs })
        const getter = jest.fn(() => paragraphs)
        Object.defineProperty(sourceNote, 'paragraphs', { get: getter })
        // An earlier test may have mocked getParentTaskPara(), which is one of the readers being checked
        jest.restoreAllMocks()
        jest.spyOn(NPnote, 'getNoteFromFilename').mockReturnValue(sourceNote)
        jest.spyOn(NPFrontMatter, 'getFrontmatterAttributes').mockReturnValue({})
        expect(makeDashboardParas(paragraphs, false)).toHaveLength(3)
        expect(getter).toHaveBeenCalledTimes(1)
      })

      test('finds an indented child that children() misses', () => {
        expect(hasChildFor([{ rawContent: '* Parent', indents: 0 }, { rawContent: '\t* Child', indents: 1 }], [])).toBe(true)
      })

      test('finds a child whose .indents is wrongly 0', () => {
        expect(hasChildFor([{ rawContent: '* Parent', indents: 0 }, { rawContent: '\t* Child', indents: 0 }], [])).toBe(true)
      })

      test('has no child when a blank line comes first, or on the last line', () => {
        expect(hasChildFor([{ rawContent: '* Parent', indents: 0 }, { rawContent: '', indents: 0, type: 'empty' }, { rawContent: '\t* Child', indents: 1 }], [])).toBe(false)
        expect(hasChildFor([{ rawContent: '* Parent', indents: 0 }], [])).toBe(false)
      })
    })

    describe('rereadParagraph()', () => {
      test('returns the paragraph now stored at that line', () => {
        const fresh = new Paragraph({ type: 'open', content: '! Pay HMRC', filename: 'Taxes.md', lineIndex: 4, rawContent: '* ! Pay HMRC' })
        const paragraphs = []
        paragraphs[4] = fresh
        const note = new Note({ filename: 'Taxes.md', type: 'Notes', paragraphs })
        jest.spyOn(NPnote, 'getNoteFromFilename').mockReturnValue(note)
        const stale = new Paragraph({ type: 'open', content: '!! Pay HMRC', filename: 'Taxes.md', lineIndex: 4 })
        expect(rereadParagraph(stale)).toBe(fresh)
      })

      test('returns the same paragraph when the note cannot be read again', () => {
        jest.spyOn(NPnote, 'getNoteFromFilename').mockReturnValue(null)
        const stale = new Paragraph({ type: 'open', content: 'Pay HMRC', filename: 'Taxes.md', lineIndex: 4 })
        expect(rereadParagraph(stale)).toBe(stale)
      })
    })

    describe('cloneDashboardSettingsBeforeSave()', () => {
      test('returns empty object for null or undefined', () => {
        expect(cloneDashboardSettingsBeforeSave(null)).toEqual({})
        expect(cloneDashboardSettingsBeforeSave(undefined)).toEqual({})
      })

      test('returns empty object for non-object parsed value', () => {
        expect(cloneDashboardSettingsBeforeSave('')).toEqual({})
      })

      test('deep-clones a plain settings object', () => {
        const src = { winsPriorityMarker: '>>', nested: { a: 1 } }
        const copy = cloneDashboardSettingsBeforeSave(src)
        expect(copy).toEqual(src)
        expect(copy).not.toBe(src)
        copy.nested.a = 2
        expect(src.nested.a).toBe(1)
      })

      test('parses JSON string and returns a deep clone', () => {
        const inner = { x: 1 }
        const src = JSON.stringify({ foo: inner })
        const copy = cloneDashboardSettingsBeforeSave(src)
        expect(copy.foo).toEqual(inner)
        copy.foo.x = 99
        expect(inner.x).toBe(1)
      })
    })
  })

  describe('applyUpdatedTaskParagraph()', () => {
    test('replaces calendar note identity and task text after a move to a regular note', () => {
      const sections = [
        {
          sectionCode: 'DT',
          sectionItems: [
            {
              ID: 'DT-0',
              itemType: 'open',
              para: {
                filename: '20261002.md',
                noteType: 'Calendar',
                title: '2026-10-02',
                content: 'Buy milk',
                rawContent: '* Buy milk',
                type: 'open',
                priority: 0,
                icon: 'calendar-star',
              },
            },
          ],
        },
      ]
      applyUpdatedTaskParagraph(sections, [{ sectionIndex: 0, itemIndex: 0 }], {
        filename: 'Projects/Groceries.md',
        noteType: 'Notes',
        title: 'Groceries',
        content: 'Buy milk >2026-10-02',
        rawContent: '* Buy milk >2026-10-02',
        type: 'open',
        priority: 0,
        dueDate: '2026-10-02',
        prefix: '* ',
        lineIndex: 4,
        indents: 0,
      })
      const row = sections[0].sectionItems[0]
      expect(row.updated).toBe(true)
      expect(row.para.filename).toBe('Projects/Groceries.md')
      expect(row.para.noteType).toBe('Notes')
      expect(row.para.title).toBe('Groceries')
      expect(row.para.content).toBe('Buy milk >2026-10-02')
      expect(row.para.icon).toBe('')
    })
  })

  describe('isWinItem', () => {
    test("'>>' marker: matches priority 4", () => {
      const item = { itemType: 'open', para: { priority: 4, content: '>> win this' } }
      expect(isWinItem(item, '>>')).toBe(true)
    })

    test("'>>' marker: does NOT match priority 3", () => {
      const item = { itemType: 'open', para: { priority: 3, content: '!!! not arrow' } }
      expect(isWinItem(item, '>>')).toBe(false)
    })

    test("'!!!' marker: matches priority 3", () => {
      const item = { itemType: 'open', para: { priority: 3, content: '!!! triple win' } }
      expect(isWinItem(item, '!!!')).toBe(true)
    })

    test("'!!!' marker: does NOT match priority 4", () => {
      const item = { itemType: 'open', para: { priority: 4, content: '>> arrow only' } }
      expect(isWinItem(item, '!!!')).toBe(false)
    })

    test("'!!' marker: matches priority 2", () => {
      const item = { itemType: 'open', para: { priority: 2, content: '!! big rock' } }
      expect(isWinItem(item, '!!')).toBe(true)
    })

    test("'!!' marker: does NOT match priority 3", () => {
      const item = { itemType: 'open', para: { priority: 3, content: '!!! triple bang' } }
      expect(isWinItem(item, '!!')).toBe(false)
    })

    test('unknown / missing marker falls back to `>>` (priority 4)', () => {
      const item = { itemType: 'open', para: { priority: 4, content: '>> default' } }
      expect(isWinItem(item, '')).toBe(true)
      expect(isWinItem(item, 'bogus')).toBe(true)
    })
  })

})
