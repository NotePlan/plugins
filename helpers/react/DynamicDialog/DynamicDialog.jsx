// @flow
//--------------------------------------------------------------------------
// React component to show a dialog using dynamic field definitions.
// Changes are saved when the "Submit" button is clicked, but not before.
//--------------------------------------------------------------------------
/**
 * TODO:
 * - get ThemedSelect to pass value if label/value has been set
 * - add "disabled" to all elements
 * - Dropdown always visible is not working
 * - Make dialog draggable?
 * - Send processing template name to plugin in pluginData
 * - Processing command should be np.Templating,templateRunner
 * - Template-side processing, use: overrideSettingsWithTypedArgs (somehow needs to identify that this is a JSON self-runner, __isJSON__ = true or something)
 * - implement dependsOnKey (disabled greyed out and indented)
 * - CSS: Separator padding top/bottom balance
 */

//--------------------------------------------------------------------------
// Imports
//--------------------------------------------------------------------------

import React, { useEffect, useRef, useState, useCallback, type ElementRef } from 'react'
import { renderItem } from './dialogElementRenderer'
import './DynamicDialog.css' // Import the CSS file
// JS import, not a CSS @import: rollup-plugin-postcss inlines this file. A CSS @import is left as a URL the webview cannot load.
import '../../../np.Shared/requiredFiles/apple-switch.css'
import Modal from '@helpers/react/Modal'
import { logWarn, timer, logDebug, logError } from '@helpers/react/reactDev.js'
import { type NoteOption } from './NoteChooser.jsx'
import { type TDynamicDialogHandleButtonClick } from './dynamicDialogButtonClick.js'

export type { TDynamicDialogButtonClickResult, TDynamicDialogHandleButtonClick } from './dynamicDialogButtonClick.js'
export { resolveDynamicDialogButtonClick } from './dynamicDialogButtonClick.js'

//--------------------------------------------------------------------------
// Configuration Constants
//--------------------------------------------------------------------------

/**
 * Auto-focus first field feature flag
 * 
 * DISABLED: This feature was causing infinite focus loops between fields,
 * especially when fields are loading data asynchronously. The focus management
 * was interfering with SearchableChooser components that handle their own focus
 * and blur events, causing rapid focus switching between fields.
 * 
 * The issue manifests as:
 * - Fields rapidly gaining/losing focus
 * - Dropdowns opening/closing repeatedly
 * - User unable to interact with the form
 * 
 * TODO: Re-enable with a more robust implementation that:
 * - Better detects when fields are truly ready (not just not-loading)
 * - Respects SearchableChooser's own focus management
 * - Has better guards against focus loops
 * - Only focuses once on dialog open, not repeatedly
 */
const FOCUS_FIRST_FIELD = false

//--------------------------------------------------------------------------
// Type Definitions
//--------------------------------------------------------------------------

export type TSettingItemType =
  | 'switch'
  | 'input'
  | 'combo' // the react-select version (ThemedSelect)
  | 'dropdown-select' // the simple dropdown aka DropdownSelect
  | 'number'
  | 'text'
  | 'separator'
  | 'heading'
  | 'input-readonly'
  | 'json'
  | 'button'
  | 'button-group'
  | 'calendarpicker'
  | 'hidden'
  | 'orderingPanel'
  | 'folder-chooser'
  | 'note-chooser'
  | 'space-chooser' // Space (Private/Teamspace) chooser
  | 'heading-chooser'
  | 'event-chooser' // Calendar event chooser
  | 'tag-chooser' // Hashtag multi-select chooser
  | 'mention-chooser' // Mention multi-select chooser
  | 'frontmatter-key-chooser' // Frontmatter key value multi-select chooser
  | 'form-state-viewer' // Read-only field that displays current form state as JSON
  | 'textarea' // Expandable textarea field
  | 'templatejs-block' // TemplateJS code block that executes JavaScript
  | 'multi-select' // Multi-select checkbox list
  | 'markdown-preview' // Non-editable markdown preview (static text, note by filename/title, or note from another field)
  | 'autosave' // Autosave field that saves form state periodically
  | 'table-of-contents' // Table of contents that links to headings in the form
  | 'comment' // Comment field for Form Builder - expandable markdown textarea that doesn't render in form output
  | 'conditional-values' // Derived field: sets this field's value based on matching another field's value against matchTerm/value pairs
  | 'color-chooser' // Single-value SearchableChooser for Tailwind color names
  | 'icon-chooser' // Single-value SearchableChooser for Font Awesome icon names (value: fa-{style} fa-{name})
  | 'pattern-chooser' // Single-value SearchableChooser for pattern names (lined, squared, etc.)
  | 'icon-style-chooser' // Single-value SearchableChooser for icon style (solid, light, regular)

