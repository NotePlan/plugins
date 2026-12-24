// @flow
// ----------------------------------------------------------------------------
// Dashboard plugin for NotePlan
// Jonathan Clark
// Last updated 2026-12-23 for v2.8.0.b8 by @dwertheimer with Claude
// ----------------------------------------------------------------------------

/**
 * Imports
 */
import pluginJson from '../plugin.json'
import { coerceStoredIntSetting, numberSettingDefault } from './dashboardSettings'
import { loadDashboardPluginSettings, saveDashboardPluginSettings } from './dashboardPluginSettings'
import { parseSettings } from './shared'
import { writePerspectiveScopeUnionFromDefs } from './perspectiveScopeUnion'
import { generateTagMentionCache, updateTagMentionCacheDefinitionsFromAllPerspectives } from './tagMentionCache'
import {
  clo, JSP, logDebug, logError, logInfo, logWarn,
} from '@helpers/dev'
import * as npc from '@helpers/NPConfiguration'
import { checkForRequiredSharedFiles } from '@helpers/NPRequiredFiles'

// ----------------------------------------------------------------------------

const pluginID = 'jgclark.Dashboard'

/**
 * Command Exports
 */
export { editSettings } from '@helpers/NPSettings'

/**
 * Other imports/exports
 */
export {
  decideWhetherToUpdateDashboard, /// TODO(later): remove, now that onEditorWillSave is here
  onEditorWillSave,
  refreshSectionByCode,
  refreshSectionsByCode
} from './dashboardHooks.js'

export { generateDiagnosticsFile } from './diagnosticGenerator'

export { createWidgetsTemplate } from './notesSectionWidgets'

export { explainSelectedItemFilters } from './explainSelectedItemFilters'

export {
  addNewPerspective,
  deletePerspective,
  deleteAllNamedPerspectiveSettings,
  loadPerspectiveDefsFromPluginSettings, // TODO(later): remove
  logPerspectiveFiltering,
  updateCurrentPerspectiveDef,
} from './perspectiveHelpers.js'

export {
  makeSettingsAsCallback,
  reactWindowInitialisedSoStartGeneratingData,
  restartDashboard,
  showDashboardReact,
  showDemoDashboard,
  showPerspective,
  showSections,
  setSetting,
  setSettings,
} from './reactMain.js'

export { openDemoProjectDialog, openDemoReminderDialog, openDemoTaskDialog } from './demoDialogHelpers.js'

export { onMessageFromHTMLView } from './routeRequestsFromReact.js'

export {
  // onUpdateOrInstall, // Note: a more specialised version of this is below
  init,
  onSettingsUpdated,
  versionCheck,
} from './NPHooks'

export { generateTagMentionCache, updateTagMentionCache } from './tagMentionCache'
export { generatePriorityNoteIndexCache, updatePriorityNoteIndexCache } from './priorityNoteIndexCache'

export { updateDoneCountsFromChangedNotes, logDoneCounts } from './countDoneTasks'

export { externallyStartSearch } from './dataGenerationSearch.js'

export { showWhatsNew } from './dataGenerationWhatsNew.js'

//-----------------------------------------------------------------------------

export { repairDashboardSettings } from './dashboardPluginSettings'

export async function backupSettings(): Promise<void> {
  // Manual command: show the confirmation. Automatic callers leave suppressMessage at its default (true).
  const res = await npc.backupSettings(pluginID, 'backup', false)
  if (res) {
    logInfo(pluginJson, `backupSettings() - backup successful.`)
  } else {
    logError(pluginJson, `backupSettings() - backup failed.`)
  }
}

