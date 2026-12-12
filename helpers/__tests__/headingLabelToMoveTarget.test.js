// @flow
/* global describe, expect, test */

import { headingLabelToMoveTarget } from '../NPMoveItems'

describe('headingLabelToMoveTarget', () => {
  test('empty and bottom of note append', () => {
    expect(headingLabelToMoveTarget('')).toBe('<<bottom of note>>')
    expect(headingLabelToMoveTarget('⏬ (bottom of note)')).toBe('<<bottom of note>>')
  })

  test('top of note prepends', () => {
    expect(headingLabelToMoveTarget('⏫ (top of note)')).toBe('<<top of note>>')
  })

  test('strips markdown hashes from a real heading', () => {
    expect(headingLabelToMoveTarget('## Tasks')).toBe('Tasks')
    expect(headingLabelToMoveTarget('Tasks')).toBe('Tasks')
  })
})
