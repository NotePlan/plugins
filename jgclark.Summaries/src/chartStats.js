// @flow
/** 
 * Habit & Summary Charts
 * Displays charts showing numeric values from tags and yes/no habit completion. e.g. 
 *   - Numeric habits: e.g. @sleep(7.23), @sleep_deep(5.2), @rps(10), @alcohol(2), @bedtime(23:30)
 *   - Yes/No habits: e.g. [x] Exercise, [x] In bed 11pm, [x] 10 min reading, #pray, #stretches
 *
 * Note: definitions of tags, habits, etc. are now taken from the settings for Progress Updates command.
 *
 * Last updated: 2026-10-07 for v1.2.0 by @jgclark and @CursorAI
 */

// =====================================================================
// Ideas

/**
 * Chart.js doesn't ship a dedicated "sparkline" type, but you can get sparkline-style charts in two ways:

1. Line (or radar) chart as a sparkline
Use a normal line (or radar) chart and make it look like a sparkline by:
Turning off or hiding axes (display: false on scales),
Hiding the legend,
Using a small canvas size,
Optionally using fill: true and tension for a smooth, minimal line.

2. Plugin: chartjs-chart-sparkline
For a ready-made sparkline type (and sometimes extra options), you can use the chartjs-chart-sparkline plugin, which adds a sparkline chart type and related options on top of Chart.js.
In short: Chart.js doesn't have a built-in "sparkline" type, but you can create sparklines with a line chart and the right options, or use the sparkline plugin.

3. Use special 'DataType' font to render sparklines as text. See https://franktisellano.github.io/datatype/integrations.html
 */

// =====================================================================

import moment from 'moment/min/moment-with-locales'
import { logAvailableSharedResources, logProvidedSharedResources } from '../../np.Shared/src/index.js'
import { gatherOccurrencesAsync, getSummariesSettings } from './summaryHelpers.js'
import type { SummariesConfig } from './summarySettings.js'
import type { OccurrencesToLookFor } from './TMOccurrences.js'
import { TMOccurrences } from './TMOccurrences.js'
import { colorToModernSpecWithOpacity } from '@helpers/colors'
import { formatLocalizedNumber, stringListOrArrayToArray } from '@helpers/dataManipulation'
import { clo, JSP, logDebug, logError, logInfo, logTimer, logWarn } from '@helpers/dev'
import { showHTMLV2, type HtmlWindowOptions } from '@helpers/HTMLView'
import { validateDateRangeAndConvertToISODateStrings } from '@helpers/dateTime'
import { getLocale, saveSettings } from '@helpers/NPConfiguration'
import { calcOffsetDateStr, getPeriodStartEndDates } from '@helpers/NPdateTime'
import type { TPeriodCode } from '@helpers/NPdateTime'

const pluginID = 'jgclark.Summaries'

// =====================================================================
// TYPES and CONSTANTS
// =====================================================================

// Per-tag display strings/values for stats section and chart headers (computed by plugin and sent to Window)
export type TagDisplayStat = {
  avgDisplay: string,
  totalDisplay: string,
  avgLineText: string,
  daysCount?: number
}

// Chart.js: CDN and local path
const chartJsCdnUrl = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js'
const chartJsLocalPath = './chart.umd.min.js'

/** Divider/grid colors matching NPThemeToCSS (light #CDCFD0, dark #52535B). Used for chart axes and grid so canvas gets a real hex, as it can't use CSS variables. */
const CHART_GRID_COLOR_LIGHT_MODE = '#33333322'
const CHART_GRID_COLOR_DARK_MODE = '#CCCCCC22'
/** Ditto for axis text color */
const CHART_AXIS_TEXT_COLOR_LIGHT_MODE = '#333333'
const CHART_AXIS_TEXT_COLOR_DARK_MODE = '#CCCCCC'

/**
 * Get the chart grid/axis color from the current theme mode so Chart.js (canvas) receives a real hex.
 * @returns {string} Hex color for grid and axis text
 */
function getChartGridColor(): string {
  const mode = Editor.currentTheme?.mode
  return mode === 'light' ? CHART_GRID_COLOR_LIGHT_MODE : CHART_GRID_COLOR_DARK_MODE
}

function getChartAxisTextColor(): string {
  const mode = Editor.currentTheme?.mode
  return mode === 'light' ? CHART_AXIS_TEXT_COLOR_LIGHT_MODE : CHART_AXIS_TEXT_COLOR_DARK_MODE
}

// =====================================================================
// HELPER FUNCTIONS

/**
 * Load custom colors from plugin settings (single chartColors key, comma-separated). 
 * Supports: #RGB, #RRGGBB, #RRGGBBAA, named CSS colors (e.g. red, blue), tailwind colors (amber-200, blue-500, etc.), hsl(), rgb(), rgba()
 * @returns {Array} Array of color objects with border, bg, and name properties
 */
async function loadCustomColors(): Promise<Array<{ border: string, bg: string, name: string }>> {
  const config = await getSummariesSettings()

  const defaultColors = [
    '#0a84ff',  // blue
    '#bf5af2',  // purple
    '#ffd60a',  // yellow
    '#32d74b',  // green
    '#ff453a',  // red
    '#ff9f0a',  // orange
    '#64d2ff',  // cyan
    '#ff375f',  // pink
    '#ac8e68',  // brown
    '#5856d6',  // indigo
    '#ff2d55',  // rose
    '#8e8e93',  // grey
  ]

  const chartColorsStr = config.chartColors
  let colorStrings = (chartColorsStr && typeof chartColorsStr === 'string' && chartColorsStr.trim() !== '')
    ? chartColorsStr.split(',').map((s: string) => s.trim()).filter((s: string) => s.length > 0)
    : defaultColors

  if (colorStrings.length === 0) {
    colorStrings = defaultColors
  }

  const colors = colorStrings.map(userColor => {
    return {
      border: colorToModernSpecWithOpacity(userColor),
      bg: colorToModernSpecWithOpacity(userColor, 0.4),
      name: userColor
    }
  })
  // clo(colors, 'loadCustomColors :: colors', 2)
  return colors
}

// =============================================================
// MAIN FUNCTION

/**
 * Main function to show the habit charter.
 * Can be called with either:
 * - a period code string (e.g. 'wtd', 'last7d', 'last2w', 'mtd', 'last4w', 'qtd', 'last3m'), or
 * - a number of days to look back (legacy behaviour; falls back to default period selection in the UI).
 * @param {any} [periodOrDays] - Period code or number of days
 */