// Carry out any operations necessary when the plugin is updated.
// Note: do not call pluginUpdated() here -- What's New section (when plugin.showWhatsNew) is the upgrade notice.
export async function onUpdateOrInstall(): Promise<void> {
  try {
    logInfo(pluginJson, `onUpdateOrInstall() starting ...`)
    if (pluginJson['plugin.showWhatsNew'] === true) {
      logInfo(pluginJson, `What's New is enabled for v${pluginJson['plugin.version']}; it will show on next Dashboard open until dismissed`)
    }
    const initialSettings = (await loadDashboardPluginSettings()) || DataStore.settings
    // clo(initialSettings, `onUpdateOrInstall - initialSettings:`)
    // Note: this is deceptive because dashboardSettings is one single JSON stringified key inside initialSettings

    // Backup the settings on all new installs (quietly)
    await npc.backupSettings('jgclark.Dashboard', `before_onUpdateOrInstall_v${pluginJson["plugin.version"]}`, true)

    // Log warnings if we don't have required files
    await checkForRequiredSharedFiles(pluginJson)

    // Make sure we have the np.Shared plugin which has the core react code and some basic CSS
    await DataStore.installOrUpdatePluginsByID(['np.Shared'], false, false, true) // you must have np.Shared code in order to open up a React Window
    // logDebug(pluginJson, `onUpdateOrInstall: installOrUpdatePluginsByID ['np.Shared'] completed`)

    // parseSettings returns undefined on bad/missing JSON - never assign into undefined
    const initialDashboardSettings = parseSettings(initialSettings.dashboardSettings) ?? {}
    // const defaults = getDashboardSettingsDefaultsWithSectionsSetToFalse()
    // const migratedDashboardSettings = { ...defaults, ...renameKeys(initialDashboardSettings, keysToChange) }

    // Note: Workaround for number types getting changed to strings at some point in our Settings system.  FIXME: but lower priority for now.
    // Do not use `value || fallback`: 0 is valid (look-back 0 = all overdue, idle refresh 0 = off, heading level 0 = existing heading only).
    initialDashboardSettings.newTaskSectionHeadingLevel = coerceStoredIntSetting(
      initialDashboardSettings.newTaskSectionHeadingLevel,
      numberSettingDefault('newTaskSectionHeadingLevel', 2),
    )
    initialDashboardSettings.maxItemsToShowInSection = coerceStoredIntSetting(
      initialDashboardSettings.maxItemsToShowInSection,
      numberSettingDefault('maxItemsToShowInSection', 24),
    )
    initialDashboardSettings.lookBackDaysForOverdue = coerceStoredIntSetting(
      initialDashboardSettings.lookBackDaysForOverdue,
      numberSettingDefault('lookBackDaysForOverdue', 31),
    )
    initialDashboardSettings.autoUpdateAfterIdleTime = coerceStoredIntSetting(
      initialDashboardSettings.autoUpdateAfterIdleTime,
      numberSettingDefault('autoUpdateAfterIdleTime', 10),
    )
    initialDashboardSettings.showDueDatesWithinDays = coerceStoredIntSetting(
      initialDashboardSettings.showDueDatesWithinDays,
      numberSettingDefault('showDueDatesWithinDays', 5),
    )

    clo(initialDashboardSettings, `onUpdateOrInstall - initialDashboardSettings:`)

    // Reminders settings migration (v2.4.0.b59):
    // - Restore showRemindersSection as Filter master "Show Reminders"
    // - Keep showCurrentReminders (hidden, forced ON for now)
    // - Keep showUndatedOverdueReminders (now in Settings; default ON if missing)
    // - Add hideTimedRemindersUntilDue (default ON if missing)
    let settingsNeedSave = false
    if (initialDashboardSettings.showRemindersSection === undefined) {
      initialDashboardSettings.showRemindersSection = true
      settingsNeedSave = true
    }
    initialDashboardSettings.showCurrentReminders = true
    if (initialDashboardSettings.showUndatedOverdueReminders === undefined) {
      initialDashboardSettings.showUndatedOverdueReminders = true
      settingsNeedSave = true
    }
    if (initialDashboardSettings.hideTimedRemindersUntilDue === undefined) {
      initialDashboardSettings.hideTimedRemindersUntilDue = true
      settingsNeedSave = true
    }
    settingsNeedSave = true
    logInfo(`onUpdateOrInstall`, `- reminders settings: showRemindersSection=${String(initialDashboardSettings.showRemindersSection)}, showCurrentReminders=true, showUndatedOverdueReminders=${String(initialDashboardSettings.showUndatedOverdueReminders)}, hideTimedRemindersUntilDue=${String(initialDashboardSettings.hideTimedRemindersUntilDue)}`)

    const perspectiveDefsRaw = initialSettings?.perspectiveSettings
    const perspectiveDefs = Array.isArray(perspectiveDefsRaw)
      ? perspectiveDefsRaw
      : (parseSettings(perspectiveDefsRaw) ?? [])
    const newPerspectiveDefs = perspectiveDefs.map((p) => {
      if (!p || typeof p !== 'object') return p
      const perspectiveDashboardSettings =
        (typeof p.dashboardSettings === 'string' ? parseSettings(p.dashboardSettings) : p.dashboardSettings) ?? {}
      const nextPerspectiveSettings = {
        ...perspectiveDashboardSettings,
        showCurrentReminders: true,
        showRemindersSection: perspectiveDashboardSettings.showRemindersSection !== undefined ? perspectiveDashboardSettings.showRemindersSection : true,
        showUndatedOverdueReminders:
          perspectiveDashboardSettings.showUndatedOverdueReminders !== undefined ? perspectiveDashboardSettings.showUndatedOverdueReminders : true,
        hideTimedRemindersUntilDue:
          perspectiveDashboardSettings.hideTimedRemindersUntilDue !== undefined ? perspectiveDashboardSettings.hideTimedRemindersUntilDue : true,
      }
      settingsNeedSave = true
      logInfo(`onUpdateOrInstall`, `- migrated reminders settings on perspective '${String(p.name)}'`)
      return {
        ...p,
        dashboardSettings: nextPerspectiveSettings,
      }
    })

    if (settingsNeedSave) {
      await saveDashboardPluginSettings({
        ...initialSettings,
        dashboardSettings: initialDashboardSettings,
        perspectiveSettings: newPerspectiveDefs,
      })
      logInfo(`onUpdateOrInstall`, `- saved settings after reminders toggle migration`)
    }

    // Rebuild wantedTagMentionsList.json from every saved perspective and the live settings (fixes stale file after upgrade).
    if (Array.isArray(newPerspectiveDefs) && newPerspectiveDefs.length > 0) {
      updateTagMentionCacheDefinitionsFromAllPerspectives(newPerspectiveDefs, initialDashboardSettings)
      writePerspectiveScopeUnionFromDefs(newPerspectiveDefs)
    }

    // Now get the tagMentionCache up to date, by forcing a rebuild.
    // Note: DBW thinks that if we don't await this, NotePlan will kill the thread, and stop this from finishing.
    await generateTagMentionCache('After plugin install or update', true)
  } catch (err) {
    logError(pluginJson, `onUpdateOrInstall() error: ${err.message}`)
  }
}
