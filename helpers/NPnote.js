// @flow
//-------------------------------------------------------------------------------
// Note-level Functions that require NP API calls
//-------------------------------------------------------------------------------

// import moment from 'moment/min/moment-with-locales'
import moment from 'moment/min/moment-with-locales'
import * as dt from '@helpers/dateTime'
import { clo, JSP, logDebug, logError, logInfo, logTimer, logWarn, timer } from '@helpers/dev'
import { getFolderDisplayName, getFolderFromFilename, getRegularNotesInFolder } from '@helpers/folders'
import { displayTitle, isValidUUID } from '@helpers/general'
import { calendarNotesSortedByChanged, noteType } from '@helpers/note'
import { getRelativeDates, type RelativeDate } from '@helpers/NPDateStrings'
import { displayTitleWithRelDate, getDateStrFromRelativeDateString } from '@helpers/NPdateTime'
import { FILE_EXTENSIONS_GROUP } from '@helpers/NPFileExtensions'
import { endOfFrontmatterLineIndex, ensureFrontmatter, getFrontmatterAttributes, getFrontmatterAttribute } from '@helpers/NPFrontMatter'
import { getBlockUnderHeading } from '@helpers/NPParagraph'
import { usersVersionHas } from '@helpers/NPVersions'
import { findStartOfActivePartOfNote, findEndOfActivePartOfNote } from '@helpers/paragraph'
import { formRegExForUsersOpenTasks } from '@helpers/regex'
import { caseInsensitiveArrayIncludes, caseInsensitiveSubstringMatch, getCorrectedHashtagsFromNote, getCorrectedMentionsFromNote } from '@helpers/search'
import { getNoteChooserTemplateTokenForDisplay } from '@helpers/noteChooserFilenameResolve'
import { parseTeamspaceFilename } from '@helpers/teamspace'
import { isOpen, isClosed, isDone, isScheduled } from '@helpers/utils'

//-------------------------------- Types --------------------------------------

type TFolderIcon = {
  firstLevelFolder: string,
  icon: string,
  color: string,
  alpha?: number,
  darkAlpha?: number,
}

// NoteOption type for React components (shared with np.Shared)
export type NoteOption = {
  title: string,
  filename: string,
  type?: string, // 'Notes' or 'Calendar'
  frontmatterAttributes?: { [key: string]: any },
  isTeamspaceNote?: boolean,
  teamspaceID?: ?string,
  teamspaceTitle?: ?string,
  changedDate?: ?number,
}

//------------------------------ Constants ------------------------------------

const pluginJson = 'NPnote.js'

export const TEAMSPACE_ICON_COLOR = 'green-700'

// Define icons to use in decorated CommandBar options
export const defaultNoteIconDetails = { icon: 'file-lines', color: 'gray-500', alpha: 0.7, darkAlpha: 0.7 }
export const noteIconsToUse: Array<TFolderIcon> = [
  { firstLevelFolder: '<DAY>', icon: 'calendar-star', color: 'gray-500', alpha: 0.7, darkAlpha: 0.7 },
  { firstLevelFolder: '<WEEK>', icon: 'calendar-week', color: 'gray-500', alpha: 0.7, darkAlpha: 0.7 },
  { firstLevelFolder: '<MONTH>', icon: 'calendar-range', color: 'gray-500', alpha: 0.7, darkAlpha: 0.7 },
  { firstLevelFolder: '<QUARTER>', icon: 'calendar-days', color: 'gray-500', alpha: 0.7, darkAlpha: 0.7 },
  { firstLevelFolder: '<YEAR>', icon: 'calendar-days', color: 'gray-500', alpha: 0.7, darkAlpha: 0.7 },
  { firstLevelFolder: '@Archive', icon: 'box-archive', color: 'gray-500', alpha: 0.7, darkAlpha: 0.7 },
  { firstLevelFolder: '@Templates', icon: 'clipboard', color: 'gray-500', alpha: 0.7, darkAlpha: 0.7 },
  { firstLevelFolder: '@Trash', icon: 'trash-can', color: 'gray-500', alpha: 0.7, darkAlpha: 0.7 },
]

//-----------------------------------------------------------------------------
// Functions

/**
 * Make a placeholder entry for chooseNoteV2()'s note list, standing in for a note that doesn't exist yet
 * (a future calendar date, or the '[New note]' option). Its only job is to keep the indexes of the note list
 * and the CommandBar options list matching.
 * Note: this deliberately holds only the fields the list needs, so it can never satisfy the full TNote interface.
 * A calendar stub is not returned to the caller. chooseNoteV2() opens or creates the real calendar note.
 * @param {string} title
 * @param {NoteType} type
 * @param {Date?} changedDate
 * @returns {TNote} partial note stub
 */
function makeNoteListPlaceholder(title: string, type: NoteType, changedDate?: Date): TNote {
  const stub = changedDate ? { title, type, changedDate } : { title, type }
  // $FlowFixMe[incompatible-type] deliberate partial stub, as described above: there is no real type for it
  return stub
}

/**
 * Choose a particular note from a list of notes shown to the user, with a number of display options.
 * The 'regularNotes' parameter allows both a subset of notes to be used, and to allow the generation of the list (which can take appreciable time) to happen at a less noticeable time.
 * Note: no try-catch, so that failure can stop processing.
 * Note: This used to live in helpers/userInput.js, but was moved here to avoid a circular dependency.
 * @author @jgclark, heavily extending earlier function by @dwertheimer
 *
 * @param {string?} promptText - text to display in the CommandBar
 * @param {Array<TNote>?} regularNotes - a list of regular notes to choose from. If not provided, all regular notes will be used.
 * @param {boolean?} includeCalendarNotes - include calendar notes in the list
 * @param {boolean?} includeFutureCalendarNotes - include future calendar notes in the list
 * @param {boolean?} currentNoteFirst - add currently open note to the front of the list
 * @param {boolean?} allowNewRegularNoteCreation - add option for user to create new note to return instead of choosing existing note
 * @returns {?TNote} note
 */
export async function chooseNoteV2(
  promptText: string = 'Choose a note',
  regularNotes: $ReadOnlyArray<TNote> = DataStore.projectNotes,
  includeCalendarNotes?: boolean = true,
  includeFutureCalendarNotes?: boolean = false,
  currentNoteFirst?: boolean = false,
  allowNewRegularNoteCreation?: boolean = true,
): Promise<?TNote> {
  logDebug('chooseNoteV2', `starting with includeCalendarNotes: ${String(includeCalendarNotes)} and includeFutureCalendarNotes: ${String(includeFutureCalendarNotes)}`)
  let noteList: Array<TNote> = [...regularNotes]
  if (includeCalendarNotes) {
    noteList = noteList.concat(calendarNotesSortedByChanged())
  }
  const sortedNoteList = noteList.sort((first, second) => Number(second.changedDate) - Number(first.changedDate)) // most recent first

  // Form the options to give to the CommandBar
  // Note: We will set up the more advanced options for the `CommandBar.showOptions` call, but downgrade them if we're not running v3.18+
  /**
   * type TCommandBarOptionObject = {
   * text: string,
   * icon?: string,
   * shortDescription?: string,
   * color?: string,
   * shortcutColor?: string,
   * alpha?: number,
   * darkAlpha?: number,
   * }
   */

  // Start with titles of regular notes
  const opts: Array<TCommandBarOptionObject> = sortedNoteList.map((note) => getNoteDecoration(note))

  // If wanted, add future calendar notes to the list, where not already present
  if (includeFutureCalendarNotes) {
    const weekAgoMom = moment().subtract(7, 'days')
    const weekAgoDate = weekAgoMom.toDate()
    const relativeDates: Array<RelativeDate> = await getRelativeDates(true) // use ISO daily dates (e.g. '2025-01-01') instead of NP filename-style dates (e.g. '20250101')
    for (const rd of relativeDates) {
      const matchingNote = sortedNoteList.find((note) => note.title === rd.dateStr)
      if (!matchingNote) {
        // Make a temporary partial note for this date
        // TODO: get the changedDate applied to the earlier sort
        sortedNoteList.push(makeNoteListPlaceholder(rd.dateStr, 'Calendar', weekAgoDate))
        opts.push({
          text: `${rd.dateStr}\t(${rd.relName})`,
          icon: 'calendar-plus',
          color: 'orange-500',
          shortDescription: 'Add new',
          alpha: 0.5,
          darkAlpha: 0.5,
        })
      }
    }
  }

  // Now set up other options for showOptions
  const { note } = Editor
  if (allowNewRegularNoteCreation) {
    opts.unshift({
      text: '[New note]',
      icon: 'plus',
      color: 'orange-500',
      shortDescription: 'Add new',
      shortcutColor: 'orange-500',
      alpha: 0.6,
      darkAlpha: 0.6,
    })
    sortedNoteList.unshift(makeNoteListPlaceholder('[New note]', 'Notes')) // just keep the indexes matching
  }
  if (currentNoteFirst && note) {
    sortedNoteList.unshift(note)
    opts.unshift({
      text: `[Current note: "${displayTitleWithRelDate(Editor)}"]`,
      icon: 'calendar-day',
      color: 'gray-500',
      shortDescription: '',
      alpha: 0.6,
      darkAlpha: 0.6,
    })
  }

  // Now show the options to the user
  let noteToReturn = null
  let selectedNote: ?TNote
  let selectedText: string
  if (usersVersionHas('decoratedCommandBar')) {
    // logDebug('chooseNoteV2', `Using 3.18.0's advanced options for CommandBar.showOptions call`)
    // use the more advanced options to the `CommandBar.showOptions` call
    const { index } = await CommandBar.showOptions(opts, promptText)
    selectedNote = sortedNoteList[index]
    selectedText = opts[index].text
  } else {
    // use the basic options for the `CommandBar.showOptions` call. Get this by producing a simple array from the main options array.
    // logDebug('chooseNoteV2', `Using pre-3.18.0's basic options for CommandBar.showOptions call`)
    const simpleOpts = opts.map((opt) => opt.text)
    const { index } = await CommandBar.showOptions(simpleOpts, promptText)
    selectedNote = sortedNoteList[index]
    selectedText = simpleOpts[index]
  }
  if (selectedText.includes('[New note]')) {
    // Handle "[New note]" option - create a new regular note
    // Prompt user for note title
    const noteTitle = await CommandBar.showInput('Enter title for new note:', 'New note')
    if (noteTitle && noteTitle !== '') {
      const newNoteFilename = await DataStore.newNote(noteTitle, '/')
      if (newNoteFilename) {
        noteToReturn = await DataStore.noteByFilename(newNoteFilename, 'Notes')
      }
    }
  } else if (selectedNote && selectedNote.type === 'Calendar' && !selectedNote.filename) {
    // Future calendar rows are list stubs (title + type only). Open or create the real note before returning.
    const dateStr = selectedNote.title || ''
    logDebug('chooseNoteV2', `Chosen calendar date '${dateStr}' has no note yet. Opening or creating it.`)
    noteToReturn = getOrMakeCalendarNote(dateStr)
  } else {
    noteToReturn = selectedNote
  }

  // logDebug('chooseNoteV2', `-> ${noteToReturn ? noteToReturn.filename : '(none)'}`)
  return noteToReturn
}

/**
 * Get decoration details for a note (icon, color, shortDescription)
 * Shared helper that works with both TNote and NoteOption types
 * This mirrors the logic from chooseNoteV2 for consistent decoration across native and React components
 * @param {TNote | NoteOption} note - The note to get decoration for (can be TNote or NoteOption)
 * @returns {{ icon: string, color: string, shortDescription: ?string }} Decoration object with icon, color, shortDescription
 */
