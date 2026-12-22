// @flow
//-----------------------------------------------------------------------------
// Generate search results for the Dashboard
// Last updated 2026-12-19 for v2.8.0.b2 by @Claude
//-----------------------------------------------------------------------------

import pluginJson from '../plugin.json'
import { extendedSearch } from '../../jgclark.SearchExtensions/src/externalSearch'
import { getSearchSettingsForOtherPlugins, isInFolders } from '../../jgclark.SearchExtensions/src/searchHelpers'
import type { noteAndLine, TSearchOptions } from '../../jgclark.SearchExtensions/src/searchHelpers'
import { XCALLBACK_SEARCH_FILTER_OPTIONS, WEBVIEW_WINDOW_ID } from './constants'
import { savedSearch1 } from './demoData'
import type { TDashboardSettings, TSearchFilterOptions, TSearchPanelOptions, TSection, TSectionItem } from './types'
import {
  createSectionItemObject,
  getDashboardSettings,
  isLineDisallowedByIgnoreTerms,
  makeDashboardParas,
  mergeSections,
  setPluginData,
} from './dashboardHelpers'
import { getActivePerspectiveName, loadPerspectiveDefsFromPluginSettings } from './perspectiveHelpers'
import { getCurrentlyAllowedFolders } from './perspectivesShared'
import { withTemplatesFolderAlwaysExcluded } from './templateFolderExclusion'
import { stringListOrArrayToArray } from '@helpers/dataManipulation'
import { filenameIsInFuture, getTodaysDateHyphenated, includesScheduledFutureDate } from '@helpers/dateTime'
import { JSP, clo, logDebug, logError, logInfo, logTimer, logWarn } from '@helpers/dev'
import { getFolderFromFilename } from '@helpers/folders'
import { getHeadingHierarchyForThisPara } from '@helpers/headings'
import { getGlobalSharedData } from '@helpers/HTMLView'
import { getNoteByFilename } from '@helpers/note'

//-----------------------------------------------------------------

/**
 * Get the folders that all searches leave out, from the 'Folders to exclude from searches' setting.
 * @param {TDashboardSettings} config
 * @returns {Array<string>} without any trailing slashes
 */
function getFoldersExcludedFromSearch(config: TDashboardSettings): Array<string> {
  return stringListOrArrayToArray(config.foldersToExcludeFromSearch, ',')
    .map((folder) => folder.replace(/\/+$/, ''))
    .filter((folder) => folder !== '')
}

/**
 * Get the folders to ask the search to leave out, so that it only covers the folders the current Perspective allows.
 * Needed because DataStore.search() only matches whole folder names, whereas the Perspective settings are partial matches (e.g. 'Home' for 'Home Areas').
 * A folder that isn't allowed, but has a subfolder that is, can't be left out here, and nor can the root folder. So getSearchResults() checks each result as well.
 * @param {TDashboardSettings} config
 * @returns {Array<string>} just the topmost folders, as their subfolders are left out with them
 */
function getFoldersNotInPerspective(config: TDashboardSettings): Array<string> {
  const allowedFolders = getCurrentlyAllowedFolders(config)
  const foldersToLeaveOut = DataStore.folders.filter((f) => f !== '/' && !allowedFolders.some((allowed) => allowed === f || allowed.startsWith(`${f}/`)))
  return foldersToLeaveOut.filter((f) => !foldersToLeaveOut.some((other) => f.startsWith(`${other}/`)))
}

/**
 * Build SearchExtensions options from Dashboard settings (Perspective folders, checklist filter, etc.).
 * Shared by startSearch and SEARCH section refresh.
 * @param {TDashboardSettings} config
 * @param {TSearchFilterOptions} filterOptions
 * @param {string} noteTypesToIncludeStr
 * @param {string} fromDateStr
 * @param {string} toDateStr
 * @returns {TSearchOptions}
 */
