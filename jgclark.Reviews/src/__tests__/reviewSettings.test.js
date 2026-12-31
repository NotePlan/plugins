// @flow
/* globals describe, expect, test */

import { METADATA_TERM_SETTINGS_FOR_RENAME } from '../projectStatus'
import {
  getChangedSettingKeys,
  getSettingsUpdateAction,
  resolveUseCacheOfAllPerspectivesFlag,
  shouldMigrateUseCacheOfAllPerspectivesFlag,
  settingsChangeIsOnlyMetadataTermRenames,
} from '../reviewSettings'

/**
 * Minimal raw settings pair for classifier tests.
 * @param {Object} previousPartial
 * @param {Object} currentPartial
 * @returns {{ previous: { [string]: any }, current: { [string]: any } }}
 */
function settingsPair(previousPartial: Object, currentPartial: Object): { previous: { [string]: any }, current: { [string]: any } } {
  const base = {
    projectTypeTags: ['#project', '#area'],
    usePerspectives: false,
    foldersToInclude: ['Projects'],
    foldersToIgnore: ['Reviews'],
    startMentionStr: 'start',
    outputStyle: 'Rich',
    displayOrder: 'title',
    displayFinished: false,
    confirmNextReview: false,
    _logLevel: 'INFO',
    nextActionTags: ['#na'],
  }
  return {
    previous: { ...base, ...previousPartial },
    current: { ...base, ...currentPartial },
  }
}

describe('getChangedSettingKeys', () => {
  test('returns empty when either side is missing', () => {
    expect(getChangedSettingKeys(null, { a: 1 })).toEqual([])
    expect(getChangedSettingKeys({ a: 1 }, null)).toEqual([])
  })

  test('detects primitive and array changes', () => {
    const { previous, current } = settingsPair({}, { displayFinished: true, projectTypeTags: ['#project'] })
    const changed = getChangedSettingKeys(previous, current).sort()
    expect(changed).toEqual(['displayFinished', 'projectTypeTags'])
  })
})

describe('getSettingsUpdateAction with folder settings and Perspectives', () => {
  const folderChange = { foldersToInclude: ['Work'], foldersToIgnore: ['Old'] }

  test('does nothing when only folder settings change and a Perspective is active', () => {
    const { previous, current } = settingsPair({ usePerspectives: true }, { usePerspectives: true, ...folderChange })
    expect(getSettingsUpdateAction(previous, current, true)).toBe('none')
  })

  test('rebuilds when Perspectives are on but none is active', () => {
    const { previous, current } = settingsPair({ usePerspectives: true }, { usePerspectives: true, ...folderChange })
    expect(getSettingsUpdateAction(previous, current, false)).toBe('rebuild')
  })

  test('rebuilds when Perspectives are off', () => {
    const { previous, current } = settingsPair({}, folderChange)
    expect(getSettingsUpdateAction(previous, current, false)).toBe('rebuild')
  })

  test('rebuilds when Perspectives are turned on or off in the same save', () => {
    const turnedOn = settingsPair({}, { usePerspectives: true, ...folderChange })
    expect(getSettingsUpdateAction(turnedOn.previous, turnedOn.current, true)).toBe('rebuild')
    const turnedOff = settingsPair({ usePerspectives: true }, folderChange)
    expect(getSettingsUpdateAction(turnedOff.previous, turnedOff.current, false)).toBe('rebuild')
  })

  test('still acts on other settings changed in the same save', () => {
    const rebuild = settingsPair({ usePerspectives: true }, { usePerspectives: true, ...folderChange, projectTypeTags: ['#project'] })
    expect(getSettingsUpdateAction(rebuild.previous, rebuild.current, true)).toBe('rebuild')
    const redisplay = settingsPair({ usePerspectives: true }, { usePerspectives: true, ...folderChange, displayOrder: 'due' })
    expect(getSettingsUpdateAction(redisplay.previous, redisplay.current, true)).toBe('redisplay')
  })
})

