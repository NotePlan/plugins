// @flow
//--------------------------------------------------------------
// What's New section: show release notes until this version of them is dismissed.
// Last updated 2026-12-24 for v2.8.1 by @jgclark with Claude
//--------------------------------------------------------------

import pluginJson from '../plugin.json'
import { WEBVIEW_WINDOW_ID } from './constants'
import { loadDashboardPluginSettings, saveDashboardPluginSettings } from './dashboardPluginSettings'
import { mergeSections, setPluginData } from './dashboardHelpers'
import type { TSection } from './types'
import { logDebug, logError, logInfo, logWarn } from '@helpers/dev'
import { getGlobalSharedData } from '@helpers/HTMLView'
import { renderMarkdownContentToHTML } from '@helpers/markdownContentToHTML'
import { isHTMLWindowOpen } from '@helpers/NPWindows'

const WHATS_NEW_SECTION_CODE = 'WHATSNEW'

/**
 * Whether plugin.json asks for What's New on this release.
 * @returns {boolean}
 */
export function isWhatsNewFlagSet(): boolean {
  return pluginJson['plugin.showWhatsNew'] === true
}

/**
 * Current plugin version string from plugin.json.
 * @returns {string}
 */
export function getPluginVersionString(): string {
  return String(pluginJson['plugin.version'] ?? '')
}

/**
 * The version that the What's New notes were written for. Bug-fix releases leave this alone, so the notes
 * stay hidden for people who have dismissed them, but still show for people upgrading from before that version.
 * @returns {string} `plugin.whatsNewVersion` from plugin.json, or the plugin's version if that is missing
 */
export function getWhatsNewVersionString(): string {
  return String(pluginJson['plugin.whatsNewVersion'] || getPluginVersionString())
}

/**
 * Show What's New when the flag is set and this version of the notes has not been dismissed.
 * @param {?string} lastDismissedVersion - from top-level plugin settings
 * @returns {boolean}
 */
export function shouldShowWhatsNew(lastDismissedVersion: ?string): boolean {
  if (!isWhatsNewFlagSet()) return false
  const version = getWhatsNewVersionString()
  if (!version) return false
  return lastDismissedVersion !== version
}

/**
 * Read lastDismissedWhatsNewVersion from top-level plugin settings.
 * @returns {Promise<?string>}
 */
export async function getLastDismissedWhatsNewVersion(): Promise<?string> {
  const settings = (await loadDashboardPluginSettings()) || DataStore.settings || {}
  const value = settings.lastDismissedWhatsNewVersion
  return typeof value === 'string' && value !== '' ? value : null
}

/**
 * Persist dismiss for the current version of the What's New notes.
 * @returns {Promise<boolean>}
 */
export async function dismissWhatsNewForCurrentVersion(): Promise<boolean> {
  try {
    const version = getWhatsNewVersionString()
    const settings = (await loadDashboardPluginSettings()) || DataStore.settings || {}
    // Don't trigger NotePlan's onSettingsUpdated hook: that would start a second plugin invocation
    // while this WebView command is still awaiting (the hook does nothing for Dashboard anyway).
    const saved = await saveDashboardPluginSettings(
      {
        ...settings,
        lastDismissedWhatsNewVersion: version,
      },
      false,
    )
    if (!saved) {
      logError('whatsNew', `dismissWhatsNewForCurrentVersion: saveDashboardPluginSettings failed for v${version}`)
      return false
    }
    logInfo('whatsNew', `Dismissed What's New for v${version} (hidden until plugin.whatsNewVersion changes)`)
    return true
  } catch (error) {
    logError('whatsNew', `dismissWhatsNewForCurrentVersion: ${error.message}`)
    return false
  }
}

/**
 * Clear dismiss so What's New can show again (test / "Show What's New" command).
 * @returns {Promise<boolean>}
 */
export async function clearWhatsNewDismiss(): Promise<boolean> {
  try {
    const settings = (await loadDashboardPluginSettings()) || DataStore.settings || {}
    if (settings.lastDismissedWhatsNewVersion == null || settings.lastDismissedWhatsNewVersion === '') {
      return true
    }
    const next = { ...settings }
    delete next.lastDismissedWhatsNewVersion
    const saved = await saveDashboardPluginSettings(next)
    if (!saved) {
      logError('whatsNew', 'clearWhatsNewDismiss: saveDashboardPluginSettings failed')
      return false
    }
    logInfo('whatsNew', 'Cleared lastDismissedWhatsNewVersion')
    return true
  } catch (error) {
    logError('whatsNew', `clearWhatsNewDismiss: ${error.message}`)
    return false
  }
}

/**
 * Load whatsNew.md from the installed plugin folder (copied from requiredFiles).
 * @returns {?string}
 */
// export function loadWhatsNewMarkdown(): ?string {
//   const pluginId = pluginJson['plugin.id']
//   const whatsNewMarkdown = pluginJson['plugin.whatsNewMarkdown'] ?? ''
//   const path = `../${pluginId}/${WHATS_NEW_MD_FILENAME}`
//   try {
//     if (!DataStore.fileExists(path)) {
//       logWarn('whatsNew', `Missing ${path}`)
//       return null
//     }
//     const data = DataStore.loadData(path, true)
//     if (data == null || String(data).trim() === '') {
//       logWarn('whatsNew', `${path} is empty`)
//       return null
//     }
//     return String(data)
//   } catch (error) {
//     logError('whatsNew', `loadWhatsNewMarkdown: ${error.message}`)
//     return null
//   }
// }

