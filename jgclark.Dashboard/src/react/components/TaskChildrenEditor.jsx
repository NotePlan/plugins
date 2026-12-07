// @flow
//--------------------------------------------------------------------------
// The lines indented under a task (its "children"), in the task dialog. Works like the dialog's
// main item field: shown formatted (as NotePlan's editor shows them) until you click them, which
// swaps in the raw markdown, with the caret where you clicked. The pencil / eye button in the
// footer switches too; Revert and Save appear once the text changes.
// In the raw text: Tab / Shift-Tab change indent, Return keeps the indent, Cmd/Ctrl-Return saves.
// Indents are relative to the task, so its direct children start at the left edge.
// Created 2026-12-06 by @dwertheimer & Claude (POC)
//--------------------------------------------------------------------------

import * as React from 'react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { indentSelection } from '../../taskChildrenText.js'
import { renderChildBlockHTML, resolveTaskMarkers } from '../childLinesToNPDisplayHTML.js'
import { useAppContext } from './AppContext.jsx'
import { mapRenderedOffsetToRaw } from './taskDialogHelpers.js'
import { getTextOffsetAtPoint } from './textOffsetAtPoint.js'
import { usePluginRequest } from './usePluginRequest.js'
import { logDebug, logWarn } from '@helpers/dev'

type Props = {
  filename: string,
  content: string, // the parent task's text, to find it in the note
  lineIndex?: number,
  isDesktop: boolean,
  /** Bumped by 'Add text note': switch to the raw text with the caret on a new last line */
  editRequest: number,
  onSaved: (lineCount: number) => void,
}

const MAX_ROWS = 12

function lineCountLabel(text: string): string {
  const n = text === '' ? 0 : text.split('\n').filter((l) => l.trim() !== '').length
  return n === 0 ? 'Nothing underneath yet' : `${n} line${n === 1 ? '' : 's'} underneath`
}

/**
 * Scroll the textarea so the caret's line shows (WebKit doesn't always do this when the caret is set from code),
 * then the textarea itself into view in the dialog. E.g. 'Add text note' on a long block puts the caret at the end.
 * Lines are counted by newlines, so a long wrapped line can leave the caret a little off: good enough here.
 * @param {HTMLTextAreaElement} ta
 * @param {number} caret
 */
function scrollCaretIntoView(ta: HTMLTextAreaElement, caret: number): void {
  if (caret >= ta.value.length) {
    ta.scrollTop = ta.scrollHeight
  } else {
    const lineHeight = parseFloat(getComputedStyle(ta).lineHeight) || 18
    const caretTop = (ta.value.slice(0, caret).split('\n').length - 1) * lineHeight
    if (caretTop < ta.scrollTop) ta.scrollTop = caretTop
    else if (caretTop + lineHeight > ta.scrollTop + ta.clientHeight) ta.scrollTop = caretTop + lineHeight - ta.clientHeight
  }
  ta.scrollIntoView({ block: 'nearest' })
}