export async function chartSummaryStats(periodOrDays?: any): Promise<void> {
  try {
    const config = await getSummariesSettings()
    let rawDates: Array<string>
    let fromDateStr = ''
    let toDateStr = ''
    let periodString = ''
    let selectedPeriod = ''

    // Use the period code provided, or the default period setting, or the legacy numeric days back
    if (typeof periodOrDays === 'string' && periodOrDays !== '') {
      if (periodOrDays.startsWith('customRange|')) {
        const customRange = computeChartDateRangeForCustomArg(periodOrDays)
        rawDates = customRange.rawDates
        fromDateStr = customRange.fromDateStr
        toDateStr = customRange.toDateStr
        periodString = customRange.periodString
        selectedPeriod = customRange.selectedPeriod
      } else {
        // New behaviour: use named period codes, sharing logic with other period-based commands
        const periodCode = periodOrDays
        const range = await computeChartDateRangeForPeriod(config, periodCode)
        rawDates = range.rawDates
        fromDateStr = range.fromDateStr
        toDateStr = range.toDateStr
        periodString = range.periodString
        selectedPeriod = range.selectedPeriod
        // Persist so Reload / next open use the period the user just chose in the dropdown
        await persistProgressPeriodIfChanged(config, selectedPeriod)
      }
    } else if (periodOrDays == null || periodOrDays === '') {
      // Default behaviour: use the same setting as "/progress update"
      const defaultPeriod = (config.progressPeriod && typeof config.progressPeriod === 'string') ? config.progressPeriod : 'last4w'
      const range = await computeChartDateRangeForPeriod(config, defaultPeriod)
      rawDates = range.rawDates
      fromDateStr = range.fromDateStr
      toDateStr = range.toDateStr
      periodString = range.periodString
      selectedPeriod = range.selectedPeriod
    } else {
      // Legacy behaviour: numeric days back, or fallback to settings
      const daysToShow = typeof periodOrDays === 'number' && !Number.isNaN(periodOrDays)
        ? periodOrDays
        : config.chartDefaultDaysBack ?? 30
      rawDates = generateDateRange(daysToShow)
      fromDateStr = rawDates.length > 0 ? rawDates[0] : ''
      toDateStr = rawDates.length > 0 ? rawDates[rawDates.length - 1] : ''
      periodString = `${daysToShow} days`
      // Choose a reasonable default period selection for the UI
      const defaultPeriod = config.progressPeriod && typeof config.progressPeriod === 'string'
        ? config.progressPeriod
        : 'last7d'
      selectedPeriod = defaultPeriod
    }

    if (periodString && fromDateStr && toDateStr) {
      logInfo('chartSummaryStats', `${periodString} (${fromDateStr} - ${toDateStr})`)
    }
    // Combine all tag settings and deduplicate (same tag in multiple settings would otherwise appear twice in Totals/charts)
    const tagsRaw = [
      ...(config.progressMentions ?? []),
      ...(config.progressHashtags ?? []),
      ...(config.progressHashtagsAverage ?? []),
      ...(config.progressHashtagsTotal ?? []),
      ...(config.progressMentionsAverage ?? []),
      ...(config.progressMentionsTotal ?? [])
    ]
    let tags = Array.from(new Set(tagsRaw))
    // clo(tags, 'tags')

    const occToLookFor = buildOccurrencesToLookForFromChartConfig(config)

    let occs: Array<TMOccurrences>
    let usedDemoData = false
    if (config.useDemoData === true) {
      const payload = DataStore.loadJSON(DEMO_DATA_FILENAME)
      if (isValidDemoPayload(payload)) {
        rawDates = payload.rawDates
        occs = demoPayloadToOccurrences(payload)
        usedDemoData = true
        // Show only terms present in demo file; include terms even if not in current config
        tags = occs.filter((o) => o.type !== 'yesno').map((o) => o.term)
      } else {
        logWarn('chartSummaryStats', 'useDemoData true but demoData.json missing or invalid; using live data')
        occs = await gatherOccurrencesAsync(periodString, fromDateStr, toDateStr, occToLookFor)
      }
    } else {
      occs = await gatherOccurrencesAsync(periodString, fromDateStr, toDateStr, occToLookFor)
      if (config._logLevel === 'DEBUG') {
        // TODO: Commenting out because this crashes NP, for reasons I don't understand. I have manually created the data instead from this clo call:
        // clo(payload, 'payload')
        // try {
          // const payload = occurrencesToDemoPayload(occs, rawDates)
          // const saved = DataStore.saveJSON(payload, DEMO_DATA_FILENAME, true)
          // if (saved) {
          //   logInfo('chartSummaryStats', 'Wrote live data to demoData.json (DEBUG)')
          // } else {
          //   logWarn('chartSummaryStats', 'Failed to write demoData.json (DEBUG)')
          // }
        // } catch (e) {
        //   logError('chartSummaryStats', `Failed to write demo data: ${e.message}`)
        // }
      }
    }

    let tagData: Object
    let yesNoData: Object
    let yesNoHabits: Array<string>

    if (occs.length === 0 || rawDates.length === 0) {
      tagData = {
        dates: [],
        // $FlowFixMe[incompatible-type]
        counts: tags.reduce((acc, tag) => ({ ...acc, [tag]: [] }), {}),
        rawDates: [],
        timeTags: Array.isArray(config.chartTimeTags) ? config.chartTimeTags : []
      }
      yesNoHabits = usedDemoData ? [] : stringListOrArrayToArray(config.progressYesNo ?? [], ',')
      yesNoData = {
        dates: [],
        // $FlowFixMe[incompatible-type]
        counts: yesNoHabits.reduce((acc: { [string]: Array<number> }, habit: string) => ({ ...acc, [habit]: [] }), {}),
        rawDates: []
      }
    } else {
      const yesNoOccs = occs.filter((occ) => occ.type === 'yesno')
      const numericOccs = occs.filter((occ) => occ.type !== 'yesno')
      tagData = buildTagDataFromOccurrences(numericOccs, tags, rawDates, config)
      const built = buildYesNoDataFromOccurrences(yesNoOccs, rawDates)
      yesNoData = built.yesNoData
      yesNoHabits = built.yesNoHabits
    }

    const html = await makeChartSummaryHTML(
      tagData,
      yesNoData,
      tags,
      yesNoHabits,
      selectedPeriod,
      periodString,
      fromDateStr,
      toDateStr,
      config,
    )

    const windowOptions: HtmlWindowOptions = {
      customId: "jgclark.Summaries.chartSummaryStats",
      windowTitle: "Habit & Summary Charts",
      showInMainWindow: true,
      splitView: false,
      icon: "chart-line",
      iconColor: "amber-500",
      autoTopPadding: true,
      showReloadButton: true,
      reloadCommandName: 'chartSummaryStats',
      reloadPluginID: 'jgclark.Summaries',
      savedFilename: "habit-summary-charts.html",
      reuseUsersWindowRect: true,
      shouldFocus: false,
    }
    const _res = await showHTMLV2(html, windowOptions)
  } catch (error) {
    logError('chartSummaryStats', error.message)
  }
}

// ===================================================================
// DATE UTILITIES

/**
 * Generate an array of date strings for the specified range using moment.
 * @param {number} daysBack - Number of days to look back
 * @returns {Array<string>} Array of date strings in YYYY-MM-DD format, sorted ascending
 */
function generateDateRange(daysBack: number): Array<string> {
  const dates = []
  for (let i = 0; i < daysBack; i++) {
    const dateStr = moment().subtract(i, 'days').format('YYYY-MM-DD')
    dates.push(dateStr)
  }
  return dates.sort()
}

/**
 * Persist the chart/progress period setting when the user picks a named period in the dropdown.
 * Skips customRange (not a valid progressPeriod choice) and no-ops when unchanged.
 * @param {SummariesConfig} config - Current plugin config
 * @param {string} selectedPeriod - Period code to save (e.g. 'wtd', 'last7d')
 * @returns {Promise<void>}
 */