export function getNoteDecorationForReact(note: TNote | NoteOption): { icon: string, color: string, shortDescription: ?string } {
  // Show titles with relative dates, but without path
  const possTeamspaceDetails = parseTeamspaceFilename(note.filename)

  // Work out which icon to use for this note
  const FMAttributes = note.frontmatterAttributes || {}
  const userSetIcon = FMAttributes['icon']
  const userSetIconColor = FMAttributes['icon-color'] // Note: this is a tailwind color name, not a hex code
  // Note: Teamspace notes are currently (v3.18) only regular or calendar notes, not @Templates, @Archive or @Trash.

  // Determine note type for icon - use same logic as chooseNoteV2
  let noteTypeForIcon = getFolderFromFilename(note.filename).split('/')[0]
  if (note.type === 'Calendar') {
    // dateTime helpers match YYYYMMDD etc. with the vault's supported extensions; also allow ISO daily filenames, should they erronesouly exist now, or are allowed in future.
    const basename = note.filename.split('/').pop() || ''
    const calendarNoteForTypeCheck: CoreNoteFields = (note: any)
    noteTypeForIcon = dt.isDailyNote(calendarNoteForTypeCheck) || dt.isIsoDaily(basename) ? '<DAY>' : dt.isWeeklyNote(calendarNoteForTypeCheck) ? '<WEEK>' : dt.isMonthlyNote(calendarNoteForTypeCheck) ? '<MONTH>' : dt.isQuarterlyNote(calendarNoteForTypeCheck) ? '<QUARTER>' : '<YEAR>'
  }
  const folderIconDetails = noteIconsToUse.find((details) => details.firstLevelFolder === noteTypeForIcon) ?? defaultNoteIconDetails

  // Determine color - use same logic as chooseNoteV2
  const isTeamspace = possTeamspaceDetails.isTeamspace || note.isTeamspaceNote === true
  const color = isTeamspace ? TEAMSPACE_ICON_COLOR : userSetIconColor ? userSetIconColor : folderIconDetails.color

  // Short description - use same logic as chooseNoteV2, plus NoteChooser relative codes (`<today>`, etc.)
  let shortDescription: ?string = null
  if (note.type === 'Notes') {
    // For Notes, show folder display name (same as chooseNoteV2)
    shortDescription = getFolderDisplayName(getFolderFromFilename(note.filename) ?? '')
  } else {
    const relToken = getNoteChooserTemplateTokenForDisplay((note: any))
    if (relToken) {
      shortDescription = relToken
    } else if (isTeamspace && 'teamspaceTitle' in note && note.teamspaceTitle) {
      // For teamspace notes without a matching relative token, show teamspace title
      shortDescription = note.teamspaceTitle
    }
  }

  return {
    icon: userSetIcon ? userSetIcon : folderIconDetails.icon,
    color,
    shortDescription,
  }
}

/**
 * Get decoration details for a note (icon, color, text, shortDescription)
 * This is extracted from chooseNoteV2 to be reusable in React components
 * @param {TNote} note - The note to get decoration for
 * @returns {TCommandBarOptionObject} Decoration object with icon, color, text, shortDescription, alpha, darkAlpha
 */
export function getNoteDecoration(note: TNote): TCommandBarOptionObject {
  // Show titles with relative dates, but without path
  const possTeamspaceDetails = parseTeamspaceFilename(note.filename)

  // Work out which icon to use for this note
  const FMAttributes = note.frontmatterAttributes
  const userSetIcon = FMAttributes && FMAttributes['icon']
  const userSetIconColor = FMAttributes && FMAttributes['icon-color'] // Note: this is a tailwind color name, not a hex code
  // Note: Teamspace notes are currently (v3.18) only regular or calendar notes, not @Templates, @Archive or @Trash.

  let noteTypeForIcon = getFolderFromFilename(note.filename).split('/')[0]
  if (note.type === 'Calendar') {
    noteTypeForIcon = dt.isDailyNote(note) ? '<DAY>' : dt.isWeeklyNote(note) ? '<WEEK>' : dt.isMonthlyNote(note) ? '<MONTH>' : dt.isQuarterlyNote(note) ? '<QUARTER>' : '<YEAR>'
  }
  const folderIconDetails = noteIconsToUse.find((details) => details.firstLevelFolder === noteTypeForIcon) ?? defaultNoteIconDetails
  return {
    text: displayTitleWithRelDate(note, true, false),
    icon: userSetIcon ? userSetIcon : folderIconDetails.icon,
    // Note: icon-color isn't used by NP in CommandBar. If we want to stick to that approach then here's the line:
    // color: possTeamspaceDetails.isTeamspace ? TEAMSPACE_ICON_COLOR : folderIconDetails.color,
    color: possTeamspaceDetails.isTeamspace ? TEAMSPACE_ICON_COLOR : userSetIconColor ? userSetIconColor : folderIconDetails.color,
    shortDescription: note.type === 'Notes' ? getFolderDisplayName(getFolderFromFilename(note.filename) ?? '') : '',
    alpha: folderIconDetails.alpha ?? 0.7,
    darkAlpha: folderIconDetails.darkAlpha ?? 0.7,
  }
}

//-------------------------------------------------------------------------------

/**
 * Print summary of note details to log.
 * @author @eduardmet
 * @param {?TNote} noteIn
 * @param {boolean?} alsoShowParagraphs? (default: false)
 */
// eslint-disable-next-line require-await
export async function printNote(noteIn: ?TNote, alsoShowParagraphs: boolean = false): Promise<void> {
  try {
    const note = noteIn == null ? Editor.note : noteIn
    if (!note) {
      logWarn('NPnote/printNote', `No valid note found. Stopping.`)
      return
    }
    const usingEditor = noteIn == null || note.filename === Editor.filename

    console.log(`# '${displayTitle(note)}'${usingEditor ? ' (from Editor)' : ''}:`)
    console.log(`- type ${note.type}`)
    // If it's a Teamspace note, show some details
    if (note.isTeamspaceNote) {
      // Note: `.isTeamspaceNote` is a plain boolean, not a type guard, so these stay ?string as far as Flow is concerned.
      console.log(`- 🧑‍🤝‍🧑 teamspace: ${note.teamspaceTitle ?? '?'} (id ${note.teamspaceID ?? '?'})\n- filename ${note.filename}`)
      console.log(`- resolvedFilename: ${note.resolvedFilename}`)
    } else {
      console.log(`- Private note\n- filename ${note.filename}`)
    }

    if (note.type === 'Notes') {
      const startOfActive = findStartOfActivePartOfNote(note)
      const endOfActive = findEndOfActivePartOfNote(note)
      console.log(`- # paragraphs: ${note.paragraphs.length} (Active part: ${String(startOfActive)}-${String(endOfActive)}) according to NOTE`)
      if (usingEditor) {
        const startOfActive = findStartOfActivePartOfNote(Editor)
        const endOfActive = findEndOfActivePartOfNote(Editor)
        console.log(`- # paragraphs: ${Editor.paragraphs.length} (Active part: ${String(startOfActive)}-${String(endOfActive)}) according to EDITOR`)
      }
    } else {
      // Calendar note
      console.log(dt.getDateStringFromCalendarFilename(note.filename))
      console.log(`- # paragraphs: ${note.paragraphs.length}`)
    }
    console.log(`- created: ${String(note.createdDate) ?? '(not set!)'}`)
    console.log(`- changed: ${String(note.changedDate) ?? '(not set!'}`)
    console.log(`- hashtags: ${note.hashtags?.join(', ') ?? '-'}`)
    console.log(`- corrected hashtags: ${getCorrectedHashtagsFromNote(note)?.join(', ') ?? '-'}`)
    console.log(`- mentions: ${note.mentions?.join(', ') ?? '-'}`)
    console.log(`- corrected mentions: ${getCorrectedMentionsFromNote(note)?.join(', ') ?? '-'}`)

    if (note.paragraphs.length > 0) {
      const open = note.paragraphs.filter((p) => isOpen(p)).length
      const done = note.paragraphs.filter((p) => isDone(p)).length
      const closed = note.paragraphs.filter((p) => isClosed(p)).length
      const scheduled = note.paragraphs.filter((p) => isScheduled(p)).length
      console.log(`- open: ${String(open)}\n- done: ${String(done)}\n- closed: ${String(closed)}\n- scheduled: ${String(scheduled)}`)
      if (alsoShowParagraphs) {
        console.log(`Paragraphs:`)
        note.paragraphs.map((p) => {
          const referencedParas = DataStore.referencedBlocks(p)
          console.log(`- ${p.lineIndex}: [${p.type} indents:${p.indents}]: ${p.rawContent}${referencedParas.length >= 1 ? ` 🆔 has ${referencedParas.length} sync copies` : ''}`)
        })
      }
    }

    // Get frontmatter details
    const FMAttribs = getFrontmatterAttributes(note)
    console.log(`- ${String(Object.keys(FMAttribs).length)} frontmatter keys:     ${Object.keys(FMAttribs).join('\n    ')}`)

    // If using the Editor, now show the selection and selected paragraphs
    if (usingEditor) {
      console.log(`Selection: start: ${String(Editor.selection?.start)}, end: ${String(Editor.selection?.end)} {${Editor.selectedText ?? '-'}}`)
      console.log(`Rendered Selection: start: ${String(Editor.renderedSelection?.start)}, end: ${String(Editor.renderedSelection?.end)}`)
      console.log(`${Editor.selectedParagraphs.length} Selected paragraph(s):\n${String(Editor.selectedParagraphs.map((p) => `- ${p.lineIndex}: ${p.content}`).join('\n'))}`)
      // NOTE: getSelectedParagraphsWithCorrectLineIndex() function is not yet implemented in NPParagraph.js
      // const correctedSelectedParagraphs = getSelectedParagraphsWithCorrectLineIndex()
      // console.log(`${correctedSelectedParagraphs.length} Corrected selected paragraph(s) with lineIndex taking into account frontmatter lines:\n${String(correctedSelectedParagraphs.map((p) => `- ${p.lineIndex}: ${p.content}`).join('\n'))}`)
    }

    // Now show .backlinks
    if (note.backlinks?.length > 0) {
      console.log(`Backlinks:`)
      console.log(`- ${String(note.backlinks.length)} backlinked note(s)`)
      const flatBacklinkParas = getFlatListOfBacklinks(note) ?? [] // Note: this requires DataStore
      console.log(`- ${String(flatBacklinkParas.length)} backlink paras:`)
      for (let i = 0; i < flatBacklinkParas.length; i++) {
        const p = flatBacklinkParas[i]
        console.log(`  - ${p.note?.filename ?? '?'}:${p.lineIndex} [${p.type}, ${p.indents}]: ${p.content}`)
      }
    }

    if (note.isTeamspaceNote) {
      try {
        const p0 = note.paragraphs[0]
        console.log(`\nExtra Teamspace tests using p[0] {${p0.content}}:`)
        console.log(`- p0.note.type: ${String(p0.note?.type)}`)
        console.log(`- p0.note.isTeamspaceNote: ${String(p0.note?.isTeamspaceNote)}`)
        console.log(`- p0.note.teamspaceTitle: ${String(p0.note?.teamspaceTitle)}`)
        console.log(`- p0.note.teamspaceID: ${String(p0.note?.teamspaceID)}`)
        console.log(`- p0.note.filename: ${String(p0.note?.filename)}`)
        console.log(`- p0.note.resolvedFilename: ${String(p0.note?.resolvedFilename)}`)
      } catch (e) {
        logError('NPnote/printNote', `Teamspace Error: ${e.message}`)
      }
    }
  } catch (e) {
    logError('NPnote/printNote', `Error printing note: ${e.message}`)
  }
}

/**
 * Get the teamspace details from a note.
 * Note: requires NotePlan v3.17 or later.
 * @author @jgclark
 * @param {TNote} note
 * @returns {TTeamspace | null} teamspace details, or null if not a teamspace note or if NotePlan build version is too old
 */
