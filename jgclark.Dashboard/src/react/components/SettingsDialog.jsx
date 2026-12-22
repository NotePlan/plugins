// @flow
//--------------------------------------------------------------------------
// Dashboard React component to show the settings dialog
// Changes are saved when "Save & Close" is clicked, but not before
// Called by Header component.
// Last updated 2026-12-22 for v2.8.0.b8 by @Claude
//--------------------------------------------------------------------------

//--------------------------------------------------------------------------
// Imports
//--------------------------------------------------------------------------
import React, { useCallback, useEffect, useRef, useState, type ElementRef } from 'react'
import { DEFAULT_SECTION_DISPLAY_ORDER } from '../../constants.js'
import type { TSettingItem, TSectionCode } from '../../types.js'
import { renderItem } from '../support/uiElementRenderHelpers'
import { getValueFromSettingItem, showNotesSectionIfNoteChanged } from '../support/settingsHelpers'
import { setPerspectivesIfJSONChanged } from '../../perspectiveHelpers'
import { useAppContext } from './AppContext.jsx'
import { filterSettingsItems } from './settingsDialogFilter.js'
import '../css/SettingsDialog.css' // Import the CSS file
import Modal from './Modal'
import OrderingPanel from '@helpers/react/DynamicDialog/OrderingPanel.jsx'
import { clo, logDebug, logWarn } from '@helpers/dev'

//--------------------------------------------------------------------------
// Type Definitions
//--------------------------------------------------------------------------
type Settings = { [key: string]: string | boolean }

type SettingsDialogProps = {
  items: Array<TSettingItem>,
  onSaveChanges?: (updatedSettings: { [key: string]: any }) => void,
  className?: string,
  labelPosition?: 'left' | 'right',
  style?: Object, // Add style prop
}

//--------------------------------------------------------------------------
// SettingsDialog Component Definition
//--------------------------------------------------------------------------