async function persistProgressPeriodIfChanged(config: SummariesConfig, selectedPeriod: string): Promise<void> {
  if (!selectedPeriod || selectedPeriod === 'customRange') return
  if (config.progressPeriod === selectedPeriod) return
  try {
    const updatedSettings = { ...DataStore.settings, progressPeriod: selectedPeriod }
    const saved = await saveSettings(pluginID, updatedSettings, false)
    if (saved) {
      logDebug('chartSummaryStats', `Saved progressPeriod setting as '${selectedPeriod}'`)
    } else {
      logWarn('chartSummaryStats', `Failed to save progressPeriod setting as '${selectedPeriod}'`)
    }
  } catch (error) {
    logError('chartSummaryStats', `persistProgressPeriodIfChanged: ${JSP(error)}`)
  }
}

/**
 * Compute a date range and raw date list for a given period code (e.g. 'wtd', 'last7d', 'mtd', 'last2w', 'last4w', 'qtd', 'last3m').
 * Reuses the same core helpers as the Progress Update command so behaviour stays consistent.
 * @param {SummariesConfig} config - Plugin config (for excludeToday and default progressPeriod)
 * @param {string} periodIn - Period code requested
 * @returns {Promise<{ fromDateStr: string, toDateStr: string, periodString: string, rawDates: Array<string>, selectedPeriod: string }>}
 */
async function computeChartDateRangeForPeriod(
  config: SummariesConfig,
  periodIn: string,
): Promise<{ fromDateStr: string, toDateStr: string, periodString: string, rawDates: Array<string>, selectedPeriod: string }> {
  const allowedPeriods: Array<TPeriodCode> = [
    'wtd',
    'userwtd',
    'last7d',
    'last2w',
    'last4w',
    'mtd',
    'qtd',
    'last3m',
  ]
  const configDefaultPeriod: TPeriodCode = (config.progressPeriod && typeof config.progressPeriod === 'string')
    ? config.progressPeriod
    : 'last4w'
  // The includes() test proves periodIn is one of allowedPeriods (so a TPeriodCode), but Flow can't refine a string from Array.includes().
  // The cast is confined to that one validated point, so selectedPeriod is properly typed from here on.
  // $FlowFixMe[incompatible-type]
  const selectedPeriod: TPeriodCode = allowedPeriods.includes(periodIn) ? ((periodIn: any): TPeriodCode) : configDefaultPeriod

  let fromDateStr = ''
  let toDateStr = ''
  let periodString = ''

  const [fromDate, toDate, _periodType, computedPeriodString, _periodAndPartStr] = await getPeriodStartEndDates('', config.excludeToday, selectedPeriod)
  const validated = validateDateRangeAndConvertToISODateStrings(fromDate, toDate, 'chart summary')
  fromDateStr = validated.fromDateStr
  toDateStr = validated.toDateStr
  periodString = computedPeriodString

  const rawDates = buildRawDatesFromISODateRange(fromDateStr, toDateStr)

  return { fromDateStr, toDateStr, periodString, rawDates, selectedPeriod }
}

/**
 * Compute a date range from a custom period argument string in the form:
 * 'customRange|YYYY-MM-DD|YYYY-MM-DD'
 * @param {string} periodArg - Custom period argument from x-callback
 * @returns {{ fromDateStr: string, toDateStr: string, periodString: string, rawDates: Array<string>, selectedPeriod: string }}
 */
function computeChartDateRangeForCustomArg(periodArg: string): {
  fromDateStr: string,
  toDateStr: string,
  periodString: string,
  rawDates: Array<string>,
  selectedPeriod: string
} {
  const parts = periodArg.split('|')
  const fromCandidate = parts.length > 1 ? parts[1] : ''
  const toCandidate = parts.length > 2 ? parts[2] : ''
  const fromMoment = moment(fromCandidate, 'YYYY-MM-DD', true)
  const toMoment = moment(toCandidate, 'YYYY-MM-DD', true)
  if (!fromMoment.isValid() || !toMoment.isValid()) {
    throw new Error('Invalid custom date range. Please select valid start and end dates in YYYY-MM-DD format.')
  }
  const validated = validateDateRangeAndConvertToISODateStrings(fromMoment.toDate(), toMoment.toDate(), 'chart summary custom range')
  const fromDateStr = validated.fromDateStr
  const toDateStr = validated.toDateStr
  const rawDates = buildRawDatesFromISODateRange(fromDateStr, toDateStr)
  const periodString = 'custom range'
  const selectedPeriod = 'customRange'
  return { fromDateStr, toDateStr, periodString, rawDates, selectedPeriod }
}

/**
 * Build all YYYY-MM-DD dates between (and including) two ISO date strings.
 * @param {string} fromDateStr - Start date in YYYY-MM-DD format
 * @param {string} toDateStr - End date in YYYY-MM-DD format
 * @returns {Array<string>} Date strings sorted ascending
 */
function buildRawDatesFromISODateRange(fromDateStr: string, toDateStr: string): Array<string> {
  const rawDates: Array<string> = []
  let cursor = moment(fromDateStr, 'YYYY-MM-DD')
  const endMoment = moment(toDateStr, 'YYYY-MM-DD')
  while (cursor.isSameOrBefore(endMoment, 'day')) {
    rawDates.push(cursor.format('YYYY-MM-DD'))
    cursor = cursor.add(1, 'day')
  }
  return rawDates
}

/**
 * Format date for display
 * @param {string} dateStr - Date in YYYY-MM-DD format
 * @returns {string} Formatted date (e.g., "Jan 15")
 */
export function formatDateForDisplay(dateStr: string): string {
  // `new Date('YYYY-MM-DD')` is UTC midnight, so west of UTC the label is the previous day.
  // Build a local calendar date so axis labels match the tooltip date.
  const parts = dateStr.split('-')
  const date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]))
  const locale = getLocale({})
  return date.toLocaleDateString(locale, { month: 'short', day: 'numeric' })
}

// ==================================================================
// DEMO DATA (useDemoData setting: serialise/deserialise TMOccurrences to JSON)
// ==================================================================

const DEMO_DATA_FILENAME = '../jgclark.Summaries/demoData.json'

/** Plain shape for one occurrence in demoData.json (valuesMap as object for JSON). */
type DemoOccurrenceItem = {
  term: string,
  type: string,
  interval: string,
  dateStr: string,
  numDays: number,
  valuesMap: { [string]: number },
  total: number,
  count: number
}

/** Payload shape for demoData.json: rawDates + array of occurrence items. */
type DemoDataPayload = {
  rawDates: Array<string>,
  occurrences: Array<DemoOccurrenceItem>
}

/**
 * Check that a loaded object looks like a valid demo data payload.
 * @param {Object} payload - Loaded JSON
 * @returns {boolean}
 */
function isValidDemoPayload(payload: any): boolean {
  if (payload == null || typeof payload !== 'object') return false
  if (!Array.isArray(payload.rawDates) || !Array.isArray(payload.occurrences)) return false
  for (const item of payload.occurrences) {
    if (item == null || typeof item.term !== 'string' || typeof item.type !== 'string' ||
        item.valuesMap == null || typeof item.valuesMap !== 'object') return false
  }
  return true
}

