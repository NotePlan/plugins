// @flow
// Last updated 2026-12-19 for v2.8.0.b1 by @Claude
/* global describe, test, jest, expect, beforeEach */

import React from 'react'
import { act, render, screen, fireEvent } from '@testing-library/react'
import '@testing-library/jest-dom'
import Header from '../Header.jsx'
import { DEFAULT_SEARCH_PANEL_OPTIONS } from '../../../../constants.js'
import { useAppContext } from '../../AppContext.jsx'

jest.mock('../../AppContext.jsx', () => ({ useAppContext: jest.fn() }))
jest.mock('../../../customHooks/useSettingsDialogHandler.jsx', () => ({
  useSettingsDialogHandler: () => ({ isDialogOpen: false, openDialog: jest.fn(), closeDialog: jest.fn() }),
}))
jest.mock('../useLastFullRefresh.js', () => ({ __esModule: true, default: () => 'just now' }))
jest.mock('../PerspectiveSelector.jsx', () => ({ __esModule: true, default: () => null }))
jest.mock('../AddToAnyNote.jsx', () => ({ __esModule: true, default: () => null }))
jest.mock('../../DropdownMenu.jsx', () => ({ __esModule: true, default: () => null }))
jest.mock('../../SettingsDialog.jsx', () => ({ __esModule: true, default: () => null }))

const sendActionToPlugin = jest.fn<Array<any>, any>()
const now = new Date()

const mockContext = (flagValue?: boolean, pluginDataChanges: any = {}) => {
  ;(useAppContext: any).mockReturnValue({
    dashboardSettings: { FFlag_ShowSearchPanel: flagValue },
    dispatchDashboardSettings: jest.fn(),
    sendActionToPlugin,
    pluginData: { sections: [], logSettings: { _logLevel: 'none' }, platform: 'macOS', searchPanelOptions: { ...DEFAULT_SEARCH_PANEL_OPTIONS, caseSensitiveSearching: true }, ...pluginDataChanges },
  })
}

const renderHeader = (flagValue?: boolean) => {
  mockContext(flagValue)
  return render(<Header lastFullRefresh={now} />)
}

