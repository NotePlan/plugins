/* eslint-disable max-len */
// @flow
//-----------------------------------------------------------------------------
// Interactive commands for SearchExtensions plugin.
// Create list of occurrences of note paragraphs with specified strings, which can include #hashtags or @mentions, or other arbitrary strings (but not regex).
// Jonathan Clark
// Last updated 2026-12-19 for v3.0.0.b11 by @Claude
//-----------------------------------------------------------------------------

import pluginJson from '../plugin.json'
import { getDateRangeFromUser, getDateRangeFromSearchOptions } from './dateRanges'
import type { resultOutputV3Type, SearchConfig, TSearchOptions } from './searchHelpers'
import {
  applySearchOperatorsToOptions,
  applySyncOpenResultItemsIfNeeded,
  buildRefreshCallbackArgs,
  createFormattedResultLines,
  finaliseSpecificSearchResultNote,
  formSearchResultsHeadingLine,
  formSearchResultsMetadataLine,
  getNoteTypesFromString,
  getNoteTypesAsString,
  getParaTypesFromString,
  getParaTypesAsString,
  getSearchCommandName,
  getSearchSettings,
  insertOrReplaceMetadataLine,
  OPEN_PARA_TYPES,
  removeBodyH1IfTitleInFrontmatter,
  writeSearchResultsToNote,
} from './searchHelpers'
import { runPluginExtendedSyntaxSearches, validateAndTypeSearchTerms } from './pluginExtendedSyntaxHelpers'
import { runNPExtendedSyntaxSearches } from './NPExtendedSyntaxHelpers'
import { stringToTailwindColorName } from '@helpers/colors'
import { clo, JSP, logDebug, logError, logInfo, logTimer, logWarn } from '@helpers/dev'
import { createRunPluginCallbackUrl, displayTitle } from '@helpers/general'
import { removeSection, replaceSection, getNoteByFilename } from '@helpers/note'
import { setNoteFrontmatterAttributes } from '@helpers/NPFrontMatter'
import { getStartOfActiveContentCharIndex, scrollEditorToStartOfActiveNote } from '@helpers/NPnote'
import { noteOpenInEditor } from '@helpers/NPEditor'
import { getSearchOperators, isNPAdvancedSyntaxAvailable } from '@helpers/search'
import {
  chooseOption,
  getInputTrimmed,
  showMessage,
  showMessageYesNo
} from '@helpers/userInput'

//-------------------------------------------------------------------------------

// Destinations:
// If we remove all options to specify note title, then simplifies
// callback /non-Quick: arg0 fixed; 1=searchTerm; 2=dest 'refresh' ? ; arg
// user     /non-Quick: arg0 fixed; 1=searchTerm; 2=dest 'searchSpecificNote' ?
// callback /Quick:     0=noteTypes varies??; 1=searchTerm; 2=dest 'quick'; 3=paraTypes
// user     /Quick:     ditto

// Note: If a new entry function is added here, or the params are changed, then also update searchTriggers::refreshSavedSearch()

/**
 * Call the main function, searching over all notes.
 */
export async function searchOverAll(
  searchTermsArg?: string,
  _noteTypesAsStr?: string = '', // Note: value ignored, but here to make the x-callback system work
  paraTypesAsStr?: string = '',
  destinationArg?: string = 'searchSpecificNote',
): Promise<void> {
  const searchOptions: TSearchOptions = {
    noteTypesToInclude: ['notes', 'calendar'],
    foldersToInclude: [],
    paraTypesToInclude: getParaTypesFromString(paraTypesAsStr),
    originatorCommand: 'searchOverAll',
    commandNameToDisplay: 'Search over all notes',
  }
  await saveSearch(
    searchOptions,
    searchTermsArg,
    destinationArg
  )
}

/**
 * Call the main function, but requesting only Calendar notes be searched.
 */
