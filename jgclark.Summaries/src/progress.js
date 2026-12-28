/* eslint-disable max-len */
/* eslint-disable prefer-template */
// @flow
//-----------------------------------------------------------------------------
// Progress update on some key goals to include in notes
// Jonathan Clark, @jgclark
// Last updated 2026-12-28 for v1.3.1 by @jgclark with Claude
//-----------------------------------------------------------------------------

import pluginJson from '../plugin.json'
import { makeProgressChartImageLink } from './progressChartImage'
import {
  DEFAULT_RENDER_MODE,
  RENDER_IMAGE_SPARKLINES,
  RENDER_MODES,
  RENDER_TEXT_BARS,
  RENDER_TEXT_NO_CHARTS,
  type RenderMode,
  type SummariesConfig,
} from './summarySettings'
import { gatherOccurrencesAsync, generateProgressUpdate, getSummariesSettings, type OccurrencesToLookFor, TMOccurrences } from './summaryHelpers'
import { validateDateRangeAndConvertToISODateStrings } from '@helpers/dateTime'
import { clo, logDebug, logError, logInfo, logWarn, timer, overrideSettingsWithEncodedTypedArgs } from '@helpers/dev'
import { createPrettyRunPluginLink, formatWithFields, getTagParamsFromString } from '@helpers/general'
import { replaceSection } from '@helpers/note'
import { getDateStrForEndofPeriodFromCalendarFilename, getPeriodStartEndDates } from '@helpers/NPdateTime'
import { showMessage } from '@helpers/userInput'

//-------------------------------------------------------------------------------
// Constants

/** 'progressDestination' param value that returns the text to the caller, rather than writing it to a note. Not offered in the plugin's settings. */
const DESTINATION_RETURN = 'return'

//-------------------------------------------------------------------------------
// Main entry points

/**
 * There are 3 ways to invoke Progress updates:
 * 1. "/appendProgressUpdate" command -- uses settings, and writes to current note
 * 2. callback to progressUpdate&arg0=... -- can give params to override settings if wanted; writes to current note
 * 3. template call to progressUpdate( { ... JSON ...} ) -- can give params to override settings. By default this writes to a note, in the same way as the command, and returns an empty string.
 *    With param progressDestination: 'return' it doesn't write to a note, but returns text to Templating.
 */

/**
 * This is the entry point for 'template' or 'callback' (including 'refresh') use of makeProgressUpdate().
 * It works out if it's a template (by object passed) or a callback (by string passed).
 * @param {any?} params as JS object or JSON string
 * @param {string?} sourceIn 'template' | 'callback' | empty
 * @returns {string} - returns string
 */
/**
 * Entry point for template or callback use of makeProgressUpdate().
 * Determines if called from template (object passed) or callback (string passed).
 * @param {any} params - Parameters as JS object or JSON string
 * @param {string} sourceIn - Source: 'template' | 'callback' | empty string
 * @returns {Promise<string>} Output string if param progressDestination is 'return' (or an error message), empty string otherwise
 * @throws {Error} If refresh is called without an open note
 */
export async function progressUpdate(params: any = '', sourceIn: string = ''): Promise<string> {
  try {
    logDebug(
      pluginJson,
      `progressUpdate (from template or callback): Starting with params '${typeof params === 'string' ? params : JSON.stringify(params)}' and source '${sourceIn}'`,
    )
    const source = sourceIn !== '' ? sourceIn : typeof params === 'string' ? 'callback' : typeof params === 'object' ? 'template' : ''
    logDebug('progressUpdate', `- source determined to be '${source}'`)
    if (source === 'refresh') {
      // Work out what note we're called from
      const note = Editor.note
      if (note == null) {
        throw new Error('Cannot refresh progress update: no note is currently open in the Editor. Please open a note and try again.')
      }
      const noteFilename = note.filename
      logDebug('progressUpdate', `- refresh called from filename: '${noteFilename}'`)
      const endOfPeriodDateStr = getDateStrForEndofPeriodFromCalendarFilename(noteFilename)
      logDebug('progressUpdate', `- end of period date string: '${endOfPeriodDateStr}'`)
    }

    // If asked to return the output, then pass back the string. Otherwise it has been written to a note, and there is no return value.
    return (await makeProgressUpdate(params, source)) ?? ''
  } catch (err) {
    logError(pluginJson, `progressUpdate (for template) Error: ${err.message}`)
    return `❗️ Error generating progress update: ${err.message}. Please check Plugin Console for details.`
  }
}

