// @flow
// Last updated 2026-12-24 for v2.8.1 by @jgclark with Claude
/* global afterEach, beforeEach, describe, expect, jest, test */

import { act, renderHook } from '@testing-library/react'
import { claimRequestForSending } from '../../pluginRequestLifecycle.js'
import { useAppContext } from '../AppContext.jsx'
import { MAX_QUEUE_WAIT_MS, usePluginRequest } from '../usePluginRequest.js'

jest.mock('../AppContext.jsx', () => ({ useAppContext: jest.fn() }))

const mockSend = jest.fn<Array<any>, any>()

/** Ask for an add, and record how it settles */
const startAdd = (): any => {
  const { result, unmount } = renderHook(() => usePluginRequest())
  const outcome: any = { settled: null, unmount }
  result.current('addTaskToNote', { taskText: 'x' }).then(
    (envelope) => (outcome.settled = envelope),
    (error) => (outcome.settled = error.message),
  )
  outcome.id = mockSend.mock.calls[0][1].__correlationId
  return outcome
}

const advance = async (ms: number): Promise<void> => {
  await act(async () => {
    jest.advanceTimersByTime(ms)
    await Promise.resolve()
  })
}

describe('usePluginRequest', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    mockSend.mockReset()
    mockSend.mockReturnValue(true)
    ;(useAppContext: any).mockReturnValue({ sendActionToPlugin: mockSend })
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  test('time spent queued does not count towards the timeout', async () => {
    const add = startAdd()
    await advance(30000)
    expect(add.settled).toBe(null)
    expect(claimRequestForSending(add.id)).toBe(true)
    await advance(9000)
    expect(add.settled).toBe(null)
    await act(async () => {
      window.dispatchEvent(new MessageEvent('message', { data: { type: 'RESPONSE', payload: { correlationId: add.id, success: true, data: null, message: 'added' } } }))
      await Promise.resolve()
    })
    expect(add.settled).toMatchObject({ success: true, message: 'added' })
  })

  test('a sent request with no reply times out', async () => {
    const add = startAdd()
    claimRequestForSending(add.id)
    await advance(10000)
    expect(add.settled).toMatch(/No reply/)
  })

  test('a request reported as never sent cannot be sent later', async () => {
    const add = startAdd()
    await advance(MAX_QUEUE_WAIT_MS)
    expect(add.settled).toMatch(/not sent/)
    expect(claimRequestForSending(add.id)).toBe(false)
  })

  test('a queued request is still sent after its component unmounts', () => {
    const add = startAdd()
    add.unmount()
    expect(claimRequestForSending(add.id)).toBe(true)
  })

  test('fails at once when the WebView refuses the request', async () => {
    mockSend.mockReturnValue(false)
    const add = startAdd()
    await advance(0)
    expect(add.settled).toMatch(/not sent/)
  })
})
