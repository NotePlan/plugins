// @flow
/* eslint-disable flowtype/require-valid-file-annotation */
/* globals beforeEach, describe, expect, it, jest */

import { saveDashboardPluginSettings } from '../src/dashboardPluginSettings'
import { savePerspectiveSettings } from '../src/perspectiveHelpers'
import { getListOfWantedTagsAndMentionsFromAllPerspectives, updateTagMentionCacheDefinitionsFromAllPerspectives } from '../src/tagMentionCache'
import type { TPerspectiveDef } from '../src/types'
import { CommandBar, DataStore } from '@mocks/index'

jest.mock('@helpers/NPConfiguration', () => ({
  ...jest.requireActual('@helpers/NPConfiguration'),
  getSettings: jest.fn(async () => ({})),
  saveSettings: jest.fn(async () => true),
}))

global.DataStore = DataStore
global.CommandBar = CommandBar
DataStore.settings = DataStore.settings || {}
DataStore.settings._logLevel = 'none'

/** @returns {TPerspectiveDef} */
function perspective(name: string, tagsToShow: string): TPerspectiveDef {
  return {
    name,
    isActive: false,
    isModified: false,
    dashboardSettings: { tagsToShow },
  }
}

describe('getListOfWantedTagsAndMentionsFromAllPerspectives', () => {
  it('returns union of tagsToShow across all perspectives', () => {
    const defs = [
      perspective('-', ''),
      perspective('CCC', '@RP, @JA, @facilities, @treasurer'),
      perspective('home', '@home'),
      perspective('work', '@JGC, @DBW'),
    ]
    const items = getListOfWantedTagsAndMentionsFromAllPerspectives(defs)
    expect(items.sort()).toEqual(
      ['@DBW', '@JA', '@JGC', '@RP', '@facilities', '@home', '@treasurer'].sort(),
    )
  })

  it('dedupes the same tag in multiple perspectives', () => {
    const defs = [perspective('a', '@friend'), perspective('b', '@friend, @work')]
    expect(getListOfWantedTagsAndMentionsFromAllPerspectives(defs).sort()).toEqual(['@friend', '@work'].sort())
  })

  it('returns empty array when no perspective has tagsToShow', () => {
    const defs = [perspective('-', ''), perspective('x', '')]
    expect(getListOfWantedTagsAndMentionsFromAllPerspectives(defs)).toEqual([])
  })

  it('trims whitespace around comma-separated tags', () => {
    const defs = [perspective('one', '  @a , @b  ')]
    expect(getListOfWantedTagsAndMentionsFromAllPerspectives(defs).sort()).toEqual(['@a', '@b'].sort())
  })
})

describe('wantedTagMentionsList.json updates', () => {
  const sharedWanted = '../../data/np.Shared/wantedTagMentionsList.json'
  let files: { [string]: string }

  beforeEach(() => {
    files = {
      [sharedWanted]: JSON.stringify({
        registrations: {
          'jgclark.Dashboard': ['@old'],
          'jgclark.Reviews': ['#project'],
        },
      }),
    }
    DataStore.fileExists = jest.fn((f) => f in files)
    DataStore.loadData = jest.fn((f) => files[f] ?? '')
    DataStore.saveData = jest.fn((content, f) => {
      files[f] = content
    })
    DataStore.preference = jest.fn(() => null)
    DataStore.setPreference = jest.fn()
    DataStore.calendarNotes = []
    DataStore.projectNotes = []
    CommandBar.showLoading = jest.fn()
  })

  it('updates only the Dashboard registration slot', () => {
    updateTagMentionCacheDefinitionsFromAllPerspectives([
      perspective('home', '@home'),
      perspective('work', '@JGC'),
    ])
    const saved = JSON.parse(files[sharedWanted])
    expect(saved.registrations['jgclark.Reviews']).toEqual(['#project'])
    expect(saved.registrations['jgclark.Dashboard'].sort()).toEqual(['@JGC', '@home'].sort())
  })
  describe('with live settings not yet saved to a named perspective', () => {
    const dashboardItems = (): Array<string> => (JSON.parse(files[sharedWanted]).registrations['jgclark.Dashboard'] ?? []).slice().sort()
    const settingsWith = (liveTags: string, savedTags: string, extraLiveSettings: any = {}): any => ({
      dashboardSettings: { usePerspectives: true, tagsToShow: liveTags, ...extraLiveSettings },
      perspectiveSettings: [perspective('-', ''), { ...perspective('Work', savedTags), isActive: true, isModified: liveTags !== savedTags }],
    })

    it('registers a new live tag, and keeps it after an unrelated settings change', async () => {
      await saveDashboardPluginSettings(settingsWith('@old, @new', '@old'))
      expect(dashboardItems()).toEqual(['@new', '@old'])
      await saveDashboardPluginSettings(settingsWith('@old, @new', '@old', { showWeekSection: false }))
      expect(dashboardItems()).toEqual(['@new', '@old'])
      expect(JSON.parse(files[sharedWanted]).registrations['jgclark.Reviews']).toEqual(['#project'])
    })

    it('keeps a tag removed from live settings while a saved perspective still uses it', async () => {
      await saveDashboardPluginSettings(settingsWith('', '@old'))
      expect(dashboardItems()).toEqual(['@old'])
    })

    it('drops an unsaved tag once live settings no longer have it', async () => {
      await saveDashboardPluginSettings(settingsWith('@old, @new', '@old'))
      await saveDashboardPluginSettings(settingsWith('@old', '@old'))
      expect(dashboardItems()).toEqual(['@old'])
    })

    it('never drops a live tag part-way through savePerspectiveSettings', async () => {
      const settings = settingsWith('@old, @new', '@old')
      await saveDashboardPluginSettings(settings)
      DataStore.saveData.mockClear()
      await savePerspectiveSettings(settings.perspectiveSettings)
      const wantedListWrites = DataStore.saveData.mock.calls.filter(([, filename]) => filename === sharedWanted)
      expect(wantedListWrites.length).toBeGreaterThan(0)
      wantedListWrites.forEach(([content]) => expect(content).toContain('@new'))
    })
  })
})
