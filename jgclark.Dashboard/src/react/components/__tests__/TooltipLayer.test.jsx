// @flow
// Last updated 2026-12-21 for v2.8.0.b6 by @Claude
/* global describe, test, expect, jest, beforeEach, afterEach */

import React from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import '@testing-library/jest-dom'
import TooltipLayer from '../TooltipLayer.jsx'
import { calcTooltipPosition, getTooltipAnchorBox } from '../tooltipHelpers.js'

type SetupProps = { showHoverTooltips?: boolean, showLink?: boolean }

const Setup = ({ showHoverTooltips = true, showLink = true }: SetupProps): React.Node => (
  <>
    <button data-tooltip="Add a task">
      <i>icon</i>
    </button>
    {showLink && (
      <span data-tooltip-meta="Floating" data-tooltip-alt="Split">
        note
      </span>
    )}
    <p>other</p>
    <TooltipLayer showHoverTooltips={showHoverTooltips} />
  </>
)

const wait = (ms: number): void => {
  act(() => {
    jest.advanceTimersByTime(ms)
  })
}

/** Get the text of the tooltip, once the delay before showing it is over */
const shownText = (): ?string => {
  wait(500)
  return screen.queryByRole('tooltip')?.textContent
}

describe('TooltipLayer', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  test('waits 0.5s before showing, and moving within the trigger does not restart that', () => {
    render(<Setup />)
    fireEvent.pointerOver(screen.getByText('icon'))
    wait(400)
    fireEvent.pointerOver(screen.getByRole('button'))
    wait(99)
    expect(screen.queryByRole('tooltip')).toBeNull()
    wait(1)
    expect(screen.queryByRole('tooltip')).toHaveTextContent('Add a task')
  })

  test('replaces native tooltips, including on ancestors, so that only one shows', () => {
    render(
      <>
        <div title="Outer" data-testid="outer">
          <button title="Inner">
            <i data-testid="inner-icon"></i>
          </button>
        </div>
        <TooltipLayer showHoverTooltips={true} />
      </>,
    )
    fireEvent.pointerOver(screen.getByTestId('inner-icon'))
    expect(shownText()).toBe('Inner')
    expect(document.querySelector('[title]')).toBeNull()
    expect(screen.getByRole('button')).toHaveAttribute('aria-label', 'Inner') // as it has no text
    fireEvent.pointerOver(screen.getByTestId('outer'))
    expect(shownText()).toBe('Outer')
  })

  test('leaves native tooltips alone when hover tooltips are turned off', () => {
    render(
      <>
        <button title="Native">x</button>
        <TooltipLayer showHoverTooltips={false} />
      </>,
    )
    fireEvent.pointerOver(screen.getByText('x'))
    expect(shownText()).toBeUndefined()
    expect(screen.getByRole('button')).toHaveAttribute('title', 'Native')
  })

  test('never shows if the pointer leaves during the delay', () => {
    render(<Setup />)
    fireEvent.pointerOver(screen.getByText('icon'))
    wait(100)
    fireEvent.pointerOver(screen.getByText('other'))
    expect(shownText()).toBeUndefined()
  })

  test('shows hover text, including from a child element, and hides when leaving', () => {
    render(<Setup />)
    fireEvent.pointerOver(screen.getByText('icon'))
    expect(shownText()).toBe('Add a task')
    fireEvent.pointerOver(screen.getByText('other'))
    expect(shownText()).toBeUndefined()
  })

  test('does not show hover text when turned off', () => {
    render(<Setup showHoverTooltips={false} />)
    fireEvent.pointerOver(screen.getByText('icon'))
    expect(shownText()).toBeUndefined()
  })

  test('changes text as modifier keys change', () => {
    render(<Setup />)
    fireEvent.pointerOver(screen.getByText('note'))
    expect(shownText()).toBeUndefined()
    fireEvent.keyDown(document, { key: 'Meta', metaKey: true })
    expect(shownText()).toBe('Floating')
    fireEvent.keyUp(document, { key: 'Meta' })
    expect(shownText()).toBeUndefined()
    fireEvent.keyDown(document, { key: 'Alt', altKey: true })
    expect(shownText()).toBe('Split')
  })

  test('uses where the cursor is when the key is pressed, not where it entered', () => {
    const { container } = render(<Setup />)
    fireEvent(screen.getByText('note'), new MouseEvent('pointerover', { bubbles: true, clientX: 20, clientY: 5 }))
    fireEvent(screen.getByText('note'), new MouseEvent('pointermove', { bubbles: true, clientX: 90, clientY: 5 }))
    fireEvent.keyDown(document, { key: 'Alt', altKey: true })
    wait(500)
    expect(container.querySelector('.tooltipAnchor')).toHaveStyle({ left: '80px' })
  })

  test('uses a new element for each trigger, so WebKit does not remember an earlier flip', () => {
    render(<Setup />)
    fireEvent.pointerOver(screen.getByText('icon'))
    wait(500)
    const first = screen.getByRole('tooltip')
    fireEvent.pointerOver(screen.getByText('note'))
    fireEvent.keyDown(document, { key: 'Alt', altKey: true })
    expect(shownText()).toBe('Split')
    expect(screen.getByRole('tooltip')).not.toBe(first)
  })

  test.each([
    ['window blur', () => fireEvent.blur(window)],
    ['scroll', () => fireEvent.scroll(screen.getByText('other'))],
    ['pointer down', () => fireEvent.pointerDown(screen.getByText('icon'))],
  ])('hides on %s', (_name: string, action: () => mixed) => {
    render(<Setup />)
    fireEvent.pointerOver(screen.getByText('icon'))
    expect(shownText()).toBe('Add a task')
    act(() => {
      action()
    })
    expect(shownText()).toBeUndefined()
  })

  test('hides when the trigger is removed', async () => {
    const { rerender } = render(<Setup />)
    fireEvent.pointerOver(screen.getByText('note'))
    fireEvent.keyDown(document, { key: 'Alt', altKey: true })
    expect(shownText()).toBe('Split')
    rerender(<Setup showLink={false} />)
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull())
  })
})

describe('getTooltipAnchorBox', () => {
  const trigger = { left: 0, right: 300, top: 100, bottom: 120 }

  test('is at the cursor, with the height of the trigger', () => {
    expect(getTooltipAnchorBox(trigger, { x: 200, y: 102 })).toEqual({ left: 190, right: 190, top: 100, bottom: 120 })
  })

  test('reaches below the cursor when that is near the bottom of the trigger', () => {
    expect(getTooltipAnchorBox(trigger, { x: 200, y: 118 }).bottom).toBe(134)
  })
})

describe('calcTooltipPosition (fallback)', () => {
  const viewport = { width: 400, height: 300 }
  const tooltip = { width: 100, height: 20 }

  test.each([
    ['below, starting at the anchor', { left: 50, right: 50, top: 100, bottom: 120 }, { left: 50, top: 124 }],
    ['above if no room below', { left: 50, right: 50, top: 270, bottom: 290 }, { left: 50, top: 246 }],
    ['ending at the anchor if no room on the right', { left: 350, right: 350, top: 100, bottom: 120 }, { left: 250, top: 124 }],
    ['inside left edge', { left: -5, right: -5, top: 100, bottom: 120 }, { left: 0, top: 124 }],
    ['inside bottom edge if no room above or below', { left: 50, right: 50, top: 5, bottom: 295 }, { left: 50, top: 280 }],
  ])('%s', (_name: string, anchor: any, expected: { left: number, top: number }) => {
    expect(calcTooltipPosition(anchor, tooltip, viewport)).toEqual(expected)
  })
})