export type TSettingItem = {
  type: TSettingItemType,
  key?: string, // we can have setting items which are just 'separator' with no key, so this is optional
  value?: string,
  label?: string,
  checked?: boolean,
  labelPosition?: 'left' | 'right', // for switch fields, override dialog-level labelPosition
  options?: Array<string | { label: string, value: string, isDefault?: boolean }>,
  textType?: 'title' | 'description' | 'separator',
  description?: string,
  iconClass?: string, // Font Awesome classes for a heading prefix, e.g. 'fa-regular fa-filter'
  iconColor?: string, // Tailwind color class for the icon, e.g. 'text-blue-500'
  handleDescriptionItself?: boolean, // if true, then the description is handled by the item itself (e.g. for teamspace-multiselect)
  default?: any,
  compactDisplay?: boolean,
  rowGroup?: string, // consecutive fields with the same rowGroup render on one row (first field on the left)
  dependsOnKey?: string, // DEPRECATED: use requiresKey instead. Only show/allow this field if the field named in requiresKey is true (prerequisite for visibility/editability)
  requiresKey?: string, // Prerequisite: only show/allow this field if the field named in requiresKey is true/has a value (for visibility/editability)
  step?: number, // only applies to number type -- the increment/decrement amount
  noWrapOptions?: boolean, // truncate, do not wrap the label (for combo)
  focus?: boolean, // for input fields only, set focus to this field when dialog opens
  controlsOtherKeys?: Array<string>, // if this item is changed, also change the items named in this array
  displayDoneCounts?: boolean, // if true, then show the done counts in the dashboard
  vertical?: boolean, // Add vertical property for button-group
  isDefault?: boolean, // Add isDefault property for button items
  fixedWidth?: number, // for dropdowns, set a fixed width
  selectedDate?: Date | string, // for calendarpicker, the selected date (Date object or formatted string)
  numberOfMonths?: number, // for calendarpicker, the number of months to show
  size?: number, // for calendarpicker, the size scale factor (0.5 = 50%, default)
  required?: boolean, // for input fields, require the field to be filled out
  gatesSubmit?: boolean, // when set on any field, the submit button stays inactive until each such field has non-empty text
  debounceOnChange?: boolean, // for input fields, debounce the change callback (default true in InputBox)
  validationType?: 'email' | 'number' | 'date-interval', // for input fields, validate the input
  isEditable?: boolean, // for dropdown-select, allow the user to edit the value
  placeholder?: string, // for dropdown-select, placeholder text when no value is selected
  buttonText?: string, // for calendarpicker and button, text to display on button
  visible?: boolean, // for calendarpicker, whether calendar is shown by default
  dateFormat?: string, // for calendarpicker, moment.js format string (e.g., 'YYYY-MM-DD', 'MM/DD/YYYY'). If '__object__', returns Date object. Default: 'YYYY-MM-DD' (ISO 8601)
  // folder-chooser options (matching chooseFolder function parameters)
  includeArchive?: boolean, // for folder-chooser, include the Archive folder in the list
  includeNewFolderOption?: boolean, // for folder-chooser, add a 'New Folder' option that allows creating a new folder
  startFolder?: string, // for folder-chooser, folder to start the list in (e.g. to limit folders to a specific subfolder)
  includeFolderPath?: boolean, // for folder-chooser, show the folder path (or most of it), not just the last folder name
  excludeTeamspaces?: boolean, // for folder-chooser, exclude teamspace folders from the list
  staticOptions?: Array<{ label: string, value: string }>, // for folder-chooser, static options to add to the chooser (e.g., [{label: '<Select>', value: '<select>'}])
  dependsOnSpaceKey?: string, // DEPRECATED: use sourceSpaceKey instead. For folder-chooser, key of a space-chooser field to filter folders by space (value dependency)
  sourceSpaceKey?: string, // Value dependency: for folder-chooser, key of a space-chooser field to filter folders by space
  // heading-chooser options
  dependsOnNoteKey?: string, // DEPRECATED: use sourceNoteKey instead. For heading-chooser, the key of a note-chooser field to get headings from dynamically (value dependency)
  sourceNoteKey?: string, // Value dependency: for heading-chooser and markdown-preview, the key of a note-chooser field to get note data from dynamically
  defaultHeading?: string, // for heading-chooser, default heading value if none selected
  optionAddTopAndBottom?: boolean, // for heading-chooser, whether to add "top of note" and "bottom of note" options (default: true)
  includeArchive?: boolean, // for heading-chooser, whether to include headings in Archive section (default: false)
  // note-chooser options
  includeCalendarNotes?: boolean, // for note-chooser, include calendar notes (default: false)
  includePersonalNotes?: boolean, // for note-chooser, include personal/project notes (default: true)
  includeRelativeNotes?: boolean, // for note-chooser, include relative notes like <today>, <thisweek>, etc. (default: false)
  includeTeamspaceNotes?: boolean, // for note-chooser, include teamspace notes (default: true)
  includeTemplatesAndForms?: boolean, // for note-chooser, include notes from @Templates and @Forms folders (default: false)
  includeNewNoteOption?: boolean, // for note-chooser, add a 'New Note' option that allows creating a new note
  dependsOnFolderKey?: string, // DEPRECATED: use sourceFolderKey instead. For note-chooser, key of a folder-chooser field to filter notes by folder (value dependency)
  sourceFolderKey?: string, // Value dependency: for note-chooser, key of a folder-chooser field to filter notes by folder
  dependsOnSpaceKey?: string, // DEPRECATED: use sourceSpaceKey instead. For note-chooser, key of a space-chooser field to filter notes by space (value dependency)
  sourceSpaceKey?: string, // Value dependency: for note-chooser, key of a space-chooser field to filter notes by space
  showTitleOnly?: boolean, // for note-chooser, show only the note title in the label (not "path / title") (default: false)
  showCalendarChooserIcon?: boolean, // for note-chooser, show a calendar button next to the chooser (default: true)
  calendarPickerAlignment?: 'start' | 'center' | 'end' | 'auto', // for note-chooser, align calendar popup to the button (default: auto)
  onOpen?: () => void | Promise<void>, // for note-chooser and other choosers, callback when dropdown opens (for lazy loading)
  allowMultiSelect?: boolean, // for note-chooser, enable multi-select mode (default: false)
  noteOutputFormat?: 'raw-url' | 'wikilink' | 'pretty-link' | 'title' | 'filename', // for note-chooser, output format for both single and multi-select (default: 'wikilink' for multi-select, 'title' for single-select). For single-select, only 'title' and 'filename' are valid (wikilink/pretty-link/raw-url are treated as 'title').
  noteSeparator?: 'space' | 'comma' | 'newline', // for note-chooser multi-select, separator between notes (default: 'space')
  maxResults?: number, // for note-chooser, most notes to show in the dropdown (default: all)
  singleSelectOutputFormat?: 'title' | 'filename', // DEPRECATED: Use noteOutputFormat instead. Kept for backwards compatibility only.
  startFolder?: ?string, // for note-chooser, start folder to filter notes (e.g., '@Templates/Forms')
  includeRegex?: ?string, // for note-chooser, regex pattern to include notes (applied to filename or title)
  excludeRegex?: ?string, // for note-chooser, regex pattern to exclude notes (applied to filename or title)
  // showValue option for SearchableChooser-based fields
  showValue?: boolean, // for folder-chooser, note-chooser, heading-chooser, dropdown-select-chooser: show the selected value below the input (default: false)
  // space-chooser options
  includeAllOption?: boolean, // for space-chooser, include "All Private + Spaces" option that returns "__all__" (default: false)
  // chooser display options (for folder-chooser, note-chooser, space-chooser, heading-chooser, event-chooser)
  shortDescriptionOnLine2?: boolean, // for choosers, display short description on second line instead of on the same line (default: false)
  staticHeadings?: Array<string>, // for heading-chooser, static list of headings (if not depending on a note)
  // textarea options
  minRows?: number, // for textarea, minimum number of rows (default: 3)
  maxRows?: number, // for textarea, maximum number of rows before scrolling (default: 10)
  // templatejs-block options
  executeTiming?: 'before' | 'after', // for templatejs-block, when to execute: before form fields render, or after (default: 'after')
  templateJSContent?: string, // for templatejs-block, JavaScript content stored with the form (not rendered in preview)
  // event-chooser options
  eventDate?: Date, // for event-chooser, date to get events for (defaults to today)
  dependsOnDateKey?: string, // DEPRECATED: use sourceDateKey instead. For event-chooser, key of a date field (calendarpicker or text input) to get the date from dynamically (value dependency)
  sourceDateKey?: string, // Value dependency: for event-chooser, key of a date field (calendarpicker or text input) to get the date from dynamically
  // markdown-preview options
  markdownText?: string, // for markdown-preview, static markdown text to display (if not using note)
  markdownNoteFilename?: string, // for markdown-preview, filename of note to display (alternative to markdownText)
  markdownNoteTitle?: string, // for markdown-preview, title of note to display (alternative to markdownText and markdownNoteFilename)
  // comment options (Form Builder only - doesn't render in form output)
  commentText?: string, // for comment, markdown text content for the comment
  expanded?: boolean, // for comment, whether the comment is expanded (default: true)
  selectedCalendars?: Array<string>, // for event-chooser, array of calendar titles to filter events by (ignored if allCalendars=true)
  allCalendars?: boolean, // for event-chooser, if true, include events from all calendars NotePlan can access (bypasses selectedCalendars)
  calendarFilterRegex?: string, // for event-chooser, optional regex pattern to filter calendars after fetching (applied when allCalendars=true)
  eventFilterRegex?: string, // for event-chooser, optional regex pattern to filter events by title after fetching
  includeReminders?: boolean, // for event-chooser, if true, include reminders in the list
  reminderLists?: Array<string>, // for event-chooser, optional array of reminder list titles to filter reminders by
  // tag-chooser options
  returnAsArray?: boolean, // for tag-chooser and mention-chooser, if true, return as array, otherwise return as comma-separated string (default: false)
  defaultChecked?: boolean, // for tag-chooser and mention-chooser, if true, all items checked by default (default: false)
  includePattern?: string, // for tag-chooser and mention-chooser, regex pattern to include items
  excludePattern?: string, // for tag-chooser and mention-chooser, regex pattern to exclude items
  maxHeight?: string, // for tag-chooser and mention-chooser, max height for scrollable list (default: '200px')
  maxRows?: number, // for tag-chooser, mention-chooser, and frontmatter-key-chooser, max number of result rows to show (overrides maxHeight if provided)
  width?: string, // for tag-chooser, mention-chooser, and frontmatter-key-chooser, custom width for the entire control (e.g., '300px', '80%')
  height?: string, // for tag-chooser, mention-chooser, and frontmatter-key-chooser, custom height for the entire control (e.g., '400px')
  allowCreate?: boolean, // for tag-chooser and mention-chooser, if true, show "+New" button to create new items (default: true)
  singleValue?: boolean, // for tag-chooser, mention-chooser, and frontmatter-key-chooser, if true, allow selecting only one value (no checkboxes, returns single value) (default: false)
  renderAsDropdown?: boolean, // for tag-chooser, mention-chooser, and frontmatter-key-chooser, if true and singleValue is true, render as dropdown-select instead of filterable chooser (default: false)
  valueSeparator?: 'comma' | 'commaSpace' | 'space', // for tag-chooser, mention-chooser, frontmatter-key-chooser: when returnAsArray false, how to join values: 'comma'=no space, 'commaSpace'=comma+space, 'space'=space-separated
  // frontmatter-key-chooser options
  frontmatterKey?: string, // for frontmatter-key-chooser, the frontmatter key to get values for (can be fixed or from sourceKeyKey)
  sourceKeyKey?: string, // Value dependency: for frontmatter-key-chooser, key of another field to get the frontmatter key from dynamically
  noteType?: 'Notes' | 'Calendar' | 'All', // for frontmatter-key-chooser, type of notes to search (default: 'All')
  caseSensitive?: boolean, // for frontmatter-key-chooser: search; for conditional-values: case-sensitive matching (default: false)
  folderString?: string, // for frontmatter-key-chooser, folder to limit search to (optional)
  fullPathMatch?: boolean, // for frontmatter-key-chooser, whether to match full path (default: false)
  // multi-select options
  multiSelectItems?: Array<any>, // for multi-select, items for selection
  multiSelectGetLabel?: (item: any) => string, // for multi-select, function to get label
  multiSelectGetValue?: (item: any) => string, // for multi-select, function to get value
  multiSelectGetTitle?: (item: any) => string, // for multi-select, function to get title
  multiSelectFilterFn?: (item: any, searchTerm: string) => boolean, // for multi-select, filter function
  multiSelectEmptyMessage?: string, // for multi-select, empty message
  multiSelectMaxHeight?: string, // for multi-select, max height
  // autosave options
  autosaveInterval?: number, // for autosave, interval in seconds between saves (default: 2)
  autosaveFilename?: string, // for autosave, filename pattern (default: "@Trash/Autosave-<ISO8601>")
  invisible?: boolean, // for autosave, if true, hide the UI but still perform autosaves (default: false)
  // width option for SearchableChooser-based fields (folder-chooser, note-chooser, space-chooser, heading-chooser, dropdown-select, event-chooser)
  width?: string, // Custom width for the chooser input (e.g., '80vw', '79%', '70px', '300px'). Overrides default width even in compact mode. Must be valid CSS width value.
  // heading options
  underline?: boolean, // for heading, add an underline directly under the heading with minimal margin/padding
  // conditional-values options (derived field from another field's value)
  sourceFieldKey?: string, // Value dependency: for conditional-values, key of the field to watch (e.g. input or dropdown-select)
  conditions?: Array<{ matchTerm: string, value: string }>, // For conditional-values: when source value matches matchTerm, output value. First match wins.
  matchMode?: 'regex' | 'string', // For conditional-values: match matchTerm as regex or simple string (default: 'string')
  defaultWhenNoMatch?: string, // For conditional-values: value to set when no condition matches (optional; if omitted, field is cleared on no match)
  trimSourceBeforeMatch?: boolean, // For conditional-values: trim whitespace from source value before matching (default: true)
  showResolvedValue?: boolean, // For conditional-values: show resolved value read-only (default: true)
}

