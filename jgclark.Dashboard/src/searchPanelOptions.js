// @flow
//-----------------------------------------------------------------------------
// Remember the state of the Search panel's switches between uses.
// Last updated 2026-12-19 for v2.8.0.b1 by @Claude
//-----------------------------------------------------------------------------

import pluginJson from '../plugin.json'
import { DEFAULT_SEARCH_PANEL_OPTIONS } from './constants'
import type { TSearchPanelOptions } from './types'
import { logWarn } from '@helpers/dev'

// Kept as a local preference, not in dashboardSettings: it isn't part of a Perspective, and saving it mustn't trigger a settings update or refresh.
// Note: preferences don't sync between devices.
const SEARCH_PANEL_OPTIONS_PREF = `${pluginJson['plugin.id']}.searchPanelOptions`

/**
 * Save the switches used for a search from the Search panel.
 * @param {TSearchPanelOptions} options
 */
export function saveSearchPanelOptions(options: TSearchPanelOptions): void {
  DataStore.setPreference(SEARCH_PANEL_OPTIONS_PREF, JSON.stringify(options))
}

/**
 * Get the switch states the Search panel should open with: those last saved, or the defaults if it hasn't been used before.
 * The case and full word defaults come from the Search Extensions plugin's settings, if it is installed.
 * @returns {TSearchPanelOptions}
 */
export function getSearchPanelOptions(): TSearchPanelOptions {
  const saved = DataStore.preference(SEARCH_PANEL_OPTIONS_PREF)
  if (typeof saved === 'string' && saved !== '') {
    try {
      const parsed = JSON.parse(saved)
      if (parsed && Array.isArray(parsed.noteTypesToInclude)) {
        return { ...DEFAULT_SEARCH_PANEL_OPTIONS, ...parsed }
      }
    } catch (error) {
      logWarn('getSearchPanelOptions', `Ignoring unreadable saved options: ${error.message}`)
    }
  }
  const searchExtensionsSettings: ?TAnyObject = DataStore.loadJSON('../jgclark.SearchExtensions/settings.json')
  return {
    ...DEFAULT_SEARCH_PANEL_OPTIONS,
    caseSensitiveSearching: searchExtensionsSettings?.caseSensitiveSearching === true,
    fullWordSearching: searchExtensionsSettings?.fullWordSearching === true,
  }
}
