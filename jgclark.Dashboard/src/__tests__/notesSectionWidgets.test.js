// @flow
// Runs the widgets in the real Templating code, as they are only text here.
// Last updated 2026-12-23 for v2.8.0.b8 by @dwertheimer with Claude
/* global describe, test, jest, expect, beforeAll, beforeEach, afterEach */

import { DataStore, Editor, CommandBar, NotePlan } from '@mocks/index'
import NPTemplating from '../../../np.Templating/lib/NPTemplating'
import { addWidgetsToTemplateBody, createWidgetsTemplate, removeHiddenWidgets, STARTER_TEMPLATE_CONTENT } from '../notesSectionWidgets'
import { markdownStringToHtml } from '@helpers/markdownContentToHTML'

let firstDayOfWeek: ?number

beforeAll(() => {
  global.DataStore = { ...DataStore, settings: { _logLevel: 'none' }, preference: (key: string) => (key === 'firstDayOfWeek' ? firstDayOfWeek : undefined) }
  global.Editor = Editor
  global.CommandBar = CommandBar
  global.NotePlan = new NotePlan()
})
beforeEach(() => {
  firstDayOfWeek = undefined
})
afterEach(() => {
  jest.useRealTimers()
})

/** Render a template body as if at 8pm on the given day */
const renderOn = async (day: string, body: string): Promise<string> => {
  const options: any = { now: new Date(`${day}T20:00:00`), doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'queueMicrotask'] }
  jest.useFakeTimers(options)
  return removeHiddenWidgets((await NPTemplating.render(addWidgetsToTemplateBody(body), {})) ?? 'null').trim()
}
const countdown = (when: string, days: number = 366): string => `<%- widgets.countdown('X', '${when}', ${days}) %>`

describe('addWidgetsToTemplateBody', () => {
  test('leaves templates that do not use widgets alone', () => {
    expect(addWidgetsToTemplateBody('Hi <%- date.now() %>')).toBe('Hi <%- date.now() %>')
  })
  test('adds a single line', () => {
    expect(addWidgetsToTemplateBody(countdown('12-25')).split('\n').length).toBe(2)
  })
})

describe('widgets.countdown', () => {
  test.each([
    ['yearly', '2026-12-23', '12-25', '2 days to X'],
    ['tomorrow', '2026-12-24', '12-25', '1 day to X'],
    ['today', '2026-12-25', '12-25', 'X is today!'],
    ['yearly, passed this year', '2026-12-26', '12-25', '364 days to X'],
    ['once', '2026-12-23', '2027-01-17', '25 days to X'],
    ['once, passed', '2027-01-18', '2027-01-17', ''],
    ['29 February skips to the next leap year', '2028-02-01', '02-29', '28 days to X'],
    ['Chanukah 2026', '2026-12-01', 'chanukah', '3 days to X'],
    ['Chanukah 2027', '2027-12-20', 'Chanukah', '4 days to X'],
    ['Passover 2027', '2027-04-20', 'passover', '1 day to X'],
    ['Easter 2027', '2027-03-27', 'easter', '1 day to X'],
    ['Easter 2028, after 2027 one', '2028-04-15', 'easter', '1 day to X'],
    ['Thanksgiving 2026', '2026-11-25', 'thanksgiving', '1 day to X'],
    ['Thanksgiving 2029', '2029-11-21', 'thanksgiving', '1 day to X'],
    ['not a date', '2026-12-23', 'xmas', '❗️ X: cannot understand date "xmas"'],
    ['impossible date', '2026-12-23', '2027-02-30', '❗️ X: cannot understand date "2027-02-30"'],
  ])('%s', async (_name: string, day: string, when: string, expected: string) => {
    expect(await renderOn(day, countdown(when))).toBe(expected)
  })

  test('those further away than their number of days (default 60) leave no blank line', async () => {
    const body = `<%- widgets.countdown('A', '01-17', 30) %>\n<%- widgets.countdown('B', '12-31', 7) %>\n<%- widgets.countdown('C', '03-01') %>\n<%- widgets.countdown('D', '12-25') %>`
    expect(await renderOn('2026-12-23', body)).toBe('25 days to A\n2 days to D')
  })
})