export async function searchOverCalendar(
  searchTermsArg?: string,
  _noteTypesAsStr?: string = '', // Note: value ignored, but here to make the x-callback system work
  paraTypesAsStr?: string = '',
  destinationArg?: string = 'searchSpecificNote',
): Promise<void> {
  const searchOptions: TSearchOptions = {
    noteTypesToInclude: ['calendar'],
    foldersToInclude: [],
    paraTypesToInclude: getParaTypesFromString(paraTypesAsStr),
    originatorCommand: 'searchOverCalendar',
    commandNameToDisplay: 'Searching Calendar notes',
  }
  logDebug('searchOverCalendar', `starting with searchTermsArg=${searchTermsArg ?? ''} and destinationArg=${destinationArg ?? ''}`)
  await saveSearch(
    searchOptions,
    searchTermsArg,
    destinationArg)
}

/**
 * Call the main function, but requesting only Project notes be searched.
 */
export async function searchOverNotes(
  searchTermsArg?: string,
  _noteTypesAsStr?: string = '', // Note: value ignored, but here to make the x-callback system work
  paraTypesAsStr?: string = '',
  destinationArg?: string = 'searchSpecificNote'
): Promise<void> {
  const searchOptions: TSearchOptions = {
    noteTypesToInclude: ['notes'],
    foldersToInclude: [],
    paraTypesToInclude: getParaTypesFromString(paraTypesAsStr),
    originatorCommand: 'searchOverNotes',
    commandNameToDisplay: 'Searching all notes',
  }
  await saveSearch(
    searchOptions,
    searchTermsArg,
    destinationArg)
}

/**
 * Call the main function, searching over all open tasks, and sync (set block IDs) the results.
 */
export async function searchOpenTasks(
  searchTermsArg?: string,
  noteTypesAsStr?: string = 'both',
  _paraTypesAsStr?: string = '', // Note: value ignored, but here to make the x-callback system work
  destinationArg?: string = 'searchSpecificNote'
): Promise<void> {
  const searchOptions: TSearchOptions = {
    noteTypesToInclude: getNoteTypesFromString(noteTypesAsStr),
    foldersToInclude: [],
    paraTypesToInclude: [...OPEN_PARA_TYPES],
    originatorCommand: 'searchOpenTasks',
    commandNameToDisplay: 'Searching open tasks',
  }
  await saveSearch(
    searchOptions,
    searchTermsArg,
    destinationArg)
}

/**
 * Call the main function, searching over all notes, but using a fixed note for results
 */
export async function quickSearch(
  searchTermsArg?: string,
  noteTypesAsStr?: string = 'both',
  paraTypesAsStr?: string = '',
  destinationArg?: string = 'quick',
): Promise<void> {
  try {
  // logDebug('quickSearch', `starting with searchTermsArg=${searchTermsArg ?? ''}, paraTypesAsStr=${paraTypesAsStr ?? ''}, noteTypesAsStr=${noteTypesAsStr ?? ''}`)
  const searchOptions: TSearchOptions = {
    noteTypesToInclude: getNoteTypesFromString(noteTypesAsStr),
    foldersToInclude: [],
    paraTypesToInclude: getParaTypesFromString(paraTypesAsStr),
    originatorCommand: 'quickSearch',
    commandNameToDisplay: 'Searching',
  }
  await saveSearch(
    searchOptions,
    searchTermsArg,
      destinationArg,
    )
  }
  catch (err) {
    logError(pluginJson, `quickSearch: ${err.message}`)
  }
}

/**
 * Call the main function, searching over Calendar dates that fall within a period of time.
 */