/**
 * Work out the progress stats of interest (on hashtags and/or mentions) so far this week or month, and write out to current note.
 * Defaults to looking at week to date ("wtd") but can specify month to date ("mtd") as well, or 'last7d', 'last2w', 'last4w'.
 * If it's week to date, then use the user's first day of week from NP setting.
 * @author @jgclark
 *
 * @param {any} paramsIn - Parameter string (in JSON format) e.g. '{"period": "mtd", "progressHeading": "Progress"}' or as a JS object. Defaults to empty string.
 * @param {string} source - Source of this call: 'callback', 'template', 'refresh' or 'command' (the default). Defaults to 'command'.
 * @returns {Promise<string|void>} Returns string if param progressDestination is 'return' (and this isn't a refresh), otherwise void
 * @throws {Error} If date range calculation fails or note operations fail
 */
export async function makeProgressUpdate(paramsIn: any = '', source: string = 'command'): Promise<string | void> {
  try {
    logDebug(pluginJson, `makeProgressUpdate: Starting with params '${typeof paramsIn === 'string' ? paramsIn : JSON.stringify(paramsIn)}' from source '${source}'`)

    let config: SummariesConfig = await getSummariesSettings()
    const paramsStr = normalizeParams(paramsIn)
    logDebug('makeProgressUpdate', `- paramsStr (${typeof paramsStr === 'string' ? 'string' : 'object'}) unquoted: ${paramsStr}`)
    const paramsObj = paramsStr.length >= 2 ? JSON.parse(paramsStr) : {}
    config = await applyParamOverrides(config, paramsStr)
    config.progressRenderMode = resolveRenderMode(config, paramsObj)
    // A refresh always writes to the current note, even if its params came from a call that returned its output
    const returnOutput = config.progressDestination === DESTINATION_RETURN && source !== 'refresh'
    if (returnOutput && config.progressRenderMode !== RENDER_TEXT_NO_CHARTS) {
      // The image modes need a note to save the image in, and briefly open a window
      config.progressRenderMode = RENDER_TEXT_BARS
    }

    const period = await resolvePeriod(config, paramsStr)
    logDebug('makeProgressUpdate', `Starting for period '${period}' with title '${config.progressHeading}' / paramsStr '${paramsStr}' / source '${source}'`)

    const settingsForGO = await buildSettingsForGatherOccurrences(config, paramsStr)

    let { fromDateStr, toDateStr, periodString, periodAndPartStr } = await computeDateRange(config, period)
    if (paramsObj.fromDateStr && paramsObj.toDateStr) {
      fromDateStr = paramsObj.fromDateStr
      toDateStr = paramsObj.toDateStr
      logDebug('makeProgressUpdate', `- overriding fromDateStr and toDateStr with '${fromDateStr}' and '${toDateStr}'`)
    }
    if (paramsObj.periodString) {
      periodString = paramsObj.periodString
      logDebug('makeProgressUpdate', `- overriding periodString with '${periodString}'`)
    }
    if (paramsObj.periodAndPartStr) {
      periodAndPartStr = paramsObj.periodAndPartStr
      logDebug('makeProgressUpdate', `- overriding periodAndPartStr with '${periodAndPartStr}'`)
    }

    const { output, occObjs } = await createProgressOutput(settingsForGO, periodString, fromDateStr, toDateStr, config, !returnOutput)

    const { thisHeading, headingAndXCBStr } = buildHeadingAndLink(config, period, periodString, periodAndPartStr, fromDateStr, toDateStr, paramsObj)

    if (returnOutput) {
      logDebug('makeProgressUpdate', `-> returning text for '${thisHeading}' ('${periodAndPartStr}' for '${periodString}')`)
      return (config.progressHeading ?? '') !== '' ? `${'#'.repeat(config.headingLevel)} ${headingAndXCBStr}\n${output}` : output
    }

    await routeOutput(source, config, output, occObjs, thisHeading, headingAndXCBStr, periodString, periodAndPartStr)
  } catch (error) {
    logError('makeProgressUpdate', `Failed to generate progress update: ${error.message}`)
    throw error
  }
}

//-------------------------------------------------------------------------------
// Small helpers extracted from makeProgressUpdate for readability and testability

/**
 * Normalizes input parameters to a JSON string format.
 * Handles both object and string inputs, converting objects to JSON strings.
 * 
 * @param {any} paramsIn - Parameters as object or JSON string
 * @returns {string} JSON string representation of parameters
 */
function normalizeParams(paramsIn: any): string {
  const params = paramsIn ? (typeof paramsIn === 'object' ? JSON.stringify(paramsIn) : paramsIn) : ''
  return params
}

