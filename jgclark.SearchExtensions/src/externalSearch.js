/* eslint-disable max-len */
// @flow
//-----------------------------------------------------------------------------
// Entry point to the SearchExtensions plugin from other plugins.
// Last updated 2026-12-19 for v3.0.0.b11 by @Claude
//-----------------------------------------------------------------------------

import pluginJson from '../plugin.json'
import type { resultOutputV3Type, TSearchOptions } from './searchHelpers'
import { applySearchOperatorsToOptions, getSearchSettingsForOtherPlugins, numberOfUniqueFilenames } from './searchHelpers'
import { runPluginExtendedSyntaxSearches, validateAndTypeSearchTerms
} from './pluginExtendedSyntaxHelpers'
import { runNPExtendedSyntaxSearches } from './NPExtendedSyntaxHelpers'
import { convertISODateFilenameToNPDayFilename, withinDateRange } from '@helpers/dateTime'
import { clo, logDebug, logInfo, logError, logWarn } from '@helpers/dev'
import { getDateStrForStartofPeriodFromCalendarFilename } from '@helpers/NPdateTime'
import { getSearchOperators } from '@helpers/search'

/**
 * Keep only results from Calendar notes that start within the date range, as the plugin's own search syntax does.
 * Needed because runNPExtendedSyntaxSearches() ignores fromDateStr and toDateStr.
 * @param {resultOutputV3Type} results
 * @param {string} fromDateStr YYYY-MM-DD or YYYYMMDD
 * @param {string} toDateStr YYYY-MM-DD or YYYYMMDD
 * @returns {resultOutputV3Type}
 */
function limitResultsToDateRange(results: resultOutputV3Type, fromDateStr: string, toDateStr: string): resultOutputV3Type {
  const from = convertISODateFilenameToNPDayFilename(fromDateStr)
  const to = convertISODateFilenameToNPDayFilename(toDateStr)
  const resultNoteAndLineArr = results.resultNoteAndLineArr.filter((r) => withinDateRange(getDateStrForStartofPeriodFromCalendarFilename(r.noteFilename), from, to))
  return {
    ...results,
    resultNoteAndLineArr,
    resultCount: resultNoteAndLineArr.length,
    resultNoteCount: numberOfUniqueFilenames(resultNoteAndLineArr),
    fullResultCount: resultNoteAndLineArr.length,
  }
}

/**
 * Entry point for extended search where all the parameters are supplied.
 * @param {string} searchString as a string with items separated by spaces, to suit taking from a search box.
 * @param {SearchOptions} searchOptions object for various settings
 */
export async function extendedSearch(
  searchString: string,
  searchOptions: TSearchOptions,
): Promise<?resultOutputV3Type> {
  try {
    // get relevant settings (or defaults, if this plugin isn't installed)
    const config = getSearchSettingsForOtherPlugins()
    logDebug(pluginJson, `Starting extendedSearch() with searchString: '${searchString}'`)
    clo(searchOptions, 'extendedSearch searchOptions:')
    const NPAdvancedSyntaxAvailable = NotePlan.environment.buildVersion >= 1429

    // Add config settings if not given
    if (searchOptions.caseSensitiveSearching != null) {
      config.caseSensitiveSearching = searchOptions.caseSensitiveSearching
    }
    if (searchOptions.fullWordSearching != null) {
      config.fullWordSearching = searchOptions.fullWordSearching
    }

    //---------------------------------------------------------
    // Call main extended search function
    // CommandBar.showLoading(true, `Searching ...`)
    await CommandBar.onAsyncThread()

    let results: ?resultOutputV3Type
    if (config.useNativeSearch && NPAdvancedSyntaxAvailable) {
      // Let 'source:' and 'sort:' operators override the options. But not 'is:', as the calling plugin may only be able to show certain types.
      const options: TSearchOptions = { ...searchOptions }
      applySearchOperatorsToOptions(getSearchOperators(searchString).filter((op) => !op.startsWith('is:')), options)
      results = await runNPExtendedSyntaxSearches(searchString, config, options)
      if (results && options.fromDateStr && options.toDateStr) {
        results = limitResultsToDateRange(results, options.fromDateStr, options.toDateStr)
      }
    } else {
      // Validate the search terms: an empty return means failure. There is error logging in the function.
      const validatedSearchTerms = await validateAndTypeSearchTerms(searchString, false)
      if (validatedSearchTerms == null || validatedSearchTerms.length === 0) {
        throw new Error(`These search terms aren't valid. Please see Plugin Console for details.`)
      }

      results = await runPluginExtendedSyntaxSearches(validatedSearchTerms, config, searchOptions)
    }

    await CommandBar.onMainThread()

    return results
  }
  catch (err) {
    logError(pluginJson, err.message)
    return null
  }
}
