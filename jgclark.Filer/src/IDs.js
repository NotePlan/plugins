// @flow
// ----------------------------------------------------------------------------
// Plugin to help link lines between notes with Line IDs
// Jonathan Clark
// last updated 2026-12-05 for v1.8.0
// ----------------------------------------------------------------------------

import pluginJson from "../plugin.json"
import { getFilerSettings, materializeCalendarNote, resolveNoteArgument } from './filerHelpers'
import { clo, logDebug, logError, logInfo, logWarn } from '@helpers/dev'
import { displayTitle } from '@helpers/general'
import { allRegularNotesSortedByChanged } from '@helpers/note'
import { chooseNoteV2 } from '@helpers/NPnote'
import { getSelectedParagraphsToUse, highlightSelectionInEditor } from '@helpers/NPEditor'
import { addParagraphsToNote, parasToText, smartAppendPara, smartPrependPara } from '@helpers/paragraph'
import { chooseHeadingV2 } from '@helpers/userInput'

//-----------------------------------------------------------------------------

/**
 * Paragraph that contains the caret, or the first selected paragraph when the caret sits outside them.
 * @param {Array<TParagraph>} paras
 * @param {number} cursorIndex
 * @param {TParagraph} fallback
 * @returns {TParagraph}
 */
function paragraphAtCursor(paras: Array<TParagraph>, cursorIndex: number, fallback: TParagraph): TParagraph {
  const match = paras.find((p) => {
    const start = p.contentRange?.start
    const end = p.contentRange?.end
    return typeof start === 'number' && typeof end === 'number' && cursorIndex >= start && cursorIndex <= end
  })
  return match ?? fallback
}

/**
 * Clear the temporary highlight and leave the caret on the same line.
 * `highlightByRange` of (0, 0) would move the caret to the top of the note.
 * @param {number} lineIndex
 * @param {number} offsetInParagraph - characters from the start of that paragraph before the edit
 * @param {number} fallbackIndex
 */
function clearHighlightKeepingCursor(lineIndex: number, offsetInParagraph: number, fallbackIndex: number): void {
  const fresh = Editor.paragraphs.find((p) => p.lineIndex === lineIndex)
  const freshStart = fresh?.contentRange?.start
  let restoreAt = fallbackIndex
  if (typeof freshStart === 'number') {
    restoreAt = freshStart + Math.max(0, offsetInParagraph)
    const freshEnd = fresh?.contentRange?.end
    if (typeof freshEnd === 'number' && restoreAt > freshEnd) restoreAt = freshEnd
    if (restoreAt < freshStart) restoreAt = freshStart
  }
  if (restoreAt < 0) restoreAt = 0
  Editor.highlightByRange(Range.create(restoreAt, restoreAt))
}

//-----------------------------------------------------------------------------

/**
 * Add a 'blockId' to current line, and ask which note's heading (section)
 * to also add it to.
 * From an x-callback, arg0 is the destination note and arg1 is the heading. No dialogs in that case.
 * @param {string?} destNoteArg - filename, title, or date phrase
 * @param {string?} headingArg - heading, `<<top of note>>`, or `<<bottom of note>>`
 */