export async function searchPeriod(
  searchTermsArg?: string,
  paraTypesAsStr?: string = '',
  _noteTypesAsStr?: string = 'calendar', // this value is ignored, as its only Calendar notes that make sense for this command
  destinationArg?: string = 'searchSpecificNote',
  fromDateArg?: string = '',
  toDateArg?: string = '',
): Promise<void> {
  logDebug('searchPeriod', `starting with searchTermsArg=${searchTermsArg ?? ''} with date range args '${fromDateArg}' to '${toDateArg}' and destinationArg=${destinationArg ?? ''}`)
  let fromDateStr = fromDateArg
  let toDateStr = toDateArg
  let _periodString: string
  let _periodAndPartStr: string
  // If we have neither fromDate and toDate, then ask user for them, ensuring we have at least one of them.
  if (!fromDateStr  && !toDateStr) {
    [fromDateStr, toDateStr, _periodString, _periodAndPartStr] = await getDateRangeFromUser()
    logDebug('searchPeriod', `- user requested date range '${fromDateStr}' to '${toDateStr}'`)
    if (fromDateStr > toDateStr) {
      throw new Error(`Stopping: fromDate ${fromDateStr} is after toDate ${toDateStr}`)
    }
    if (fromDateStr === '' && toDateStr === '') {
      fromDateStr = 'past'
    }
  }
  const searchOptions: TSearchOptions = {
    noteTypesToInclude: ['calendar'],
    foldersToInclude: [],
    paraTypesToInclude: getParaTypesFromString(paraTypesAsStr),
    originatorCommand: 'searchPeriod',
    commandNameToDisplay: 'Searching in period',
    destinationArg: destinationArg,
    fromDateStr: fromDateStr,
    toDateStr: toDateStr,
    useNativeSortOrder: false
  }
  await saveSearch(
    searchOptions,
    searchTermsArg,
    destinationArg
  )
}

