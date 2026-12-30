// @flow
// Last updated 2026-12-30 for v2.9.0 by @jgclark with Claude
/* global describe, test, expect, jest, beforeEach */

import React from 'react'
import { act, fireEvent, render, waitFor } from '@testing-library/react'
import { showMessageYesNoCancel } from '@helpers/react/userInput'
import { getItemKey } from '../../components/keyboardShortcuts.js'
import { useKeyboardShortcuts } from '../useKeyboardShortcuts.js'

jest.mock('@helpers/react/userInput', () => ({ showMessageYesNoCancel: jest.fn() }))

const makeTask = (ID: string, content: string, sectionCode: string = 'DY'): any => ({
  ID,
  sectionCode,
  itemType: 'open',
  para: { filename: '20261229.md', content, noteType: 'Calendar' },
})
const makeSection = (ID: string, sectionItems: Array<any>, sectionCode: string = 'DY'): any => ({ ID, sectionCode, sectionItems })

const iconClicked = jest.fn<[string, { metaKey: boolean, ctrlKey: boolean }], void>()
const linkClicked = jest.fn<[string, boolean], void>()
const refreshClicked = jest.fn<[], void>()
const sendActionToPlugin: any = jest.fn(() => true)
const dispatch: any = jest.fn()
const onShowHelp: any = jest.fn()
let pluginAccepts = true

const Setup = ({ sections, overlay = false }: { sections: Array<any>, overlay?: boolean }): React.Node => {
  useKeyboardShortcuts({ sections, rescheduleNotMove: false, sendActionToPlugin, dispatch, onShowHelp })
  return (
    <div>
      <div className="header">
        <button className="refreshButton" onClick={() => refreshClicked()}></button>
        <input data-testid="input" />
      </div>
      {overlay && <dialog open></dialog>}
      <main className="dashboard-sections">
        {sections.map((section) => (
          <div key={section.ID} className="sectionItemsGrid" id={`${section.ID}-Section`}>
            {section.sectionItems.map((item) => (
              <div key={`${item.ID}_${getItemKey(item)}`} className="sectionItemRow" id={item.ID} data-item-key={getItemKey(item)}>
                <div className="itemIcon">
                  <i
                    onClick={(e) => {
                      iconClicked(item.ID, { metaKey: e.metaKey, ctrlKey: e.ctrlKey })
                      if (pluginAccepts) document.getElementById(item.ID)?.classList.add('fadeOutAndHide')
                    }}
                  ></i>
                </div>
                <a className="content" onClick={(e) => linkClicked(item.ID, e.altKey)}></a>
              </div>
            ))}
          </div>
        ))}
      </main>
    </div>
  )
}

const press = (key: string, init: any = {}, target: any = document.body): boolean => fireEvent.keyDown(target, { key, ...init })
const selectedID = (): ?string => document.querySelector('[aria-current="true"]')?.id
const twoSections = (): Array<any> => [makeSection('0', [makeTask('0-0', 'A'), makeTask('0-1', 'B'), makeTask('0-2', 'C')]), makeSection('1', [makeTask('1-0', 'D')])]