export function buildDashboardSearchOptions(
  config: TDashboardSettings,
  filterOptions: TSearchFilterOptions,
  noteTypesToIncludeStr: string = 'notes, calendar',
  fromDateStr: string = '',
  toDateStr: string = '',
): TSearchOptions {
  const perspectiveFoldersToExclude = filterOptions.applyCurrentFilteringToSearch ? getFoldersNotInPerspective(config) : []
  const foldersToExclude = [...new Set([...perspectiveFoldersToExclude, ...getFoldersExcludedFromSearch(config)])]
  const noteTypesToIncludeArr: Array<string> = noteTypesToIncludeStr === 'both' ? ['notes', 'calendar'] : stringListOrArrayToArray(noteTypesToIncludeStr, ',')
  const SEConfig = getSearchSettingsForOtherPlugins()
  const caseSensitiveSearching = SEConfig?.caseSensitiveSearching ?? false
  const fullWordSearching = SEConfig?.fullWordSearching ?? false
  logInfo('buildDashboardSearchOptions', `- from SearchExtensions config: caseSensitiveSearching: ${String(caseSensitiveSearching)}, fullWordSearching: ${String(fullWordSearching)}`)
  return {
    noteTypesToInclude: noteTypesToIncludeArr,
    paraTypesToInclude: config.ignoreChecklistItems ? ['open', 'scheduled'] : ['open', 'scheduled', 'checklist', 'checklistScheduled'],
    foldersToInclude: [], // as foldersToExclude covers this
    foldersToExclude: foldersToExclude,
    caseSensitiveSearching: caseSensitiveSearching,
    fullWordSearching: fullWordSearching,
    fromDateStr: fromDateStr,
    toDateStr: toDateStr ? toDateStr : filterOptions.dontSearchFutureItems ? getTodaysDateHyphenated() : '',
  }
}

/**
 * Run an ad-hoc search, using the choices made in the Search panel, or else XCALLBACK_SEARCH_FILTER_OPTIONS and the Search Extensions settings.
 * Shared by externallyStartSearch and SEARCH section refresh. The choices are kept on the returned section, so that a refresh can re-use them.
 * @param {string} searchTerms
 * @param {TDashboardSettings} config
 * @param {?TSearchPanelOptions} panelOptions - null/undefined when the search didn't come from the Search panel
 * @param {string?} noteTypesToIncludeStr - ignored if panelOptions given
 * @param {string?} fromDateStr
 * @param {string?} toDateStr
 * @returns {Promise<Array<TSection>>}
 */
export async function runDashboardSearch(
  searchTerms: string,
  config: TDashboardSettings,
  panelOptions?: ?TSearchPanelOptions,
  noteTypesToIncludeStr: string = 'notes, calendar',
  fromDateStr: string = '',
  toDateStr: string = '',
): Promise<Array<TSection>> {
  if (!panelOptions) {
    const searchOptions = buildDashboardSearchOptions(config, XCALLBACK_SEARCH_FILTER_OPTIONS, noteTypesToIncludeStr, fromDateStr, toDateStr)
    return await getSearchResults(searchTerms, config, searchOptions, XCALLBACK_SEARCH_FILTER_OPTIONS)
  }

  const { noteTypesToInclude, applyCurrentFilteringToSearch, dontSearchFutureItems, caseSensitiveSearching, fullWordSearching } = panelOptions
  const filterOptions: TSearchFilterOptions = { applyCurrentFilteringToSearch, dontSearchFutureItems }
  const searchOptions: TSearchOptions = {
    ...buildDashboardSearchOptions(config, filterOptions, noteTypesToInclude.join(','), fromDateStr, toDateStr),
    caseSensitiveSearching,
    fullWordSearching,
    hideProgress: true, // the Search panel shows progress itself
  }
  const sections = await getSearchResults(searchTerms, config, searchOptions, filterOptions)
  return sections.map((section) => ({ ...section, searchPanelOptions: panelOptions }))
}