/**
 * Serialise occurrences and rawDates to the shape written to demoData.json.
 * @param {Array<TMOccurrences>} occs - Live occurrences from gatherOccurrences
 * @param {Array<string>} rawDates - Date range used for the chart
 * @returns {DemoDataPayload}
 */
/**
 * Copy Map to plain object (avoids Object.fromEntries for NotePlan JSContext compatibility).
 * @param {Map<string, number>} map
 * @returns {{ [string]: number }}
 */
function mapToPlainObject(map: Map<string, number>): { [string]: number } {
  const obj: { [string]: number } = {}
  map.forEach((v, k) => {
    obj[k] = v
  })
  return obj
}

/**
 * Deserialise demo data payload into TMOccurrences instances (valuesMap as Map).
 * @param {DemoDataPayload} payload - Loaded from demoData.json
 * @returns {Array<TMOccurrences>}
 */
function demoPayloadToOccurrences(payload: DemoDataPayload): Array<TMOccurrences> {
  const result = []
  for (const item of payload.occurrences) {
    const toDateStr = item.numDays <= 1 ? item.dateStr : calcOffsetDateStr(item.dateStr, `${item.numDays - 1}d`)
    const occ = new TMOccurrences(item.term, item.type, item.dateStr, toDateStr, item.interval ?? 'day')
    const valuesMap = new Map<string, number>()
    for (const k of Object.keys(item.valuesMap)) {
      valuesMap.set(k, Number(item.valuesMap[k]))
    }
    occ.valuesMap = valuesMap
    occ.total = item.total
    occ.count = item.count
    result.push(occ)
  }
  return result
}

// ==================================================================
// OCCURRENCES TO LOOK FOR (for gatherOccurrences)

/**
 * Build OccurrencesToLookFor from chart/progress config so gatherOccurrences uses the same progress settings.
 * @param {SummariesConfig} config - Plugin config
 * @returns {OccurrencesToLookFor} Config shape expected by gatherOccurrences
 */
function buildOccurrencesToLookForFromChartConfig(config: SummariesConfig): OccurrencesToLookFor {
  return {
    GOYesNo: stringListOrArrayToArray(config.progressYesNo ?? [], ','),
    GOHashtagsCount: stringListOrArrayToArray(config.progressHashtags ?? [], ','),
    GOHashtagsAverage: stringListOrArrayToArray(config.progressHashtagsAverage ?? [], ','),
    GOHashtagsTotal: stringListOrArrayToArray(config.progressHashtagsTotal ?? [], ','),
    GOMentionsCount: stringListOrArrayToArray(config.progressMentions ?? [], ','),
    GOMentionsAverage: stringListOrArrayToArray(config.progressMentionsAverage ?? [], ','),
    GOMentionsTotal: stringListOrArrayToArray(config.progressMentionsTotal ?? [], ','),
    GOChecklistRefNote: config.progressChecklistReferenceNote ?? ''
  }
}

/**
 * Get numeric value for a date from a TMOccurrences; treat missing/NaN as 0 for chart client.
 * @param {TMOccurrences} occ - TMOccurrences instance
 * @param {string} dateStr - Date in YYYY-MM-DD format
 * @returns {number} Value to use in chart series
 */
function valueForDate(occ: TMOccurrences, dateStr: string): number {
  const v = occ.valuesMap.get(dateStr)
  if (v == null || Number.isNaN(v)) return 0
  return Number(v)
}

/**
 * Build tagData (numeric habits) from gatherOccurrences result for chart payload.
 * Preserves contract: { dates, counts, rawDates, timeTags }. timeTags from config (TMOccurrences does not store hadTimeValues).
 * @param {Array<TMOccurrences>} occs - All occurrences (numeric and yes/no)
 * @param {Array<string>} tags - Tag list in display order (with @ or #)
 * @param {Array<string>} rawDates - Sorted date strings in range
 * @param {SummariesConfig} config - For chartTimeTags
 * @returns {Object} tagData for makeChartSummaryHTML
 */
/**
 * Look up TMOccurrences by display tag, trying canonical forms so config entries with or without @/# still find data.
 * @param {Map<string, TMOccurrences>} occByTerm - Map from term to occurrence
 * @param {string} tag - Display tag (e.g. @sleep, sleep, #run)
 * @returns {TMOccurrences | void} Matching occurrence, or undefined
 */
function lookupOccByTag(occByTerm: Map<string, TMOccurrences>, tag: string): TMOccurrences | void {
  let occ = occByTerm.get(tag)
  if (occ) return occ
  if (tag.startsWith('@')) {
    occ = occByTerm.get(tag.slice(1))
  } else if (tag.startsWith('#')) {
    occ = occByTerm.get(tag.slice(1))
  } else {
    occ = occByTerm.get(`@${tag}`) || occByTerm.get(`#${tag}`)
  }
  return occ
}

function buildTagDataFromOccurrences(
  occs: Array<TMOccurrences>,
  tags: Array<string>,
  rawDates: Array<string>,
  config: SummariesConfig
): Object {
  const counts: { [string]: Array<number> } = {}
  const occByTerm = new Map<string, TMOccurrences>()
  occs.forEach((occ) => {
    if (occ.type !== 'yesno') {
      occByTerm.set(occ.term, occ)
    }
  })
  tags.forEach((tag) => {
    const occ = lookupOccByTag(occByTerm, tag)
    counts[tag] = rawDates.map((d) => (occ ? valueForDate(occ, d) : 0))
  })
  const dates = rawDates.map(formatDateForDisplay)
  // timeTags: from config only (TMOccurrences does not store hadTimeValues; future detection could be added)
  const timeTags = Array.isArray(config.chartTimeTags) ? config.chartTimeTags : []
  return {
    dates,
    counts,
    rawDates,
    timeTags
  }
}

/**
 * Build yesNoData and yesNoHabits from gatherOccurrences yes/no results.
 * yesNoHabits order matches gatherOccurrences: GOYesNo first, then checklist items (occ.term may have leading space).
 * @param {Array<TMOccurrences>} yesNoOccs - Occurrences with type === 'yesno'
 * @param {Array<string>} rawDates - Sorted date strings in range
 * @returns {{ yesNoData: Object, yesNoHabits: Array<string> }}
 */
function buildYesNoDataFromOccurrences(
  yesNoOccs: Array<TMOccurrences>,
  rawDates: Array<string>
): { yesNoData: Object, yesNoHabits: Array<string> } {
  const yesNoHabits = yesNoOccs.map((occ) => occ.term.trim())
  const counts: { [string]: Array<number> } = {}
  yesNoOccs.forEach((occ, i) => {
    const habit = yesNoHabits[i]
    counts[habit] = rawDates.map((d) => valueForDate(occ, d))
  })
  const dates = rawDates.map(formatDateForDisplay)
  const yesNoData = {
    dates,
    counts,
    rawDates
  }
  return { yesNoData, yesNoHabits }
}

// ==================================================================
// DISPLAY STATISTICS (count/total/average) - computed on plugin side for Flow typing

