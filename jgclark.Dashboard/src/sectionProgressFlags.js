// @flow
//-----------------------------------------------------------------------------
// Which progress flags to send to the WebView with each section of an incremental refresh.
// Last updated 2026-12-21 for v2.7.1 by @Claude
//-----------------------------------------------------------------------------

/**
 * Until the last section, every patch repeats `refreshing: true`. A WebView update can overwrite the one sent at the
 * start, and without it Dashboard.jsx takes a not-yet-generated window for an empty one and shows its "no items" banner.
 * On perspective switch, firstRun/perspectiveChanging are cleared with the *first* section, so a mid-loop hang does
 * not leave the Refresh control stuck on "Generating".
 * @param {number} index - of this section in the refresh
 * @param {number} total - number of sections in the refresh
 * @param {boolean} clearGeneratingFlagsEarly - true on perspective switch
 * @param {TAnyObject} endFlags - flags to send with the last section
 * @returns {TAnyObject}
 */
export function getProgressFlagsForSection(index: number, total: number, clearGeneratingFlagsEarly: boolean, endFlags: TAnyObject): TAnyObject {
  if (index === total - 1) return endFlags
  if (index === 0 && clearGeneratingFlagsEarly) return { refreshing: true, firstRun: false, perspectiveChanging: false }
  return { refreshing: true }
}