export async function addIDAndAddToOtherNote(destNoteArg?: string, headingArg?: string): Promise<void> {
  // A string first argument (including '') is an x-callback. The command bar passes no arguments.
  const fromXCallback = typeof destNoteArg === 'string'
  try {
    const { note, content, selectedParagraphs, selection } = Editor
    if (content == null || selectedParagraphs == null || note == null) {
      // No note open, or no selectedParagraph selection (perhaps empty note), so don't do anything.
      logWarn(pluginJson, 'addIDAndAddToOtherNote(): No note open, so stopping.')
      return
    }
    // Get current selection, and its range
    if (selection == null) {
      // Really a belt-and-braces check that the editor is active
      logError(pluginJson, 'moveParas: No selection found, so stopping.')
      return
    }
    const config = await getFilerSettings(!fromXCallback)
    if (!config) return
    logDebug(pluginJson, `Filer/addIDAndAddToOtherNote() starting for note '${displayTitle(note)}'`)

    // Work out which paragraph to add the line ID to
    const selectedParagraphsToUse = getSelectedParagraphsToUse()
    logDebug('addIDAndAddToOtherNote', `selectedParagraphsToUse:\n${String(selectedParagraphsToUse.map((p) => `- ${p.lineIndex}: ${p.content}`).join('\n'))}`)
    const numSelectedParas = selectedParagraphsToUse.length
    const firstPara = selectedParagraphsToUse[0]
    logDebug('addIDAndAddToOtherNote', `- first selected para (of ${String(numSelectedParas)}): #${firstPara.lineIndex} {${firstPara.content}}`)

    // Remember the caret so clearing the highlight does not send it to position 0.
    // Block IDs are appended, so an offset within the paragraph stays valid after the edit.
    const savedCursor = selection.start
    const anchorPara = paragraphAtCursor(selectedParagraphsToUse, savedCursor, firstPara)
    const anchorStart = anchorPara.contentRange?.start
    const anchorOffset = typeof anchorStart === 'number' ? savedCursor - anchorStart : 0

    // Attempt to highlight them to help user check all is well
    highlightSelectionInEditor(selectedParagraphsToUse)

    // Decide where to copy the para(s) to. x-callback supplies the note and heading; the command bar asks.
    const lineCountStr = (numSelectedParas > 1) ? `${numSelectedParas} lines` : 'current line'
    let destNote: TNote
    let headingToFind = ''
    if (fromXCallback) {
      const destName = (destNoteArg || '').trim()
      logInfo(pluginJson, `addIDAndAddToOtherNote(): x-callback dest '${destName}' heading '${headingArg ?? ''}'`)
      if (destName === '') {
        logError('addIDAndAddToOtherNote', 'No destination note given, so stopping.')
        return
      }
      if (arguments.length < 2 || headingArg == null || headingArg.trim() === '') {
        logError('addIDAndAddToOtherNote', 'No heading given, so stopping. Use a heading name, <<top of note>>, or <<bottom of note>>.')
        return
      }
      const resolved = resolveNoteArgument(destName)
      if (!resolved) {
        logError('addIDAndAddToOtherNote', `Could not find note '${destName}', so stopping.`)
        return
      }
      destNote = (resolved: any)
      headingToFind = headingArg.trim()
    } else {
      const chosen = await chooseNoteV2(`Select note to sync the ${lineCountStr} to`, allRegularNotesSortedByChanged(), true, true, false, true)
      if (!chosen) {
        logWarn('addIDAndAddToOtherNote', `- No note chosen. Stopping.`)
        return
      }
      destNote = chosen
    }
    // A future calendar date is only a list stub until the real note is opened. Create it before asking for a heading.
    const writableDest = materializeCalendarNote(destNote)
    if (!writableDest) {
      logError('addIDAndAddToOtherNote', `Could not open calendar note '${destNote.title ?? destNote.filename ?? ''}', so stopping.`)
      return
    }
    destNote = writableDest
    if (!fromXCallback) {
      // Ask to which heading to add the selectedParas
      headingToFind = await chooseHeadingV2(destNote, true, true, false)
    }
    logInfo(pluginJson, `addIDAndAddToOtherNote(): syncing ${lineCountStr} from '${displayTitle(note)}' to '${displayTitle(destNote)}' under '${headingToFind}'`)
    logDebug('addIDAndAddToOtherNote', `- Will add to note '${displayTitle(destNote)}' under heading: '${headingToFind}'`)

    // Add Line ID for each paragraph (known as 'blockID' by API), using the same destination note and heading
    // TODO: Works for 1 para OK. But for >1 para they are synced in reverse order.
    for (const para of selectedParagraphsToUse) {
      note.addBlockID(para) // in this case, note is Editor.note, which is not saved in realtime. This has been causing race conditions at times.
      note.updateParagraph(para)
      Editor.save() // save the note as well
      const newBlockID = para.blockId
      if (newBlockID) {
        logDebug('addIDAndAddToOtherNote', `- blockId present: {${para.rawContent}}`)
      } else {
        logError('addIDAndAddToOtherNote', `- no blockId created. Stopping.`)
        return
      }
    }

    // Add the selected paras with added blockIds to the new location in destination note
    // Note: handily, the blockId goes with it as part of the para.content
    if (headingToFind === '<<top of note>>') {
      // add to top of note
      smartPrependPara(destNote, parasToText(selectedParagraphsToUse), 'text')
    } else if (headingToFind === '<<bottom of note>>') {
      // add to bottom of note
      smartAppendPara(destNote, parasToText(selectedParagraphsToUse), 'text')
    } else {
      addParagraphsToNote(destNote, selectedParagraphsToUse, headingToFind, config.whereToAddInSection, true) // true = allow preamble before heading
    }

    logInfo(pluginJson, `addIDAndAddToOtherNote(): synced ${lineCountStr} to '${displayTitle(destNote)}' under '${headingToFind}'`)

    // unhighlight the previous selection, for safety's sake, without moving the caret to the top of the note
    clearHighlightKeepingCursor(anchorPara.lineIndex, anchorOffset, savedCursor)
  }
  catch (error) {
    logError('Filer/addIDAndAddToOtherNote', error.message)
  }
}
