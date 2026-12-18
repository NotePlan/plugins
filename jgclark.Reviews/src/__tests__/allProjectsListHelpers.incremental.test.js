// @flow
/* globals describe, expect, test, jest, beforeAll, beforeEach */
/* eslint-disable import/first */

jest.mock('../../../np.Shared/src/notesChangedRecentlyCache.js', () => ({
  updateNotesChangedRecentlyCacheIfTooOld: jest.fn(() => Promise.resolve(false)),
  isNotesChangedRecentlyCacheGenerationScheduled: jest.fn(() => false),
  generateNotesChangedRecentlyCache: jest.fn(() => Promise.resolve()),
  getFilenamesChangedSince: jest.fn(() => []),
}))

jest.mock('../reviewHelpers', () => {
  const actual = jest.requireActual<any>('../reviewHelpers')
  return {
    ...actual,
    updateRichProjectListIfOpen: jest.fn(() => Promise.resolve()),
    updateDashboardIfOpen: jest.fn(() => Promise.resolve()),
  }
})

import { NotePlan } from '@mocks/index'
import { getFilenamesChangedSince } from '../../../np.Shared/src/notesChangedRecentlyCache.js'
import {
  generateAllProjectsList,
  listMissesUnionScopeCoverage,
  listNeedsUnionCoverageRepair,
  shouldPartialIncludeChangedScopes,
  shouldUseFullAllProjectsGenerate,
  writeAllProjectsList,
} from '../allProjectsListHelpers'

const preferenceValues: { [string]: any } = {}

function makeConfig(overrides: any = {}): any {
  return {
    projectTypeTags: ['#project'],
    foldersToInclude: [],
    foldersToIgnore: [],
    usePerspectives: false,
    perspectiveName: '',
    includedTeamspaces: ['private'],
    nextActionTags: [],
    sequentialTag: '#sequential',
    ...overrides,
  }
}

function folderFilterFingerprint(config: any): string {
  const include = Array.isArray(config.foldersToInclude) ? config.foldersToInclude.join('\u0001') : ''
  const ignore = Array.isArray(config.foldersToIgnore) ? config.foldersToIgnore.join('\u0001') : ''
  const teamspaces = Array.isArray(config.includedTeamspaces) ? config.includedTeamspaces.join('\u0001') : ''
  return `${include}\u0002${ignore}\u0002${teamspaces}`
}

beforeAll(() => {
  global.NotePlan = new NotePlan()
  global.Editor = { note: null }
  global.DataStore = {
    preference: (key: string): any => preferenceValues[key],
    fileExists: jest.fn(() => true),
    loadData: jest.fn(() => JSON.stringify([{ filename: 'Projects/A.md', allProjectTags: ['#project'] }])),
    saveData: jest.fn(() => true),
    setPreference: jest.fn((key: string, value: any) => {
      preferenceValues[key] = value
    }),
    folders: ['/', 'Projects'],
    projectNotes: [],
    updateCache: jest.fn(),
  }
})

beforeEach(() => {
  jest.clearAllMocks()
  Object.keys(preferenceValues).forEach((k) => {
    delete preferenceValues[k]
  })
  const config = makeConfig()
  preferenceValues['Reviews-lastAllProjectsGenerationTime'] = Date.now()
  preferenceValues['Reviews-lastAllProjectsFullScanTime'] = Date.now()
  preferenceValues['Reviews-lastAllProjectsPerspective'] = ''
  preferenceValues['Reviews-lastAllProjectsFolderFilters'] = folderFilterFingerprint(config)
  global.DataStore.fileExists = jest.fn(() => true)
  global.DataStore.loadData = jest.fn(() =>
    JSON.stringify([{ filename: 'Projects/A.md', allProjectTags: ['#project'] }]),
  )
})

