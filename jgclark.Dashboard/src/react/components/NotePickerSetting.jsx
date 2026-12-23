// @flow
//--------------------------------------------------------------------------
// Settings dialog control to choose one note. Saves the note's filename. Blank = no note.
// The notes are only loaded when the picker is first opened, as that reads every note in NotePlan.
// Templates are listed too, but not notes in @Forms.
// Last updated 2026-12-23 for v2.8.0.b8 by @dwertheimer with Claude
//--------------------------------------------------------------------------

import React, { useCallback, useEffect, useRef, useState } from 'react'
import { usePluginRequest } from './usePluginRequest.js'
import NoteChooser, { type NoteOption } from '@helpers/react/DynamicDialog/NoteChooser.jsx'
import { unwrapPluginRequestData } from '@helpers/react/pluginRequestEnvelope'
import { logError } from '@helpers/react/reactDev.js'

// Drawing a row for every note (thousands) can freeze the WebView. Typing narrows the list.
const MAX_NOTES_TO_LIST = 100
// The id that SearchableChooser gives its input when NoteChooser has no label of its own
const CHOOSER_INPUT_ID = 'note-chooser-default'
// The top-level @Forms folder, in Private notes or a Teamspace
const RE_FORMS_FOLDER = /^(%%NotePlanCloud%%\/[^/]+\/)?@Forms\//

type Props = {
  label: string,
  value: string, // filename
  disabled?: boolean,
  onChange: (filename: string) => void,
}

function NotePickerSetting({ label, value, disabled = false, onChange }: Props): React.Node {
  const requestFromPlugin = usePluginRequest()
  const [notes, setNotes] = useState<Array<NoteOption>>([])
  const [isLoading, setIsLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const loadStartedRef = useRef(false)
  const isMountedRef = useRef(true)

  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
    }
  }, [])

  const loadNotes = useCallback(async () => {
    if (loadStartedRef.current) return
    loadStartedRef.current = true
    setIsLoading(true)
    setErrorMessage('')
    try {
      const envelope = await requestFromPlugin(
        'getNotes',
        {
          includeCalendarNotes: false,
          includePersonalNotes: true,
          includeRelativeNotes: false,
          includeTeamspaceNotes: true,
          includeDecoration: false,
          space: '__all__',
        },
        30000,
      )
      const notesData = unwrapPluginRequestData(envelope)
      if (!Array.isArray(notesData)) throw new Error('getNotes did not return a list')
      if (isMountedRef.current) setNotes(notesData.filter((note) => !RE_FORMS_FOLDER.test(note.filename)))
    } catch (error) {
      loadStartedRef.current = false // so that opening the picker again retries
      if (!isMountedRef.current) return // dialog was closed while loading
      logError('NotePickerSetting', `getNotes failed: ${error.message}`)
      setErrorMessage('Could not load notes. Click in the box to try again.')
    } finally {
      if (isMountedRef.current) setIsLoading(false)
    }
  }, [requestFromPlugin])

  const handleOpen = useCallback(() => {
    loadNotes()
  }, [loadNotes])
  const handleNoteChange = useCallback((_title: string, filename: string) => onChange(filename), [onChange])
  const handleClear = useCallback(() => onChange(''), [onChange])

  return (
    <>
      <label className="input-box-label note-picker-setting-label" htmlFor={CHOOSER_INPUT_ID}>
        {label}
      </label>
      <div className="note-picker-setting">
        <div className="note-picker-setting-row">
          <NoteChooser
            value={value}
            notes={notes}
            onChange={handleNoteChange}
            onOpen={handleOpen}
            isLoading={isLoading}
            disabled={disabled}
            includeCalendarNotes={false}
            includePersonalNotes={true}
            includeRelativeNotes={false}
            includeTeamspaceNotes={true}
            includeTemplatesAndForms={true}
            showCalendarChooserIcon={false}
            noteOutputFormat="filename"
            maxResults={MAX_NOTES_TO_LIST}
            placeholder="Type to search notes..."
          />
          {value !== '' && !disabled && (
            <button type="button" className="note-picker-setting-clear" onClick={handleClear} aria-label="Clear note" data-tooltip="Clear note">
              <i className="fa-solid fa-xmark" aria-hidden="true" />
            </button>
          )}
        </div>
        {errorMessage !== '' && <div className="note-picker-setting-error" role="alert">{errorMessage}</div>}
      </div>
    </>
  )
}

export default NotePickerSetting