function applyParamOverrides(config: SummariesConfig, params: string): SummariesConfig {
  if (params !== '') {
    const newConfig = overrideSettingsWithEncodedTypedArgs(config, params)
    // clo(newConfig, `- config after overriding with params-as-JSON-string '${params}' (from callback)`)
    logDebug('makeProgressUpdate', `- updated config after overriding with params-as-JSON-string '${params}' (from callback)`)
    return newConfig
  } else {
    logDebug('makeProgressUpdate', `- no params`)
    return config
  }
}

/**
 * Resolves the period to use, checking for overrides in params.
 * 
 * Checks for 'interval' or 'period' parameters in the params string,
 * falling back to config.progressPeriod if not found.
 * 
 * @param {SummariesConfig} config - Configuration object
 * @param {string} params - JSON string containing parameter overrides
 * @returns {Promise<string>} Period code to use
 */
async function resolvePeriod(config: SummariesConfig, params: string): Promise<string> {
  let period = config.progressPeriod
  const intervalParam = await getTagParamsFromString(params, 'interval', '')
  if (intervalParam !== '') period = intervalParam
  const periodParam = await getTagParamsFromString(params, 'period', '')
  if (periodParam !== '') period = periodParam
  return period
}

/**
 * Builds settings object for gatherOccurrences() function.
 * 
 * Checks for parameter overrides first, then falls back to config settings.
 * This allows templates and callbacks to override default settings.
 * 
 * @param {SummariesConfig} config - Configuration object
 * @param {string} params - JSON string containing parameter overrides
 * @returns {Promise<OccurrencesToLookFor>} Settings object for gatherOccurrences
 */
async function buildSettingsForGatherOccurrences(config: SummariesConfig, params: string): Promise<OccurrencesToLookFor> {
  const paramProgressYesNo = await getTagParamsFromString(params, 'progressYesNo', '')
  const paramProgressHashtags = await getTagParamsFromString(params, 'progressHashtags', '')
  const paramProgressHashtagsAverage = await getTagParamsFromString(params, 'progressHashtagsAverage', '')
  const paramProgressHashtagsTotal = await getTagParamsFromString(params, 'progressHashtagsTotal', '')
  const paramProgressMentions = await getTagParamsFromString(params, 'progressMentions', '')
  const paramProgressMentionsTotal = await getTagParamsFromString(params, 'progressMentionsTotal', '')
  const paramProgressMentionsAverage = await getTagParamsFromString(params, 'progressMentionsAverage', '')
  const paramProgressRefNote = await getTagParamsFromString(params, 'progressChecklistReferenceNote', '')

  const useParamTerms =
    paramProgressYesNo ||
    paramProgressHashtags ||
    paramProgressHashtagsTotal ||
    paramProgressHashtagsAverage ||
    paramProgressMentions ||
    paramProgressMentionsTotal ||
    paramProgressMentionsAverage ||
    paramProgressRefNote
  if (useParamTerms) {
    return {
      GOYesNo: paramProgressYesNo,
      GOHashtagsCount: paramProgressHashtags,
      GOHashtagsTotal: paramProgressHashtagsTotal,
      GOHashtagsAverage: paramProgressHashtagsAverage,
      GOMentionsCount: paramProgressMentions,
      GOMentionsTotal: paramProgressMentionsTotal,
      GOMentionsAverage: paramProgressMentionsAverage,
      GOChecklistRefNote: paramProgressRefNote,
    }
  }
  return {
    GOYesNo: config.progressYesNo,
    GOHashtagsCount: config.progressHashtags,
    GOHashtagsTotal: config.progressHashtagsTotal,
    GOHashtagsAverage: config.progressHashtagsAverage,
    GOMentionsCount: config.progressMentions,
    GOMentionsTotal: config.progressMentionsTotal,
    GOMentionsAverage: config.progressMentionsAverage,
    GOChecklistRefNote: config.progressChecklistReferenceNote,
  }
}

/**
 * Computes and validates the date range for a given period
 * @param {SummariesConfig} config - Configuration object
 * @param {any} period - Period code or date string
 * @returns {Promise<{fromDateStr: string, toDateStr: string, periodString: string, periodAndPartStr: string}>} Date range information
 * @throws {Error} If date range calculation fails or is invalid
 */