describe('shouldUseFullAllProjectsGenerate', () => {
  test('forceFullGenerate always true', () => {
    expect(shouldUseFullAllProjectsGenerate(makeConfig(), true)).toBe(true)
  })

  test('missing file requires full', () => {
    global.DataStore.fileExists = jest.fn(() => false)
    expect(shouldUseFullAllProjectsGenerate(makeConfig())).toBe(true)
  })

  test('empty baseline requires full', () => {
    global.DataStore.loadData = jest.fn(() => '[]')
    expect(shouldUseFullAllProjectsGenerate(makeConfig())).toBe(true)
  })

  test('folder fingerprint change requires full', () => {
    preferenceValues['Reviews-lastAllProjectsFolderFilters'] = 'old'
    expect(shouldUseFullAllProjectsGenerate(makeConfig({ foldersToInclude: ['Projects'] }))).toBe(true)
  })

  test('full scan older than 5d requires full', () => {
    preferenceValues['Reviews-lastAllProjectsFullScanTime'] = Date.now() - (5 * 24 + 1) * 60 * 60 * 1000
    expect(shouldUseFullAllProjectsGenerate(makeConfig())).toBe(true)
  })

  test('full scan within 5d allows incremental when generation is fresh', () => {
    preferenceValues['Reviews-lastAllProjectsFullScanTime'] = Date.now() - 4 * 24 * 60 * 60 * 1000
    preferenceValues['Reviews-lastAllProjectsGenerationTime'] = Date.now()
    expect(shouldUseFullAllProjectsGenerate(makeConfig())).toBe(false)
  })

  test('fresh full scan and matching fingerprint allows incremental', () => {
    expect(shouldUseFullAllProjectsGenerate(makeConfig())).toBe(false)
  })

  test('never full-scanned requires full', () => {
    delete preferenceValues['Reviews-lastAllProjectsFullScanTime']
    expect(shouldUseFullAllProjectsGenerate(makeConfig())).toBe(true)
  })

  test('perspective name change does not force a full generate when the union fingerprint matches', () => {
    const union = {
      version: 1,
      fingerprint: 'union-fp',
      scopes: [{ name: 'Home', folders: ['Home'], teamspaces: ['private'], changedAt: 10 }],
    }
    preferenceValues['Reviews-lastAllProjectsFolderFilters'] = 'union-fp'
    preferenceValues['Reviews-lastAllProjectsPerspective'] = 'Work'
    global.DataStore.loadData = jest.fn((path: string) => {
      if (String(path).includes('perspectiveScopeUnion')) return JSON.stringify(union)
      return JSON.stringify([{ filename: 'Home/A.md', allProjectTags: ['#project'] }])
    })
    const config = makeConfig({
      usePerspectives: true,
      FFlag_UseCacheOfAllPerspectives: true,
      perspectiveName: 'Home',
    })
    expect(shouldUseFullAllProjectsGenerate(config)).toBe(false)
    expect(shouldPartialIncludeChangedScopes(config)).toBe(false)
  })

  test('a changed union fingerprint on a fresh list is a partial include, not a full generate', () => {
    const union = {
      version: 1,
      fingerprint: 'union-new',
      scopes: [{ name: 'Home', folders: ['Home', 'Extra'], teamspaces: ['private'], changedAt: 20 }],
    }
    preferenceValues['Reviews-lastAllProjectsFolderFilters'] = 'union-old'
    global.DataStore.loadData = jest.fn((path: string) => {
      if (String(path).includes('perspectiveScopeUnion')) return JSON.stringify(union)
      return JSON.stringify([{ filename: 'Home/A.md', allProjectTags: ['#project'] }])
    })
    const config = makeConfig({ usePerspectives: true, FFlag_UseCacheOfAllPerspectives: true, perspectiveName: 'Home' })
    expect(shouldUseFullAllProjectsGenerate(config)).toBe(false)
    expect(shouldPartialIncludeChangedScopes(config)).toBe(true)
  })

  test('a changed union fingerprint on a list past max age is a full generate', () => {
    const union = {
      version: 1,
      fingerprint: 'union-new',
      scopes: [{ name: 'Home', folders: ['Home'], teamspaces: ['private'], changedAt: 20 }],
    }
    preferenceValues['Reviews-lastAllProjectsFolderFilters'] = 'union-old'
    // Older than MAX_AGE_FULL_SCAN_MS (5d): partial include is not allowed; full generate instead.
    preferenceValues['Reviews-lastAllProjectsFullScanTime'] = Date.now() - (5 * 24 + 1) * 60 * 60 * 1000
    global.DataStore.loadData = jest.fn((path: string) => {
      if (String(path).includes('perspectiveScopeUnion')) return JSON.stringify(union)
      return JSON.stringify([{ filename: 'Home/A.md', allProjectTags: ['#project'] }])
    })
    const config = makeConfig({ usePerspectives: true, FFlag_UseCacheOfAllPerspectives: true, perspectiveName: 'Home' })
    expect(shouldPartialIncludeChangedScopes(config)).toBe(false)
    expect(shouldUseFullAllProjectsGenerate(config)).toBe(true)
  })

  test('a missing union file falls back to the active perspective path', () => {
    global.DataStore.fileExists = jest.fn((path: string) => !String(path).includes('perspectiveScopeUnion'))
    const config = makeConfig({
      usePerspectives: true,
      FFlag_UseCacheOfAllPerspectives: true,
      perspectiveName: 'Home',
      foldersToInclude: ['Projects'],
    })
    preferenceValues['Reviews-lastAllProjectsPerspective'] = 'Work'
    expect(shouldPartialIncludeChangedScopes(config)).toBe(false)
    expect(shouldUseFullAllProjectsGenerate(config)).toBe(true)
  })

  test('a Home-only list missing union Space folders forces a full generate, not a partial', () => {
    const spaceFolder = '%%NotePlanCloud%%/1b91b194-4c76-4a48-8d4d-4c499d64a919/Dashboard v2.5'
    const union = {
      version: 1,
      fingerprint: 'union-fp',
      scopes: [
        { name: 'Home', folders: ['Home'], teamspaces: ['private'], changedAt: 10 },
        {
          name: 'NotePlan',
          folders: [spaceFolder, 'NotePlan Projects'],
          teamspaces: ['private', '1b91b194-4c76-4a48-8d4d-4c499d64a919'],
          changedAt: 20,
        },
      ],
    }
    preferenceValues['Reviews-lastAllProjectsFolderFilters'] = 'union-fp'
    global.DataStore.loadData = jest.fn((path: string) => {
      if (String(path).includes('perspectiveScopeUnion')) return JSON.stringify(union)
      return JSON.stringify([{ filename: 'Home/A.md', allProjectTags: ['#project'] }])
    })
    const config = makeConfig({
      usePerspectives: true,
      FFlag_UseCacheOfAllPerspectives: true,
      perspectiveName: 'NotePlan',
    })
    expect(listMissesUnionScopeCoverage(
      [{ filename: 'Home/A.md' }],
      union,
    )).toBe(true)
    expect(shouldPartialIncludeChangedScopes(config)).toBe(false)
    expect(shouldUseFullAllProjectsGenerate(config)).toBe(true)
  })
})

