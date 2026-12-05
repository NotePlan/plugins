// @flow
/* global jest, describe, test, expect, beforeAll */
import { asTNote, CommandBar, DataStore, Editor, Note, NotePlan } from '@mocks/index'
import { chooseNoteV2 } from '@helpers/NPnote'

jest.mock('@helpers/NPDateStrings', () => {
  const actual: any = jest.requireActual('@helpers/NPDateStrings')
  return {
    ...actual,
    getRelativeDates: jest.fn(() => [{ relName: 'in 7 days', dateStr: '2026-12-12' }]),
  }
})

beforeAll(() => {
  global.CommandBar = CommandBar
  global.DataStore = DataStore
  global.Editor = Editor
  global.NotePlan = new NotePlan()
  DataStore.settings['_logLevel'] = 'none'
  DataStore.calendarNotes = []
  Editor.note = null
})

describe('chooseNoteV2 future calendar dates', () => {
  test('returns the real calendar note when the chosen row is a date that has no note yet', async () => {
    const futureNote = {
      type: 'Calendar',
      filename: '20261212.md',
      title: '2026-12-12',
      content: 'kept',
      paragraphs: [],
      insertHeading: () => {},
    }
    DataStore.calendarNoteByDateString = jest.fn<$ReadOnlyArray<any>, any>(() => futureNote)
    CommandBar.showOptions = jest.fn<$ReadOnlyArray<any>, any>(async (opts) => {
      const index = opts.findIndex((opt) => String(opt.text || '').includes('2026-12-12'))
      return { index }
    })

    const chosen = await chooseNoteV2('Select note', [], false, true, false, true)

    expect(chosen).toBe(futureNote)
    expect(chosen && chosen.filename).toBe('20261212.md')
    expect(DataStore.calendarNoteByDateString).toHaveBeenCalledWith('20261212')
  })

  test('returns an existing project note unchanged', async () => {
    const project = asTNote(new Note({
      title: 'Plan',
      filename: 'Projects/Plan.md',
      type: 'Notes',
      changedDate: new Date(),
      frontmatterAttributes: {},
    }))
    DataStore.calendarNoteByDateString = jest.fn<$ReadOnlyArray<any>, any>()
    CommandBar.showOptions = jest.fn<$ReadOnlyArray<any>, any>(async (opts) => {
      const index = opts.findIndex((opt) => String(opt.text || '') === 'Plan')
      return { index }
    })

    const chosen = await chooseNoteV2('Select note', [project], false, true, false, true)

    expect(chosen).toBe(project)
    expect(DataStore.calendarNoteByDateString).not.toHaveBeenCalled()
  })
})
