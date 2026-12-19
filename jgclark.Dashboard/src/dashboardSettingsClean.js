// @flow
//-----------------------------------------------------------------------------
// Clean dashboard settings objects (per-perspective strip list).
// Extracted from perspectiveHelpers.js to avoid circular imports with
// dashboardPluginSettings.js / dashboardHelpers.js.
// Last updated 2026-12-19 for v2.8.0.b1 by @Claude
//-----------------------------------------------------------------------------

import { RETIRED_DASHBOARD_SETTING_KEYS } from './constants'
import { applyDerivedDashboardSettings, normaliseDashboardNumberSettings } from './dashboardSettings'
import { getDashboardSettingsDefaults } from './dashboardSettingsDefaults'
import { normalizePreferredWindowType } from './preferredWindowType'
import { getTagSectionDetails } from './react/components/Section/sectionHelpers'
import type { TDashboardSettings, TDashboardSettingsIn, TSection, TPerspectiveSettings } from './types'
import { logDebug, logError } from '@helpers/dev'

/** Priority note-index cache is used unless FFlag_UsePriorityCache is explicitly false in dashboardSettings. */
export function isPriorityCacheEnabled(dashboardSettings: TDashboardSettingsIn): boolean {
  return dashboardSettings?.FFlag_UsePriorityCache !== false
}


/**
 * Build strip patterns for keys that belong in top-level dashboardSettings only (not in perspective defs), or no longer belong anywhere.
 * @param {boolean} deleteAllShowTagSections
 * @returns {Array<RegExp>}
 */
function buildDashboardGlobalSettingPatterns(deleteAllShowTagSections?: boolean): Array<RegExp> {
  const patternsToRemove = [
    'perspectivesEnabled',
    'usePerspectives',
    'showFeatureFlagMenu',
    /FFlag_/,
    /_log/,
    'pluginID',
    'lastChange',
    'timeblockMustContainString',
    'defaultFileExtension',
    'doneDatesAvailable',
    'migratedSettingsFromOriginalDashboard',
    'settingsMigrated',
    'triggerLogging',
    /separator\d/,
    /heading\d/,
    'searchOptions',
    'preferredWindowType',
    'foldersToExcludeFromSearch',
    ...RETIRED_DASHBOARD_SETTING_KEYS,
  ].map((pattern) => (typeof pattern === 'string' ? new RegExp(`^${pattern}$`) : pattern))
  if (deleteAllShowTagSections) {
    patternsToRemove.push(/showTagSection_/)
  }
  return patternsToRemove
}

/**
 * Remove settings that no longer exist (RETIRED_DASHBOARD_SETTING_KEYS) from the top-level dashboardSettings object.
 * (cleanDashboardSettingsInAPerspective() does the same for perspective defs.)
 * @param {TAnyObject} settingsIn
 * @returns {{ settings: TAnyObject, removedKeys: Array<string> }} a cleaned copy
 */
export function removeRetiredDashboardSettings(settingsIn: TAnyObject): { settings: TAnyObject, removedKeys: Array<string> } {
  const settings: TAnyObject = { ...settingsIn }
  const removedKeys = RETIRED_DASHBOARD_SETTING_KEYS.filter((key) => key in settings)
  removedKeys.forEach((key) => {
    delete settings[key]
  })
  return { settings, removedKeys }
}

/**
 * Whether a dashboardSettings key is dashboard-global (stored only in top-level dashboardSettings).
 * @param {string} key
 * @returns {boolean}
 */
export function isDashboardGlobalSettingKey(key: string): boolean {
  return buildDashboardGlobalSettingPatterns(false).some((pattern) => pattern.test(key))
}

/**
 * Whether every key in a settings diff is dashboard-global (FFlags, showFeatureFlagMenu, etc.).
 * @param {Array<string>} diffKeys
 * @returns {boolean}
 */