/**
 * Start a new search and open its section. For use by the Dashboard window, x-callbacks or other plugins.
 * @param {string} searchTermsArg space-separated search terms, using the extended syntax as if entered in a search box
 * @param {string?} noteTypesToIncludeStr (optional, default is 'notes, calendar')
 * @param {string?} fromDateStr start date for calendar notes as ISO string (optional, default is empty)
 * @param {string?} toDateStr end date for calendar notes as ISO string (optional, default is empty)
 * @param {?TSearchPanelOptions} panelOptions choices from the Search panel (internal use only: not available to x-callbacks)
 */
export async function externallyStartSearch(
  searchTermsArg: string,
  noteTypesToIncludeStr: string = 'notes, calendar',
  fromDateStr: string = '',
  toDateStr: string = '',
  panelOptions?: ?TSearchPanelOptions,
): Promise<void> {
  const config: TDashboardSettings = await getDashboardSettings()
  clo(config, 'externallyStartSearch: config:')
  logInfo('externallyStartSearch', `- starting search with searchTermsArg: "${searchTermsArg}" ${(panelOptions ?? XCALLBACK_SEARCH_FILTER_OPTIONS).applyCurrentFilteringToSearch ? 'WITH' : 'WITHOUT'} Perspective filtering`)

  // Mark busy before the slow search so task clicks stay queued until results land.
  // Without this, the WebView lock expired after 30s and the click was sent into a still-running search and lost.
  await setPluginData({ refreshing: ['SEARCH'] }, `Starting search for [${String(searchTermsArg)}]`)
  try {
    // Start a search
    const newSections = await runDashboardSearch(searchTermsArg, config, panelOptions, noteTypesToIncludeStr, fromDateStr, toDateStr)

    // Add the new section(s) to the existing sections
    const reactWindowData = await getGlobalSharedData(WEBVIEW_WINDOW_ID)
    const pluginData = reactWindowData.pluginData
    const existingSections = pluginData.sections
    const mergedSections = mergeSections(existingSections, newSections)
    const updates: TAnyObject = { sections: mergedSections, refreshing: false }
    await setPluginData(updates, `Finished getSearchResults for [${String(searchTermsArg)}]`)
  } catch (error) {
    logError('externallyStartSearch', error.message)
    await setPluginData({ refreshing: false }, 'Search failed; clearing spinner')
  }
}

/**
 * Get search results from all items in NP (constrained by searchOptions).
 * Note: this is not quite the same as getting saved search results -- see below for that.
 * @param {string} searchTermsStr
 * @param {TDashboardSettings} config
 * @param {SearchOptions} searchOptions
 * @param {TSearchFilterOptions} filterOptions
 * @returns {Array<TSection>} new section(s) for search results
 */