export function getTeamspaceDetailsFromNote(note: TNote): TTeamspace | null {
  try {
    if (!usersVersionHas('teamspaceNotes')) {
      logWarn('NPnote/getTeamspaceDetailsFromNote', `NotePlan version ${NotePlan.environment.version} does not support teamspace notes. Returning null.`)
      return null
    }
    if (note.isTeamspaceNote) {
      const teamspaceId = note.filename.split('/')[1]
      const resolvedFilename = note.resolvedFilename
      const teamspaceTitle = resolvedFilename.split('/')[0]
      if (!teamspaceId || !teamspaceId.length || !isValidUUID(teamspaceId)) {
        throw new Error(`Note ${note.filename} is a teamspace note but cannot get valid ID for it`)
      }
      if (!teamspaceTitle || !teamspaceTitle.length) {
        throw new Error(`Note ${note.filename} is a teamspace note but cannot get title for it`)
      }
      // logDebug('NPnote/getTeamspaceIDFromNote', `Note ${note.filename} is a teamspace note with ID ${teamspaceId}`)
      return { id: teamspaceId, title: teamspaceTitle }
    }
    logWarn('NPnote/getTeamspaceIDFromNote', `Note ${note.filename} is not a teamspace note`)
    return null
  } catch (err) {
    logError('NPnote/getTeamspaceIDFromNote', `${err.name}: ${err.message}`)
    return null
  }
}

/**
 * Get a note from its full filename, coping with Teamspace notes.
 * @author @jgclark for 3.17 for Teamspace notes
 * Note: I asked Eduard in early 2025 to give a better interface for this in the light of Teamspace notes, but he hasn't done it yet. So in late 2025 I'm extending it myself.
 * Note: There is a local copy of this function in helpers/NPParagraph.js to avoid a circular dependency
 * @param {string} filename
 * @returns {TNote?} note if found, or null
 */
export function getNoteFromFilename(filenameIn: string): TNote | null {
  try {
    let foundNote: TNote | null = null
    // eslint-disable-next-line no-unused-vars
    const { filename, filepath, isTeamspace, teamspaceID } = parseTeamspaceFilename(filenameIn)
    // logDebug('NPnote/getNoteFromFilename', `- filenameIn: ${filenameIn} / filename: ${filename} / isTeamspace: ${String(isTeamspace)} /  teamspaceID: ${String(teamspaceID)}`)
    if (isTeamspace) {
      if (!teamspaceID) {
        throw new Error(`Note ${filenameIn} is a teamspace note but cannot get valid ID for it.`)
      }
      // The API isn't ideal, so we have to do it this way ...
      // So we have to do it this way ...
      foundNote = DataStore.noteByFilename(filenameIn, 'Notes', teamspaceID) ?? DataStore.noteByFilename(filenameIn, 'Calendar', teamspaceID) ?? null
      if (foundNote != null) {
        // logDebug('NPnote/getNoteFromFilename', `Found teamspace note '${displayTitle(foundNote)}' from ${filenameIn}`)
      } else {
        throw new Error(`No teamspace note found for ${filenameIn}`)
      }
    } else {
      // Check for private notes
      foundNote = DataStore.projectNoteByFilename(filenameIn) ?? null
      if (!foundNote) {
        // Check for calendar notes
        const isPossibleCalendarFilename = dt.isValidCalendarNoteFilename(filenameIn)
        if (isPossibleCalendarFilename) {
          const dateString = dt.getDateStringFromCalendarFilename(filenameIn)
          foundNote = DataStore.calendarNoteByDateString(dateString) ?? null
        }
      }
      if (foundNote) {
        // logDebug('NPnote/getNoteFromFilename', `Found note '${displayTitle(foundNote)}' from ${filenameIn}`)
      } else {
        logWarn('NPnote/getNoteFromFilename', `No note found for ${filenameIn}`)
      }
    }
    return foundNote
  } catch (err) {
    logError('NPnote/getNoteFromFilename', `${err.name}: ${err.message}`)
    return null
  }
}

/**
 * Get a note from (in order):
 * - a filename (if the string ends with DataStore.defaultFileExtension, e.g. 'Note.md' or 'folder/Note.md')
 * - its title (for a project note)
 * - its relative date description ('today', 'yesterday', 'tomorrow', 'this week', 'last week', 'next week')
 * - an ISO date (i.e. YYYY-MM-DD)
 * - for date intervals '{[+-]N[dwmqy]}' calculate the date string relative to today
 * - for calendar notes, from it's NP date string (e.g. YYYYMMDD, YYYY-Wnn etc.)
 * @param {string} noteIdentifier: filename (with extension), project note title, or date interval (e.g.'-1d'), or NotePlan's (internal) calendar date string
 * @returns {TNote?} note if found, or null
 */
export function getNoteFromIdentifier(noteIdentifierIn: string): TNote | null {
  try {
    logDebug('NPnote/getNoteFromIdentifier', `-> getting note from identifier: ${noteIdentifierIn}`)
    let thisFilename = ''
    // If identifier looks like a filename (ends with default extension), try to resolve by filename first
    if (noteIdentifierIn.endsWith(DataStore.defaultFileExtension)) {
      const noteByFilename = DataStore.noteByFilename(noteIdentifierIn, 'Notes')
      if (noteByFilename) {
        logDebug('NPnote/getNoteFromIdentifier', `-> found note by filename '${noteIdentifierIn}'`)
        return noteByFilename
      }
    }
    // TODO: Ideally move this to a function, for i18n. Moment library doesn't quite cover all of this. Could Chrono library help?
    const noteIdentifier =
      noteIdentifierIn === 'today'
        ? '{0d}'
        : noteIdentifierIn === 'yesterday'
        ? '{-1d}'
        : noteIdentifierIn === 'tomorrow'
        ? '{+1d}'
        : noteIdentifierIn === 'this week'
        ? '{0w}'
        : noteIdentifierIn === 'last week'
        ? '{-1w}'
        : noteIdentifierIn === 'next week'
        ? '{+1w}'
        : noteIdentifierIn
    // Fallback chain: exact title, then with quotes (e.g. "Title"), then case-insensitive + all folders
    let possibleProjectNotes = DataStore.projectNoteByTitle(noteIdentifier) ?? []
    if (possibleProjectNotes.length === 0) {
      possibleProjectNotes = DataStore.projectNoteByTitle(`"${noteIdentifier}"`) ?? []
    }
    if (possibleProjectNotes.length === 0) {
      possibleProjectNotes = DataStore.projectNoteByTitle(noteIdentifier, true, true) ?? []
    }
    if (possibleProjectNotes.length > 0) {
      thisFilename = possibleProjectNotes[0].filename
      logDebug('NPnote/getNoteFromIdentifier', `-> found project note with filename '${thisFilename}'`)
      return possibleProjectNotes[0]
    }
    // Not a project note, so look at calendar notes
    let possDateString = noteIdentifier
    // Note: matching on RE_OFFSET_DATE_CAPTURE, which is RE_OFFSET_DATE plus a capture group, so this both tests and captures.
    const offsetDateMatch = possDateString.match(new RegExp(dt.RE_OFFSET_DATE_CAPTURE))
    if (offsetDateMatch) {
      // this is a date interval, so -> date string relative to today
      const thisOffset = offsetDateMatch[1]
      possDateString = dt.calcOffsetDateStrUsingCalendarType(thisOffset)
      logDebug('NPnote/getNoteFromIdentifier', `found offset date ${thisOffset} -> '${possDateString}'`)
    }
    // If its YYYY-MM-DD then have to turn it into YYYYMMDD
    if (new RegExp(dt.RE_ISO_DATE).test(possDateString)) {
      possDateString = dt.convertISODateFilenameToNPDayFilename(possDateString)
    }
    // If this matches a calendar note by filename (YYYYMMDD or YYYY-Wnn etc.)
    if (dt.isValidCalendarNoteFilenameWithoutExtension(possDateString)) {
      const thisNote = DataStore.calendarNoteByDateString(possDateString)
      if (thisNote) {
        thisFilename = thisNote.filename
        logDebug('NPnote/getNoteFromIdentifier', `-> found calendar note with filename '${thisFilename}' from ${possDateString}`)
        return thisNote
      } else {
        logError('NPnote/getNoteFromIdentifier', `${possDateString} doesn't seem to have a calendar note?`)
      }
    } else {
      // Identifier was not a project note and not a valid date/interval; avoid implying it was meant to be a date
      logError(
        'NPnote/getNoteFromIdentifier',
        `No note found for '${noteIdentifierIn}' (no project note with this title and not a valid date or date interval)`
      )
      return null
    }
    logError('NPnote/getNoteFromIdentifier', `-> no note found for '${noteIdentifierIn}'`)
    return null
  } catch (err) {
    logError(pluginJson, err.message)
    return null
  }
}

/**
 * Get a note's filename from (in order):
 * - its title (for a project note)
 * - an ISO date (i.e. YYYY-MM-DD)
 * - for date intervals '[+-]N[dwmqy]' calculate the date string relative to today
 * - for calendar notes, from it's NP date string (e.g. YYYYMMDD, YYYY-Wnn etc.)
 * @param {string} inputStr: project note title, or date interval (e.g.'-1d'), or NotePlan's (internal) calendar date string
 * @returns {string} filename of note if found, or null
 */
export function getNoteFilenameFromTitle(inputStr: string): string | null {
  let thisFilename = ''
  const possibleProjectNotes = DataStore.projectNoteByTitle(inputStr) ?? []
  if (possibleProjectNotes.length > 0) {
    thisFilename = possibleProjectNotes[0].filename
    logDebug('NPnote/getNoteFilenameFromTitle', `-> found project note '${thisFilename}'`)
    return thisFilename
  }
  // Not a project note, so look at calendar notes
  let possDateString = inputStr
  // Note: matching on RE_OFFSET_DATE_CAPTURE, which is RE_OFFSET_DATE plus a capture group, so this both tests and captures.
  const offsetDateMatch = possDateString.match(new RegExp(dt.RE_OFFSET_DATE_CAPTURE))
  if (offsetDateMatch) {
    // this is a date interval, so -> date string relative to today
    const thisOffset = offsetDateMatch[1]
    possDateString = dt.calcOffsetDateStrUsingCalendarType(thisOffset)
    logDebug('NPnote/getNoteFilenameFromTitle', `found offset date ${thisOffset} -> '${possDateString}'`)
  }
  // If its YYYY-MM-DD then have to turn it into YYYYMMDD
  if (new RegExp(dt.RE_ISO_DATE).test(possDateString)) {
    possDateString = dt.convertISODateFilenameToNPDayFilename(possDateString)
  }
  // If this matches a calendar note by filename (YYYYMMDD or YYYY-Wnn etc.)
  if (dt.isValidCalendarNoteFilenameWithoutExtension(possDateString)) {
    const thisNote = DataStore.calendarNoteByDateString(possDateString)
    if (thisNote) {
      thisFilename = thisNote.filename
      logDebug('NPnote/getNoteFilenameFromTitle', `-> found calendar note '${thisFilename}' from ${possDateString}`)
      return thisFilename
    } else {
      logError('NPnote/getNoteFilenameFromTitle', `${possDateString} doesn't seem to have a calendar note?`)
    }
  } else {
    logError('NPnote/getNoteFilenameFromTitle', `${possDateString} is not a valid date string`)
  }
  logError('NPnote/getNoteFilenameFromTitle', `-> no note found for '${inputStr}'`)
  return null
}

/**
 * Convert the note to use frontmatter syntax.
 * If optional default text is given, this is added to the frontmatter.
 * @author @jgclark
 * @param {TNote} note to convert
 * @param {string?} defaultFMText to add to frontmatter if supplied
 * @returns {boolean} success?
 */
export function convertNoteToFrontmatter(note: TNote, defaultFMText: string = ''): boolean {
  try {
    if (!note) {
      throw new Error('NPnote/convertNoteToFrontmatter: No valid note supplied.')
    }

    const result = ensureFrontmatter(note)
    if (!result) {
      throw new Error(`ensureFrontmatter() failed for note ${note.filename}`)
    }

    if (defaultFMText !== '') {
      const endOfFMLineIndex: number = endOfFrontmatterLineIndex(note) // closing separator line
      if (endOfFMLineIndex !== 0) {
        note.insertParagraph(defaultFMText, endOfFMLineIndex, 'text') // inserts before closing separator line
      } else {
        throw new Error(`failed for note ${note.filename}`)
      }
    }
    return true
  } catch (error) {
    logError(pluginJson, `convertNoteToFrontmatter: ${error.message}`)
    return false
  }
}

