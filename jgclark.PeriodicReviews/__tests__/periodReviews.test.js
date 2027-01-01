/* globals jest, describe, expect, it, beforeAll, beforeEach, afterEach */

// Last updated: 2027-01-01 for v2.0.0.b25 by @jgclark with Claude

import {
  buildNextPeriodNotePlanSectionHeadingTitle,
  buildNextPlanSectionHeadingTitle,
  formatPlannedItemLineForNextNote,
  getBigTaskMarkerFromConfig,
  getBigTaskPriorityFromConfig,
  getCurrentPeriodStringForReview,
  getEffectivePlannedItemAffixes,
  getOpenEditorNoteForReview,
  getPeriodAdjectiveFromType,
  getPlanItemsNameForPeriodType,
  getReviewPeriodTitleStringFromCalendarNote,
  mergeUniqueSummaryDoneTaskLines,
  normalizePlanningTaskLinesFromForm,
  shouldFocusCalendarNoteWhenReviewing,
  shouldUseOpenEditorCalendarNote,
  splitMergedSummaryDoneLinesIntoWinsAndOthers,
  substituteReviewPeriodPlaceholders,
  summaryTaskLineDedupeKey,
} from '../src/periodicReviewHelpers'
import {
  closePeriodicReviewWindow,
  extractPlanSectionItems,
  getParagraphLineContentsForReviewScan,
  onReviewWindowAction,
  partitionReviewAnswerLinesForMixedUpsert,
  resolveCalendarNoteForPeriodTitle,
  taskContentIsSummaryWin,
  writePlanningTasksToNextPeriodNote,
} from '../src/periodReviews'
import { buildReviewHTML } from '../src/reviewHTMLViewGenerator'
import {
  buildInitialReviewAnswersByFieldName,
  buildOutputFromReviewWindowAnswers,
  convertNumericHoursToDurationHHMM,
  getBooleanClearDirectivesFromAnswers,
  getLinesAnswerPrefixFromParsedQuestion,
  getStringQuestionMatchKeyFromOutputLine,
  getStringQuestionMatchKeyFromParsedQuestion,
  getTemplateLineUpsertKey,
  getTemplateLineUpsertKeyFromOutputLine,
  mergeTemplateAnswerLineIntoExistingLine,
  parseQuestions,
} from '../src/reviewQuestions'
import { DataStore } from '@mocks/index'

beforeAll(() => {
  // global.Calendar = Calendar
  // global.Clipboard = Clipboard
  // global.CommandBar = CommandBar
  global.DataStore = DataStore
  global.Editor = { paragraphs: [] }
  // global.NotePlan = NotePlan
  DataStore.settings['_logLevel'] = 'none' //change this to DEBUG to get more logging
})

