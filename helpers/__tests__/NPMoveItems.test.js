// @flow
/* global describe, test, expect, beforeEach, jest */
// Tests for moveItemBetweenCalendarNotes(), mainly how it finds or creates headings in the destination note
import { CustomConsole } from '@jest/console'
import { moveItemBetweenCalendarNotes } from '../NPMoveItems'
import { smartCreateSectionsAndPara } from '../paragraph'
import { CommandBar, DataStore, NotePlan, simpleFormatter } from '@mocks/index'

const TODAY_FILENAME = '20261228.md'
const TOMORROW_FILENAME = '20261229.md'
const TOMORROW = '2026-12-29'
const CARRY_FORWARD = '<<carry forward>>'

/**
 * Minimal calendar note that re-parses its lines after each write, so that paragraphs and line indexes are always up to date.
 * As in the strictest reading of the API, addParagraphBelowHeadingTitle() needs the exact heading text.
 */
class FakeCalendarNote {
  filename: string
  title: string
  type: string = 'Calendar'
  lines: Array<string>
  paragraphs: Array<any> = []
  ignoreInserts: boolean = false

  constructor(filename: string, content: string) {
    this.filename = filename
    this.title = filename.slice(0, 8)
    this.lines = content.split('\n')
    this.parse()
  }
  parse(): void {
    this.paragraphs = this.lines.map((line, lineIndex) => {
      const heading = line.match(/^(#{1,5}) ?(.*)$/)
      const task = line.match(/^\* (.*)$/)
      const para: any = {
        filename: this.filename,
        noteType: 'Calendar',
        lineIndex,
        rawContent: line,
        indents: 0,
        type: heading ? 'title' : task ? 'open' : line === '' ? 'empty' : 'text',
        content: heading ? heading[2] : task ? task[1] : line,
        headingLevel: heading ? heading[1].length : 0,
        children: () => [],
      }
      // Not enumerable, as otherwise logging the paragraph fails on the circular reference
      Object.defineProperty(para, 'note', { value: this })
      return para
    })
  }
  insertParagraph(text: string, lineIndex: number): void {
    if (this.ignoreInserts) return
    this.lines.splice(lineIndex, 0, ...text.split('\n'))
    this.parse()
  }
  insertHeading(name: string, lineIndex: number, level: number): void {
    this.insertParagraph(`${'#'.repeat(level)} ${name}`, lineIndex)
  }
  appendParagraph(text: string): void {
    this.insertParagraph(text, this.lines.length)
  }
  addParagraphBelowHeadingTitle(text: string, _type: string, headingTitle: string): void {
    const heading = this.paragraphs.find((p) => p.type === 'title' && p.content === headingTitle)
    if (heading) this.insertParagraph(text, heading.lineIndex + 1)
  }
  removeParagraphs(paras: Array<any>): void {
    const toRemove = paras.map((p) => p.lineIndex)
    this.lines = this.lines.filter((_line, i) => !toRemove.includes(i))
    this.parse()
  }
  nonBlankLines(): Array<string> {
    return this.lines.filter((line) => line !== '')
  }
}

beforeEach(() => {
  global.console = new CustomConsole(process.stdout, process.stderr, simpleFormatter)
  global.CommandBar = CommandBar
  global.NotePlan = new NotePlan()
  global.Editor = { note: null }
})

/**
 * Move all open tasks in today's note to tomorrow's, one at a time, as the Dashboard's 'move all' buttons do
 */
function moveAll(todayContent: string, tomorrowContent: string, heading: string, headingLevel: number = 2, ignoreInserts: boolean = false): any {
  const today = new FakeCalendarNote(TODAY_FILENAME, todayContent)
  const tomorrow = new FakeCalendarNote(TOMORROW_FILENAME, tomorrowContent)
  tomorrow.ignoreInserts = ignoreInserts
  const findNote = (ref: string) => [today, tomorrow].find((n) => ref.replace(/-/g, '').startsWith(n.title)) ?? null
  global.DataStore = {
    ...DataStore,
    settings: { _logLevel: 'none' },
    defaultFileExtension: 'md',
    calendarNotes: [today, tomorrow],
    projectNotes: [],
    calendarNoteByDateString: findNote,
    noteByFilename: findNote,
    projectNoteByFilename: () => null,
    updateCache: jest.fn((note) => note),
  }
  const results = today.paragraphs
    .filter((p) => p.type === 'open')
    .map((p) => p.rawContent)
    .map((rawContent) => Boolean(moveItemBetweenCalendarNotes(TODAY_FILENAME, TOMORROW, rawContent, heading, headingLevel)))
  return { results, today: today.nonBlankLines(), tomorrow: tomorrow.nonBlankLines() }
}

describe('moveItemBetweenCalendarNotes()', () => {
  describe('with a fixed heading', () => {
    test('adds a missing heading only once', () => {
      const res = moveAll('* a\n* b\n* c', '', 'Tasks')
      expect(res.tomorrow).toEqual(['## Tasks', '* c', '* b', '* a'])
      expect(res.today).toEqual([])
    })
    test('adds it only once when the note starts with a blank H1', () => {
      expect(moveAll('* a\n* b\n* c', '# \ntext', 'Tasks').tomorrow).toEqual(['# ', '## Tasks', '* c', '* b', '* a', 'text'])
    })
    test('level 0 uses an existing heading that is folded', () => {
      expect(moveAll('* a', 'text\n## Tasks …', 'Tasks', 0).tomorrow).toEqual(['text', '## Tasks …', '* a'])
    })
  })

  describe('with <<carry forward>>', () => {
    test('adds each heading only once', () => {
      expect(moveAll('## Work\n### P\n* a\n* b\n## Home\n* c\n* d', '', CARRY_FORWARD).tomorrow).toEqual(['## Home', '* d', '* c', '## Work', '### P', '* b', '* a'])
    })
    test('ignores blank headings', () => {
      expect(moveAll('## \n* a\n* b', '', CARRY_FORWARD).tomorrow).toEqual(['* b', '* a'])
      expect(moveAll('## \n### P\n* a\n* b', '', CARRY_FORWARD).tomorrow).toEqual(['### P', '* b', '* a'])
    })
    test('uses an existing heading that only differs in case', () => {
      expect(moveAll('## Work\n* a\n* b', '## work', CARRY_FORWARD).tomorrow).toEqual(['## work', '* b', '* a'])
    })
    test.each([
      ['## Work …', '## Work'],
      ['## Work', '## Work …'],
    ])('uses an existing heading when only one is folded: %s -> %s', (from, to) => {
      const res = moveAll(`${from}\n* a\n* b`, to, CARRY_FORWARD)
      expect(res.tomorrow).toEqual([to, '* b', '* a'])
      expect(res.today).toEqual([from])
    })
    test('keeps the same sub-heading under different parents separate', () => {
      expect(moveAll('## Work\n### Next\n* a\n## Home\n### Next\n* b', '', CARRY_FORWARD).tomorrow).toEqual(['## Home', '### Next', '* b', '## Work', '### Next', '* a'])
      expect(moveAll('## Home\n### Next\n* b', '## Work\n### Next\n* a\n## Home\n### Next', CARRY_FORWARD).tomorrow).toEqual([
        '## Work', '### Next', '* a', '## Home', '### Next', '* b',
      ])
    })
    test("adds a new sub-heading after its parent's own lines, and before its other sub-headings", () => {
      const today = '## Work\n### P\n* a\n* b'
      expect(moveAll(today, '## Work\n* x\ntext', CARRY_FORWARD).tomorrow).toEqual(['## Work', '* x', 'text', '### P', '* b', '* a'])
      expect(moveAll(today, '## Work\n* x\n\n### Q\n* y\n## Done', CARRY_FORWARD).tomorrow).toEqual(['## Work', '* x', '### P', '* b', '* a', '### Q', '* y', '## Done'])
      expect(moveAll(today, '## Work\n## Home\n* z', CARRY_FORWARD).tomorrow).toEqual(['## Work', '### P', '* b', '* a', '## Home', '* z'])
    })
    test('does not repeat a heading when H1 note titles differ', () => {
      expect(moveAll('# Monday\n## Tasks\n* a\n* b', '# Tuesday\n## Tasks', CARRY_FORWARD).tomorrow.filter((l) => l === '## Tasks')).toHaveLength(1)
    })
    test('level 0 uses existing headings, but does not add any', () => {
      expect(moveAll('## Work\n### P\n* a', 'text\n## Work', CARRY_FORWARD, 0).tomorrow).toEqual(['text', '## Work', '* a'])
      expect(moveAll('## Work\n* a', 'text', CARRY_FORWARD, 0).tomorrow).toEqual(['* a', 'text'])
    })
  })

  test.each(['Tasks', CARRY_FORWARD, ''])("leaves the original if it can't be added to the new note (heading '%s')", (heading) => {
    const res = moveAll('## Work\n* a', '## Work', heading, 2, true)
    expect(res.results).toEqual([false])
    expect(res.today).toEqual(['## Work', '* a'])
  })
  test('moves an item when the new note already has an identical one', () => {
    const res = moveAll('* a', '## Tasks\n* a', 'Tasks')
    expect(res.results).toEqual([true])
    expect(res.tomorrow).toEqual(['## Tasks', '* a', '* a'])
  })
})

describe('smartCreateSectionsAndPara()', () => {
  test('allows for headings it has added above an existing one', () => {
    const note: any = new FakeCalendarNote(TOMORROW_FILENAME, 'text\n## Tasks\n* z')
    smartCreateSectionsAndPara(note, '* a', 'text', ['Monday', 'Tasks'], 1)
    expect(note.lines).toEqual(['# Monday', 'text', '## Tasks', '* a', '* z'])
  })
  test('allows for headings it has added above, when adding a sub-heading to an existing one', () => {
    const note: any = new FakeCalendarNote(TOMORROW_FILENAME, 'text\n## Tasks\n* z\n\n## Done')
    smartCreateSectionsAndPara(note, '* a', 'text', ['Monday', 'Tasks', 'P'], 1)
    expect(note.lines).toEqual(['# Monday', 'text', '## Tasks', '* z', '### P', '* a', '', '## Done'])
  })
})
