// @flow
/* global jest, describe, test, expect, beforeAll */
import { DataStore, NotePlan } from '@mocks/index'
import { materializeCalendarNote } from '../src/filerHelpers'

beforeAll(() => {
  global.DataStore = DataStore
  global.NotePlan = new NotePlan()
  DataStore.settings['_logLevel'] = 'none'
})

describe('materializeCalendarNote', () => {
  test('creates a calendar note that has no content yet', () => {
    const futureNote = {
      type: 'Calendar',
      filename: '20261212.md',
      title: '2026-12-12',
      content: undefined,
      paragraphs: [],
    }
    DataStore.calendarNoteByDateString = jest.fn<$ReadOnlyArray<any>, any>(() => futureNote)

    const result = materializeCalendarNote((futureNote: any))

    expect(result).toBe(futureNote)
    expect(futureNote.content).toBe('')
    expect(DataStore.calendarNoteByDateString).toHaveBeenCalledWith('20261212')
  })

  test('leaves a calendar note that already has lines', () => {
    const existing = {
      type: 'Calendar',
      filename: '20261205.md',
      content: undefined,
      paragraphs: [{ content: 'already here', type: 'text' }],
    }
    DataStore.calendarNoteByDateString = jest.fn<$ReadOnlyArray<any>, any>()

    const result = materializeCalendarNote((existing: any))

    expect(result).toBe(existing)
    expect(DataStore.calendarNoteByDateString).not.toHaveBeenCalled()
  })

  test('leaves a project note unchanged', () => {
    const project = { type: 'Notes', filename: 'Projects/Plan.md', title: 'Plan', content: 'body' }
    DataStore.calendarNoteByDateString = jest.fn<$ReadOnlyArray<any>, any>()

    const result = materializeCalendarNote((project: any))

    expect(result).toBe(project)
    expect(DataStore.calendarNoteByDateString).not.toHaveBeenCalled()
  })
})
