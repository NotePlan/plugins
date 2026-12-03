// @flow
/* globals describe, expect, test, afterEach */

import { endGeneration, tryBeginGeneration } from '../generationLock'

afterEach(() => {
  endGeneration()
})

describe('generationLock', () => {
  test('a second generation does not start until the first ends', () => {
    expect(tryBeginGeneration()).toBe(true)
    expect(tryBeginGeneration()).toBe(false)
    endGeneration()
    expect(tryBeginGeneration()).toBe(true)
  })
})
