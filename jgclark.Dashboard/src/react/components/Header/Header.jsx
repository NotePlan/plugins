// @flow
// --------------------------------------------------------------------------
// Dashboard React component to show the Header at the top of the Dashboard window.
// Called by Dashboard component.
// Last updated 2026-12-19 for v2.8.0.b1 by @jgclark + @Claude
// --------------------------------------------------------------------------

// --------------------------------------------------------------------------
// Imports
// --------------------------------------------------------------------------
import React, { useState, useCallback, useMemo, useEffect, useRef } from 'react'
import { DEFAULT_SEARCH_PANEL_OPTIONS } from '../../../constants.js'
import { createDashboardSettingsItems } from '../../../dashboardSettings.js'
import type { TSearchPanelOptions } from '../../../types.js'
import { getVisibleSectionCodes } from '../Section/sectionHelpers.js'
import { useSettingsDialogHandler } from '../../customHooks/useSettingsDialogHandler.jsx'
import { useAppContext } from '../AppContext.jsx'
import DropdownMenu from '../DropdownMenu.jsx'
import SettingsDialog from '../SettingsDialog.jsx'
import RefreshControl from '../RefreshControl.jsx'
import { DASHBOARD_ACTIONS } from '../../reducers/actionTypes'
import AddToAnyNote from './AddToAnyNote.jsx'
import DoneCounts from './DoneCounts.jsx'
import { createFeatureFlagItems } from './featureFlagItems.js'
import { createFilterDropdownItems } from './filterDropdownItems.js'
import './Header.css'
import PerspectiveSelector from './PerspectiveSelector.jsx'
import SearchBar from './SearchBar.jsx'
import SearchPanel from './SearchPanel.jsx'
import useLastFullRefresh from './useLastFullRefresh.js'
import { clo, logDebug, logInfo, logError } from '@helpers/dev'
import { createRunPluginCallbackUrl } from '@helpers/general'

// Wait this long before removing the closed SearchPanel: a little longer than its closing animation (333ms in SearchPanel.css)
const SEARCH_PANEL_REMOVAL_DELAY_MS = 400

// --------------------------------------------------------------------------
// Type Definitions
// --------------------------------------------------------------------------

type Props = {
  lastFullRefresh: Date,
  /** Called when any header dropdown menu opens or closes. Used to pause the refresh scheduler while a dropdown is open. */
  onDropdownMenuOpenChange?: (open: boolean) => void,
}

/**
 * Header Component to display the dashboard header.
 * @component
 * @param {Props} props - The props object.
 * @param {Date} props.lastFullRefresh - The timestamp of the last full refresh.
 * @returns {React.Node} The rendered Header component.
 */