/**
 * Select the first non-title line in Editor
 * NotePlan will always show you the ## before a title if your cursor is on a title line, but
 * this is ugly. And so in this function we find and select the first non-title line
 * @author @dwertheimer
 * @returns
 */
export function selectFirstNonTitleLineInEditor(): void {
  if (Editor && Editor.content) {
    for (let i = findStartOfActivePartOfNote(Editor); i < Editor.paragraphs.length; i++) {
      const line = Editor.paragraphs[i]
      if (line.type !== 'title' && line?.contentRange && line.contentRange.start >= 0) {
        Editor.select(line.contentRange.start, 0)
        return
      }
    }
  }
}

/**
 * Find paragraphs in note which are open and (maybe) tagged for today (either >today or hyphenated date)
 * If includeAllTodos is true, then all open todos are returned except for ones scheduled for a different day
 * @author @dwertheimer
 * @param {TNote} note
 * @param {boolean} includeAllTodos - whether to include all open todos, or just those tagged for today
 * @returns {Array<TParagraph>} of paragraphs which are open or open+tagged for today
 */
export function findOpenTodosInNote(note: TNote, includeAllTodos: boolean = false): Array<TParagraph> {
  const hyphDate = dt.todaysDateISOString
  // const toDate = getDateObjFromDateTimeString(hyphDate)
  const isTodayItem = (text: string) => [`>${hyphDate}`, '>today'].filter((a) => text.indexOf(a) > -1).length > 0
  // const todos:Array<TParagraph>  = []
  if (note.paragraphs) {
    return note.paragraphs.filter((p) => isOpen(p) && (isTodayItem(p.content) || (includeAllTodos && !dt.isScheduled(p.content))))
  }
  logDebug(`findOpenTodosInNote could not find note.paragraphs. returning empty array`)
  return []
}

/**
 * note.backlinks is an array of Paragraphs, but its subItems can be nested. The nesting can be multiple levels deep.
 * This function returns an array of TParagraphs, one for each backlink, undoing the nesting.
 * TEST: is this working for teamspace notes? Initial testing on 20.8.25 by @jgclark implies not.
 */
export function getFlatListOfBacklinks(note: TNote): Array<TParagraph> {
  try {
    const noteBacklinks = note.backlinks
    if (noteBacklinks.length === 0) {
      return []
    }
    logDebug('NPnote/getFlatListOfBacklinks', `Starting for ${String(noteBacklinks.length)} backlinks in ${String(note.filename)} ...`)
    const flatBacklinkParas: Array<TParagraph> = []

    // Iterate over all backlinks, recursing where necessary to visit all subItems, returning a flat list of lineIndex
    for (const noteBacklink of noteBacklinks) {
      // v2: which just works on data returned within subItems (which are actual para refs it turns out)
      for (const subItem of noteBacklink.subItems) {
        // Note: the following log only returns empty object strings
        // logDebug('NPnote/getFlatListOfBacklinks', `- subItem: ${JSON.stringify(subItem, null, 2)}`)
        if (subItem.type !== 'title') {
          flatBacklinkParas.push(subItem)
        }
      }
      // logTimer('NPnote/getFlatListOfBacklinks', startTime, `- after processing backlinks for ${thisBacklinkNote?.filename ?? '(error)'} now has ${String(flatBacklinkParas.length)} flat backlinks`, 100)
    }
    // logTimer('NPnote/getFlatListOfBacklinks', startTime, `=> ${String(noteBacklinks.length)} in flatListOfBacklinks`)
    return flatBacklinkParas
  } catch (err) {
    logError('NPnote/getFlatListOfBacklinks', JSP(err))
    return []
  }
}

/**
 * Resolve a backlink paragraph to the real paragraph in its source note.
 * NotePlan's backlinks API deliberately, but unhelpfully, returns indented paras with indent stripped from .rawContent / .indents always 0.
 * Looking up by lineIndex (preferring content match) or by content alone restores correct rawContent/indents.
 * @author @jgclark + @Cursor
 * @param {TParagraph} backlinkPara
 * @returns {TParagraph} real note paragraph when found, otherwise the original backlink para
 */
export function resolveBacklinkParaToRealPara(backlinkPara: TParagraph): TParagraph {
  try {
    if (!backlinkPara) return backlinkPara
    const note: ?TNote = backlinkPara.note
      || (backlinkPara.filename
        ? DataStore.noteByFilename(backlinkPara.filename, backlinkPara.noteType || 'Notes')
        || DataStore.noteByFilename(backlinkPara.filename, 'Calendar')
        : null)
    if (!note || !note.paragraphs?.length) return backlinkPara

    // Prefer lineIndex when content still matches (line may have moved)
    if (typeof backlinkPara.lineIndex === 'number' && note.paragraphs[backlinkPara.lineIndex]) {
      const candidate = note.paragraphs[backlinkPara.lineIndex]
      if (candidate.content === backlinkPara.content) {
        return candidate
      }
    }
    // Fall back to exact content match
    const byContent = note.paragraphs.find((p) => p.content === backlinkPara.content)
    if (byContent) return byContent

    return backlinkPara
  } catch (err) {
    logWarn('resolveBacklinkParaToRealPara', `falling back to backlink para: ${err.message}`)
    return backlinkPara
  }
}

/**
 * Get the paragraphs in 'note' which are scheduled for date of the *private* calendar note 'calNote'
 * TEST: Is this working in or from Teamspace notes? Initial testing on 20.8.25 by @jgclark implies not.
 * @author @dwertheimer extended by @jgclark
 * @param {CoreNoteFields} calendar note to look for links to (the note or Editor)
 * @param {CoreNoteFields} includeHeadings? (default to true for backwards compatibility)
 * @returns {Array<TParagraph>} - paragraphs which reference today in some way
 */
export function getReferencedParagraphs(calNote: Note, includeHeadings: boolean = true): Array<TParagraph> {
  try {
    const thisDateStr = calNote.title || '' // will be  2022-10-10 or 2022-10 or 2022-Q3 etc depending on the note type
    const wantedParas: Array<TParagraph> = []

    // Use .backlinks, which is described as "Get all backlinks pointing to the current note as Paragraph objects. In this array, the toplevel items are all notes linking to the current note and the 'subItems' attributes (of the paragraph objects) contain the paragraphs with a link to the current note. The headings of the linked paragraphs are also listed here, although they don't have to contain a link."
    // Note: @jgclark reckons that the subItem.headingLevel data returned by this might be wrong.
    // Note: @EM confirms that this returns backlinks only with indent 0, by design. resolveBacklinkParaToRealPara() restores correct rawContent/indents.
    const backlinkParas: Array<TParagraph> = getFlatListOfBacklinks(calNote) // an array of notes which link to this note
    logDebug(`getReferencedParagraphs`, `found ${String(backlinkParas.length)} backlinked paras for ${displayTitle(calNote)}:`)

    backlinkParas.forEach((para) => {
      // If we want to filter out the headings, then check the subItem content actually includes the date of the note of interest.
      if (!para) {
        logWarn(
          'getReferencedParagraphs',
          `  - referenced para is null. Found in one of ${backlinkParas.length} backlink paras for note '${displayTitle(calNote)}' at ${calNote.filename}.`,
        )
        return
      }
      if (includeHeadings) {
        // logDebug(`getReferencedParagraphs`, `- adding  "${para.content}" as we want headings`)
        wantedParas.push(resolveBacklinkParaToRealPara(para))
      } else if (para.content.includes(`>${thisDateStr}`) || para.content.includes(`>today`)) {
        const resolved = resolveBacklinkParaToRealPara(para)
        logDebug(`getReferencedParagraphs`, `- adding #${resolved.lineIndex}: '${resolved.content}' as it includes >${thisDateStr} or >today from ${resolved.note?.filename ?? '<no note>'}`)
        if (!resolved.note) {
          logWarn(`getReferencedParagraphs`, `  - this backlink para.note is null. Para:\n${JSON.stringify(para, null, 2)}`)
        }

        // Log if content contains TEST. TODO(later): remove after testing backlinks workaround
        // if (resolved.content.includes('TEST')) {
        //   logInfo(`getReferencedParagraphs`, `FYI 👉 found TEST in #${resolved.lineIndex}: '${calNote.filename}' [${resolved.type}] {${resolved.rawContent}}`)
        // }

        wantedParas.push(resolved)
      } else {
        // logDebug(`getReferencedParagraphs`, `- skipping "${para.content}" as it doesn't include >${thisDateStr}`)
      }
    })

    logDebug(`getReferencedParagraphs`, `-> "${calNote.title || ''}" has ${wantedParas.length} wantedParas`)
    return wantedParas
  } catch (err) {
    logError('NPnote/getReferencedParagraphs', JSP(err))
    return []
  }
}

/**
 * Get linked items from the references section (.backlinks)
 * @param { note | null} pNote
 * @returns {Array<TParagraph>} - paragraphs which reference today in some way
 * Backlinks format: {"type":"note","content":"_Testing scheduled sweeping","rawContent":"_Testing scheduled sweeping","prefix":"","lineIndex":0,"heading":"","headingLevel":0,"isRecurring":0,"indents":0,"filename":"zDELETEME/Test scheduled.md","noteType":"Notes","linkedNoteTitles":[],"subItems":[{},{},{},{}]}
 * backlinks[0].subItems[0] =JSLog: {"type":"open","content":"scheduled for 10/4 using app >today","rawContent":"* scheduled for 10/4 using app
 * ","prefix":"* ","contentRange":{},"lineIndex":2,"date":"2021-11-07T07:00:00.000Z","heading":"_Testing scheduled sweeping","headingRange":{},"headingLevel":1,"isRecurring":0,"indents":0,"filename":"zDELETEME/Test scheduled.md","noteType":"Notes","linkedNoteTitles":[],"subItems":[]}
 */
export function getTodaysReferences(pNote: TNote | null = null): $ReadOnlyArray<TParagraph> {
  // logDebug(pluginJson, `getTodaysReferences starting`)
  const note = pNote || Editor.note
  if (note == null) {
    logDebug(pluginJson, `timeblocking could not open Note`)
    return []
  }
  return getReferencedParagraphs(note)
}

export type OpenNoteOptions = Partial<{
  newWindow?: boolean,
  splitView?: boolean,
  highlightStart?: number,
  highlightEnd?: number,
  createIfNeeded?: boolean,
  content?: string,
}>

/**
 * Convenience Method for Editor.openNoteByFilename, include only the options you care about (requires NP v3.7.2+)
 * Tries to work around NP bug where opening a note that doesn't exist doesn't work
 * If you send the options.content field to force content setting,   it should have a value or undefined (not null)
 * @param {string} filename - Filename of the note file (can be without extension), but has to include the relative folder such as `folder/filename.txt`
 * @param {OpenNoteOptions} options - options for opening the note (all optional -- see fields in type)
 * @returns {Promise<TNote|void>} - the note that was opened
 * @author @dwertheimer
 */
export async function openNoteByFilename(filename: string, options: OpenNoteOptions = {}): Promise<TNote | void> {
  const isCalendarNote = dt.isValidCalendarNoteFilename(filename)
  let note = await Editor.openNoteByFilename(
    filename,
    options.newWindow || false,
    options.highlightStart || 0,
    options.highlightEnd || 0,
    options.splitView || false,
    options.createIfNeeded || false,
    options.content || undefined /* important for this to be undefined or NP creates a note with "null" */,
  )
  if (!note) {
    logDebug(pluginJson, `openNoteByFilename could not open note with filename: "${filename}" (probably didn't exist)`)
    // note may not exist yet, so try to create it (if it's a calendar note)
    const dataStoreNote = isCalendarNote ? await DataStore.noteByFilename(filename, 'Calendar') : null
    if (dataStoreNote) {
      dataStoreNote.content = ''
      note = await Editor.openNoteByFilename(
        filename,
        options.newWindow || false,
        options.highlightStart || 0,
        options.highlightEnd || 0,
        options.splitView || false,
        options.createIfNeeded || false,
        options.content || undefined,
      )
    }
  }
  if (!note) {
    logError(
      pluginJson,
      `openNoteByFilename could not open ${isCalendarNote ? 'Calendar ' : 'Project'} note with filename: "${filename}" ${
        isCalendarNote ? '' : '. You may need to set "createIfNeeded" to true for this to work'
      }`,
    )
  }
  return note
}

