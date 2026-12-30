// @flow
//--------------------------------------------------------------------------
// Dashboard React component for multi-select of team/private spaces
// Core of this specified by @jgclark and written by Cursor, 2025-12-04
// Last updated 2025-12-05 for v2.4.0 by @jgclark
//--------------------------------------------------------------------------
import React from 'react'
import { useAppContext } from './AppContext.jsx'
import { PRIVATE_FA_ICON,TEAMSPACE_FA_ICON } from '@helpers/teamspace'
import '../css/MultiSelectSpaces.css'

//-----------------------------------------------------------

type Props = {
  value: Array<string>, // array of selected teamspace IDs (including 'private')
  onChange: (Array<string>) => void,
  disabled?: boolean,
  label: string,
  description?: string,
}

//-----------------------------------------------------------

/**
 * Multi-select component for selecting teamspaces to include
 */
function MultiSelectSpaces({ value, onChange, disabled = false, label, description }: Props): React.Node {
  const { pluginData } = useAppContext()
  // const teamspaces: Array<string> = ['private'] // for Testing only
  const teamspaces: Array<TTeamspace> = pluginData?.notePlanSettings?.currentTeamspaces ?? []

  // Ensure value is an array
  const selectedValues = Array.isArray(value) ? value : (value ? [value] : ['private'])

  // Handle checkbox change
  const handleCheckboxChange = (teamspaceId: string) => {
    if (disabled) return

    const newSelected = [...selectedValues]
    const index = newSelected.indexOf(teamspaceId)

    if (index > -1) {
      // Unchecking - but ensure at least one remains selected
      if (newSelected.length > 1) {
        newSelected.splice(index, 1)
        onChange(newSelected)
      }
      // If only one selected, don't allow unchecking (enforced by disabled state)
    } else {
      // Checking - add to selection
      newSelected.push(teamspaceId)
      onChange(newSelected)
    }
  }

  // Check if a checkbox should be disabled (only disable if it's the last selected item)
  const isCheckboxDisabled = (teamspaceId: string): boolean => {
    // $FlowFixMe[incompatible-type]
    return disabled || (selectedValues.length === 1 && selectedValues.includes(teamspaceId))
  }

  // Build options: Private space first, then teamspaces
  const options = [
    { id: 'private', title: 'Private space' },
    ...teamspaces.map((ts) => ({ id: ts.id, title: ts.title })),
  ]

  // ----------------------------------------------------------------------------------
  // Render
  // ----------------------------------------------------------------------------------

  return (
    <div className={`ui-item`}>
      {label && (
        <label className="input-box-label">{label}</label>
      )}
      {/* If user has no Team Spaces, show message instead of checkboxes (Private space is implicit) */}
      {teamspaces.length === 0
        ? (
          <div className="item-description italicText">
            You are not a member of any Spaces.
          </div>)
        : (
          <>
            <div className="multi-select-panel">
              <div className="multi-select-options">
                {options.map((option) => {
                  // $FlowFixMe[incompatible-type]
                  const isChecked = selectedValues.includes(option.id)
                  const isDisabled = isCheckboxDisabled(option.id)
                  const isPrivate = option.id === 'private'

                  return (
                    <label key={option.id}>
                      <input
                        type="checkbox"
                        className="apple-switch"
                        checked={isChecked}
                        disabled={isDisabled}
                        onChange={() => handleCheckboxChange(option.id)}
                      />
                      <span>
                        {!isPrivate
                          ? <i className={`fa-fw ${TEAMSPACE_FA_ICON} teamspace-color margin-left pad-right`}></i>
                          : <i className={`fa-fw ${PRIVATE_FA_ICON} teamspace-color margin-left pad-right`}></i>}
                        {option.title}
                      </span>
                    </label>
                  )
                })}
              </div>
            </div>
            {description && <div className="item-description multi-select-description">{description}</div>}
          </>
        )
      }
    </div>
  )
}

export default MultiSelectSpaces
