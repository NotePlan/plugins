// @flow
//-----------------------------------------------------------------------------
// Helper functions for Tidy plugin
// Jonathan Clark
// Last updated 2026-11-30 for v1.23.0, @jgclark
//-----------------------------------------------------------------------------

import pluginJson from '../plugin.json'
import moment from 'moment/min/moment-with-locales'
import { castStringFromMixed } from '@helpers/dataManipulation'
import { clo, logDebug, logError, logInfo, logWarn } from '@helpers/dev'
import { runSyncWorkOnAsyncThread } from '@helpers/NPThreads'
import { usersVersionHas } from '@helpers/NPVersions'
import { findEndOfActivePartOfNote } from '@helpers/paragraph'

//------------------------------------------------------------------------------
// Get settings

const pluginID = 'np.Tidy'

export type TidyConfig = {
  rootNotesToIgnore: Array<string>,
  listFoldersToExclude: Array<string>,
  justRemoveFromChecklists: boolean,
  matchType: string,
  ignoreFutureCalendarNotes: boolean,
  stripAllEmptyLines: boolean,
  numDays: number,
  conflictedNoteFilename: string,
  doubledNoteFilename: string,
  duplicateNoteFilename: string,
  duplicateHeadingsNoteFilename: string,
  titleProblemsNoteFilename: string,
  embeddedMediaProblemsNoteFilename: string,
  missingDailyNotesNoteFilename: string,
  stubsNoteFilename: string,
  removeFoldersToExclude: Array<string>,
  runRemoveBlankNotes: boolean,
  runConflictFinderCommand: boolean,
  runGenerateRepeatsCommand: boolean,
  savePreviousVersion: boolean,
  runDuplicateFinderCommand: boolean,
  runDuplicateHeadingsCommand: boolean,
  runTitleProblemsCommand: boolean,
  runEmbeddedMediaProblemsCommand: boolean,
  runFileRootNotesCommand: boolean,
  runRemoveOrphansCommand: boolean,
  runRemoveDoneMarkersCommand: boolean,
  runRemoveDoneTimePartsCommand: boolean,
  runRemoveEmptyElementsFromRecentNotesCommand: boolean,
  runRemoveSectionFromRecentNotesCommand: boolean,
  removeTriggersFromRecentCalendarNotes: boolean,
  removeTodayTagsFromCompletedTodos: boolean,
  moveTopLevelTasksInEditor: boolean,
  moveTopLevelTasksHeading: string,
  runSilently: boolean,
  _logLevel: string,
}

/**
 * Get config settings using Plugin settings system.
 * @return {TidyConfig} object with configuration
 */
export async function getSettings(): Promise<any> {
  // logDebug(pluginJson, `Start of getSettings()`)
  try {
    // Get settings
    const config: TidyConfig = await DataStore.loadJSON(`../${pluginID}/settings.json`)
    // clo(config, `${pluginID} settings:`)

    if (config == null || Object.keys(config).length === 0) {
      throw new Error(`Cannot find settings for '${pluginID}' plugin`)
    }

    return config
  } catch (err) {
    logError(pluginJson, `${err.name}: ${err.message}`)
    return null // for completeness
  }
}

/**
 * Run supplied regex against supplied list of notes and return matched paragraphs.
 * @author @jgclark
 * @param {Array<TNote>} notesIn list of notes to process
 * @param {RegExp} regexIn to test with
 * @returns {Array<TParagraph> | void} list of paras (or void if none)
 */
export function returnRegexMatchedParas(notesIn: Array<TNote>, regexIn: RegExp): Array<TParagraph> | void {
  try {
    logDebug('returnRegexMatchedParas', `Starting for ${String(notesIn.length)} notes and RegExp /${String(regexIn)}/`)
    let matchedParas: Array<TParagraph> = []
    let matchCount = 0
    for (const thisNote of notesIn) {
      const { paragraphs, title, type } = thisNote
      // $FlowFixMe[invalid-compare]
      if (thisNote === null || paragraphs === null) {
        let lineCount = paragraphs.length
        // check if the last paragraph is undefined, and if so delete it from our copy
        // $FlowFixMe[invalid-compare]
        if (paragraphs[lineCount] === null) {
          lineCount--
        }

        // Go through each line in the active part of the file
        let n = 0
        for (const p of paragraphs) {
          const thisLine = p.content

          // test if matches this regex
          if (regexIn.test(thisLine)) {
            logDebug('returnRegexMatchedParas', `- matched ${n}:  ${thisLine}`)
            matchCount++
            matchedParas.push(p)
          }
          n++
        }
      }
    }
    if (matchCount === 0) {
      logDebug('returnRegexMatchedParas', 'No matched paragraphs found')
    } else {
      logDebug('returnRegexMatchedParas', 'Found ${matchCount} matched paragraphs')
    }
    return matchedParas
  } catch (error) {
    logError(`${pluginJson}/returnRegexMatchedParas`, error.message)
  }
}

/**
 * Show value/total as a percent (limiting number of digits of precision shown) of form 'value term (%)' (or if 0, then just '0 term')
 * @param {number} value
 * @param {number} total
 * @param {string} term (optional) term to use
 * @returns {string}
 */
export function percentWithTerm(value: number, total: number, term: string): string {
  if (total === 0) {
    return `invalid% ${term}`
  }
  if (value === 0) {
    return `${value.toLocaleString()} ${term}`
  }
  const locale = getLocale({})
  const intlOptions = { maximumFractionDigits: 1, minimumSignificantDigits: 2, maximumSignificantDigits: 2 }
  // $FlowFixMe[incompatible-type]
  const percentStr = ((value / total) * 100).toLocaleString(locale, intlOptions)
  return `${value.toLocaleString(locale)} ${term} (${percentStr}%)`
}

// Get locale: if blank in settings then get from NP environment (from 3.3.2)
// or if not available default to 'en-US'
/**
 * Run a synchronous scan off the main thread.
 * NotePlan 3.21.3+ uses `runSyncWorkOnAsyncThread` (`CommandBar.runOnAsyncThread`).
 * Earlier versions keep `onAsyncThread` / `onMainThread`, which these scans already used.
 * `work` must be synchronous (no async / await). Do not return large arrays from it:
 * write them to a closed-over holder and return true. Prompts and Editor stay outside.
 * `CommandBar.showLoading` inside `work` is allowed.
 * @param {string} label
 * @param {() => mixed} work
 * @returns {Promise<void>}
 */
export async function runHeavySyncWork(label: string, work: () => mixed): Promise<void> {
  if (usersVersionHas('runOnAsyncThread')) {
    await runSyncWorkOnAsyncThread(label, work)
    return
  }
  logInfo('runHeavySyncWork', `${label}: onAsyncThread (runOnAsyncThread not available)`)
  await CommandBar.onAsyncThread()
  try {
    work()
  } finally {
    await CommandBar.onMainThread()
  }
}

function getLocale(tempConfig: Object): string {
  const envRegion = NotePlan?.environment ? NotePlan?.environment?.regionCode : ''
  const envLanguage = NotePlan?.environment ? NotePlan?.environment?.languageCode : ''
  let tempLocale = castStringFromMixed(tempConfig, 'locale')
  tempLocale = tempLocale != null && tempLocale !== '' ? tempLocale : envRegion !== '' ? `${envLanguage}-${envRegion}` : 'en-US'
  return tempLocale
}