/**
 * Build the What's New section body (no visibility gate).
 * @returns {Promise<?TSection>}
 */
async function buildWhatsNewSection(): Promise<?TSection> {
  const version = getWhatsNewVersionString()
  const pluginName = String(pluginJson['plugin.name'] ?? 'Dashboard')
  const README_GITHUB_URL = pluginJson['plugin.url'] ?? ''
  const RELEASE_NOTES_GITHUB_URL = pluginJson['plugin.changelog'] ?? ''
  // Body comes from plugin.json `plugin.whatsNewMarkdown` (not a separate file).
  let markdown = String(pluginJson['plugin.whatsNewMarkdown'] ?? '').trim()
  if (markdown === '') {
    logWarn('whatsNew', `plugin.whatsNewMarkdown missing/empty; using fallback for v${version}`)
    markdown = `### What's New in Dashboard v${version}\n\nRelease notes were missing from plugin.json.\n`
  } else {
    logDebug('whatsNew', `Using plugin.whatsNewMarkdown (${String(markdown.length)} chars) for v${version}`)
  }

  const footer = `${pluginName} plugin [full documentation](${README_GITHUB_URL}) and [release notes](${RELEASE_NOTES_GITHUB_URL}).`
  const { html, includesMermaid } = await renderMarkdownContentToHTML(markdown, null, {
    pluginId: pluginJson['plugin.id'],
    appendFooterMarkdown: footer,
    mermaid: true,
    smartTypography: true,
  })

  const section: TSection = {
    ID: WHATS_NEW_SECTION_CODE,
    name: "What's New?",
    showSettingName: '',
    sectionCode: WHATS_NEW_SECTION_CODE,
    description: '',
    FAIconClass: 'fa-regular fa-fw fa-newspaper',
    sectionTitleColorPart: 'DefaultSectionColor',
    showColoredBackground: true,
    sectionItems: [
      {
        ID: `${WHATS_NEW_SECTION_CODE}-body`,
        sectionCode: WHATS_NEW_SECTION_CODE,
        itemType: 'richMarkdown',
        html,
        includesMermaid,
      },
    ],
    actionButtons: [
      {
        actionName: 'dismissWhatsNew',
        actionPluginID: pluginJson['plugin.id'],
        tooltip: 'Dismiss this What\'s New section for this release',
        display: `Dismiss for v${version}`,
        actionParam: '',
        postActionRefresh: [],
      },
    ],
    isReferenced: false,
    generatedDate: new Date(),
  }
  logDebug('whatsNew', `Built What's New section for v${version} (mermaid=${String(includesMermaid)})`)
  return section
}

/**
 * Build the What's New section when it should be shown (or when force is true).
 * @param {{ force?: boolean }} options
 * @returns {Promise<?TSection>}
 */
export async function getWhatsNewSectionData(options: { force?: boolean } = {}): Promise<?TSection> {
  try {
    if (!options.force) {
      const lastDismissed = await getLastDismissedWhatsNewVersion()
      if (!shouldShowWhatsNew(lastDismissed)) {
        logDebug('whatsNew', `Not showing What's New (flag=${String(isWhatsNewFlagSet())}, dismissed=${String(lastDismissed)})`)
        return null
      }
    }
    return await buildWhatsNewSection()
  } catch (error) {
    logError('whatsNew', `getWhatsNewSectionData: ${error.message}`)
    return null
  }
}

/**
 * Hidden command: clear dismiss and show the What's New section (for testing).
 * Opens Dashboard if needed, then injects/replaces the WHATSNEW section.
 * @returns {Promise<void>}
 */
export async function showWhatsNew(): Promise<void> {
  try {
    logInfo('whatsNew', 'showWhatsNew command starting')
    const cleared = await clearWhatsNewDismiss()
    if (!cleared) {
      logError('whatsNew', 'showWhatsNew: could not clear dismiss setting')
      return
    }

    const section = await getWhatsNewSectionData({ force: true })
    if (!section) {
      logError('whatsNew', 'showWhatsNew: failed to build section')
      return
    }

    if (!isHTMLWindowOpen(WEBVIEW_WINDOW_ID)) {
      // Avoid importing reactMain (circular). Open Dashboard; generation will include What's New after clear.
      logInfo('whatsNew', 'Dashboard not open; invoking showDashboardReact')
      await DataStore.invokePluginCommandByName('showDashboardReact', pluginJson['plugin.id'], ['full'])
      return
    }

    const reactWindowData = await getGlobalSharedData(WEBVIEW_WINDOW_ID)
    const existingSections = reactWindowData?.pluginData?.sections ?? []
    const withoutWhatsNew = existingSections.filter((s) => s.sectionCode !== WHATS_NEW_SECTION_CODE)
    const mergedSections = mergeSections(withoutWhatsNew, [section])
    await setPluginData({ sections: mergedSections }, 'Show What\'s New command injected WHATSNEW')
    logInfo('whatsNew', 'Injected WHATSNEW section into open Dashboard')
  } catch (error) {
    logError('whatsNew', `showWhatsNew: ${error.message}`)
  }
}