export function isDashboardGlobalOnlySettingsDiff(diffKeys: Array<string>): boolean {
  return diffKeys.length > 0 && diffKeys.every((key) => isDashboardGlobalSettingKey(key))
}

/**
 * Clean a Dashboard settings object of properties we don't want to use or see
 * (we only want things in the perspectiveSettings object that could be set in dashboard settings or filters).
 * FIXME: some number settings arrive here as strings.
 * TODO: Is it true that sometimes this will be called with a partial object, and sometimes with a full object?
 * It can be called before doing a comparison with the active perspective settings.
 * Note: index.js::onUpdateOrInstall() does the renaming of keys in the settings object.
 * @param {Partial<TDashboardSettings>} settingsIn
 * @param {boolean} deleteAllShowTagSections - also clean out showTag_* settings
 * @returns {Partial<TDashboardSettings>}
 */
export function cleanDashboardSettingsInAPerspective(settingsIn: TDashboardSettingsIn, deleteAllShowTagSections?: boolean): Partial<TDashboardSettings> {
  const patternsToRemove = buildDashboardGlobalSettingPatterns(deleteAllShowTagSections)

  function shouldRemoveKey(key: string): boolean {
    return patternsToRemove.some((pattern) => pattern.test(key))
  }

  try {
    if (!settingsIn || settingsIn === {}) {
      throw new Error(`No settingsIn found`)
    }

    // Filter out any showTagSection_ keys that are not used in the current perspective (i.e. not in tagsToShow)
    const perspSettingsWithoutIrrelevantTags: TAnyObject = removeInvalidTagSections(settingsIn)

    // Note: this is a dynamic-key copy, so both sides must be indexed types. Typing the
    // accumulator as `Partial<TDashboardSettings>` (exact, no indexer) forced Flow to check every
    // possible value type against every one of the ~85 property slots — 3,160 errors from this
    // one line. `TAnyObject` is the idiom already used in dashboardSettingsDefaults.js for
    // exactly this. The looseness stays inside this function; the exported signature is unchanged.
    const removedKeys: Array<string> = []
    const settingsOut = Object.keys(perspSettingsWithoutIrrelevantTags).reduce((acc: TAnyObject, key: string) => {
      if (!shouldRemoveKey(key)) {
        acc[key] = perspSettingsWithoutIrrelevantTags[key]
      } else {
        removedKeys.push(key)
      }
      return acc
    }, ({}: TAnyObject))
    if (removedKeys.length > 0) {
      // logDebug('cleanDashboardSettingsInAPerspective', `- Removed keys: [${removedKeys.join(', ')}]`)
    }

    return ((settingsOut: any): Partial<TDashboardSettings>)
  } catch (error) {
    logError('cleanDashboardSettingsInAPerspective', `Error: ${error.message}`)
    return {}
  }
}

/**
 * Tag section names currently listed in `tagsToShow` (source of truth for TAG section sync).
 * @param {TDashboardSettingsIn} dashboardSettings
 * @returns {Set<string>}
 */
export function getWantedTagNamesFromSettings(dashboardSettings: TDashboardSettingsIn): Set<string> {
  const tagsCsv = (dashboardSettings.tagsToShow ?? '').trim()
  if (!tagsCsv) return new Set()
  return new Set(getTagSectionDetails(dashboardSettings).map((d) => d.sectionName))
}

/**
 * Remove tag sections from the dashboard settings that are not relevant to the current perspective
 * (e.g. leaving only the tags included in dashboardSettings.tagsToShow)
 * Related: {@link removeStaleTagSections} cleans the same tag drift in `pluginData.sections` (TAG rows), not settings keys.
 * Note: `showTagSection_*` keys are dynamic, so this works on an indexed copy rather than the
 * exact TDashboardSettings shape. The input is only spread; the returned object is a fresh copy.
 * @param {TDashboardSettingsIn} settingsIn
 * @returns {TAnyObject} - settings without irrelevant tag sections
 */
