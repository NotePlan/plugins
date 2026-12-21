// @flow
//-----------------------------------------------------------------------------
// Read the newest pluginData in the WebView.
// Last updated 2026-12-21 for v2.7.1 by @Claude
//-----------------------------------------------------------------------------

declare var globalSharedData: { pluginData?: any }

/**
 * The plugin patches globalSharedData.pluginData directly (patchPluginDataInWebView / mergeRefreshedSectionsInWebView)
 * before React has received the matching UPDATE_DATA message. An effect that writes back a copy of its own, older
 * pluginData would undo those patches (e.g. drop `refreshing: true`). Build such writes from this instead.
 * @param {any} fallback - React's copy of pluginData, used if globalSharedData is not available
 * @returns {any}
 */
export function getLatestPluginData(fallback: any): any {
  return typeof globalSharedData !== 'undefined' && globalSharedData?.pluginData ? globalSharedData.pluginData : fallback
}