async function computeDateRange(config: SummariesConfig, period: any): Promise<{ fromDateStr: string, toDateStr: string, periodString: string, periodAndPartStr: string }> {
  const [fromDate, toDate, _periodType, periodString, periodAndPartStr] = await getPeriodStartEndDates('', config.excludeToday, period)
  const { fromDateStr, toDateStr } = validateDateRangeAndConvertToISODateStrings(fromDate, toDate, 'progress update')
  return { fromDateStr, toDateStr, periodString, periodAndPartStr }
}

async function createProgressOutput(
  settingsForGO: OccurrencesToLookFor,
  periodString: string,
  fromDateStr: string,
  toDateStr: string,
  config: SummariesConfig,
  showProgress: boolean = true,
): Promise<{ output: string, occObjs: Array<TMOccurrences> }> {
  const startTime = new Date()
  const tmOccurrencesArray = await gatherOccurrencesAsync(periodString, fromDateStr, toDateStr, settingsForGO, showProgress)
  // Text output has ASCII-art bar charts unless 'Text with no charts' is chosen. (Image modes only use the text if the image can't be made.)
  const showTextCharts = config.progressRenderMode !== RENDER_TEXT_NO_CHARTS
  const output = (await generateProgressUpdate(tmOccurrencesArray, periodString, fromDateStr, toDateStr, 'markdown', showTextCharts, false)).join('\n')
  logDebug('createProgressOutput', `- created progress update in ${timer(startTime)}`)
  return { output, occObjs: tmOccurrencesArray }
}

function buildHeadingAndLink(
  config: SummariesConfig,
  period: string,
  periodString: string,
  periodAndPartStr: string,
  fromDateStr: string,
  toDateStr: string,
  paramsObjIn: any,
): { thisHeading: string, headingAndXCBStr: string } {
  // Create params string from paramsIn with date range information added
  // V2
  // clo(paramsObjIn, 'buildHeadingAndLink: paramsObjIn:')
  const params: any = { ...paramsObjIn, period, periodString, fromDateStr, toDateStr }
  // Don't save headingLevel in the Refresh link, so a refresh uses the 'Heading level' setting (unless a callback's own JSON gives one)
  delete params.headingLevel
  if (params.progressDestination === DESTINATION_RETURN) {
    // A refresh writes to the current note, so drop this. Keep the text render mode, so a refresh doesn't replace the text with an image.
    delete params.progressDestination
    params.progressRenderMode = config.progressRenderMode
  }
  // Remove duplicate keys in params
  const paramsUniqueByKey = Object.fromEntries(new Map(Object.entries(params)))
  // clo(paramsUniqueByKey, 'buildHeadingAndLink: paramsUniqueByKey:')

  const paramsStr = JSON.stringify(paramsUniqueByKey)
  logDebug('buildHeadingAndLink', `- params string for refresh: '${paramsStr}'`)
  const xCallbackMD = createPrettyRunPluginLink('🔄 Refresh', 'jgclark.Summaries', 'progressUpdate', [paramsStr, 'refresh']) // this does URL encoding
  const thisHeading = formatWithFields(config.progressHeading, { PERIOD: periodAndPartStr ? periodAndPartStr : periodString })
  const headingAndXCBStr = `${thisHeading} ${xCallbackMD}`
  return { thisHeading, headingAndXCBStr }
}

/**
 * Work out how to render the summary: the 'How to render summaries?' setting (or a 'progressRenderMode' param), unless
 * an older template or callback asks for text with the pre-v1.3 params 'showSparklines: false' or 'progressChartImage: false'.
 * @param {SummariesConfig} config - settings, already overridden by any params
 * @param {Object} paramsObj - params passed in
 * @returns {RenderMode}
 */
function resolveRenderMode(config: SummariesConfig, paramsObj: Object): RenderMode {
  const isFalse = (v: mixed): boolean => v === false || v === 'false'
  let mode: RenderMode = DEFAULT_RENDER_MODE
  if (paramsObj.progressRenderMode == null && isFalse(paramsObj.progressChartImage)) {
    mode = isFalse(paramsObj.showSparklines) ? RENDER_TEXT_NO_CHARTS : RENDER_TEXT_BARS
  } else if (paramsObj.progressRenderMode == null && isFalse(paramsObj.showSparklines)) {
    mode = RENDER_TEXT_NO_CHARTS
  } else if (RENDER_MODES.includes(config.progressRenderMode)) {
    mode = config.progressRenderMode
  } else if (config.progressRenderMode != null) {
    logWarn('resolveRenderMode', `Unknown render mode '${String(config.progressRenderMode)}', so will use '${DEFAULT_RENDER_MODE}'`)
  }
  logDebug('resolveRenderMode', `-> '${mode}'`)
  return mode
}

