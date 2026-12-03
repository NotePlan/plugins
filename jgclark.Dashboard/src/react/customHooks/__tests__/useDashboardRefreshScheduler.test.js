// @flow
/* globals describe, expect, test */

import { chooseRefreshRequest } from '../useDashboardRefreshScheduler.js'

const minute = 60000

const base = {
  nowMs: 10 * minute,
  lastFullRefreshMs: 10 * minute,
  lastFullAttemptMs: 0,
  lastTbAttemptMs: 10 * minute,
  idleMinutes: 10,
  tbEnabled: true,
  paused: false,
  todayKey: '2026-12-03',
  lastFullRefreshDayKey: '2026-12-03',
}

describe('chooseRefreshRequest', () => {
  test('sends nothing while hidden, interacting, or in demo', () => {
    expect(chooseRefreshRequest({ ...base, paused: true, nowMs: base.nowMs + 11 * minute })).toBe(null)
  })

  test('a full refresh that is due wins over Time Block', () => {
    expect(chooseRefreshRequest({
      ...base,
      nowMs: base.nowMs + 11 * minute,
      lastTbAttemptMs: 0,
    })).toBe('full')
  })

  test('a late gap still chooses a full refresh', () => {
    expect(chooseRefreshRequest({
      ...base,
      nowMs: base.nowMs + 66 * minute,
    })).toBe('full')
  })

  test('does not start Time Block while a due full refresh is waiting out its retry gap', () => {
    expect(chooseRefreshRequest({
      ...base,
      nowMs: base.nowMs + 11 * minute,
      lastFullAttemptMs: base.nowMs + 11 * minute - 30000,
      lastTbAttemptMs: 0,
    })).toBe(null)
  })

  test('Time Block waits 60s and is skipped when disabled', () => {
    expect(chooseRefreshRequest({
      ...base,
      lastTbAttemptMs: base.nowMs - 30000,
    })).toBe(null)
    expect(chooseRefreshRequest({
      ...base,
      lastTbAttemptMs: base.nowMs - minute,
    })).toBe('tb')
    expect(chooseRefreshRequest({
      ...base,
      tbEnabled: false,
      lastTbAttemptMs: 0,
    })).toBe(null)
  })

  test('a new calendar day requests a full refresh even when the idle interval is off', () => {
    expect(chooseRefreshRequest({
      ...base,
      idleMinutes: 0,
      todayKey: '2026-12-04',
    })).toBe('full')
  })
})
