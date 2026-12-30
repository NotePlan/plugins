// @flow
// Last updated 2026-12-30 for v2.9.0 by @jgclark with Claude
/* global describe, test, expect, jest, beforeEach, afterEach */

import React from 'react'
import { fireEvent, render } from '@testing-library/react'
import { useTabBetweenControls } from '../useTabBetweenControls.js'

const Setup = ({ dialogOpen = false }: { dialogOpen?: boolean }): React.Node => {
  useTabBetweenControls()
  return (
    <div tabIndex={0} data-testid="window">
      <button id="refresh" className="HAButton"></button>
      <button id="search" className="BorderlessButton"></button>
      <div className="dropdown-content" style={{ visibility: 'hidden' }}>
        <input id="inClosedMenu" type="checkbox" />
      </div>
      <main className="dashboard-sections">
        <button id="moveAll" className="PCButton"></button>
        <div id="row">
          <a id="link" href="https://noteplan.co/">
            link
          </a>
        </div>
        <button id="disabled" className="PCButton" disabled></button>
        <input id="text" type="text" defaultValue="some text" />
        <textarea id="lines" onKeyDown={(e) => e.preventDefault()}></textarea>
      </main>
      {dialogOpen && (
        <div className="modal-backdrop">
          <dialog open>
            <button id="close" className="closeButton"></button>
            <button id="skip" className="skip-button"></button>
            <input id="switch" type="checkbox" />
            <button id="save" className="PCButton"></button>
          </dialog>
        </div>
      )}
    </div>
  )
}

const pressTab = (init: any = {}): ?string => {
  fireEvent.keyDown((document.activeElement: any), { key: 'Tab', ...init })
  return document.activeElement?.id
}
const focus = (id: string) => document.getElementById(id)?.focus()

describe('useTabBetweenControls()', () => {
  beforeEach(() => {
    // jsdom does no layout, so gives everything no size
    jest.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue(([{}]: any))
  })
  afterEach(() => {
    jest.restoreAllMocks()
  })

  test('Tab only stops at buttons with borders and inputs, then goes round again', () => {
    render(<Setup />)
    expect([pressTab(), pressTab(), pressTab(), pressTab()]).toEqual(['refresh', 'moveAll', 'text', 'lines'])
    ;(document.activeElement: any).blur()
    focus('text')
    expect(pressTab({ shiftKey: true })).toBe('moveAll')
    expect(pressTab({ shiftKey: true })).toBe('refresh')
    expect(pressTab({ shiftKey: true })).toBe('lines')
  })

  test('selects the text of an input', () => {
    render(<Setup />)
    focus('moveAll')
    pressTab()
    const input: any = document.getElementById('text')
    expect(input.value.slice(input.selectionStart, input.selectionEnd)).toBe('some text')
  })

  test('leaves Tab to a control that uses it, and other key combinations', () => {
    render(<Setup />)
    focus('lines')
    expect(pressTab()).toBe('lines')
    focus('refresh')
    expect(pressTab({ ctrlKey: true })).toBe('refresh')
  })

  test('starts from the selected item', () => {
    render(<Setup />)
    document.getElementById('row')?.setAttribute('aria-current', 'true')
    expect(pressTab()).toBe('text')
  })

  test('stays inside an open dialog', () => {
    render(<Setup dialogOpen={true} />)
    focus('refresh')
    expect([pressTab(), pressTab(), pressTab()]).toEqual(['switch', 'save', 'switch'])
    expect(pressTab({ shiftKey: true })).toBe('save')
  })
})
