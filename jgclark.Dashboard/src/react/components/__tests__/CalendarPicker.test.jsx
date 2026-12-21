// @flow
// jgclark.Dashboard/src/react/components/__tests__/CalendarPicker.test.jsx
// Last updated 2026-12-19 for v2.7.0.b13 by @jgclark + @Claude
/* global describe, test, jest, expect */

import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import '@testing-library/jest-dom'
import CalendarPicker from '../CalendarPicker.jsx'

jest.mock('react-day-picker', () => ({
  DayPicker: ({ onSelect }: { onSelect: (date: Date) => void }) => <button onClick={() => onSelect(new Date(2026, 11, 25))}>25 December</button>,
}))

describe('CalendarPicker', () => {
  test('shows its button on its own when no segmentButtons are given', () => {
    render(<CalendarPicker onSelectDate={jest.fn<[Date], void>()} buttonText="Pick date" />)
    expect(screen.getByRole('button', { name: 'Pick date' })).toBeInTheDocument()
    expect(screen.queryByRole('group')).not.toBeInTheDocument()
  })

  test('puts its button last in the same group as the segmentButtons', () => {
    render(<CalendarPicker onSelectDate={jest.fn<[Date], void>()} buttonText="Pick date" segmentButtons={[<button key="1w">Skip 1w</button>]} segmentLabel="Skip review" />)
    const group = screen.getByRole('group', { name: 'Skip review' })
    expect(Array.from(group.children).map((child) => child.textContent)).toEqual(['Skip 1w', 'Pick date'])
  })

  test('opens the calendar outside the group, so the group cannot clip it, and passes on the chosen date', () => {
    const onSelectDate = jest.fn<[Date], void>()
    render(<CalendarPicker onSelectDate={onSelectDate} buttonText="Pick date" segmentButtons={[<button key="1w">Skip 1w</button>]} segmentLabel="Skip review" />)
    expect(screen.queryByText('25 December')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Pick date' }))
    const day = screen.getByText('25 December')
    expect(screen.getByRole('group', { name: 'Skip review' })).not.toContainElement(day)

    fireEvent.click(day)
    expect(onSelectDate).toHaveBeenCalledWith(new Date(2026, 11, 25))
  })
})
