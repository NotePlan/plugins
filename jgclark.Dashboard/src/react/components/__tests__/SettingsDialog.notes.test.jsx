// @flow
// Last updated 2026-12-30 for v2.9.0 by @jgclark with Claude
/* global describe, test, jest, expect, beforeEach */

import React from 'react'
import { act, render, screen, fireEvent } from '@testing-library/react'
import '@testing-library/jest-dom'
import SettingsDialog from '../SettingsDialog.jsx'
import { useAppContext } from '../AppContext.jsx'
import { createDashboardSettingsItems } from '../../../dashboardSettings'

const mockRequest = jest.fn<Array<any>, any>()
jest.mock('../AppContext.jsx', () => ({ useAppContext: jest.fn() }))
jest.mock('../usePluginRequest.js', () => ({ usePluginRequest: () => mockRequest }))
jest.mock('../PerspectiveSettings.jsx', () => ({ __esModule: true, default: () => null }))
jest.mock('../MultiSelectSpaces.jsx', () => ({ __esModule: true, default: () => null }))
jest.mock('@helpers/react/DynamicDialog/OrderingPanel.jsx', () => ({ __esModule: true, default: () => null }))

const onSaveChanges = jest.fn<Array<any>, any>()
const setReactSettings = jest.fn<Array<any>, any>()

const renderDialog = (dashboardSettings: any) => {
  ;(useAppContext: any).mockReturnValue({
    dashboardSettings,
    pluginData: { sections: [], version: 'test' },
    sendActionToPlugin: jest.fn(),
    reactSettings: {},
    setReactSettings,
  })
  render(<SettingsDialog items={createDashboardSettingsItems(dashboardSettings)} onSaveChanges={onSaveChanges} />)
}

const save = (): any => {
  fireEvent.click(screen.getByText('Save & Close'))
  return onSaveChanges.mock.calls[0][0]
}

describe('SettingsDialog: note for the Notes section', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockRequest.mockResolvedValue({ success: true, data: [{ title: 'New note', filename: 'New.md', type: 'Notes' }] })
  })

  test('choosing a note and saving turns on Show Notes', async () => {
    renderDialog({ notesSectionFilename: '', showNotesSection: false })
    await act(async () => {
      fireEvent.mouseDown(screen.getByLabelText('Note to show'))
      await Promise.resolve()
    })
    fireEvent.click(await screen.findByText(/New note/))
    expect(save()).toMatchObject({ notesSectionFilename: 'New.md', showNotesSection: true })
  })

  test('saving another setting leaves Show Notes as it was', () => {
    renderDialog({ notesSectionFilename: 'Old.md', showNotesSection: false })
    fireEvent.click(screen.getAllByRole('checkbox')[0])
    expect(save().showNotesSection).toBeUndefined()
  })

  test('clearing the note does not turn on Show Notes', () => {
    renderDialog({ notesSectionFilename: 'Old.md', showNotesSection: false })
    fireEvent.click(screen.getByLabelText('Clear note'))
    const saved = save()
    expect(saved.notesSectionFilename).toBe('')
    expect(saved.showNotesSection).toBeUndefined()
  })
})

describe('SettingsDialog: Escape', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  test('clears the filter first, then closes without saving', () => {
    renderDialog({ notesSectionFilename: '' })
    const filter: any = screen.getByPlaceholderText(/Filter settings/)
    fireEvent.change(filter, { target: { value: 'note' } })
    fireEvent.keyDown(filter, { key: 'Escape' })
    expect(filter.value).toBe('')
    expect(setReactSettings).not.toHaveBeenCalled()

    fireEvent.keyDown(filter, { key: 'Escape' })
    expect(setReactSettings).toHaveBeenCalledTimes(1)
    expect(setReactSettings.mock.calls[0][0]({}).settingsDialog.isOpen).toBe(false)
    expect(onSaveChanges).not.toHaveBeenCalled()
  })

  test('leaves the dialog open if a control in it used the key', () => {
    renderDialog({ notesSectionFilename: '' })
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    event.preventDefault()
    fireEvent(document.body || document, event)
    expect(setReactSettings).not.toHaveBeenCalled()
  })
})
