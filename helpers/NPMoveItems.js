// @flow
// -----------------------------------------------------------------
// Helpers for moving paragraphs around.
// -----------------------------------------------------------------

import { findScheduledDates, getAPIDateStrFromDisplayDateStr, getDisplayDateStrFromFilenameDateStr, getDateStringFromCalendarFilename } from '@helpers/dateTime'
import { clo, JSP, logDebug, logError, logInfo, logWarn, timer } from '@helpers/dev'
import { displayTitle } from '@helpers/general'
import { getHeadingHierarchyForThisPara } from '@helpers/headings'
import { allRegularNotesSortedByChanged, getNoteByFilename } from '@helpers/note'
import { coreAddRawContentToNoteHeading } from '@helpers/NPAddItems'
import { displayTitleWithRelDate } from '@helpers/NPdateTime'
import { chooseNoteV2, getNoteFromFilename } from '@helpers/NPnote'
import { getParaAndAllChildren } from '@helpers/parentsAndChildren'
import { addParagraphsToNote, asValidHeadingLevel, findEndOfActivePartOfNote, findHeading, findHeadingStartsWith, findStartOfActivePartOfNote, parasToText, smartAppendPara, smartCreateSectionsAndPara, smartPrependPara } from '@helpers/paragraph'
import { findParaFromRawContentAndFilename, insertParagraph, noteHasRawContent } from '@helpers/NPParagraph'
import { removeDateTagsAndToday } from '@helpers/stringTransforms'
import { parseTeamspaceFilename } from '@helpers/teamspace'
import { chooseHeadingV2, showMessageYesNo } from '@helpers/userInput'

// -----------------------------------------------------------------

/**
 * Destination already chosen in the Dashboard window.
 * CommandBar choosers do not appear while that window is in front, so the dialog lives in the WebView.
 */
export type TMoveToNoteDestination = {
  filename: string,
  heading: string,
  newNoteTitle: string,
  newHeading: string,
  removeScheduledDate: boolean,
}

/**
 * Turn a heading label from the note chooser into the token coreAddRawContentToNoteHeading expects.
 * Empty and "bottom of note" both append. "top of note" prepends. Markdown hashes are stripped.
 * @param {string} headingLabel
 * @returns {string}
 */
