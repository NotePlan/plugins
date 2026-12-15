// @flow
//-----------------------------------------------------------------------------
// Static PNG version of the '/progress update' sparklines, saved into a note.
// Chart.js needs a real <canvas>, which the plugin's JSContext doesn't have, so
// this briefly opens a small HTML window, draws one Chart.js sparkline per item
// plus its label and summary text onto a single canvas, reads it back as a PNG,
// saves it in the note's `_attachments` folder, and returns an image link.
// Jonathan Clark, @jgclark
// Last updated 2026-12-15 for v1.3.0 by @Claude & @jgclark
//-----------------------------------------------------------------------------

import type { TMOccurrences } from './TMOccurrences'
import { loadCustomColors } from './chartStats'
import { logDebug, logError, logInfo, logWarn, timer } from '@helpers/dev'
import { showHTMLV2, type HtmlWindowOptions } from '@helpers/HTMLView'
import { fontPropertiesFromNP, RGBColourConvert } from '@helpers/NPThemeToCSS'
import { encodeAttachmentPath, noteBaseName, pluginDataPathForNote } from '@helpers/NPEmbeddedMedia'
import { closeWindowFromCustomId } from '@helpers/NPWindows'

//-----------------------------------------------------------------------------
// Style switches

/** Fill numeric items with a vertical gradient (faint at zero, full colour at the period's maximum): the bars, or the area under the sparkline line */
const useGradientBars = true

//-----------------------------------------------------------------------------
// Layout constants

/** Height of each item's sparkline chart (rem) */
export const SPARKLINE_CHART_HEIGHT_REM = 1.8
/** Vertical gap between one item's row and the next (rem) */
export const SPARKLINE_ROW_GAP_REM = 0.3
/** Upper limit on the width given to each day in a chart or row of Yes/No cells (rem) */
const SPARKLINE_MAX_DAY_WIDTH_REM = 1.0
/** Upper limit on a sparkline's width (rem), so long periods squeeze up rather than make a very wide image */
const SPARKLINE_MAX_WIDTH_REM = 20
/** Gap between label, chart and summary text (rem) */
const COLUMN_GAP_REM = 0.5
/** Font size for label and summary text (rem) */
const TEXT_SIZE_REM = 0.875
/** Height of each Yes/No item's row of day cells (rem). (Between these rows is the usual SPARKLINE_ROW_GAP_REM.) */
export const YESNO_CELL_HEIGHT_REM = 1.00
/** Vertical gap where the rows switch between Yes/No items and charts (rem) */
export const YESNO_TO_CHART_GAP_REM = 0.6
/** Corner radius of Yes/No day cells, as a fraction of cell width. (Not rounded to whole pixels, as the cells can be only a few px wide, and the PNG is drawn at PIXEL_RATIO.) */
const YESNO_CELL_RADIUS_FRACTION = 0.35
/** Horizontal gap between Yes/No day cells (px). The row keeps the same overall width, so the cells get narrower as this grows. */
const YESNO_CELL_GAP_PX = 3
/** Width of the grey y=0 axis line under each numeric chart (px). 1/PIXEL_RATIO gives a 1-device-pixel hairline. */
const AXIS_LINE_WIDTH_PX = 0.5
/** How far the text baseline sits above the bottom of the chart's bars (px) */
const BASELINE_INSET_PX = 4
/** Padding (in the theme's background colour) around the whole image (rem), so the content sits clear of the frame NotePlan draws round images */
const IMAGE_PADDING_REM = 0.5
/** Width (px) the whole image aims for, if the 'Chart image width' setting isn't a positive number */
export const DEFAULT_IMAGE_WIDTH_PX = 600
/** Pixels per rem: the WebView default, and NotePlan's default editor font size */
const PX_PER_REM = 16
/** Pixel density the PNG is drawn at. The PNG is tagged with a matching DPI, so it displays at 1/PIXEL_RATIO of its pixel size */
const PIXEL_RATIO = 2

const WINDOW_CUSTOM_ID = 'jgclark.Summaries.progressChartImage'
const MAX_WAIT_MS = 10000
const POLL_INTERVAL_MS = 100

const chartJsCdnUrl = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js'
const chartJsLocalPath = './chart.umd.min.js'

