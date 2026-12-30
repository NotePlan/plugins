/* global describe, expect, test, it, beforeAll */
import * as ed from '../NPEditor'
import { DataStore, Paragraph } from '@mocks/index'
import { getNoteFromEditorWindow, getOpenEditorNote } from '../NPEditor'

beforeAll(() => {
  global.Paragraph = Paragraph
  global.DataStore = DataStore
  DataStore.settings['_logLevel'] = 'none'
  global.Editor = { paragraphs: [] }
})

describe('highlightParagraphInEditorPane()', () => {
  test('should highlight in the given Editor pane by rawContent', () => {
    const targetPara = new Paragraph({ rawContent: '* next action', content: 'next action', lineIndex: 1 })
    const targetEditor = {
      filename: 'project.md',
      note: { filename: 'project.md' },
      paragraphs: [new Paragraph({ rawContent: '* other task', content: 'other task', lineIndex: 0 }), targetPara],
      highlight: jest.fn(),
      highlightByIndex: jest.fn(),
      focus: jest.fn(),
    }

    const result = ed.highlightParagraphInEditorPane(targetEditor, '* next action', true, true)

    expect(result).toBe(true)
    expect(targetEditor.highlight).toHaveBeenCalledWith(targetPara)
    expect(targetEditor.focus).toHaveBeenCalled()

    const result2 = ed.highlightParagraphInEditorPane(targetEditor, 'next action', true, true)

    expect(result2).toBe(true)
  })
})

describe("opening notes with 'floating' type", () => {
  const filename = 'project.md'
  const makeEditor = (id, windowType) => ({
    id,
    windowType,
    filename,
    note: { filename },
    paragraphs: [new Paragraph({ rawContent: '* next action', content: 'next action', lineIndex: 0 })],
    highlight: jest.fn(),
    highlightByIndex: jest.fn(),
    focus: jest.fn(),
  })
  const savedEditor = global.Editor
  const savedNotePlan = global.NotePlan
  let mainEditor, floatingEditor

  beforeEach(() => {
    mainEditor = makeEditor('main', 'main')
    floatingEditor = makeEditor('float', 'floating')
    global.NotePlan = { editors: [mainEditor] }
    global.Editor = {
      openNoteByFilename: jest.fn(() => {
        global.NotePlan.editors.push(floatingEditor)
        return Promise.resolve({ filename })
      }),
    }
  })
  afterEach(() => {
    global.Editor = savedEditor
    global.NotePlan = savedNotePlan
  })

  test('opens a new floating window even if the note is open in the main window', async () => {
    expect(await ed.smartOpenNoteInEditorFromFilename(filename, 'floating')).toBe(true)
    expect(global.Editor.openNoteByFilename).toHaveBeenCalledWith(filename, true, 0, 0, false, false)
    expect(floatingEditor.focus).toHaveBeenCalled()
    expect(mainEditor.focus).not.toHaveBeenCalled()
  })

  test('reuses an existing floating window', async () => {
    global.NotePlan.editors.push(floatingEditor)
    expect(await ed.smartOpenNoteInEditorFromFilename(filename, 'floating')).toBe(true)
    expect(global.Editor.openNoteByFilename).not.toHaveBeenCalled()
    expect(floatingEditor.focus).toHaveBeenCalled()
  })

  test('highlights the line in the new floating window', async () => {
    expect(await ed.smartShowLineInEditorFromFilename(filename, 'next action', 'floating')).toBe(true)
    expect(global.Editor.openNoteByFilename.mock.calls[0][1]).toBe(true)
    expect(floatingEditor.highlight).toHaveBeenCalled()
    expect(mainEditor.highlight).not.toHaveBeenCalled()
  })

  test("'window' type still uses the note already open in the main window", async () => {
    expect(await ed.smartOpenNoteInEditorFromFilename(filename, 'window')).toBe(true)
    expect(global.Editor.openNoteByFilename).not.toHaveBeenCalled()
    expect(mainEditor.focus).toHaveBeenCalled()
  })
})

describe('helpers/NPEditor', () => {
  describe('getNoteFromEditorWindow', () => {
    it('should return Editor.note when set', () => {
      const note = { type: 'Notes', filename: 'foo.md', title: 'Foo' }
      expect(getNoteFromEditorWindow({ note, type: 'Notes', filename: 'foo.md' })).toBe(note)
    })

    it('should fall back to the editor window for calendar notes when Editor.note is null', () => {
      const editorWindow = {
        note: null,
        type: 'Calendar',
        filename: '20260517.md',
        title: 'Friday thoughts',
      }
      expect(getNoteFromEditorWindow(editorWindow)).toBe(editorWindow)
    })
  })

  describe('getOpenEditorNote', () => {
    it('should find a calendar note in split when global Editor is non-calendar', () => {
      const editorWas = global.Editor
      const notePlanWas = global.NotePlan
      const projectNote = { type: 'Notes', filename: 'Projects/foo.md', title: 'Foo project' }
      const dailyNote = { type: 'Calendar', filename: '20260831.md', title: '2026-08-31' }
      const dailyEditor = {
        note: dailyNote,
        type: 'Calendar',
        filename: '20260831.md',
        selection: { start: 42, end: 42 },
      }
      global.Editor = {
        note: projectNote,
        type: 'Notes',
        filename: 'Projects/foo.md',
      }
      global.NotePlan = {
        editors: [global.Editor, dailyEditor],
      }
      expect(getOpenEditorNote({ noteType: 'Calendar' })).toBe(dailyNote)
      global.Editor = editorWas
      global.NotePlan = notePlanWas
    })

    it('should prefer split editor with selection among matching calendar notes', () => {
      const editorWas = global.Editor
      const notePlanWas = global.NotePlan
      const projectNote = { type: 'Notes', filename: 'Projects/foo.md', title: 'Foo project' }
      const yesterdayDaily = { type: 'Calendar', filename: '20260830.md', title: '2026-08-30' }
      const todayDaily = { type: 'Calendar', filename: '20260831.md', title: '2026-08-31' }
      global.Editor = {
        note: projectNote,
        type: 'Notes',
        filename: 'Projects/foo.md',
      }
      global.NotePlan = {
        editors: [
          global.Editor,
          {
            note: yesterdayDaily,
            type: 'Calendar',
            filename: '20260830.md',
            selection: { start: 0, end: 0 },
          },
          {
            note: todayDaily,
            type: 'Calendar',
            filename: '20260831.md',
            selection: { start: 100, end: 100 },
          },
        ],
      }
      expect(getOpenEditorNote({ noteType: 'Calendar' })).toBe(todayDaily)
      global.Editor = editorWas
      global.NotePlan = notePlanWas
    })

    it('should fall back to global Editor for calendar notes when Editor.note is null', () => {
      const editorWas = global.Editor
      const notePlanWas = global.NotePlan
      global.Editor = {
        note: null,
        type: 'Calendar',
        filename: '20260517.md',
        title: 'Friday thoughts',
      }
      global.NotePlan = { editors: [global.Editor] }
      expect(getOpenEditorNote({ noteType: 'Calendar' })).toBe(global.Editor)
      global.Editor = editorWas
      global.NotePlan = notePlanWas
    })
  })
})
