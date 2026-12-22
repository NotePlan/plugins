// @flow
// Last updated 2026-12-19 for v2.8.0.b1 by @Claude
/* global describe, test, expect, beforeEach */

import { DEFAULT_SEARCH_PANEL_OPTIONS } from '../constants'
import { getSearchPanelOptions, saveSearchPanelOptions } from '../searchPanelOptions'
import type { TSearchPanelOptions } from '../types'

describe('searchPanelOptions', () => {
  let prefs: { [string]: any } = {}
  let searchExtensionsSettings: any = null

  beforeEach(() => {
    prefs = {}
    searchExtensionsSettings = null
    global.DataStore = {
      settings: { _logLevel: 'none' },
      preference: (key: string) => prefs[key],
      setPreference: (key: string, value: any) => {
        prefs[key] = value
      },
      loadJSON: () => searchExtensionsSettings,
    }
  })

  test('first use without Search Extensions: the defaults', () => {
    expect(getSearchPanelOptions()).toEqual(DEFAULT_SEARCH_PANEL_OPTIONS)
  })

  test('first use: case and full word come from Search Extensions settings', () => {
    searchExtensionsSettings = { caseSensitiveSearching: true, fullWordSearching: true }
    expect(getSearchPanelOptions()).toEqual({ ...DEFAULT_SEARCH_PANEL_OPTIONS, caseSensitiveSearching: true, fullWordSearching: true })
  })

  test('after use: the saved state wins over Search Extensions settings', () => {
    searchExtensionsSettings = { caseSensitiveSearching: true, fullWordSearching: true }
    const used: TSearchPanelOptions = { ...DEFAULT_SEARCH_PANEL_OPTIONS, noteTypesToInclude: ['notes'], applyCurrentFilteringToSearch: true }
    saveSearchPanelOptions(used)
    expect(getSearchPanelOptions()).toEqual(used)
  })

  test('unreadable saved state falls back to the defaults', () => {
    prefs['jgclark.Dashboard.searchPanelOptions'] = '{oops'
    expect(getSearchPanelOptions()).toEqual(DEFAULT_SEARCH_PANEL_OPTIONS)
  })
})