describe('getSettingsUpdateAction', () => {
  test('rebuilds when there is no previous snapshot', () => {
    expect(getSettingsUpdateAction(null, { outputStyle: 'Rich' }, false)).toBe('rebuild')
    expect(getSettingsUpdateAction({ outputStyle: 'Rich' }, null, false)).toBe('rebuild')
  })

  test('rebuilds when a review-scope setting changes', () => {
    const { previous, current } = settingsPair({}, { foldersToInclude: ['Work'] })
    expect(getSettingsUpdateAction(previous, current, false)).toBe('rebuild')
  })

  test('rebuilds when a metadata-term setting changes', () => {
    const { previous, current } = settingsPair({ startMentionStr: 'start' }, { startMentionStr: 'begun' })
    expect(getSettingsUpdateAction(previous, current, false)).toBe('rebuild')
  })

  test('rebuilds when both rebuild and redisplay keys change', () => {
    const { previous, current } = settingsPair({}, { usePerspectives: true, displayOrder: 'due' })
    expect(getSettingsUpdateAction(previous, current, false)).toBe('rebuild')
  })

  test('redisplays when only a project-list display setting changes', () => {
    const { previous, current } = settingsPair({}, { reviewsTheme: 'Solarized Light', displayGroupedByFolder: true })
    expect(getSettingsUpdateAction(previous, current, false)).toBe('redisplay')
  })

  test('rebuilds when both rebuild and recalculate keys change', () => {
    const { previous, current } = settingsPair({}, { foldersToInclude: ['Work'], nextActionTags: ['#next'] })
    expect(getSettingsUpdateAction(previous, current, false)).toBe('rebuild')
  })

  test('recalculates when a next-action or progress-calculation setting changes', () => {
    const { previous, current } = settingsPair({}, { nextActionTags: ['#next'], ignoreChecklistsInProgress: false })
    expect(getSettingsUpdateAction(previous, current, false)).toBe('recalculate')
  })

  test('recalculates when both recalculate and redisplay keys change', () => {
    const { previous, current } = settingsPair({}, { sequentialTag: '#seq', displayOrder: 'due' })
    expect(getSettingsUpdateAction(previous, current, false)).toBe('recalculate')
  })

  test('does nothing when only unrelated settings change', () => {
    const { previous, current } = settingsPair({}, { _logLevel: 'DEBUG', confirmNextReview: true })
    expect(getSettingsUpdateAction(previous, current, false)).toBe('none')
  })

  test('does nothing when only another command setting changes', () => {
    const { previous, current } = settingsPair({}, {
      weeklyProjectProgressBulletSummary: 'Table by sub-folder',
      archiveFolder: 'Archive',
      removeDueDatesOnPause: false,
    })
    expect(getSettingsUpdateAction(previous, current, false)).toBe('none')
  })

  test('still rebuilds when a project-list scope setting changes alongside another command', () => {
    const { previous, current } = settingsPair({}, {
      foldersToInclude: ['Work'],
      weeklyProjectProgressHeading: '## Progress',
    })
    expect(getSettingsUpdateAction(previous, current, false)).toBe('rebuild')
  })

  test('does nothing when settings are unchanged', () => {
    const { previous, current } = settingsPair({}, {})
    expect(getSettingsUpdateAction(previous, current, false)).toBe('none')
  })
})

describe('settingsChangeIsOnlyMetadataTermRenames', () => {
  test('true when only metadata-term keys change', () => {
    const { previous, current } = settingsPair(
      { pausedMentionStr: 'paused', startMentionStr: 'start' },
      { pausedMentionStr: 'onhold', startMentionStr: 'begun' },
    )
    expect(settingsChangeIsOnlyMetadataTermRenames(previous, current, METADATA_TERM_SETTINGS_FOR_RENAME)).toBe(true)
  })

  test('false when a non-term rebuild key also changes', () => {
    const { previous, current } = settingsPair(
      { pausedMentionStr: 'paused' },
      { pausedMentionStr: 'onhold', foldersToInclude: ['Work'] },
    )
    expect(settingsChangeIsOnlyMetadataTermRenames(previous, current, METADATA_TERM_SETTINGS_FOR_RENAME)).toBe(false)
  })

  test('false when only display settings change', () => {
    const { previous, current } = settingsPair({}, { displayOrder: 'due' })
    expect(settingsChangeIsOnlyMetadataTermRenames(previous, current, METADATA_TERM_SETTINGS_FOR_RENAME)).toBe(false)
  })
})

describe('resolveUseCacheOfAllPerspectivesFlag', () => {
  test('missing value means on (plugin.json default; NotePlan does not write hidden bool settings)', () => {
    expect(resolveUseCacheOfAllPerspectivesFlag(undefined)).toBe(true)
    expect(resolveUseCacheOfAllPerspectivesFlag(null)).toBe(true)
    expect(resolveUseCacheOfAllPerspectivesFlag('')).toBe(true)
  })

  test('keeps an explicit boolean', () => {
    expect(resolveUseCacheOfAllPerspectivesFlag(true)).toBe(true)
    expect(resolveUseCacheOfAllPerspectivesFlag(false)).toBe(false)
  })

  test('accepts true/false saved as text', () => {
    expect(resolveUseCacheOfAllPerspectivesFlag('false')).toBe(false)
    expect(resolveUseCacheOfAllPerspectivesFlag(' FALSE ')).toBe(false)
    expect(resolveUseCacheOfAllPerspectivesFlag('true')).toBe(true)
  })
})

describe('shouldMigrateUseCacheOfAllPerspectivesFlag', () => {
  test('migrates a stored false, text, or missing value before the migration has run', () => {
    expect(shouldMigrateUseCacheOfAllPerspectivesFlag(false, false)).toBe(true)
    expect(shouldMigrateUseCacheOfAllPerspectivesFlag('false', false)).toBe(true)
    expect(shouldMigrateUseCacheOfAllPerspectivesFlag(undefined, false)).toBe(true)
  })

  test('nothing to do when already on', () => {
    expect(shouldMigrateUseCacheOfAllPerspectivesFlag(true, false)).toBe(false)
  })

  test('keeps a later false once the migration has run', () => {
    expect(shouldMigrateUseCacheOfAllPerspectivesFlag(false, true)).toBe(false)
  })
})