function TaskChildrenEditor({ filename, content, lineIndex, isDesktop, editRequest, onSaved }: Props): React.Node {
  const requestFromPlugin = usePluginRequest()
  const { dashboardSettings, pluginData } = useAppContext()
  const textareaRef = useRef<?HTMLTextAreaElement>(null)
  // Where to put the caret once the textarea (re)renders with our text
  const pendingSelectionRef = useRef<?{ start: number, end: number }>(null)
  const handledEditRequestRef = useRef(0)

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<?string>(null)
  const [originalLines, setOriginalLines] = useState<Array<string>>([])
  const [originalText, setOriginalText] = useState('')
  const [draft, setDraft] = useState('')
  const [showRaw, setShowRaw] = useState(false)
  // How NotePlan parsed bare '* ' / '- ' lines in this note (from getItemChildren), when it had any
  const [noteTaskMarkers, setNoteTaskMarkers] = useState<{ isAsteriskTodo?: boolean, isDashTodo?: boolean }>({})
  const isDirty = draft !== originalText

  const renderedHtml = useMemo(
    () =>
      renderChildBlockHTML(draft, {
        ...resolveTaskMarkers(pluginData?.notePlanSettings, noteTaskMarkers),
        timeblockTextMustContainString: pluginData?.notePlanSettings?.timeblockMustContainString ?? '',
        reminderDisplayById: pluginData?.reminderDisplayById,
        hidePriorityMarkers: dashboardSettings?.hidePriorityMarkers === true,
      }),
    [draft, noteTaskMarkers, pluginData?.notePlanSettings, pluginData?.reminderDisplayById, dashboardSettings?.hidePriorityMarkers],
  )
  // Same as the main field: nothing to show formatted means the editor
  const showEditor = showRaw || renderedHtml === ''

  const applyLoaded = (data: any) => {
    const lines = Array.isArray(data?.lines) ? data.lines : []
    const text = typeof data?.text === 'string' ? data.text : ''
    setOriginalLines(lines)
    setOriginalText(text)
    setDraft(text)
  }

  const load = async () => {
    setLoading(true)
    setError(null)
    try {
      const result = await requestFromPlugin('getItemChildren', { filename, content, lineIndex })
      if (result.success) {
        applyLoaded(result.data)
        const markers: any = result.data?.taskMarkers
        if (markers && typeof markers === 'object') setNoteTaskMarkers(markers)
      } else setError(result.message)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  // Fetch fresh from the note each time (the Dashboard's data only says whether there are children)
  useEffect(() => {
    load()
  }, [filename, lineIndex])

  // 'Add text note': once loaded, go raw with the caret on a new last line
  useEffect(() => {
    if (loading || editRequest === 0 || editRequest === handledEditRequestRef.current) return
    handledEditRequestRef.current = editRequest
    const base = draft.replace(/\n+$/, '')
    const next = base === '' ? '' : `${base}\n`
    pendingSelectionRef.current = { start: next.length, end: next.length }
    setDraft(next)
    setShowRaw(true)
  }, [editRequest, loading])

  // Put the caret where we want it after the textarea appears or we changed its text (Tab, Return, click-to-edit)
  useLayoutEffect(() => {
    const sel = pendingSelectionRef.current
    const ta = textareaRef.current
    if (!sel || !ta) return
    pendingSelectionRef.current = null
    ta.focus()
    ta.setSelectionRange(sel.start, sel.end)
    scrollCaretIntoView(ta, sel.end)
  }, [draft, showEditor])

  const save = async () => {
    if (!isDirty || saving) return
    setSaving(true)
    setError(null)
    try {
      const result = await requestFromPlugin('updateItemChildren', { filename, content, lineIndex, originalLines, newText: draft })
      if (result.success) {
        applyLoaded(result.data)
        setShowRaw(false)
        const n = Array.isArray(result.data?.lines) ? result.data.lines.length : 0
        logDebug('TaskChildrenEditor', `saved; ${n} line(s) now under the item`)
        onSaved(n)
      } else {
        // Changed in the note meanwhile: keep the user's draft, but take the note's lines as the new base
        logWarn('TaskChildrenEditor', `save refused: ${result.message}`)
        setError(result.message)
        const latest: any = result.data
        if (latest) {
          setOriginalLines(Array.isArray(latest.lines) ? latest.lines : [])
          setOriginalText(typeof latest.text === 'string' ? latest.text : '')
        }
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const revert = () => {
    setDraft(originalText)
    setError(null)
    setShowRaw(false)
  }

  // Formatted text clicked (anywhere but a link, which does its own thing): switch to the raw text, caret where clicked
  const handleRenderedClick = (event: SyntheticMouseEvent<HTMLElement>) => {
    const target = event.target
    if (target instanceof Element && target.closest('a')) return
    const container = event.currentTarget
    const clickedOffset = getTextOffsetAtPoint(container, event.clientX, event.clientY)
    const caret = clickedOffset == null ? draft.length : mapRenderedOffsetToRaw(container.textContent ?? '', draft, clickedOffset)
    pendingSelectionRef.current = { start: caret, end: caret }
    setShowRaw(true)
  }

  // Pencil / eye button. Editing from the pencil starts with the caret at the end.
  const handleRawToggleClick = () => {
    if (!showEditor) pendingSelectionRef.current = { start: draft.length, end: draft.length }
    setShowRaw(!showEditor)
  }

  const handleKeyDown = (e: SyntheticKeyboardEvent<HTMLTextAreaElement>) => {
    const ta = e.currentTarget
    if (e.key === 'Tab') {
      e.preventDefault()
      const result = indentSelection(draft, ta.selectionStart, ta.selectionEnd, e.shiftKey)
      pendingSelectionRef.current = { start: result.selStart, end: result.selEnd }
      setDraft(result.text)
    } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      e.stopPropagation()
      save()
    } else if (e.key === 'Enter') {
      // Keep the new line at the same indent as this one
      e.preventDefault()
      const lineStart = draft.lastIndexOf('\n', ta.selectionStart - 1) + 1
      const leadingTabs = (draft.slice(lineStart).match(/^\t*/) ?? [''])[0]
      const insert = `\n${leadingTabs}`
      const pos = ta.selectionStart + insert.length
      pendingSelectionRef.current = { start: pos, end: pos }
      setDraft(draft.slice(0, ta.selectionStart) + insert + draft.slice(ta.selectionEnd))
    } else if (e.key === 'Escape' && isDirty) {
      // First Escape discards the edit; the next one closes the dialog as usual
      e.preventDefault()
      e.stopPropagation()
      revert()
    }
  }

  const rows = Math.min(MAX_ROWS, Math.max(3, draft.split('\n').length + 1))

  let body: React.Node
  if (loading) {
    body = (
      <div className="taskChildrenLoading">
        <i className="fa-solid fa-spinner fa-spin"></i> Loading…
      </div>
    )
  } else if (showEditor) {
    body = (
      <textarea
        ref={textareaRef}
        className="taskChildrenText"
        rows={rows}
        value={draft}
        spellCheck={true}
        placeholder="Lines to indent under this item. Tab / Shift-Tab to change indent."
        aria-label="Lines underneath this item"
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={handleKeyDown}
      />
    )
  } else {
    body = <div className="taskEditorRendered taskChildrenRendered" title="Click to edit the raw text" onClick={handleRenderedClick} dangerouslySetInnerHTML={{ __html: renderedHtml }} />
  }

  return (
    <div className={`taskEditor taskChildrenEditor ${isDirty ? 'isDirty' : ''}`}>
      {body}
      <div className="taskEditorFooter">
        <span className={`taskEditorStatus ${error ? 'isUrgent' : ''}`} title={error ?? ''}>
          {error ?? (saving ? 'Saving…' : loading ? '' : lineCountLabel(draft))}
        </span>
        {isDirty ? (
          <>
            <span className="taskEditorHint">{isDesktop ? <><kbd>⌘↩</kbd> save</> : null}</span>
            <button className="PCButton taskRevertButton" title="Discard your edits" onPointerDown={(e) => e.preventDefault()} onClick={revert}>
              Revert
            </button>
            <button className="PCButton updateItemContentButton" title="Write these lines to the note, under the item" disabled={saving} onPointerDown={(e) => e.preventDefault()} onClick={save}>
              Save
            </button>
          </>
        ) : (
          <>
            <span className="taskEditorHint"></span>
            {error ? (
              <button className="PCButton" title="Read the lines from the note again" onClick={load}>
                Reload
              </button>
            ) : null}
            {renderedHtml !== '' && !loading ? (
              <button
                className="PCButton taskRawToggleButton"
                title={showEditor ? 'Show the text formatted' : 'Show the raw text, to edit it'}
                onPointerDown={(e) => e.preventDefault()}
                onClick={handleRawToggleClick}
              >
                <i className={showEditor ? 'fa-regular fa-eye' : 'fa-regular fa-pen'}></i>
              </button>
            ) : null}
          </>
        )}
      </div>
    </div>
  )
}

export default TaskChildrenEditor