// Jest suite
describe('Reviews', () => {
  describe('parseQuestions', () => {
    it('should parse questions correctly (test 1)', () => {
      const config = {
        dailyReviewQuestions: `Health: @sleep(<int>) @fruitveg(<int>) #bible<boolean> #stretches <boolean> #closedRings <boolean>
Work: @work(<int>) @1CB(<int>) @CRC(<int>)
Mood: <mood>
Gratitude: <string>
God was: <string>
Alive: <string>
Not Great: <string>
Learn: <string>
Remember: <string>`
      }

      const questions = parseQuestions(config.dailyReviewQuestions)
      
      expect(questions.length).toBe(15)
      expect(questions[0].question).toBe('@sleep')
      expect(questions[0].type).toBe('int')
      expect(questions[0].lineIndex).toBe(0)
      expect(questions[1].question).toBe('@fruitveg')
      expect(questions[1].type).toBe('int')
      expect(questions[1].lineIndex).toBe(0)
      expect(questions[2].question).toBe('#bible')
      expect(questions[2].type).toBe('boolean')
      expect(questions[2].lineIndex).toBe(0)
      expect(questions[3].question).toBe('#stretches')
      expect(questions[3].type).toBe('boolean')
      expect(questions[4].question).toBe('#closedRings')
      expect(questions[4].type).toBe('boolean')
      expect(questions[5].question).toBe('@work')
      expect(questions[5].type).toBe('int')
      expect(questions[6].question).toBe('@1CB')
      expect(questions[6].type).toBe('int')
      expect(questions[7].question).toBe('@CRC')
      expect(questions[7].type).toBe('int')
      expect(questions[8].question).toBe('Mood')
      expect(questions[8].type).toBe('mood')
      expect(questions[9].question).toBe('Gratitude')
      expect(questions[9].type).toBe('string')
    })

    it('should parse bullets, checklists, and tasks types', () => {
      const raw = `Wins: <bullets>
Next: <checklists>
Do: <tasks>`
      const questions = parseQuestions(raw)
      expect(questions.length).toBe(3)
      expect(questions[0].type).toBe('bullets')
      expect(questions[1].type).toBe('checklists')
      expect(questions[2].type).toBe('tasks')
      expect(questions[0].question).toBe('Wins')
    })

    it('should parse <lines> type', () => {
      const questions = parseQuestions('Learned<lines>')
      expect(questions.length).toBe(1)
      expect(questions[0].type).toBe('lines')
      expect(questions[0].question).toBe('Learned')
      expect(getLinesAnswerPrefixFromParsedQuestion(questions[0])).toBe('Learned: ')
      expect(getLinesAnswerPrefixFromParsedQuestion(parseQuestions('Learned: <lines>')[0])).toBe('Learned: ')
      expect(getLinesAnswerPrefixFromParsedQuestion(parseQuestions('Programming: <lines>')[0])).toBe('Programming: ')
      const mixed = parseQuestions('Programming: @prog(<number>) <lines>')
      expect(mixed).toHaveLength(2)
      expect(mixed[1].type).toBe('lines')
      expect(getLinesAnswerPrefixFromParsedQuestion(mixed[1])).toBe('')
      expect(getLinesAnswerPrefixFromParsedQuestion(mixed[1], mixed)).toBe('Programming: ')
    })

    it('should parse duration type', () => {
      const raw = '@focus(<duration>)'
      const questions = parseQuestions(raw)
      expect(questions.length).toBe(1)
      expect(questions[0].type).toBe('duration')
      expect(questions[0].question).toBe('@focus')
    })

    it('should parse markdown headings (## / ###) into h2/h3', () => {
      const raw = `## Top Heading\n### Sub Heading\nTitle: <string>`
      const questions = parseQuestions(raw)
      expect(questions.length).toBe(3)
      expect(questions[0].type).toBe('h2')
      expect(questions[0].question).toBe('Top Heading')
      expect(questions[0].lineIndex).toBe(0)
      expect(questions[1].type).toBe('h3')
      expect(questions[1].question).toBe('Sub Heading')
      expect(questions[1].lineIndex).toBe(1)
      expect(questions[2].type).toBe('string')
      expect(questions[2].question).toBe('Title')
      expect(questions[2].lineIndex).toBe(2)
    })

    it('should parse <integer> the same as <int>', () => {
      const raw = `Hours: <integer> || Count: <int>`
      const questions = parseQuestions(raw)
      expect(questions.length).toBe(2)
      expect(questions[0].type).toBe('int')
      expect(questions[0].question).toBe('Hours')
      expect(questions[1].type).toBe('int')
      expect(questions[1].question).toBe('Count')
    })

    it('should strip full <string> tokens from label text (no stray marker for the review window)', () => {
      const questions = parseQuestions('Gratitude: <string>')
      expect(questions.length).toBe(1)
      expect(questions[0].type).toBe('string')
      expect(questions[0].question).toBe('Gratitude')
      expect(questions[0].question).not.toMatch(/[<>]/)
    })

    it('should cope with lines which are just <string> / <bullets> / <checklists> / <tasks>', () => {
      const config = {
        dailyReviewQuestions: `<string>
<bullets>
## H2 Heading
<checklists>
### H3 Heading
<tasks>`,
      }
      const questions = parseQuestions(config.dailyReviewQuestions)
      expect(questions.length).toBe(6)
      expect(questions[0].type).toBe('string')
      expect(questions[0].question).toBe('')
      expect(questions[0].lineIndex).toBe(0)
      expect(questions[1].type).toBe('bullets')
      expect(questions[1].question).toBe('')
      expect(questions[1].lineIndex).toBe(1)
      expect(questions[2].type).toBe('h2')
      expect(questions[2].question).toBe('H2 Heading')
      expect(questions[2].lineIndex).toBe(2)
      expect(questions[3].type).toBe('checklists')
      expect(questions[3].question).toBe('')
      expect(questions[3].lineIndex).toBe(3)
      expect(questions[4].type).toBe('h3')
      expect(questions[4].question).toBe('H3 Heading')
      expect(questions[4].lineIndex).toBe(4)
      expect(questions[5].type).toBe('tasks')
      expect(questions[5].question).toBe('')
      expect(questions[5].lineIndex).toBe(5)
    })

    it('should ignore <date> as a question token', () => {
      const raw = `For: <date>\nMood: <mood>`
      const questions = parseQuestions(raw)
      expect(questions.length).toBe(1)
      expect(questions[0].type).toBe('mood')
      expect(questions[0].question).toBe('Mood')
      expect(questions[0].lineIndex).toBe(1)
    })

    it('should ignore <datenext> as a question token', () => {
      const raw = `Next: <datenext>\nMood: <mood>`
      const questions = parseQuestions(raw)
      expect(questions.length).toBe(1)
      expect(questions[0].type).toBe('mood')
      expect(questions[0].question).toBe('Mood')
      expect(questions[0].lineIndex).toBe(1)
    })

    it('should ignore <nextdate> as a question token', () => {
      const raw = `Next: <nextdate>\nMood: <mood>`
      const questions = parseQuestions(raw)
      expect(questions.length).toBe(1)
      expect(questions[0].type).toBe('mood')
    })
  })

  describe('getPeriodAdjectiveFromType', () => {
    it('should return title-case adjectives for known period types', () => {
      expect(getPeriodAdjectiveFromType('day')).toBe('Daily')
      expect(getPeriodAdjectiveFromType('week')).toBe('Weekly')
      expect(getPeriodAdjectiveFromType('month')).toBe('Monthly')
      expect(getPeriodAdjectiveFromType('quarter')).toBe('Quarterly')
      expect(getPeriodAdjectiveFromType('year')).toBe('Yearly')
    })
    it('should return Calendar for unknown period type', () => {
      expect(getPeriodAdjectiveFromType('unknown')).toBe('(error: unknown period type)')
    })
  })

  describe('getCurrentPeriodStringForReview', () => {
    it('should return padded ISO week-year titles (not unpadded calendar-year weeks)', () => {
      expect(getCurrentPeriodStringForReview('week', new Date('2026-01-26T12:00:00'))).toBe('2026-W05')
      expect(getCurrentPeriodStringForReview('week', new Date('2025-12-29T12:00:00'))).toBe('2026-W01')
    })
    it('should return NotePlan titles for other period types', () => {
      expect(getCurrentPeriodStringForReview('day', new Date('2026-09-24T12:00:00'))).toBe('2026-09-24')
      expect(getCurrentPeriodStringForReview('month', new Date('2026-09-24T12:00:00'))).toBe('2026-09')
      expect(getCurrentPeriodStringForReview('quarter', new Date('2026-09-24T12:00:00'))).toBe('2026-Q3')
      expect(getCurrentPeriodStringForReview('year', new Date('2026-09-24T12:00:00'))).toBe('2026')
    })
  })

  describe('open editor calendar note for review', () => {
    const yesterdayDaily = {
      type: 'Calendar',
      filename: '20260517.md',
      title: 'Friday thoughts',
    }

    it('shouldFocusCalendarNoteWhenReviewing should default true and honor false', () => {
      expect(shouldFocusCalendarNoteWhenReviewing({})).toBe(true)
      expect(shouldFocusCalendarNoteWhenReviewing({ openCalendarNoteWhenReviewing: true })).toBe(true)
      expect(shouldFocusCalendarNoteWhenReviewing({ openCalendarNoteWhenReviewing: false })).toBe(false)
    })

    it('shouldUseOpenEditorCalendarNote should prefer open daily note over today when preferOpenSameKind', () => {
      expect(shouldUseOpenEditorCalendarNote(yesterdayDaily, 'day', '2026-05-18', true)).toBe(true)
    })

    it('shouldUseOpenEditorCalendarNote should require title match when preferOpenSameKind is false', () => {
      expect(shouldUseOpenEditorCalendarNote(yesterdayDaily, 'day', '2026-05-18', false)).toBe(false)
      expect(shouldUseOpenEditorCalendarNote(yesterdayDaily, 'day', '2026-05-17', false)).toBe(true)
    })

    it('shouldUseOpenEditorCalendarNote should prefer open Teamspace daily note when preferOpenSameKind', () => {
      const teamspaceDaily = {
        type: 'Calendar',
        filename: '%%NotePlanCloud%%/my-teamspace-id/20260517.md',
        title: 'Friday thoughts',
      }
      expect(shouldUseOpenEditorCalendarNote(teamspaceDaily, 'day', '2026-05-18', true)).toBe(true)
    })

    it('shouldUseOpenEditorCalendarNote should prefer open Teamspace weekly note when preferOpenSameKind', () => {
      const teamspaceWeekly = {
        type: 'Calendar',
        filename: '%%NotePlanCloud%%/my-teamspace-id/2026-W20.md',
        title: 'Week 20 review',
      }
      expect(shouldUseOpenEditorCalendarNote(teamspaceWeekly, 'week', '2026-W35', true)).toBe(true)
    })

    it('getOpenEditorNoteForReview should delegate to getOpenEditorNote with period kind filter', () => {
      const editorWas = global.Editor
      const notePlanWas = global.NotePlan
      const projectNote = { type: 'Notes', filename: 'Projects/foo.md', title: 'Foo project' }
      const weeklyNote = { type: 'Calendar', filename: '2026-W35.md', title: '2026-W35' }
      const dailyNote = { type: 'Calendar', filename: '20260831.md', title: '2026-08-31' }
      global.Editor = {
        note: projectNote,
        type: 'Notes',
        filename: 'Projects/foo.md',
      }
      global.NotePlan = {
        editors: [
          global.Editor,
          { note: weeklyNote, type: 'Calendar', filename: '2026-W35.md' },
          { note: dailyNote, type: 'Calendar', filename: '20260831.md', selection: { start: 1, end: 1 } },
        ],
      }
      expect(getOpenEditorNoteForReview('day')).toBe(dailyNote)
      expect(getOpenEditorNoteForReview('week')).toBe(weeklyNote)
      global.Editor = editorWas
      global.NotePlan = notePlanWas
    })

    it('getReviewPeriodTitleStringFromCalendarNote should use filename when title is not a period string', () => {
      expect(getReviewPeriodTitleStringFromCalendarNote(yesterdayDaily, 'day')).toBe('2026-05-17')
    })

    it('getReviewPeriodTitleStringFromCalendarNote should use parseable title when present', () => {
      const note = { type: 'Calendar', filename: '20260517.md', title: '2026-05-17' }
      expect(getReviewPeriodTitleStringFromCalendarNote(note, 'day')).toBe('2026-05-17')
    })
  })

  describe('substituteReviewPeriodPlaceholders', () => {
    it('should expand <date>, <datenext>, and <nextdate>', () => {
      const s = 'A <date> B <datenext> C <nextdate>'
      expect(substituteReviewPeriodPlaceholders(s, '2024-W52', 'week')).toBe('A 2024-W52 B 2025-W01 C 2025-W01')
    })
  })

  describe('onReviewWindowAction', () => {
    it('should open the plugin settings for the openSettings action', async () => {
      const originalNotePlan = global.NotePlan
      const showConfigurationView = jest.fn().mockResolvedValue(undefined)
      global.NotePlan = { showConfigurationView }
      try {
        const result = await onReviewWindowAction('openSettings', '{}')
        expect(showConfigurationView).toHaveBeenCalledTimes(1)
        expect(result).toEqual({})
      } finally {
        global.NotePlan = originalNotePlan
      }
    })
  })

  describe('buildReviewHTML', () => {
    it('should show a settings button straight after the Refresh button', () => {
      const raw = 'Wins: <string>'
      const html = buildReviewHTML({ moods: '' }, parseQuestions(raw), [raw], [], [], '2026-Q2', 'quarter', [], 'onReviewWindowAction', 'Goals', {}, [])
      expect(html).toMatch(/id="review-refresh"[^>]*>Refresh<\/button>\s*<button[^>]*id="review-settings"[^>]*><i class="fa-solid fa-gear"><\/i><\/button>/)
      expect(html).toContain("['openSettings', { }]")
    })

    it('should substitute <date> in ## heading text (parsed question, not only raw line)', () => {
      const raw = `## Weekly Review for <date>
Wins: <string>`
      const parsedQuestions = parseQuestions(raw)
      const rawLines = raw.split('\n')
      const html = buildReviewHTML(
        { moods: 'Calm,Busy' },
        parsedQuestions,
        rawLines,
        [],
        [],
        '2026-W13',
        'week',
        [],
        'onReviewWindowAction',
        'Top Wins',
        {},
        [],
      )
      expect(html).toContain('Weekly Review for')
      expect(html).toContain('2026-W13')
      expect(html).not.toContain('&lt;date&gt;')
    })

    it('should render a ## heading line as one heading (segment regex must not split after the first word)', () => {
      const raw = `## Stats for <date>
Mood: <mood>`
      const parsedQuestions = parseQuestions(raw)
      const rawLines = raw.split('\n')
      const html = buildReviewHTML(
        { moods: 'Calm,Busy' },
        parsedQuestions,
        rawLines,
        [],
        [],
        '2026-04-06',
        'day',
        [],
        'onReviewWindowAction',
        'Big Wins',
        {},
        [],
      )
      expect(html).toContain('Stats for 2026-04-06')
      expect(html).not.toContain('review-line-text-fragment"> for 2026-04-06</span>')
    })

    it('should keep daily completed-tasks and events inside #summary section-wrap when carry-over plan items exist', () => {
      const raw = `## Stats for <date>
Mood: <mood>`
      const parsedQuestions = parseQuestions(raw)
      const rawLines = raw.split('\n')
      const eventsForPeriod = [
        {
          title: 'Pray for Jill',
          date: new Date('2026-04-07T10:00:00'),
          endDate: new Date('2026-04-07T10:18:00'),
          isAllDay: false,
        },
      ]
      const html = buildReviewHTML(
        { moods: 'Calm,Busy' },
        parsedQuestions,
        rawLines,
        [],
        [],
        '2026-04-07',
        'day',
        eventsForPeriod,
        'onReviewWindowAction',
        'Wins',
        {},
        [{ content: 'Rest day', isDone: false }],
      )
      const summaryMarker = 'id="summary">'
      const summaryStart = html.indexOf(summaryMarker)
      expect(summaryStart).toBeGreaterThan(-1)
      const afterSummary = html.slice(summaryStart + summaryMarker.length)
      const formIdx = afterSummary.indexOf('<form id="review-form"')
      expect(formIdx).toBeGreaterThan(-1)
      const summaryInner = afterSummary.slice(0, formIdx)
      expect(summaryInner).toContain('completed tasks in this note')
      expect(summaryInner).toContain('Pray for Jill')
      expect(summaryInner).toContain('<details class="summary-details summary-details-carry-over-plan" open>')
      expect(summaryInner).toContain('<details class="summary-details summary-details-completed-tasks">')
      expect(summaryInner).toContain('<details class="summary-details summary-details-events">')
      expect(summaryInner.indexOf('summary-details-carry-over-plan')).toBeLessThan(summaryInner.indexOf('summary-details-completed-tasks'))
      expect(summaryInner.indexOf('summary-details-completed-tasks')).toBeLessThan(summaryInner.indexOf('summary-details-events'))
    })

    it('should list wins first then "other completed task(s)" heading and other dones (daily, each once)', () => {
      const raw = `Mood: <mood>`
      const parsedQuestions = parseQuestions(raw)
      const rawLines = raw.split('\n')
      const html = buildReviewHTML(
        { moods: 'Calm,Busy' },
        parsedQuestions,
        rawLines,
        ['* >> Planned win @done(2026-04-07)'],
        ['Plain task @done(2026-04-07)'],
        '2026-04-07',
        'day',
        [],
        'onReviewWindowAction',
        'Big Wins',
        {},
        [],
      )
      expect(html.indexOf('summary-content-wins')).toBe(-1)
      expect(html).toContain('summary-content-completed-tasks')
      expect(html).toMatch(/\bsummary-details-completed-wins\b/)
      expect(html).toMatch(/\bsummary-details-completed-other\b/)
      expect(html).toContain('<details class="summary-details summary-details-carry-over-plan" open>')
      expect(html).toContain('<details class="summary-details summary-details-completed-wins">')
      expect(html).toContain('<details class="summary-details summary-details-completed-other">')
      expect(html).toContain('1 other completed task in this note')
      expect(html).not.toMatch(/\b2 completed tasks\b/)
      expect(html.indexOf('Planned win')).toBeLessThan(html.indexOf('other completed'))
      expect(html.indexOf('other completed')).toBeLessThan(html.indexOf('Plain task'))
    })

    it('should not render completed-task summary blocks for quarterly reviews', () => {
      const raw = `Mood: <mood>`
      const parsedQuestions = parseQuestions(raw)
      const rawLines = raw.split('\n')
      const html = buildReviewHTML(
        { moods: 'Calm,Busy' },
        parsedQuestions,
        rawLines,
        ['Quarter win @done(2026-04-07) #win'],
        ['Quarter done @done(2026-04-07)'],
        '2026-Q2',
        'quarter',
        [],
        'onReviewWindowAction',
        'Goals',
        {},
        [],
      )
      expect(html).not.toMatch(/\bsummary-details-completed-tasks\b/)
    })

    it('should render single-item completed summary blocks as single-column', () => {
      const raw = `Mood: <mood>`
      const parsedQuestions = parseQuestions(raw)
      const rawLines = raw.split('\n')
      const html = buildReviewHTML(
        { moods: 'Calm,Busy' },
        parsedQuestions,
        rawLines,
        ['* >> Planned win @done(2026-04-07)'],
        [],
        '2026-04-07',
        'day',
        [],
        'onReviewWindowAction',
        'Big Wins',
        {},
        [],
      )
      expect(html).toContain('summary-content summary-content-single summary-content-completed-tasks')
    })

    it('should use jsBridge for submit/cancel and include click-through guard (no WebView unlock timer)', () => {
      const raw = `Mood: <mood>`
      const parsedQuestions = parseQuestions(raw)
      const html = buildReviewHTML(
        { moods: 'Calm,Busy' },
        parsedQuestions,
        raw.split('\n'),
        [],
        [],
        '2026-09-21',
        'day',
        [],
        'onReviewWindowAction',
        'Big Wins',
        {},
        [],
      )
      expect(html).toContain('Sending via jsBridge')
      expect(html).toContain('click-through guard')
      expect(html).toContain('CLICK_THROUGH_GUARD_MS')
      expect(html).not.toContain('UNLOCK_IF_STILL_OPEN_MS')
      expect(html).not.toContain('unlocking hasSentReviewAction after timeout')
      expect(html).toContain('x-callback fallback')
      // WKWebView rejects noteplan:// via location.href; jsBridge must be primary
      expect(html).toContain('unsupported URL')
    })

    it('should render a textarea for <lines> questions', () => {
      const raw = 'Learned<lines>'
      const parsedQuestions = parseQuestions(raw)
      const html = buildReviewHTML(
        { moods: 'Calm' },
        parsedQuestions,
        raw.split('\n'),
        [],
        [],
        '2026-09-24',
        'day',
        [],
        'onReviewWindowAction',
        'Big Wins',
        { q_0: 'first thing\nsecond thing' },
        [],
      )
      expect(html).toContain('Learned')
      expect(html).toContain('<textarea class="review-input" id="q_0"')
      expect(html).toContain('first thing\nsecond thing')
    })
  })

  describe('splitMergedSummaryDoneLinesIntoWinsAndOthers', () => {
    it('should split merged list after last leading win line', () => {
      const merged = [
        '* >> Win @done(2026-04-08)',
        'Plain @done(2026-04-08)',
      ]
      const { wins, others } = splitMergedSummaryDoneLinesIntoWinsAndOthers(merged)
      expect(wins).toEqual(['* >> Win @done(2026-04-08)'])
      expect(others).toEqual(['Plain @done(2026-04-08)'])
    })
  })

  describe('mergeUniqueSummaryDoneTaskLines', () => {
    it('should keep win order, drop duplicate keys, and omit lines matching carry-over text', () => {
      const wins = ['* >> A @done(2026-04-08)', '  * >> A @done(2026-04-08)  ']
      const rest = ['B @done(2026-04-08)', 'B @done(2026-04-08)']
      expect(mergeUniqueSummaryDoneTaskLines(wins, rest, [])).toEqual(['* >> A @done(2026-04-08)', 'B @done(2026-04-08)'])
      expect(
        mergeUniqueSummaryDoneTaskLines(['x @done'], ['y'], [{ content: 'x @done', isDone: false }]),
      ).toEqual(['y'])
    })

    it('should treat summaryTaskLineDedupeKey as trim-only', () => {
      expect(summaryTaskLineDedupeKey('  hello  ')).toBe('hello')
    })
  })

  describe('taskContentIsSummaryWin', () => {
    it('should treat >> after optional task marker and priorities as a win', () => {
      expect(taskContentIsSummaryWin('* >> Ship it @done(2026-04-08)')).toBe(true)
      expect(taskContentIsSummaryWin('>> Ship it @done(2026-04-08)')).toBe(true)
      expect(taskContentIsSummaryWin('! >> Ship @done(2026-04-08)')).toBe(true)
      expect(taskContentIsSummaryWin('Regular task @done(2026-04-08)')).toBe(false)
    })

    it('should treat #win / #bigwin as wins regardless of >>', () => {
      expect(taskContentIsSummaryWin('Launched #win @done(2026-04-08)')).toBe(true)
      expect(taskContentIsSummaryWin('Big thing #bigwin @done(2026-04-08)')).toBe(true)
    })

    it('should respect configured big-task marker style for exclamation priorities', () => {
      expect(taskContentIsSummaryWin('!!! Ship it @done(2026-04-08)', { bigTaskMarkerStyle: '!!! (priority 3)' })).toBe(true)
      expect(taskContentIsSummaryWin('!! Ship it @done(2026-04-08)', { bigTaskMarkerStyle: '!! (priority 2)' })).toBe(true)
      expect(taskContentIsSummaryWin('>> Ship it @done(2026-04-08)', { bigTaskMarkerStyle: '!! (priority 2)' })).toBe(false)
    })
  })

  describe('buildInitialReviewAnswersByFieldName', () => {
    it('should extract int, duration, boolean, mood, and string answers from review-style lines', () => {
      const config = {
        dailyReviewQuestions: `Health: @sleep(<duration>) @fruitveg(<int>) #bible<boolean> #stretches<boolean> #closedRings<boolean>
Work: @work(<int>) @1CB(<int>) @CRC(<int>)
Mood: <mood>
Gratitude: <string>
Not Great: <string>`,
      }
      const questions = parseQuestions(config.dailyReviewQuestions)
      const textLines = [
        'Not great: something not great',
        '### Journal',
        'Health: @sleep(7:32) @fruitveg(5) #bible #stretches #closedRings',
        'Work: @work(8) @1CB(1) @CRC(2)',
        'Mood: Calm',
        'Gratitude: Family time'
      ]
      const initial = buildInitialReviewAnswersByFieldName(questions, textLines)
      expect(initial.q_0).toBe('7:32')
      expect(initial.q_1).toBe('5')
      expect(initial.q_2).toBe('yes')
      expect(initial.q_3).toBe('yes')
      expect(initial.q_4).toBe('yes')
      expect(initial.q_5).toBe('8')
      expect(initial.q_6).toBe('1')
      expect(initial.q_7).toBe('2')
      expect(initial.q_8).toBe('Calm')
      expect(initial.q_9).toBe('Family time')
      expect(initial.q_10).toBe('something not great')
    })

    it('should pre-fill boolean tokens case-insensitively', () => {
      const questions = parseQuestions('#bible<boolean>')
      const initial = buildInitialReviewAnswersByFieldName(questions, ['Health: #Bible'])
      expect(initial.q_0).toBe('yes')
    })

    it('should include the last active paragraph (findEndOfActivePartOfNote is inclusive)', () => {
      const note = {
        paragraphs: [
          { type: 'title', content: '2026-09-24', headingLevel: 1, lineIndex: 0 },
          { type: 'text', content: 'Gratitude: last active line', headingLevel: -1, lineIndex: 1 },
        ],
      }
      expect(getParagraphLineContentsForReviewScan(note)).toEqual(['2026-09-24', 'Gratitude: last active line'])
    })

    it('should prefer the first matching line when several exist', () => {
      const config = { dailyReviewQuestions: 'Gratitude: <string>' }
      const questions = parseQuestions(config.dailyReviewQuestions)
      const lines = ['Gratitude: first', 'Gratitude: second']
      const initial = buildInitialReviewAnswersByFieldName(questions, lines)
      expect(initial.q_0).toBe('first')
    })

    it('should extract multiline bullets, checklists, and tasks for pre-fill', () => {
      const config = {
        dailyReviewQuestions: `Wins: <bullets>
Shop: <checklists>
Ship: <tasks>`,
      }
      const questions = parseQuestions(config.dailyReviewQuestions)
      const lines = [
        'Wins: - a\n- b',
        'Shop: + eggs\n+ milk',
        'Ship: * task one\n* task two',
      ]
      const initial = buildInitialReviewAnswersByFieldName(questions, lines)
      expect(initial.q_0).toBe('a\nb')
      expect(initial.q_1).toBe('eggs\nmilk')
      expect(initial.q_2).toBe('task one\ntask two')
    })

    it('should extract <lines> answers from all matching prefix lines', () => {
      const questions = parseQuestions('Learned<lines>')
      const lines = [
        'Learned: first thing',
        'Learned: second thing',
        'Learned: third thing',
        'Other: ignore',
      ]
      const initial = buildInitialReviewAnswersByFieldName(questions, lines)
      expect(initial.q_0).toBe('first thing\nsecond thing\nthird thing')
    })

    it('should extract duration answers from review-style lines', () => {
      const config = { dailyReviewQuestions: '@focus(<duration>)' }
      const questions = parseQuestions(config.dailyReviewQuestions)
      const lines = ['@focus(1:45)']
      const initial = buildInitialReviewAnswersByFieldName(questions, lines)
      expect(initial.q_0).toBe('1:45')
    })

    it('should extract token duration answers even when template segment has extra prefix text', () => {
      const config = { dailyReviewQuestions: 'Health: @sleep(<duration>) @fruitveg(<int>)' }
      const questions = parseQuestions(config.dailyReviewQuestions)
      const lines = ['@sleep(7:52)']
      const initial = buildInitialReviewAnswersByFieldName(questions, lines)
      expect(initial.q_0).toBe('7:52')
    })

    it('should convert numeric @sleep hours to duration when template expects <duration>', () => {
      const config = { dailyReviewQuestions: 'Health: @sleep(<duration>)' }
      const questions = parseQuestions(config.dailyReviewQuestions)
      expect(buildInitialReviewAnswersByFieldName(questions, ['Health: @sleep(7)']).q_0).toBe('7:00')
      expect(buildInitialReviewAnswersByFieldName(questions, ['Health: @sleep(7.5)']).q_0).toBe('7:30')
    })

    it('convertNumericHoursToDurationHHMM should map decimal hours to H:MM', () => {
      expect(convertNumericHoursToDurationHHMM('7')).toBe('7:00')
      expect(convertNumericHoursToDurationHHMM('7.5')).toBe('7:30')
      expect(convertNumericHoursToDurationHHMM('1.25')).toBe('1:15')
      expect(convertNumericHoursToDurationHHMM('bad')).toBe('')
    })

    it('should extract token int answers even when template segment has extra prefix text', () => {
      const config = { dailyReviewQuestions: 'Health: @sleep(<duration>) @fruitveg(<int>)' }
      const questions = parseQuestions(config.dailyReviewQuestions)
      const lines = ['@fruitveg(5)']
      const initial = buildInitialReviewAnswersByFieldName(questions, lines)
      expect(initial.q_1).toBe('5')
    })

    it('should extract token number answers even when template segment has extra prefix text', () => {
      const config = { dailyReviewQuestions: 'Stats: @weight(<number>)' }
      const questions = parseQuestions(config.dailyReviewQuestions)
      const lines = ['@weight(6.8)']
      const initial = buildInitialReviewAnswersByFieldName(questions, lines)
      expect(initial.q_0).toBe('6.8')
    })

    it('should extract free-text <string> after @token(<number>) when the note has only the string so far', () => {
      // Template: first segment is "Programming: @prog(<number>)", second is bare "<string>" with no prefix.
      // Note line may exist before the user ever filled @prog(...).
      const config = { dailyReviewQuestions: 'Programming: @prog(<number>) <string>' }
      const questions = parseQuestions(config.dailyReviewQuestions)
      expect(questions).toHaveLength(2)
      expect(questions[0].type).toBe('number')
      expect(questions[1].type).toBe('string')

      const lines = ["Programming: Things I've already noted."]
      const initial = buildInitialReviewAnswersByFieldName(questions, lines)
      expect(initial.q_0).toBeUndefined()
      expect(initial.q_1).toBe("Things I've already noted.")
    })

    it('should extract both @prog number and trailing <string> from a combined Programming line', () => {
      const config = { dailyReviewQuestions: 'Programming: @prog(<number>) <string>' }
      const questions = parseQuestions(config.dailyReviewQuestions)
      const lines = ["Programming: @prog(2.5) Things I've already noted."]
      const initial = buildInitialReviewAnswersByFieldName(questions, lines)
      expect(initial.q_0).toBe('2.5')
      expect(initial.q_1).toBe("Things I've already noted.")
    })

    it('should pre-fill <lines> from mixed Programming line, stripping @prog from the first row', () => {
      const questions = parseQuestions('Programming: @prog(<number>) <lines>')
      const lines = [
        'Programming: @prog(2.5) first note',
        'Programming: second note',
      ]
      const initial = buildInitialReviewAnswersByFieldName(questions, lines)
      expect(initial.q_0).toBe('2.5')
      expect(initial.q_1).toBe('first note\nsecond note')
    })
  })

  describe('buildOutputFromReviewWindowAnswers', () => {
    beforeEach(() => {
      global.Editor = { paragraphs: [] }
    })

    it('should build one line for a single string answer and append newline', () => {
      const raw = 'Gratitude: <string>'
      const parsedQuestions = parseQuestions(raw)
      const rawLines = raw.split('\n')
      const out = buildOutputFromReviewWindowAnswers(parsedQuestions, rawLines, '2026-03-27', 'day', { q_0: 'Family' })
      expect(out).toBe('Gratitude: Family\n')
    })

    it('should substitute <date> on template lines that have no questions', () => {
      const raw = 'For: <date>\nMood: <mood>'
      const parsedQuestions = parseQuestions(raw)
      const rawLines = raw.split('\n')
      const out = buildOutputFromReviewWindowAnswers(parsedQuestions, rawLines, '2026-W13', 'week', { q_0: 'Calm' })
      expect(out).toBe('For: 2026-W13\nMood: Calm\n')
    })

    it('should substitute <datenext> for the following period (weekly rollover)', () => {
      const raw = 'Next: <datenext>\nMood: <mood>'
      const parsedQuestions = parseQuestions(raw)
      const rawLines = raw.split('\n')
      const out = buildOutputFromReviewWindowAnswers(parsedQuestions, rawLines, '2024-W52', 'week', { q_0: 'Calm' })
      expect(out).toBe('Next: 2025-W01\nMood: Calm\n')
    })

    it('should substitute <nextdate> like <datenext>', () => {
      const raw = 'Next: <nextdate>\nMood: <mood>'
      const parsedQuestions = parseQuestions(raw)
      const rawLines = raw.split('\n')
      const out = buildOutputFromReviewWindowAnswers(parsedQuestions, rawLines, '2024-W52', 'week', { q_0: 'Calm' })
      expect(out).toBe('Next: 2025-W01\nMood: Calm\n')
    })

    it('should strip presentation delimiters before substituting <date>', () => {
      const raw = 'Period: <date> || (review)'
      const parsedQuestions = parseQuestions(raw)
      const rawLines = raw.split('\n')
      const out = buildOutputFromReviewWindowAnswers(parsedQuestions, rawLines, '2026-03', 'month', {})
      expect(out).toBe('Period: 2026-03 (review)\n')
    })

    it('should join multiple answers on the same line with a single space', () => {
      const raw = 'Health: @sleep(<int>) @fruitveg(<int>)'
      const parsedQuestions = parseQuestions(raw)
      const rawLines = raw.split('\n')
      const out = buildOutputFromReviewWindowAnswers(parsedQuestions, rawLines, '2026-03-27', 'day', {
        q_0: '7',
        q_1: '3',
      })
      expect(out).toBe('Health: @sleep(7) @fruitveg(3)\n')
    })

    it('should keep line label and free-text string when @prog number is empty', () => {
      const raw = 'Programming: @prog(<number>) <string>'
      const parsedQuestions = parseQuestions(raw)
      const rawLines = raw.split('\n')
      const out = buildOutputFromReviewWindowAnswers(parsedQuestions, rawLines, '2026-03-27', 'day', {
        q_1: "Things I've already noted.",
      })
      expect(out).toBe("Programming: Things I've already noted.\n")
    })

    it('should combine @prog number and free-text string on the Programming line', () => {
      const raw = 'Programming: @prog(<number>) <string>'
      const parsedQuestions = parseQuestions(raw)
      const rawLines = raw.split('\n')
      const out = buildOutputFromReviewWindowAnswers(parsedQuestions, rawLines, '2026-03-27', 'day', {
        q_0: '2.5',
        q_1: "Things I've already noted.",
      })
      expect(out).toBe("Programming: @prog(2.5) Things I've already noted.\n")
    })

    it('should keep line label when only a later @token segment is answered', () => {
      const raw = 'Health: @sleep(<int>) @fruitveg(<int>)'
      const parsedQuestions = parseQuestions(raw)
      const rawLines = raw.split('\n')
      const out = buildOutputFromReviewWindowAnswers(parsedQuestions, rawLines, '2026-03-27', 'day', {
        q_1: '3',
      })
      expect(out).toBe('Health: @fruitveg(3)\n')
    })

    it('should substitute answers into <integer> segments like <int>', () => {
      const raw = 'Count: <integer>'
      const parsedQuestions = parseQuestions(raw)
      const rawLines = raw.split('\n')
      const out = buildOutputFromReviewWindowAnswers(parsedQuestions, rawLines, '2026-03-27', 'day', { q_0: '42' })
      expect(out).toBe('Count: 42\n')
    })

    it('should write <number> answer 0 (not treat it as empty)', () => {
      const raw = 'Stats: @weight(<number>)'
      const parsedQuestions = parseQuestions(raw)
      const rawLines = raw.split('\n')
      const out = buildOutputFromReviewWindowAnswers(parsedQuestions, rawLines, '2026-03-27', 'day', { q_0: '0' })
      expect(out).toBe('Stats: @weight(0)\n')
    })

    it('should substitute <NUMBER> tags case-insensitively', () => {
      const raw = 'Stats: @weight(<NUMBER>)'
      const parsedQuestions = parseQuestions(raw)
      const rawLines = raw.split('\n')
      const out = buildOutputFromReviewWindowAnswers(parsedQuestions, rawLines, '2026-03-27', 'day', { q_0: '6.8' })
      expect(out).toBe('Stats: @weight(6.8)\n')
    })

    it('should output duration answers in [H]H:MM format', () => {
      const raw = '@focus(<duration>)'
      const parsedQuestions = parseQuestions(raw)
      const rawLines = raw.split('\n')
      const out = buildOutputFromReviewWindowAnswers(parsedQuestions, rawLines, '2026-03-27', 'day', { q_0: '1:30' })
      expect(out).toBe('@focus(1:30)\n')
    })

    it('should output duration answers when user enters decimal hours', () => {
      const raw = 'Health: @sleep(<duration>)'
      const parsedQuestions = parseQuestions(raw)
      const rawLines = raw.split('\n')
      const out = buildOutputFromReviewWindowAnswers(parsedQuestions, rawLines, '2026-03-27', 'day', { q_0: '7.5' })
      expect(out).toBe('Health: @sleep(7:30)\n')
    })

    it('should omit invalid duration answers', () => {
      const raw = '@focus(<duration>)'
      const parsedQuestions = parseQuestions(raw)
      const rawLines = raw.split('\n')
      const out = buildOutputFromReviewWindowAnswers(parsedQuestions, rawLines, '2026-03-27', 'day', { q_0: '1:75' })
      expect(out).toBe('')
    })

    it('should combine multiline bullet answers with newlines (inline tag replacement keeps prefix)', () => {
      const raw = 'Wins: <bullets>'
      const parsedQuestions = parseQuestions(raw)
      const rawLines = raw.split('\n')
      const out = buildOutputFromReviewWindowAnswers(parsedQuestions, rawLines, '2026-03-27', 'day', { q_0: 'first win\nsecond win' })
      expect(out).toBe('Wins:\n- first win\n- second win\n')
    })

    it('should combine multiline checklist answers with newlines (inline tag replacement keeps prefix)', () => {
      const raw = 'Shop: <checklists>'
      const parsedQuestions = parseQuestions(raw)
      const rawLines = raw.split('\n')
      const out = buildOutputFromReviewWindowAnswers(parsedQuestions, rawLines, '2026-03-27', 'day', { q_0: 'eggs\nmilk' })
      expect(out).toBe('Shop:\n+ eggs\n+ milk\n')
    })

    it('should combine multiline task answers with newlines (inline tag replacement keeps prefix)', () => {
      const raw = 'Ship: <tasks>'
      const parsedQuestions = parseQuestions(raw)
      const rawLines = raw.split('\n')
      const out = buildOutputFromReviewWindowAnswers(parsedQuestions, rawLines, '2026-03-27', 'day', { q_0: 'task one\ntask two' })
      expect(out).toBe('Ship:\n* task one\n* task two\n')
    })

    it('should prefix each <lines> answer with the label and a colon', () => {
      const raw = 'Learned<lines>'
      const parsedQuestions = parseQuestions(raw)
      const rawLines = raw.split('\n')
      const out = buildOutputFromReviewWindowAnswers(parsedQuestions, rawLines, '2026-03-27', 'day', {
        q_0: 'first thing\nsecond thing\nthird thing',
      })
      expect(out).toBe('Learned: first thing\nLearned: second thing\nLearned: third thing\n')
    })

    it('should prefix each Programming: <lines> row (not only the first)', () => {
      const raw = 'Programming: <lines>'
      const parsedQuestions = parseQuestions(raw)
      expect(parsedQuestions[0].type).toBe('lines')
      const out = buildOutputFromReviewWindowAnswers(parsedQuestions, raw.split('\n'), '2026-09-24', 'day', {
        q_0: "Got Cursor to fix lots of small bugs in Periodic Reviews, and added the <lines> type.\nGot Cursor to rewrite Statistic's \"Note Counts\" to write to a note instead.",
      })
      expect(out).toBe(
        "Programming: Got Cursor to fix lots of small bugs in Periodic Reviews, and added the <lines> type.\nProgramming: Got Cursor to rewrite Statistic's \"Note Counts\" to write to a note instead.\n",
      )
    })

    it('should prefix each <lines> row from Programming: @prog(<number>) <lines> even when @prog is empty', () => {
      const raw = 'Programming: @prog(<number>) <lines>'
      const parsedQuestions = parseQuestions(raw)
      expect(parsedQuestions).toHaveLength(2)
      const out = buildOutputFromReviewWindowAnswers(parsedQuestions, raw.split('\n'), '2026-09-24', 'day', {
        q_1: "Got Cursor to fix lots of small bugs in Periodic Reviews, and added the <lines> type.\nGot Cursor to rewrite Statistic's \"Note Counts\" to write to a note instead.",
      })
      expect(out).toBe(
        "Programming: Got Cursor to fix lots of small bugs in Periodic Reviews, and added the <lines> type.\nProgramming: Got Cursor to rewrite Statistic's \"Note Counts\" to write to a note instead.\n",
      )
    })

    it('should write a single <lines> row on the same line as intervening @prog(<number>)', () => {
      const raw = 'Programming: @prog(<number>) <lines>'
      const parsedQuestions = parseQuestions(raw)
      const out = buildOutputFromReviewWindowAnswers(parsedQuestions, raw.split('\n'), '2026-09-24', 'day', {
        q_0: '2.5',
        q_1: "Things I've already noted.",
      })
      expect(out).toBe("Programming: @prog(2.5) Things I've already noted.\n")
    })

    it('should keep intervening @prog on the first <lines> row and prefix further rows', () => {
      const raw = 'Programming: @prog(<number>) <lines>'
      const parsedQuestions = parseQuestions(raw)
      const out = buildOutputFromReviewWindowAnswers(parsedQuestions, raw.split('\n'), '2026-09-24', 'day', {
        q_0: '2.5',
        q_1: 'first note\nsecond note',
      })
      expect(out).toBe('Programming: @prog(2.5) first note\nProgramming: second note\n')
    })

    it('should write a single <lines> row on the same line as intervening <int>', () => {
      const raw = 'Count: <int> <lines>'
      const parsedQuestions = parseQuestions(raw)
      const out = buildOutputFromReviewWindowAnswers(parsedQuestions, raw.split('\n'), '2026-09-24', 'day', {
        q_0: '3',
        q_1: 'widgets shipped',
      })
      expect(out).toBe('Count: 3 widgets shipped\n')
    })

    it('should skip empty <lines> answers and treat Learned: <lines> the same as Learned<lines>', () => {
      const parsedQuestions = parseQuestions('Learned: <lines>')
      const out = buildOutputFromReviewWindowAnswers(parsedQuestions, ['Learned: <lines>'], '2026-03-27', 'day', {
        q_0: 'first thing\n\nsecond thing\n',
      })
      expect(out).toBe('Learned: first thing\nLearned: second thing\n')
    })

    it('should emit boolean tag when answer is true', () => {
      const raw = '#bible<boolean>'
      const parsedQuestions = parseQuestions(raw)
      const rawLines = raw.split('\n')
      const out = buildOutputFromReviewWindowAnswers(parsedQuestions, rawLines, '2026-03-27', 'day', { q_0: true })
      expect(out).toBe('#bible\n')
    })

    it('should omit line when boolean answer is false', () => {
      const raw = '#bible<boolean>'
      const parsedQuestions = parseQuestions(raw)
      const rawLines = raw.split('\n')
      const out = buildOutputFromReviewWindowAnswers(parsedQuestions, rawLines, '2026-03-27', 'day', { q_0: false })
      expect(out).toBe('')
    })

    it('should inject periodString after answers when the template line still contains <date>', () => {
      const parsedQuestions = [
        { question: 'Report', type: 'string', originalLine: 'Report <date>: <string>', lineIndex: 0 },
      ]
      const rawLines = ['Report <date>: <string>']
      const out = buildOutputFromReviewWindowAnswers(parsedQuestions, rawLines, '2026-Q1', 'quarter', { q_0: 'done' })
      expect(out).toBe('Report 2026-Q1: done\n')
    })

    it('should use submitted window answers even when the open note contains similar text', () => {
      const raw = 'Gratitude test: <string>'
      const parsedQuestions = parseQuestions(raw)
      const rawLines = raw.split('\n')
      global.Editor = {
        paragraphs: [{ content: 'Gratitude test: from note' }],
      }
      const out = buildOutputFromReviewWindowAnswers(parsedQuestions, rawLines, '2026-03-27', 'day', { q_0: 'from window' })
      expect(out).toBe('Gratitude test: from window\n')
    })

    it('should return empty string when there are no answers and no <date> lines', () => {
      const raw = 'Note: <string>'
      const parsedQuestions = parseQuestions(raw)
      const rawLines = raw.split('\n')
      const out = buildOutputFromReviewWindowAnswers(parsedQuestions, rawLines, '2026-03-27', 'day', {})
      expect(out).toBe('')
    })
  })

  describe('string upsert helpers', () => {
    it('should derive stable match key from a parsed <string> question', () => {
      const parsed = parseQuestions('Gratitude: <string>')
      expect(getStringQuestionMatchKeyFromParsedQuestion(parsed[0])).toBe('gratitude:')
    })

    it('should return a matching key from an output line', () => {
      const parsed = parseQuestions('Gratitude: <string>\nLearn: <string>')
      const key = getStringQuestionMatchKeyFromOutputLine('Gratitude: new answer', parsed)
      expect(key).toBe('gratitude:')
    })

    it('should return template-line key for mixed typed lines', () => {
      const parsed = parseQuestions('Health: @sleep(<duration>) @fruitveg(<int>) || #waterlitre <boolean>')
      // Prefer the static line label so notes without every @token still match for upsert.
      expect(getTemplateLineUpsertKey(parsed, 0)).toBe('health:')
      expect(getTemplateLineUpsertKeyFromOutputLine('Health: @sleep(7:30) @fruitveg(5) #waterlitre', parsed)).toBe('health:')
      expect(getTemplateLineUpsertKeyFromOutputLine("Programming: Things I've already noted.", parseQuestions('Programming: @prog(<number>) <string>'))).toBe('programming:')
    })

    it('should return a prefix upsert key for <lines> output', () => {
      const parsed = parseQuestions('Learned<lines>')
      expect(getTemplateLineUpsertKey(parsed, 0)).toBe('learned:')
      expect(getTemplateLineUpsertKeyFromOutputLine('Learned: first thing', parsed)).toBe('learned:')
    })

    it('should return boolean clear directives for unchecked booleans', () => {
      const parsed = parseQuestions('Health: @sleep(<duration>) || #waterlitre <boolean> || #bible <boolean>')
      const directives = getBooleanClearDirectivesFromAnswers(parsed, {
        q_0: '7:00',
        q_1: false,
        q_2: true,
      })
      expect(directives.length).toBe(1)
      expect(directives[0].lineKey).toBe('health:')
      expect(directives[0].tokensToClear).toEqual(['#waterlitre'])
    })

    it('should return clear directives for unchecked non-hashtag boolean question text', () => {
      const parsed = parseQuestions('Health: @sleep(<duration>) || Did stretches<boolean>')
      const directives = getBooleanClearDirectivesFromAnswers(parsed, {
        q_0: '7:00',
        q_1: false,
      })
      expect(directives.length).toBe(1)
      expect(directives[0].lineKey).toBe('health:')
      expect(directives[0].tokensToClear).toEqual(['Did stretches'])
    })

    it('mergeTemplateAnswerLineIntoExistingLine should append new @token and preserve unrelated text', () => {
      const parsed = parseQuestions('Health: @addme(<int>)')
      const merged = mergeTemplateAnswerLineIntoExistingLine(
        'Health: @existing(1234) with other text',
        'Health: @addme(222)',
        parsed,
        'health:',
      )
      expect(merged).toBe('Health: @existing(1234) with other text @addme(222)')
    })

    it('mergeTemplateAnswerLineIntoExistingLine should replace @token when template reuses the same mention', () => {
      const parsed = parseQuestions('Health: @existing(<int>) @addme(<int>)')
      const merged = mergeTemplateAnswerLineIntoExistingLine(
        'Health: @existing(1234) with other text',
        'Health: @existing(999) @addme(222)',
        parsed,
        'health:',
      )
      expect(merged).toBe('Health: @existing(999) with other text @addme(222)')
    })

    it('mergeTemplateAnswerLineIntoExistingLine should replace only the template @token when answer omits other fields', () => {
      const parsed = parseQuestions('Health: @existing(<int>) @addme(<int>)')
      const merged = mergeTemplateAnswerLineIntoExistingLine(
        'Health: @existing(1234) with other text',
        'Health: @addme(222)',
        parsed,
        'health:',
      )
      expect(merged).toBe('Health: @existing(1234) with other text @addme(222)')
    })
  })

  describe('partitionReviewAnswerLinesForMixedUpsert', () => {
    it('should update existing matching <string> line and append unmatched lines', () => {
      const parsedQuestions = parseQuestions('Gratitude: <string>\nLearn: <string>')
      const paragraphs = [
        { type: 'title', content: 'Review', lineIndex: 2, headingLevel: 2 },
        { type: 'text', content: 'Gratitude: old', lineIndex: 3 },
        { type: 'text', content: 'Other note line', lineIndex: 4 },
        { type: 'title', content: 'Next Section', lineIndex: 5, headingLevel: 2 },
      ]
      const answerLines = ['Gratitude: new', 'Learn: new']
      const { updates, appendLines } = partitionReviewAnswerLinesForMixedUpsert(
        paragraphs,
        'Review',
        answerLines,
        parsedQuestions,
      )
      expect(updates.length).toBe(1)
      expect(updates[0].para.lineIndex).toBe(3)
      expect(updates[0].content).toBe('Gratitude: new')
      expect(appendLines).toEqual(['Learn: new'])
    })

    it('should update existing <lines> rows in order and append extra lines', () => {
      const parsedQuestions = parseQuestions('Learned<lines>')
      const paragraphs = [
        { type: 'title', content: 'Journal', lineIndex: 0, headingLevel: 2 },
        { type: 'text', content: 'Learned: old first', lineIndex: 1 },
        { type: 'text', content: 'Learned: old second', lineIndex: 2 },
      ]
      const answerLines = ['Learned: first thing', 'Learned: second thing', 'Learned: third thing']
      const { updates, appendLines } = partitionReviewAnswerLinesForMixedUpsert(
        paragraphs,
        'Journal',
        answerLines,
        parsedQuestions,
      )
      expect(updates.map((u) => u.content)).toEqual(['Learned: first thing', 'Learned: second thing'])
      expect(appendLines).toEqual(['Learned: third thing'])
    })

    it('should upsert mixed Health line and clear unchecked boolean tokens, including || separators', () => {
      const raw = 'Health: @sleep(<duration>) @fruitveg(<int>) || #waterlitre <boolean> || #bible <boolean>'
      const parsedQuestions = parseQuestions(raw)
      const directives = getBooleanClearDirectivesFromAnswers(parsedQuestions, {
        q_0: '7:20',
        q_1: '4',
        q_2: false,
        q_3: true,
      })
      const paragraphs = [
        { type: 'title', content: 'Review', lineIndex: 2, headingLevel: 2 },
        { type: 'text', content: 'Health: @sleep(6:30) @fruitveg(2) #waterlitre #bible', lineIndex: 3 },
        { type: 'title', content: 'Next Section', lineIndex: 5, headingLevel: 2 },
      ]
      const answerLines = ['Health: @sleep(7:20) @fruitveg(4) #bible']
      const { updates, appendLines } = partitionReviewAnswerLinesForMixedUpsert(
        paragraphs,
        'Review',
        answerLines,
        parsedQuestions,
        directives,
      )
      expect(updates.length).toBe(1)
      expect(updates[0].content).toBe('Health: @sleep(7:20) @fruitveg(4) #bible')
      expect(appendLines).toEqual([])
    })

    it('should upsert mixed Health line and clear unchecked boolean tokens, WITHOUT || separators, and varying order', () => {
      const raw = 'Health: @sleep(<duration>) @fruitveg(<int>)  #waterlitre<boolean> <boolean>#bible'
      const parsedQuestions = parseQuestions(raw)
      const directives = getBooleanClearDirectivesFromAnswers(parsedQuestions, {
        q_0: '7:20',
        q_1: '4',
        q_2: false,
        q_3: true,
      })
      const paragraphs = [
        { type: 'title', content: 'Review', lineIndex: 2, headingLevel: 2 },
        { type: 'text', content: 'Health: @sleep(6:30) @fruitveg(2) #waterlitre #bible', lineIndex: 3 },
        { type: 'title', content: 'Next Section', lineIndex: 5, headingLevel: 2 },
      ]
      const answerLines = ['Health: @sleep(7:20) @fruitveg(4) #bible']
      const { updates, appendLines } = partitionReviewAnswerLinesForMixedUpsert(
        paragraphs,
        'Review',
        answerLines,
        parsedQuestions,
        directives,
      )
      expect(updates.length).toBe(1)
      expect(updates[0].content).toBe('Health: @sleep(7:20) @fruitveg(4) #bible')
      expect(appendLines).toEqual([])
    })

    it('should clear unchecked boolean token from existing mixed line even when no non-boolean answers are emitted', () => {
      const raw = 'Health: @sleep(<duration>) || #waterlitre <boolean>'
      const parsedQuestions = parseQuestions(raw)
      const directives = getBooleanClearDirectivesFromAnswers(parsedQuestions, {
        q_1: false,
      })
      const paragraphs = [
        { type: 'title', content: 'Review', lineIndex: 2, headingLevel: 2 },
        { type: 'text', content: 'Health: @sleep(6:30) #waterlitre', lineIndex: 3 },
        { type: 'title', content: 'Next Section', lineIndex: 5, headingLevel: 2 },
      ]
      const { updates, appendLines } = partitionReviewAnswerLinesForMixedUpsert(
        paragraphs,
        'Review',
        [],
        parsedQuestions,
        directives,
      )
      expect(updates.length).toBe(1)
      expect(updates[0].content).toBe('Health: @sleep(6:30)')
      expect(appendLines).toEqual([])
    })

    it('should clear unchecked non-hashtag boolean phrase from existing mixed line', () => {
      const raw = 'Health: @sleep(<duration>) || Did stretches<boolean>'
      const parsedQuestions = parseQuestions(raw)
      const directives = getBooleanClearDirectivesFromAnswers(parsedQuestions, {
        q_1: false,
      })
      const paragraphs = [
        { type: 'title', content: 'Review', lineIndex: 2, headingLevel: 2 },
        { type: 'text', content: 'Health: @sleep(6:30) Did stretches', lineIndex: 3 },
        { type: 'title', content: 'Next Section', lineIndex: 5, headingLevel: 2 },
      ]
      const { updates } = partitionReviewAnswerLinesForMixedUpsert(
        paragraphs,
        'Review',
        [],
        parsedQuestions,
        directives,
      )
      expect(updates.length).toBe(1)
      expect(updates[0].content).toBe('Health: @sleep(6:30)')
    })

    it('should preserve unrelated @tokens and free text when upserting a partial template line', () => {
      const raw = 'Health: @addme(<int>)'
      const parsedQuestions = parseQuestions(raw)
      const paragraphs = [
        { type: 'title', content: 'Review', lineIndex: 2, headingLevel: 2 },
        { type: 'text', content: 'Health: @existing(1234) with other text', lineIndex: 3 },
        { type: 'title', content: 'Next Section', lineIndex: 5, headingLevel: 2 },
      ]
      const answerLines = ['Health: @addme(222)']
      const { updates, appendLines } = partitionReviewAnswerLinesForMixedUpsert(
        paragraphs,
        'Review',
        answerLines,
        parsedQuestions,
      )
      expect(updates.length).toBe(1)
      expect(updates[0].content).toBe('Health: @existing(1234) with other text @addme(222)')
      expect(appendLines).toEqual([])
    })

    it('should overwrite an existing @token when the template uses the same mention', () => {
      const raw = 'Health: @existing(<int>) @addme(<int>)'
      const parsedQuestions = parseQuestions(raw)
      const paragraphs = [
        { type: 'title', content: 'Review', lineIndex: 2, headingLevel: 2 },
        { type: 'text', content: 'Health: @existing(1234) with other text', lineIndex: 3 },
        { type: 'title', content: 'Next Section', lineIndex: 5, headingLevel: 2 },
      ]
      const answerLines = ['Health: @existing(999) @addme(222)']
      const { updates } = partitionReviewAnswerLinesForMixedUpsert(paragraphs, 'Review', answerLines, parsedQuestions)
      expect(updates[0].content).toBe('Health: @existing(999) with other text @addme(222)')
    })

    it('should upsert numeric @sleep hours into duration format on save', () => {
      const raw = 'Health: @sleep(<duration>)'
      const parsedQuestions = parseQuestions(raw)
      const paragraphs = [
        { type: 'title', content: 'Review', lineIndex: 2, headingLevel: 2 },
        { type: 'text', content: 'Health: @sleep(7.5) with other text', lineIndex: 3 },
        { type: 'title', content: 'Next Section', lineIndex: 5, headingLevel: 2 },
      ]
      const answerLines = ['Health: @sleep(7:30)']
      const { updates } = partitionReviewAnswerLinesForMixedUpsert(paragraphs, 'Review', answerLines, parsedQuestions)
      expect(updates[0].content).toBe('Health: @sleep(7:30) with other text')
    })
  })

  describe('closePeriodicReviewWindow', () => {
    it('should close an htmlWindow whose customId contains period-review', () => {
      const close = jest.fn()
      const htmlWindowsWas = global.NotePlan?.htmlWindows
      const editorsWas = global.NotePlan?.editors
      global.NotePlan = { htmlWindows: [{ customId: 'jgclark.PeriodicReviews.period-review', id: 'win-1', close }], editors: [] }
      // Simulate successful close: after close(), window list is empty when find runs again
      close.mockImplementation(() => {
        global.NotePlan.htmlWindows = []
      })
      const result = closePeriodicReviewWindow()
      expect(close).toHaveBeenCalledTimes(1)
      expect(result).toBe(true)
      global.NotePlan = { htmlWindows: htmlWindowsWas ?? [], editors: editorsWas ?? [] }
    })

    it('should close an editor window whose customId contains period-review when no htmlWindow matches', () => {
      const close = jest.fn()
      close.mockImplementation(() => {
        global.NotePlan.editors = []
      })
      global.NotePlan = { htmlWindows: [], editors: [{ customId: 'jgclark.PeriodicReviews.period-review-split', id: 'ed-1', close }] }
      const result = closePeriodicReviewWindow()
      expect(close).toHaveBeenCalledTimes(1)
      expect(result).toBe(true)
    })

    it('should schedule deferred close via openURL when window remains after close()', () => {
      const close = jest.fn()
      const openURL = jest.fn()
      const stickyWindow = { customId: 'jgclark.PeriodicReviews.period-review', id: 'win-sticky', close }
      global.NotePlan = { htmlWindows: [stickyWindow], editors: [], openURL }
      const result = closePeriodicReviewWindow(true)
      expect(close).toHaveBeenCalledTimes(1)
      expect(result).toBe(false)
      expect(openURL).toHaveBeenCalledTimes(1)
      expect(openURL.mock.calls[0][0]).toContain('closePeriodicReviewWindow')
    })

    it('should treat a cached htmlWindow with isVisible false as already closed', () => {
      const close = jest.fn()
      const openURL = jest.fn()
      global.NotePlan = {
        htmlWindows: [{ customId: 'jgclark.PeriodicReviews.period-review', id: 'win-cached', close, isVisible: false }],
        editors: [],
        openURL,
      }
      expect(closePeriodicReviewWindow(false)).toBe(true)
      expect(close).not.toHaveBeenCalled()
      expect(openURL).not.toHaveBeenCalled()
    })

    it('should call close() only once even if the window stays in htmlWindows', () => {
      const close = jest.fn()
      const openURL = jest.fn()
      const stickyWindow = { customId: 'jgclark.PeriodicReviews.period-review', id: 'win-sticky', close, isVisible: true }
      global.NotePlan = { htmlWindows: [stickyWindow], editors: [], openURL }
      const result = closePeriodicReviewWindow(false)
      expect(close).toHaveBeenCalledTimes(1)
      expect(result).toBe(false)
      expect(openURL).not.toHaveBeenCalled()
    })

    it('should return true without throwing when no review window is open', () => {
      const openURL = jest.fn()
      global.NotePlan = { htmlWindows: [], editors: [], openURL }
      expect(closePeriodicReviewWindow(false)).toBe(true)
      expect(openURL).not.toHaveBeenCalled()
    })

    it('should not schedule deferred close when allowDeferredRetry is false', () => {
      const close = jest.fn()
      const openURL = jest.fn()
      const stickyWindow = { customId: 'jgclark.PeriodicReviews.period-review', id: 'win-sticky', close }
      global.NotePlan = { htmlWindows: [stickyWindow], editors: [], openURL }
      const result = closePeriodicReviewWindow(false)
      expect(close).toHaveBeenCalledTimes(1)
      expect(result).toBe(false)
      expect(openURL).not.toHaveBeenCalled()
    })
  })

  describe('resolveCalendarNoteForPeriodTitle', () => {
    const originalCalendarNotes = DataStore.calendarNotes
    const originalByDateString = DataStore.calendarNoteByDateString

    afterEach(() => {
      DataStore.calendarNotes = originalCalendarNotes
      DataStore.calendarNoteByDateString = originalByDateString
    })

    it('should return the calendar note with matching title from DataStore.calendarNotes', () => {
      const note = { title: '2026-09-24', type: 'Calendar', filename: '20260924.md' }
      DataStore.calendarNotes = [note]
      DataStore.calendarNoteByDateString = jest.fn()
      expect(resolveCalendarNoteForPeriodTitle('2026-09-24', 'day')).toBe(note)
      expect(DataStore.calendarNoteByDateString).not.toHaveBeenCalled()
    })

    it('should use calendarNoteByDateString when the note is not already loaded', () => {
      const created = { title: '2026-09-25', type: 'Calendar', filename: '20260925.md' }
      DataStore.calendarNotes = []
      DataStore.calendarNoteByDateString = jest.fn().mockReturnValue(created)
      expect(resolveCalendarNoteForPeriodTitle('2026-09-25', 'day')).toBe(created)
      expect(DataStore.calendarNoteByDateString).toHaveBeenCalledWith('2026-09-25')
    })

    it('should not write to a mismatched Editor when the period note cannot be found', () => {
      DataStore.calendarNotes = []
      DataStore.calendarNoteByDateString = jest.fn().mockReturnValue(null)
      global.Editor = { title: 'Some other note', paragraphs: [] }
      expect(resolveCalendarNoteForPeriodTitle('2026-09-24', 'day')).toBeFalsy()
    })
  })

  describe('planning helpers', () => {
    it('buildNextPlanSectionHeadingTitle should format review-window planning block title', () => {
      expect(buildNextPlanSectionHeadingTitle('Top 3 Wins', 'week')).toBe('Planning: Top 3 Wins for the next week')
      expect(buildNextPlanSectionHeadingTitle('Big 3 Rocks', 'day')).toBe('Planning: Big 3 Rocks for the next day')
      expect(buildNextPlanSectionHeadingTitle('Goals', 'quarter')).toBe('Planning: Goals for the next quarter')
      expect(buildNextPlanSectionHeadingTitle('', 'day')).toBe('Planning for the next day')
      expect(buildNextPlanSectionHeadingTitle('  ', 'week')).toBe('Planning for the next week')
    })

    it('buildNextPeriodNotePlanSectionHeadingTitle should use plan name and target period calendar title', () => {
      expect(buildNextPeriodNotePlanSectionHeadingTitle('Top 3 Wins', '2026-W14')).toBe('Top 3 Wins for 2026-W14')
      expect(buildNextPeriodNotePlanSectionHeadingTitle('Big Rocks', '2026-04-04')).toBe('Big Rocks for 2026-04-04')
      expect(buildNextPeriodNotePlanSectionHeadingTitle('Goals', '2026-Q2')).toBe('Goals for 2026-Q2')
      expect(buildNextPeriodNotePlanSectionHeadingTitle('', '2026-04-04')).toBe('')
      expect(buildNextPeriodNotePlanSectionHeadingTitle('  ', '2026-W14')).toBe('')
    })

    it('getPlanItemsNameForPeriodType should be blank when missing, null, or empty', () => {
      expect(getPlanItemsNameForPeriodType({}, 'day')).toBe('')
      expect(getPlanItemsNameForPeriodType({}, 'week')).toBe('')
      expect(getPlanItemsNameForPeriodType({ dayPlanItemsName: null }, 'day')).toBe('')
      const custom = { weekPlanItemsName: 'Wins' }
      expect(getPlanItemsNameForPeriodType(custom, 'week')).toBe('Wins')
      expect(getPlanItemsNameForPeriodType({ dayPlanItemsName: '' }, 'day')).toBe('')
      expect(getPlanItemsNameForPeriodType({ dayPlanItemsName: '  ' }, 'day')).toBe('')
      expect(getPlanItemsNameForPeriodType({ weekPlanItemsName: '' }, 'week')).toBe('')
      expect(getPlanItemsNameForPeriodType({ dayPlanItemsName: 'Big Wins' }, 'day')).toBe('Big Wins')
    })

    it('normalizePlanningTaskLinesFromForm should strip only the configured marker', () => {
      expect(normalizePlanningTaskLinesFromForm('', '>>')).toEqual([])
      expect(normalizePlanningTaskLinesFromForm('  a  \n\n* >> b', '>>')).toEqual(['a', 'b'])
      expect(normalizePlanningTaskLinesFromForm('>> solo', '>>')).toEqual(['solo'])
      expect(normalizePlanningTaskLinesFromForm('!!! p3', '>>')).toEqual(['!!! p3'])
      expect(normalizePlanningTaskLinesFromForm('!! p2', '>>')).toEqual(['!! p2'])
      expect(normalizePlanningTaskLinesFromForm('!!! p3', '!!!')).toEqual(['p3'])
      expect(normalizePlanningTaskLinesFromForm('!! p2', '!!')).toEqual(['p2'])
    })

    it('normalizePlanningTaskLinesFromForm should split into multiple lines on \n', () => {
      expect(normalizePlanningTaskLinesFromForm('Have useful conversations.\nHave people receive Gift of Tongues.', '>>')).toEqual([
        'Have useful conversations.',
        'Have people receive Gift of Tongues.',
      ])
    })

    it('should resolve marker and numeric priority from bigTaskMarkerStyle setting', () => {
      expect(getBigTaskMarkerFromConfig({})).toBe('>>')
      expect(getBigTaskPriorityFromConfig({})).toBe(4)
      expect(getBigTaskMarkerFromConfig({ bigTaskMarkerStyle: '!!! (priority 3)' })).toBe('!!!')
      expect(getBigTaskPriorityFromConfig({ bigTaskMarkerStyle: '!!! (priority 3)' })).toBe(3)
      expect(getBigTaskMarkerFromConfig({ bigTaskMarkerStyle: '!! (priority 2)' })).toBe('!!')
      expect(getBigTaskPriorityFromConfig({ bigTaskMarkerStyle: '!! (priority 2)' })).toBe(2)
    })

    it('formatPlannedItemLineForNextNote should apply required marker prefix + optional suffix with sensible spacing', () => {
      expect(formatPlannedItemLineForNextNote('foo', '>> ', '#win')).toBe('>> foo #win')
      expect(formatPlannedItemLineForNextNote('foo', '>> ', null)).toBe('>> foo')
      expect(formatPlannedItemLineForNextNote('foo', '>>', '#win')).toBe('>> foo #win')
      expect(formatPlannedItemLineForNextNote('foo', '!!', '')).toBe('!! foo')
    })

    it('getEffectivePlannedItemAffixes should default missing suffix to #win and treat blank suffix as disabled', () => {
      expect(getEffectivePlannedItemAffixes({})).toEqual({ suffix: '#win' })
      expect(
        getEffectivePlannedItemAffixes({
          plannedItemsSuffix: '',
        }),
      ).toEqual({
        suffix: null,
      })
      expect(
        getEffectivePlannedItemAffixes({
          plannedItemsSuffix: '#win',
        }),
      ).toEqual({
        suffix: '#win',
      })
    })

    it('extractPlanSectionItems should read open and done tasks under matching H2', () => {
      const heading = 'Top 3 Wins for the next week'
      const note = {
        paragraphs: [
          { type: 'title', headingLevel: 2, content: heading, lineIndex: 0 },
          { type: 'open', content: '* >> First', lineIndex: 1 },
          { type: 'done', content: '* >> Second @done(2026-03-30)', lineIndex: 2 },
        ],
      }
      const items = extractPlanSectionItems(note, heading)
      expect(items.length).toBe(2)
      expect(items[0].isDone).toBe(false)
      expect(items[1].isDone).toBe(true)
      expect(items[0].content).toContain('First')
    })

    it('extractPlanSectionItems should include cancelled >> tasks as not done (summary treats like open)', () => {
      const note = {
        paragraphs: [
          { type: 'title', headingLevel: 2, content: 'Home', lineIndex: 0 },
          { type: 'cancelled', content: '>> Sort new Santander account', lineIndex: 1 },
          { type: 'done', content: 'Update milk order again @done(2026-04-12 00:05)', lineIndex: 2 },
        ],
      }
      const items = extractPlanSectionItems(note, '')
      expect(items.length).toBe(1)
      expect(items[0].isDone).toBe(false)
      expect(items[0].content).toContain('Sort new Santander')
    })

    it('writePlanningTasksToNextPeriodNote should create the next note via calendarNoteByDateString without opening Editor', async () => {
      const insertHeading = jest.fn()
      const insertParagraph = jest.fn()
      const nextNote = {
        title: '2026-09-25',
        type: 'Calendar',
        filename: '20260925.md',
        paragraphs: [{ type: 'title', content: '2026-09-25', headingLevel: 1, lineIndex: 0 }],
        insertHeading,
        insertParagraph,
        removeParagraph: jest.fn(),
        appendParagraph: jest.fn(function appendParagraph(content, type) {
          this.paragraphs.push({ type, content, lineIndex: this.paragraphs.length })
        }),
      }
      DataStore.calendarNotes = []
      DataStore.calendarNoteByDateString = jest.fn().mockReturnValue(nextNote)
      DataStore.updateCache = jest.fn()
      const openSpy = jest.fn()
      global.Editor = { ...global.Editor, openNoteByTitle: openSpy }
      await writePlanningTasksToNextPeriodNote(
        { dayPlanItemsName: 'Big Wins', plannedItemsSuffix: '#win' },
        '2026-09-24',
        'day',
        'Ship it',
      )
      expect(openSpy).not.toHaveBeenCalled()
      expect(DataStore.calendarNoteByDateString).toHaveBeenCalledWith('2026-09-25')
      expect(insertParagraph).toHaveBeenCalled()
      DataStore.calendarNotes = undefined
      DataStore.calendarNoteByDateString = undefined
    })

    it('writePlanningTasksToNextPeriodNote should not insert a heading when dayPlanItemsName is blank', async () => {
      const insertHeading = jest.fn()
      const insertParagraph = jest.fn()
      const nextNote = {
        title: '2026-09-27',
        type: 'Calendar',
        filename: '20260927.md',
        paragraphs: [{ type: 'title', content: '2026-09-27', headingLevel: 1, lineIndex: 0 }],
        insertHeading,
        insertParagraph,
        removeParagraph: jest.fn(),
        appendParagraph: jest.fn(function appendParagraph(content, type) {
          this.paragraphs.push({ type, content, lineIndex: this.paragraphs.length })
        }),
      }
      DataStore.calendarNotes = []
      DataStore.calendarNoteByDateString = jest.fn().mockReturnValue(nextNote)
      DataStore.updateCache = jest.fn()
      global.Editor = { ...global.Editor, openNoteByTitle: jest.fn() }
      await writePlanningTasksToNextPeriodNote(
        { dayPlanItemsName: '', plannedItemsSuffix: '#win' },
        '2026-09-26',
        'day',
        'Ship it',
      )
      expect(insertHeading).not.toHaveBeenCalled()
      expect(insertParagraph).toHaveBeenCalled()
      DataStore.calendarNotes = undefined
      DataStore.calendarNoteByDateString = undefined
    })

    it('extractPlanSectionItems should use configured priority for fallback marker matching', () => {
      const note = {
        paragraphs: [
          { type: 'title', headingLevel: 2, content: 'Home', lineIndex: 0 },
          { type: 'cancelled', content: '!!! Priority 3 goal', lineIndex: 1 },
          { type: 'done', content: 'Update milk order again @done(2026-04-12 00:05)', lineIndex: 2 },
        ],
      }
      const items = extractPlanSectionItems(note, '', { bigTaskMarkerStyle: '!!! (priority 3)' })
      expect(items.length).toBe(1)
      expect(items[0].isDone).toBe(false)
      expect(items[0].content).toContain('Priority 3 goal')
    })

    it('extractPlanSectionItems should take all tasks under {planName} for {period} and ignore >> elsewhere', () => {
      const heading = buildNextPeriodNotePlanSectionHeadingTitle('Big Wins', '2026-09-24')
      expect(heading).toBe('Big Wins for 2026-09-24')
      const note = {
        paragraphs: [
          { type: 'title', headingLevel: 1, content: '2026-09-24', lineIndex: 0 },
          { type: 'title', headingLevel: 2, content: heading, lineIndex: 1 },
          { type: 'open', content: 'Ship the plugin', lineIndex: 2 },
          { type: 'done', content: 'Inbox zero @done(2026-09-24)', lineIndex: 3 },
          { type: 'title', headingLevel: 2, content: 'Work', lineIndex: 4 },
          { type: 'open', content: '>> Unrelated high priority', lineIndex: 5 },
        ],
      }
      const items = extractPlanSectionItems(note, heading)
      expect(items.map((i) => i.content)).toEqual(['Ship the plugin', 'Inbox zero @done(2026-09-24)'])
      expect(items[0].isDone).toBe(false)
      expect(items[1].isDone).toBe(true)
    })

    it('extractPlanSectionItems should include a big-task on the first active line when plan heading is blank', () => {
      const note = {
        paragraphs: [{ type: 'open', content: '>> First line win', lineIndex: 0 }],
      }
      const items = extractPlanSectionItems(note, '')
      expect(items.length).toBe(1)
      expect(items[0].content).toContain('First line win')
    })

    it('extractPlanSectionItems should fall back to whole-note big-task scan when the plan heading is missing', () => {
      const note = {
        paragraphs: [
          { type: 'title', headingLevel: 1, content: '2026-09-24', lineIndex: 0 },
          { type: 'title', headingLevel: 2, content: 'Work', lineIndex: 1 },
          { type: 'open', content: '>> Orphan win', lineIndex: 2 },
        ],
      }
      const items = extractPlanSectionItems(note, 'Big Wins for 2026-09-24')
      expect(items.length).toBe(1)
      expect(items[0].content).toContain('Orphan win')
    })
  })
})
