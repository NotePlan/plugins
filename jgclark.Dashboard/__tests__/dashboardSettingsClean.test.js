// @flow
/* eslint-disable flowtype/require-valid-file-annotation */
/* globals describe, it, expect */

import {
  cleanDashboardSettingsInAPerspective,
  getWantedTagNamesFromSettings,
  isDashboardGlobalOnlySettingsDiff,
  isDashboardGlobalSettingKey,
  removeStaleTagSections,
  syncTagSectionsWithSettings,
} from '../src/dashboardSettingsClean'
import { getDashboardSettingsDefaults } from '../src/dashboardHelpers'
import { getPerspectiveLiveVsSavedDiff, mergeDashboardSettingsForPerspectiveDef } from '../src/perspectiveHelpers'

describe('getWantedTagNamesFromSettings', () => {
  it('returns tag names from tagsToShow', () => {
    expect([...getWantedTagNamesFromSettings({ tagsToShow: '@friend, @work' })]).toEqual(['@friend', '@work'])
  })

  it('returns empty set when tagsToShow is empty', () => {
    expect(getWantedTagNamesFromSettings({ tagsToShow: '' }).size).toBe(0)
  })
})

describe('removeStaleTagSections', () => {
  // `any`: the showTagSection_* keys are dynamic and so are not declared on TDashboardSettings.
  const baseSettings: any = {
    tagsToShow: '@friend',
    showTagSection_friend: true,
  }

  it('removes TAG sections whose name is not in tagsToShow', () => {
    // Partial TSection fixtures - these functions only read ID, sectionCode and name.
    const sections: Array<any> = [
      { ID: 'TAG_0', sectionCode: 'TAG', name: '@father', sectionItems: [] },
      { ID: 'DT', sectionCode: 'DT', name: 'Today', sectionItems: [] },
    ]
    const result = removeStaleTagSections(sections, baseSettings)
    expect(result.map((s) => s.ID)).toEqual(['DT'])
  })

  it('keeps TAG sections listed in tagsToShow', () => {
    // Partial TSection fixtures - these functions only read ID, sectionCode and name.
    const sections: Array<any> = [
      { ID: 'TAG_0', sectionCode: 'TAG', name: '@friend', sectionItems: [] },
      { ID: 'DT', sectionCode: 'DT', name: 'Today', sectionItems: [] },
    ]
    const result = removeStaleTagSections(sections, baseSettings)
    expect(result.map((s) => s.ID)).toEqual(['TAG_0', 'DT'])
  })

  it('removes all TAG sections when tagsToShow is empty', () => {
    // Partial TSection fixture - these functions only read ID, sectionCode and name.
    const sections: Array<any> = [{ ID: 'TAG_0', sectionCode: 'TAG', name: '@friend', sectionItems: [] }]
    const result = removeStaleTagSections(sections, { tagsToShow: '' })
    expect(result).toEqual([])
  })
})

describe('syncTagSectionsWithSettings', () => {
  it('removes disabled TAG sections and dedupes TAG names', () => {
    // `any`: the showTagSection_* keys are dynamic and so are not declared on TDashboardSettings.
    const settings: any = {
      tagsToShow: '@dbw, @jgc',
      'showTagSection_@dbw': true,
      'showTagSection_@jgc': false,
    }
    // Partial TSection fixtures - these functions only read ID, sectionCode and name.
    const sections: Array<any> = [
      { ID: 'DT', sectionCode: 'DT', name: 'Today', sectionItems: [] },
      { ID: 'TAG_0', sectionCode: 'TAG', name: '@dbw', sectionItems: [] },
      { ID: 'TAG_1', sectionCode: 'TAG', name: '@jgc', sectionItems: [] },
      { ID: 'TAG_2', sectionCode: 'TAG', name: '@dbw', sectionItems: [] },
    ]

    const result = syncTagSectionsWithSettings(sections, settings)
    expect(result.filter((s) => s.sectionCode === 'TAG').map((s) => s.name)).toEqual(['@dbw'])
    expect(result.find((s) => s.ID === 'TAG_2')).toBeDefined()
  })
})