/**------------------------------------------------------------------------
 * Run a search over all notes, saving the results in one of several locations.
 * Works interactively (if no arguments given) or in the background (using supplied arguments).
 * Called by interactive 'save search' commands, by /searchInPeriod command, or by x-callback.
 * Note: operates differently depending whether we're on NP v3.18.1+ or not:
 * - with earlier versions then more of the Plugin's extended syntax is available
 * - with 3.18.1+ then quite a lot of the Plugin's extended syntax and processing is unavailable, as NP now handles much of it more efficiently.
 * @author @jgclark
 *
 * @param {TSearchOptions} searchOptions an object holding a number of settings
 * @param {string?} searchTermsArg optional comma-separated list of search terms to search
 * @param {string?} destinationArg optional output desination indicator: 'current', 'searchSpecificNote', 'log'. (Default: 'searchSpecificNote' where relevant.)
*/
export async function saveSearch(
  searchOptions: TSearchOptions,
  searchTermsArg?: string,
  destinationArg?: string = 'searchSpecificNote',
): Promise<void> {
  try {
    const config = await getSearchSettings()
    const NPAdvancedSyntaxAvailable = isNPAdvancedSyntaxAvailable()
    logDebug(pluginJson, `Starting saveSearch() with searchTermsArg '${searchTermsArg ?? '(not supplied)'}', on NP build version ${String(NotePlan.environment.buildVersion)} and useNativeSearch? ${String(config.useNativeSearch)}`)
    // clo(searchOptions, 'saveSearch starting with searchOptions:')

    // destructure the searchOptions object, the long way
    // Get the noteTypes to include
    let noteTypesToInclude = searchOptions.noteTypesToInclude || ['calendar', 'notes']
    // Note: may be updated later if searchOperators are present
    
    // Set other searchOptions
    if (!('caseSensitiveSearching' in searchOptions)) {
      searchOptions.caseSensitiveSearching = config.caseSensitiveSearching
    }
    if (!('fullWordSearching' in searchOptions)) {
      searchOptions.fullWordSearching = config.fullWordSearching
    }
    if (!('foldersToInclude' in searchOptions)) {
      searchOptions.foldersToInclude = []
    }
    if (!('foldersToExclude' in searchOptions)) {
      searchOptions.foldersToExclude = config.foldersToExclude
    }
    if (!('originatorCommand' in searchOptions)) {
      searchOptions.originatorCommand = ''
    }
    const originatorCommand = searchOptions.originatorCommand ?? ''
    if (!('commandNameToDisplay' in searchOptions)) {
      searchOptions.commandNameToDisplay = 'Searching'
    }
    logDebug('saveSearch', `- originatorCommand = '${originatorCommand}'`)

    const commandNameToDisplay = searchOptions.commandNameToDisplay ?? 'Searching'

    // work out if we're being called non-interactively (i.e. via x-callback) by seeing whether originatorCommand is not empty
    // Note: now checking destinationArg instead (below)
    // const calledNonInteractively = (originatorCommand === '')
    // logDebug('saveSearch', `- called ${calledNonInteractively ? 'NON-' : ''}interactively`)

    // Get the search terms, either from argument supplied, or by asking user
    let termsToMatchStr = ''
    if (searchTermsArg) {
      // from argument supplied
      termsToMatchStr = searchTermsArg
      logDebug('saveSearch', `- arg1 -> search terms [${termsToMatchStr}]`)
    }
    else {
      // ask user
      const newTerms = (NPAdvancedSyntaxAvailable)
        ? await getInputTrimmed(`Enter search term(s)`, 'OK', commandNameToDisplay, config.defaultSearchTerms)
        : await getInputTrimmed(`Enter search term(s) separated by spaces or commas. (You can use +term, -term and !term as well, and search for phrases by enclosing them in double-quotes.)`, 'OK', commandNameToDisplay, config.defaultSearchTerms)
      if (typeof newTerms === 'boolean') {
        // i.e. user has cancelled
        logInfo('saveSearch', `User has cancelled operation.`)
        CommandBar.showLoading(false)
        return
      }
      termsToMatchStr = newTerms
      logDebug('saveSearch', `user -> search terms [${termsToMatchStr}]`)
    }

    // Get the paraTypes to include
    const paraTypesToInclude: Array<ParagraphType> = searchOptions.paraTypesToInclude || []
    logDebug('saveSearch', `- arg3 -> para types '${paraTypesToInclude.toString()}'`)

    // Set up shared variables
    let searchTermsRepStr = ''
    let periodString = ''
    let periodAndPartStr = ''
    let fromDateStr = ''
    let toDateStr = ''
    let newerMethodResultsProm: resultOutputV3Type
    let olderMethodResultsProm: resultOutputV3Type

    // Now do the relevant processing for different versions of NP
    if (config.useNativeSearch && NPAdvancedSyntaxAvailable) {
      logDebug('saveSearch', `Will use newer NP extended syntax`)
      const searchOperators = (termsToMatchStr)
        ? getSearchOperators(termsToMatchStr) // Note: this will include any date: range operators
        : []

      if (searchOperators) {
        logDebug('saveSearch', `- searchOperators: [${String(searchOperators)}]`)
        applySearchOperatorsToOptions(searchOperators, searchOptions)
        noteTypesToInclude = searchOptions.noteTypesToInclude || noteTypesToInclude
      }
    
      // If we have a date range passed in (rather than specified as search operators in the search string), then add it to the search terms
      logDebug('saveSearch', `- date range? ${String('fromDateStr' in searchOptions)} and ${String('toDateStr' in searchOptions)}`)
      if (('fromDateStr' in searchOptions) && ('toDateStr' in searchOptions)) {
        termsToMatchStr = `date:${String(searchOptions.fromDateStr)}-${String(searchOptions.toDateStr)} ${termsToMatchStr}`
      } else if ('fromDateStr' in searchOptions) {
        termsToMatchStr = `date:${String(searchOptions.fromDateStr)} ${termsToMatchStr}`
      } else if ('toDateStr' in searchOptions) {
        termsToMatchStr = `date:past-${String(searchOptions.toDateStr)} ${termsToMatchStr}`
      }
      searchTermsRepStr = termsToMatchStr

      //---------------------------------------------------------
      // Search using search() API via JGC modified search helpers to suit NP 3.18.1 extended search syntax
      CommandBar.showLoading(true, `${commandNameToDisplay} for [${searchTermsRepStr}]`)
      await CommandBar.onAsyncThread()

      // $FlowFixMe[incompatible-exact] Note: deliberately no await: this is resolved later
      newerMethodResultsProm = runNPExtendedSyntaxSearches(termsToMatchStr, config, searchOptions)

      await CommandBar.onMainThread()
    }

    if (!config.useNativeSearch || config._runComparison || !NPAdvancedSyntaxAvailable) {
      // NP Advanced Syntax not available, or we want to compare results
      logDebug('saveSearch', `Will use older Plugin extended syntax`)

      // Validate the search terms: an empty return means failure. There is error logging in the function.
      const validatedSearchTerms = await validateAndTypeSearchTerms(termsToMatchStr, true)
      if (validatedSearchTerms == null || validatedSearchTerms.length === 0) {
        await showMessage(`These search terms aren't valid. Please see Plugin Console for details.`)
        return
      }

      // If we have a blank search term, then double-check user wants to do this
      if (validatedSearchTerms.length === 1 && validatedSearchTerms[0].term === '') {
        const res = await showMessageYesNo('No search terms specified. Are you sure you want to run a potentially very long search?')
        if (res === 'No') {
          logDebug('saveSearch', 'User has cancelled search')
          return
        }
      }
    
      searchTermsRepStr = `'${validatedSearchTerms.map(term => term.termRep).join(' ')}'`.trim() // Note: we normally enclose in [] but here need to use '' otherwise NP Editor renders the link wrongly

      // Work out time period to cover (if wanted)
      if (('fromDateStr' in searchOptions) || ('toDateStr' in searchOptions)) {
        const hasFromDate = Boolean(searchOptions.fromDateStr)
        const hasToDate = Boolean(searchOptions.toDateStr)
        if (hasFromDate || hasToDate) {
          [fromDateStr, toDateStr, periodString, periodAndPartStr] = getDateRangeFromSearchOptions(searchOptions)
          logDebug('saveSearch', `Time period from searchOptions: ${periodAndPartStr}`)
        } else {
          [fromDateStr, toDateStr, periodString, periodAndPartStr] = await getDateRangeFromUser()
          logDebug('saveSearch', `Time period from user: ${periodAndPartStr}`)
        }
        if (fromDateStr > toDateStr) {
          throw new Error(`Stopping: fromDate ${fromDateStr} is after toDate ${toDateStr}`)
        }
      }

      //---------------------------------------------------------
      // Search using search() API via JGC extended search helpers in this plugin
      CommandBar.showLoading(true, `${commandNameToDisplay} for [${searchTermsRepStr}]...`)
      await CommandBar.onAsyncThread()

      // $FlowFixMe[incompatible-exact] Note: deliberately no await: this is resolved later
      olderMethodResultsProm = runPluginExtendedSyntaxSearches(validatedSearchTerms, config, searchOptions)
      await CommandBar.onMainThread()
    }

    //---------------------------------------------------------
    // While the search goes on, work out where to save this summary
    let destination = ''
    if (originatorCommand === 'quickSearch') {
      destination = 'quick'
    }
    else if (destinationArg != null && destinationArg !== '') {
      destination = destinationArg
    }
    else if (config.autoSave) {
      // Config asks to save automatically to 'searchSpecificNote'
      destination = 'searchSpecificNote'
    }
    else {
      // else ask user
      const labelString = `🖊 Create/update note ${searchTermsRepStr} ${config.searchHeading} ${periodString ? `'${periodString}' ` : ' '}in folder '${config.folderToStore}'`
      // destination = await chooseOption(
      destination = await chooseOption(
        `Where should I save the [${searchTermsRepStr}] search results${periodString ? ` for ${periodString}` : ''}?`,
        [
          { label: labelString, value: 'searchSpecificNote' },
          { label: '🖊 Append/update your current note', value: 'current' },
          { label: '📋 Write to plugin console log', value: 'log' },
          { label: '❌ Cancel', value: 'cancel' },
        ],
        'searchSpecificNote',
      )
    }
    logDebug('saveSearch', `destination = ${destination}, started with originatorCommand = ${originatorCommand ?? 'undefined'}`)

    //---------------------------------------------------------
    // End of main work started above: resolve the promises
    let resultSetToUse: ?resultOutputV3Type
    let resultSetForComparison: ?resultOutputV3Type

    logDebug('saveSearch', `before promises resolve`)
    if (!NPAdvancedSyntaxAvailable) {
      resultSetToUse = await olderMethodResultsProm
    } else {
      if (config.useNativeSearch) {
        resultSetToUse = await newerMethodResultsProm
        if (config._runComparison) {
          resultSetForComparison = await olderMethodResultsProm
        }
      } else {
        resultSetToUse = await olderMethodResultsProm
      }
    }
    CommandBar.showLoading(false)

    // Run a comparison check, if wanted
    if (config._runComparison) {
      if (resultSetToUse && resultSetForComparison) {
        if (resultSetToUse.resultCount === resultSetForComparison.resultCount) {
          logInfo('', `✅ NP Extended (${resultSetToUse.resultCount}) === Plugin Extended (${resultSetForComparison.resultCount})`)
        } else {
          logWarn('saveSearch', `NP Extended (${resultSetToUse.resultCount}) !== Plugin Extended (${resultSetForComparison.resultCount})`)
        }
      } else {
        logWarn('saveSearch', `We want to run a comparison check, but one or other method didn't return results.`)
      }
    }
    logDebug('saveSearch', `after comparison check`)

    if (resultSetToUse) {
      resultSetToUse = await applySyncOpenResultItemsIfNeeded(resultSetToUse, config)
      if (resultSetToUse.resultCount === 0) {
        logDebug('saveSearch', `No results found for search [${searchTermsRepStr}]`)
        await showMessage(`No results found for search [${searchTermsRepStr}] with your current settings.`)
      }
    } else {
      throw new Error(`Couldn't get results found for search [${searchTermsRepStr}]. Please check the Plugin Console for details.`)
    }

    //---------------------------------------------------------
    // Do output
    // logDebug('saveSearch', 'reached do output stage')
    // const searchTermsRepStr = `'${resultSet.searchTermsRepArr.join(' ')}'`.trim() // Note: we normally enclose in [] but here need to use '' otherwise NP Editor renders the link wrongly

    // Create the x-callback URL for the refresh action
    const callbackFromDateStr = fromDateStr || searchOptions.fromDateStr || ''
    const callbackToDateStr = toDateStr || searchOptions.toDateStr || ''
    const refreshCommandName = getSearchCommandName(originatorCommand)
    const refreshCallbackArgs = buildRefreshCallbackArgs(
      originatorCommand,
      termsToMatchStr,
      getNoteTypesAsString(noteTypesToInclude),
      getParaTypesAsString(paraTypesToInclude),
      callbackFromDateStr,
      callbackToDateStr,
    )
    const xCallbackURL = createRunPluginCallbackUrl('jgclark.SearchExtensions', refreshCommandName, refreshCallbackArgs)

    switch (destination) {
      case 'searchSpecificNote': {
        await writeToSearchSpecificNote(config, resultSetToUse, periodAndPartStr, xCallbackURL)
        break
      }

      case 'quick': {
        await writeToQuickSearchNote(config, resultSetToUse, xCallbackURL)
        break
      }

      case 'log': {
        writeToLog(config, resultSetToUse, searchTermsRepStr)
        break
      }

      case 'cancel': {
        logInfo('saveSearch', `User cancelled this command`)
        break
      }

      case 'refresh': {
        // Re-run from a dedicated search-results note: update that note (not just "current") so
        // frontmatter title and intro metadata stay in sync with the results section.
        const refreshSearchTermsRepStr = resultSetToUse.searchTermsStr ?? '?'
        const requestedTitle = `[${refreshSearchTermsRepStr}] ${config.searchHeading}${periodAndPartStr ? ` for ${periodAndPartStr}` : ''}`
        const editorNote = Editor.note
        const editorTitle = editorNote ? displayTitle(editorNote) : ''
        const isDedicatedResultsNote = editorTitle === requestedTitle
          || (editorTitle.startsWith(`[${refreshSearchTermsRepStr}]`) && editorTitle.includes(config.searchHeading))

        if (isDedicatedResultsNote) {
          await writeToSearchSpecificNote(config, resultSetToUse, periodAndPartStr, xCallbackURL)
        } else {
          writeSearchResultsToCurrentNote(config, resultSetToUse, xCallbackURL)
        }
        break
      }

      default: { // i.e. 'current'
        writeSearchResultsToCurrentNote(config, resultSetToUse, xCallbackURL)
        break
      }
    }
  }
  catch (err) {
    logError('saveSearch', JSP(err))
  }
}