const SettingsDialog = ({
  items, // won't change unless its parent changes it
  onSaveChanges = () => {}, // optional in case Header wants to do something else
  className,
  labelPosition = 'right',
  style, // Destructure style prop
}: SettingsDialogProps): React.Node => {
  //----------------------------------------------------------------------
  // Context
  //----------------------------------------------------------------------
  const { dashboardSettings, pluginData, sendActionToPlugin, reactSettings, setReactSettings } = useAppContext()
  const { sections } = pluginData

  const pluginDisplayVersion = `v${pluginData?.version || ''}`

  //----------------------------------------------------------------------
  // State
  //----------------------------------------------------------------------
  const dialogRef = useRef<?ElementRef<'dialog'>>(null)
  const dropdownRef = useRef<?{ current: null | HTMLInputElement }>(null)
  const filterInputRef = useRef<?HTMLInputElement>(null)
  const [settingsFilterQuery, setSettingsFilterQuery] = useState('')
  const [changesMade, setChangesMade] = useState(false)
  const [updatedSettings, setUpdatedSettings] = useState(() => {
    const initialSettings: Settings = {}
    // logDebug('SettingsDialog/initial state', `Starting`)
    items.forEach((item) => {
      if (item.key) {
        const thisKey = item.key
        // Do not use `item.value || item.checked || ''`: false switches would become '' and
        // then Save would look like a content-affecting settings change (full section refresh).
        initialSettings[thisKey] = getValueFromSettingItem(item)
        // if (item.controlsOtherKeys) logDebug('SettingsDialog/initial state', `- ${thisKey} controls [${String(item.controlsOtherKeys)}]`) // ✅

        if (item.dependsOnKey) {
          // logDebug('SettingsDialog/initial state', `- ${thisKey} depends on ${item.dependsOnKey}, whose initialSettings=${String(initialSettings[item.dependsOnKey])}`) // ✅
        }
      }
    })
    return initialSettings
  })

  // Add a new state to track the controlling settings' states
  // Explicit type argument: keys are TSettingItem.dependsOnKey values, which are dynamic, so the state has to be an indexed object rather than the empty object literal Flow would otherwise infer.
  const [controllingSettingsState, setControllingSettingsState] = useState<TAnyObject>({})
  
  // Track section order changes separately (will be merged into updatedSettings on save)
  const [sectionOrderChange, setSectionOrderChange] = useState<?Array<TSectionCode>>(null)

  if (!updatedSettings) return null // Prevent rendering before items are loaded

  // Return whether the controlling setting item is checked or not
  function stateOfControllingSetting(item: TSettingItem): boolean {
    return controllingSettingsState[item.dependsOnKey ?? ''] ?? false
  }

  //----------------------------------------------------------------------
  // Handlers
  //----------------------------------------------------------------------

  const handleFilterChange = useCallback((event: SyntheticInputEvent<HTMLInputElement>) => {
    setSettingsFilterQuery(event.target.value)
  }, [])

  const handleFilterClear = useCallback(() => {
    setSettingsFilterQuery('')
    if (filterInputRef.current) {
      filterInputRef.current.focus()
    }
  }, [])

  const handleFilterKeyDown = useCallback((event: SyntheticKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation()
      setSettingsFilterQuery('')
    }
  }, [])

  // No longer used
  // const handleEscapeKey = (event: KeyboardEvent) => {
  //   // logDebug('SettingsDialog', `Event.key: ${event.key}`)
  //   if (event.key === 'Escape') {
  //     setReactSettings((prev) => ({
  //       ...prev,
  //       settingsDialog: {
  //         ...prev?.settingsDialog,
  //         isOpen: false,
  //       },
  //     }))
  //   }
  // }

  const handleFieldChange = (key: string, value: any) => {
    setChangesMade(true)
    setUpdatedSettings((prevSettings) => ({ ...prevSettings, [key]: value }))

    // change whether to disable or not the other items listed in this controlsOtherKeys (if any)
    const thisItem = items.find((item) => item.key === key)
    // logDebug('SettingsDialog/handleFieldChange', `setting '${String(thisItem?.key ?? '?')}' has changed`) // ✅
    // logDebug('SettingsDialog/handleFieldChange', `- will impact controlled items [${String(thisItem?.controlsOtherKeys)}] ...`) // ✅
    if (thisItem && thisItem.controlsOtherKeys) {
      // $FlowFixMe[incompatible-type]
      const controlledItems = items.filter((item) => thisItem.controlsOtherKeys?.includes(item.key))
      controlledItems.forEach((item) => {
        // logDebug('SettingsDialog/handleFieldChange', `- triggering change to disabled state for setting ${String(item.key)}`) // ✅
        // TODO: HELP: How to get each controlledItem re-rendered (which should pick up disabled state change)?
      })
    }
  }

  // Handle "Save & Close" action
  const handleSave = () => {
    // $FlowFixMe[constant-condition]
    if (onSaveChanges) {
      // Because the settings dialog has the JSON editor for perspectives, which are not technically dashboard settings,
      // we need to make sure it gets updated
      // Note: this is a dynamic key/value bag built from the `items` array, not a populated
      // TDashboardSettings — `onSaveChanges` takes `{ [key: string]: any }` for that reason.
      // Typing it as the exact TDashboardSettings made Flow check the indexed literal against
      // all ~85 named properties (92 errors from one line).
      let newSettings: TAnyObject = { ...updatedSettings }

      // Include section order change if it exists
      if (sectionOrderChange) {
        newSettings.customSectionDisplayOrder = sectionOrderChange
      }

      if (updatedSettings?.perspectiveSettings) {
        // Cast: newSettings is the loose indexed TAnyObject copy of the settings (it has to be, so the
        // dynamic showTagSection_* keys can be written), and the callee takes an exact TDashboardSettingsIn.
        newSettings = setPerspectivesIfJSONChanged((newSettings: any), dashboardSettings, sendActionToPlugin, `Dashboard Settings updated`)
      }
      // Cast: read by key only; dashboardSettings is an exact TDashboardSettings
      onSaveChanges(showNotesSectionIfNoteChanged(newSettings, (dashboardSettings: any)))
    }
    
    // Reset section order change tracking
    setSectionOrderChange(null)
    
    setReactSettings((prev) => ({
      ...prev,
      settingsDialog: {
        ...prev?.settingsDialog,
        isOpen: false,
      },
    }))
  }

  // const handleDropdownOpen = () => {
  //   setTimeout(() => {
  //     if (dropdownRef.current instanceof HTMLInputElement) {
  //       dropdownRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' })
  //     }
  //   }, 100) // Delay to account for rendering/animation
  // }

  //----------------------------------------------------------------------
  // Effects
  //----------------------------------------------------------------------

  // Log once when settings dialog opens (not on every re-render)
  useEffect(() => {
    logDebug('SettingsDialog/main', `Starting`)
  }, [])

  // Autofocus the filter input when the dialog opens
  useEffect(() => {
    const timer = setTimeout(() => {
      if (filterInputRef.current) {
        filterInputRef.current.focus()
      }
    }, 50)
    return () => clearTimeout(timer)
  }, [])

  // Effect to handle scrolling to target when dialog opens
  useEffect(() => {
    if (reactSettings?.settingsDialog?.scrollTarget) {
      // Wait for dialog to be fully rendered
      setTimeout(() => {
        const targetElement = reactSettings?.settingsDialog?.scrollTarget ? document.querySelector(`[data-settings-key="${reactSettings?.settingsDialog.scrollTarget}"]`) : null
        if (targetElement) {
          // Cast: the enclosing `if (reactSettings?.settingsDialog?.scrollTarget)` proves both are set, but
          // Flow drops that refinement across the setTimeout callback. Cast on `reactSettings` (not on
          // `.settingsDialog`) so the optional chain, and therefore the runtime behaviour, is unchanged.
          logDebug('SettingsDialog/useEffect', `Scrolling to element [${(reactSettings: any)?.settingsDialog.scrollTarget}]`)
          targetElement.scrollIntoView({ behavior: 'smooth', block: 'start' })
        } else {
          // Cast: as above -- refinement lost across the setTimeout callback; cast on `reactSettings` so the
          // optional chain is preserved exactly.
          logDebug('SettingsDialog/useEffect', `No target element found for scrollTarget=${(reactSettings: any)?.settingsDialog.scrollTarget}`)
          return
        }
        // Clear the scroll target after scrolling
        setReactSettings((prev) => ({
          ...prev,
          settingsDialog: {
            ...prev?.settingsDialog,
            scrollTarget: null,
          },
        }))
      }, 100)
    }
  }, [reactSettings?.settingsDialog?.scrollTarget])

  // useEffect(() => {
  //   const dropdown = dropdownRef.current
  //   if (dropdown instanceof HTMLInputElement) {
  //     dropdown.addEventListener('click', handleDropdownOpen)
  //   }
  //   return () => {
  //     if (dropdown instanceof HTMLInputElement) {
  //       dropdown.removeEventListener('click', handleDropdownOpen)
  //     }
  //   }
  // }, [])

  // Add a useEffect to update the controlling settings' states
  useEffect(() => {
    // TAnyObject: the keys are dynamic dependsOnKey values, not a fixed literal shape.
    const newControllingSettingsState: TAnyObject = {}
    items.forEach((item) => {
      if (item.dependsOnKey) {
        const thatKey = items.find((f) => f.key === item.dependsOnKey)
        if (thatKey) {
          // Casts: TSettingItem.dependsOnKey / .key are optional in the shared type; both are non-null here (dependsOnKey is guarded above, thatKey was found by matching key).
          newControllingSettingsState[((item.dependsOnKey: any): string)] = updatedSettings[((thatKey.key: any): string)] ?? false
        }
      }
    })
    setControllingSettingsState(newControllingSettingsState)
  }, [items, updatedSettings])

  //----------------------------------------------------------------------
  // Render
  //----------------------------------------------------------------------
  const filteredItems = filterSettingsItems(items, settingsFilterQuery)
  const filterActive = settingsFilterQuery.trim().length >= 3
  const noFilterMatches = filterActive && filteredItems.length === 0

  return (
    <Modal
      onClose={() => {
        // Discard section order changes when closing via modal backdrop
        setSectionOrderChange(null)
        setReactSettings((prev) => ({
          ...prev,
          settingsDialog: {
            ...prev?.settingsDialog,
            isOpen: false,
          },
        }))
      }}
    >
      <div ref={dialogRef} className={`settings-dialog ${className || ''}`} style={style} onClick={(e) => e.stopPropagation()}>
        <div className="settings-dialog-header">
          <button
            className="PCButton cancel-button"
            onClick={() => {
              // Discard section order changes on cancel
              setSectionOrderChange(null)
              setReactSettings((prev) => ({
                ...prev,
                settingsDialog: {
                  ...prev?.settingsDialog,
                  isOpen: false,
                },
              }))
            }}
          >
            Cancel
          </button>
          <span className="settings-dialog-title">Dashboard Settings</span>
          {changesMade ? (
            <button className="PCButton save-button" onClick={handleSave}>
              Save & Close
            </button>
          ) : (
            <button className="PCButton save-button-inactive">Save & Close</button>
          )}
        </div>
        <div className="settings-dialog-filter">
          <input
            ref={filterInputRef}
            type="search"
            placeholder="Filter settings…"
            value={settingsFilterQuery}
            onChange={handleFilterChange}
            onKeyDown={handleFilterKeyDown}
            aria-label="Filter settings"
          />
          {settingsFilterQuery !== '' && (
            <button type="button" className="settings-dialog-filter-clear PCButton" onClick={handleFilterClear} data-tooltip="Clear filter">
              Clear
            </button>
          )}
        </div>
        <div className="settings-dialog-content">
          {noFilterMatches ? (
            <div className="settings-dialog-filter-empty item-description">No settings match “{settingsFilterQuery.trim()}”.</div>
          ) : (
            filteredItems.map((item, index) => {
              // Stable key: index keys reuse an input's local text when the filter shortens the list.
              const rowKey = item.key || `${item.type || 'row'}-${index}`
              // Handle orderingPanel type specially
              if (item.type === 'orderingPanel') {
                return (
                  <details key={rowKey} data-settings-key={item.key} className="ui-item">
                    <summary className="ordering-panel-summary">
                      <span className="switch-label">{item.label || 'Reorder Sections'}</span>
                      {item.description && <div className="item-description">{item.description}</div>}
                    </summary>
                    <OrderingPanel
                      sections={sections}
                      dashboardSettings={dashboardSettings}
                      // $FlowFixMe[incompatible-type]
                      defaultOrder={DEFAULT_SECTION_DISPLAY_ORDER}
                      onSave={(newOrder) => {
                        // Track the section order change (will be saved when "Save & Close" is clicked)
                        setSectionOrderChange(newOrder)
                        setChangesMade(true)
                      }}
                    />
                  </details>
                )
              }

              return (
                <div key={rowKey} data-settings-key={item.key}>
                  {renderItem({
                    index,
                    item: {
                      ...item,
                      type: item.type,
                      value: typeof item.key === 'undefined' ? '' : typeof updatedSettings[item.key] === 'boolean' ? '' : updatedSettings[item.key],
                      checked: typeof item.key === 'undefined' ? false : typeof updatedSettings[item.key] === 'boolean' ? updatedSettings[item.key] : false,
                    },
                    disabled: item.dependsOnKey ? !stateOfControllingSetting(item) : false,
                    handleFieldChange,
                    labelPosition,
                    showSaveButton: false, // Do not show save button
                    // Cast: renderItem()'s inputRef is typed { current: HTMLInputElement | null } (exact), but
                    // dropdownRef is a React$RefObject holding the DropdownSelect's own element. Widening
                    // renderItem's parameter is the real fix; it lives in helpers/react/DynamicDialog.
                    inputRef: item.type === 'dropdown-select' ? (dropdownRef: any) : undefined, // Assign ref to the dropdown input
                    indent: !!item.dependsOnKey,
                    className: '', // for future use
                    showDescAsTooltips: false,
                    controlEnd: true,
                  })}
                </div>
              )
            })
          )}
          <div className="item-description">{pluginDisplayVersion}</div>
        </div>
      </div>
    </Modal>
  )
}

export default SettingsDialog