/**
 * Format a number to a given number of significant figures (for display).
 * @param {number} num - Value to format
 * @param {number} [sigFigs] - Significant figures (default 3)
 * @returns {string} Formatted string
 */
function formatToSigFigs(num: number, sigFigs?: number): string {
  if (num === 0) return '0'
  const figs = sigFigs ?? 3
  const magnitude = Math.floor(Math.log10(Math.abs(num)))
  const decimals = Math.max(0, figs - magnitude - 1)
  const roundedNum = Number(num.toFixed(decimals))
  return formatLocalizedNumber(roundedNum, undefined, 0, decimals)
}

/**
 * Format decimal hours as H:MM (time-of-day, wraps at 24h).
 * @param {number} decimalHours - Hours as decimal (e.g. 7.5 = 7:30)
 * @returns {string} Time string
 */
function formatTime(decimalHours: number): string {
  const hours = Math.floor(decimalHours) % 24
  const minutes = Math.round((decimalHours % 1) * 60)
  return String(hours) + ':' + String(minutes).padStart(2, '0')
}

/**
 * Format decimal hours as H:MM for total duration (full hours, no wrap at 24).
 * Use for time-tag total display so e.g. 91.67 h shows as "91:40" not "19:40".
 * @param {number} decimalHours - Total hours as decimal (e.g. 91.67 = 91:40)
 * @returns {string} Duration string
 */
function formatDuration(decimalHours: number): string {
  const hours = Math.floor(decimalHours)
  const minutes = Math.round((decimalHours % 1) * 60)
  return String(hours) + ':' + String(minutes).padStart(2, '0')
}

/**
 * Average of values in the last N days that are > 0 (only non-zero days count).
 * @param {Array<number>} data - Per-day values
 * @param {number} days - Number of days to look at (default 7)
 * @returns {number} Average
 */
export function getRecentAverage(data: Array<number>, days?: number): number {
  const n = days ?? 7
  if (!data || !Array.isArray(data)) return 0
  const recentData = data.slice(-n).filter((v) => (Number(v) || 0) > 0)
  if (recentData.length === 0) return 0
  const sum = recentData.reduce((acc, val) => acc + (Number(val) || 0), 0)
  return sum / recentData.length
}

/**
 * Average of the last period (window) containing the most recent day (e.g. last 7-day chunk).
 * @param {Array<number>} data - Per-day values
 * @param {number} periodSize (default 7)
 * @returns {number} Average
 */
export function getLastPeriodAverage(data: Array<number>, periodSize?: number): number {
  const w = periodSize ?? 7
  if (!data || !Array.isArray(data) || data.length === 0) return 0
  const lastPeriodStart = Math.floor((data.length - 1) / w) * w
  const slice = data.slice(lastPeriodStart)
  const sum = slice.reduce((acc, val) => acc + (Number(val) || 0), 0)
  return slice.length > 0 ? sum / slice.length : 0
}

/**
 * Compute displayed count/total/average statistics for each tag (plugin side, Flow-typed).
 * Mirrors logic previously in chartStatsScripts.js so the HTML window only does DOM updates.
 * @param {Object} tagData - Has counts[tag], rawDates, timeTags
 * @param {Array<string>} tags - Tag list in display order
 * @param {SummariesConfig} config - For significantFigures, averageType, time/total/average/count tag lists
 * @returns {Array<TagDisplayStat>} One entry per tag
 */
export function computeTagDisplayStats(tagData: Object, tags: Array<string>, config: SummariesConfig): Array<TagDisplayStat> {
  const toNum = (v: mixed) => Number(v) || 0
  const sigFigs = config.chartSignificantFigures ?? 3
  // Config uses 'period'; client uses 'weekly' for the same behaviour -- normalize here
  const rawAverageType = config.chartAverageType
  const averageType = (rawAverageType === 'none' || rawAverageType === 'moving' || rawAverageType === 'period')
    ? (rawAverageType === 'period' ? 'weekly' : rawAverageType)
    : 'moving'
  const avgLineLabel = averageType === 'weekly' ? 'weekly avg' : '7-day moving avg'
  const timeTagsSet = new Set([
    ...(Array.isArray(tagData.timeTags) ? tagData.timeTags : []),
    ...(Array.isArray(config.chartTimeTags) ? config.chartTimeTags : [])
  ])
  const totalTags = getTotalDisplayTags(config)
  const countTags = getCountDisplayTags(config)
  const isTimeTag = (tag: string) => timeTagsSet.has(tag)
  const isTotalTag = (tag: string) => totalTags.includes(tag)
  const isCountTag = (tag: string) => countTags.includes(tag)

  const totals = tags.map((tag) =>
    (tagData.counts[tag] || []).reduce((sum, val) => sum + toNum(val), 0)
  )

  const result: Array<TagDisplayStat> = []
  tags.forEach((tag, i) => {
    let avgDisplay = ''
    let totalDisplay = ''
    const dataArr = tagData.counts[tag] || []
    const validData = dataArr.filter((v) => toNum(v) > 0)
    if (isTimeTag(tag)) {
      avgDisplay = '--:--'
      if (validData.length > 0) {
        const avgValue = validData.reduce((sum, val) => sum + toNum(val), 0) / validData.length
        avgDisplay = formatTime(avgValue)
      }
    } else {
      avgDisplay = '0'
      if (validData.length > 0) {
        const avgValue = validData.reduce((sum, val) => sum + toNum(val), 0) / validData.length
        avgDisplay = formatToSigFigs(avgValue, sigFigs)
      }
    }
    const total = totals[i]
    if (isTimeTag(tag)) {
      // Time-tag total: use sum(validData) and formatDuration so total matches average's data and shows full duration (no % 24)
      const totalForDisplay = validData.length > 0 ? validData.reduce((s, v) => s + toNum(v), 0) : 0
      totalDisplay = totalForDisplay > 0 ? formatDuration(totalForDisplay) : '0'
    } else {
      totalDisplay = formatToSigFigs(total, sigFigs)
    }

    let avgLineText = '--'
    if (averageType !== 'none') {
      let avg: number
      if (averageType === 'weekly') {
        avg = getLastPeriodAverage(dataArr)
      } else if (isTotalTag(tag)) {
        const recentData = dataArr.slice(-7)
        const sum = recentData.reduce((acc, val) => acc + toNum(val), 0)
        avg = recentData.length > 0 ? sum / recentData.length : 0
      } else {
        avg = getRecentAverage(dataArr)
      }
      if (isTimeTag(tag)) {
        avgLineText = avgLineLabel + ': ' + formatTime(avg)
      } else {
        avgLineText = avgLineLabel + ': ' + formatToSigFigs(avg, sigFigs)
      }
    }

    const stat: TagDisplayStat = { avgDisplay, totalDisplay, avgLineText }
    if (isCountTag(tag)) {
      stat.daysCount = dataArr.filter((v) => toNum(v) > 0).length
    }
    result.push(stat)
  })
  return result
}

// ==================================================================
// CHART CONFIG HELPERS

/**
 * Parse chartNonZeroTags JSON string from settings into an object.
 * @param {string} jsonStr - JSON string (e.g. from settings)
 * @returns {Object} Map of tag name to { min, max }
 */