async function writeToSearchSpecificNote(
  config: SearchConfig, resultSetToUse: resultOutputV3Type, periodAndPartStr: string, xCallbackURL: string
): Promise<void> {
  // Full title (e.g. `[#watercolour] (Search Results)`) goes in frontmatter, not the body H1.
  // Note: If no results, and the search results note hasn't already been created, then don't create it just for empty results. But do update it if it already exists.
  const searchTermsRepStr = resultSetToUse.searchTermsStr ?? '?'
  const requestedTitle = `[${searchTermsRepStr}] ${config.searchHeading}${periodAndPartStr ? ` for ${periodAndPartStr}` : ''}`

  // When the results note is open, write via Editor so paragraph edits persist in the UI
  const targetNote = (Editor.note && displayTitle(Editor.note) === requestedTitle) ? Editor : null

  // Get/make note, and then replace the search term's block (if already present) or append.
  const noteFilename = await writeSearchResultsToNote(config, resultSetToUse, requestedTitle, xCallbackURL, true, true, targetNote)
  logDebug('saveSearch/writeToSearchSpecificNote', `- written to filename '${noteFilename}'`)

  if (resultSetToUse.resultCount === 0) {
    logDebug('saveSearch/writeToSearchSpecificNote', `- no results, so not opening results note ${noteFilename}`)
  } else {
    if (noteOpenInEditor(noteFilename)) {
      logDebug('saveSearch/writeToSearchSpecificNote', `- note ${noteFilename} already open in an editor window`)
      // scrollEditorToStartOfActiveNote is also called from writeSearchResultsToNote
    } else {
      // Open at start of body content (metadata line), not scrolled to bottom of results
      const resultsNote = getNoteByFilename(noteFilename)
      const charIndex = resultsNote ? getStartOfActiveContentCharIndex(resultsNote) : 0
      logDebug('saveSearch/writeToSearchSpecificNote', `- opening note ${noteFilename} in a split window at char ${charIndex}`)
      await Editor.openNoteByFilename(noteFilename, false, charIndex, charIndex, true)
    }
  }
}