export type TDynamicDialogProps = {
  // optional props
  items?: Array<TSettingItem>, // generally required, but can be empty (e.g. for PerspectivesTable)
  onSave?: (updatedSettings: { [key: string]: any }, windowId?: string) => void | Promise<void>, // Updated to accept optional windowId and async handlers
  onCancel?: () => void,
  handleButtonClick?: TDynamicDialogHandleButtonClick, // return false (sync or async) to prevent default close behavior in showDialog()
  className?: string,
  labelPosition?: 'left' | 'right',
  allowEmptySubmit?: boolean,
  submitButtonText?: string, // Add submitButtonText property
  isOpen?: boolean,
  title?: string,
  windowTitle?: string, // Window title to use as fallback for formTitle (e.g., for autosave)
  style?: Object, // Add style prop
  isModal?: boolean, // default is true, but can be overridden to run full screen
  hideDependentItems?: boolean,
  submitOnEnter?: boolean,
  children?: React.Node, // children nodes (primarily for banner message)
  hideHeaderButtons?: boolean, // hide the header buttons (cancel and submit) if you want to add your own buttons
  externalChangesMade?: boolean, // New prop to accept external changesMade state
  setChangesMade?: (changesMade: boolean) => void, // New prop to allow external components to update changesMade
  folders?: Array<string>, // For folder-chooser field types
  notes?: Array<NoteOption>, // For note-chooser field types
  requestFromPlugin?: (command: string, dataToSend?: any, timeout?: number) => Promise<any>, // Optional function to call plugin commands (for native folder chooser)
  onFoldersChanged?: (space?: ?string) => void | Promise<void>, // Callback to reload folders after creating a new folder (optional space parameter, can return Promise)
  onNotesChanged?: (space?: ?string) => void | Promise<void>, // Callback to reload notes after creating a new note (optional space parameter, can return Promise)
  onFieldChange?: (key: string, value: any, allValues: { [key: string]: any }) => void, // Optional callback when any field changes (for parent to react to changes)
  windowId?: string, // Optional window ID to pass when submitting (for backward compatibility, will use fallback if not provided)
  keepOpenOnSubmit?: boolean, // If true, don't close the window after submit (e.g., for Form Browser context)
  defaultValues?: { [key: string]: any }, // Default values to pre-populate form fields
  templateFilename?: string, // Template filename for autosave field
  templateTitle?: string, // Template title for autosave field
  errorMessage?: ?string, // Optional error message to display in a banner inside the dialog
  fieldLoadingStates?: { [fieldKey: string]: boolean }, // Optional external loading states for fields (overrides internal state if provided)
  preloadedTeamspaces?: Array<{ id: string, title: string }>, // Preloaded teamspaces for static HTML testing (avoids dynamic loading)
  preloadedMentions?: Array<string>, // Preloaded mentions for static HTML testing (avoids dynamic loading)
  preloadedHashtags?: Array<string>, // Preloaded hashtags for static HTML testing (avoids dynamic loading)
  preloadedEvents?: Array<any>, // Preloaded events for static HTML testing (avoids dynamic loading)
  preloadedFrontmatterValues?: { [string]: Array<string> }, // Preloaded frontmatter key values for static HTML testing (keyed by frontmatter key)
}

//--------------------------------------------------------------------------
// SettingsDialog Component Definition
//--------------------------------------------------------------------------