describe('union coverage with a perspective that has no project notes', () => {
  const union = {
    version: 1,
    fingerprint: 'union-fp',
    scopes: [
      { name: 'Home', folders: ['Home'], teamspaces: ['private'], changedAt: 10 },
      { name: 'Empty', folders: ['Empty'], teamspaces: ['private'], changedAt: 20 },
    ],
  }
  const config = makeConfig({ usePerspectives: true, FFlag_UseCacheOfAllPerspectives: true, perspectiveName: 'Empty' })

  beforeEach(() => {
    preferenceValues['Reviews-lastAllProjectsFolderFilters'] = 'union-fp'
    global.DataStore.loadData = jest.fn((path: string) => {
      if (String(path).includes('perspectiveScopeUnion')) return JSON.stringify(union)
      return JSON.stringify([{ filename: 'Home/A.md', allProjectTags: ['#project'] }])
    })
  })

  test('without a trusted scope record, falls back to the row check (one repair scan)', () => {
    expect(listNeedsUnionCoverageRepair([{ filename: 'Home/A.md' }], union)).toBe(true)
    expect(shouldUseFullAllProjectsGenerate(config)).toBe(true)
  })

  test('with a trusted scope record, an empty perspective does not force a full generate', () => {
    preferenceValues['Reviews-lastAllProjectsScopeChangedAt'] = JSON.stringify({ Home: 10, Empty: 20 })
    preferenceValues['Reviews-unionCoverageRecordVersion'] = 1
    expect(listMissesUnionScopeCoverage([{ filename: 'Home/A.md' }], union)).toBe(true)
    expect(listNeedsUnionCoverageRepair([{ filename: 'Home/A.md' }], union)).toBe(false)
    expect(shouldUseFullAllProjectsGenerate(config)).toBe(false)
  })
})