describe('cleanDashboardSettingsInAPerspective', () => {
  it('removes showFeatureFlagMenu and FFlag_* keys', () => {
    const cleaned = cleanDashboardSettingsInAPerspective({
      showTodaySection: true,
      showFeatureFlagMenu: true,
      FFlag_ShowSectionTimings: true,
    })
    expect(cleaned.showTodaySection).toBe(true)
    expect(cleaned.showFeatureFlagMenu).toBeUndefined()
    expect(cleaned.FFlag_ShowSectionTimings).toBeUndefined()
  })
})

describe('isDashboardGlobalSettingKey', () => {
  it('identifies FFlags and showFeatureFlagMenu as global', () => {
    expect(isDashboardGlobalSettingKey('FFlag_ShowSectionTimings')).toBe(true)
    expect(isDashboardGlobalSettingKey('showFeatureFlagMenu')).toBe(true)
    expect(isDashboardGlobalSettingKey('showTodaySection')).toBe(false)
  })
})

describe('isDashboardGlobalOnlySettingsDiff', () => {
  it('returns true when all diff keys are dashboard-global', () => {
    expect(isDashboardGlobalOnlySettingsDiff(['FFlag_ShowSectionTimings', 'showFeatureFlagMenu'])).toBe(true)
    expect(isDashboardGlobalOnlySettingsDiff(['FFlag_ShowSectionTimings', 'showTodaySection'])).toBe(false)
  })
})

describe('mergeDashboardSettingsForPerspectiveDef', () => {
  it('does not let legacy FFlag in perspective def override live top-level value', () => {
    const defaults = getDashboardSettingsDefaults()
    const prev = { ...defaults, FFlag_ShowSectionTimings: true, showTodaySection: true }
    const perspectiveDef = {
      name: 'Work',
      isModified: false,
      isActive: true,
      dashboardSettings: { FFlag_ShowSectionTimings: false, showTodaySection: false },
    }
    // $FlowFixMe[incompatible-type]
    const merged = mergeDashboardSettingsForPerspectiveDef(perspectiveDef, prev, defaults)
    expect(merged.FFlag_ShowSectionTimings).toBe(true)
    expect(merged.showTodaySection).toBe(false)
  })

  it('does not carry includedReminderLists from previous Perspective when destination omits the key', () => {
    const defaults = getDashboardSettingsDefaults()
    const prev = { ...defaults, includedReminderLists: 'Work, Home' }
    const perspectiveDef = {
      name: 'Older',
      isModified: false,
      isActive: true,
      dashboardSettings: { includedFolders: 'Archive' },
    }
    // $FlowFixMe[incompatible-type]
    const merged = mergeDashboardSettingsForPerspectiveDef(perspectiveDef, prev, defaults)
    expect(merged.includedReminderLists).toBe('')
    expect(merged.includedFolders).toBe('Archive')
  })

  it('applies includedReminderLists from destination Perspective when set', () => {
    const defaults = getDashboardSettingsDefaults()
    const prev = { ...defaults, includedReminderLists: 'Work' }
    const perspectiveDef = {
      name: 'Home',
      isModified: false,
      isActive: true,
      dashboardSettings: { includedReminderLists: 'Home, Shopping' },
    }
    // $FlowFixMe[incompatible-type]
    const merged = mergeDashboardSettingsForPerspectiveDef(perspectiveDef, prev, defaults)
    expect(merged.includedReminderLists).toBe('Home, Shopping')
  })
})

describe('getPerspectiveLiveVsSavedDiff', () => {
  it('ignores legacy FFlag in perspective def when comparing to live globals', () => {
    const defaults = getDashboardSettingsDefaults()
    const perspectiveDef = {
      name: 'Work',
      isModified: false,
      isActive: true,
      dashboardSettings: { ...defaults, FFlag_ShowSectionTimings: false, showQuarterSection: false },
    }
    const live = { ...defaults, FFlag_ShowSectionTimings: true, showQuarterSection: false }
    // $FlowFixMe[incompatible-type]
    expect(getPerspectiveLiveVsSavedDiff(perspectiveDef, live)).toBeNull()
  })
})
