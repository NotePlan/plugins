// @flow
//-----------------------------------------------------------------------------
// Summary settings helper module for jgclark.Summaries plugin
// Last updated: 2026-03-07 for v1.1.0.b9 by @jgclark
//-----------------------------------------------------------------------------

import pluginJson from '../plugin.json'
import type { ChartThemeChoice } from './progressChartImage'
import { logError } from '@helpers/dev'
import { type headingLevelType } from '@helpers/general'
import { type TPeriodCode } from '@helpers/NPdateTime'

const pluginID = 'jgclark.Summaries'

//-----------------------------------------------------------------------------
// How to render summaries: the 'How to render summaries?' setting

/** Image, with numeric items as line sparklines (with a small dot on each day that has a value, slightly larger for the latest) */
export const RENDER_IMAGE_SPARKLINES = "Image (with 'sparkline' graphs)"
/** Image, with numeric items as bar charts */
export const RENDER_IMAGE_BARS = 'Image (with bar charts)'
/** Text statistics, with ASCII-art bar charts */
export const RENDER_TEXT_BARS = 'Text with bar charts'
/** Text statistics only */
export const RENDER_TEXT_NO_CHARTS = 'Text with no charts'
export type RenderMode = typeof RENDER_IMAGE_SPARKLINES | typeof RENDER_IMAGE_BARS | typeof RENDER_TEXT_BARS | typeof RENDER_TEXT_NO_CHARTS
export const RENDER_MODES: Array<RenderMode> = [RENDER_IMAGE_SPARKLINES, RENDER_IMAGE_BARS, RENDER_TEXT_BARS, RENDER_TEXT_NO_CHARTS]
export const DEFAULT_RENDER_MODE: RenderMode = RENDER_IMAGE_SPARKLINES

export type SummariesConfig = {
  // Common settings ...
  foldersToExclude: Array<string>,
  headingLevel: headingLevelType,
  progressYesNoChars: string,
  excludeToday: boolean,
  // for appendProgressUpdate ...
  progressPeriod: TPeriodCode,
  progressDestination: string,
  progressHeading: string,
  progressRenderMode: RenderMode,
  progressChartTheme: ChartThemeChoice,
  progressChartWidth: number,
  progressYesNo: Array<string>,
  progressHashtags: Array<string>,
  progressHashtagsAverage: Array<string>,
  progressHashtagsTotal: Array<string>,
  progressMentions: Array<string>,
  progressMentionsAverage: Array<string>,
  progressMentionsTotal: Array<string>,
  progressChecklistReferenceNote: string,
  // for periodStats ...
  folderToStore: string,
  PSStatsHeading: string, // was "statsHeading"
  PSShowSparklines: boolean, // was "periodStatsShowSparklines"
  PSHowAsHashtagOrMention: boolean, // was "showAsHashtagOrMention"
  PSYesNo: Array<string>, // both hashtags and mentions. Was "periodStatsYesNo"
  PSHashtagsCount: Array<string>, // was "includedHashtags"
  PSHashtagsAverage: Array<string>, // was "periodStatsHashtagsAverage"
  PSHashtagsTotal: Array<string>, // was "periodStatsHashtagsTotal"
  // PSHashtagsToExclude: Array<string>, // was "excludeHashtags"
  PSMentionsCount: Array<string>, // was "periodStatsMentions"
  PSMentionsAverage: Array<string>, // was "periodStatsMentionsAverage"
  PSMentionsTotal: Array<string>, // was "periodStatsMentionsTotal"
  // PSMentionsToExclude: Array<string>, // was "excludeMentions"
  // for todayProgress ...
  todayProgressHeading: string,
  todayProgressItems: Array<string>,
  // for charts ...
  weeklyStatsItems: Array<string>,
  weeklyStatsDuration: ?number,
  weeklyStatsIncludeCurrentWeek: boolean,
  // chart summary stats (new in v1.1.0) ...
  chartDefaultDaysBack?: number,
  chartHeight?: number,
  chartTimeTags?: Array<string>,
  chartTotalTags?: Array<string>,
  chartNonZeroTags?: string, // JSON object string, parse in chartStats  e.g. "{ \"@bedtime\":{\"min\":20,\"max\":24}, \"@sleep\":{\"min\":5,\"max\":10} }"
  chartSignificantFigures?: number,
  chartAverageType?: 'none' | 'moving' | 'period', // none | 7-day moving avg | 7-day period avg
  // chartYesNoHabits?: Array<string>,
  // chart colors: single comma-separated string
  chartColors?: string,
  // hidden / debugging ...
  _logLevel?: string,
  useDemoData?: boolean,
}

/**
 * Get config settings using Config V2 system.
 * @returns {Promise<SummariesConfig>} Object with configuration
 * @throws {Error} If settings cannot be loaded
 */
export async function getSummariesSettings(): Promise<SummariesConfig> {
  try {
    // Get settings using ConfigV2
    const v2Config: ?SummariesConfig = await DataStore.loadJSON(`../${pluginID}/settings.json`)

    if (v2Config == null || Object.keys(v2Config).length === 0) {
      throw new Error(`Cannot find settings for '${pluginID}' plugin`)
    }

    return v2Config
  } catch (err) {
    logError(pluginJson, `${err.name}: ${err.message}`)
    throw err
  }
}