/**
 * Highlight/scroll to a paragraph (a single line) in the editor matching a string (in the Editor, open document)
 * Most likely used to scroll a page to a specific heading (though it can be used for any single line/paragraph)
 * Note: the line will be selected, so a user keystroke following hightlight would delete the block
 * IF you want to just scroll to the content but not leave it selected, use the function scrollToParagraphWithContent()
 * @param {string} content - the content of the paragraph to highlight
 * @returns {boolean} - true if the paragraph was found and highlighted, false if not
 */
export function highlightParagraphWithContent(content: string): boolean {
  const para = Editor.paragraphs.find((p) => p.content === content)
  if (para) {
    Editor.highlight(para)
    return true
  }
  logError(`highlightParagraphWithContent could not find paragraph with content: "${content}" in the Editor`)
  return false
}

/**
 * Scroll to and Highlight an entire block under a heading matching a string (in the Editor, open document)
 * Note: the block will be the cursor selection, so a user keystroke following hightlight would delete the block
 * IF you want to just scroll to the content but not leave it selected, use the function scrollToParagraphWithContent()
 * @param {string} content - the content of the paragraph to highlight
 * @returns {boolean} - true if the paragraph was found and highlighted, false if not
 */
export function highlightBlockWithHeading(content: string): boolean {
  const blockParas = getBlockUnderHeading(Editor, content, true)
  if (blockParas && blockParas.length > 0) {
    const start = blockParas[0].contentRange?.start
    const end = blockParas[blockParas.length - 1].contentRange?.end
    if (start == null || end == null) {
      logError(`highlightBlockWithHeading could not get contentRange for block under heading: "${content}"`)
      return false
    }
    const contentRange = Range.create(start, end)
    Editor.highlightByRange(contentRange) // highlight the entire block
    return true
  }
  logError(`highlightBlockWithHeading could not find paragraph with content: "${content}" in the Editor`)
  return false
}

/**
 * Scroll to a paragraph (a single line) in the editor matching a string (in the Editor, open document)
 * Most likely used to scroll a page to a specific heading (though it can be used for any single line/paragraph)
 * Note: the line will be selected, so a user keystroke following hightlight would delete the block
 * IF you want to just scroll to the content but not leave it selected, use the function
 * @param {string} content - the content of the paragraph to highlight
 * @returns {boolean} - true if the paragraph was found and highlighted, false if not
 */
export function scrollToParagraphWithContent(content: string): boolean {
  const para = Editor.paragraphs.find((p) => p.content === content)
  if (para && para.contentRange?.end) {
    Editor.highlightByIndex(para.contentRange.end, 0)
    return true
  }
  logError(`scrollToParagraphWithContent could not find paragraph with content: "${content}" in the Editor`)
  return false
}

/**
 * Return list of all notes of type ['Notes'] or ['Calendar'] or both (default).
 * Note: .slice() is used to avoid mutating the original arrays. This doesn't appear to affect performance, so I'm leaving them in.
 * @author @jgclark
 * @param {Array<string>} noteTypesToInclude
 * @returns {Array<TNote>}
 */
export function getAllNotesOfType(noteTypesToInclude: Array<string> = ['Calendar', 'Notes']): Array<TNote> {
  try {
    if (noteTypesToInclude.length === 0) {
      throw new Error(`No note types given. Returning empty array.`)
    }
    let notesToReturn: Array<TNote> = []
    if (noteTypesToInclude.includes('Calendar') && noteTypesToInclude.includes('Notes')) {
      notesToReturn = DataStore.calendarNotes.slice().concat(DataStore.projectNotes.slice())
    } else if (noteTypesToInclude.includes('Calendar')) {
      notesToReturn = DataStore.calendarNotes.slice()
    } else if (noteTypesToInclude.includes('Notes')) {
      notesToReturn = DataStore.projectNotes.slice()
    }
    return notesToReturn
  } catch (err) {
    logError('getAllNotesOfType', `${err.name}: ${err.message}`)
    return [] // for completeness
  }
}

/**
 * Return notes changed within the last `numCalendarDays` calendar days, **including today**.
 * Prefer this over `getNotesChangedInInterval` when you think in "how many calendar days" rather than
 * "how many days back from start of today" (those differ by one: 7 calendar days → interval arg 6).
 * @author @jgclark
 * @param {number} numCalendarDays - must be >= 1 (e.g. 1 = today only, 7 = today + 6 prior days)
 * @param {Array<string>} noteTypesToInclude
 * @returns {Array<TNote>}
 */
export function getNotesChangedInLastCalendarDays(
  numCalendarDays: number,
  noteTypesToInclude: Array<string> = ['Calendar', 'Notes'],
): Array<TNote> {
  const days = Math.max(1, Math.floor(numCalendarDays))
  return getNotesChangedInInterval(days - 1, noteTypesToInclude)
}

/**
 * Days back from the start of today for `getNotesChangedInInterval`, wide enough to include notes changed at `since`.
 * Same-day `since` returns 0 (today only). An older `since` rounds up to a whole day so the scan starts at or before `since`.
 * Do not pass `since.diff(now)`: that value is negative, and `subtract` of a negative number looks forward from midnight.
 * @param {moment$Moment} since - last successful run (or other inclusive lower bound)
 * @param {moment$Moment} now
 * @returns {number}
 */
export function numDaysBackCoveringSince(since: moment$Moment, now: moment$Moment): number {
  const days = now.clone().startOf('day').diff(since, 'days', true);
  if (!(days > 0)) return 0;
  return Math.ceil(days);
}

/**
 * Return list of all notes changed in the last 'numDays' (plus the current day).
 * Set 'noteTypesToInclude' to just ['Notes'] or ['Calendar'] to include just those note types.
 * Note: if numDays === 0 then it will only return notes changed in the current day, not the last 24 hours.
 * Note: `numDays` is days **back from start of today**, not calendar-day count. For calendar-day count use `getNotesChangedInLastCalendarDays`.
 * `numDays` must be >= 0. A negative value is subtracted from start-of-today, which moves the window later than midnight.
 * @author @jgclark
 * @param {number} numDays: how many days back from start of today
 * @param {Array<string>} noteTypesToInclude
 * @returns {Array<TNote>}
 */
export function getNotesChangedInInterval(numDays: number, noteTypesToInclude: Array<string> = ['Calendar', 'Notes']): Array<TNote> {
  try {
    const startTime = new Date()
    // Note: This operation takes >1100ms for JGC
    // I have asked @EM to make suggestions for optimising this.
    const allNotesToCheck: Array<TNote> = getAllNotesOfType(noteTypesToInclude)
    logTimer('getNotesChangedInInterval', startTime, `to get list of ${allNotesToCheck.length} ${String(noteTypesToInclude)} notes to check`)

    let matchingNotes: Array<TNote> = []
    const todayStart = new moment().startOf('day') // use moment instead of `new Date` to ensure we get a date in the local timezone
    const momentToStartLooking = todayStart.subtract(numDays, 'days')
    const jsdateToStartLooking = momentToStartLooking.toDate()

    matchingNotes = allNotesToCheck.filter((f) => f.changedDate >= jsdateToStartLooking)
    logTimer(
      'getNotesChangedInInterval',
      startTime,
      `from ${allNotesToCheck.length} notes of type ${String(noteTypesToInclude)} found ${matchingNotes.length} changed after ${String(momentToStartLooking)}:`,
    )
    return matchingNotes
  } catch (err) {
    logError(pluginJson, `${err.name}: ${err.message}`)
    return [] // for completeness
  }
}

/**
 * Return array of notes changed in the last 'numDays' from provided array of 'notesToCheck'
 * @author @jgclark
 * @param {Array<TNote>} notesToCheck
 * @param {number} numDays
 * @returns {Array<TNote>}
 */
export function getNotesChangedInIntervalFromList(notesToCheck: $ReadOnlyArray<TNote>, numDays: number): Array<TNote> {
  try {
    const todayStart = new moment().startOf('day') // use moment instead of `new Date` to ensure we get a date in the local timezone
    const momentToStartLooking = todayStart.subtract(numDays, 'days')
    const jsdateToStartLooking = momentToStartLooking.toDate()

    const matchingNotes: Array<TNote> = notesToCheck.filter((f) => f.changedDate >= jsdateToStartLooking)
    // logDebug('getNotesChangedInInterval', `from ${notesToCheck.length} notes found ${matchingNotes.length} changed after ${String(momentToStartLooking)}`)
    return matchingNotes
  } catch (err) {
    logError(pluginJson, `${err.name}: ${err.message}`)
    return [] // for completeness
  }
}

/**
 * Get a note's display title (optionally enclosed as a [[...]] notelink) from its filename.
 * Handles both Notes and Calendar, matching the latter by regex matches. (Not foolproof though.)
 * @author @jgclark
 * @param {string} filename
 * @param {boolean} makeLink? - whether to return a link to the note (default false)
 * @returns {string} title of note
 */
export function getNoteTitleFromFilename(filename: string, makeLink?: boolean = false): string {
  const thisNoteType: NoteType = noteType(filename)
  const note = DataStore.noteByFilename(filename, thisNoteType)
  if (note) {
    return makeLink ? `[[${displayTitle(note) ?? ''}]]` : displayTitle(note)
  } else {
    logError('note/getNoteTitleFromFilename', `Couldn't get valid title for note filename '${filename}'`)
    return '(error)'
  }
}

/**
 * Return list of regular (and optionally calendar) notes with a given #hashtag or @mention (singular), with further optional parameters about which (sub)folders to look in, and a term to defeat on etc.
 * Note: since Feb 2025 @jgclark has developed a newer, faster, mechanism for this: the tagMentionCache. But leaving this here for now.
 * @author @jgclark
 * @param {string} item - tag/mention name to look for
 * @param {boolean} caseInsensitiveMatch? - whether to ignore case when matching
 * @param {boolean} alsoSearchCalendarNotes? - whether to search calendar notes
 * @param {boolean} excludeSpecialFolders? - whether to ignore regular notes in special folders, i.e. those starting with '@', including @Templates, @Archive and @Trash (optional, defaults to true)
 * @param {Array<string>} itemsToExclude - optional list of tags/mentions that if found in the note, excludes the note
 * @param {Array<string>?} wantedParaTypes - optional list of paragraph types to include (default is all)
 * @param {string?} folder - optional folder to limit to. If empty, will search all folders.
 * @param {boolean?} includeSubfolders? - if folder given, whether to look in subfolders of this folder or not (optional, defaults to true)
 * @param {boolean?} includeInFrontmatterValues? - whether to include instances in frontmatter values (optional, defaults to true)
 * @return {Array<TNote>}
 */