async function writeToQuickSearchNote(
  config: SearchConfig, resultSetToUse: resultOutputV3Type, xCallbackURL: string
): Promise<void> {
  // Write to the same 'Quick Search Results' note (or whatever the user's setting is)
  // Delete the note's contents and re-write each time.
  // *Does* need to include a subhead with search term + result count, as title is fixed.
  const noteFilename = await writeSearchResultsToNote(config, resultSetToUse, config.quickSearchResultsTitle, xCallbackURL, false, false)

  // Open the results note in a split window, even if there are no results
  logDebug('saveSearch/writeToQuickSearchNote', `- filename to open in split: ${noteFilename}`)
  if (noteOpenInEditor(noteFilename)) {
    logDebug('saveSearch/writeToQuickSearchNote', `- note ${noteFilename} already open in an editor window`)
  } else {
    const resultsNote = getNoteByFilename(noteFilename)
    const charIndex = resultsNote ? getStartOfActiveContentCharIndex(resultsNote) : 0
    logDebug('saveSearch/writeToQuickSearchNote', `- opening note ${noteFilename} in a split window at char ${charIndex}`)
    await Editor.openNoteByFilename(noteFilename, false, charIndex, charIndex, true)
  }
}

function writeToLog(
  config: SearchConfig, resultSetToUse: resultOutputV3Type, searchTermsRepStr: string
): void {
  const headingMarker = '#'.repeat(config.headingLevel)
  const resultOutputLines: Array<string> = createFormattedResultLines(resultSetToUse, config)
  logInfo('saveSearch/writeToLog', `${headingMarker} ${searchTermsRepStr} (${resultSetToUse.resultCount} results)`)
  logInfo('saveSearch/writeToLog', resultOutputLines.join('\n'))
}