describe('useKeyboardShortcuts()', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    pluginAccepts = true
    ;(HTMLElement.prototype: any).scrollIntoView = jest.fn()
  })

  test('moves the selection by item and section, stopping at the ends', () => {
    render(<Setup sections={twoSections()} />)
    press('ArrowDown')
    expect(selectedID()).toBe('0-0')
    press('j')
    expect(selectedID()).toBe('0-1')
    press('ArrowDown', { shiftKey: true })
    expect(selectedID()).toBe('1-0')
    press('ArrowDown')
    expect(selectedID()).toBe('1-0')
    press('k')
    expect(selectedID()).toBe('0-2')
    press('ArrowUp', { shiftKey: true })
    expect(selectedID()).toBe('0-0')
    press('Escape')
    expect(selectedID()).toBeUndefined()
  })

  test('completes and cancels, then selects the next item', () => {
    render(<Setup sections={twoSections()} />)
    press('ArrowDown')
    press(' ')
    expect(iconClicked).toHaveBeenLastCalledWith('0-0', { metaKey: false, ctrlKey: false })
    expect(selectedID()).toBe('0-1')
    press('x')
    expect(iconClicked).toHaveBeenLastCalledWith('0-1', { metaKey: true, ctrlKey: false })
    expect(selectedID()).toBe('0-2')
  })

  test('selecting an item takes the focus from a button, so Space acts on the item', () => {
    render(<Setup sections={twoSections()} />)
    const button: any = document.querySelector('.refreshButton')
    button.focus()
    press('ArrowDown', {}, button)
    expect(document.activeElement).toBe(document.body)
    press(' ', {}, document.activeElement)
    expect(iconClicked).toHaveBeenCalledTimes(1)
  })

  test('holding a key down only acts once', () => {
    render(<Setup sections={twoSections()} />)
    press('ArrowDown')
    press(' ')
    press(' ', { repeat: true })
    expect(iconClicked).toHaveBeenCalledTimes(1)
  })

  test('keeps the selection and says so if the plugin is busy', () => {
    pluginAccepts = false
    render(<Setup sections={twoSections()} />)
    press('ArrowDown')
    press(' ')
    expect(selectedID()).toBe('0-0')
    expect(dispatch).toHaveBeenCalledWith('SHOW_TOAST', expect.anything())
  })

  test('follows the item when a refresh renumbers the rows', async () => {
    const { rerender } = render(<Setup sections={twoSections()} />)
    press('ArrowDown')
    press('ArrowDown')
    rerender(<Setup sections={[makeSection('0', [makeTask('0-0', 'B'), makeTask('0-1', 'C')])]} />)
    await waitFor(() => expect(selectedID()).toBe('0-0'))
    // and when the item itself has gone, uses the one now in its place
    rerender(<Setup sections={[makeSection('0', [makeTask('0-0', 'C')])]} />)
    await waitFor(() => expect(selectedID()).toBe('0-0'))
  })

  test('moves an item to today', () => {
    render(<Setup sections={twoSections()} />)
    press('ArrowDown')
    press('t')
    expect(sendActionToPlugin).toHaveBeenCalledWith('moveFromCalToCal', expect.objectContaining({ controlStr: 't', sectionCodes: ['DY', 'DT'] }), expect.anything(), true)
    expect(selectedID()).toBe('0-1')
  })

  test('keeps a task selected when deleting, until it has gone', async () => {
    const { rerender } = render(<Setup sections={twoSections()} />)
    press('ArrowDown')
    press('Backspace')
    expect(sendActionToPlugin).toHaveBeenCalledWith('deleteItem', expect.objectContaining({ actionType: 'deleteItem' }), expect.anything(), true)
    expect(selectedID()).toBe('0-0')
    rerender(<Setup sections={[makeSection('0', [makeTask('0-1', 'B'), makeTask('0-2', 'C')])]} />)
    await waitFor(() => expect(selectedID()).toBe('0-1'))
  })

  test('opens an item in Split View', () => {
    render(<Setup sections={twoSections()} />)
    press('ArrowDown')
    press('ø', { code: 'KeyO', altKey: true })
    expect(linkClicked).toHaveBeenCalledWith('0-0', true)
  })

  test('never cancels a reminder, and asks before deleting one', async () => {
    const reminder: any = { ID: 'REM-0', sectionCode: 'REM', itemType: 'reminder', reminder: { id: 'r1', title: 'Call' } }
    const answer: any = showMessageYesNoCancel
    render(<Setup sections={[makeSection('REM', [reminder], 'REM')]} />)
    press('ArrowDown')
    press('x')
    expect(iconClicked).not.toHaveBeenCalled()
    answer.mockResolvedValueOnce(false)
    await act(() => {
      press('Backspace')
      return Promise.resolve()
    })
    expect(iconClicked).not.toHaveBeenCalled()
    answer.mockResolvedValueOnce('Delete')
    await act(() => {
      press('Backspace')
      return Promise.resolve()
    })
    expect(iconClicked).toHaveBeenCalledWith('REM-0', { metaKey: false, ctrlKey: true })
  })

  test('header keys work, but not while typing or with a dialog open', () => {
    const { getByTestId, rerender } = render(<Setup sections={twoSections()} />)
    press('r')
    expect(refreshClicked).toHaveBeenCalledTimes(1)
    press('?', { shiftKey: true })
    expect(onShowHelp).toHaveBeenCalledTimes(1)
    press('r', {}, getByTestId('input'))
    rerender(<Setup sections={twoSections()} overlay={true} />)
    press('r')
    expect(refreshClicked).toHaveBeenCalledTimes(1)
  })
})
