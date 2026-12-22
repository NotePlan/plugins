/* globals describe, expect, test */
// Last updated 2026-12-21 for v2.8.0.b4 by @Claude

import { buildSanitizeReportLines, sanitizeDashboardPluginSettings } from '../dashboardPluginSettings.js'

const PLUGIN_NAME = 'jgclark.Dashboard'
const FILENAME = 'dashboardPluginSettings'

describe(`${PLUGIN_NAME}`, () => {
  describe(`${FILENAME}`, () => {
    describe('sanitizeDashboardPluginSettings()', () => {
      test('removes stray numeric root keys from array-spread corruption', () => {
        const raw = {
          perspectiveSettings: [{ name: '-', dashboardSettings: { showTodaySection: true }, isModified: false, isActive: true }],
          dashboardSettings: { showTodaySection: true },
          '0': { name: '-', dashboardSettings: { showTodaySection: false }, isModified: false, isActive: false },
          '1': { name: 'Home', dashboardSettings: {}, isModified: false, isActive: false },
        }
        const { settings, report, needsWrite } = sanitizeDashboardPluginSettings(raw)
        expect(needsWrite).toBe(true)
        expect(report.removedRootKeys).toEqual(expect.arrayContaining(['0', '1']))
        expect(settings['0']).toBeUndefined()
        expect(settings['1']).toBeUndefined()
        expect(Array.isArray(settings.perspectiveSettings)).toBe(true)
        expect(settings.perspectiveSettings).toHaveLength(1)
      })

      test('coerces perspectiveSettings object with numeric keys to array', () => {
        const raw = {
          dashboardSettings: {},
          perspectiveSettings: {
            '0': { name: '-', dashboardSettings: { showTodaySection: true }, isModified: false, isActive: true },
            '1': { name: 'Work', dashboardSettings: { showTodaySection: false }, isModified: false, isActive: false },
          },
        }
        const { settings, report, needsWrite } = sanitizeDashboardPluginSettings(raw)
        expect(needsWrite).toBe(true)
        expect(report.coercedPerspectiveSettingsFromObject).toBe(true)
        expect(Array.isArray(settings.perspectiveSettings)).toBe(true)
        expect(settings.perspectiveSettings.map((p) => p.name)).toEqual(['-', 'Work'])
      })

      test('parses string dashboardSettings and perspectiveSettings', () => {
        const raw = {
          dashboardSettings: '{"showTodaySection":true}',
          perspectiveSettings: '[{"name":"-","dashboardSettings":{"showTodaySection":true},"isModified":false,"isActive":true}]',
        }
        const { settings, report, needsWrite } = sanitizeDashboardPluginSettings(raw)
        expect(needsWrite).toBe(true)
        expect(report.parsedStringDashboardSettings).toBe(true)
        expect(report.parsedStringPerspectiveSettings).toBe(true)
        expect(settings.dashboardSettings.showTodaySection).toBe(true)
        expect(settings.perspectiveSettings[0].name).toBe('-')
      })

      test('buildSanitizeReportLines describes repairs for user messaging', () => {
        const lines = buildSanitizeReportLines({
          removedRootKeys: ['0', '1'],
          coercedPerspectiveSettingsFromObject: false,
          parsedStringDashboardSettings: false,
          parsedStringPerspectiveSettings: false,
          cleanedPerspectiveDefCount: 0,
          removedRetiredSettingKeys: [],
        })
        expect(lines.some((l) => l.includes('0, 1'))).toBe(true)
      })

      test('removes stray non-whitelist root keys such as preferredWindowType', () => {
        const raw = {
          pluginID: 'jgclark.Dashboard',
          dashboardSettings: { showTodaySection: true, preferredWindowType: 'Main Window' },
          perspectiveSettings: [
            { name: '-', dashboardSettings: { showTodaySection: true }, isModified: false, isActive: true },
          ],
          _logLevel: 'INFO',
          preferredWindowType: 'Main Window',
          showTodaySection: true,
        }
        const { settings, report, needsWrite } = sanitizeDashboardPluginSettings(raw)
        expect(needsWrite).toBe(true)
        expect(report.removedRootKeys).toEqual(expect.arrayContaining(['preferredWindowType', 'showTodaySection']))
        expect(settings.preferredWindowType).toBeUndefined()
        expect(settings.showTodaySection).toBeUndefined()
        expect(settings.pluginID).toBe('jgclark.Dashboard')
        expect(settings._logLevel).toBe('INFO')
        expect(settings.dashboardSettings.preferredWindowType).toBe('Main Window')
        expect(settings.dashboardSettings.showTodaySection).toBe(true)
        expect(Array.isArray(settings.perspectiveSettings)).toBe(true)
      })

      test('does not remove allowed root keys or coerce a valid perspectiveSettings array', () => {
        const raw = {
          pluginID: 'jgclark.Dashboard',
          dashboardSettings: { showTodaySection: true, usePerspectives: true },
          perspectiveSettings: [
            { name: '-', dashboardSettings: { showTodaySection: true }, isModified: false, isActive: true },
          ],
          _logLevel: 'INFO',
        }
        const { settings, report } = sanitizeDashboardPluginSettings(raw)
        expect(report.removedRootKeys).toHaveLength(0)
        expect(report.coercedPerspectiveSettingsFromObject).toBe(false)
        expect(report.parsedStringDashboardSettings).toBe(false)
        expect(report.parsedStringPerspectiveSettings).toBe(false)
        expect(settings.pluginID).toBe('jgclark.Dashboard')
        expect(settings._logLevel).toBe('INFO')
        expect(settings['0']).toBeUndefined()
      })

      test('load-style sanitize does not flag perspective cleaning (cleanPerspectiveDefs false)', () => {
        const raw = {
          dashboardSettings: { usePerspectives: true, lastChange: 'live' },
          perspectiveSettings: [
            {
              name: 'Work',
              dashboardSettings: { usePerspectives: true, lastChange: 'should strip on save only', showTodaySection: true },
              isModified: false,
              isActive: true,
            },
          ],
        }
        const { report, needsWrite } = sanitizeDashboardPluginSettings(raw, { cleanPerspectiveDefs: false })
        expect(report.cleanedPerspectiveDefCount).toBe(0)
        expect(needsWrite).toBe(false)
      })

      test('save-style sanitize strips showFeatureFlagMenu from perspective dashboardSettings', () => {
        const raw = {
          dashboardSettings: {},
          perspectiveSettings: [
            {
              name: 'Work',
              dashboardSettings: { showFeatureFlagMenu: true, FFlag_ShowSectionTimings: true, showTodaySection: true },
              isModified: false,
              isActive: true,
            },
          ],
        }
        const { settings, report, needsWrite } = sanitizeDashboardPluginSettings(raw, { cleanPerspectiveDefs: true })
        expect(needsWrite).toBe(true)
        expect(report.cleanedPerspectiveDefCount).toBe(1)
        expect(settings.perspectiveSettings[0].dashboardSettings.showFeatureFlagMenu).toBeUndefined()
        expect(settings.perspectiveSettings[0].dashboardSettings.FFlag_ShowSectionTimings).toBeUndefined()
        expect(settings.perspectiveSettings[0].dashboardSettings.showTodaySection).toBe(true)
      })

      test('save-style sanitize removes retired settings from dashboardSettings and every perspective', () => {
        const stale = { applyCurrentFilteringToSearch: true, dontSearchFutureItems: false, showTodaySection: true }
        const raw = {
          dashboardSettings: { ...stale },
          perspectiveSettings: [
            { name: '-', dashboardSettings: { ...stale }, isModified: false, isActive: true },
            { name: 'Work', dashboardSettings: { ...stale }, isModified: false, isActive: false },
          ],
        }
        const { settings, report, needsWrite } = sanitizeDashboardPluginSettings(raw, { cleanPerspectiveDefs: true })
        expect(needsWrite).toBe(true)
        expect(report.removedRetiredSettingKeys).toEqual(['applyCurrentFilteringToSearch', 'dontSearchFutureItems'])
        expect(settings.dashboardSettings).toEqual({ showTodaySection: true })
        expect(settings.perspectiveSettings.map((p) => p.dashboardSettings)).toEqual([{ showTodaySection: true }, { showTodaySection: true }])
        expect(buildSanitizeReportLines(report).some((l) => l.includes('dontSearchFutureItems'))).toBe(true)
        // and a second pass has nothing left to do
        expect(sanitizeDashboardPluginSettings(settings, { cleanPerspectiveDefs: true }).needsWrite).toBe(false)
      })

      test('save-style sanitize can clean perspective dashboardSettings', () => {
        const raw = {
          dashboardSettings: {},
          perspectiveSettings: [
            {
              name: 'Work',
              dashboardSettings: { usePerspectives: true, showTodaySection: true },
              isModified: false,
              isActive: true,
            },
          ],
        }
        const { settings, report, needsWrite } = sanitizeDashboardPluginSettings(raw, { cleanPerspectiveDefs: true })
        expect(needsWrite).toBe(true)
        expect(report.cleanedPerspectiveDefCount).toBe(1)
        expect(settings.perspectiveSettings[0].dashboardSettings.usePerspectives).toBeUndefined()
      })
    })
  })
})