const Header = ({ lastFullRefresh, onDropdownMenuOpenChange }: Props): React.Node => {
  // ----------------------------------------------------------------------
  // Context
  // ----------------------------------------------------------------------
  const { dashboardSettings, dispatchDashboardSettings, sendActionToPlugin, pluginData /*reactSettings, setReactSettings*/ } = useAppContext()
  const { isDialogOpen, openDialog, closeDialog } = useSettingsDialogHandler()

  // ----------------------------------------------------------------------
  // Hooks
  // ----------------------------------------------------------------------
  const timeAgo = useLastFullRefresh(lastFullRefresh)

  // ----------------------------------------------------------------------
  // State
  // ----------------------------------------------------------------------
  const [openDropdownMenu, setOpenDropdownMenu] = useState<string | null>(null)
  const [tempDashboardSettings, setTempDashboardSettings] = useState({ ...dashboardSettings }) // for queuing up changes from dropdown menu to be applied when it is closed
  const [isSearchOpen, setIsSearchOpen] = useState(false)
  // Search panel switches. Held here, as the panel is removed when closed. The plugin saves them with each search, ready for the next time the window opens.
  const [searchPanelOptions, setSearchPanelOptions] = useState<TSearchPanelOptions>(pluginData.searchPanelOptions ?? DEFAULT_SEARCH_PANEL_OPTIONS)
  const [hardRefreshing, setHardRefreshing] = useState(false)
  const hardRefreshingRef = useRef(false)
  const [lastSearchPanelToggleTime, setLastSearchPanelToggleTime] = useState(0)
  // State to track if the panel should be rendered
  const [shouldRenderPanel, setShouldRenderPanel] = useState(false)

  // ----------------------------------------------------------------------
  // Effects
  // ----------------------------------------------------------------------
  // Notify parent when any dropdown menu opens or closes (so the refresh scheduler can pause)
  useEffect(() => {
    onDropdownMenuOpenChange?.(openDropdownMenu !== null)
  }, [openDropdownMenu, onDropdownMenuOpenChange])

  /**
   * Synchronize tempDashboardSettings with dashboardSettings when the dropdown menu is not open.
   */
  useEffect(() => {
    logDebug(`Header/useEffect dashboardSettings or openDropdownMenu changed. openDropdownMenu=${String(openDropdownMenu)}`)
    if (!openDropdownMenu) {
      logDebug(`Header/useEffect dashboardSettings or openDropdownMenu changed memo. openDropdownMenu=${String(openDropdownMenu)}`)
      setTempDashboardSettings({ ...dashboardSettings })
    }
  }, [dashboardSettings, openDropdownMenu])

  // Effect to handle panel rendering/removal with animation
  useEffect(() => {
    if (isSearchOpen) {
      // When opening, immediately render the panel
      setShouldRenderPanel(true)
    } else {
      // When closing, wait for the animation to complete before removing
      const timer = setTimeout(() => {
        setShouldRenderPanel(false)
      }, SEARCH_PANEL_REMOVAL_DELAY_MS)
      return () => clearTimeout(timer)
    }
  }, [isSearchOpen])

  // Log platform/modal info only when it changes (not on every render)
  useEffect(() => {
    const isModal = (pluginData.platform === 'iOS' || pluginData.platform === 'iPadOS') && !pluginData.mainWindowModeSupported
    logDebug('Header', `isModal:${String(isModal)}, mainWindowModeSupported:${String(pluginData.mainWindowModeSupported)} on platform ${pluginData.platform}`)
  }, [pluginData.platform, pluginData.mainWindowModeSupported])

  // ----------------------------------------------------------------------
  // Handlers
  // ----------------------------------------------------------------------
  /**
   * Toggles the open/closed state of a dropdown menu.
   * @param {string} dropdown - The identifier of the dropdown menu to toggle.
   */
  const handleToggleDropdownMenu = useCallback(
    (dropdown: string) => {
      console.log('Header/handleToggleDropdownMenu', `Toggling dropdown menu: "${dropdown}"; current openDropdownMenu=${String(openDropdownMenu)}`)
      if (openDropdownMenu === dropdown) {
        // Closing the dropdown menu — DropdownMenu saves pending toggles on isOpen=false; do not reset temp here (stale vs live toggles).
        logDebug('Header/handleToggleDropdownMenu', `Closing dropdown menu ${dropdown}`)
        setOpenDropdownMenu(null)
      } else {
        // Opening a new dropdown menu
        logDebug('Header/handleToggleDropdownMenu', `Opening dropdown menu ${dropdown}`)
        setOpenDropdownMenu(dropdown)
        setTempDashboardSettings({ ...dashboardSettings }) // Initialize temp settings
      }
    },
    [openDropdownMenu, dashboardSettings],
  )

  /**
   * Handles changes in settings when user saves changes from the dropdown menu or settings dialog.
   */
  const handleChangesInSettings = useCallback(
    (updatedSettings?: Object) => {
      // Underscore lastChange must be on the settings object itself (not only dispatch reason) so a
      // plugin setPluginData echo cannot overwrite it and trigger a second sync-hook send.
      const lastChange = `_Dashboard Settings updated (Header.handleChangesInSettings)`
      const newSettings = {
        ...dashboardSettings,
        ...tempDashboardSettings,
        ...updatedSettings,
        lastChange,
      }
      dispatchDashboardSettings({
        type: DASHBOARD_ACTIONS.UPDATE_DASHBOARD_SETTINGS,
        // $FlowFixMe[incompatible-type]
        payload: newSettings,
        reason: lastChange,
      })
      // Update tempDashboardSettings with the new settings
      setTempDashboardSettings(newSettings)
      // Explicitly persist dashboardSettings for dropdown-based changes (e.g. Feature Flags) so
      // the plugin always receives the latest values even if the sync hook bails.
      sendActionToPlugin(
        'dashboardSettingsChanged',
        {
          actionType: 'dashboardSettingsChanged',
          settings: newSettings,
          logMessage: `dashboardSettingsChanged (Header.handleChangesInSettings)`,
        },
        `dashboardSettings updated from Header`,
        true,
      )
    },
    [dashboardSettings, tempDashboardSettings, dispatchDashboardSettings, sendActionToPlugin],
  )

  /**
   * Handles switch change in the dropdown menu.
   */
  const handleLocalSwitchChange =
    (key: string) =>
    (e: any): void => {
      const isChecked = e?.target?.checked || false
      logDebug('Header/handleLocalSwitchChange', `Changing setting ${key} to ${isChecked}`)
      // $FlowFixMe[incompatible-type]
      setTempDashboardSettings((prevSettings) => ({
        ...prevSettings,
        [key]: isChecked,
      }))
    }

  /**
   * Handles input save in the dropdown menu.
   */
  const handleLocalSaveInput =
    (key: string) =>
    (newValue: string): void => {
      logDebug('Header/handleLocalSaveInput', `Changing setting ${key} to ${newValue}`)
      // $FlowFixMe[incompatible-type]
      setTempDashboardSettings((prevSettings) => ({
        ...prevSettings,
        [key]: newValue,
      }))
    }

  /**
   * Handles the click event for the refresh button, triggering a plugin refresh action.
   *
   * @param {boolean} isHardRefresh - If true, performs a hard refresh.
   * @returns {Function} - A function to handle the click event.
   */
  const handleRefreshClick =
    (isHardRefresh: boolean = false): Function =>
    (): void => {
      // Hard Refresh keeps spinning until the window restarts. Refresh stays unavailable for that time.
      // The ref blocks a second click before React re-renders the disabled Refresh button.
      if (hardRefreshingRef.current) return
      if (isHardRefresh) {
        hardRefreshingRef.current = true
        setHardRefreshing(true)
        // Do not send windowReload. That awaits Show Dashboard from inside the click handler.
        // The nested command logs installDependsOnPlugins and then never continues, so this
        // window is not replaced and the icon spins forever. An x-callback starts Show Dashboard
        // as its own command (same recovery used when a refresh is already stuck).
        // Args match showDashboardReact(callMode, perspectiveName, useDemoData): omit trailing args so
        // defaults apply. Do not pass 'false' as arg1 -- that would be read as perspectiveName.
        const url = createRunPluginCallbackUrl('jgclark.Dashboard', 'Show Dashboard', ['full'])
        logDebug('Header', `Hard Refresh: opening x-callback ${url}`)
        // Let the spin paint, then open the URL. A click in this same turn reloads before the frame is drawn.
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            const body = document.body
            if (!body) return
            const anchor = document.createElement('a')
            anchor.href = url
            anchor.style.display = 'none'
            body.appendChild(anchor)
            anchor.click()
            body.removeChild(anchor)
          })
        })
        return
      }
      const actionType = 'refreshEnabledSections'
      logDebug('Header', `Refresh button clicked; sending action:${actionType}`)
      sendActionToPlugin(actionType, { actionType: actionType, sectionCodes: visibleSectionCodes }, 'Refresh button clicked', true)
    }

  /**
   * Handles the search event.
   * @param {string} query - The search query.
   */
  const handleSearch = (query: string): void => {
    console.log('Header: handleSearch', `Search query:${query}`) // not OK here
    // Send request to plugin to start a search
    const data = {
      stringToEvaluate: query,
      from: 'searchBar',
    }
    sendActionToPlugin('startSearch', data, 'Search button clicked', false)
  }

  /**
   * Handles the click event for the search icon.
   * If the panel is open (X is showing), it will close the panel.
   * If the panel is closed (search icon is showing), it will open the panel.
   * @param {Object} e - The mouse event
   */
  const handleSearchPanelIconClick = (e: any) => {
    e.preventDefault()
    e.stopPropagation()

    const now = Date.now()
    // Prevent toggling too quickly (within 300ms)
    if (now - lastSearchPanelToggleTime < 300) {
      return
    }

    setLastSearchPanelToggleTime(now)

    // Force the state to be the opposite of what it currently is
    setIsSearchOpen((prevState) => !prevState)
  }

  function handleButtonClick(_event: MouseEvent, controlStr: string, handlingFunction: string) {
    // const { metaKey, altKey, ctrlKey, shiftKey } = extractModifierKeys(_event) // Indicates whether a modifier key was pressed
    // clo(detailsMessageObject, 'handleButtonClick detailsMessageObject')
    // const currentContent = para.content
    logDebug(`Header handleButtonClick`, `Button clicked on controlStr: ${controlStr}, handlingFunction: ${handlingFunction}`)
    // const updatedContent = inputRef?.current?.getValue() || ''
    // if (controlStr === 'update') {
    //   logDebug(`DialogForTaskItems`, `handleButtonClick - orig content: {${currentContent}} / updated content: {${updatedContent}}`)
    // }
    // let handlingFunctionToUse = handlingFunction
    // const actionType = (noteType === 'Calendar' && !resched) ? 'moveFromCalToCal' : 'rescheduleItem'
    // logDebug(`DialogForTaskItems`, `handleButtonClick - actionType calculated:'${actionType}', resched?:${String(resched)}`)

    const dataToSend = {
      // ...detailsMessageObject,
      actionType: handlingFunction,
      controlStr: controlStr,
      // updatedContent: currentContent !== updatedContent ? updatedContent : '',
      // sectionCodes: sectionCodes,
    }

    sendActionToPlugin(handlingFunction, dataToSend, `Header requesting call to ${handlingFunction}`, true)
  }

  /**
   * Closes the search panel
   */
  const closeSearchPanel = () => {
    setIsSearchOpen(false)
  }

  // ----------------------------------------------------------------------
  // Constants
  // ----------------------------------------------------------------------
  const { sections, logSettings, firstRun } = pluginData

  const visibleSectionCodes = getVisibleSectionCodes(dashboardSettings, sections)

  // Memoized dropdown items that update when tempDashboardSettings changes
  const [dropdownSectionItems, dropdownOtherItems] = useMemo(() => createFilterDropdownItems(tempDashboardSettings), [tempDashboardSettings])
  const dashboardSettingsItems = useMemo(() => createDashboardSettingsItems(tempDashboardSettings), [tempDashboardSettings])
  const featureFlagItems = useMemo(() => createFeatureFlagItems(tempDashboardSettings), [tempDashboardSettings])

  // Show Feature Flags menu in DEV logging mode, or when hidden showFeatureFlagMenu is true (not in demo mode)
  const showFeatureFlagsMenu =
    (logSettings._logLevel === 'DEV' || dashboardSettings.showFeatureFlagMenu === true) && !pluginData.demoMode
  const showRefreshButton = pluginData.platform !== 'iOS'
  const showHardRefreshButton = dashboardSettings?.FFlag_HardRefreshButton && showRefreshButton
  const isNarrowWidth = window.innerWidth <= 700

  // When this feature flag is on, the SearchPanel button replaces the simpler SearchBar
  const isSearchPanelAvailable = dashboardSettings?.FFlag_ShowSearchPanel === true

  // Note: this is a hack on iOS and iPadOS in modal mode, to allow the modal close button to be visible
  // FIXME: not working yet on iOS and iPadOS, and not logging either!
  const isModal = (pluginData.platform === 'iOS' || pluginData.platform === 'iPadOS') && !pluginData.mainWindowModeSupported
  // Logging moved to useEffect to prevent repeated logs on every render

  // ----------------------------------------------------------------------
  // Render
  // ----------------------------------------------------------------------
  const timeAgoText = isModal || isNarrowWidth ? timeAgo : timeAgo.replace(' mins', 'm').replace(' min', 'm').replace(' hours', 'h').replace(' hour', 'h')
  // logInfo('Header', `Rendering Header; isMobile:${String(isMobile)}, isNarrowWidth:${String(isNarrowWidth)}, showRefreshButton:${String(showRefreshButton)}, showHardRefreshButton:${String(showHardRefreshButton)}`)
  return (
    <div className={`header-container${isSearchPanelAvailable && isSearchOpen ? ' search-panel-open' : ''}${dashboardSettings?.displayDensity === 'Compact' ? ' density-compact' : ''}`}>
      <header className="header">
        {/* Perspective selector */}
        {dashboardSettings.usePerspectives && (
          <div className="perspectiveName">
            <PerspectiveSelector />
          </div>
        )}

        {showRefreshButton && (
          <div className="refreshButtons">
            <RefreshControl
              refreshing={pluginData.refreshing === true}
              firstRun={firstRun}
              unavailable={hardRefreshing}
              handleRefreshClick={handleRefreshClick(false)}
            />
            {showHardRefreshButton && (
              <button
                onClick={handleRefreshClick(true)}
                className={hardRefreshing ? 'HAButton hardRefreshButton hardRefreshButton--busy' : 'HAButton hardRefreshButton'}
                aria-disabled={hardRefreshing ? 'true' : 'false'}
                title={hardRefreshing ? 'Hard refreshing…' : 'Hard Refresh (restart whole Dashboard)'}
              >
                <span className="hardRefreshButtonIcon">
                  <i className="fa-regular fa-arrows-retweet"></i>
                </span>
                <span className={hardRefreshing ? 'pad-left greyedText' : 'pad-left'}>HR</span>
              </button>
            )}
          </div>
        )}

        <div className="lowerPrioritySpace">
          <div className="lastRefreshInfo">
            Updated: <span id="timer">{timeAgoText}</span>
          </div>

          <div className="totalCounts">{dashboardSettings.displayDoneCounts && pluginData?.totalDoneCount ? <DoneCounts totalDoneCount={pluginData.totalDoneCount} /> : ''}</div>
        </div>

        <div className="headerActionIconButtons">
          {/* Search: either the SearchPanel toggle button, or the simple SearchBar */}
          {isSearchPanelAvailable ? (
            <div id="searchPanelButton">
              <button className="BorderlessButton" onClick={handleSearchPanelIconClick} title={isSearchOpen ? 'Close search panel' : 'Open search panel'}>
                <i className={`fa-solid ${isSearchOpen ? 'fa-xmark' : 'fa-search'}`}></i>
              </button>
            </div>
          ) : (
            <SearchBar onSearch={handleSearch} />
          )}

          {/* Add task, checklist, or reminder */}
          <AddToAnyNote sendActionToPlugin={sendActionToPlugin} />

          {/* Feature Flags dropdown */}
          {showFeatureFlagsMenu && (
            <DropdownMenu
              onSaveChanges={handleChangesInSettings}
              otherItems={featureFlagItems}
              handleSwitchChange={handleLocalSwitchChange}
              className={'feature-flags'}
              iconClass="fa-solid fa-flag"
              title="Open Feature Flags menu"
              isOpen={openDropdownMenu === 'featureFlags'}
              toggleMenu={() => handleToggleDropdownMenu('featureFlags')}
              labelPosition="left"
            />
          )}

          {/* Display Filters dropdown menu */}
          <DropdownMenu
            accessKey="f" // FIXME: this is not working
            onSaveChanges={handleChangesInSettings}
            sectionItems={dropdownSectionItems}
            otherItems={dropdownOtherItems}
            handleSwitchChange={handleLocalSwitchChange}
            handleSaveInput={handleLocalSaveInput}
            className={'filter'}
            iconClass="fa-solid fa-filter"
            title="Open Filters menu"
            isOpen={openDropdownMenu === 'filter'}
            toggleMenu={() => handleToggleDropdownMenu('filter')}
            labelPosition="left"
          />
          {/* Cog Icon for opening the settings dialog */}
          <button accessKey="," className="dropdown BorderlessButton" onClick={() => openDialog()} title="Open Dashboard Settings dialog">
            <i className="fa-solid fa-gear"></i>
          </button>

          {/* Spacer for the NP-generated close button on modal windows on mobile */}
          {isModal && <span className="modalCloseButtonSpacer"></span>}
        </div>

        {/* Render the SettingsDialog only when it is open */}
        {isDialogOpen && <SettingsDialog items={dashboardSettingsItems} className={'dashboard-settings'} onSaveChanges={handleChangesInSettings} />}
      </header>

      {/* Darken the rest of the window while the SearchPanel is open. Clicking on it closes the panel (see SearchPanel's handleClickOutside). */}
      {isSearchPanelAvailable && isSearchOpen && <div className="search-panel-backdrop"></div>}

      {/* SearchPanel container with sliding animation */}
      {isSearchPanelAvailable && (
        <div className={`search-panel-container ${isSearchOpen ? 'open' : ''}`}>{(isSearchOpen || shouldRenderPanel) && <SearchPanel options={searchPanelOptions} onOptionsChange={setSearchPanelOptions} onClose={closeSearchPanel} />}</div>
      )}
    </div>
  )
}

export default Header