export function findNotesMatchingHashtagOrMention(
  item: string,
  caseInsensitiveMatch: boolean,
  alsoSearchCalendarNotes: boolean,
  excludeSpecialFolders: boolean,
  itemsToExclude: Array<string> = [],
  wantedParaTypes: Array<string> = [],
  folder: ?string,
  includeSubfolders?: boolean = true,
  includeInFrontmatterValues?: boolean = false,
): Array<TNote> {
  try {
    // Check for special conditions first
    if (item === '') {
      throw new Error(`No hashtag given. Stopping`)
    }
    const isHashtag = item.startsWith('#')
    let notesToSearch = excludeSpecialFolders ? DataStore.projectNotes.filter((n) => !n.filename.startsWith('@')) : DataStore.projectNotes

    if (alsoSearchCalendarNotes) {
      notesToSearch = notesToSearch.concat(DataStore.calendarNotes)
    }
    logDebug(
      'NPnote/findNotesMatchingHashtagOrMention',
      `starting with ${notesToSearch.length} notes (${notesToSearch ? 'from the notesToSearchIn param' : 'from DataStore.projectNotes'} ${
        alsoSearchCalendarNotes ? '+ calendar notes)' : ')'
      }. Search is case ${caseInsensitiveMatch ? 'INsensitive' : 'sensitive'} for '${item}'`,
    )

    // const startTime = new Date()
    // $ReadOnlyArray because one branch assigns `notesToSearch` (itself read-only) unchanged, and nothing below mutates it
    let notesInFolder: $ReadOnlyArray<TNote>
    // If folder given (not empty) then filter using it
    if (folder && folder !== '') {
      if (includeSubfolders) {
        // use startsWith as filter to include subfolders
        notesInFolder = notesToSearch.slice().filter((n) => n.filename.startsWith(`${folder}/`))
      } else {
        // use match as filter to exclude subfolders
        notesInFolder = notesToSearch.slice().filter((n) => getFolderFromFilename(n.filename) === folder)
      }
    } else {
      // no folder specified, so grab all notes from DataStore
      notesInFolder = notesToSearch
    }
    logDebug(
      `NPnote/findNotesMatchingHashtagOrMention`,
      `item:${item} folder:${String(folder ?? '<all>')} includeSubfolders:${String(includeSubfolders)} ItemsToExclude:${String(itemsToExclude)} for ${String(
        notesInFolder.length,
      )} notes`,
    )

    // Filter by tag and/or mentions
    // Note: now using the cut-down list of hashtags as the API returns partial duplicates
    let notesWithItem: Array<TNote>
    if (caseInsensitiveMatch) {
      notesWithItem = notesInFolder.filter((n) => {
        const correctedHashtags = getCorrectedHashtagsFromNote(n)
        return isHashtag
          ? caseInsensitiveArrayIncludes(item, correctedHashtags)
          : caseInsensitiveArrayIncludes(item, n.mentions)
      })
    } else {
      notesWithItem = notesInFolder.filter((n) => {
        const correctedHashtags = getCorrectedHashtagsFromNote(n)
        return isHashtag ? correctedHashtags.includes(item) : n.mentions.includes(item)
      })
    }
    if (notesWithItem.length === 0) {
      logDebug('NPnote/findNotesMatchingHashtagOrMention', `-> no notes matching '${item}'`)
      return []
    }
    logDebug('NPnote/findNotesMatchingHashtagOrMention', `In folder '${folder ?? '<all>'}' found ${notesWithItem.length} notes matching '${item}'`)
    // logDebug('NPnote/findNotesMatchingHashtagOrMention', `= ${String(notesWithItem.map((n) => n.title))}`)

    // Restrict to certain para types, if wanted
    if (wantedParaTypes.length > 0) {
      notesWithItem = notesWithItem.filter((n) => filterTagsOrMentionsInNoteByWantedParaTypes(n, [item], wantedParaTypes, includeInFrontmatterValues).length > 0)
      logDebug(
        'NPnote/findNotesMatchingHashtagOrMention',
        `After filtering to only include notes with wanted para types [${String(wantedParaTypes)}] -> ${String(notesWithItem.length)} notes`,
      )
      // logDebug('NPnote/findNotesMatchingHashtagOrMention', `= ${String(notesWithItem.map((n) => n.title))}`)
    }

    // If we have 'itemsToExclude' then further filter out notes with these items
    if (itemsToExclude.length > 0) {
      const doesNotMatchItemsToExclude = (e: string) => !itemsToExclude.includes(e)
      const notesWithItemWithoutExclusion = notesWithItem.filter((n) => n.hashtags.some(doesNotMatchItemsToExclude))
      const removedItems = notesWithItem.length - notesWithItemWithoutExclusion.length
      if (removedItems > 0) {
        logDebug('NPnote/findNotesMatchingHashtagOrMention', `- but removed ${removedItems} excluded notes:`)
        // $FlowFixMe[incompatible-type]
        logDebug('NPnote/findNotesMatchingHashtagOrMention', `= ${String(notesWithItem.filter((n) => n.hashtags.includes(itemsToExclude)).map((m) => m.title))}`)
      }
      return notesWithItemWithoutExclusion
    } else {
      return notesWithItem
    }
  } catch (err) {
    logError('NPnote/findNotesMatchingHashtagOrMention', err.message)
    return []
  }
}

/**
 * Filters tags or mentions ('items') seen in 'note' to wantedParagraphTypes
 * @param {TNote} note
 * @param {Array<string>} items - The list of tags or mentions to filter
 * @param {Array<string>} wantedParaTypes - The paragraph types to allow
 * @param {boolean?} includeInFrontmatterValues? - whether to allow instances in frontmatter values (optional, defaults to false)
 * @returns {Array<string>} Filtered tagsOrMentions that match the criteria
 */
function filterTagsOrMentionsInNoteByWantedParaTypes(
  note: TNote,
  tagsOrMentions: Array<string>,
  wantedParaTypes: Array<string>,
  includeInFrontmatterValues: boolean = false,
): Array<string> {
  try {
    // Filter items based on paragraph types and note tags
    const filteredItems = tagsOrMentions.filter((item) => {
      const paragraphsWithItem = note.paragraphs.filter((p) => caseInsensitiveSubstringMatch(item, p.content))
      // logDebug('NPnote/filterTagsOMINBWPT', `Found ${paragraphsWithItem.length} paragraphs with item ${item} in ${note.filename}:`)
      if (includeInFrontmatterValues) {
        const noteTagAttribute = getFrontmatterAttribute(note, 'note-tag') ?? ''
        if (tagsOrMentions.some((tm) => noteTagAttribute.includes(tm))) {
          logDebug('NPNote/filterTagsOMINBWPT', `Found matching noteTag(s) in '${noteTagAttribute}' in ${note.filename}`)
          return true
        }
      }
      const hasValidParagraphType = paragraphsWithItem.some((p) => wantedParaTypes.includes(p.type))
      return hasValidParagraphType
    })

    if (filteredItems.length > 0) logDebug('NPnote/filterTagsOMINBWPT', `Found [${String(filteredItems)}] of ${tagsOrMentions.length} wanted tags/mentions in ${note.filename}`)

    return filteredItems
  } catch (error) {
    logError('NPnote/filterTagsOMINBWPT', `Error filtering items in note ${note.filename}: ${error.message}`)
    return []
  }
}

/**
 * From a given array of notes, return the subset with a given #hashtag or @mention (singular), with further optional parameters about which (sub)folders to look in, and a term to defeat on etc.
 * @author @jgclark
 * @param {string} item - tag/mention name to look for
 * @param {Array<TNote>} notesToSearchIn - array of notes to search in
 * @param {boolean} caseInsensitiveMatch? - whether to ignore case when matching
 * @param {boolean} alsoSearchCalendarNotes?
 * @param {string?} folder - optional folder to limit to
 * @param {boolean?} includeSubfolders? - if folder given, whether to look in subfolders of this folder or not (optional, defaults to false)
 * @param {Array<string>?} itemsToExclude - optional list of tags/mentions that if found in the note, excludes the note
 * @return {Array<TNote>}
 */
export function findNotesMatchingHashtagOrMentionFromList(
  item: string,
  notesToSearchIn: Array<TNote>,
  caseInsensitiveMatch: boolean,
  alsoSearchCalendarNotes: boolean,
  folder: ?string,
  includeSubfolders: boolean = false,
  itemsToExclude: Array<string> = [],
): Array<TNote> {
  try {
    // Check for special conditions first
    if (item === '') {
      logError('NPnote/findNotesMatchingHashtagOrMentionFromList', `No tag/mention given. Stopping`)
      return [] // for completeness
    }
    const isHashtag = item.startsWith('#')
    let notesToSearch = notesToSearchIn
    if (alsoSearchCalendarNotes) {
      notesToSearch = notesToSearch.concat(DataStore.calendarNotes)
    }
    // logDebug('NPnote/findNotesMatchingHashtagOrMentionFromList', `starting with ${notesToSearch.length} notes (${notesToSearchIn ? 'from the notesToSearchIn param' : 'from DataStore.projectNotes'} ${alsoSearchCalendarNotes ? '+ calendar notes)' : ')'}`)

    // const startTime = new Date()
    let projectNotesInFolder: Array<TNote>
    // If folder given (not empty) then filter using it
    if (folder && folder !== '') {
      if (includeSubfolders) {
        // use startsWith as filter to include subfolders
        projectNotesInFolder = notesToSearch.slice().filter((n) => n.filename.startsWith(`${folder}/`))
      } else {
        // use match as filter to exclude subfolders
        projectNotesInFolder = notesToSearch.slice().filter((n) => getFolderFromFilename(n.filename) === folder)
      }
    } else {
      // no folder specified, so grab all notes from DataStore
      projectNotesInFolder = notesToSearch.slice()
    }
    // logDebug(
    //   `NPnote/findNotesMatchingHashtagOrMentionFromList`,
    //   `item:${item} folder:${String(folder)} includeSubfolders:${String(includeSubfolders)} itemsToExclude:${String(itemsToExclude)} for ${String(
    //     projectNotesInFolder.length,
    //   )} notes`,
    // )

    // Filter by tag (and now mentions as well, if requested)
    // Note: now using the cut-down list of hashtags as the API returns partial duplicates
    let projectNotesWithItem: Array<TNote>
    if (caseInsensitiveMatch) {
      projectNotesWithItem = projectNotesInFolder.filter((n) => {
        const correctedHashtags = getCorrectedHashtagsFromNote(n)
        // if (correctedHashtags.length > 0) logDebug('NPnote/findNotesMatchingHashtagOrMentionFromList', `- ${n.filename}: has hashtags [${String(correctedHashtags)}]`)
        return isHashtag
          ? caseInsensitiveArrayIncludes(item, correctedHashtags)
          : caseInsensitiveArrayIncludes(item, n.mentions)
      })
    } else {
      projectNotesWithItem = projectNotesInFolder.filter((n) => {
        const correctedHashtags = getCorrectedHashtagsFromNote(n)
        // if (correctedHashtags.length > 0) logDebug('NPnote/findNotesMatchingHashtagOrMentionFromList', `- ${n.filename}: has hashtags [${String(correctedHashtags)}]`)
        return isHashtag
          ? caseInsensitiveArrayIncludes(item, correctedHashtags)
          : caseInsensitiveArrayIncludes(item, n.mentions)
      })
    }
    if (projectNotesWithItem.length > 0) {
      logDebug('NPnote/findNotesMatchingHashtagOrMentionFromList', `In folder '${folder || '<all>'}' found ${projectNotesWithItem.length} notes matching '${item}'`)
    }

    // If we care about the excluded tag, then further filter out notes where it is found
    if (itemsToExclude.length > 0) {
      const doesNotMatchItemsToExclude = (e: string) => !itemsToExclude.includes(e)
      const projectNotesWithItemWithoutExclusion = projectNotesWithItem.filter((n) => n.hashtags.some(doesNotMatchItemsToExclude))
      const removedItems = projectNotesWithItem.length - projectNotesWithItemWithoutExclusion.length
      if (removedItems > 0) {
        // logDebug('NPnote/findNotesMatchingHashtagOrMentionFromList', `- but removed ${removedItems} excluded notes:`)
        // logDebug('NPnote/findNotesMatchingHashtagOrMentionFromList', `= ${String(projectNotesWithItem.filter((n) => n.hashtags.includes(tagToExclude)).map((m) => m.title))}`)
      }
      return projectNotesWithItemWithoutExclusion
    } else {
      return projectNotesWithItem
    }
  } catch (err) {
    logError('NPnote/findNotesMatchingHashtagOrMentionFromList', err.message)
    return []
  }
}

/**
 * Get list of headings from a note, optionally including markdown markers.
 * Note: If the first 'title' line matches the note title, then skip it (as it's the title itself).
 * Note: There is no right-trimming of the heading text, as this can cause problems with NP API calls which don't do trimming when you expect they would.
 * @author @dwertheimer (adapted from @jgclark)
 *
 * @param {TNote} note - note to get headings from
 * @param {boolean} includeMarkdown - whether to include markdown markers in the headings
 * @param {boolean} optionAddATopAndBottom - whether to add 'top of note' and 'bottom of note' options. Default: true.
 * @param {boolean} optionCreateNewHeading - whether to offer to create a new heading at top or bottom of note. Default: false.
 * @param {boolean} includeArchive - whether to include headings in the Archive section of the note (i.e. after 'Done'). Default: false.
 * @return {Array<string>}
 */