describe('list details stored in the file', () => {
  const HOUR = 60 * 60 * 1000
  const union = {
    version: 1,
    fingerprint: 'union-fp',
    scopes: [{ name: 'Home', folders: ['Home'], teamspaces: ['private'], changedAt: 10 }],
  }
  const config = makeConfig({ usePerspectives: true, FFlag_UseCacheOfAllPerspectives: true, perspectiveName: 'Home' })
  const localMergePref = 'Reviews-lastAllProjectsLocalMergeTime'
  let listFileContent = ''

  function setListFile(metaOverrides: any = {}) {
    const now = Date.now()
    listFileContent = JSON.stringify({
      version: 1,
      meta: {
        writtenAt: now,
        mergedAt: now,
        fullScanAt: now,
        perspectiveName: 'Home',
        folderFilters: 'union-fp',
        scopeChangedAt: { Home: 10 },
        unionCoverageVersion: 1,
        ...metaOverrides,
      },
      projects: [{ filename: 'Home/A.md', allProjectTags: ['#project'] }],
    })
  }

  beforeEach(() => {
    // Nothing in preferences, as on a device that has only received the list by sync
    Object.keys(preferenceValues).forEach((k) => {
      delete preferenceValues[k]
    })
    global.DataStore.loadData = jest.fn((path: string) => (String(path).includes('perspectiveScopeUnion') ? JSON.stringify(union) : listFileContent))
    global.DataStore.saveData = jest.fn((content: string) => {
      listFileContent = content
      return true
    })
    global.DataStore.projectNoteByFilename = jest.fn(() => null)
    global.CommandBar = { showLoading: jest.fn() }
  })

  test('a fresh list from another device needs no full generate, whatever local preferences say', () => {
    setListFile()
    preferenceValues['Reviews-lastAllProjectsFullScanTime'] = Date.now() - 10 * 24 * HOUR
    preferenceValues['Reviews-lastAllProjectsFolderFilters'] = 'something-else'
    expect(shouldUseFullAllProjectsGenerate(config)).toBe(false)
    expect(shouldPartialIncludeChangedScopes(config)).toBe(false)
  })

  test('a 29h old list with a full scan under 5d ago is merged, not fully generated', () => {
    setListFile({ mergedAt: Date.now() - 29 * HOUR, fullScanAt: Date.now() - 39 * HOUR })
    expect(shouldUseFullAllProjectsGenerate(config)).toBe(false)
  })

  test('a full scan over 5d ago is still a full generate', () => {
    setListFile({ fullScanAt: Date.now() - 121 * HOUR })
    expect(shouldUseFullAllProjectsGenerate(config)).toBe(true)
  })

  test('a one-row write keeps mergedAt, so earlier edits to other notes are still merged', async () => {
    const mergedAt = Date.now() - 10 * HOUR
    setListFile({ mergedAt })
    preferenceValues[localMergePref] = mergedAt
    await writeAllProjectsList([({ filename: 'Home/B.md' }: any)])
    const { meta } = JSON.parse(listFileContent)
    expect(meta.mergedAt).toBe(mergedAt)
    expect(meta.writtenAt).toBeGreaterThan(mergedAt)
    expect(meta.folderFilters).toBe('union-fp')

    await generateAllProjectsList(config, false, 0, true, true)
    expect(getFilenamesChangedSince).toHaveBeenCalledTimes(1)
    expect((getFilenamesChangedSince: any).mock.calls[0][0].getTime()).toBe(mergedAt)
  })

  test('a merge looks back to this device\'s own last merge when another device merged later', async () => {
    const localMergedAt = Date.now() - 40 * HOUR
    const fullScanAt = Date.now() - 50 * HOUR
    setListFile({ mergedAt: Date.now() - 24 * HOUR, fullScanAt })
    preferenceValues[localMergePref] = localMergedAt
    const before = Date.now()
    await generateAllProjectsList(config, false, 0, true, true)
    expect((getFilenamesChangedSince: any).mock.calls[0][0].getTime()).toBe(localMergedAt)

    const { meta } = JSON.parse(listFileContent)
    expect(meta.mergedAt).toBeGreaterThanOrEqual(before)
    expect(meta.fullScanAt).toBe(fullScanAt)
    expect(preferenceValues[localMergePref]).toBe(meta.mergedAt)
  })

  test('a device that has never merged looks back to the last full scan', async () => {
    const fullScanAt = Date.now() - 50 * HOUR
    setListFile({ mergedAt: Date.now() - 24 * HOUR, fullScanAt })
    await generateAllProjectsList(config, false, 0, true, true)
    expect((getFilenamesChangedSince: any).mock.calls[0][0].getTime()).toBe(fullScanAt)
  })

  test('an old-format list is merged using local preferences, then saved in the new format', async () => {
    const fullScanAt = Date.now() - 30 * HOUR
    listFileContent = JSON.stringify([{ filename: 'Home/A.md', allProjectTags: ['#project'] }])
    preferenceValues['Reviews-lastAllProjectsFullScanTime'] = fullScanAt
    preferenceValues['Reviews-lastAllProjectsFolderFilters'] = 'union-fp'
    expect(shouldUseFullAllProjectsGenerate(config)).toBe(false)
    await generateAllProjectsList(config, false, 0, true, true)
    expect((getFilenamesChangedSince: any).mock.calls[0][0].getTime()).toBe(fullScanAt)
    const saved = JSON.parse(listFileContent)
    expect(saved.version).toBe(1)
    expect(saved.meta.fullScanAt).toBe(fullScanAt)
    expect(saved.meta.scopeChangedAt).toEqual({ Home: 10 })
  })

  test('a full scan records both times', async () => {
    setListFile({ mergedAt: 1, fullScanAt: 1 })
    const before = Date.now()
    await generateAllProjectsList(config, false, 0, true, true)
    const { meta } = JSON.parse(listFileContent)
    expect(meta.fullScanAt).toBeGreaterThanOrEqual(before)
    expect(meta.mergedAt).toBe(meta.fullScanAt)
  })
})
