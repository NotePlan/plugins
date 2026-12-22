/* eslint-disable no-unused-vars */
// @flow
//--------------------------------------------------------------------------
// Renders UI elements based on their type for the dropdown menu or settings dialog.
// Last updated 2026-12-21 for v2.8.0.b6 by @Claude
//--------------------------------------------------------------------------

//--------------------------------------------------------------------------
// Imports
//--------------------------------------------------------------------------
import React from 'react'
import Switch from '../components/Switch.jsx'
import InputBox from '../components/InputBox.jsx'
import TextComponent from '../components/TextComponent.jsx'
import PerspectiveSettings from '../components/PerspectiveSettings.jsx'
import MultiSelectSpaces from '../components/MultiSelectSpaces.jsx'
import NotePickerSetting from '../components/NotePickerSetting.jsx'
import type { TSettingItem, TPerspectiveDef } from '../../types'
import DropdownSelect, { type Option } from '@helpers/react/DynamicDialog/DropdownSelect.jsx'
import { numberFieldDisplayValue } from '@helpers/react/DynamicDialog/numberFieldDisplayValue.js'
import { logDebug, logError, logInfo, logWarn } from '@helpers/react/reactDev.js'

//--------------------------------------------------------------------------
// Type Definitions
//--------------------------------------------------------------------------
type RenderItemProps = {
  index: number,
  item: TSettingItem,
  labelPosition: 'left' | 'right',
  handleFieldChange: (key: string, value: any) => void,
  handleSwitchChange?: (key: string, e: any) => void,
  handleInputChange?: (key: string, e: any) => void,
  handleComboChange?: (key: string, e: any) => void,
  handleSaveInput?: (key: string, newValue: string) => void,
  showSaveButton?: boolean,
  inputRef?: { current: null | HTMLInputElement }, // Add inputRef prop type
  indent?: boolean,
  className?: string,
  disabled?: boolean,
  showDescAsTooltips?: boolean,
  // Settings dialog: title and description at the start, control at the end of the row.
  controlEnd?: boolean,
}

/**
 * Whether this settings row should put its control at the end of the row.
 * Switches, choices, numbers and note pickers always do. Text fields do only when compact.
 */
function usesControlEnd(item: TSettingItem, controlEnd: boolean): boolean {
  if (!controlEnd) return false
  if (item.type === 'switch' || item.type === 'dropdown-select' || item.type === 'number' || item.type === 'note-chooser') return true
  if ((item.type === 'input' || item.type === 'input-readonly') && item.compactDisplay) return true
  return false
}

/**
 * Renders a UI element based on its type.
 *
 * @param {RenderItemProps} props - The properties for rendering the item.
 * @returns {React.Node} The rendered item.
 */
