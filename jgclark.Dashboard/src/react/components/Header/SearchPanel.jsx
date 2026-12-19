// @flow
//--------------------------------------------------------------------------
// Dashboard React component to show the Search Panel.
// Called by Header component.
// Last updated 2026-12-19 for v2.8.0.b2 by @Claude
//--------------------------------------------------------------------------

//--------------------------------------------------------------------------
// Imports
//--------------------------------------------------------------------------
import React, { useEffect, useRef, useState, useCallback, type Node } from 'react'
import type { TSearchPanelOptions } from '../../../types.js'
import './SearchPanel.css' // Import the CSS file
import { useAppContext } from '../AppContext.jsx'
import { logDebug } from '@helpers/dev'
//--------------------------------------------------------------------------
// Type Definitions
//--------------------------------------------------------------------------

type SearchPanelProps = {
  /** Current state of the switches. Held by Header, so they are kept while the panel is closed. */
  options: TSearchPanelOptions,
  onOptionsChange: (options: TSearchPanelOptions) => void,
  /**
   * Callback function to close the search panel
   */
  onClose?: () => void,
}

//--------------------------------------------------------------------------
// SearchPanel Component Definition
//--------------------------------------------------------------------------

/**
 * SearchPanel component to display toggles and input fields for user configuration.
 * @function
 * @param {SearchPanelProps} props - Component props
 * @param {TSearchPanelOptions} props.options - Current state of the switches
 * @param {Function} props.onOptionsChange - Called with the new state when a switch is changed
 * @param {Function} [props.onClose] - Callback function to close the search panel
 * @returns {Node} The rendered component.
 */
