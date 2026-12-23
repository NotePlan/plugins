// @flow
// Last updated 2026-12-23 for v2.8.0.b8 by @dwertheimer with Claude
/* global describe, test, jest, expect, beforeEach */

import React from 'react'
import { act, render, screen, fireEvent } from '@testing-library/react'
import '@testing-library/jest-dom'
import { renderItem } from '../../support/uiElementRenderHelpers'
import { createDashboardSettingsItems } from '../../../dashboardSettings'

const mockRequest = jest.fn<Array<any>, any>()
jest.mock('../usePluginRequest.js', () => ({ usePluginRequest: () => mockRequest }))
jest.mock('../PerspectiveSettings.jsx', () => ({ __esModule: true, default: () => null }))
jest.mock('../MultiSelectSpaces.jsx', () => ({ __esModule: true, default: () => null }))

const notes = [
  { title: 'Current focus', filename: 'Work/focus.md', type: 'Notes' },
  { title: 'Shopping', filename: 'Home/shopping.md', type: 'Notes' },
]
const onFieldChange = jest.fn<Array<any>, any>()

/** Render the real Notes section setting, holding its value as SettingsDialog does */
const Harness = ({ initial }: { initial: string }): React.Node => {
  const [value, setValue] = React.useState(initial)
  const item: any = createDashboardSettingsItems({ notesSectionFilename: value }).find((i) => i.key === 'notesSectionFilename')
  return renderItem({
    index: 0,
    item,
    labelPosition: 'right',
    controlEnd: true,
    handleFieldChange: (key: string, newValue: any) => {
      onFieldChange(key, newValue)
      setValue(newValue)
    },
  })
}

const openPicker = async () => {
  await act(async () => {
    fireEvent.mouseDown(screen.getByLabelText('Note to show'))
    await Promise.resolve()
  })
}

describe('NotePickerSetting', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockRequest.mockResolvedValue({ success: true, data: notes })
  })

  test('shows the saved filename without loading notes', () => {
    render(<Harness initial="Old/deleted.md" />)
    expect(screen.getByLabelText('Note to show')).toHaveValue('Old/deleted.md')
    expect(mockRequest).not.toHaveBeenCalled()
  })

  test('opening loads notes once, and choosing one saves its filename', async () => {
    render(<Harness initial="" />)
    await openPicker()
    fireEvent.click(await screen.findByText(/Current focus/))
    expect(onFieldChange).toHaveBeenCalledWith('notesSectionFilename', 'Work/focus.md')
    expect(screen.getByLabelText('Note to show')).toHaveValue('Current focus')
    await openPicker()
    expect(mockRequest).toHaveBeenCalledTimes(1)
  })

  test('lists templates, but not forms', async () => {
    mockRequest.mockResolvedValue({
      success: true,
      data: [...notes, { title: 'Verse template', filename: '@Templates/verse.md', type: 'Notes' }, { title: 'Survey form', filename: '@Forms/survey.md', type: 'Notes' }],
    })
    render(<Harness initial="" />)
    await openPicker()
    expect(screen.queryByText(/Survey form/)).not.toBeInTheDocument()
    fireEvent.click(await screen.findByText(/Verse template/))
    expect(onFieldChange).toHaveBeenCalledWith('notesSectionFilename', '@Templates/verse.md')
  })

  test('clear button blanks the setting', () => {
    render(<Harness initial="Work/focus.md" />)
    fireEvent.click(screen.getByLabelText('Clear note'))
    expect(onFieldChange).toHaveBeenCalledWith('notesSectionFilename', '')
    expect(screen.queryByLabelText('Clear note')).not.toBeInTheDocument()
  })

  test('a failed load shows a message, and opening again retries', async () => {
    mockRequest.mockRejectedValueOnce(new Error('timeout'))
    render(<Harness initial="" />)
    await openPicker()
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load notes')
    await openPicker()
    expect(mockRequest).toHaveBeenCalledTimes(2)
    expect(await screen.findByText(/Current focus/)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