//-----------------------------------------------------------------------------

/** Which theme the PNG is drawn in: the 'Chart image theme' setting */
export type ChartThemeChoice = 'current mode' | 'dark mode' | 'light mode'

/** Colours and font taken from the theme the PNG is drawn in */
type ChartTheme = {
  name: string,
  isLight: boolean,
  bgColor: string,
  tintColor: string,
  bodyFontNP: string, // NotePlan font name of the theme's body text
}

type ChartRow = {
  term: string,
  type: string,
  values: Array<number | null>,
  summary: string,
  color: string,
}

/**
 * Make a PNG of sparkline charts for these items, save it next to `destNote`, and return a markdown image link to it.
 * The PNG has a stable name derived from `nameStem`, so a refresh overwrites the earlier image rather than adding another.
 * @param {Array<TMOccurrences>} occObjs - items in the order they appear in the text output
 * @param {CoreNoteFields} destNote - note the image will be linked from
 * @param {string} nameStem - used to name the PNG (e.g. the section heading)
 * @param {ChartThemeChoice} themeChoice - draw in the current theme, or always the user's dark or light theme (default: 'current mode')
 * @param {number} imageWidthPx - width (px) the whole image aims for: the 'Chart image width' setting (default: DEFAULT_IMAGE_WIDTH_PX)
 * @param {boolean} useSparklineStyle - draw numeric items as line sparklines (true, the default), or as bar charts (false)
 * @returns {Promise<string>} markdown image link, or '' if the image couldn't be made
 */
export async function makeProgressChartImageLink(
  occObjs: Array<TMOccurrences>,
  destNote: CoreNoteFields,
  nameStem: string,
  themeChoice: ChartThemeChoice = 'current mode',
  imageWidthPx: number = DEFAULT_IMAGE_WIDTH_PX,
  useSparklineStyle: boolean = true,
): Promise<string> {
  const startTime = new Date()
  try {
    if (occObjs.length === 0) return ''
    const pngBase64 = await renderProgressChartPNG(occObjs, getChartTheme(themeChoice), getTargetImageWidth(imageWidthPx), useSparklineStyle)
    if (!pngBase64) return ''

    const fileName = `${slugify(nameStem) || 'progress'}.png`
    const relPath = `${noteBaseName(destNote.filename)}_attachments/${fileName}`
    const dataPath = pluginDataPathForNote(destNote.type, destNote.filename, relPath)
    const saved = DataStore.saveData(pngBase64, dataPath, false)
    if (!saved) {
      logError('makeProgressChartImageLink', `Couldn't save PNG to '${dataPath}'`)
      return ''
    }
    logInfo('makeProgressChartImageLink', `Saved progress chart PNG '${relPath}' for note '${destNote.filename}' in ${timer(startTime)}`)
    return `![image](${encodeAttachmentPath(relPath)})`
  } catch (error) {
    logError('makeProgressChartImageLink', error.message)
    return ''
  }
}

/**
 * Width (px) the whole image should aim for: the 'Chart image width' setting, or DEFAULT_IMAGE_WIDTH_PX if that isn't a positive number.
 * @param {mixed} widthSetting
 * @returns {number}
 */
function getTargetImageWidth(widthSetting: mixed): number {
  const setting = Number(widthSetting)
  const width = Number.isFinite(setting) && setting > 0 ? setting : DEFAULT_IMAGE_WIDTH_PX
  logDebug('getTargetImageWidth', `'${String(widthSetting)}' -> ${String(width)}px`)
  return width
}

/**
 * Draw the chart in a temporary HTML window, and return the PNG as base64 (without the data URL prefix).
 * @param {Array<TMOccurrences>} occObjs
 * @param {ChartTheme} theme - colours and font to draw in
 * @param {number} targetImageWidth - width (px) the whole image aims for
 * @param {boolean} useSparklineStyle - numeric items as line sparklines, rather than bar charts
 * @returns {Promise<?string>}
 */
