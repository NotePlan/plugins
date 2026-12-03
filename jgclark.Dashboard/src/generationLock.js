// @flow
//-----------------------------------------------------------------------------
// One section generation at a time on the plugin JSContext.
// A second onMessageFromHTMLView that reaches an await while the first is
// suspended deadlocks both (getGlobalSharedData / Reminders). The WebView
// cannot see that in time. This flag is set synchronously, before any await.
// Last updated 2026-12-03 for v2.6.2
//-----------------------------------------------------------------------------

import { logDebug, logWarn } from '@helpers/dev'

let generationInProgress = false

/**
 * Take the generation lock. False when another generation is already inside an await.
 * @returns {boolean}
 */
export function tryBeginGeneration(): boolean {
  if (generationInProgress) {
    logWarn('tryBeginGeneration', 'Generation already in progress: returning false.')
    return false
  }
  generationInProgress = true
  logDebug('tryBeginGeneration', 'Generation lock acquired.')
  return true
}

/**
 * Release the generation lock. Safe to call when it is not held.
 * @returns {void}
 */
export function endGeneration(): void {
  logDebug('endGeneration', 'Generation lock released.')
  generationInProgress = false
}