export function renderItem({
  index,
  item,
  labelPosition,
  handleFieldChange,
  handleSwitchChange = (key, e) => {},
  handleInputChange = (key, e) => {},
  handleComboChange = (key, e) => {},
  handleSaveInput = (key, newValue) => {},
  showSaveButton = true,
  inputRef, // Destructure inputRef
  indent = false,
  className = '',
  disabled = false,
  showDescAsTooltips = false, // if true, then don't show the description as text, but only tooltip
  controlEnd = false,
}: RenderItemProps): React.Node {
  const controlEndRow = usesControlEnd(item, controlEnd)
  const element = () => {
    const thisLabel = item.label || '?'
    // logDebug('renderItem', `${item.type} / ${String(index)} / '${thisLabel}' / ${showDescAsTooltips ? 'tooltip' : 'text'}`)

    switch (item.type) {
      case 'switch':
        return (
          <Switch
            key={`sw${index}`}
            label={thisLabel}
            checked={item.checked || false}
            disabled={disabled}
            onChange={(e) => {
              if (item.key) {
                // logDebug('Switch', `onChange "${thisLabel}" (${item.key || ''}) was clicked`, e.target.checked)
                item.key && handleFieldChange(item.key, e.target.checked)
                item.key && handleSwitchChange(item.key, e)
              }
            }}
            labelPosition={labelPosition}
            className={className}
            layout={controlEndRow ? 'control-end' : 'inline'}
          />
        )
      case 'input':
        return (
          <InputBox
            inputType="text"
            key={`ibx${index}`}
            label={thisLabel}
            value={item.value || ''}
            disabled={disabled}
            onChange={(e) => {
              item.key && handleFieldChange(item.key, (e.currentTarget: HTMLInputElement).value)
              item.key && handleInputChange(item.key, e)
            }}
            onSave={(newValue) => {
              item.key && handleFieldChange(item.key, newValue)
              item.key && handleSaveInput(item.key, newValue)
            }}
            showSaveButton={showSaveButton}
            compactDisplay={controlEndRow ? true : item.compactDisplay || false}
            className={className}
          />
        )
      case 'input-readonly':
        return (
          <InputBox
            inputType="text"
            readOnly={true}
            key={`ibxro${index}`}
            label={thisLabel}
            disabled={disabled}
            value={item.value || ''}
            onChange={() => {}}
            showSaveButton={false}
            compactDisplay={controlEndRow ? true : item.compactDisplay || false}
            className={className}
          />
        )
      case 'number':
        return (
          <InputBox
            inputType="number"
            key={`ibx${index}`}
            label={thisLabel}
            disabled={disabled}
            value={numberFieldDisplayValue(item.value)}
            onChange={(e) => {
              item.key && handleFieldChange(item.key, (e.currentTarget: HTMLInputElement).value)
              item.key && handleInputChange(item.key, e)
            }}
            onSave={(newValue) => {
              item.key && handleFieldChange(item.key, newValue)
              item.key && handleSaveInput(item.key, newValue)
            }}
            showSaveButton={showSaveButton}
            compactDisplay={controlEndRow ? true : item.compactDisplay || false}
          />
        )
      case 'dropdown-select':
        return (
          <DropdownSelect
            key={`cmb${index}`}
            label={thisLabel}
            options={(item.options || []).map((option) => (typeof option === 'string' ? { label: option, value: option } : option))}
            value={item.value || ''}
            onChange={(option: Option) => {
              item.key && handleFieldChange(item.key, option.value)
              item.key && handleComboChange(item.key, { target: { value: option.value } })
            }}
            inputRef={inputRef} // Pass inputRef
            compactDisplay={item.compactDisplay || false}
            fixedWidth={item.fixedWidth}
            appearance={controlEndRow ? 'popup' : 'field'}
          />
        )
      case 'note-chooser':
        return (
          <NotePickerSetting
            key={`npk${index}`}
            label={thisLabel}
            value={typeof item.value === 'string' ? item.value : ''}
            disabled={disabled}
            onChange={(filename: string) => {
              item.key && handleFieldChange(item.key, filename)
            }}
          />
        )
      case 'teamspace-multiselect':
        // logDebug('renderItem', `teamspace-multiselect: ${String(index)} / '${thisLabel}' / ${item.description} / ${String(item.handleDescriptionItself || false)}`)
        return <MultiSelectSpaces
          key={`tsms${index}`}
          label={thisLabel}
          value={Array.isArray(item.value) ? item.value : (item.value ? [item.value] : ['private'])}
          disabled={disabled}
          onChange={(newValue: Array<string>) => {
            item.key && handleFieldChange(item.key, newValue)
          }}
          description={item.description}
        />
      case 'text':
        return (
          <TextComponent
            key={`text${index}`}
            textType={item.textType || 'description'}
            label={thisLabel}
            // className={className}
          />
        )
      case 'separator':
        return <hr key={`sep${index}`} className={`ui-separator ${item.key || ''}`} />
      case 'heading':
        // TODO: add iconColor here
        return (
          <>
            <div key={`hed${index}`} className="ui-heading">
              {item.iconClass ? <i className={`${item.iconClass} fa-fw pad-right-larger`} aria-hidden="true" /> : null}
              {thisLabel}
            </div>
            {item.description && (
              <TextComponent
                textType="description"
                // label={item.description}
                label=""
                key={`heddesc${index}`}
              />
            )}
          </>
        )
      case 'perspectiveList':
        return <PerspectiveSettings handleFieldChange={handleFieldChange} className={className} />
      case 'orderingPanel':
        // Return null as placeholder - actual rendering happens in SettingsDialog
        // TODO: try again to move rendering here, using principle from MultiSelectSpaces.jsx -- but it's a bit different, so need to think about it.
        return null
      default: // including 'hidden' type
        return null
    }
  }

  let classNameToUse = className
  if (indent) classNameToUse += ' indent'
  if (disabled) classNameToUse += ' disabled'
  if (controlEndRow) classNameToUse += ' settings-control-end'

  // data-settings-key is used by SettingsDialog to scroll to the element when the gear icon is clicked
  return (
    <div className={`ui-item ${classNameToUse}`} key={`item${index}`} data-tooltip={showDescAsTooltips && item.description ? item.description : undefined} data-settings-key={item.key || ''}>
      {element()}
      {!showDescAsTooltips && item.type !== 'hidden' && !item.handleDescriptionItself && item.description && <div className="item-description">{item.description}</div>}
    </div>
  )
}
