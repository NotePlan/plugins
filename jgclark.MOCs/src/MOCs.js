// @flow
//-----------------------------------------------------------------------------
// Last updated 2026-12-28 for v0.4.0 by @jgclark with Claude
//-----------------------------------------------------------------------------

import moment from 'moment/min/moment-with-locales'
import pluginJson from '../plugin.json'
import { countTermMatches, isInSpecialFolder, isWholeWordMatch } from './MOCHelpers'
import { clo, logDebug, logError, logInfo, logWarn, timer } from '@helpers/dev'
import {  getFolderFromFilename } from '@helpers/folders'
import { createRunPluginCallbackUrl, displayTitle } from '@helpers/general'
import { replaceSection } from '@helpers/note'
import { getOrMakeRegularNoteInFolder } from '@helpers/NPnote'
import { noteOpenInEditor } from '@helpers/NPEditor'
import {
  chooseFolder,
  getInput,
  showMessage,
  showMessageYesNo,
} from '@helpers/userInput'

//-------------------------------------------------------------------------------

const pluginID = 'jgclark.MOCs'

export type headingLevelType = 1 | 2 | 3 | 4 | 5
export type MOCsConfigType = {
  matchWholeWords: boolean,
  foldersToExclude: Array<string>,
  headingLevel: headingLevelType,
  headingPrefix: string,
  resultPrefix: string,
  resultSortOrder: string,
  showEmptyOccurrences: boolean,
}

/**
 * Get config settings using Config V2 system. (Have now removed support for Config V1.)
 *
 * @return {MOCsConfigType} object with configuration
 */
export async function getMOCsSettings(): Promise<any> { // want to use 'Promise<MOCsConfigType>' but too many Flow problems result
  logDebug(pluginJson, `Start of getMOCsSettings()`)
  try {
    // Get settings using ConfigV2
    const v2Config: MOCsConfigType = await DataStore.loadJSON(`../${pluginID}/settings.json`)
    clo(v2Config, `${pluginID} settings:`)

    if (v2Config == null || Object.keys(v2Config).length === 0) {
      throw new Error(`Cannot find settings for '${pluginID}' plugin`)
    }
    return v2Config
  } catch (err) {
    logError(pluginJson, `${err.name}: ${err.message}`)
  }
}

/**
 * Make or update a Map of Content note
 * Updated to allow use by x-callback, and therefore to have a 'refresh' pseudo-button in MOCs.
 * @author @jgclark
 * @param {string?} filenameArg optional filename of MOC to write to
 * @param {string?} termsArg optional comma-settings list of search term(s) to use
 */