export function headingLabelToMoveTarget(headingLabel: string): string {
  const trimmed = String(headingLabel || '').trim()
  if (!trimmed || trimmed.includes('(bottom of note)')) return '<<bottom of note>>'
  if (trimmed.includes('(top of note)')) return '<<top of note>>'
  return trimmed.replace(/^#{1,5}\s*/, '').trimLeft()
}

/**
 * Move an item (given by its content and filename) and move to a note specified by the user.
 * Note: designed to be used by HTMLView plugins where proper Paragraphs aren't available.
 * @author @jgclark
 * 
 * @param {string} origFilename line is currently in
 * @param {string} paraRawContentIn content of line
 * @param {ParagraphType} type of item
 * @param {number?} newHeadingLevel for new Headings (default: 2)
 * @param {boolean?} addCalendarDate if the sending note is a calendar note, whether to add the >date to the line (default: false)
 * @param {?TMoveToNoteDestination} destination when the Dashboard dialog already chose the note and heading. Omit it to ask with CommandBar.
 * @returns {TParagraph} returns new paragraph the line was moved to
 */
export async function moveItemToRegularNote(
  origFilename: string,
  paraRawContentIn: string,
  itemType: ParagraphType,
  newHeadingLevel: number = 2,
  addCalendarDate: boolean = false,
  destination: ?TMoveToNoteDestination = null,
): Promise<?TParagraph> {
  try {
    logDebug('moveItemToRegularNote', `Starting with {${paraRawContentIn}} in ${origFilename}, itemType: ${itemType}`)

    // Parse the filename to extract the filename and teamspace ID, where relevant
    const { filename: parsedFilename } = parseTeamspaceFilename(origFilename)

    // find para in the given origFilename
    const possiblePara: TParagraph | boolean = findParaFromRawContentAndFilename(origFilename, paraRawContentIn)
    if (typeof possiblePara === 'boolean') {
      // No CommandBar dialog here. It was not awaited, so it stayed open while Dashboard started
      // the section refresh, and that refresh never finished (Yesterday/Today, 2026-12-12).
      logWarn('moveItemToRegularNote', `Cannot find paragraph {${paraRawContentIn}} in note '${origFilename}'. Likely cause: updated note since last Dashboard refresh.`)
      return null
    }
    // Store reference to original paragraph to avoid race condition
    const origPara: TParagraph = possiblePara

    // Ask user for destination regular note, unless the Dashboard dialog already chose one.
    // CommandBar.showOptions does not appear while the Dashboard window is in front.
    let destNote: ?TNote = null
    let headingToFind = ''
    if (destination) {
      const newTitle = String(destination.newNoteTitle || '').trim()
      if (newTitle) {
        const createdFilename = await DataStore.newNote(newTitle, '/')
        if (!createdFilename) {
          throw new Error(`Could not create note '${newTitle}'`)
        }
        destNote = getNoteByFilename(createdFilename)
      } else {
        destNote = getNoteByFilename(destination.filename)
      }
      if (!destNote) {
        throw new Error(`Can't get destination note '${newTitle || destination.filename}'`)
      }
      const newHeading = String(destination.newHeading || '').trim()
      if (newHeading) {
        const startPos = destNote.type === 'Calendar' ? 0 : findStartOfActivePartOfNote(destNote)
        destNote.insertHeading(newHeading, startPos, asValidHeadingLevel(newHeadingLevel))
        headingToFind = newHeading
      } else {
        headingToFind = headingLabelToMoveTarget(destination.heading || '')
      }
      logDebug('moveItemToRegularNote', `- Dashboard chose note '${displayTitle(destNote)}' under '${headingToFind}'`)
    } else {
      const typeToDisplayToUser = itemType === 'checklist' ? 'Checklist' : 'Task'
      destNote = await chooseNoteV2(`Choose Note to Move ${typeToDisplayToUser} to`, allRegularNotesSortedByChanged(), false, false, false, true)
      if (!destNote) {
        throw new Error(`- Can't get destination note from user. Stopping.`)
      }
      logDebug('moveItemToRegularNote', `- Moving to note '${displayTitle(destNote)}'`)
      headingToFind = await chooseHeadingV2(destNote, true, true, false)
    }
    if (!destNote) {
      throw new Error(`Can't get destination note`)
    }
    const origNote = getNoteByFilename(origFilename)
    if (!origNote) {
      logError('moveItemToRegularNote', `- Can't get original note for ${origFilename}`)
      return null
    }
    logDebug('moveItemToRegularNote', `- Moving from note '${displayTitle(origNote)}' to '${displayTitle(destNote)}' under heading: '${headingToFind}'`)

    // If there's a >date in the line, ask whether to remove it
    let paraRawContentToUse = paraRawContentIn
    const schedDates = findScheduledDates(paraRawContentIn)
    if (schedDates.length) {
      if (destination) {
        if (destination.removeScheduledDate) {
          paraRawContentToUse = removeDateTagsAndToday(paraRawContentIn, true)
        }
      } else {
        const message = (schedDates.length === 1)
          ? `Remove the scheduled date '${schedDates[0]}'?`
          : `Remove the scheduled dates [${schedDates.join(',')}]?`
        const removeDate = await showMessageYesNo(message, ['Yes', 'No'], `Move ${itemType}`, false)
        if (removeDate === 'Yes') {
          paraRawContentToUse = removeDateTagsAndToday(paraRawContentIn, true)
        }
      }
    }

    // If the sending note is a calendar note, and the user wants to add the >date to the line, then add it
    if (addCalendarDate && origNote.type === 'Calendar') {
      const dateStr = getDisplayDateStrFromFilenameDateStr(parsedFilename) // to handle teamspace notes as well as regular ones
      paraRawContentToUse += ` >${dateStr}`
      logDebug('moveItemToRegularNote', `- Added >date to line => {${paraRawContentToUse}}`)
    }

    // TODO: Add new setting + Logic to handle inserting section heading(s) more generally (ref tastapod)
    // TODO: Add new setting + logic to not add new section heading (ref #551)

    // Add text to the new location in destination note
    const newPara = coreAddRawContentToNoteHeading(destNote, headingToFind, paraRawContentToUse, newHeadingLevel, false)
    if (!newPara) {
      logError('moveItemToRegularNote', `- couldn't get newPara from coreAddRawContentToNoteHeading()`)
      return null
    }
    logDebug('moveItemToRegularNote', `- coreAddRawContentToNoteHeading() -> {${newPara.rawContent}} in filename ${newPara.note?.filename ?? '?'}`)

    // Get the destination note again from DataStore and refresh cache
    const noteAfterChanges: ?TNote = DataStore.noteByFilename(destNote.filename, destNote.type)
    if (noteAfterChanges) {
      DataStore.updateCache(noteAfterChanges, false)
    }

    // delete from existing location using stored paragraph reference
    if (origNote && origPara) {
      logDebug('moveItemToRegularNote', `- Removing 1 para from original note ${origFilename}`)
      origNote.removeParagraph(origPara)
      DataStore.updateCache(origNote, false)
    } else {
      logError('moveItemToRegularNote', `- couldn't remove para {${paraRawContentIn}} from original note ${origFilename} because note or paragraph couldn't be found`)
      return null
    }
    // Return the new paragraph
    return newPara
  } catch (error) {
    logError('moveItemToRegularNote', error.message)
    return null
  }
}

/**
 * Move a task or checklist from one calendar note to another.
 * It's designed to be used when the para itself is not available; the para will try to be identified from its filename and content, and it will throw an error if it fails.
 * It also moves indented child paragraphs of any type.
 * Location in note depends on 'heading' value:
 * - '<<top of note>>', then start of active part of Note
 * - '' (blank) or '<<bottom of note>>' the para will be *prepended* to the effective top of the destination note.
 * - otherwise will add after the matching heading, adding new heading if needed.
 * Note: is called by moveClickHandlers::doMoveFromCalToCal().
 * Note: Updated in Nov 2025 to work for Teamspace notes as well -- though only between the same 'space' or 'private' realm.
 * @author @jgclark
 * 
 * @param {string} fromFilename filename of the source calendar note (can be teamspace or regular)
 * @param {string} NPToDateStr to date (the usual NP calendar date strings, plus YYYYMMDD)
 * @param {string} paraRawContentIn raw content of the para to move
 * @param {string?} heading which will be created if necessary
 * @param {number?} newTaskSectionHeadingLevel heading level to use for new headings (optional, defaults to 2). If set to 0, then no new heading will be created if it doesn't already exist.
 * @returns {TNote | false} if succesful pass the new note, otherwise false
 */
export function moveItemBetweenCalendarNotes(
  fromFilename: string,
  NPToDateStr: string,
  paraRawContentIn: string,
  heading: string = '',
  newTaskSectionHeadingLevel: number = 2,
): TNote | false {
  try {
    // Parse the filename to extract the date string, handling teamspace notes
    const { filename: parsedFilename, teamspaceID, isTeamspace } = parseTeamspaceFilename(fromFilename)
    const NPFromDateStr = getDateStringFromCalendarFilename(parsedFilename)
    logDebug('moveItemBetweenCalendarNotes', `starting for ${NPFromDateStr} (from ${fromFilename}) to ${NPToDateStr} under heading '${heading}' for rawContent {${paraRawContentIn}}`)

    // Get origin calendar note to use
    const originNote: ?TNote = getNoteFromFilename(fromFilename)
    // Destination note will be in the same teamspace (or private space) as the origin note
    const destNote: ?TNote = isTeamspace
      ? DataStore.calendarNoteByDateString(getAPIDateStrFromDisplayDateStr(NPToDateStr), teamspaceID) ?? null
      : DataStore.calendarNoteByDateString(getAPIDateStrFromDisplayDateStr(NPToDateStr)) ?? null

    if (!originNote) {
      throw new Error(`- Can't get origin note for ${fromFilename}. Stopping.`)
    }
    if (!destNote) {
      throw new Error(`- Can't get destination note for ${NPToDateStr} ${isTeamspace ? `in teamspace ${String(teamspaceID)}` : ''}. Stopping.`)
    }
    // Validate that both notes are calendar notes
    if (originNote.type !== 'Calendar') {
      logError('moveItemBetweenCalendarNotes', `- Origin note '${displayTitle(originNote)}' is not a calendar note. Stopping.`)
      return false
    }
    if (destNote.type !== 'Calendar') {
      logError('moveItemBetweenCalendarNotes', `- Destination note '${displayTitle(destNote)}' is not a calendar note. Stopping.`)
      return false
    }
    // Validate teamspace consistency if moving between teamspace notes
    if (isTeamspace) {
      const destTeamspaceID = parseTeamspaceFilename(destNote.filename ?? '').teamspaceID
      if (destTeamspaceID !== teamspaceID) {
        logError('moveItemBetweenCalendarNotes', `- Cannot move between different teamspaces (${String(teamspaceID)} vs ${String(destTeamspaceID)}). Stopping.`)
        return false
      }
    }

    // find para in the originNote
    const matchedPara: TParagraph | boolean = findParaFromRawContentAndFilename(fromFilename, paraRawContentIn)
    if (typeof matchedPara === 'boolean') {
      // No CommandBar dialog here. It was not awaited, so it stayed open while Dashboard started
      // the section refresh, and that refresh never finished (Yesterday/Today, 2026-12-12).
      logWarn('moveItemBetweenCalendarNotes', `Cannot find paragraph {${paraRawContentIn}} in note '${NPFromDateStr}'. Likely cause: updated note since last Dashboard refresh. Stopping this operation.`)
      return false
    }

    // Now get the parent para and all its children (if any)
    const matchedParaAndChildren = getParaAndAllChildren(matchedPara)

    // Remove any scheduled date on the parent para's content
    const matchedParaRawContentWithoutDateTags = removeDateTagsAndToday(matchedPara.rawContent, true)
    clo(matchedParaRawContentWithoutDateTags, 'moveItems... matchedParaRawContentWithoutDateTags=')
    // Now make new content with the parent para's content without the date tags plus remaining child para text
    let newContent = parasToText(matchedParaAndChildren)
    clo(newContent, 'moveItems... newContent before replace=')
    // Escape special regex characters in the search string to ensure literal replacement
    const escapedRawContent = matchedPara.rawContent.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    newContent = newContent.replace(new RegExp(escapedRawContent), matchedParaRawContentWithoutDateTags)
    clo(newContent, 'moveItems... newContent after replace=')

    // Note how many copies of the parent line are in destNote already, so we can check later that it has been added
    const newParentLine = newContent.split('\n')[0].trim()
    const countParentLines = (note: TNote): number => note.paragraphs.filter((p) => p.rawContent.trim() === newParentLine).length
    const numCopiesBefore = countParentLines(destNote)

    // Add to destNote
    // Handle options for where to insert the new lines (see also NPScheduleItems::scheduleItem())
    if (heading === '<<top of note>>') {
      // Handle this special case
      logDebug('moveItemBetweenCalendarNotes', `- Adding line '${newContent}' to start of active part of note '${displayTitle(destNote)}' using smartPrependPara()`)
      smartPrependPara(destNote, newContent, 'text')
    }
    else if (heading === '' || heading === '<<bottom of note>>') {
      logDebug('moveItemBetweenCalendarNotes', `- Adding line '${newContent}' to start of active part of note '${displayTitle(destNote)}' using smartAppendPara()`)
      smartAppendPara(destNote, newContent, 'text')
    }
    else if (heading === '<<carry forward>>') {
      // Get preceding headings for matchedPara. (Blank ones are ignored, as they can't be matched in destNote.)
      const headingHierarchy = getHeadingHierarchyForThisPara(matchedPara)
        .reverse()
        .filter((h) => h.trim() !== '')
      logDebug('moveItemBetweenCalendarNotes', `- Calling smartCreateSectionsAndPara() for ${String(matchedParaAndChildren.length)} para(s) to '${displayTitle(destNote)}' with headingHierarchy: [${String(headingHierarchy)}]`)
      if (headingHierarchy.length > 0) {
        const firstHeadingPara = findHeading(originNote, headingHierarchy[0])
        const firstHeadingLevel = firstHeadingPara?.headingLevel ?? (newTaskSectionHeadingLevel || 2)
        // A level of 0 means only use headings that already exist
        smartCreateSectionsAndPara(destNote, newContent, 'text', headingHierarchy, firstHeadingLevel, false, newTaskSectionHeadingLevel !== 0)
      } else {
        logDebug('moveItemBetweenCalendarNotes', `- No heading hierarchy found. So will just add the line to the start of the note.`)
        smartPrependPara(destNote, newContent, 'text')
      }
    }
    else if (heading !== '' && newTaskSectionHeadingLevel === 0) {
      // If the heading exists, then use it, but don't create a new one if it doesn't exist
      logDebug('moveItemBetweenCalendarNotes', `- Heading ${heading} is wanted, but only if it already exists.`)
      const wantedHeadingPara = findHeading(destNote, heading)
      if (wantedHeadingPara) {
        logDebug('moveItemBetweenCalendarNotes', `- Adding line '${newContent}' under heading ${heading} using addParagraphBelowHeadingTitle()`)
        destNote.addParagraphBelowHeadingTitle(newContent, 'text', wantedHeadingPara.content, true, true)
      } else {
        logDebug('moveItemBetweenCalendarNotes', `- Heading '${heading}' doesn't exist in note '${displayTitle(destNote)}'. Will add line to start of note using smartPrependPara() instead.`)
        smartPrependPara(destNote, newContent, 'text')
      }
    }
    else {
      logDebug('moveItemBetweenCalendarNotes', `- Adding ${matchedParaAndChildren.length} lines under heading '${heading}' in '${displayTitle(destNote)}'`)
      // Note: this doesn't allow setting heading level ...
      // destNote.addParagraphBelowHeadingTitle(paraRawContent, itemType, heading, false, true)
      // so need to do it manually
      const matchedHeading = findHeadingStartsWith(destNote, heading)
      logDebug(
        'moveItemBetweenCalendarNotes',
        `Adding line "${newContent}" to '${displayTitleWithRelDate(destNote)}' below matchedHeading '${matchedHeading}' (heading was '${heading}')`,
      )

      if (matchedHeading !== '') {
        // Heading does exist in note already
        destNote.addParagraphBelowHeadingTitle(
          newContent,
          'text',
          matchedHeading,
          false, // NB: since 0.12 treated as position for all notes, not just inbox
          true, // create heading if needed (possible if supplied via headingArg)
        )
      } else {
        const headingLevel = newTaskSectionHeadingLevel
        const headingMarkers = '#'.repeat(headingLevel)
        const headingToUse = `${headingMarkers} ${heading}`
        const insertionIndex = findStartOfActivePartOfNote(destNote)

        logDebug('moveItemBetweenCalendarNotes', `- adding new heading '${headingToUse}' at line index ${insertionIndex} at start`)
        destNote.insertParagraph(headingToUse, insertionIndex, 'text') // can't use 'title' type as it doesn't allow headingLevel to be set
        logDebug('moveItemBetweenCalendarNotes', `- then adding text after it`)
        destNote.insertParagraph(newContent, insertionIndex + 1, 'text')
      }
    }

    // Only remove from originNote if the item has definitely been added, as otherwise it would be lost
    if (countParentLines(destNote) <= numCopiesBefore) {
      const refreshedDestNote = DataStore.updateCache(destNote, false)
      if (!refreshedDestNote || countParentLines(refreshedDestNote) <= numCopiesBefore) {
        logError('moveItemBetweenCalendarNotes', `- Couldn't find {${newParentLine}} in '${displayTitle(destNote)}' after adding it, so leaving the original in '${displayTitle(originNote)}'`)
        return false
      }
    }
    logDebug('moveItemBetweenCalendarNotes', `- Removing line(s) from '${displayTitle(originNote)}'`)
    originNote.removeParagraphs(matchedParaAndChildren)

    // Ask for cache refresh for these notes
    DataStore.updateCache(originNote, false)
    DataStore.updateCache(destNote, false)

    return destNote
  } catch (err) {
    logError('moveItemBetweenCalendarNotes', `${err.name}: ${err.message} moving {${paraRawContentIn}} from ${fromFilename} to ${NPToDateStr}`)
    return false
  }
}

/**
 * Move the tasks to the specified note
 * @param {TParagraph} para - the paragraph to move
 * @param {TNote} destinationNote - the note to move to
 * @returns {boolean} whether it worked or not
 * @author @dwertheimer based on @jgclark code lifted from fileItems.js
 * Note: Originally, if you were using Editor.* commands, this would not delete the original paragraph (need to use Editor.note.* or note.*)
 * Hoping that adding DataStore.updateCache() will fix that
 * TODO: add user preference for where to move tasks in note - see @jgclark's code fileItems.js
 */
export function moveParagraphToNote(para: TParagraph, destinationNote: TNote): boolean {
  // for now, insert at the top of the note
  if (!para || !para.note || !destinationNote) return false
  const oldNote = para.note
  insertParagraph(destinationNote, para.rawContent)
  // Double-check that the paragraph has been inserted before deleting the original
  // Use rawContent instead of content for more reliable matching
  if (noteHasRawContent(destinationNote, para.rawContent)) {
    para?.note?.removeParagraph(para) // this may not work if you are using Editor.* commands rather than Editor.note.* commands
    DataStore.updateCache(oldNote) // try to force Editor and Editor.note to be in sync after the move
    return true
  } else {
    logDebug(
      'moveParagraphToNote',
      `Could not find {${para.rawContent}} in ${destinationNote.title || 'no title'} so could not move it to ${destinationNote.title || 'no title'}`,
    )
  }
  return false
}

/**
 * Move a given paragraph (and any following indented paragraphs) to a different note.
 * Note: simplified version of 'moveParas()' in NPParagraph.
 * Note: originally in helpers/blocks.js, not used anywhere yet.
 * @param {TParagraph} para
 * @param {string} destFilename
 * @param {NoteType} destNoteType
 * @param {string} destHeading to move under
 * @author @jgclark
 */
export function moveGivenParaAndBlock(para: TParagraph, destFilename: string, destNoteType: NoteType, destHeading: string): void {
  try {
    if (!destFilename) {
      throw new Error('Invalid destination filename given.')
    }
    if (!para) {
      throw new Error('Invalid paragraph filename given.')
    }

    const originNote = para.note
    if (!originNote) {
      throw new Error(`From note can't be found. Stopping.`)
    }

    // get children paras (as well as the original)
    const parasInBlock = getParaAndAllChildren(para)
    logDebug('moveGivenParaAndBlock', `moveParas: move block of ${parasInBlock.length} paras`)

    // Add text to the new location in destination note
    const destNote = DataStore.noteByFilename(destFilename, destNoteType)
    if (!destNote) {
      throw new Error(`Destination note can't be found from filename '${destFilename}'`)
    }
    logDebug('moveGivenParaAndBlock', `- Moving to note '${displayTitle(destNote)}' under heading: '${destHeading}'`)
    addParagraphsToNote(destNote, parasInBlock, destHeading, 'start', true) // true = allow preamble before heading

    // delete from existing location
    logDebug('moveGivenParaAndBlock', `- Removing ${parasInBlock.length} paras from original note`)
    originNote.removeParagraphs(parasInBlock)
  }
  catch (error) {
    logError('moveGivenParaAndBlock', `moveParas(): ${error.message}`)
  }
}