/**
 * If the 'How to render summaries?' setting is one of the Image options, make a PNG chart of the items, save it next to destNote, and use a link to it in place of the text output (statistics and ASCII sparklines).
 * If the image can't be made, the text output is used instead.
 * @param {string} output - text output
 * @param {Array<TMOccurrences>} occObjs
 * @param {CoreNoteFields} destNote
 * @param {SummariesConfig} config
 * @param {string} thisHeading - used to name the PNG
 * @returns {Promise<string>} image link, or the text output if the setting is off or the image couldn't be made
 */
async function addChartImage(output: string, occObjs: Array<TMOccurrences>, destNote: CoreNoteFields, config: SummariesConfig, thisHeading: string): Promise<string> {
  if (config.progressRenderMode === RENDER_TEXT_BARS || config.progressRenderMode === RENDER_TEXT_NO_CHARTS) return output
  const useSparklineStyle = config.progressRenderMode === RENDER_IMAGE_SPARKLINES
  const imageLink = await makeProgressChartImageLink(occObjs, destNote, thisHeading, config.progressChartTheme ?? 'current mode', config.progressChartWidth, useSparklineStyle)
  return imageLink !== '' ? `${imageLink}\n` : output
}

/**
 * Writes output to the appropriate note, based on source and config.
 * Note: progressDestination 'return' is dealt with earlier, in makeProgressUpdate().
 * 
 * Handles routing for:
 * - 'refresh': Updates current note section
 * - 'command'/'callback'/'template': Writes to configured destination (current/daily/weekly)
 * 
 * @param {string} source - Source of call: 'template' | 'refresh' | 'command' | 'callback'
 * @param {SummariesConfig} config - Configuration object
 * @param {string} output - Formatted output string
 * @param {Array<TMOccurrences>} occObjs - items in the output, used for the chart image
 * @param {string} thisHeading - Heading text (without refresh link)
 * @param {string} headingAndXCBStr - Heading with refresh link
 * @param {string} periodString - Human-readable period string
 * @param {string} periodAndPartStr - Period and part string
 * @returns {Promise<void>}
 */
async function routeOutput(
  source: string,
  config: SummariesConfig,
  output: string,
  occObjs: Array<TMOccurrences>,
  thisHeading: string,
  headingAndXCBStr: string,
  periodString: string,
  periodAndPartStr: string,
): Promise<void> {
  if (source === 'refresh') {
    config.progressDestination = 'current'
    logDebug('routeOutput', `- will refresh section '${thisHeading}' in current note for '${periodAndPartStr}'`)
  } else if (source === 'todayProgressUpdate') {
    config.progressDestination = 'daily'
  }

  switch (config.progressDestination) {
    case 'daily': {
      const destNote = DataStore.calendarNoteByDate(new Date(), 'day')
      if (destNote) {
        logDebug('routeOutput', `- about to update section '${thisHeading}' in daily note '${destNote.filename}' for '${periodAndPartStr}'`)
        replaceSection(destNote, thisHeading, headingAndXCBStr, config.headingLevel, await addChartImage(output, occObjs, destNote, config, thisHeading))
        logInfo('routeOutput', `Updated section '${thisHeading}' in daily note '${destNote.filename}' for '${periodAndPartStr}'`)
      } else {
        logError('routeOutput', `Cannot find weekly note to write to`)
      }
      break
    }
    case 'weekly': {
      const destNote = DataStore.calendarNoteByDate(new Date(), 'week')
      if (destNote) {
        logDebug('routeOutput', `- about to update section '${thisHeading}' in weekly note '${destNote.filename}' for '${periodAndPartStr}'`)
        replaceSection(destNote, thisHeading, headingAndXCBStr, config.headingLevel, await addChartImage(output, occObjs, destNote, config, thisHeading))
        logInfo('routeOutput', `Updated section '${thisHeading}' in weekly note '${destNote.filename}' for '${periodAndPartStr}'`)
      } else {
        logError('routeOutput', `Cannot find weekly note to write to`)
      }
      break
    }
    default: {
      const currentNote = Editor.note
      if (currentNote == null) {
        const errorMsg = `Cannot write progress update: no note is currently open in the Editor. Please open a note and try again.`
        logWarn('routeOutput', errorMsg)
        await showMessage(errorMsg)
      } else {
        replaceSection(currentNote, thisHeading, headingAndXCBStr, config.headingLevel, await addChartImage(output, occObjs, currentNote, config, thisHeading))
        logInfo('routeOutput', `Appended progress update for '${periodString}' to current note`)
      }
      break
    }
  }
}
