/* globals describe, expect, test */

import { orderBatchKeepingFamilies } from '../moveBatchOrder.js'

const base = {
  noteType: 'Notes',
  type: 'open',
  priority: 0,
  indents: 0,
  content: '',
  rawContent: '',
}

describe('orderBatchKeepingFamilies', () => {
  test('orders by note then lineIndex and drops children whose parent is in the batch', () => {
    const other = { ...base, filename: 'a.md', lineIndex: 1, content: 'other', rawContent: 'other' }
    const parent = { ...base, filename: 'a.md', lineIndex: 3, content: 'parent', rawContent: 'parent', hasChild: true }
    const child = {
      ...base,
      filename: 'a.md',
      lineIndex: 4,
      content: 'child',
      rawContent: 'child',
      indents: 1,
      isAChild: true,
      parentFilename: 'a.md',
      parentLineIndex: 3,
    }
    const laterNote = { ...base, filename: 'b.md', lineIndex: 2, content: 'later', rawContent: 'later' }
    const ordered = orderBatchKeepingFamilies([child, laterNote, other, parent], () => null)
    expect(ordered.map((para) => `${para.filename}:${String(para.lineIndex)}`)).toEqual(['a.md:1', 'a.md:3', 'b.md:2'])
  })

  test('adds a missing parent so an orphan child is not moved on its own', () => {
    const child = {
      ...base,
      filename: 'note.md',
      lineIndex: 5,
      content: 'child',
      rawContent: '* child',
      indents: 1,
      isAChild: true,
      parentFilename: 'note.md',
      parentLineIndex: 2,
    }
    const parent = {
      ...base,
      filename: 'note.md',
      lineIndex: 2,
      content: 'parent',
      rawContent: '* parent',
      hasChild: true,
    }
    const ordered = orderBatchKeepingFamilies([child], (filename, lineIndex) => {
      if (filename === 'note.md' && lineIndex === 2) return parent
      return null
    })
    expect(ordered.map((para) => para.lineIndex)).toEqual([2])
  })

  test('walks a grandchild up to the top parent and acts on that parent once', () => {
    const grand = {
      ...base,
      filename: 'note.md',
      lineIndex: 6,
      content: 'grand',
      rawContent: 'grand',
      indents: 2,
      isAChild: true,
      parentFilename: 'note.md',
      parentLineIndex: 4,
    }
    const mid = {
      ...base,
      filename: 'note.md',
      lineIndex: 4,
      content: 'mid',
      rawContent: 'mid',
      indents: 1,
      isAChild: true,
      parentFilename: 'note.md',
      parentLineIndex: 1,
      hasChild: true,
    }
    const top = {
      ...base,
      filename: 'note.md',
      lineIndex: 1,
      content: 'top',
      rawContent: 'top',
      hasChild: true,
    }
    const ordered = orderBatchKeepingFamilies([grand], (filename, lineIndex) => {
      if (lineIndex === 4) return mid
      if (lineIndex === 1) return top
      return null
    })
    expect(ordered.map((para) => para.content)).toEqual(['top'])
  })
})