export async function getSearchResults(
  searchTermsStr: string,
  config: TDashboardSettings,
  searchOptions: TSearchOptions,
  filterOptions: TSearchFilterOptions,
): Promise<Array<TSection>> {
  try {
    const thisSectionCode = 'SEARCH'
    const sections: Array<TSection> = []
    logInfo('getSearchResults', `---------- Getting (non-saved) Search results for section ${thisSectionCode} ------------`)
    logInfo('getSearchResults', `- setting basic searchOptions ${filterOptions.applyCurrentFilteringToSearch ? 'WITH' : 'WITHOUT'} Perspective filtering'}`)
    // clo(searchOptions, 'getSearchResults: searchOptions:')
    const startTime = new Date() // for timing only
    const maxInSection = config.maxItemsToShowInSection

    // Main search call to jgclark.SearchExtensions, that includes Perspective folder-level filtering, and item-defeating, but it doesn't cover ignoring certain sections within a note.
    const searchResultSet = await extendedSearch(searchTermsStr, searchOptions)
    if (!searchResultSet) {
      logError('getSearchResults', 'extendedSearch returned null/undefined')
      return []
    }
    const searchTermsRep = searchResultSet.searchTermsStr
    const excludedFolders = getFoldersExcludedFromSearch(config)
    const resultNALs: Array<noteAndLine> = (searchResultSet.resultNoteAndLineArr ?? [])
      // The search was asked to leave these folders out, but NotePlan's API doesn't say whether that covers subfolders
      .filter((r) => !isInFolders(r.noteFilename, excludedFolders))
    logDebug('getSearchResults', `- found ${resultNALs.length} items from [${searchTermsRep}]`)
    logTimer('getSearchResults', startTime, `- finished search for [${searchTermsRep}]`)

    logInfo('getSearchResults', `- ignoreItemsWithTerms: [${config.ignoreItemsWithTerms}]`)

    // Iterate and write items for the section
    const allowedFolders = filterOptions.applyCurrentFilteringToSearch ? getCurrentlyAllowedFolders(config) : []
    let itemCount = 0
    const items: Array<TSectionItem> = []
    for (const rnal of resultNALs) {
      const thisID = `${thisSectionCode}-${itemCount}`
      // resultNALs is an array of noteAndLine objects, not paragraphs. We need to go and find the paragraph from the noteAndLine object
      let thisPara: TParagraph
      try {
        thisPara = getParagraphFromSearchResult(rnal)
      } catch (error) {
        // e.g. calendar events and reminders (which 'source:' can ask for) don't have a note
        logWarn('getSearchResults', `- skipping result: ${error.message}`)
        continue
      }
      let keepItem = true

      // If wanted, check regular notes are in a folder the Perspective allows (see getFoldersNotInPerspective() for why this is needed)
      if (filterOptions.applyCurrentFilteringToSearch && thisPara.note?.type === 'Notes' && !allowedFolders.includes(getFolderFromFilename(rnal.noteFilename))) {
        keepItem = false
      }

      // If wanted, now apply rest of Perpsective filtering: is paragraph in a disallowed section header?
      if (filterOptions.applyCurrentFilteringToSearch && config.ignoreItemsWithTerms !== '') {
        logInfo('getSearchResults', `- applying Perspective filtering to item {${thisPara.content}}`)
        if (isLineDisallowedByIgnoreTerms(thisPara.content, config.ignoreItemsWithTerms)) {
          logInfo('getSearchResults', `- ignoring item {${thisPara.content}} as it  because it contains a disallowed term`)
          keepItem = false
        }
        // Additionally apply to calendar headings in this note
        // Now using getHeadingHierarchyForThisPara() to apply to all H4/H3/H2 headings in the hierarchy for this para
        if (config.applyIgnoreTermsToCalendarHeadingSections) {
          const theseHeadings = getHeadingHierarchyForThisPara(thisPara)
          for (const thisHeading of theseHeadings) {
            if (isLineDisallowedByIgnoreTerms(thisHeading, config.ignoreItemsWithTerms)) {
              logInfo('getSearchResults', `- ignoring item {${thisPara.content}} as it under disallowed heading '${thisHeading}'`)
              keepItem = false
            }
          }
        }
      }

      // If wanted, filter out future items from the search results, to catch items from regular notes as well as calendar notes
      if (filterOptions.dontSearchFutureItems) {
        // First ignore items that contain a future date
        if (includesScheduledFutureDate(thisPara.content)) {
          // logDebug('getSearchResults', `- skipping future item {${thisPara.content}}`)
          keepItem = false
        }
        // Then ignore items from future notes
        if (filenameIsInFuture(rnal.noteFilename)) {
          // logDebug('getSearchResults', `- skipping item {${thisPara.content}} from future note ${rnal.noteFilename}`)
          keepItem = false
        }
      }

      // If we get here, then we still want this result, so make it a dashboard para and add it to the items array
      if (keepItem) {
        const thisDashboardPara = makeDashboardParas([thisPara])[0]
        // for TEST:
        if (itemCount < 3) {
          clo(thisDashboardPara, `para ${itemCount}:`)
        }
        items.push(createSectionItemObject(thisID, thisSectionCode, thisDashboardPara))
        itemCount++
      }
    }

    // Apply limit to set of ordered results if necessary.
    // Note: We apply some limiting here, in case there are hundreds of items. There is also display filtering in the Section component via useSectionSortAndFilter.
    const itemsLimited = itemCount > maxInSection
      ? items.slice(0, maxInSection)
      : items
    logDebug('getSearchResults', `- after limit, now ${itemsLimited.length} of ${itemCount} items will be passed to React`)
    logTimer('getSearchResults', startTime, `- finished post-search processing`)

    // If there are no items, then we need to show a message instead of an empty section
    if (items.length === 0) {
      let message = `No results found for search [${searchTermsStr}]`
      // Say so if only one type of note was searched
      const noteTypes = searchOptions.noteTypesToInclude ?? []
      if (noteTypes.length === 1) {
        if (noteTypes[0] === 'calendar') message += ' in Calendar notes'
        if (noteTypes[0] === 'notes') message += ' in Regular notes'
      }
      if (config.usePerspectives && filterOptions.applyCurrentFilteringToSearch) {
        const perspectiveSettings = await loadPerspectiveDefsFromPluginSettings()
        const perspectiveName = getActivePerspectiveName(perspectiveSettings)
        message += ` filtered by '${perspectiveName}' Perspective`
      }
      items.push({
        ID: `${thisSectionCode}-Empty`,
        sectionCode: thisSectionCode,
        itemType: 'noSearchResults',
        message: message,
      })
    }

    let sectionDescription = `{countWithLimit} results for [${searchTermsStr}]`
    if (searchOptions.fromDateStr) {
      sectionDescription += ` from ${searchOptions.fromDateStr}`
    }
    if (searchOptions.toDateStr) {
      sectionDescription += ` to ${searchOptions.toDateStr}`
    }

    const section: TSection = {
      ID: thisSectionCode,
      name: 'Search',
      showSettingName: 'showSearchSection',
      sectionCode: thisSectionCode,
      description: sectionDescription,
      FAIconClass: 'fa-regular fa-fw fa-search',
      sectionTitleColorPart: 'SearchSectionColor',
      sectionItems: itemsLimited,
      totalCount: itemCount,
      generatedDate: new Date(),
      showColoredBackground: true,
      searchTerms: searchTermsStr,
      actionButtons: [
        {
          actionName: 'closeSearchSection',
          actionPluginID: `${pluginJson['plugin.id']}`,
          tooltip: 'Close this Search section',
          display: '<i class= "fa-solid fa-circle-xmark"></i> ',
          actionParam: 'SEARCH',
          postActionRefresh: [],
        },
      ],
      isReferenced: false,
    }
    sections.push(section)

    logTimer('getSearchResults', startTime, `- found ${itemCount} items from [${searchTermsRep}]`)
    return sections
  } catch (error) {
    logError('getSearchResults', `ERROR: ${error.message}`)
    return []
  }
}