export function removeInvalidTagSections(settingsIn: TDashboardSettingsIn): TAnyObject {
  try {
    const result: TAnyObject = { ...settingsIn }
    // Cast: `result` is the same object as `settingsIn`, just re-typed as an indexed copy so the dynamic showTagSection_* keys can be enumerated below.
    const tagSectionDetails = getTagSectionDetails((result: any))
    const showTagSectionKeysToRemove = Object.keys(result).filter(
      (key) => key.startsWith('showTagSection_') && !tagSectionDetails.some((detail) => detail.showSettingName === key),
    )

    showTagSectionKeysToRemove.forEach((key) => {
      if (result[key] !== undefined && typeof result[key] === 'boolean') {
        delete result[key]
      }
    })
    return result
  } catch (error) {
    logError('removeInvalidTagSections', `Error: ${error.message}. Returning original settings.`)
    return (settingsIn: any)
  }
}

/**
 * Drop generated TAG sections that are no longer listed in `tagsToShow`.
 * Why? `CLOSE_UNNEEDED_SECTIONS` only checks sectionCode `TAG`, so stale tag rows (e.g. @father after switching to @friend) were left in pluginData until a perspective switch cleared `sections`.
 * Related: {@link removeInvalidTagSections} cleans the same tag drift in dashboard settings (`showTagSection_*` keys), not section rows.
 * @author @CursorAI
 * @param {Array<TSection>} sections
 * @param {TDashboardSettingsIn} dashboardSettings
 * @returns {Array<TSection>}
 */
export function removeStaleTagSections(sections: Array<TSection>, dashboardSettings: TDashboardSettingsIn): Array<TSection> {
  try {
    const wantedTagNames = getWantedTagNamesFromSettings(dashboardSettings)
    if (wantedTagNames.size === 0) {
      return sections.filter((s) => s.sectionCode !== 'TAG')
    }
    const removed: Array<string> = []
    const kept = sections.filter((s) => {
      if (s.sectionCode !== 'TAG') return true
      if (wantedTagNames.has(s.name)) return true
      removed.push(s.name)
      return false
    })
    if (removed.length > 0) {
      logDebug('removeStaleTagSections', `- Removed stale TAG section(s): [${removed.join(', ')}]`)
    }
    return kept
  } catch (error) {
    logError('removeStaleTagSections', `Error: ${error.message}. Returning original sections.`)
    return sections
  }
}

/**
 * Synchronise TAG sections in `pluginData.sections` with current dashboard settings.
 * This performs three passes:
 * - remove stale tags not present in `tagsToShow`
 * - remove TAG sections explicitly toggled off via `showTagSection_*`
 * - dedupe repeated TAG sections by tag name (keep latest / last)
 * @author @CursorAI
 * @param {Array<TSection>} sections
 * @param {TDashboardSettingsIn} dashboardSettings
 * @returns {Array<TSection>}
 */
