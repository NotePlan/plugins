// @flow
/* global describe, test, expect */
import { childBlockToEditableText, detectTaskMarkersFromParas, editableTextToChildLines, getChildBlock, indentSelection, planChildBlockWrite, sameChildLines } from '../taskChildrenText'

type P = { type: string, rawContent: string, indents: number, lineIndex: number }

function paras(lines: Array<[string, string]>): Array<P> {
  return lines.map(([type, raw], i) => ({ type, rawContent: raw, indents: (raw.match(/^\t*/) ?? [''])[0].length, lineIndex: i }))
}

describe('taskChildrenText', () => {
  describe('getChildBlock', () => {
    const note = paras([
      ['title', '# Note'],
      ['open', '* parent'],
      ['text', '\tcomment'],
      ['open', '\t* child task'],
      ['list', '\t\t- grandchild'],
      ['open', '* sibling'],
      ['text', '\tsibling child'],
      ['empty', ''],
      ['text', '\tafter blank'],
    ])
    test('takes the contiguous deeper-indented lines, grandchildren included', () => {
      expect(getChildBlock(note[1], note).map((p) => p.lineIndex)).toEqual([2, 3, 4])
    })
    test('stops at a blank line', () => {
      expect(getChildBlock(note[5], note).map((p) => p.lineIndex)).toEqual([6])
    })
    test('a child line has its own children', () => {
      expect(getChildBlock(note[3], note).map((p) => p.lineIndex)).toEqual([4])
    })
    test('none when the next line is not indented', () => {
      expect(getChildBlock(note[4], note)).toEqual([])
    })
    test('an indented heading is a child (NotePlan types it as title), an unindented one ends the block', () => {
      const n = paras([
        ['open', '* parent'],
        ['title', '\t# Heading 1'],
        ['open', '\t* Todo'],
        ['title', '# Next section'],
      ])
      expect(getChildBlock(n[0], n).map((p) => p.lineIndex)).toEqual([1, 2])
    })
    test('uses rawContent indent when the API says 0', () => {
      const bad = [
        { type: 'open', rawContent: '* p', indents: 0, lineIndex: 0 },
        { type: 'text', rawContent: '\tc', indents: 0, lineIndex: 1 },
      ]
      expect(getChildBlock(bad[0], bad).length).toBe(1)
    })
  })

  describe('round trip between note lines and editor text', () => {
    test('indents are shown relative to the shallowest child', () => {
      const block = paras([['text', '\t\tcomment'], ['open', '\t\t* task'], ['list', '\t\t\t- sub']])
      expect(childBlockToEditableText(block)).toBe('comment\n* task\n\t- sub')
    })
    test('editor text goes back one level under the parent, as tabs', () => {
      expect(editableTextToChildLines('comment\n* task\n\t- sub', 1)).toEqual(['\t\tcomment', '\t\t* task', '\t\t\t- sub'])
    })
    test('blank lines are dropped, and space indents become tabs', () => {
      expect(editableTextToChildLines('a\n\n  b  \n', 0)).toEqual(['\ta', '\t\tb'])
    })
    test('sameChildLines ignores tabs vs spaces', () => {
      expect(sameChildLines(['\ta', '\t\tb'], ['  a', '    b'])).toBe(true)
      expect(sameChildLines(['\ta'], ['\t\ta'])).toBe(false)
    })
  })

  describe('indentSelection', () => {
    test('Tab with a caret inserts a tab', () => {
      expect(indentSelection('ab', 1, 1, false)).toEqual({ text: 'a\tb', selStart: 2, selEnd: 2 })
    })
    test('Tab with a selection indents every line it touches', () => {
      const r = indentSelection('one\ntwo\nthree', 1, 5, false)
      expect(r.text).toBe('\tone\n\ttwo\nthree')
      expect([r.selStart, r.selEnd]).toEqual([2, 7])
    })
    test('Shift-Tab outdents the caret line', () => {
      expect(indentSelection('a\n\t\tb', 4, 4, true)).toEqual({ text: 'a\n\tb', selStart: 3, selEnd: 3 })
    })
    test('Shift-Tab on an unindented line changes nothing', () => {
      expect(indentSelection('a', 1, 1, true).text).toBe('a')
    })
  })

  describe('planChildBlockWrite', () => {
    test('rewrites only the changed lines when the count is the same', () => {
      expect(planChildBlockWrite(['\ta', '\tb', '\tc'], ['\ta', '\tB', '\tc'])).toEqual({ rewrite: [{ offset: 1, raw: '\tB' }], insert: [], removeFrom: null })
    })
    test('an indent change counts as a change; tabs vs spaces does not', () => {
      expect(planChildBlockWrite(['  a', '\tb'], ['\ta', '\t\tb']).rewrite).toEqual([{ offset: 1, raw: '\t\tb' }])
    })
    test('extra new lines are inserted after the kept ones', () => {
      expect(planChildBlockWrite(['\ta'], ['\ta', '\tb', '\tc'])).toEqual({ rewrite: [], insert: ['\tb', '\tc'], removeFrom: null })
    })
    test('surplus old lines are removed', () => {
      expect(planChildBlockWrite(['\ta', '\tb', '\tc'], ['\tx'])).toEqual({ rewrite: [{ offset: 0, raw: '\tx' }], insert: [], removeFrom: 1 })
    })
    test('everything deleted', () => {
      expect(planChildBlockWrite(['\ta'], [])).toEqual({ rewrite: [], insert: [], removeFrom: 0 })
    })
  })

  describe('detectTaskMarkersFromParas', () => {
    test('uses how NotePlan typed bare * and - lines', () => {
      const n = paras([['open', '* This is a sample'], ['list', '\t- a bullet']])
      expect(detectTaskMarkersFromParas(n)).toEqual({ isAsteriskTodo: true, isDashTodo: false })
    })
    test('bracketed lines say nothing about the preference; unseen markers stay unknown', () => {
      const n = paras([['open', '- [ ] bracketed'], ['list', '* bullet']])
      expect(detectTaskMarkersFromParas(n)).toEqual({ isAsteriskTodo: false })
    })
  })
})
