// @flow
//--------------------------------------------------------------------------
// Note and heading chooser for Move to Note.
// CommandBar.showOptions does not appear while the Dashboard window is in front,
// so this dialog lives in the WebView.
// Last updated 2026-12-12 for v2.7.0.b7 by @jgclark + @CursorAI
//--------------------------------------------------------------------------

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import DynamicDialog from '@helpers/react/DynamicDialog/DynamicDialog'
import type { TSettingItem } from '@helpers/react/DynamicDialog/DynamicDialog'
import type { NoteOption } from '@helpers/react/DynamicDialog/NoteChooser'
import { unwrapPluginRequestData } from '@helpers/react/pluginRequestEnvelope'
import { findScheduledDates } from '@helpers/dateTime'
import { logDebug, logError } from '@helpers/dev'
import { usePluginRequest } from './usePluginRequest.js'

// Drawing a row for every note (thousands) froze the WebView. Typing narrows the list.
const MOVE_CHOOSER_MAX_RESULTS = 100

type MoveFields = {
  destFilename: string,
  destHeading: string,
  newNoteTitle: string,
  newHeading: string,
  removeScheduledDate: boolean,
}

type Props = {
  content: string,
  onMove: (fields: MoveFields) => boolean,
  onCancel: () => void,
}

function MoveToNoteDialog({ content, onMove, onCancel }: Props): React.Node {
  const requestFromPlugin = usePluginRequest()
  const [notes, setNotes] = useState<Array<NoteOption>>([])
  const [loadingNotes, setLoadingNotes] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const loadInFlightRef = useRef(false)
  const scheduledDates = useMemo(() => findScheduledDates(content), [content])

  const loadNotes = useCallback(async () => {
    if (loadInFlightRef.current) return // one lookup at a time: WARNING: each one reads every note in NotePlan
    loadInFlightRef.current = true
    setLoadingNotes(true)
    try {
      const envelope = await requestFromPlugin('getNotes', {
        includeCalendarNotes: false,
        includePersonalNotes: true,
        includeRelativeNotes: false,
        includeTeamspaceNotes: true,
        includeDecoration: false,
        space: '__all__',
      }, 30000)
      const notesData = unwrapPluginRequestData(envelope)
      if (Array.isArray(notesData)) {
        setNotes(notesData)
      } else {
        logError('MoveToNoteDialog', 'getNotes did not return a list')
        setErrorMessage('Could not load notes. Close this and try again.')
      }
    } catch (error) {
      logError('MoveToNoteDialog', `getNotes failed: ${error.message}`)
      setErrorMessage('Could not load notes. Close this and try again.')
    } finally {
      loadInFlightRef.current = false
      setLoadingNotes(false)
    }
  }, [requestFromPlugin])

  // Load the note list once, when the dialog opens (only onNotesChanged reloads it after that)
  useEffect(() => {
    logDebug('MoveToNoteDialog', 'opened')
    loadNotes()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const items: Array<TSettingItem> = useMemo(() => {
    const fields: Array<TSettingItem> = [
      {
        type: 'note-chooser',
        key: 'note',
        label: 'Note',
        placeholder: 'Type to search notes...',
        includeCalendarNotes: false,
        includePersonalNotes: true,
        includeRelativeNotes: false,
        includeTeamspaceNotes: true,
        includeTemplatesAndForms: false,
        noteOutputFormat: 'filename',
        compactDisplay: false,
        maxResults: MOVE_CHOOSER_MAX_RESULTS,
      },
      {
        type: 'input',
        key: 'newNoteTitle',
        label: 'Or new note title',
        placeholder: 'Leave blank to use the note above',
      },
      {
        type: 'heading-chooser',
        key: 'heading',
        label: 'Under heading',
        placeholder: 'Bottom of note',
        sourceNoteKey: 'note',
        optionAddTopAndBottom: true,
        value: '⏬ (bottom of note)',
      },
      {
        type: 'input',
        key: 'newHeading',
        label: 'Or new heading',
        placeholder: 'Leave blank to use the heading above',
      },
    ]
    if (scheduledDates.length) {
      const dateLabel = scheduledDates.length === 1 ? scheduledDates[0] : scheduledDates.join(', ')
      fields.push({
        type: 'switch',
        key: 'removeDate',
        label: `Remove scheduled date (${dateLabel})`,
        checked: false,
      })
    }
    return fields
  }, [scheduledDates])

  const handleSave = useCallback((formValues: { [string]: any }) => {
    const newNoteTitle = String(formValues.newNoteTitle || '').trim()
    const destFilename = String(formValues.note || '').trim()
    if (!newNoteTitle && !destFilename) {
      setErrorMessage('Choose a note, or type a title for a new one.')
      return
    }
    const sent = onMove({
      destFilename,
      destHeading: String(formValues.heading || ''),
      newNoteTitle,
      newHeading: String(formValues.newHeading || '').trim(),
      removeScheduledDate: formValues.removeDate === true,
    })
    if (!sent) {
      setErrorMessage('Dashboard is still busy. Try Move again in a moment.')
    }
  }, [onMove])

  return (
    <DynamicDialog
      isOpen={true}
      title="Move to note"
      items={items}
      onSave={handleSave}
      onCancel={onCancel}
      submitButtonText="Move"
      notes={notes}
      requestFromPlugin={requestFromPlugin}
      onNotesChanged={loadNotes}
      isModal={true}
      keepOpenOnSubmit={true}
      allowEmptySubmit={true}
      errorMessage={errorMessage}
      className="move-to-note-dialog"
      fieldLoadingStates={{ note: loadingNotes }}
      style={{ width: '28rem', maxWidth: '92vw' }}
    />
  )
}

export default MoveToNoteDialog
