// @flow
//--------------------------------------------------------------------------
// Request Handlers: getItemChildren / updateItemChildren
// Read, and replace, the block of lines indented under a task, for the task dialog's
// "underneath" editor. The block is edited as text, and saved with the fewest changes:
// changed lines are rewritten in place with one note.updateParagraphs() call, then any
// extra lines are inserted (or surplus ones removed).
// Every write uses paragraph objects read BEFORE writing, and the read-back afterwards is
// only logged: a wrong read-back (e.g. the old type-based block scan that missed indented
// headings) must never be able to trigger removing lines.
// Created 2026-12-06 by @dwertheimer & Claude (POC)
// Last updated 2026-12-29 for v2.8.1 by @jgclark with Claude
//--------------------------------------------------------------------------

import { childBlockToEditableText, detectTaskMarkersFromParas, editableTextToChildLines, planChildBlockWrite, sameChildLines } from '../taskChildrenText'
import type { RequestResponse } from './addTaskToNote'
import { logDebug, logError, logWarn } from '@helpers/dev'
import { getNoteFromFilename } from '@helpers/NPnote'
import { effectiveIndentOf, getChildBlock } from '@helpers/parentsAndChildren'

type TParentRef = { filename: string, content: string, lineIndex?: number, ... }
type TUpdateParams = { filename: string, content: string, lineIndex?: number, originalLines: Array<string>, newText: string }

/**
 * Find the parent line: at its known lineIndex if the text still matches there, otherwise the first line with that text.
 * @param {TParentRef} ref
 * @returns {?{ note: TNote, parent: TParagraph }}
 */
function findParent(ref: TParentRef): ?{ note: TNote, parent: TParagraph } {
  const note = getNoteFromFilename(ref.filename)
  if (!note) return null
  const paras = note.paragraphs
  const atIndex = typeof ref.lineIndex === 'number' ? paras[ref.lineIndex] : null
  const parent = atIndex && atIndex.content === ref.content ? atIndex : paras.find((p) => p.content === ref.content)
  return parent ? { note, parent } : null
}

function describeBlock(note: TNote, parent: TParagraph): { lines: Array<string>, text: string, parentIndent: number } {
  const block = getChildBlock(parent, note.paragraphs)
  return {
    lines: block.map((p) => p.rawContent),
    text: childBlockToEditableText(block),
    parentIndent: effectiveIndentOf(parent),
  }
}

function readBack(note: TNote, parentLineIndex: number, parentIndent: number): { lines: Array<string>, text: string, parentIndent: number } {
  const parentNow = note.paragraphs[parentLineIndex]
  return parentNow ? describeBlock(note, parentNow) : { lines: [], text: '', parentIndent }
}

/**
 * @param {TParentRef} params
 * @param {any} pluginJson
 * @returns {RequestResponse} data: { lines, text, parentIndent }
 */
export function getItemChildren(params: TParentRef, pluginJson: any): RequestResponse {
  try {
    const found = findParent(params)
    if (!found) {
      return { success: false, message: `Couldn't find "${params.content}" in its note. It may have changed: refresh and try again.`, data: null }
    }
    // How NotePlan reads bare '* ' and '- ' lines in this note, so the dialog formats them the same way
    const data = { ...describeBlock(found.note, found.parent), taskMarkers: detectTaskMarkersFromParas(found.note.paragraphs) }
    logDebug('requestHandlers/getItemChildren', `${data.lines.length} line(s) under "${params.content}"`)
    return { success: true, data }
  } catch (error) {
    logError(pluginJson, `requestHandlers/getItemChildren ERROR: ${error.message}`)
    return { success: false, message: error.message, data: null }
  }
}

/**
 * Replace the lines under the parent with newText (indents relative to the parent, as shown in the dialog).
 * Refuses if the lines in the note no longer match originalLines (changed in the editor meanwhile), so it never
 * overwrites text the user hasn't seen.
 * @param {TParentRef & { originalLines: Array<string>, newText: string }} params
 * @param {any} pluginJson
 * @returns {Promise<RequestResponse>} data: { lines, text, parentIndent } as now in the note
 */
export async function updateItemChildren(params: TUpdateParams, pluginJson: any): Promise<RequestResponse> {
  try {
    const found = findParent(params)
    if (!found) {
      return { success: false, message: `Couldn't find "${params.content}" in its note. It may have changed: refresh and try again.`, data: null }
    }
    const { note, parent } = found
    const oldBlock = getChildBlock(parent, note.paragraphs)
    if (!sameChildLines(oldBlock.map((p) => p.rawContent), params.originalLines ?? [])) {
      logWarn('requestHandlers/updateItemChildren', `lines under "${params.content}" changed in the note since they were shown; not saving`)
      return { success: false, message: 'The lines under this item changed in the note, so nothing was saved. Save again to replace them with your text, or Revert to see what is there now.', data: describeBlock(note, parent) }
    }

    const parentIndent = effectiveIndentOf(parent)
    const newLines = editableTextToChildLines(params.newText ?? '', parentIndent)
    const parentLineIndex = parent.lineIndex
    const firstChildIndex = parentLineIndex + 1
    const plan = planChildBlockWrite(oldBlock.map((p) => p.rawContent), newLines)

    // 1. Rewrite changed lines in place. rawContent is read-only, and before NotePlan v3.23 updateParagraph dropped
    //    .indents on list and quote lines (#803), so write each as a 'text' line whose content is the whole raw line,
    //    tabs and markdown included, and let NotePlan parse it into its real type.
    //    Note: #803 is fixed in v3.23 (build 1560). This way of writing still works there, and is needed for older versions.
    if (plan.rewrite.length > 0) {
      const toUpdate = plan.rewrite.map(({ offset, raw }) => {
        const p = oldBlock[offset]
        p.type = 'text'
        p.indents = 0
        p.content = raw
        return p
      })
      // Typed as void, but these finish asynchronously in the app
      await note.updateParagraphs(toUpdate)
    }
    // 2. Add or remove the difference, after the lines kept. Surplus lines are the original objects, not a re-read.
    const afterKeptIndex = firstChildIndex + Math.min(oldBlock.length, newLines.length)
    if (plan.insert.length > 0) {
      await note.insertParagraph(plan.insert.join('\n'), afterKeptIndex, 'text')
    }
    if (plan.removeFrom != null) {
      await note.removeParagraphs(oldBlock.slice(plan.removeFrom))
    }
    const freshNote = DataStore.updateCache(note, false) ?? note

    // 3. Check what NotePlan made of it -- for the log only, never acted on. The dialog is sent what was written.
    const readBackLines = readBack(freshNote, parentLineIndex, parentIndent).lines
    const verified = sameChildLines(readBackLines, newLines)
    if (!verified) {
      logWarn('requestHandlers/updateItemChildren', `read back ${readBackLines.length} line(s) under the item, wrote ${newLines.length}. Check the note.`)
    }
    const written = newLines.map((raw, k) => ({ type: 'text', rawContent: raw, lineIndex: firstChildIndex + k }))
    const after = { lines: newLines, text: childBlockToEditableText(written), parentIndent, verified }
    logDebug('requestHandlers/updateItemChildren', `under "${params.content}": rewrote ${plan.rewrite.length}, inserted ${plan.insert.length}, removed ${plan.removeFrom != null ? oldBlock.length - plan.removeFrom : 0}`)
    return { success: true, data: after }
  } catch (error) {
    logError(pluginJson, `requestHandlers/updateItemChildren ERROR: ${error.message}`)
    return { success: false, message: error.message, data: null }
  }
}
