/* globals describe, expect, test, afterEach */
// Last updated 2026-12-21 for v2.7.1 by @Claude

import { getProgressFlagsForSection } from '../sectionProgressFlags'
import { getLatestPluginData } from '../react/latestPluginData'

const endFlags = { refreshing: false, firstRun: false, perspectiveChanging: false }

describe('jgclark.Dashboard', () => {
  describe('getProgressFlagsForSection', () => {
    test('perspective switch: first section clears the generating flags but stays refreshing', () => {
      expect(getProgressFlagsForSection(0, 9, true, endFlags)).toEqual({ refreshing: true, firstRun: false, perspectiveChanging: false })
    })
    test('stays refreshing until the last section', () => {
      expect(getProgressFlagsForSection(0, 9, false, endFlags)).toEqual({ refreshing: true })
      expect(getProgressFlagsForSection(7, 9, true, endFlags)).toEqual({ refreshing: true })
      expect(getProgressFlagsForSection(8, 9, true, endFlags)).toBe(endFlags)
    })
    test('a single section gets the end flags', () => {
      expect(getProgressFlagsForSection(0, 1, true, endFlags)).toBe(endFlags)
    })
  })

  describe('getLatestPluginData', () => {
    afterEach(() => {
      delete global.globalSharedData
    })
    test('prefers what the plugin last patched over the older React copy', () => {
      global.globalSharedData = { pluginData: { refreshing: true } }
      expect(getLatestPluginData({ refreshing: false })).toEqual({ refreshing: true })
    })
    test('falls back when there is no shared data', () => {
      expect(getLatestPluginData({ a: 1 })).toEqual({ a: 1 })
    })
  })
})