function parseChartNonZeroTags(jsonStr: string | { [string]: mixed }): { [string]: { min?: number, max?: number } } {
  let parsed: mixed = jsonStr
  if (typeof jsonStr === 'string') {
    if (jsonStr.trim() === '') return {}
    // Tolerate smart quotes, which macOS can substitute when typing into the settings window
    const cleaned = jsonStr.replace(/[“”]/g, '"').replace(/[‘’]/g, "'")
    try {
      parsed = JSON.parse(cleaned)
    } catch (e) {
      logWarn('parseChartNonZeroTags', `Ignoring invalid 'Non-zero Y-axis tags' JSON setting <${jsonStr}>: ${e.message}`)
      return {}
    }
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    logWarn('parseChartNonZeroTags', `Ignoring 'Non-zero Y-axis tags' setting: not a JSON object`)
    return {}
  }
  // Coerce min/max to numbers (e.g. "4.0" -> 4), dropping anything unusable
  const result: { [string]: { min?: number, max?: number } } = {}
  for (const [tag, range] of Object.entries(parsed)) {
    if (typeof range !== 'object' || range === null) continue
    // $FlowFixMe[prop-missing] range is untyped JSON
    const min = Number(range.min)
    // $FlowFixMe[prop-missing] range is untyped JSON
    const max = Number(range.max)
    if (Number.isFinite(min) || Number.isFinite(max)) {
      const entry: { min?: number, max?: number } = {}
      if (Number.isFinite(min)) entry.min = min
      if (Number.isFinite(max)) entry.max = max
      result[tag.trim()] = entry
    }
  }
  logDebug('parseChartNonZeroTags', `Using non-zero Y-axis ranges: ${JSON.stringify(result)}`)
  return result
}

// ===================================================================
// HTML TEMPLATE GENERATION

/**
 * Generate checkbox HTML for tag filters
 * @param {Array<string>} tags - Array of tag names
 * @returns {string} HTML string for checkboxes
 */
function generateTagFilterCheckboxes(tags: Array<string>): string {
  return tags.map((tag, i) => `
        <div class="tag-filter">
          <input type="checkbox" id="tag${i}" class="filter-checkbox" checked>
          <label for="tag${i}">${tag}</label>
        </div>
`).join('\n')
}

/**
 * Generate tag selectors for averages section
 * @param {Array<string>} tags - Array of tag names
 * @returns {string} HTML string for selectors
 */
function generateAverageSelectors(tags: Array<string>): string {
  return tags.map((tag, i) => `
        <div class="tag-selector">
          <input type="checkbox" id="avg-select-${i}" class="avg-selector" checked>
          <label for="avg-select-${i}">${tag}</label>
        </div>
`).join('\n')
}

/**
 * Tags that should show Total (union of progressHashtagsTotal and progressMentionsTotal).
 */
function getTotalDisplayTags(config: SummariesConfig): Array<string> {
  return Array.from(new Set([
    ...(config.progressHashtagsTotal ?? []),
    ...(config.progressMentionsTotal ?? [])
  ]))
}

/**
 * Tags that are "count" type (hashtags-as-counts, mentions-as-counts): union of progressHashtags and progressMentions.
 * These get a "days: N" stat above the chart (N = number of days with at least one occurrence).
 */
function getCountDisplayTags(config: SummariesConfig): Array<string> {
  return Array.from(new Set([
    ...(config.progressHashtags ?? []),
    ...(config.progressMentions ?? [])
  ]))
}

/**
 * Tags that should show Average (union of progressHashtagsAverage and progressMentionsAverage).
 */
function getAverageDisplayTags(config: SummariesConfig): Array<string> {
  return Array.from(new Set([
    ...(config.progressHashtagsAverage ?? []),
    ...(config.progressMentionsAverage ?? [])
  ]))
}

/**
 * Generate tag selectors for totals section
 * @param {Array<string>} tags - Array of tag names
 * @param {SummariesConfig} config - Config with totalTags (from settings)
 * @returns {string} HTML string for selectors
 */
function generateTotalSelectors(tags: Array<string>, config: SummariesConfig): string {
  const totalTags = getTotalDisplayTags(config)
  return tags.map((tag, i) => `
        <div class="tag-selector">
          <input type="checkbox" id="total-select-${i}" class="total-selector" ${totalTags.includes(tag) ? 'checked' : ''}>
          <label for="total-select-${i}">${tag}</label>
        </div>
`).join('\n')
}

/**
 * Generate summary statistics HTML for averages (only shown for tags in progressHashtagsAverage or progressMentionsAverage).
 * @param {Array<string>} tags - Array of tag names
 * @param {SummariesConfig} config - Config with progressHashtagsAverage, progressMentionsAverage
 * @returns {string} HTML string for stats
 */
function generateAverageStats(tags: Array<string>, config: SummariesConfig): string {
  const averageTags = getAverageDisplayTags(config)
  return tags.map((tag, i) => `
        <div class="stat" id="avg-stat-${i}" style="display: ${averageTags.includes(tag) ? 'block' : 'none'}">
          <div class="stat-value" id="avg-value-${i}">0</div>
          <div class="stat-label">${tag}</div>
        </div>
`).join('\n')
}

/**
 * Generate summary statistics HTML for totals (only shown for tags in progressHashtagsTotal or progressMentionsTotal).
 * @param {Array<string>} tags - Array of tag names
 * @param {SummariesConfig} config - Config with progressHashtagsTotal, progressMentionsTotal
 * @returns {string} HTML string for stats
 */
function generateTotalStats(tags: Array<string>, config: SummariesConfig): string {
  const totalTags = getTotalDisplayTags(config)
  return tags.map((tag, i) => `
        <div class="stat" id="total-stat-${i}" style="display: ${totalTags.includes(tag) ? 'block' : 'none'}">
          <div class="stat-value" id="total-value-${i}">0</div>
          <div class="stat-label">${tag}</div>
        </div>
`).join('\n')
}

/**
 * Generate chart container HTML.
 * Average stat only shown for tags in progressHashtagsAverage or progressMentionsAverage.
 * Total stat only shown for tags in progressHashtagsTotal or progressMentionsTotal.
 * @param {Array<string>} tags - Array of tag names
 * @param {SummariesConfig} config - Config with progress*Average and progress*Total arrays
 * @returns {string} HTML string for chart containers
 */
function generateChartContainers(tags: Array<string>, config: SummariesConfig): string {
  const averageTags = getAverageDisplayTags(config)
  const totalTags = getTotalDisplayTags(config)
  const countTags = getCountDisplayTags(config)
  return tags.map((tag, i) => {
    const showDays = countTags.includes(tag)
    const showAvg = averageTags.includes(tag)
    const showTotal = totalTags.includes(tag)
    const metricsParts = []
    if (showDays) {
      metricsParts.push(`<span class="stat-label">days:</span><span class="stat-value chart-header-days-value" id="chart-header-days-value-${i}"></span>`)
    }
    if (showAvg) {
      metricsParts.push(`<span class="stat-label ${showDays ? 'padleft' : ''}">avg:</span><span class="stat-value chart-header-avg-value" id="chart-header-avg-value-${i}"></span>`)
    }
    if (showTotal) {
      metricsParts.push(`<span class="stat-label ${showDays || showAvg ? 'padleft' : ''}">total:</span><span class="stat-value chart-header-total-value" id="chart-header-total-value-${i}"></span>`)
    }
    const metricsHTML = metricsParts.length > 0 ? metricsParts.join('') : ''
    return `
        <div class="chart-wrapper" id="wrapper${i}">
          <div class="chart-header">
            <div class="chart-title">${tag}</div>
            <div class="chart-header-metrics">${metricsHTML}</div>
          </div>
          <div class="chart-container">
            <canvas id="chart${i}"></canvas>
          </div>
        </div>
`
  }).join('\n')
}