export function getHeadingsFromNote(
  note: CoreNoteFields, // Editor as well as a Note: only .paragraphs/.title/.type/.filename are read
  includeMarkdown: boolean = false,
  optionAddATopAndBottom: boolean = true,
  optionCreateNewHeading: boolean = false,
  includeArchive: boolean = false,
): Array<string> {
  try {
    const indexEndOfActive = findEndOfActivePartOfNote(note)
    const MDHeadingChar = '#'
    let headingStrings = []
    let headingParas: Array<TParagraph> = []
    if (includeArchive) {
      headingParas = note.paragraphs.filter((p) => p.type === 'title' && p.lineIndex <= indexEndOfActive)
    } else {
      headingParas = note.paragraphs.filter((p) => p.type === 'title')
    }

    // If this is the title line, skip it
    if (headingParas.length > 0) {
      if (headingParas[0].content === note.title) {
        headingParas = headingParas.slice(1)
      }
    }
    if (headingParas.length > 0) {
      headingStrings = headingParas.map((p) => {
        let prefix = ''
        for (let i = 0; i < p.headingLevel; i++) {
          prefix += MDHeadingChar
        }
        return `${prefix} ${p.content.trimLeft()}`
      })
    }
    if (optionCreateNewHeading) {
      // Note: The strings here must match the strings in userInput.js::processChosenHeading()
      if (note.type === 'Calendar') {
        headingStrings.unshift('➕#️⃣ (first insert new heading at the start of the note)')
      } else {
        headingStrings.unshift(`➕#️⃣ (first insert new heading under the title)`)
      }
      if (headingParas.length > 0) {
        headingStrings.push(`➕#️⃣ (first insert new heading at the end of the note)`)
      } else {
        logDebug(
          'NPnote/getHeadingsFromNote',
          `No headings found in note ${note.filename}. So not adding 'insert new heading at the end of the note' option as well as 'first insert new heading...' option.`,
        )
      }
    }
    // logDebug('NPnote/getHeadingsFromNote', `After adding 'insert new heading...' options, headingStrings: ${String(headingStrings)}`)
    if (optionAddATopAndBottom) {
      headingStrings.unshift('⏫ (top of note)')
      headingStrings.push('⏬ (bottom of note)')
    }
    if (headingStrings.length === 0) {
      logDebug('NPnote/getHeadingsFromNote', `No headingStrings generated for note ${note.filename}. Returning empty array.`)
      return []
    }
    // Remove any markdown heading markers if requested
    if (!includeMarkdown) {
      headingStrings = headingStrings.map((h) => h.replace(/^#{1,5}\s*/, ''))
    }
    return headingStrings
  } catch (error) {
    logError('NPnote/getHeadingsFromNote', error.message)
    return []
  }
}

/**
 * Clean a filename basename (no path): decode HTML entities, fix garbled possessives, replace path-unsafe chars.
 * Used by np.Tidy "Clean up note filenames" command. Does not use or change getFSSafeFilenameFromNoteTitle.
 * @param {string} basename - filename basename, e.g. "Note name.md" or "Note name" (no path)
 * @returns {string} cleaned basename (extension preserved if present)
 */
export function cleanFilenameBasename(basename: string): string {
  if (typeof basename !== 'string' || basename === '') return basename
  const lastDot = basename.lastIndexOf('.')
  const namePart = lastDot >= 0 ? basename.slice(0, lastDot) : basename
  const extPart = lastDot >= 0 ? basename.slice(lastDot) : '' // includes the dot
  let s = namePart

  // 1. Explicit HTML/entity replacements (order: &amp; before others that contain &)
  
  s = s.replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&ldquo;/gi, '"')
    .replace(/&rdquo;/gi, '"')
    .replace(/&#8211;/g, '-')
    .replace(/&#8212;/g, '-')
    .replace(/&mdash;/gi, '--')
    .replace(/&ndash;/gi, '-')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#039;/gi, "'")
  // 1a. Question marks: replace with ' in words but otherwise drop
  s = s.replace(/(\w)\?(\w)/gi, "$1'$2")
    .replace(/\?/gi, '')

  // 1b. Replace curly quotes and em dash with straight equivalents. U+2018/U+2019→', U+201C/U+201D→", U+2014→--
  s = s.replace(/\u2019/g, "'")
    .replace(/‘/g, "'")
    .replace(/’/g, "'")
    .replace(/“/g, '"')
    .replace(/”/g, '"')
    .replace(/—/g, '--')
  
  // 2. Bullet U+2022 or pipe | → hyphen (dash)
  s = s.replace(/\u2022/g, '-')
    .replace(/\|/g, '-')
  
  // 3. Garbled possessive/contraction: Church?s → Church's, don?t → don't
  s = s.replace(/(\w)\?s\b/g, "$1's")
      .replace(/(\w)\?(\w)/g, "$1'$2")
  
  // 4. Remaining numeric and named HTML entities
  s = s.replace(/&#(\d+);/g, (_, num) => {
    const code = parseInt(num, 10)
    if (code >= 0 && code <= 0x10ffff) {
      try {
        return String.fromCodePoint(code)
      } catch (_e) {
        return ''
      }
    }
    return ''
  })
  s = s.replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
    const code = parseInt(hex, 16)
    if (code >= 0 && code <= 0x10ffff) {
      try {
        return String.fromCodePoint(code)
      } catch (_e) {
        return ''
      }
    }
    return ''
  })
  const namedEntities = { apos: "'", nbsp: ' ' }
  s = s.replace(/&([a-zA-Z]+);/g, (_, name) => namedEntities[name.toLowerCase()] ?? '')

  // 5. Path-unsafe characters
  s = s.replace(/\\/g, '_')
    .replace(/\//g, '_')
    .replace(/:/g, '_')
  return s + extPart
}

/**
 * Return a standardised safe filepath for a regular note, to match its title.
 * Note: it's not explicity stated (I think), but filenames shouldn't start with a '/' character.
 * Substitutes '\/:*?@$"<>|' characters in filename with '_' to avoid problems in Apple or NTFS filesystems.
 * Additionally, filenames cannot end with a period (.) or a space, although these characters can be used within the filename itself.
 * @author @Leo, improved by @jgclark
 * @param {TNote} note
 * @returns {string} filepath
 */
export function getFSSafeFilenameFromNoteTitle(note: TNote): string {
  const { defaultFileExtension } = DataStore

  // If this is a Calendar note, then give a warning, but return the filename as is.
  if (note.type === 'Calendar') {
    logWarn('getFSSafeFilenameFromNoteTitle', `Shouldn't be called on Calendar notes. Returning ${note.filename} filename as is.`)
    return note.filename
  }

  // Get the folder name from the filename.
  // Note: if in root folder, then justFolderName will be '/'
  const justFolderName = getFolderFromFilename(note.filename)

  // Get new title for note, though with any '/:@$' replaced with '_'
  if (!note.title) {
    logWarn('getFSSafeFilenameFromNoteTitle', `No title found in note ${note.filename}. Returning empty string.`)
    return ''
  }
  let filesystemSafeTitle = note.title
    .trim()
    .replaceAll('\\', '_')
    .replaceAll('/', '_')
    .replaceAll('@', '_')
    .replaceAll('$', '_')
    .replaceAll(':', '_')
    .replaceAll('*', '_')
    .replaceAll('?', '_')
    .replaceAll('"', '_')
    .replaceAll('<', '_')
    .replaceAll('>', '_')
    .replaceAll('|', '_')
  // Replace multiple underscores with a single underscore
  filesystemSafeTitle = filesystemSafeTitle.replace(/_+/g, '_')
  if (filesystemSafeTitle !== '') {
    const newName = justFolderName !== '/' ? `${justFolderName}/${filesystemSafeTitle}.${defaultFileExtension}` : `${filesystemSafeTitle}.${defaultFileExtension}`
    return newName
  } else {
    logWarn('NPnote.js', `getFSSafeFilenameFromNoteTitle(): No title found in note ${note.filename}. Returning empty string.`)
    return ''
  }
}

/**
 * Returns TNote from DataStore matching 'noteTitleArg' (if given) to titles, or else ask User to select from all note titles.
 * Now first matches against special 'relative date' (e.g. 'last month', 'next week', defined above) as well as YYYY-MM-DD (etc.) calendar dates.
 * If a desired Calendar note doesn't already exist this now attempts to create it first.
 * Note: Send param 'notesIn' if the generation of that list can be more efficiently done before now. Otherwise it will generated a list of all notes, sorted by most recently changed.
 * Note: There's deliberately no try/catch so that failure can stop processing.
 * See https://discord.com/channels/763107030223290449/1243973539296579686
 * TODO(Later): Hopefully @EM will allow future calendar notes to be created, and then some of this handling won't be needed.
 * @param {string} purpose to show to user in dialog title 'Select note for X'
 * @param {string?} noteTitleArg to match against note titles. If not given, will ask user to select from all note titles (excluding the Trash).
 * @param {Array<TNote>?} notesIn
 * @returns {TNote} note
 */
export async function getNoteFromParamOrUser(purpose: string, noteTitleArg: string = '', notesIn?: Array<TNote>): Promise<?TNote> {
  // Note: deliberately no try/catch so that failure can stop processing
  const startTime = new Date()
  let note: ?TNote
  let noteTitleArgIsCalendarNote: boolean = false
  logDebug('getNoteFromParamOrUser', `starting with purpose '${purpose}' / noteTitleArg '${noteTitleArg}' / with ${notesIn?.length ?? 0} notesIn`)

  // First try getting note from arg
  if (noteTitleArg != null && noteTitleArg !== '') {
    // Is this a note title from arg?
    // First check if its a special 'relative date', e.g. 'next month'
    const possDateStr = getDateStrFromRelativeDateString(noteTitleArg)
    if (possDateStr !== '') {
      noteTitleArgIsCalendarNote = true
      note = getOrMakeCalendarNote(possDateStr)
      if (note != null) {
        logDebug('getNoteFromParamOrUser', `Found match with relative date '${noteTitleArg}' = filename ${note?.filename ?? '(error)'}`)
        return note
      }
    }

    // Now check to see if the noteTitleArg is of the *form* of a Calendar note string
    if (dt.isValidCalendarNoteTitleStr(noteTitleArg)) {
      noteTitleArgIsCalendarNote = true
      logDebug('getNoteFromParamOrUser', `- Note is of the form of a Calendar note string. Will attempt to create it.`)

      // Test to see if we can get this calendar note
      note = getOrMakeCalendarNote(noteTitleArg)
      if (note) {
        logDebug('getNoteFromParamOrUser', `- Found Calendar note '${displayTitle(note)}'`)
        return note
      } else {
        logWarn('getNoteFromParamOrUser', `Couldn't find or make Calendar note with title '${noteTitleArg}'. Will suggest a work around to user.`)
        throw new Error(
          `I can't find Calendar note '${noteTitleArg}', and unfortunately I have tried and failed to create it for you.\nPlease create it by navigating to it, and adding any content, and then re-run this command.`,
        )
      }
    }

    // Now try to find wanted regular note, either from the last param or from DataStore (except from @Trash)
    logDebug('getNoteFromParamOrUser', `- Now will look for '${noteTitleArg}' in regular notes ...`)
    const notesToCheck = getNotesToCheck(notesIn)
    const matchingNotes = notesToCheck.filter((n) => n.title?.toLowerCase() === noteTitleArg.toLowerCase())
    if (matchingNotes.length > 0) {
      logDebug('getNoteFromParamOrUser', `Found ${matchingNotes.length} matching note(s) with title '${noteTitleArg}'. Will use first match.`)
      note = matchingNotes[0]
    } else {
      logDebug('getNoteFromParamOrUser', `Found no matching notes with title '${noteTitleArg}'.`)
    }
  } else {
    // We need to ask user to select from all notes
    // Preferably we'll use the last parameter, but if not calculate the list of notes to check
    const result = await chooseNoteV2(`Select note for ${purpose}`, notesIn, true, true, false, false)
    if (result != null && typeof result !== 'boolean') {
      note = result
      logDebug('getNoteFromParamOrUser', `- found note '${displayTitle(note)}'`)
    }
  }
  // Double-check we have a valid note
  if (!note) {
    // logError('getNoteFromParamOrUser', `Couldn't get note for a reason I can't understand.`)
    throw new Error("getNoteFromParamOrUser(): Couldn't get note for a reason I can't understand.")
  }

  logTimer('getNoteFromParamOrUser', startTime, `-> note '${displayTitle(note)}'`)
  return note
}

/**
 * Get the list of regular notes, either from the param or from DataStore (except from @Trash).
 * @param {Array<TNote>?} notesIn
 * @returns {Array<TNote>}
 */
function getNotesToCheck(notesIn?: Array<TNote>): Array<TNote> {
  if (notesIn) {
    return notesIn
  }
  return DataStore.projectNotes.filter((n) => !n.filename.startsWith('@Trash'))
}

/**
 * Get the relevant regular (not calendar) note (from any folder), or create the relevant regular note in the given folder.
 * Note: titles with # characters are stripped out first, as they are stripped out by NP when reporting a note.title
 * If it makes a new note, it will add the title first.
 * TODO: is this teamspace-aware?
 * @author @jgclark
 *
 * @param {string} noteTitle - title of note to look for
 * @param {string} noteFolder - folder to look in (must be full path or "/")
 * @param {boolean?} partialTitleToMatch - optional partial note title to use with a starts-with not exact match
 * @returns {Promise<TNote>} - note object
 */
export async function getOrMakeRegularNoteInFolder(noteTitle: string, noteFolder: string, partialTitleToMatch: string = ''): Promise<?TNote> {
  logDebug('note / getOrMakeRegularNoteInFolder', `starting with noteTitle '${noteTitle}' / folder '${noteFolder}' / partialTitleToMatch ${partialTitleToMatch}`)
  let existingNotes: $ReadOnlyArray<TNote> = []

  // If we want to do a partial match, see if matching note(s) have already been created (ignoring @Archive and @Trash)
  if (partialTitleToMatch) {
    const partialTestString = partialTitleToMatch.split('#').join('')
    const allNotesInFolder = getRegularNotesInFolder(noteFolder)
    existingNotes = allNotesInFolder.filter((f) => f.title?.startsWith(partialTestString))
    logDebug('note / getOrMakeRegularNoteInFolder', `- found ${existingNotes.length} existing partial '${partialTestString}' note matches`)
  } else {
    // Otherwise do an exact match on noteTitle
    const potentialNotes = DataStore.projectNoteByTitle(noteTitle, true, false) ?? []
    // now filter out wrong folders
    existingNotes = potentialNotes && noteFolder !== '/' ? potentialNotes.filter((n) => n.filename.startsWith(noteFolder)) : potentialNotes
    logDebug('note / getOrMakeRegularNoteInFolder', `- found ${existingNotes.length} existing '${noteTitle}' note(s)`)
  }

  if (existingNotes.length > 0) {
    logDebug('note / getOrMakeRegularNoteInFolder', `- first matching note filename = '${existingNotes[0].filename}'`)
    return existingNotes[0] // return the only or first match (if more than one)
  } else {
    logDebug('note / getOrMakeRegularNoteInFolder', `- found no existing notes, so will try to make one`)
    // no existing note, so need to make a new one
    const noteFilename = await DataStore.newNote(noteTitle, noteFolder)
    // NB: filename here = folder + filename
    if (noteFilename != null && noteFilename !== '') {
      logDebug('note / getOrMakeRegularNoteInFolder', `- newNote filename: ${String(noteFilename)}`)
      const note = await DataStore.projectNoteByFilename(noteFilename)
      if (note != null) {
        return note
      } else {
        logError('note / getOrMakeRegularNoteInFolder', `can't read new ${noteTitle} note`)
        return
      }
    } else {
      logError('note / getOrMakeRegularNoteInFolder', `empty filename of new ${noteTitle} note`)
      return
    }
  }
}

/**
 * Get or create the relevant calendar note, using any date string format (e.g. '20250726', '2025-07-26', or '2025-W30') or relative date string (e.g. 'next week').
 * TODO: make teamspace-aware
 * @author @jgclark
 *
 * @param {string} dateStrIn
 * @returns {TNote} - note object
 */
export function getOrMakeCalendarNote(dateStrIn: string): ?TNote {
  try {
    logDebug('NPnote/getOrMakeCalendarNote', `starting with dateStrIn '${dateStrIn}'`)
    let dateStrToUse = dateStrIn

    // Convert from relative date string if needed
    const possDateStr = getDateStrFromRelativeDateString(dateStrToUse)
    if (possDateStr !== '') {
      dateStrToUse = possDateStr
      logDebug('getNoteFromParamOrUser', `Found match with relative date '${dateStrIn}' =>  ${possDateStr}`)
    }

    // Convert from ISO to calendar filename format if needed
    if (dt.isDailyDateStr(dateStrToUse)) {
      dateStrToUse = dt.convertISOToYYYYMMDD(dateStrToUse)
    }

    if (!dt.isValidCalendarNoteFilenameWithoutExtension(dateStrToUse)) {
      throw new Error(`Invalid calendar date string: ${dateStrToUse}`)
    }

    const calendarNote: ?TNote = DataStore.calendarNoteByDateString(dateStrToUse)
    if (!calendarNote) {
      throw new Error(`Cannot find or make calendar note for ${dateStrIn}, for reasons I don't understand.`)
    }

    // If the note has no content -- which it will if the note hasn't been created before now -- set it to empty string
    if (!calendarNote?.content) {
      logWarn('NPnote/getOrMakeCalendarNote', `Calendar note ${dateStrToUse} has no defined content. Will set it to empty string.`)
      calendarNote.content = ''
    }
    return calendarNote
  } catch (err) {
    logError('NPnote/getOrMakeCalendarNote', `${err.name}: ${err.message}`)
    return null
  }
}

/**
 * Get the noteType of a note from its filename
 * TODO: update to support Teamspace notes?
 * @author @jgclark
 * @param {string} filename of either Calendar or Notes type
 * @returns {NoteType} Calendar | Notes
 */
export function getNoteTypeByFilename(filename: string): ?NoteType {
  // logDebug('note/getNoteTypeByFilename', `Started for '${filename}'`)
  const newNote = DataStore.noteByFilename(filename, 'Notes') ?? DataStore.noteByFilename(filename, 'Calendar')
  if (newNote != null) {
    // logDebug('note/getNoteTypeByFilename', `-> note '${displayTitle(newNote)}`)
    return newNote.type
  } else {
    logWarn('note/getNoteTypeByFilename', `-> couldn't find a note in either Notes or Calendar`)
    return null
  }
}

/**
 * True when `filename` is the archive root itself, or already inside that folder.
 * The default root is `@Archive`. Pass `archiveRootFolder` when archiving under another folder.
 * @param {string} filename
 * @param {string?} archiveRootFolder
 * @returns {boolean}
 */
export function isNoteAlreadyUnderArchiveRoot(filename: string, archiveRootFolder?: string): boolean {
  if (!filename) return false
  const trimmedRoot = (archiveRootFolder ?? '').trim().replace(/\/+$/, '')
  const root = trimmedRoot.length > 0 ? trimmedRoot : '@Archive'
  return filename === root || filename.startsWith(`${root}/`)
}

/**
 * Archive a note using its current folder, replicating the folder structure if needed.
 * If 'archiveRootFolder' is supplied, archive under that folder, otherwise default to the built-in @Archive folder.
 * A note already inside that archive root is left where it is, so the folder is not nested again.
 * @author @jgclark
 *
 * @param {CoreNoteFields} noteIn
 * @param {string?} archiveRootFolder optional; if not given, then use the built-in @Archive folder
 * @returns {string | void} newFilename, if success
 */
export function archiveNoteUsingFolder(note: CoreNoteFields, archiveRootFolder?: string): string | void {
  try {
    if (!note) {
      throw new Error('No note passed, so stopping.')
    }
    if (note.type === 'Calendar') {
      // Can't archive a Calendar note
      logWarn(pluginJson, 'archiveNoteUsingFolder(): Cannot archive a Calendar note, so stopping.')
      return
    }
    if (isNoteAlreadyUnderArchiveRoot(note.filename, archiveRootFolder)) {
      logWarn(pluginJson, `archiveNoteUsingFolder(): '${note.filename}' is already in the archive folder, so stopping.`)
      return
    }
    logDebug('archiveNoteUsingFolder', `Will archive Note '${displayTitle(note)} created at ${String(note.createdDate)}`)

    // Get note's current folder
    const currentFilename = note.filename
    const currentFolder = getFolderFromFilename(currentFilename)
    logDebug('archiveNoteUsingFolder', `- currentFolder: ${currentFolder}`)

    // Work out requested archived filename
    const archiveFolderToMoveTo = archiveRootFolder ? `${archiveRootFolder}/${currentFolder}` : `@Archive/${currentFolder}`
    logDebug('archiveNoteUsingFolder', `- archiveFolderToMoveTo: ${archiveFolderToMoveTo}`)

    // Check if this folder structure is already set up under @Archive

    // Move note to this new location.
    // (Handily, NP does the work of creating any necessary missing folders. No need to use DataStore.moveFolder here.)
    // Good news: creation date now doesn't change here
    const newFilename = DataStore.moveNote(currentFilename, archiveFolderToMoveTo)
    if (newFilename) {
      logDebug('archiveNoteUsingFolder', `- Note -> ${newFilename}`)
      return newFilename
    } else {
      throw new Error(`archiveNoteUsingFolder(): Failed when moving '${displayTitle(note)}' to folder ${archiveFolderToMoveTo}`)
    }
  } catch (error) {
    logError(pluginJson, error.message)
    return
  }
}

/**
 * Return count of number of open tasks/checklists in the content.
 * @param {string} content
 * @returns {number}
 */
export function numberOfOpenItemsInString(content: string): number {
  // Note: the following function calls DataStore under the hood, which is why it lives in this file.
  const RE_USER_OPEN_TASK_OR_CHECKLIST_MARKER_MULTI_LINE = formRegExForUsersOpenTasks(true)
  logDebug('numberOfOpenItems', String(RE_USER_OPEN_TASK_OR_CHECKLIST_MARKER_MULTI_LINE))
  const res = Array.from(content.matchAll(RE_USER_OPEN_TASK_OR_CHECKLIST_MARKER_MULTI_LINE))
  return res ? res.length : 0
}

/**
 * Character index at the start of the active body (first line after frontmatter / note title).
 * Use with `Editor.openNoteByFilename(..., highlightStart, highlightEnd, ...)` to open at the top of body content.
 *
 * @param {CoreNoteFields} note
 * @returns {number}
 */
export function getStartOfActiveContentCharIndex(note: CoreNoteFields): number {
  const startLine = findStartOfActivePartOfNote(note)
  return note.paragraphs[startLine]?.contentRange?.start ?? 0
}

/**
 * Scroll the open Editor to the start of the note's active body (after frontmatter).
 *
 * Use after bulk paragraph edits (`replaceSection`, `insertParagraph`, `note.content = …`) that leave
 * the view scrolled to the bottom. No-op if `note` is not the file open in Editor.
 *
 * @param {CoreNoteFields?} note - defaults to `Editor.note`
 */
export function scrollEditorToStartOfActiveNote(note?: CoreNoteFields): void {
  try {
    if (typeof Editor === 'undefined' || !Editor.note) return
    const noteToUse = note ?? Editor.note
    if (!noteToUse?.filename || noteToUse.filename !== Editor.note.filename) return
    const paras = Editor.paragraphs ?? noteToUse.paragraphs ?? []
    const startLine = findStartOfActivePartOfNote(({ ...(noteToUse: any), paragraphs: paras }: any))
    const charIndex = paras[startLine]?.contentRange?.start ?? 0
    Editor.highlightByIndex(charIndex, 0)
  } catch (err) {
    logDebug('NPnote/scrollEditorToStartOfActiveNote', err.message)
  }
}