export function syncTagSectionsWithSettings(sections: Array<TSection>, dashboardSettings: TDashboardSettingsIn): Array<TSection> {
  try {
    const withoutStale = removeStaleTagSections(sections, dashboardSettings)
    const tagDetails = getTagSectionDetails(dashboardSettings)
    const enabledByTagName: Map<string, boolean> = new Map(
      tagDetails.map((detail) => {
        // Cast: showSettingName is a dynamic `showTagSection_<tag>` key, so it can only be read through
        // an indexed type. TDashboardSettings deliberately has no indexer, to keep its keys checked.
        const showSettingValue = (dashboardSettings: $ReadOnly<TAnyObject>)[detail.showSettingName]
        return [detail.sectionName, showSettingValue !== false]
      }),
    )

    const removedDisabled: Array<string> = []
    const withoutDisabled = withoutStale.filter((section) => {
      if (section.sectionCode !== 'TAG') return true
      if (!enabledByTagName.has(section.name)) return false
      const isEnabled = enabledByTagName.get(section.name) === true
      if (!isEnabled) removedDisabled.push(section.name)
      return isEnabled
    })
    if (removedDisabled.length > 0) {
      logDebug('syncTagSectionsWithSettings', `- Removed disabled TAG section(s): [${removedDisabled.join(', ')}]`)
    }

    // Keep the latest TAG row for a given tag name (last in array wins), preserve overall order.
    const seen = new Set<string>()
    const dedupedReversed: Array<TSection> = []
    const removedDupes: Array<string> = []
    for (let i = withoutDisabled.length - 1; i >= 0; i--) {
      const section = withoutDisabled[i]
      if (section.sectionCode !== 'TAG') {
        dedupedReversed.push(section)
        continue
      }
      const tagName = section.name
      if (seen.has(tagName)) {
        removedDupes.push(tagName)
        continue
      }
      seen.add(tagName)
      dedupedReversed.push(section)
    }
    if (removedDupes.length > 0) {
      logDebug('syncTagSectionsWithSettings', `- Removed duplicate TAG section(s): [${removedDupes.join(', ')}]`)
    }
    return dedupedReversed.reverse()
  } catch (error) {
    logError('syncTagSectionsWithSettings', `Error: ${error.message}. Returning original sections.`)
    return sections
  }
}

/**
 * Normalize and apply derived-setting rules before persisting dashboard settings.
 * Accepts an indexed read-only object so x-callback and bridge save paths can pass settings with
 * dynamic keys, and so read-only settings (TDashboardSettingsIn) are accepted too. Both inputs
 * are only read/spread here; the returned object is a fresh, writable copy.
 * @param {$ReadOnly<TAnyObject>} priorSettings - settings before this change
 * @param {$ReadOnly<TAnyObject>} nextSettings - candidate settings after user edit
 * @param {{ mergeDefaults?: boolean }} [options]
 * @returns {TAnyObject}
 */
export function prepareDashboardSettingsForSave(
  priorSettings: $ReadOnly<TAnyObject>,
  nextSettings: $ReadOnly<TAnyObject>,
  options?: { mergeDefaults?: boolean },
): TAnyObject {
  let prepared: TAnyObject = { ...nextSettings }
  if (options?.mergeDefaults === true) {
    // Cast: Flow refuses to spread an indexed object after explicit-keyed one (cannot-spread-indexer). Merge order is unchanged.
    prepared = { ...getDashboardSettingsDefaults(), ...(prepared: any) }
  }
  prepared = normaliseDashboardNumberSettings(prepared)
  prepared.preferredWindowType = normalizePreferredWindowType(prepared.preferredWindowType)
  prepared = removeInvalidTagSections((prepared: any))
  // Cast: applyDerivedDashboardSettings() declares a writable indexer, but only reads priorSettings; $ReadOnly<TAnyObject> is rejected on variance alone.
  prepared = applyDerivedDashboardSettings((priorSettings: any), prepared)
  return prepared
}

/**
 * Prepare each perspective def's embedded dashboardSettings for bulk save.
 * @param {TPerspectiveSettings} priorDefs - perspective defs before save
 * @param {TPerspectiveSettings} nextDefs - perspective defs from the client
 * @returns {TPerspectiveSettings}
 */
export function preparePerspectiveSettingsForSave(priorDefs: TPerspectiveSettings, nextDefs: TPerspectiveSettings): TPerspectiveSettings {
  return nextDefs.map((persp) => {
    const priorPersp = priorDefs.find((p) => p.name === persp.name)
    const priorDashboardSettings = priorPersp?.dashboardSettings ?? {}
    const nextDashboardSettings = prepareDashboardSettingsForSave(priorDashboardSettings, persp.dashboardSettings ?? {}, { mergeDefaults: false })
    return {
      ...persp,
      // Cast: prepareDashboardSettingsForSave() returns the loose indexed TAnyObject shape (dynamic showTagSection_* keys); TPerspectiveDef.dashboardSettings is the exact type.
      dashboardSettings: (nextDashboardSettings: any),
    }
  })
}
