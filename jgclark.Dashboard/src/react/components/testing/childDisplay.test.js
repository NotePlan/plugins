/* globals describe, expect, test */

import { childDisplayForList } from '../childDisplay.js'

describe('childDisplayForList', () => {
  test('indents a child one level under its shown parent', () => {
    const items = [
      { ID: 'p', para: { isAChild: false } },
      { ID: 'c', parentID: 'p', para: { isAChild: true, indents: 1 } },
    ]
    expect(childDisplayForList(items)).toEqual([
      { displayIndent: 0, orphanChild: false },
      { displayIndent: 1, orphanChild: false },
    ])
  })

  test('shows a middle task flush with a marker, and indents its child under it', () => {
    const items = [
      { ID: 'mid', parentID: 'gone', para: { isAChild: true, indents: 1 } },
      { ID: 'grand', parentID: 'mid', para: { isAChild: true, indents: 2 } },
    ]
    expect(childDisplayForList(items)).toEqual([
      { displayIndent: 0, orphanChild: true },
      { displayIndent: 1, orphanChild: false },
    ])
  })

  test('does not use the note indent when the parent row is missing', () => {
    const items = [{ ID: 'c', parentID: 'missing', para: { isAChild: true, indents: 3 } }]
    expect(childDisplayForList(items)).toEqual([{ displayIndent: 0, orphanChild: true }])
  })

  test('marks a child whose parent was never in the section', () => {
    const items = [{ ID: 'c', parentMissingFromSection: true, para: { isAChild: true, indents: 1 } }]
    expect(childDisplayForList(items)).toEqual([{ displayIndent: 0, orphanChild: true }])
  })

  test('indents a next action under its project row', () => {
    const items = [
      { ID: 'proj', itemType: 'project' },
      { ID: 'na', parentID: 'proj', itemType: 'open', para: { isAChild: true, indents: 1 } },
    ]
    expect(childDisplayForList(items)).toEqual([
      { displayIndent: 0, orphanChild: false },
      { displayIndent: 1, orphanChild: false },
    ])
  })

  test('does not mark a child in a section that never linked parents', () => {
    const items = [{ ID: 'c', para: { isAChild: true, indents: 1 } }]
    expect(childDisplayForList(items)).toEqual([{ displayIndent: 0, orphanChild: false }])
  })
})