async function renderProgressChartPNG(occObjs: Array<TMOccurrences>, theme: ChartTheme, targetImageWidth: number, useSparklineStyle: boolean): Promise<?string> {
  const colors = await loadCustomColors()
  const rows: Array<ChartRow> = occObjs.map((occ, i) => ({
    term: occ.getTerm(),
    type: occ.type,
    values: occ.getValues().map((v) => (Number.isNaN(v) ? null : v)),
    // Yes/No rows show % of days done, as in the Yes/No Habits heatmap; others use the same summary text as the note
    summary: occ.type === 'yesno' ? yesNoPercentStr(occ.getValues()) : occ.getSummaryForPeriod('text'),
    color: colors[i % colors.length].border,
  }))
  const isLight = theme.isLight
  const fontFamily = getThemeBodyFontFamily(theme.bodyFontNP)
  const layout = {
    rowHeight: SPARKLINE_CHART_HEIGHT_REM * PX_PER_REM,
    rowGap: SPARKLINE_ROW_GAP_REM * PX_PER_REM,
    maxDayWidth: SPARKLINE_MAX_DAY_WIDTH_REM * PX_PER_REM,
    targetImageWidth,
    maxChartWidth: SPARKLINE_MAX_WIDTH_REM * PX_PER_REM,
    columnGap: COLUMN_GAP_REM * PX_PER_REM,
    fontSize: TEXT_SIZE_REM * PX_PER_REM,
    pixelRatio: PIXEL_RATIO,
    fontFamily,
    fontFamilyNames: fontFamily
      .split(',')
      .map((f) => f.trim().replace(/^["']|["']$/g, ''))
      .filter((f) => f !== '' && !/^(-apple-system|BlinkMacSystemFont|system-ui|sans-serif|serif|monospace)$/i.test(f)),
    textColor: isLight ? '#333333' : '#CCCCCC',
    // Background of the whole image: the theme's editor background (as NPThemeToCSS's --bg-main-color)
    bgColor: theme.bgColor,
    // Yes/No cells: theme tint fill for 'done', and divider colour outline (as NPThemeToCSS's --divider-color)
    yesColor: theme.tintColor,
    cellBorderColor: isLight ? '#CDCFD0' : '#52535B',
    yesNoRowHeight: YESNO_CELL_HEIGHT_REM * PX_PER_REM,
    groupGap: YESNO_TO_CHART_GAP_REM * PX_PER_REM,
    yesNoCellRadiusFraction: YESNO_CELL_RADIUS_FRACTION,
    yesNoCellGap: YESNO_CELL_GAP_PX,
    axisLineWidth: AXIS_LINE_WIDTH_PX,
    baselineInset: BASELINE_INSET_PX,
    imagePadding: IMAGE_PADDING_REM * PX_PER_REM,
    useSparklineStyle,
    useGradientBars,
  }

  const html = makeRenderHTML(rows, layout)
  const winOptions: HtmlWindowOptions = {
    customId: WINDOW_CUSTOM_ID,
    windowTitle: 'Making progress chart…',
    width: 320,
    height: 120,
    shouldFocus: false,
    showInMainWindow: false,
    savedFilename: 'progress-chart-image.html',
  }
  const shown = await showHTMLV2(html, winOptions)
  if (!shown) {
    logWarn('renderProgressChartPNG', `Couldn't open window to draw the chart`)
    return null
  }

  let result = ''
  const start = Date.now()
  try {
    while (Date.now() - start < MAX_WAIT_MS) {
      const _loops = spinWait(POLL_INTERVAL_MS)
      const res: mixed = await HTMLView.runJavaScript(`window.__progressChartResult || ''`, WINDOW_CUSTOM_ID)
      result = res == null ? '' : String(res)
      if (result !== '') break
    }
    const diag: mixed = await HTMLView.runJavaScript(`window.__progressChartDiag || ''`, WINDOW_CUSTOM_ID)
    logDebug('renderProgressChartPNG', `- ${String(diag ?? '')}`)
  } finally {
    closeWindowFromCustomId(WINDOW_CUSTOM_ID)
  }

  if (result.startsWith('data:image/png;base64,')) {
    logDebug('renderProgressChartPNG', `- got PNG of ${result.length} chars after ${Date.now() - start}ms`)
    return result.slice('data:image/png;base64,'.length)
  }
  logError('renderProgressChartPNG', result === '' ? `Timed out after ${MAX_WAIT_MS}ms waiting for chart` : `Chart window reported: ${result}`)
  return null
}

/**
 * Percentage of days done, for a Yes/No item.
 * @param {Array<number>} values - 1 for yes, 0 for no
 * @returns {string} e.g. '57%'
 */
function yesNoPercentStr(values: Array<number>): string {
  const done = values.filter((v) => v > 0).length
  return values.length > 0 ? `${Math.round((done / values.length) * 100)}%` : '0%'
}

/**
 * Colours and body font of the theme to draw the PNG in: the current theme, or the user's chosen dark or light theme
 * (NotePlan's Preferences > Themes). Falls back to the current theme if the dark/light one can't be found.
 * @param {ChartThemeChoice} themeChoice
 * @returns {ChartTheme}
 */
function getChartTheme(themeChoice: ChartThemeChoice): ChartTheme {
  const currentTheme: any = NotePlan.currentTheme ?? Editor.currentTheme
  let theme: any = currentTheme
  let wantedMode = ''
  if (themeChoice === 'dark mode' || themeChoice === 'light mode') {
    wantedMode = themeChoice === 'dark mode' ? 'dark' : 'light'
    const wantedName = String(DataStore.preference(wantedMode === 'dark' ? 'themeDark' : 'themeLight') ?? '').replace(/\.json$/, '')
    // The preference may hold the theme's name or its filename (without '.json'), so match either
    const stripJSON = (n: mixed): string => String(n ?? '').replace(/\.json$/, '')
    const match = Editor.availableThemes.find((t) => stripJSON(t.name) === wantedName || stripJSON(t.filename) === wantedName)
    if (match) {
      theme = match
    } else {
      logWarn('getChartTheme', `Couldn't find your ${wantedMode} theme '${wantedName}', so will use ${wantedMode} mode colours with the current theme's font`)
    }
  }
  const values: any = theme?.values ?? {}
  // Mode: as asked for, else the theme's own
  const mode = wantedMode !== '' ? wantedMode : (theme?.mode ?? values.mode ?? 'light')
  const isLight = mode === 'light'
  // If falling back to the current theme for a dark/light choice whose mode differs, its background and tint may not suit, so use defaults
  const useThemeColours = theme !== currentTheme || wantedMode === '' || (currentTheme?.mode ?? values.mode ?? 'light') === mode
  const result: ChartTheme = {
    name: String(theme?.name ?? '').replace(/\.json$/, ''),
    isLight,
    bgColor: (useThemeColours && values.editor?.backgroundColor) ? RGBColourConvert(values.editor.backgroundColor) : isLight ? '#FFFFFF' : '#1D1E1F',
    tintColor: (useThemeColours && values.editor?.tintColor) ? RGBColourConvert(values.editor.tintColor) : '#E9C0A2',
    bodyFontNP: values.styles?.body?.font ?? currentTheme?.values?.styles?.body?.font ?? '',
  }
  logDebug('getChartTheme', `'${themeChoice}' -> theme '${result.name}' (${mode}): bg ${result.bgColor}, tint ${result.tintColor}, font '${result.bodyFontNP}'`)
  return result
}

/**
 * CSS font-family list for a theme's body (note text) font.
 * @param {string} npFontName - NotePlan font name, from the theme's styles.body.font
 * @returns {string}
 */
function getThemeBodyFontFamily(npFontName: string): string {
  const fallback = '-apple-system, BlinkMacSystemFont, "Helvetica Neue", sans-serif'
  try {
    if (npFontName === '') return fallback
    const decl = fontPropertiesFromNP(npFontName).find((p) => p.startsWith('font-family:'))
    const family = decl ? decl.replace(/^font-family:\s*/, '').replace(/;$/, '') : ''
    // Map Apple's system font name to the form canvas understands
    const result = family.replace(/"-apple-system"/g, '-apple-system')
    logDebug('getThemeBodyFontFamily', `theme body font '${npFontName}' -> '${result}'`)
    return result !== '' ? `${result}, sans-serif` : fallback
  } catch (error) {
    logWarn('getThemeBodyFontFamily', error.message)
    return fallback
  }
}

/**
 * Busy-wait for a short time. (Promise-based delays like delayMs() fail in some NotePlan builds, where
 * the Promise constructor isn't available to plugins.) The awaited runJavaScript() calls between these
 * waits let NotePlan get on with other work.
 * @param {number} ms
 */
function spinWait(ms: number): number {
  const until = Date.now() + ms
  let loops = 0
  while (Date.now() < until) {
    loops++ // (gives the loop a body, so the bundler doesn't drop it)
  }
  return loops
}

/**
 * Lower-case, dash-separated version of a string, safe for a filename.
 * @param {string} s
 * @returns {string}
 */
function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/\[[^\]]*\]\([^)]*\)/g, '') // drop any markdown links
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
}

