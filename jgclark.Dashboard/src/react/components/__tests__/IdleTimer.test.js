// @flow
/* globals describe, expect, test */

import { shouldRunIdleRefresh } from '../IdleTimer.jsx'

describe('shouldRunIdleRefresh', () => {
  const tenMinutes = 10 * 60 * 1000

  test('waits until the idle interval has elapsed', () => {
    expect(shouldRunIdleRefresh(tenMinutes - 1, tenMinutes)).toBe(false)
    expect(shouldRunIdleRefresh(tenMinutes, tenMinutes)).toBe(true)
  })

  test('still refreshes when the tick is late', () => {
    expect(shouldRunIdleRefresh(tenMinutes + 15000, tenMinutes)).toBe(true)
    expect(shouldRunIdleRefresh(4 * 60 * 60 * 1000, tenMinutes)).toBe(true)
  })
})
