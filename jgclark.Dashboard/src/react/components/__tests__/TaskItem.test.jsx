// @flow
// Last updated 2026-12-30 for v2.8.1 by @jgclark with Claude
/* global describe, test, expect, jest, beforeEach, afterEach */

import React from 'react'
import { act, fireEvent, render } from '@testing-library/react'
import TaskItem from '../TaskItem.jsx'

const mockSendActionToPlugin = jest.fn<Array<any>, boolean>(() => true)
jest.mock('../AppContext.jsx', () => ({ useAppContext: () => ({ sendActionToPlugin: mockSendActionToPlugin }) }))
jest.mock('../ItemContent.jsx', () => ({ __esModule: true, default: () => null }))

const item: any = { ID: '0-0', sectionCode: 'DT', itemType: 'open', para: { filename: 'a.md', content: 'A' } }
const section: any = { ID: '0', sectionCode: 'DT', sectionItems: [item] }

const clickIcon = (eventInit: any): void => {
  const icon: any = document.querySelector('.itemIcon > i')
  fireEvent.click(icon, eventInit)
  act(() => {
    jest.advanceTimersByTime(1000)
  })
}

describe('TaskItem', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    mockSendActionToPlugin.mockClear()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  test('hides the row when completed', () => {
    render(<TaskItem item={item} thisSection={section} />)
    clickIcon({})
    expect(mockSendActionToPlugin.mock.calls[0][0]).toBe('completeTask')
    expect(document.getElementById('0-0')).toBeNull()
  })

  test('keeps the row when asking to delete, as the answer may be No', () => {
    render(<TaskItem item={item} thisSection={section} />)
    clickIcon({ ctrlKey: true })
    expect(mockSendActionToPlugin.mock.calls[0][0]).toBe('deleteItem')
    expect(document.getElementById('0-0')?.classList.contains('fadeOutAndHide')).toBe(false)
  })
})