/**
 * Update search results in the current Editor note. We won't write an overarching title, but will add a section heading.
 * For each search term result set, replace the search term's block (if already present) or append.
 * @author @jgclark
 *
 * @param {SearchConfig} config
 * @param {resultOutputV3Type} resultSet object
 * @param {string} xCallbackURL URL to cause a 'refresh' of this command
 */
function writeSearchResultsToCurrentNote(
  config: SearchConfig, resultSetToUse: resultOutputV3Type, xCallbackURL: string
): void {
  try {
    if (resultSetToUse.resultCount === 0) {
      logInfo('saveSearch/writeSearchResultsToCurrentNote', `No results found for search [${resultSetToUse.searchTermsStr}].`)
      return
    }

    const currentNote = Editor.note ? Editor : null
    if (currentNote == null) {
      throw new Error(`No note is open to save search results to.`)
    }

    const thisResultHeading = formSearchResultsHeadingLine(resultSetToUse)
    const thisMetadataLine = formSearchResultsMetadataLine(resultSetToUse, xCallbackURL)

    // Remove section from note using 2 different possible formats
    const olderResultHeadingStart1 = `'${resultSetToUse.searchTermsStr}'`
    logDebug('saveSearch/writeSearchResultsToCurrentNote', `Will try to remove section '${olderResultHeadingStart1}' from current note`)
    const _res1 = removeSection(currentNote, olderResultHeadingStart1)
    const olderResultHeadingStart2 = `${resultSetToUse.searchTermsStr}`
    logDebug('saveSearch/writeSearchResultsToCurrentNote', `Will try to remove section '${olderResultHeadingStart2}' from current note`)
    const _res2 = removeSection(currentNote, olderResultHeadingStart2)

    logDebug('saveSearch/writeSearchResultsToCurrentNote', `Will replace section '${thisResultHeading}' with new content`)
    const resultOutputLines: Array<string> = createFormattedResultLines(resultSetToUse, config)
    replaceSection(currentNote, thisResultHeading, thisResultHeading, config.headingLevel, `${resultOutputLines.join('\n')}`)

    insertOrReplaceMetadataLine(currentNote, config, thisMetadataLine)

    const searchTermsRepStr = resultSetToUse.searchTermsStr ?? '?'
    const requestedTitle = `[${searchTermsRepStr}] ${config.searchHeading}`
    const editorTitle = displayTitle(currentNote)
    if (editorTitle === requestedTitle
      || (editorTitle.startsWith(`[${searchTermsRepStr}]`) && editorTitle.includes(config.searchHeading))) {
      finaliseSpecificSearchResultNote(Editor.note ?? currentNote, requestedTitle)
    }

    // Set note's icon
    setNoteFrontmatterAttributes(currentNote, { icon: 'magnifying-glass', 'icon-color': stringToTailwindColorName(thisResultHeading) })
    removeBodyH1IfTitleInFrontmatter(Editor.note ?? currentNote, requestedTitle)
    scrollEditorToStartOfActiveNote(currentNote)
    logDebug('saveSearch/writeSearchResultsToCurrentNote', `Finished writing to current note.`)
  }
  catch (err) {
    logError('saveSearch/writeSearchResultsToCurrentNote', err.message)
  }
}