export async function makeMOC(filenameArg?: string, termsArg?: string): Promise<void> {
  try {
    // get relevant settings
    const config: MOCsConfigType = await getMOCsSettings()
    let termsToMatch: Array<string> = []
    let termsToMatchStr = ''
    let noteFilename = ''
    let note: ?TNote
    let requestedTitle: string

    // If we have 2 passed arguments, then use those instead of asking the user.
    // This allows use by x-callback, and therefore to have a 'refresh' pseudo-button in MOCs.
    // If we both arguments, then use those
    if (filenameArg !== undefined && termsArg !== undefined) {
      noteFilename = filenameArg
      termsToMatch = Array.from(termsArg.split(','))
      termsToMatchStr = termsArg
      logDebug(pluginJson, `- called with 2 args: filename '${noteFilename}' / strings '${termsToMatchStr}'`)
      note = DataStore.projectNoteByFilename(noteFilename)
      if (note == null) {
        logError(pluginJson, `Can't get new note (filename: ${noteFilename})`)
        await showMessage('There was an error getting the new note ready to write')
        return
      }
    }
    else {
      // Get details interactively from user
      // Get strings to search for
      const newTerms = await getInput(`Enter search term (or comma-separated set of terms)`, 'OK', `Make MOC`, '')
      if (typeof newTerms === 'boolean') {
        // i.e. user has cancelled
        logDebug(pluginJson, `User has cancelled operation.`)
        return
      } else {
        termsToMatch = Array.from(newTerms.split(','))
        termsToMatchStr = newTerms
      }
      logDebug('makeMOC', `makeMOC: looking for '${String(termsToMatch)}' over all notes:`)

      // Get note title + folder to write to
      const res2 = await getInput(`What do you want to call this note?`, 'OK', 'Make MOC', `${newTerms} MOC`)
      if (typeof res2 === 'boolean') {
        // i.e. user has cancelled
        logWarn('makeMOC', `User has cancelled operation.`)
        return
      } else {
        requestedTitle = res2
      }

      // Check to see if note already exists (in active notes, not Archive or Trash). If so, reuse it. Otherwise ask for location for new note.
      let folderName
      const possibleNotes = DataStore.projectNoteByTitle(requestedTitle, true, false) ?? []
      if (possibleNotes.length === 0) {
        folderName = await chooseFolder(`Which folder do you want to store this MOC in?`, false, true)
        if (typeof folderName === 'boolean') {
          // i.e. user has cancelled
          logWarn('makeMOC', `User has cancelled operation.`)
          return
        }
        // Make the note
        note = await getOrMakeRegularNoteInFolder(requestedTitle, folderName)
      } else {
        note = possibleNotes[0]
        folderName = getFolderFromFilename(note.filename)
        logDebug('makeMOC', `Found ${possibleNotes.length} existing '${requestedTitle}' notes, so will re-use the first of those, from folder ${folderName}`)
      }
    }

    if (note == null) {
      logError('makeMOC', `Can't get new note (filename: ${noteFilename})`)
      await showMessage('There was an error getting the new note ready to write to')
      return
    }
    const noteToUse = note
    noteFilename = noteToUse.filename
    logDebug('makeMOC', `Will write MOC to note '${displayTitle(note)}'`)

    // Add an x-callback link under the title to allow this MOC to be re-created
    const xCallbackURL = createRunPluginCallbackUrl('jgclark.MOCs', 'make MOC', [noteToUse.filename, termsToMatchStr])
    const xCallbackLine = `[🔄 Click to refresh](${xCallbackURL})`
    // Either replace the existing line that starts the same way, or insert a new line after the title, so as not to disrupt any other section headings
    const line1content = (noteToUse.paragraphs.length >= 2) ? noteToUse.paragraphs[1].content : ''
    // logDebug('makeMOC', `line 1 of ${String(noteToUse.paragraphs.length)}: <${line1content}>`)
    if (line1content?.includes('[🔄 Click to refresh](noteplan://x-callback-url/')) {
      noteToUse.paragraphs[1].content = xCallbackLine
      noteToUse.updateParagraph(noteToUse.paragraphs[1])
      // logDebug('makeMOC', `- updated xcallback at line 1`)
    } else {
      noteToUse.insertParagraph(xCallbackLine, 1, 'text')
      // DataStore.updateCache(note)
      // logDebug('makeMOC', `- inserted xcallback at line 1`)
    }
    // logDebug('makeMOC', `line 1 of ${String(noteToUse.paragraphs.length)}: <${noteToUse.paragraphs[1].content}>`)

    // Main loop: find entries and then decide whether to add or not
    // Find matches in this set of notes

    for (const term of termsToMatch) {
      CommandBar.showLoading(true, `Searching for ${term} ...`)
      const startTime = new Date()
      const searchTerm = term.trim()
      const headingToUse = `${(config.headingPrefix) ? `${config.headingPrefix} ` : ''}${searchTerm}`
      const outputArray = []
      // V2 method using later search API, to ensure it works for chinese characters
      let results = await DataStore.search(searchTerm, ['notes'], [], config.foldersToExclude)
      logDebug('makeMOC', `- found ${results.length} matches for [${searchTerm}]`)

      // If matchWholeWords is true, then now filter out those that don't align to word boundaries
      if (config.matchWholeWords) {
        results = results.filter((t) => isWholeWordMatch(searchTerm, t.content))
        logDebug('makeMOC', `- after matchWholeWords,  ${results.length} matches for [${searchTerm}]`)
      }

      // Cast: TParagraph.note is declared nullable, but a search result always comes from a note. Arrays are invariant, so the whole
      // array has to be cast, not each element.
      const resultNotes: Array<TNote> = ((results.map((r) => r.note): any): Array<TNote>)
      if (resultNotes.length > 0) {
        // dedupe results by making and unmaking it into a set
        let uniqNotes = resultNotes.filter((noteToUse, index, self) =>
          index === self.findIndex((t) => (
            t.filename === noteToUse.filename
          ))
        )
        logDebug('makeMOC', `-> ${uniqNotes.length} different notes`)
        // remove this output note. (Test on filename, as requestedTitle isn't set when refreshing.) Also remove notes in special folders.
        uniqNotes = uniqNotes.filter((n) => n.filename !== noteFilename && !isInSpecialFolder(n.filename, NotePlan.environment.templateFolder))

        // Sort by whatever the user's setting says
        switch (config.resultSortOrder) {
          case 'alphabetical':
            uniqNotes.sort((a, b) => (displayTitle(a).toUpperCase() < displayTitle(b).toUpperCase() ? -1 : 1))
            break
          case 'createdDate':
            uniqNotes.sort((a, b) => (a.createdDate > b.createdDate ? -1 : 1))
            break
          case 'matchCount': {
            // Most occurrences of the search term first; where equal, then alphabetical
            const matchCounts: Map<string, number> = new Map()
            for (const r of results) {
              const filename = r.note?.filename ?? ''
              matchCounts.set(filename, (matchCounts.get(filename) ?? 0) + countTermMatches(searchTerm, r.content, config.matchWholeWords))
            }
            uniqNotes.sort((a, b) => {
              const countDiff = (matchCounts.get(b.filename) ?? 0) - (matchCounts.get(a.filename) ?? 0)
              return countDiff !== 0 ? countDiff : displayTitle(a).toUpperCase() < displayTitle(b).toUpperCase() ? -1 : 1
            })
            break
          }
          default: // updatedDate
            uniqNotes.sort((a, b) => (a.changedDate > b.changedDate ? -1 : 1))
            break
        }

        const uniqTitles = uniqNotes.map((r) => displayTitle(r))

        logDebug('makeMOC', `- ${uniqTitles.length} results for '${searchTerm}' in ${timer(startTime)}`)
        CommandBar.showLoading(false)

        if (uniqTitles.length > 0) {
          let myn: string | boolean
          if (requestedTitle !== undefined) {
            // Decide whether to add this section
            myn = await showMessageYesNo(`There are ${uniqTitles.length} matches for '${searchTerm}'. Shall I add them?`, ['Yes', 'No', 'Cancel'], `Make MOC: ${requestedTitle}`)
            if (typeof myn === 'boolean' || myn === 'Cancel') {
              // i.e. user has cancelled
              logDebug('makeMOC', `User has cancelled operation.`)
              return
            }
          } else {
            myn = 'Yes'
          }
          if (myn === 'Yes') {
            // prepare each line to be added to the output
            for (let i = 0; i < uniqTitles.length; i++) {
              outputArray.push(`${config.resultPrefix} [[${uniqTitles[i]}]]`)
            }
            // Write new lines to end of active section of note
            replaceSection(noteToUse, headingToUse, headingToUse, config.headingLevel, outputArray.join('\n'))

            // Add/update Frontmatter for the note (if 3.18.1 or later)
            if (NotePlan.environment.buildVersion >= 1419) {
            noteToUse.updateFrontmatterAttributes([
              { key: "icon", value: "map-location-dot" },
                { key: "iconColor", value: "orange-700" },
                { key: "generated", value: `${moment().format('YYYY-MM-DD HH:mm:ss')}` },
              ])
            }
          }
        } else {
          if (config.showEmptyOccurrences) {
            // await replaceContentUnderHeading(noteToUse, headingToUse, `No notes found`, true, config.headingLevel)
            replaceSection(noteToUse, headingToUse, headingToUse, config.headingLevel, `No notes found`)
          } else {
            logWarn('makeMOC', `- no matches for search term '${searchTerm}'`)
          }
        }
      } else {
        CommandBar.showLoading(false)
        if (config.showEmptyOccurrences) {
          replaceSection(noteToUse, headingToUse, headingToUse, config.headingLevel, `No notes found`)
        } else {
          logWarn('makeMOC', `- no matches for search term '${searchTerm}'`)
        }
      }
    }

    logDebug(pluginJson, `Written results to note '${noteFilename}'`)
    // Open the newly-written MOC note
    if (noteOpenInEditor(noteFilename)) {
      logDebug(pluginJson, `- note ${noteFilename} already open in an editor window`)
    } else {
      // Open the results note in a new split window
      await Editor.openNoteByFilename(noteFilename, false, 0, 0, true)
    }
  }
  catch (err) {
    logError(pluginJson, `makeMOC(): ${err.message}'`)
  }
}