/**
 * Get saved search results from all items in NP (constrained by searchOptions).
 * TODO: This is not yet complete or used, but the structure is for future expansion.
 * @param {TDashboardSettings} config
 * @param {boolean} useDemoData (optional, default is false)
 * @returns {Array<TSection>} new section(s) for search results
 */
export async function getSavedSearchResults(
  // searchTermsArg: string,
  // searchOptions: TSearchOptions,
  config: TDashboardSettings,
  useDemoData: boolean = false,
): Promise<Array<TSection>> {
  try {
    const thisSectionCode = 'SAVEDSEARCH'
    const sections: Array<TSection> = []
    // const config: TDashboardSettings = await getDashboardSettings()
    // const NPSettings = getNotePlanSettings()
    logInfo('getSavedSearchResults', `---------- Getting Saved Search results for section ${thisSectionCode} ${useDemoData ? 'with DEMO data ' : ''}------------`)
    // clo(searchOptions, 'getSavedSearchResults: searchOptions:')
    let itemCount = 0
    const items: Array<TSectionItem> = []
    let searchTermsStr: string = '?'
    let searchTermsRep: string = '?'
    const startTime = new Date() // for timing only
    const maxInSection = config.maxItemsToShowInSection

    // TODO: rework this, as with function above.
    const searchOptions: TSearchOptions = {
      noteTypesToInclude: ['notes', 'calendar'],
      paraTypesToInclude: config.ignoreChecklistItems ? ['open', 'scheduled'] : ['open', 'scheduled', 'checklist', 'checklistScheduled'],
      caseSensitiveSearching: false,
      fullWordSearching: true,
      foldersToInclude: config.includedFolders ? stringListOrArrayToArray(config.includedFolders, ',') : [],
      foldersToExclude: withTemplatesFolderAlwaysExcluded(config.excludedFolders ? stringListOrArrayToArray(config.excludedFolders, ',') : []),
      fromDateStr: '',
      toDateStr: '',
    }

    if (useDemoData) {
      // $FlowFixMe[incompatible-type]
      items.push(...savedSearch1.items)
      itemCount = items.length
      searchTermsStr = savedSearch1.name
      searchTermsRep = savedSearch1.rep
    } else {
      // TODO: This is not yet complete or used, but the structure is for future expansion.
      return []

      // // Sort out searchOptions
      // const searchTermsStr = searchTermsArg
      // // extend given search terms with the current term(s) to filter out as extra -term(s)
      // const currentIgnoreTermsArr = stringListOrArrayToArray(config.ignoreItemsWithTerms, ',')
      // const extendedSearchTerms = `${searchTermsStr} -${currentIgnoreTermsArr.join(' -')}`

      // // If dontSearchFutureItems is true, then we need to add an end date filter (of today) to the search terms (which covers which calendar notes are included)
      // logDebug('getSavedSearchResults', `- config.dontSearchFutureItems: ${String(config.dontSearchFutureItems)}`)
      // if (config.dontSearchFutureItems) {
      //   searchOptions.toDateStr = getTodaysDateHyphenated()
      //   logDebug('getSavedSearchResults', `- searchOptions.toDateStr: ${String(searchOptions.toDateStr)}`)
      // }
      // // Filter out future items from the search results, to catch items from regular notes as well as calendar notes
      // // TODO: ...

      // // Main search call to jgclark.SearchExtensions, that includes Perspective folder-level filtering, and item-defeating, but it doesn't cover ignoring certain sections within a note.
      // const searchResultSet: resultOutputType = await extendedSearch(extendedSearchTerms, searchOptions)
      // const searchTermsRep = searchResultSet.searchTermsRepArr.join(' ')
      // const resultNALs: Array<noteAndLine> = searchResultSet.resultNoteAndLineArr
      // logDebug('getSavedSearchResults', `- found ${resultNALs.length} items from [${searchTermsRep}]`)

      // // Iterate and write items for the section
      // resultNALs.map((rnal) => {
      //   const thisID = `${thisSectionCode}-${itemCount}`
      //   // resultNALs is an array of noteAndLine objects, not paragraphs. We need to go and find the paragraph from the noteAndLine object
      //   const thisParagraph = getParagraphFromSearchResult(rnal)

      //   // TODO: Now test to see if this paragraph is in a disallowed section header
      //   if (true) {
      //     const thisDashboardPara = makeDashboardParas([thisParagraph])[0]
      //     if (itemCount < 3) {
      //       clo(thisDashboardPara, `para ${itemCount}:`)
      //     }
      //     items.push(createSectionItemObject(thisID, thisSectionCode, thisDashboardPara))
      //     itemCount++
      //   }
      // })
      // itemCount += items.length

      // logTimer('getSavedSearchResults', startTime, `- finished search for [${searchTermsRep}]`)
    }
    // Apply limit to set of ordered results if necessary.
    // Note: We apply some limiting here, in case there are hundreds of items. There is also display filtering in the Section component via useSectionSortAndFilter.
    const itemsLimited = itemCount > maxInSection
      ? items.slice(0, maxInSection)
      : items
    logDebug('getSearchResults', `- after limit, now ${itemsLimited.length} of ${itemCount} items will be passed to React`)
    logTimer('getSearchResults', startTime, `- finished post-search processing`)

    // If there are no items, then we need to show a message instead of an empty section
    if (items.length === 0) {
      let message = `No results found for search [${searchTermsStr}]`
      if (config.usePerspectives) {
        const perspectiveSettings = await loadPerspectiveDefsFromPluginSettings()
        const perspectiveName = getActivePerspectiveName(perspectiveSettings)
        const perspectiveDisplayName = (perspectiveName === '-') ? 'default' : `'${perspectiveName}'`
        message += ` filtered by ${perspectiveDisplayName} Perspective`
      }
      items.push({
        ID: `${thisSectionCode}-Empty`,
        sectionCode: thisSectionCode,
        itemType: 'noSearchResults',
        message: message,
      })
    }

    let sectionDescription = `{count} results for [${searchTermsStr}]`
    if (searchOptions.fromDateStr) {
      sectionDescription += ` from ${searchOptions.fromDateStr}`
    }
    if (searchOptions.toDateStr) {
      sectionDescription += ` to ${searchOptions.toDateStr}`
    }

    const section: TSection = {
      ID: thisSectionCode,
      name: 'Saved Search',
      showSettingName: 'showSearchSection', // TODO(later): This will probably change to showQuickSearchSection if we have multiple saved search sections.
      sectionCode: thisSectionCode,
      description: sectionDescription,
      FAIconClass: 'fa-regular fa-fw fa-search',
      sectionTitleColorPart: 'SearchSectionColor',
      sectionItems: itemsLimited,
      totalCount: itemCount,
      generatedDate: new Date(),
      isReferenced: false,
      showColoredBackground: true,
      actionButtons: [
        {
          actionName: 'closeSearchSection',
          actionPluginID: `${pluginJson['plugin.id']}`,
          tooltip: 'Close this Search section',
          display: '<i class= "fa-solid fa-circle-xmark"></i> ',
          actionParam: 'SEARCH', // TODO: Will need to be smarter if we have multiple 'SAVEDSEARCH' sections
          postActionRefresh: [],
        },
      ],
    }
    sections.push(section)

    logTimer('getSavedSearchResults', startTime, `- found ${itemCount} items from [${searchTermsRep}]`)
    return sections
  } catch (error) {
    logError('getSavedSearchResults', `ERROR: ${error.message}`)
    return []
  }
}

/**
 * Get the para from the noteAndLine object.
 * Prefer the open Editor when that note is focused -- DataStore note cache / search index can lag
 * behind an in-progress edit (e.g. user reordered words, then SEARCH refresh ran).
 * Note: this is not an efficient way of working, but it works with the current Search Extensions code.
 * @param {noteAndLine} rnal
 * @returns {TParagraph}
 */
function getParagraphFromSearchResult(rnal: noteAndLine): TParagraph {
  if (Editor?.filename === rnal.noteFilename && Array.isArray(Editor.paragraphs) && Editor.paragraphs[rnal.index]) {
    return Editor.paragraphs[rnal.index]
  }
  const theNote = getNoteByFilename(rnal.noteFilename) // helper function works for both notes and calendar notes
  if (!theNote) {
    throw new Error(`getParagraphFromSearchResult: note not found: ${rnal.noteFilename}`)
  }
  const thePara = theNote.paragraphs[rnal.index]
  if (!thePara) {
    throw new Error(`getParagraphFromSearchResult: no paragraph at line index ${rnal.index} found in ${rnal.noteFilename}`)
  }
  return thePara
}