/**
 * Generate checkbox HTML for yes/no habit filters
 * @param {Array<string>} habits - Array of habit names
 * @returns {string} HTML string for checkboxes
 */
function generateYesNoFilterCheckboxes(habits: Array<string>): string {
  return habits.map((habit, i) => `
    <div class="tag-filter">
      <input type="checkbox" id="yesno${i}" class="filter-checkbox" checked>
      <label for="yesno${i}">${habit}</label>
    </div>
`).join('\n')
}

/**
 * Generate combined yes/no habits container
 * @param {Array<string>} habits - Array of habit names
 * @returns {string} HTML string for combined container
 */
function generateYesNoCombinedContainer(): string {
  return `
    <div class="chart-wrapper">
      <div class="section-title">Yes/No Habits</div>
      <div class="viz-display yesno-heatmap-section" id="yesno-heatmap-section"></div>
    </div>
`
}

/**
 * Generate inline CSS variables for chart heights (from settings).
 * Main styles live in requiredFiles/chartStats.css and are loaded via link tag.
 * @param {SummariesConfig} config - Config with chartHeight (from settings)
 * @returns {string} Inline style string for :root
 */
function generateChartStyleVars(config: SummariesConfig): string {
  const chartHeight = config.chartHeight ?? 180
  // const yesNoChartHeight = config.chartYesNoChartHeight ?? 120
  // return `:root { --chart-height: ${chartHeight}px; --yesno-chart-height: ${yesNoChartHeight}px; }`
  return `:root { --chart-height: ${chartHeight}px; }`
}

/**
 * Generate client-side JavaScript.
 * This passes data as JSON to the client-side JavaScript for the charting.
 * 
 * @author @AI
 * @param {Object} tagData - Chart data for numeric tags
 * @param {Object} yesNoData - Chart data for yes/no habits.
 * @param {Array<string>} tags - Array of tag names
 * @param {Array<string>} yesNoHabits - Array of yes/no habit names
 * @param {SummariesConfig} config - Config for client (must include resolved colors array)
 * @returns {string} JavaScript code string
 */
function generateClientScript(tagData: Object, yesNoData: Object, tags: Array<string>, yesNoHabits: Array<string>, config: Object): string {
  return `
  const tagData = ${JSON.stringify(tagData)};
  const yesNoData = ${JSON.stringify(yesNoData)};
  const tags = ${JSON.stringify(tags)};
  const yesNoHabits = ${JSON.stringify(yesNoHabits)};
  const config = ${JSON.stringify(config)};
  if (typeof window.initChartStats === 'function') {
    window.initChartStats(tagData, yesNoData, tags, yesNoHabits, config);
  } else {
    console.error('Chart Stats: initChartStats not loaded (chartStatsScripts.js)');
  }
`
}

  // ================================================================
  // DISPLAY STATISTICS

/**
 * Generate HTML for the habit charting view
 * @param {Object} tagData - Data from collectTagData
 * @param {Object} yesNoData - Data from collectYesNoData
 * @param {Array<string>} tags - Array of tags being tracked
 * @param {Array<string>} yesNoHabits - Array of yes/no habits being tracked
 * @param {string} selectedPeriod - Period code currently being displayed (e.g. 'wtd', 'last7d')
 * @param {string} periodString - Human-readable period description
 * @param {string} fromDateStr - Start date (YYYY-MM-DD)
 * @param {string} toDateStr - End date (YYYY-MM-DD)
 * @param {SummariesConfig} config - other config options
 * @returns {string} HTML string
 */