describe('widgets.progress and workdaysLeft', () => {
  test.each([
    ['year', '2026-12-23', '2026', 98, 357, 365],
    ['year', '2028-01-01', '2028', 0, 1, 366],
    ['quarter', '2026-12-23', 'Q4', 91, 84, 92],
    ['month', '2026-12-23', 'December', 74, 23, 31],
    ['week', '2026-12-23', 'This week', 43, 3, 7],
  ])('progress %s on %s', async (period: string, day: string, name: string, percent: number, dayNumber: number, total: number) => {
    const html = await renderOn(day, `<%- widgets.progress('${period}') %>`)
    expect(html).toContain(`>${name} <span class="widget-bar"`)
    expect(html).toContain(`style="width: ${percent}%"`)
    expect(html).toContain(`${percent}% (day ${dayNumber} of ${total})`)
    expect(markdownStringToHtml(html)).toContain(html) // Markdown conversion keeps the HTML as it is
  })

  test('week follows the first day set in NotePlan', async () => {
    firstDayOfWeek = 1 // Sunday
    expect(await renderOn('2026-12-23', `<%- widgets.progress('week') %>`)).toContain('day 4 of 7')
    expect(await renderOn('2026-12-20', `<%- widgets.progress('week') %>`)).toContain('day 1 of 7')
  })

  test.each([
    ['month', '2026-12-23', '7'],
    ['month', '2026-12-26', '4'],
    ['month', '2027-01-31', '0'],
    ['week', '2026-12-23', '3'],
    ['fortnight', '2026-12-23', '❗️ Unknown period "fortnight": use week, month, quarter or year'],
  ])('workdaysLeft %s on %s', async (period: string, day: string, expected: string) => {
    expect(await renderOn(day, `<%- widgets.workdaysLeft('${period}') %>`)).toBe(expected)
  })
})

describe('starter template', () => {
  test('renders, apart from the parts that need NotePlan or the web', async () => {
    const body = STARTER_TEMPLATE_CONTENT.split('---\n')[2]
      .replace(/weather\(.*\)/, "'SUNNY'")
      .replace('quote()', "'QUOTE'")
      .replace('verse()', "'> VERSE'")
    const output = await renderOn('2026-12-23', body)
    expect(output).toMatch(/^2 days to 🎄 Christmas\n9 days to 🎆 New Year\n/)
    expect(output).toContain('🗓️ 7 working days left in December')
    expect(output).toContain('SUNNY')
    expect(output).toContain('\n> QUOTE\n')
    expect(output).toMatch(/\n> VERSE$/)
    expect(output).not.toMatch(/<%|%>|rror|getRandomLine|todayProgress/)
  })

  describe('command', () => {
    const filename = '@Templates/Dashboard Widgets.md'
    const newNoteWithContent = jest.fn<Array<any>, any>()
    const prompt = jest.fn<Array<any>, any>()

    /** Run the command with these notes already there, choosing the given button in any dialog */
    const runCommand = async (existingNotes: Array<any>, button: number = 0) => {
      newNoteWithContent.mockReset()
      newNoteWithContent.mockReturnValue(filename)
      prompt.mockReset()
      prompt.mockResolvedValue(button)
      global.DataStore.newNoteWithContent = newNoteWithContent
      global.DataStore.projectNoteByTitle = () => existingNotes
      global.CommandBar = { ...CommandBar, prompt }
      global.Editor.openNoteByFilename = jest.fn<Array<any>, any>()
      await createWidgetsTemplate()
      expect(global.Editor.openNoteByFilename).toHaveBeenCalledWith(filename)
    }

    test('creates the note, ignoring one with the same title in another folder', async () => {
      await runCommand([{ filename: 'Work/Dashboard Widgets.md', content: 'mine' }])
      expect(newNoteWithContent).toHaveBeenCalledWith(STARTER_TEMPLATE_CONTENT, '@Templates')
    })

    test.each([
      ['Keep mine', 0, 'mine'],
      ['Overwrite', 1, STARTER_TEMPLATE_CONTENT],
    ])('asks before overwriting: %s', async (label: string, button: number, expected: string) => {
      const note = { filename, content: 'mine' }
      await runCommand([note], button)
      expect(prompt).toHaveBeenCalledTimes(1)
      expect(prompt.mock.calls[0][1]).toContain('already exists. Do you want to overwrite it')
      expect(prompt.mock.calls[0][2][button]).toBe(label)
      expect(note.content).toBe(expected)
      expect(newNoteWithContent).not.toHaveBeenCalled()
    })

    test('does not ask if the note is unchanged', async () => {
      await runCommand([{ filename, content: STARTER_TEMPLATE_CONTENT }])
      expect(prompt.mock.calls[0][1]).toContain('is the same as the latest')
      expect(newNoteWithContent).not.toHaveBeenCalled()
    })
  })
})