const DynamicDialog = ({
  windowId,
  children,
  title,
  windowTitle,
  items: passedItems,
  className = '',
  labelPosition = 'right',
  allowEmptySubmit = false,
  submitButtonText = 'Submit',
  isOpen = true,
  style = {}, // Destructure style prop
  isModal = true, // by default, it is a modal dialog, but can run full screen
  onSave, // caller needs to process the updated settings
  onCancel,
  handleButtonClick = (key, value) => {}, // Destructure handleButtonClick prop
  hideDependentItems = false,
  submitOnEnter = true,
  hideHeaderButtons = false,
  externalChangesMade,
  setChangesMade: externalSetChangesMade,
  folders = [],
  notes = [],
  requestFromPlugin,
  onFoldersChanged,
  onNotesChanged,
  onFieldChange,
  keepOpenOnSubmit = false, // Default to false (close on submit for backward compatibility)
  defaultValues,
  templateFilename,
  templateTitle,
  errorMessage,
  fieldLoadingStates: externalFieldLoadingStates,
  preloadedTeamspaces = [],
  preloadedMentions = [],
  preloadedHashtags = [],
  preloadedEvents = [],
  preloadedFrontmatterValues = {},
}: TDynamicDialogProps): React.Node => {
  if (!isOpen) return null
  const items = passedItems || []

  //----------------------------------------------------------------------
  // HELPER FUNCTIONS
  //----------------------------------------------------------------------

  function getInitialItemStateObject(items: Array<TSettingItem>, defaultValues?: { [key: string]: any }): { [key: string]: any } {
    const initialItemValues: { [key: string]: any } = {}
    items.forEach((item) => {
      const key = item.key
      if (!key) return
      // Conditional-values are resolved only at submit on the backend; do not add them to form state
      // Templatejs-block keys are output-only (computed by the block at submit); do not add to form state
      if ((item: any).type === 'conditional-values' || (item: any).type === 'templatejs-block') return
      let val = defaultValues?.[key] ?? item.value ?? item.checked ?? item.default ?? ''
      // Button-group: use option with isDefault when no value is set
      if ((item: any).type === 'button-group' && Array.isArray((item: any).options) && (val === '' || val == null)) {
        const defOpt = (item: any).options.find((o: any) => o && (o.isDefault === true || o.isDefault === 'true'))
        if (defOpt && defOpt.value != null) val = String(defOpt.value)
      }
      initialItemValues[key] = val ?? ''
    })
    return initialItemValues
  }

  // Return whether the controlling setting item is checked or not
  function stateOfControllingSetting(item: TSettingItem): boolean {
    // Support both old (dependsOnKey) and new (requiresKey) property names for backward compatibility
    const dependsOn = item.requiresKey ?? item.dependsOnKey ?? ''
    if (dependsOn) {
      const isThatKeyChecked = updatedSettings[dependsOn]
      if (!updatedSettings.hasOwnProperty(dependsOn)) {
        logError('', `Cannot find key '${dependsOn}' that key ${item.key ?? ''} is controlled by`)
        return false
      }
      return isThatKeyChecked
    } else {
      // shouldn't get here
      logWarn('SettingsDialog/stateOfControllingSetting', `Key ${item.key ?? ''} does not have .requiresKey or .dependsOnKey setting`)
      return false
    }
  }

  function shouldRenderItem(item: TSettingItem): boolean {
    if (!item) return false
    // Support both old (dependsOnKey) and new (requiresKey) property names for backward compatibility
    const requiresKey = item.requiresKey ?? item.dependsOnKey
    if (!requiresKey) return true
    // $FlowFixMe[constant-condition]
    const yesRender = !requiresKey || !hideDependentItems || (requiresKey && stateOfControllingSetting(item))
    return yesRender
  }

  //----------------------------------------------------------------------
  // Context
  //----------------------------------------------------------------------

  //----------------------------------------------------------------------
  // State
  //----------------------------------------------------------------------
  const dialogRef = useRef<?ElementRef<'dialog'>>(null)
  const dropdownRef = useRef<?HTMLInputElement>(null)
  const [changesMade, setChangesMadeInternal] = useState(false)
  const [updatedSettings, setUpdatedSettings] = useState(getInitialItemStateObject(items, defaultValues))
  const updatedSettingsRef = useRef(updatedSettings)
  const autosaveTriggersRef = useRef<Array<() => Promise<void>>>([]) // Store autosave trigger functions
  const isSavingRef = useRef<boolean>(false) // Guard to prevent multiple simultaneous saves
  const previousSettingsRef = useRef<{ [key: string]: any }>({}) // Track previous settings to detect changes
  const dependencyMapRef = useRef<{ [sourceKey: string]: Array<{ fieldKey: string, clearValue?: boolean }> }>({}) // Map of source field -> dependent fields (generic, no hardcoded knowledge)
  const isClearingValuesRef = useRef<boolean>(false) // Track if we're currently clearing values to prevent infinite loops
  const previousIsOpenRef = useRef<boolean>(false) // Track previous isOpen state to detect dialog open/close transitions
  const previousItemsRef = useRef<Array<TSettingItem>>([]) // Track previous items to prevent unnecessary dependency map rebuilds
  const [fieldLoadingStates, setFieldLoadingStates] = useState<{ [fieldKey: string]: boolean }>({}) // Track loading state for dependent fields (can be set by parent component)
  const userHasInteractedRef = useRef<boolean>(false) // Track if user has manually interacted with the form (clicked on a field)

  useEffect(() => {
    updatedSettingsRef.current = updatedSettings
  }, [updatedSettings])

  // Ensure all fields from items are included in updatedSettings, even if empty
  // Conditional-values are resolved only at submit on the backend; do not add them here
  useEffect(() => {
    // $FlowFixMe[constant-condition]
    if (!isOpen) return // Only update when dialog is open
    
    const currentKeys = Object.keys(updatedSettings)
    const itemKeys = items
      .filter((item) => item.key && (item: any).type !== 'conditional-values' && (item: any).type !== 'templatejs-block')
      .map((item) => item.key)
    // $FlowFixMe[incompatible-type]
    const missingKeys = itemKeys.filter((key) => !currentKeys.includes(key))

    if (missingKeys.length > 0) {
      logDebug('DynamicDialog', `Adding ${missingKeys.length} missing field(s) to updatedSettings: ${missingKeys.join(', ')}`)
      const newSettings = { ...updatedSettings }
      items.forEach((item) => {
        if ((item: any).type === 'conditional-values' || (item: any).type === 'templatejs-block') return
        const key = item.key
        if (key && !newSettings.hasOwnProperty(key)) {
          let val = defaultValues?.[key] ?? item.value ?? item.checked ?? item.default ?? ''
          if ((item: any).type === 'button-group' && Array.isArray((item: any).options) && (val === '' || val == null)) {
            const defOpt = (item: any).options.find((o: any) => o && (o.isDefault === true || o.isDefault === 'true'))
            if (defOpt && defOpt.value != null) val = String(defOpt.value)
          }
          newSettings[key] = val ?? ''
        }
      })
      setUpdatedSettings(newSettings)
      updatedSettingsRef.current = newSettings
    }
  }, [items, isOpen, defaultValues, updatedSettings])

  // Build dependency map: track which fields depend on which other fields (generic, no hardcoded knowledge)
  useEffect(() => {
    // Guard: Skip if items haven't actually changed (compare by keys and dependency properties)
    const itemsChanged =
      previousItemsRef.current.length !== items.length ||
      items.some((item, index) => {
        const prevItem = previousItemsRef.current[index]
        if (!prevItem) return true
        // Compare key and dependency properties
        return (
          item.key !== prevItem.key ||
          (item: any).sourceSpaceKey !== (prevItem: any).sourceSpaceKey ||
          (item: any).sourceFolderKey !== (prevItem: any).sourceFolderKey ||
          (item: any).sourceNoteKey !== (prevItem: any).sourceNoteKey ||
          (item: any).sourceDateKey !== (prevItem: any).sourceDateKey ||
          (item: any).sourceKeyKey !== (prevItem: any).sourceKeyKey ||
          (item: any).sourceFieldKey !== (prevItem: any).sourceFieldKey
        )
      })

    if (!itemsChanged && previousItemsRef.current.length > 0) {
      return
    }

    const dependencyMap: { [sourceKey: string]: Array<{ fieldKey: string, clearValue?: boolean }> } = {}

    items.forEach((item) => {
      const fieldKey = item.key
      if (!fieldKey) return

      const itemAny = (item: any)

      // Generic dependency tracking - just track that field depends on another field
      // No hardcoded knowledge of what type of field or what should happen

      // Check for space dependency
      const sourceSpaceKey = itemAny.sourceSpaceKey ?? itemAny.dependsOnSpaceKey
      if (sourceSpaceKey) {
        if (!dependencyMap[sourceSpaceKey]) {
          dependencyMap[sourceSpaceKey] = []
        }
        dependencyMap[sourceSpaceKey].push({ fieldKey, clearValue: true })
      }

      // Check for folder dependency
      const sourceFolderKey = itemAny.sourceFolderKey ?? itemAny.dependsOnFolderKey
      if (sourceFolderKey) {
        if (!dependencyMap[sourceFolderKey]) {
          dependencyMap[sourceFolderKey] = []
        }
        dependencyMap[sourceFolderKey].push({ fieldKey, clearValue: true })
      }

      // Check for note dependency
      const sourceNoteKey = itemAny.sourceNoteKey ?? itemAny.dependsOnNoteKey
      if (sourceNoteKey) {
        if (!dependencyMap[sourceNoteKey]) {
          dependencyMap[sourceNoteKey] = []
        }
        dependencyMap[sourceNoteKey].push({ fieldKey, clearValue: true })
      }

      // Check for date dependency
      const sourceDateKey = itemAny.sourceDateKey ?? itemAny.dependsOnDateKey
      if (sourceDateKey) {
        if (!dependencyMap[sourceDateKey]) {
          dependencyMap[sourceDateKey] = []
        }
        dependencyMap[sourceDateKey].push({ fieldKey, clearValue: true })
      }

      // Check for key dependency
      const sourceKeyKey = itemAny.sourceKeyKey ?? itemAny.dependsOnKeyKey
      if (sourceKeyKey) {
        if (!dependencyMap[sourceKeyKey]) {
          dependencyMap[sourceKeyKey] = []
        }
        dependencyMap[sourceKeyKey].push({ fieldKey, clearValue: true })
      }

      // Check for conditional-values source field dependency (do not clear on source change - component recomputes)
      const sourceFieldKey = itemAny.sourceFieldKey
      if (sourceFieldKey) {
        if (!dependencyMap[sourceFieldKey]) {
          dependencyMap[sourceFieldKey] = []
        }
        dependencyMap[sourceFieldKey].push({ fieldKey, clearValue: false })
      }
    })

    dependencyMapRef.current = dependencyMap
    previousItemsRef.current = items // Store current items for next comparison
  }, [items])

  // Initialize/reset previous settings when dialog opens
  useEffect(() => {
    // Only run when dialog transitions from closed to open (not on every updatedSettings change)
    const wasOpen = previousIsOpenRef.current
    const isNowOpen = isOpen

    // $FlowFixMe[constant-condition]
    if (isNowOpen && !wasOpen) {
      previousSettingsRef.current = { ...updatedSettings }
    }

    // Update previous isOpen state
    previousIsOpenRef.current = isNowOpen
  }, [isOpen, updatedSettings]) // Keep updatedSettings for reading current values

  // Reset user interaction flag when dialog opens
  useEffect(() => {
    // $FlowFixMe[constant-condition]
    if (isOpen) {
      userHasInteractedRef.current = false
    }
  }, [isOpen])

  // Track user clicks on input fields to prevent auto-focus from stealing focus
  useEffect(() => {
    // $FlowFixMe[constant-condition]
    if (!isOpen) return

    const handleInputClick = (e: MouseEvent) => {
      const target = e.target
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) {
        // User has manually clicked on an input field
        userHasInteractedRef.current = true
      }
    }

    const dialogElement = dialogRef.current
    if (dialogElement) {
      dialogElement.addEventListener('mousedown', handleInputClick, true) // Use capture phase to catch all clicks
    }

    return () => {
      if (dialogElement) {
        dialogElement.removeEventListener('mousedown', handleInputClick, true)
      }
    }
  }, [isOpen])

  // Auto-focus the first focusable field when dialog opens
  useEffect(() => {
    // $FlowFixMe[constant-condition]
    if (!FOCUS_FIRST_FIELD || !isOpen) return

    // Wait for DOM to be ready, then find and focus the first focusable field
    const focusFirstField = () => {
      const dialogElement = dialogRef.current
      if (!dialogElement) return

      // Find all focusable inputs in DOM order (excluding hidden and disabled)
      const allInputs = Array.from(dialogElement.querySelectorAll('input:not([type="hidden"]):not([disabled])'))

      // Filter to only inputs that are visible (not in hidden containers) and not loading
      const visibleInputs = allInputs.filter((input) => {
        if (!(input instanceof HTMLElement)) return false
        const style = window.getComputedStyle(input)
        // Skip if hidden
        if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
          return false
        }
        // Skip if input has loading class (indicates it's loading data)
        if (input.classList.contains('loading') || input.closest('[data-field-type]')?.querySelector('.fa-spinner.fa-spin')) {
          return false
        }
        return true
      })

      // Take the first input in DOM order (which matches the visual order of fields)
      // This ensures we focus the first field in the form, regardless of its type
      const firstInput = visibleInputs.length > 0 ? visibleInputs[0] : null

      if (firstInput && firstInput instanceof HTMLInputElement) {
        // Small delay to ensure the dialog is fully rendered and any animations complete
        setTimeout(() => {
          firstInput.focus()
          logDebug('DynamicDialog', `Auto-focused first field: ${firstInput.id || 'unnamed'}`)
        }, 100)
      }
    }

    // Use a small delay to ensure DOM is ready
    const timeoutId = setTimeout(focusFirstField, 150)
    return () => clearTimeout(timeoutId)
  }, [isOpen, items]) // Re-run when dialog opens or items change

  // Re-focus the first field when it finishes loading
  // This handles the case where the first field was skipped because it was loading,
  // and focus went to a later field instead
  // BUT: Only do this if the user hasn't manually interacted with the form yet
  useEffect(() => {
    // $FlowFixMe[constant-condition]
    if (!FOCUS_FIRST_FIELD || !isOpen) return

    const checkAndRefocus = () => {
      // Don't auto-focus if user has already interacted with the form
      if (userHasInteractedRef.current) {
        logDebug('DynamicDialog', 'Skipping auto-refocus: user has interacted with form')
        return
      }
      logDebug('DynamicDialog', 'checkAndRefocus: checking if first field should be refocused')

      const dialogElement = dialogRef.current
      if (!dialogElement) return

      // Find all focusable inputs in DOM order
      const allInputs = Array.from(dialogElement.querySelectorAll('input:not([type="hidden"]):not([disabled])'))

      // Filter to visible inputs that are NOT loading
      const visibleNonLoadingInputs = allInputs.filter((input) => {
        if (!(input instanceof HTMLElement)) return false
        const style = window.getComputedStyle(input)
        // Skip if hidden
        if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
          return false
        }
        // Skip if input has loading class or spinner
        if (input.classList.contains('loading') || input.closest('[data-field-type]')?.querySelector('.fa-spinner.fa-spin')) {
          return false
        }
        return true
      })

      // Get the first non-loading input (should be the first field if it's done loading)
      const firstReadyInput = visibleNonLoadingInputs.length > 0 ? visibleNonLoadingInputs[0] : null

      // Check if focus is currently on a later field (not the first one)
      const currentlyFocused = document.activeElement
      if (!(currentlyFocused instanceof HTMLInputElement)) return

      const currentlyFocusedIndex = allInputs.indexOf(currentlyFocused)
      const firstReadyIndex = firstReadyInput ? allInputs.indexOf(firstReadyInput) : -1

      // If the first field is ready and focus is on a later field, move focus to the first field
      // BUT only if user hasn't interacted yet
      if (
        firstReadyInput &&
        firstReadyInput instanceof HTMLInputElement &&
        firstReadyIndex >= 0 &&
        currentlyFocusedIndex > firstReadyIndex &&
        // $FlowFixMe[invalid-compare]
        currentlyFocused !== firstReadyInput
      ) {
        // Only refocus if the currently focused field is not the first ready field
        // and the first ready field was previously loading (indicated by it being earlier in DOM order)
        logDebug('DynamicDialog', `Re-focusing first field after loading completed: ${firstReadyInput.id || 'unnamed'}, currently focused: ${currentlyFocused.id || 'unnamed'}`)
        firstReadyInput.focus()
      }
    }

    // Check periodically for loading completion (every 300ms for up to 6 seconds)
    // This handles the case where the first field finishes loading after focus was set to a later field
    let checkCount = 0
    const maxChecks = 20 // 20 * 300ms = 6 seconds (should be enough for most loading scenarios)
    let intervalId: IntervalID = (0: any)
    intervalId = setInterval(() => {
      checkCount++
      checkAndRefocus()
      if (checkCount >= maxChecks) {
        clearInterval(intervalId)
      }
    }, 300)

    // Also check immediately after a short delay
    const timeoutId = setTimeout(checkAndRefocus, 300)

    return () => {
      clearInterval(intervalId)
      clearTimeout(timeoutId)
    }
  }, [isOpen, items]) // Re-run when dialog opens or items change

  // Watch for dependency changes and clear values (generic - no hardcoded reload logic)
  // Handles cascading dependencies recursively (e.g., space -> note -> heading)
  useEffect(() => {
    // $FlowFixMe[constant-condition]
    if (!isOpen) return // Don't clear values when dialog is closed
    if (isClearingValuesRef.current) return // Skip if we're currently clearing values (prevent infinite loops)

    const dependencyMap = dependencyMapRef.current
    const previousSettings = previousSettingsRef.current
    const currentSettings = updatedSettings

    // Track if we need to update settings (for clearing values)
    let needsUpdate = false
    const newSettings = { ...currentSettings }
    const fieldsToClear: Set<string> = new Set() // Track all fields that need to be cleared (for cascading)

    // First pass: identify all fields that need to be cleared due to direct dependency changes
    Object.keys(dependencyMap).forEach((sourceKey) => {
      const previousValue = previousSettings[sourceKey]
      const currentValue = currentSettings[sourceKey]

      // If the source field value changed (and we have a previous value to compare), handle dependents
      // We check previousValue !== undefined to ensure we're not triggering on initial mount
      if (previousValue !== currentValue && previousValue !== undefined) {
        const dependents = dependencyMap[sourceKey]
        logDebug('DynamicDialog', `Field "${sourceKey}" changed from "${String(previousValue)}" to "${String(currentValue)}". Handling ${dependents.length} dependent field(s)`)

        dependents.forEach((dependent) => {
          // Mark dependent field for clearing if needed
          if (dependent.clearValue && dependent.fieldKey) {
            const currentDependentValue = currentSettings[dependent.fieldKey]
            if (currentDependentValue != null && currentDependentValue !== '') {
              logDebug('DynamicDialog', `Marking field "${dependent.fieldKey}" for clearing due to "${sourceKey}" change`)
              fieldsToClear.add(dependent.fieldKey)
              newSettings[dependent.fieldKey] = ''
              needsUpdate = true
            }
          }
        })
      }
    })

    // Second pass: handle cascading dependencies (recursively clear fields that depend on fields we just cleared)
    // Continue until no more fields need to be cleared (handles chains like space -> note -> heading)
    let hasChanges = true
    while (hasChanges) {
      hasChanges = false
      // Check each field that was marked for clearing to see if it has its own dependents
      fieldsToClear.forEach((fieldToClear) => {
        const dependents = dependencyMap[fieldToClear]
        if (dependents && dependents.length > 0) {
          dependents.forEach((dependent) => {
            if (dependent.clearValue && dependent.fieldKey) {
              // Only clear if not already cleared and has a value
              if (!fieldsToClear.has(dependent.fieldKey)) {
                const currentDependentValue = newSettings[dependent.fieldKey]
                if (currentDependentValue != null && currentDependentValue !== '') {
                  logDebug('DynamicDialog', `Cascading clear: field "${dependent.fieldKey}" cleared because its source "${fieldToClear}" was cleared`)
                  fieldsToClear.add(dependent.fieldKey)
                  newSettings[dependent.fieldKey] = ''
                  needsUpdate = true
                  hasChanges = true
                }
              }
            }
          })
        }
      })
    }

    // Update settings if we cleared any values
    if (needsUpdate) {
      isClearingValuesRef.current = true
      // Update previous settings BEFORE updating state to prevent re-triggering
      // This ensures the next run won't see the cleared values as a change
      previousSettingsRef.current = { ...newSettings }
      setUpdatedSettings(newSettings)
      updatedSettingsRef.current = newSettings
      // Reset flag after state update completes (use longer timeout to ensure state has updated)
      setTimeout(() => {
        isClearingValuesRef.current = false
      }, 10)
    } else {
      // Only update previous settings if we didn't make changes (to track future changes)
      // But only if dialog is open (don't track when closed)
      // $FlowFixMe[constant-condition]
      if (isOpen) {
        previousSettingsRef.current = { ...currentSettings }
      }
    }
  }, [updatedSettings, isOpen])

  if (!updatedSettings) return null // Prevent rendering before items are loaded

  // Use internal changesMade state only if externalChangesMade is not provided.
  // Fields marked gatesSubmit keep the button inactive until each of them has text, even if another field changed.
  const submitGateKeys: Array<string> = []
  items.forEach((item) => {
    if (item.gatesSubmit && item.key) submitGateKeys.push(item.key)
  })
  const submitGateOpen = submitGateKeys.every((key) => String(updatedSettings[key] ?? '').trim() !== '')
  const changesFromEdits = allowEmptySubmit || (typeof externalChangesMade === 'boolean' ? externalChangesMade : changesMade)
  const changesMadeToUse = submitGateKeys.length > 0 ? submitGateOpen : changesFromEdits
  const setChangesMade = externalSetChangesMade || setChangesMadeInternal

  //----------------------------------------------------------------------
  // Handlers
  //----------------------------------------------------------------------

  const handleEscapeKey = useCallback(
    (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCancel && onCancel()
      }
    },
    [onCancel],
  )

  // Field types that should consume Enter key (prevent form submission)
  // These are fields where Enter has a specific meaning (e.g., selecting an option, creating new lines)
  const ENTER_CONSUMING_FIELD_TYPES: Array<string> = ['folder-chooser', 'note-chooser', 'space-chooser', 'dropdown-select', 'combo', 'textarea', 'calendarpicker']

  // handleSave defined before handleEnterKey so it can be used in handleEnterKey and in useCallback deps
  const handleSave = useCallback(async () => {
    const gateBlocked = items.some((item) => {
      const key = item.key
      if (!item.gatesSubmit || !key) return false
      const el = document.getElementById(`input-${key}`)
      const raw = el instanceof HTMLInputElement ? el.value : updatedSettingsRef.current[key]
      return String(raw ?? '').trim() === ''
    })
    if (gateBlocked) return
    // Guard against multiple simultaneous saves
    if (isSavingRef.current) {
      logDebug('DynamicDialog', 'Save already in progress, skipping duplicate save')
      return
    }

    try {
      isSavingRef.current = true

      // Trigger final autosave before form submission if there are any autosave fields
      if (autosaveTriggersRef.current.length > 0) {
        logDebug('DynamicDialog', `Triggering final autosave before form submission (${autosaveTriggersRef.current.length} autosave field(s))`)
        try {
          // Trigger all autosave fields and wait for them to complete
          await Promise.all(autosaveTriggersRef.current.map((trigger) => trigger()))
          logDebug('DynamicDialog', 'Final autosave completed before form submission')
        } catch (error) {
          logError('DynamicDialog', `Error during final autosave: ${error.message}`)
          // Continue with form submission even if autosave fails
        }
      }

      // CRITICAL: Ensure ALL fields from items are included in formValues, even if never touched
      // Conditional-values are resolved only at submit on the backend; do not add them here
      // Templatejs-block keys are output-only (computed by the block at submit); do not add to formValues
      const finalFormValues = { ...updatedSettingsRef.current }
      const currentKeys = Object.keys(finalFormValues)
      const itemKeys = items
        .filter((item) => item.key && (item: any).type !== 'conditional-values' && (item: any).type !== 'templatejs-block')
        .map((item) => item.key)
      // $FlowFixMe[incompatible-type]
      const missingKeys = itemKeys.filter((key) => !currentKeys.includes(key))

      if (missingKeys.length > 0) {
        logDebug('DynamicDialog', `handleSave: Adding ${missingKeys.length} missing field(s) to formValues before submission: ${missingKeys.join(', ')}`)
        items.forEach((item) => {
          if ((item: any).type === 'conditional-values' || (item: any).type === 'templatejs-block') return
          const key = item.key
          if (key && !finalFormValues.hasOwnProperty(key)) {
            let val = defaultValues?.[key] ?? item.value ?? item.checked ?? item.default ?? ''
            if ((item: any).type === 'button-group' && Array.isArray((item: any).options) && (val === '' || val == null)) {
              const defOpt = (item: any).options.find((o: any) => o && (o.isDefault === true || o.isDefault === 'true'))
              if (defOpt && defOpt.value != null) val = String(defOpt.value)
            }
            finalFormValues[key] = val ?? ''
          }
        })
      }

      // submitOnEnter can run before debounced InputBox onChange updates updatedSettingsRef — read live DOM values
      items.forEach((item) => {
        const key = item.key
        if (!key) return
        const itemType = (item: any).type
        if (itemType === 'input' || itemType === 'number') {
          const el = document.getElementById(`input-${key}`)
          if (el instanceof HTMLInputElement) {
            finalFormValues[key] = el.value
          }
        }
      })

      if (onSave) {
        onSave(finalFormValues, windowId) // Pass windowId if available, otherwise use fallback pattern in plugin
      }
      logDebug('Dashboard', `DynamicDialog saved updates`, { updatedSettings: finalFormValues, windowId, keepOpenOnSubmit })
    } finally {
      isSavingRef.current = false
    }
  }, [onSave, windowId, keepOpenOnSubmit, items, defaultValues])

  const handleEnterKey = useCallback(
    (event: KeyboardEvent) => {
      // CMD+ENTER (or CTRL+ENTER on Windows/Linux) should always submit, bypassing ENTER_CONSUMING_FIELD_TYPES
      const isCmdEnter = (event.metaKey || event.ctrlKey) && event.key === 'Enter'

      if (event.key === 'Enter' && submitOnEnter) {
        // If CMD+ENTER, always submit regardless of field type
        if (isCmdEnter) {
          event.preventDefault()
          event.stopPropagation() // Prevent event from bubbling up
          event.stopImmediatePropagation() // Prevent other handlers from firing
          handleSave()
          return
        }

        // For regular Enter, check if the focused element is within a field that consumes Enter key
        const activeElement = document.activeElement
        if (activeElement instanceof HTMLElement) {
          // First, check if the active element itself is a textarea (most common case)
          if (activeElement.tagName === 'TEXTAREA') {
            // Textareas should never submit on Enter - they create newlines
            return
          }

          // Look for the closest parent with data-field-type attribute
          const fieldContainer = activeElement.closest('[data-field-type]')
          if (fieldContainer instanceof HTMLElement) {
            const fieldType = fieldContainer.getAttribute('data-field-type')
            if (fieldType && ENTER_CONSUMING_FIELD_TYPES.includes(fieldType)) {
              // This field type consumes Enter, don't submit the form
              return
            }
          }
        }

        event.preventDefault() // Prevent default action if needed
        handleSave()
      }
    },
    [submitOnEnter, handleSave],
  )

  const handleFieldChange = useCallback(
    (key: string, value: any) => {
      setChangesMade(true)
      setUpdatedSettings((prevSettings) => {
        const newSettings = { ...prevSettings, [key]: value }
        updatedSettingsRef.current = newSettings
        // Call onFieldChange callback if provided (for parent to react to changes)
        if (onFieldChange) {
          onFieldChange(key, value, newSettings)
        }
        return newSettings
      })
    },
    [onFieldChange],
  )

  // Stable callback for registering autosave triggers (created once, not recreated on every render)
  // CRITICAL: Only allow ONE autosave field to register to prevent loops
  const autosaveTriggerRegisteredRef = useRef<boolean>(false)
  const registerAutosaveTrigger = useCallback((triggerFn: () => Promise<void>) => {
    // GUARD: Prevent multiple registrations - only allow one autosave field
    if (autosaveTriggerRegisteredRef.current) {
      logDebug('DynamicDialog', `GUARD: Autosave trigger already registered, skipping duplicate registration`)
      return
    }
    // Register autosave trigger function
    if (!autosaveTriggersRef.current.includes(triggerFn)) {
      autosaveTriggersRef.current.push(triggerFn)
      autosaveTriggerRegisteredRef.current = true
      logDebug('DynamicDialog', `Registered autosave trigger (total: ${autosaveTriggersRef.current.length})`)
    }
  }, [])

  const handleDropdownOpen = () => {
    setTimeout(() => {
      if (dropdownRef.current instanceof HTMLInputElement) {
        dropdownRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' })
      }
    }, 100) // Delay to account for rendering/animation
  }

  //----------------------------------------------------------------------
  // Effects
  //----------------------------------------------------------------------

  useEffect(() => {
    // $FlowFixMe[constant-condition]
    if (isOpen) {
      document.addEventListener('keydown', handleEscapeKey)
    } else if (dialogRef.current instanceof HTMLDialogElement) {
      dialogRef.current.close()
      document.removeEventListener('keydown', handleEscapeKey)
    }
    return () => {
      document.removeEventListener('keydown', handleEscapeKey)
    }
  }, [isOpen, handleEscapeKey])

  useEffect(() => {
    const dropdown = dropdownRef.current
    if (dropdown instanceof HTMLInputElement) {
      dropdown.addEventListener('click', handleDropdownOpen)
    }
    return () => {
      if (dropdown instanceof HTMLInputElement) {
        dropdown.removeEventListener('click', handleDropdownOpen)
      }
    }
  }, [])

  // Submit on Enter (unless submitOnEnter is set to false)
  useEffect(() => {
    // $FlowFixMe[constant-condition]
    if (isOpen) {
      document.addEventListener('keydown', handleEnterKey)
      document.addEventListener('keydown', handleEscapeKey)
    }

    return () => {
      document.removeEventListener('keydown', handleEnterKey)
      document.removeEventListener('keydown', handleEscapeKey)
    }
  }, [isOpen, submitOnEnter, handleEnterKey, handleEscapeKey])

  //----------------------------------------------------------------------
  // ONLY attach an ESC listener if isModal = false
  // (When isModal = true, our custom Modal handles ESC.)
  //----------------------------------------------------------------------
  useEffect(() => {
    if (!isModal) {
      const handleKeyDown = (event: KeyboardEvent) => {
        if (event.key === 'Escape') {
          // let's call onCancel to close
          logDebug('DynamicDialog', 'ESC pressed in non-modal scenario. onCancel called.')
          onCancel && onCancel()
        }
      }

      document.addEventListener('keydown', handleKeyDown)
      return () => {
        document.removeEventListener('keydown', handleKeyDown)
      }
    }
  }, [isModal, onCancel])

  //----------------------------------------------------------------------
  // Render
  //----------------------------------------------------------------------
  if (!updatedSettings) return null
  if (items?.length > 0 && items[items.length - 1].type === 'dropdown-select') {
    logDebug(
      'DynamicDialog',
      "NOTE: The last item in the DynamicDialog is a dropdown-select. Unless you have addressed this already in a specific CSS rule, it may cause problems with the dialog clipping the contents. You may want to move it up in the dialog or add a CSS rule to the dynamic-dialog-content class to set overflow: visible. (but then it won't scroll vertically--that's the trade-off)",
    )
  }

  const dialogStyle = {
    // minWidth: '50%', // defaults which can be overridden by the style prop
    ...style,
  }
  const dialogContents = (
    <dialog ref={dialogRef} open={isOpen} className={`dynamic-dialog ${className || ''}`} style={dialogStyle} onClick={(e) => e.stopPropagation()}>
      <div className={`dynamic-dialog-header ${hideHeaderButtons ? 'title-only' : 'title-with-buttons'}`}>
        {!hideHeaderButtons && (
          <button className="PCButton cancel-button" onClick={onCancel}>
            Cancel
          </button>
        )}
        <span className="dynamic-dialog-title">{title || ''}</span>
        {!hideHeaderButtons && changesMadeToUse ? (
          <button className="PCButton save-button" onClick={handleSave}>
            {submitButtonText}
          </button>
        ) : (
          !hideHeaderButtons && <button className="PCButton save-button-inactive">{submitButtonText}</button>
        )}
      </div>
      <div className="dynamic-dialog-content thin-scrollbar" style={dialogStyle?.content}>
        {errorMessage && (
          <div
            className="dynamic-dialog-error-banner"
            style={{
              padding: '0.75rem 1rem',
              marginBottom: '1rem',
              backgroundColor: 'var(--bg-error-color, #f5e6e6)',
              color: 'var(--fg-error-color, #b85450)',
              border: '1px solid var(--fg-error-color, #b85450)',
              borderRadius: '4px',
              fontSize: '0.9rem',
            }}
          >
            {errorMessage}
          </div>
        )}
        {children}
        {(() => {
          const renderField = (item: TSettingItem, index: number) => {
          const renderItemProps: any = {
            index,
            item: {
              ...item,
              type: item.type,
              value: typeof item.key === 'undefined' ? '' : updatedSettings[item.key] ?? '',
              checked: typeof item.key === 'undefined' ? false : updatedSettings[item.key] === true,
            },
            disabled: (item.dependsOnKey || item.requiresKey ? !stateOfControllingSetting(item) : false) || isSavingRef.current, // Disable all fields (including autosave) during save/submission
            indent: Boolean(item.dependsOnKey || item.requiresKey),
            handleFieldChange,
            handleButtonClick, // Pass handleButtonClick
            labelPosition,
            showSaveButton: false, // Do not show save button
            className: '', // for future use
            folders, // Pass folders for folder-chooser
            notes, // Pass notes for note-chooser
            requestFromPlugin, // Pass requestFromPlugin for native folder chooser
            updatedSettings, // Pass updatedSettings for heading-chooser to watch note-chooser field, and for form-state-viewer
            onFoldersChanged, // Pass onFoldersChanged to reload folders after creating a new folder
            onNotesChanged, // Pass onNotesChanged to reload notes after creating a new note
            formTitle: title || windowTitle, // Pass form title (or windowTitle as fallback) for autosave field
            templateFilename: templateFilename, // Pass template filename for autosave field
            templateTitle: templateTitle, // Pass template title for autosave field
            onRegisterAutosaveTrigger: item.type === 'autosave' ? registerAutosaveTrigger : undefined,
            fieldLoadingStates, // Pass loading states for dependent fields
            preloadedTeamspaces, // Pass preloaded teamspaces for static HTML testing
            preloadedMentions, // Pass preloaded mentions for static HTML testing
            preloadedHashtags, // Pass preloaded hashtags for static HTML testing
            preloadedEvents, // Pass preloaded events for static HTML testing
            preloadedFrontmatterValues, // Pass preloaded frontmatter key values for static HTML testing
          }
          if (item.type === 'combo' || item.type === 'dropdown-select') {
            renderItemProps.inputRef = dropdownRef
          }
          return (
            <div className="dynamic-dialog-field-row" key={`ddc-${index}`} data-compact-display={item.compactDisplay ? 'true' : 'false'}>
              {(!item.key || shouldRenderItem(item)) && renderItem(renderItemProps)}
              {/* Don't render description for heading type since renderItem already renders it */}
              {item.description && item.type !== 'heading' && <div className="item-description">{item.description}</div>}
            </div>
          )
          }
          const rows: Array<React.Node> = []
          for (let index = 0; index < items.length; ) {
            const rowGroup = items[index].rowGroup
            if (rowGroup) {
              const start = index
              const members: Array<number> = []
              while (index < items.length && items[index].rowGroup === rowGroup) {
                members.push(index)
                index++
              }
              rows.push(
                <div className="dynamic-dialog-field-row-group" key={`ddg-${rowGroup}-${start}`}>
                  {members.map((memberIndex) => renderField(items[memberIndex], memberIndex))}
                </div>,
              )
            } else {
              rows.push(renderField(items[index], index))
              index++
            }
          }
          return rows
        })()}
      </div>
    </dialog>
  )
  // Debug logging (disabled for cleaner console output)
  // console.log(`DynamicDialog dialogcontents`, dialogContents)
  return isModal ? (
    <Modal
      onClose={() => {
        logDebug('DynamicDialog', 'Modal onClose called.')
        onCancel && onCancel()
      }}
    >
      {dialogContents}
    </Modal>
  ) : (
    dialogContents
  )
}

export default DynamicDialog