async function makeChartSummaryHTML(
  tagData: Object,
  yesNoData: Object,
  tags: Array<string>,
  yesNoHabits: Array<string>,
  selectedPeriod: string,
  periodString: string,
  fromDateStr: string,
  toDateStr: string,
  config: SummariesConfig
): Promise<string> {
  const colors = await loadCustomColors()
  const checkboxesHTML = generateTagFilterCheckboxes(tags)
  const avgSelectorsHTML = generateAverageSelectors(tags)
  const totalSelectorsHTML = generateTotalSelectors(tags, config)
  const avgStatsHTML = generateAverageStats(tags, config)
  const totalStatsHTML = generateTotalStats(tags, config)
  const chartsHTML = generateChartContainers(tags, config)
  const yesNoCheckboxesHTML = generateYesNoFilterCheckboxes(yesNoHabits)
  const yesNoCombinedHTML = generateYesNoCombinedContainer()
  const chartStyleVars = generateChartStyleVars(config)

  // Tooltip titles: full localised date (e.g. "Sun, 8 Feb 2026") for each point, using moment + user locale
  const rawDates = tagData.rawDates ?? []
  const locale = getLocale({})
  const tooltipTitles = rawDates.map((dateStr) => moment(dateStr).locale(locale).format('ddd, D MMM YYYY'))
  const tagDataWithTooltips = { ...tagData, tooltipTitles }

  // Display statistics (count/total/average) computed on plugin side; client only does DOM updates
  const tagDisplayStats = computeTagDisplayStats(tagData, tags, config)

  // The JS-in-HTML scripts expects to have a config object with .colors, .timeTags, .totalTags, .nonZeroTags, .significantFigures, .averageType, .chartGridColor, .averageTags, .countTags, .tagDisplayStats
  // timeTags: tags that had at least one [H]H:MM value (sums/averages display in time format); fall back to user setting
  // averageTags: tags that get the average line (moving/weekly) and avg stat; from progressHashtagsAverage + progressMentionsAverage
  // countTags: hashtags-as-counts and mentions-as-counts; get "days: N" stat above chart
  // totalTags: same as getTotalDisplayTags so client total display and average-line behaviour match the visible Totals stats
  const configForWindowScripts = {
    colors,
    // Combine tagData.timeTags and config.chartTimeTags, de-dupe, and use as the timeTags list
    timeTags: Array.from(new Set([
      ...(Array.isArray(tagData.timeTags) ? tagData.timeTags : []),
      ...(Array.isArray(config.chartTimeTags) ? config.chartTimeTags : [])
    ])),
    totalTags: getTotalDisplayTags(config),
    averageTags: getAverageDisplayTags(config),
    countTags: getCountDisplayTags(config),
    nonZeroTags: parseChartNonZeroTags(config.chartNonZeroTags ?? '{}'),
    significantFigures: config.chartSignificantFigures ?? 3,
    averageType: config.chartAverageType ?? 'moving',
    chartGridColor: getChartGridColor(),
    chartAxisTextColor: getChartAxisTextColor(),
    // Use same theme-mode detection as NPThemeToCSS (via Editor.currentTheme.mode)
    currentThemeMode: Editor.currentTheme?.mode ?? 'light',
    locale: getLocale({}),
    tagDisplayStats
  }
  const script = generateClientScript(tagDataWithTooltips, yesNoData, tags, yesNoHabits, configForWindowScripts)

  // Chart.js: try CDN first, fall back to local bundled copy (requiredFiles/chart.umd.min.js)
  const chartJsLoaderScript = `
<script type="text/javascript">
(function() {
  function loadChart(src, onError) {
    var s = document.createElement('script');
    s.src = src;
    s.onerror = onError;
    s.onload = function() { window.__chartJsLoaded = true; };
    document.head.appendChild(s);
  }
  loadChart('${chartJsCdnUrl}', function() {
    loadChart('${chartJsLocalPath}', function() { console.error('Chart.js: CDN and local load failed'); });
  });
})();
</script>
`

  const body = `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    ${chartJsLoaderScript}
    <!-- for NotePlan to use -->
    <link rel="stylesheet" href="chartStats.css">
    <script type="text/javascript" src="chartStatsScripts.js"></script>
    
    <!-- for local development to use -->
    <link rel="stylesheet" href="../../jgclark.Summaries/chartStats.css">
    <script type="text/javascript" src="../../jgclark.Summaries/chartStatsScripts.js"></script>
    <style>${chartStyleVars}</style>
  </head>

  <body>
    <!-- <div class="header">
       <h1>Habit Charting</h1>
     </div> -->

    <div class="controls-wrapper">
      <div class="config-section">
        <div class="config-section-main">
          <!-- <div class="section-title">Configuration</div> -->
          <div class="section-title">Period</div>

          <!-- Legacy numeric 'Days to show' control kept for reference
          <div class="days-input-group">
            <label for="days-input">Days to show:</label>
            <input type="number" id="days-input" class="days-input" value="" min="1" max="365" onkeypress="if(event.key==='Enter')updateDays()">
            <button class="update-btn" onclick="updateDays()">Update</button>
          </div>
          -->

          <div class="period-select-group">
            <!-- <label for="period-select">Period:</label> -->
            <select id="period-select" class="period-select" onchange="updatePeriod()">
              <option value="wtd"${selectedPeriod === 'wtd' ? ' selected' : ''}>week to date</option>
              <option value="last7d"${selectedPeriod === 'last7d' ? ' selected' : ''}>last 7 days</option>
              <option value="last2w"${selectedPeriod === 'last2w' ? ' selected' : ''}>last 2 weeks</option>
              <option value="mtd"${selectedPeriod === 'mtd' ? ' selected' : ''}>month to date</option>
              <option value="last4w"${selectedPeriod === 'last4w' ? ' selected' : ''}>last 4 weeks</option>
              <option value="qtd"${selectedPeriod === 'qtd' ? ' selected' : ''}>quarter to date</option>
              <option value="last3m"${selectedPeriod === 'last3m' ? ' selected' : ''}>last 3 months</option>
              <option value="customRange"${selectedPeriod === 'customRange' ? ' selected' : ''}>Custom range...</option>
            </select>
            <span id="period-summary-label" class="stat-label${selectedPeriod === 'customRange' ? ' hidden' : ''}">
              ${fromDateStr && toDateStr ? `(${fromDateStr} - ${toDateStr})` : ''}
            </span>
            <span id="custom-range-controls" class="custom-date-controls${selectedPeriod === 'customRange' ? '' : ' hidden'}">
              <input
                type="date"
                id="custom-from-date"
                class="custom-date-input"
                value="${fromDateStr || ''}"
                aria-label="From date"
              >
              <input
                type="date"
                id="custom-to-date"
                class="custom-date-input"
                value="${toDateStr || ''}"
                aria-label="To date"
              >
              <button class="update-btn" onclick="generateCustomRange()">Generate</button>
            </span>
          </div>
        </div>
        <button
          type="button"
          class="settings-cog-button"
          title="Open plugin settings"
          aria-label="Open plugin settings"
          onclick="openPluginSettings()"
        >
          <svg class="settings-cog-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path fill="currentColor" d="M19.14 12.94c.04-.31.06-.63.06-.94s-.02-.63-.06-.94l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.6-.22l-2.39.96a7.03 7.03 0 0 0-1.63-.94l-.36-2.54A.5.5 0 0 0 13.9 2h-3.8a.5.5 0 0 0-.49.42l-.36 2.54c-.58.23-1.12.54-1.63.94l-2.39-.96a.5.5 0 0 0-.6.22L2.71 8.48a.5.5 0 0 0 .12.64l2.03 1.58c-.04.31-.06.63-.06.94s.02.63.06.94L2.83 14.52a.5.5 0 0 0-.12.64l1.92 3.32c.14.24.43.34.7.22l2.39-.96c.5.4 1.05.72 1.63.94l.36 2.54c.05.24.25.42.49.42h3.8c.24 0 .44-.18.49-.42l.36-2.54c.58-.23 1.12-.54 1.63-.94l2.39.96c.27.11.56.02.7-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.03-1.58zM12 15.5A3.5 3.5 0 1 1 12 8.5a3.5 3.5 0 0 1 0 7z"/>
          </svg>
        </button>
        </div>

          <!--
          <button class="collapsible-toggle" onclick="toggleFilters()">
            <span id="filter-toggle-icon">▼</span> Habit Filters
          </button>
        </div>

        <div class="collapsible-content" id="habit-filters">
          <div class="filter-group">
            <div class="filter-group-title">Numeric Habits</div>
            <div class="tag-filters">
${checkboxesHTML}
            </div>
          </div>

          <div class="filter-group">
            <div class="filter-group-title">Yes/No Habits</div>
            <div class="tag-filters">
${yesNoCheckboxesHTML}
            </div>
          </div>

          <div class="filter-group">
            <div class="filter-group-title">Show in Averages</div>
            <div class="tag-selectors-compact">
${avgSelectorsHTML}
            </div>
          </div>

          <div class="filter-group">
            <div class="filter-group-title">Show in Totals</div>
            <div class="tag-selectors-compact">
${totalSelectorsHTML}
            </div>
          </div>
        </div>
          -->
    </div>

    <div class="charts-container">
${yesNoCombinedHTML}
    </div>

    <!-- <div class="section-divider"></div> -->

    <div class="stats-wrapper">
      <div class="stats-section">
        <div class="section-title">Averages</div>
        <span class="stat-label">(Over each data point, not each day)</span>
        <div class="stats">
${avgStatsHTML}
        </div>
      </div>

      <div class="stats-section">
        <div class="section-title">Totals</div>
        <div class="stats">
${totalStatsHTML}
        </div>
      </div>
    </div>

<!--
     <div class="section-header h2">
      <span>Numeric Habits</span>
      <span class="habit-type-badge">Value Tracking</span> 
    </div>
-->

    <div class="charts-container">
${chartsHTML}
    </div>

    <script>(function runWhenChartReady(){if(typeof window.Chart!=="undefined"){${script}}else{setTimeout(runWhenChartReady,20);}})();</script>
  </body>
</html>`
  
  return body
}