describe('Header: FFlag_ShowSearchPanel', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    sendActionToPlugin.mockReturnValue(true)
  })

  test('flag off or unset: shows the simple search bar, not the panel button', () => {
    renderHeader()
    expect(screen.getByTitle('Search')).toBeInTheDocument()
    expect(screen.queryByTitle('Open search panel')).not.toBeInTheDocument()
  })

  test('flag on: button opens the panel, and searching sends startSearch', () => {
    const { container } = renderHeader(true)
    expect(screen.queryByTitle('Search')).not.toBeInTheDocument()
    fireEvent.click(screen.getByTitle('Open search panel'))
    expect(container.querySelector('.search-panel-container.open')).toBeInTheDocument()

    const input = screen.getByPlaceholderText('Search terms...')
    fireEvent.change(input, { target: { value: 'budget' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    // Untouched switches are as given by the plugin
    expect(sendActionToPlugin).toHaveBeenCalledWith(
      'startSearch',
      {
        stringToEvaluate: 'budget',
        from: 'searchPanel',
        searchPanelOptions: {
          noteTypesToInclude: ['notes', 'calendar'],
          applyCurrentFilteringToSearch: false,
          dontSearchFutureItems: false,
          caseSensitiveSearching: true,
          fullWordSearching: false,
        },
      },
      'Search button clicked',
      false,
    )
  })

  test('rest of the window is darkened only while the panel is open, and clicking there closes it', () => {
    const { container } = renderHeader(true)
    const getBackdrop = (): any => container.querySelector('.search-panel-backdrop')
    expect(getBackdrop()).toBeNull()
    fireEvent.click(screen.getByTitle('Open search panel'))
    expect(getBackdrop()).toBeInTheDocument()
    fireEvent.mouseUp(getBackdrop())
    expect(getBackdrop()).toBeNull()
    expect(container.querySelector('.search-panel-container.open')).toBeNull()
  })

  const startSearch = () => {
    const result = renderHeader(true)
    fireEvent.click(screen.getByTitle('Open search panel'))
    fireEvent.change(screen.getByPlaceholderText('Search terms...'), { target: { value: 'budget' } })
    fireEvent.click(screen.getByText('Search'))
    const update = (pluginDataChanges: any) => {
      mockContext(true, pluginDataChanges)
      result.rerender(<Header lastFullRefresh={new Date()} />)
    }
    const isOpen = () => result.container.querySelector('.search-panel-container.open') !== null
    return { update, isOpen }
  }

  test('panel stays open, showing progress, until the search finishes', () => {
    const { update, isOpen } = startSearch()
    const expectSearching = () => {
      expect(isOpen()).toBe(true)
      expect(screen.getByText('Searching ...')).toBeDisabled()
      expect(screen.queryByText('Cancel')).not.toBeInTheDocument()
    }
    expectSearching() // straight away, before the plugin responds
    update({ refreshing: ['SEARCH'] })
    expectSearching()
    fireEvent.mouseUp(document.body) // clicking outside doesn't close it
    expectSearching()
    update({ refreshing: false })
    expect(isOpen()).toBe(false)
  })

  test('panel closes when results arrive, even if the plugin was never seen to be searching', () => {
    const { update, isOpen } = startSearch()
    update({ refreshing: false, sections: [{ sectionCode: 'SEARCH', generatedDate: new Date(), sectionItems: [] }] })
    expect(isOpen()).toBe(false)
  })

  test('if the plugin is too busy to take the search, the panel is left ready to try again', () => {
    sendActionToPlugin.mockReturnValue(false)
    const { isOpen } = startSearch()
    expect(isOpen()).toBe(true)
    expect(screen.getByText('Search')).toBeEnabled()
    expect((screen.getByPlaceholderText('Search terms...'): any).value).toBe('budget')
  })

  test('each switch changes its own option', () => {
    renderHeader(true)
    fireEvent.click(screen.getByTitle('Open search panel'))
    for (const label of ['Include Calendar notes', 'Apply Perspective filtering?', 'Include future items?', 'Case sensitive searching?', 'Match full words only?']) {
      fireEvent.click(screen.getByLabelText(label))
    }
    fireEvent.change(screen.getByPlaceholderText('Search terms...'), { target: { value: 'budget' } })
    fireEvent.click(screen.getByText('Search'))
    expect(sendActionToPlugin.mock.calls[0][1].searchPanelOptions).toEqual({
      noteTypesToInclude: ['notes'],
      applyCurrentFilteringToSearch: true,
      dontSearchFutureItems: true,
      caseSensitiveSearching: false,
      fullWordSearching: true,
    })
  })

  test('switches keep their state when the panel is closed and reopened', () => {
    renderHeader(true)
    fireEvent.click(screen.getByTitle('Open search panel'))
    fireEvent.click(screen.getByLabelText('Match full words only?'))
    jest.useFakeTimers()
    fireEvent.click(screen.getByText('Cancel'))
    act(() => {
      jest.advanceTimersByTime(340)
    })
    expect(screen.getByLabelText('Match full words only?')).toBeInTheDocument() // still there to be animated
    act(() => {
      jest.advanceTimersByTime(100) // the panel is removed after its closing animation
    })
    jest.useRealTimers()
    expect(screen.queryByLabelText('Match full words only?')).not.toBeInTheDocument()
    const dateSpy = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000) // get past the button's double-click guard
    fireEvent.click(screen.getByTitle('Open search panel'))
    dateSpy.mockRestore()
    expect((screen.getByLabelText('Match full words only?'): any).checked).toBe(true)
  })

  test('will not search with no note types selected', () => {
    renderHeader(true)
    fireEvent.click(screen.getByTitle('Open search panel'))
    fireEvent.click(screen.getByLabelText('Include Regular notes'))
    fireEvent.click(screen.getByLabelText('Include Calendar notes'))
    const input = screen.getByPlaceholderText('Search terms...')
    fireEvent.change(input, { target: { value: 'budget' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.getByText('Search')).toBeDisabled()
    expect(sendActionToPlugin).not.toHaveBeenCalled()
  })

  test('tapping the help icon opens the help, and tapping it again or elsewhere closes it', () => {
    renderHeader(true)
    fireEvent.click(screen.getByTitle('Open search panel'))
    const helpButton = screen.getByLabelText('Search help')
    const tap = (element: any) => {
      fireEvent.pointerDown(element)
      fireEvent.mouseUp(element)
      fireEvent.click(element)
    }
    const expectOpen = (open: boolean) => {
      expect(helpButton).toHaveAttribute('aria-expanded', String(open))
      expect((helpButton.parentElement: any).classList.contains('open')).toBe(open)
    }
    expectOpen(false)
    tap(helpButton)
    expectOpen(true)
    tap(screen.getByRole('tooltip')) // e.g. to scroll it or use its link
    expectOpen(true)
    tap(helpButton)
    expectOpen(false)
    tap(helpButton)
    tap(screen.getByPlaceholderText('Search terms...'))
    expectOpen(false)
    expect(screen.getByText('Cancel')).toBeInTheDocument() // the panel itself is still open
  })

  test('has search syntax help straight after the search box', () => {
    renderHeader(true)
    fireEvent.click(screen.getByTitle('Open search panel'))
    const helpButton = screen.getByLabelText('Search help')
    expect((screen.getByPlaceholderText('Search terms...').nextElementSibling: any)).toContainElement((helpButton: any))
    expect(screen.getByRole('tooltip')).toHaveTextContent(/May find in same line: termA OR termB/)
  })
})