/**
 * HTML for the temporary window. Its script draws each sparkline with Chart.js, composites them with label
 * and summary text onto one canvas, and sets `window.__progressChartResult` to a PNG data URL (or 'error: ...').
 * @param {Array<ChartRow>} rows
 * @param {Object} layout
 * @returns {string}
 */
function makeRenderHTML(rows: Array<ChartRow>, layout: Object): string {
  // Stop '</script>' in any term text from ending the script block
  const dataJSON = JSON.stringify({ rows, layout }).replace(/</g, '\\u003c')
  return `
<div id="work" style="position:absolute; left:-10000px; top:0;"></div>
<p style="font: 13px -apple-system, sans-serif; padding: 1rem;">Making progress chart…</p>
<script type="text/javascript">
(function() {
  var DATA = ${dataJSON};

  function report(msg) { window.__progressChartResult = msg; }

  function loadChart(src, onLoad, onError) {
    var s = document.createElement('script');
    s.src = src;
    s.onload = onLoad;
    s.onerror = onError;
    document.head.appendChild(s);
  }

  // CRC32, for the PNG chunk added below
  var crcTable = (function() {
    var t = [];
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  // Add a pHYs chunk after IHDR, so the PNG says it is drawn at pixelRatio x 72 DPI and macOS shows it at 1x size
  function withDPI(dataURL, pixelRatio) {
    var bin = atob(dataURL.split(',')[1]);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    var ppm = Math.round(pixelRatio * 72 / 0.0254); // pixels per metre
    var chunk = new Uint8Array(21);
    var dv = new DataView(chunk.buffer);
    dv.setUint32(0, 9);
    chunk.set([0x70, 0x48, 0x59, 0x73], 4); // 'pHYs'
    dv.setUint32(8, ppm);
    dv.setUint32(12, ppm);
    chunk[16] = 1; // unit: metre
    dv.setUint32(17, crc32(chunk.subarray(4, 17)));
    var ihdrEnd = 8 + 25; // signature + IHDR chunk
    var out = new Uint8Array(bytes.length + chunk.length);
    out.set(bytes.subarray(0, ihdrEnd), 0);
    out.set(chunk, ihdrEnd);
    out.set(bytes.subarray(ihdrEnd), ihdrEnd + chunk.length);
    var s = '';
    for (var j = 0; j < out.length; j += 0x8000) s += String.fromCharCode.apply(null, out.subarray(j, j + 0x8000));
    return 'data:image/png;base64,' + btoa(s);
  }

  // Colour (any CSS colour) with alpha a, by letting a canvas normalise it to #rrggbb or rgba()
  function withAlpha(color, a) {
    var c = document.createElement('canvas').getContext('2d');
    c.fillStyle = color;
    var n = c.fillStyle;
    if (n.charAt(0) === '#') {
      return 'rgba(' + parseInt(n.slice(1, 3), 16) + ',' + parseInt(n.slice(3, 5), 16) + ',' + parseInt(n.slice(5, 7), 16) + ',' + a + ')';
    }
    var m = n.match(/rgba?\(([^)]+)\)/);
    if (!m) return color;
    var p = m[1].split(',');
    var base = p.length > 3 ? parseFloat(p[3]) : 1;
    return 'rgba(' + p[0] + ',' + p[1] + ',' + p[2] + ',' + (base * a) + ')';
  }

  // Scriptable Chart.js colour: vertical gradient over the chart area, from alpha aBottom at y=0 to aTop at the max
  function verticalGradient(color, aBottom, aTop) {
    var bottom = withAlpha(color, aBottom);
    var top = withAlpha(color, aTop);
    return function(c) {
      var area = c.chart.chartArea;
      if (!area) return top; // first layout pass, before the chart area is known
      var g = c.chart.ctx.createLinearGradient(0, area.bottom, 0, area.top);
      g.addColorStop(0, bottom);
      g.addColorStop(1, top);
      return g;
    };
  }

  function drawSparkline(row, width, height, L) {
    var holder = document.createElement('div');
    holder.style.width = width + 'px';
    holder.style.height = height + 'px';
    var canvas = document.createElement('canvas');
    canvas.width = width * L.pixelRatio;
    canvas.height = height * L.pixelRatio;
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    holder.appendChild(canvas);
    document.getElementById('work').appendChild(holder);

    var isYesNo = row.type === 'yesno';
    var config;
    if (isYesNo) {
      // As the Yes/No Habits heatmap: an outlined rounded cell per day, filled with the theme tint when done.
      // Cells fill the row's height (Chart.js draws bar borders inside the bar), with a gap of L.yesNoCellGap between them.
      var slot = width / row.values.length;
      config = {
        type: 'bar',
        data: {
          labels: row.values.map(function(_v, i) { return i; }),
          datasets: [{
            data: row.values.map(function() { return 1; }),
            backgroundColor: row.values.map(function(v) { return v ? L.yesColor : 'transparent'; }),
            borderColor: L.cellBorderColor,
            borderWidth: 1,
            borderSkipped: false,
            borderRadius: Math.max(1, (slot - L.yesNoCellGap) * L.yesNoCellRadiusFraction),
            barPercentage: 1,
            categoryPercentage: Math.max(0.5, (slot - L.yesNoCellGap) / slot),
          }],
        },
        yMax: 1,
      };
    } else {
      var nums = row.values.filter(function(v) { return v != null; });
      var max = Math.max.apply(null, nums.concat([0]));
      var labels = row.values.map(function(_v, i) { return i; });
      // Gradient across the whole chart area (so taller bars reach stronger colour), or plain colour
      var fill = L.useGradientBars ? verticalGradient(row.color, L.useSparklineStyle ? 0.10 : 0.25, L.useSparklineStyle ? 0.55 : 1) : row.color;
      if (L.useSparklineStyle) {
        var lastIndex = -1;
        row.values.forEach(function(v, i) { if (v != null) lastIndex = i; });
        config = {
          type: 'line',
          data: {
            labels: labels,
            datasets: [{
              // Days without a value count as 0 (as the bars show them), rather than the line bridging across them
              data: row.values.map(function(v) { return v == null ? 0 : v; }),
              borderColor: row.color,
              borderWidth: 1.5,
              cubicInterpolationMode: 'monotone', // smooth, but never overshoots below 0 or above the max
              fill: L.useGradientBars ? 'origin' : false,
              backgroundColor: fill,
              // Small dot on each day with a real value (not the 0s filled in for missing days); larger for the latest
              pointRadius: function(c) { return (row.values[c.dataIndex] != null ? 2.0 : 0); },
              pointBackgroundColor: row.color,
              pointBorderWidth: 0,
              clip: false, // else dots on the period's maximum are clipped by the chart area
            }],
          },
          yMax: max > 0 ? max : 1,
          // Room for the line's thickness and the dots at the top, left and right edges. (None at the bottom, so the fill meets the axis line.)
          padding: { top: 3, right: 3, bottom: 0, left: 2 },
        };
      } else {
        config = {
          type: 'bar',
          data: { labels: labels, datasets: [{ data: row.values, backgroundColor: fill, borderWidth: 0, barPercentage: 0.8, categoryPercentage: 1 }] },
          yMax: max > 0 ? max : 1,
        };
      }
    }

    new Chart(canvas, {
      type: config.type,
      data: config.data,
      options: {
        responsive: false,
        animation: false,
        devicePixelRatio: L.pixelRatio,
        events: [],
        // autoPadding off: else Chart.js adds room round a line chart for its points' (hover) radius, leaving a gap under the fill
        layout: { padding: config.padding || 0, autoPadding: false },
        plugins: { legend: { display: false }, tooltip: { enabled: false } },
        scales: {
          x: { display: false },
          y: { display: false, min: 0, max: config.yMax },
        },
      },
    });
    return canvas;
  }

  // Canvas in NotePlan's WebView can't use user-installed fonts (HTML text can, but canvas falls back; even a
  // FontFace with local() sources 'loads' but isn't used). It can use web fonts, so fetch the theme's body font from
  // the fontsource CDN (which has the Google Fonts families, e.g. IBM Plex), registered under an alias. If that fails,
  // the text uses the first of FALLBACK_FONTS that canvas can actually draw with (SF Compact Text, if the user has
  // installed Apple's SF fonts, else Avenir Next Condensed, which comes with macOS and iOS), then the rest of the font list.
  // System fonts (e.g. -apple-system) work in canvas without help.
  var FONT_ALIAS = 'NPThemeBodyFont';
  var FONT_CDN = 'https://cdn.jsdelivr.net/fontsource/fonts/';
  var FALLBACK_FONTS = ['SF Compact Text', 'SF Compact', 'Avenir Next Condensed'];
  // Whether canvas can draw with this font: its text measures differently from both generic families
  function canvasHasFont(name) {
    var ctx = document.createElement('canvas').getContext('2d');
    var sample = 'mmmmmmmmmmlli 0123456789';
    return ['monospace', 'serif'].every(function(generic) {
      ctx.font = '40px ' + generic;
      var genericWidth = ctx.measureText(sample).width;
      ctx.font = '40px "' + name + '", ' + generic;
      return ctx.measureText(sample).width !== genericWidth;
    });
  }
  function firstAvailableFallbackFont() {
    for (var i = 0; i < FALLBACK_FONTS.length; i++) {
      if (canvasHasFont(FALLBACK_FONTS[i])) return FALLBACK_FONTS[i];
    }
    return '';
  }
  function fontURL(name, weight) {
    return 'url("' + FONT_CDN + name.toLowerCase().replace(/\\s+/g, '-') + '@latest/latin-' + weight + '-normal.woff2")';
  }
  function loadFace(name, weights, cssWeight) {
    // Try each weight in turn (e.g. SemiBold, then Bold)
    var i = 0;
    function next() {
      if (i >= weights.length) return Promise.reject(new Error('none'));
      var face = new FontFace(FONT_ALIAS, fontURL(name, weights[i++]), { weight: cssWeight });
      return face.load().then(function(f) { document.fonts.add(f); return true; }, next);
    }
    return next();
  }
  // Unless canvas can already draw with the theme's font (e.g. one that comes with macOS/iOS), put the first
  // available fallback font at the front of the font list. Note what happened in the diagnostics.
  function useFallbackFont(L, themeFontName, diag) {
    if (canvasHasFont(themeFontName)) {
      window.__progressChartDiag = diag + '; but canvas can use "' + themeFontName + '" directly';
      return;
    }
    var fallback = firstAvailableFallbackFont();
    if (fallback !== '') L.fontFamily = '"' + fallback + '", ' + L.fontFamily;
    window.__progressChartDiag = diag + '; so using fallback font ' + (fallback !== '' ? '"' + fallback + '"' : '(none available)');
  }
  function renderWhenFontsReady() {
    var L = DATA.layout;
    var names = L.fontFamilyNames || [];
    // (No names means the theme uses the system font, which canvas can draw with)
    if (names.length === 0) { render(); return; }
    var name = names[0];
    if (typeof FontFace === 'undefined') { useFallbackFont(L, name, 'no FontFace support'); render(); return; }
    var status = [];
    Promise.all([
      loadFace(name, ['400'], '400').then(function() { status[0] = 'loaded'; }, function() { status[0] = 'not found'; }),
      loadFace(name, ['600', '700'], '600').then(function() { status[1] = 'loaded'; }, function() { status[1] = 'not found'; }),
    ]).then(function() {
      var diag = 'web font for "' + name + '": regular ' + status[0] + ', bold ' + status[1];
      if (status[0] === 'loaded') {
        L.fontFamily = '"' + FONT_ALIAS + '", ' + L.fontFamily;
        window.__progressChartDiag = diag;
      } else {
        useFallbackFont(L, name, diag);
      }
      render();
    });
  }

  function render() {
    try {
      var L = DATA.layout;
      var rows = DATA.rows;
      var font = L.fontSize + 'px ' + L.fontFamily;
      var boldFont = '600 ' + font;

      var measure = document.createElement('canvas').getContext('2d');
      measure.font = boldFont;
      var labelWidth = Math.ceil(Math.max.apply(null, rows.map(function(r) { return measure.measureText(r.term).width; })));
      measure.font = font;
      var summaryWidth = Math.ceil(Math.max.apply(null, rows.map(function(r) { return measure.measureText(r.summary).width; })));
      var numDays = Math.max.apply(null, rows.map(function(r) { return r.values.length; }));
      // Charts take whatever width is left after the text and padding, up to the max chart width and max per-day width
      var availableChartWidth = L.targetImageWidth - 2 * L.imagePadding - labelWidth - 2 * L.columnGap - summaryWidth - 2;
      var chartWidth = Math.round(Math.max(numDays * 2, Math.min(availableChartWidth, L.maxChartWidth, numDays * L.maxDayWidth)));

      var width = labelWidth + L.columnGap + chartWidth + L.columnGap + summaryWidth + 2;
      // Row heights and tops: Yes/No rows are shorter; the gap is bigger where rows switch between Yes/No and charts
      var tops = [];
      var heights = rows.map(function(r) { return r.type === 'yesno' ? L.yesNoRowHeight : L.rowHeight; });
      var nextTop = 0;
      rows.forEach(function(r, i) {
        if (i > 0) nextTop += ((rows[i - 1].type === 'yesno') !== (r.type === 'yesno')) ? L.groupGap : L.rowGap;
        tops.push(nextTop);
        nextTop += heights[i];
      });
      // (extra space at the bottom for descenders below the last row's baseline)
      var height = nextTop + Math.ceil(L.fontSize * 0.3);

      var out = document.createElement('canvas');
      out.width = Math.ceil((width + 2 * L.imagePadding) * L.pixelRatio);
      out.height = Math.ceil((height + 2 * L.imagePadding) * L.pixelRatio);
      var ctx = out.getContext('2d');
      // Theme background over the whole image, padding included
      ctx.fillStyle = L.bgColor;
      ctx.fillRect(0, 0, out.width, out.height);
      ctx.scale(L.pixelRatio, L.pixelRatio);
      // Draw everything inside the padding
      ctx.translate(L.imagePadding, L.imagePadding);
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = L.textColor;

      rows.forEach(function(row, i) {
        var y = tops[i];
        var h = heights[i];
        // Text sits on the chart's baseline (the bottom of its bars or cells)
        var baseY = y + h - L.baselineInset;
        ctx.font = boldFont;
        ctx.textAlign = 'right';
        ctx.fillText(row.term, labelWidth, baseY);
        ctx.textAlign = 'left';
        var spark = drawSparkline(row, chartWidth, h, L);
        ctx.drawImage(spark, labelWidth + L.columnGap, y, chartWidth, h);
        if (row.type !== 'yesno') {
          // Grey y=0 axis hairline along the bottom of the bars
          ctx.save();
          ctx.strokeStyle = L.cellBorderColor;
          ctx.lineWidth = L.axisLineWidth;
          ctx.beginPath();
          ctx.moveTo(labelWidth + L.columnGap, y + h + L.axisLineWidth / 2);
          ctx.lineTo(labelWidth + L.columnGap + chartWidth, y + h + L.axisLineWidth / 2);
          ctx.stroke();
          ctx.restore();
        }
        ctx.font = font;
        ctx.fillText(row.summary, labelWidth + L.columnGap + chartWidth + L.columnGap, baseY);
      });

      report(withDPI(out.toDataURL('image/png'), L.pixelRatio));
    } catch (e) {
      report('error: ' + (e && e.message ? e.message : String(e)));
    }
  }

  loadChart('${chartJsCdnUrl}', renderWhenFontsReady, function() {
    loadChart('${chartJsLocalPath}', renderWhenFontsReady, function() { report('error: could not load Chart.js from CDN or local copy'); });
  });
})();
</script>
`
}