function SearchPanel({ options, onOptionsChange, onClose }: SearchPanelProps): Node {
  // ----------------------------------------------------------------------
  // Context
  // ----------------------------------------------------------------------
  const { pluginData, sendActionToPlugin } = useAppContext()

  //----------------------------------------------------------------------
  // Refs
  //----------------------------------------------------------------------
  const panelRef = useRef<?HTMLDivElement>(null)
  const helpRef = useRef<?HTMLDivElement>(null)
  const isSearchingRef = useRef<boolean>(false) // for handleClickOutside, which is only created once
  const sawPluginSearchingRef = useRef<boolean>(false)
  const resultsTimeAtStartRef = useRef<number>(0)

  //----------------------------------------------------------------------
  // State
  //----------------------------------------------------------------------
  const [query, setQuery] = useState('')
  const [isHelpOpen, setIsHelpOpen] = useState(false) // true when opened by tapping the help icon. (CSS also shows it on hover.)
  const [searchRequested, setSearchRequested] = useState(false) // true from clicking Search until this panel's search has finished
  const includeNotes = options.noteTypesToInclude.includes('notes')
  const includeCalendar = options.noteTypesToInclude.includes('calendar')
  const noNoteTypes = !includeNotes && !includeCalendar

  // The plugin sets refreshing to ['SEARCH'] for the length of a search
  const pluginIsSearching = Array.isArray(pluginData.refreshing) && pluginData.refreshing.includes('SEARCH')
  const isSearching = searchRequested || pluginIsSearching
  isSearchingRef.current = isSearching
  const resultsDate = pluginData.sections?.find((section) => section.sectionCode === 'SEARCH')?.generatedDate
  const resultsTime = resultsDate ? new Date(resultsDate).getTime() : 0

  //----------------------------------------------------------------------
  // Handlers
  //----------------------------------------------------------------------
  const setNoteTypes = (notes: boolean, calendar: boolean): void => {
    onOptionsChange({ ...options, noteTypesToInclude: [...(notes ? ['notes'] : []), ...(calendar ? ['calendar'] : [])] })
  }

  const handleInputChange = (event: SyntheticInputEvent<HTMLInputElement>) => {
    setQuery(event.target.value)
  }

  /**
   * Handles keyboard events for the search input
   * @param {KeyboardEvent} event - The keyboard event
   */
  const handleKeyDown = (event: SyntheticKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      logDebug(`SearchPanel: handleKeyDown: Enter key pressed, with query term currently '${query}'`) // OK here
      handleSearch(query)
    } else if (event.key === 'Escape') {
      setQuery('')
      if (onClose) onClose()
    }
  }

  /**
   * Handles the search event.
   * @param {string} query - The search query.
   */
  const handleSearch = (query: string): void => {
    if (!query.trim() || noNoteTypes || isSearching) return

    console.log('SearchPanel: handleSearch', `Search query:${query}`) // not OK here
    // Send request to plugin to start a search
    const data = {
      stringToEvaluate: query,
      from: 'searchPanel',
      searchPanelOptions: options,
    }
    const sent = sendActionToPlugin('startSearch', data, 'Search button clicked', false)
    // Not sent if the plugin is busy with something else: leave the panel as it is, so the user can try again
    if (!sent) return

    // Stay open until the search finishes (see effect below)
    sawPluginSearchingRef.current = false
    resultsTimeAtStartRef.current = resultsTime
    setSearchRequested(true)
  }

  const closeSearchPanel = () => {
    setQuery('')
    if (onClose) onClose()
  }

  /**
   * Handles clicks outside the search panel
   */
  const handleClickOutside = useCallback((event: MouseEvent) => {
    // Check if the click target is the search panel button or its children
    const isSearchButton = event.target instanceof Element && event.target.closest('#searchPanelButton') !== null

    // Only close if the click is outside the panel and not on the search button, and there isn't a search running
    if (!isSearchingRef.current && panelRef.current && !panelRef.current.contains(event.target instanceof Element ? event.target : null) && !isSearchButton) {
      closeSearchPanel()
    }
  }, [])

  //----------------------------------------------------------------------
  // Effects
  //----------------------------------------------------------------------

  // Close the panel when its search has finished: either the plugin has stopped searching, or new results have arrived
  // (in case start and finish came too close together to see the former).
  useEffect(() => {
    if (!searchRequested) return
    if (pluginIsSearching) {
      sawPluginSearchingRef.current = true
      return
    }
    if (sawPluginSearchingRef.current || resultsTime !== resultsTimeAtStartRef.current) {
      setSearchRequested(false)
      closeSearchPanel()
    }
  }, [searchRequested, pluginIsSearching, resultsTime])

  // Focus the search input when the panel becomes visible
  useEffect(() => {
    const searchInput = document.getElementById('searchTerms')
    // Only focus if the panel is visible and the input exists
    if (searchInput) {
      setTimeout(() => {
        // Check again if the element still exists and the panel is open
        const isVisible = document.querySelector('.search-panel-container.open') !== null
        const inputStillExists = document.getElementById('searchTerms')
        if (isVisible && inputStillExists) {
          inputStillExists.focus()
        }
      }, 400) // Delay focus until the opening animation completes (385ms in SearchPanel.css)
    }
  }, [])

  // When the help was opened by a tap, close it on a tap anywhere else.
  // Uses pointerdown, as iOS doesn't send click or mouse events for taps on plain areas of the page.
  useEffect(() => {
    if (!isHelpOpen) return
    const closeHelpIfOutside = (event: any) => {
      if (helpRef.current && !helpRef.current.contains(event.target)) setIsHelpOpen(false)
    }
    document.addEventListener('pointerdown', closeHelpIfOutside)
    return () => document.removeEventListener('pointerdown', closeHelpIfOutside)
  }, [isHelpOpen])

  // Add click outside listener
  useEffect(() => {
    // Use mouseup instead of mousedown to better handle the case where the user clicks on the X
    document.addEventListener('mouseup', handleClickOutside)
    return () => {
      document.removeEventListener('mouseup', handleClickOutside)
    }
  }, [handleClickOutside])

  //----------------------------------------------------------------------
  // Render
  //----------------------------------------------------------------------
  const renderSwitch = (id: string, label: string, checked: boolean, setChecked: (value: boolean) => void): Node => (
    <div className="controlItem">
      <input className="apple-switch" type="checkbox" id={id} checked={checked} onChange={(e) => setChecked(e.target.checked)} />
      <label htmlFor={id}>{label}</label>
    </div>
  )

  return (
    <div className="panel" ref={panelRef}>
      <div className="dialogItem searchRow">
        {/* Search Terms */}
        <input
          type="search"
          id="searchTerms"
          name="searchTerms"
          className="search-input"
          placeholder="Search terms..."
          value={query}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          readOnly={isSearching}
          autoFocus
          tabIndex="1"
        />
        {/* Help, shown by tapping the icon, or by CSS on hover or keyboard focus. Keep the text in step with infoHelpBodyForNPExtendedSyntax in v3 of jgclark.SearchExtensions/src/flexiSearch.js */}
        <div className={`searchHelp${isHelpOpen ? ' open' : ''}`} ref={helpRef}>
          <button
            type="button"
            className="BorderlessButton"
            tabIndex="4"
            aria-label="Search help"
            aria-describedby="searchHelpText"
            aria-expanded={isHelpOpen}
            onClick={() => setIsHelpOpen((prev) => !prev)}
          >
            <i className="fa-regular fa-circle-question"></i>
          </button>
          <div className="searchHelpText" id="searchHelpText" role="tooltip">
            Searches match on partial words; to get whole words enclose in double quotes. Separate search terms by spaces; surround an exact phrase in double quotes.{' '}
            <i className="fa-regular fa-fw fa-globe"></i>
            <a href="https://help.noteplan.co/article/269-advanced-search" target="_blank" rel="noreferrer" tabIndex="5">
              Full documentation
            </a>
            <br />
            Must find: <kbd>term</kbd>
            <br />
            Must not find in same line: <kbd>-term</kbd>
            <br />
            May find in same line: <kbd>termA OR termB</kbd> and negative groups <kbd>-(termA OR termB)</kbd>
            <br />
            Source: <kbd>source:calendar|dated-notes|notes|events|reminders|list-reminders</kbd>
            <br />
            Relative Dates:{' '}
            <kbd>
              date:yesterday|today|tomorrow|past|future|past-and-today|this-week|last-week|next-week|this-month|last-month|next-month|this-year|last-year|next-year|30days|all
            </kbd>
            <br />
            Specific Date: <kbd>date:2025-01-01|2025-W01|2025-01|2025-Q1|2025</kbd>
            <br />
            Date range: <kbd>date:2025-01-01-2025-01-31|2025-W01-2025-W52|2025-01-2025-02|2025-Q1-2025-Q4|2024-2025</kbd>
            <br />
            Path: <kbd>path:Projects/Work</kbd>
            <br />
            Task type(s): <kbd>is:open|done|scheduled|cancelled|checklist|checklist-done|checklist-scheduled|checklist-cancelled|not-task</kbd>
            <br />
            Heading: <kbd>heading:Projects</kbd>
            <br />
            Sort: <kbd>sort:asc|desc</kbd>
            <br />
            Show/Hide: <kbd>show|hide:past-events|archive|teamspace|timeblocked</kbd>
          </div>
        </div>
        <button type="submit" className="mainButton HAButton" tabIndex="2" disabled={noNoteTypes || isSearching} onClick={() => handleSearch(query)}>
          {isSearching ? 'Searching ...' : 'Search'}
        </button>
        {/* A running search can't be stopped, so don't offer to */}
        {!isSearching && (
          <button type="button" tabIndex="3" onClick={closeSearchPanel} className="HAButton">
            Cancel
          </button>
        )}
      </div>

      <div className="panel-controls">
        {renderSwitch('searchNotes', 'Include Regular notes', includeNotes, (on) => setNoteTypes(on, includeCalendar))}
        {renderSwitch('searchCalendar', 'Include Calendar notes', includeCalendar, (on) => setNoteTypes(includeNotes, on))}
        {renderSwitch('searchApplyFiltering', 'Apply Perspective filtering?', options.applyCurrentFilteringToSearch, (on) =>
          onOptionsChange({ ...options, applyCurrentFilteringToSearch: on }),
        )}
        {renderSwitch('searchFuture', 'Include future items?', !options.dontSearchFutureItems, (on) => onOptionsChange({ ...options, dontSearchFutureItems: !on }))}
        {renderSwitch('searchCaseSensitive', 'Case sensitive searching?', options.caseSensitiveSearching, (on) => onOptionsChange({ ...options, caseSensitiveSearching: on }))}
        {renderSwitch('searchFullWord', 'Match full words only?', options.fullWordSearching, (on) => onOptionsChange({ ...options, fullWordSearching: on }))}
      </div>
      {noNoteTypes && (
        <div className="info" role="alert">
          <p>Please select at least one type of note to search.</p>
        </div>
      )}
    </div>
  )
}

export default SearchPanel
