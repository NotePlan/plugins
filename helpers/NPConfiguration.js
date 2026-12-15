// @flow

/*----------------------------------------------------------------------------------------------------------------------------
 * Configuration Utilities
 * @author @codedungeon unless otherwise noted
 * Requires NotePlan 3.4 or greater (waiting for NotePlan.environment version method to perform proper validation)
 * --------------------------------------------------------------------------------------------------------------------------*/

import json5 from 'json5'
import moment from 'moment/min/moment-with-locales'
import { showMessage, showMessageYesNo } from './userInput'
import { castStringFromMixed } from '@helpers/dataManipulation'
import { logDebug, logWarn, logError, logInfo, logTimer, JSP, clo, copyObject, timer } from '@helpers/dev'
import { caseInsensitiveMatch } from '@helpers/search'
import { sortListBy } from '@helpers/sorting'
import { semverVersionToNumber } from '@helpers/utils'

/**
 * Returns ISO formatted date time
 * @author @codedungeon
 * @return {string} formatted date time
 */
export const dt = (): string => {
  const d = new Date()

  const pad = (value: number): string => {
    return value < 10 ? `0${value}` : value.toString()
  }

  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${d.toLocaleTimeString()}`
}

/**
 * initialize Plugin Settings
 * @author @codedungeon
 * @param {any} pluginJsonData - plugin.json data for which plugin is being migrated
 * @return {any} settings data
 */
export async function initConfiguration(pluginJsonData: any): Promise<any> {
  const migrateData = {}
  if (typeof pluginJsonData !== 'object') {
    await CommandBar.prompt('NotePlan Error', 'Invalid Plugin Settings')
    return migrateData
  }

  try {
    const pluginSettings = pluginJsonData.hasOwnProperty('plugin.settings') ? pluginJsonData['plugin.settings'] : []
    pluginSettings.forEach((setting) => {
      migrateData[setting.key] = setting.default
    })
  } catch (error) {
    CommandBar.prompt('NotePlan Error', `An error occurred ${error}`)
  }

  return migrateData
}

/**
 * Return the Default for a setting from plugin.json.
 * Only return empty string when default is null/undefined, so false and 0 are preserved.
 * @param {any} setting - single entry from plugin.settings
 * @returns {any}
 */
function getDefaultValueForNewSetting(setting: any): any {
  const d = setting?.default
  return d === undefined || d === null ? '' : d
}

/**
 * Add new top-level keys to setting.json's data in the event plugin.settings object has been updated in a Plugin's plugin.json file.
 * @author @codedungeon
 * @param {any} pluginJsonData - plugin.json data for which plugin is being migrated
 * @return {number} update result (1 settings updated, 0 no update necessary, -1 update failed or invalid pluginJsonData)
 */
export function updateSettingData(pluginJsonData: any): number {
  let updateResult = 0

  if (pluginJsonData == null || typeof pluginJsonData !== 'object' || Array.isArray(pluginJsonData)) {
    logWarn(
      'NPConfiguration/updateSettingData',
      'Invalid pluginJsonData: expected a non-null object (not an array). Skipping settings migration.',
    )
    return -1
  }

  const newSettings = {}
  const currentSettingData = DataStore.settings

  const pluginSettings = pluginJsonData.hasOwnProperty('plugin.settings') ? pluginJsonData['plugin.settings'] : []
  // clo(pluginSettings, `pluginSettings`)
  pluginSettings.forEach((setting, index) => {
    // Skip null/undefined or non-object entries silently (e.g. stray nulls in plugin.json)
    if (setting == null || typeof setting !== 'object' || Array.isArray(setting)) {
      return
    }
    const key: any = setting?.key
    const hasValidKey = key != null && key !== ''
    // For each setting with a key (i.e. ignoring headings) check if it is in the current settings, and if not, add it with the default value.
    if (hasValidKey) {
      if (!currentSettingData.hasOwnProperty(key)) {
        newSettings[key] = getDefaultValueForNewSetting(setting)
        logInfo('updateSettingData', `- Added new setting: ${key} = ${newSettings[key]}`)
        updateResult = 1 // we have made at least one update, change result code accordingly
      } else {
        newSettings[key] = currentSettingData[key]
      }
    } else {
      // Object without a valid key. Headings/separators legitimately have no key, so don't warn for those.
      const settingType = setting?.type
      // $FlowFixMe[invalid-compare]
      if (settingType !== 'heading' && settingType !== 'separator') {
        logWarn(
          'NPConfiguration/updateSettingData',
          `plugin.settings[${index}] has no valid key; skipping. plugin.id=${pluginJsonData['plugin.id'] ?? ''}`,
        )
      }
    }
  })

  // logDebug(`NPConfiguration/updateSettingData: Object.keys(DataStore): ${Object.keys(DataStore).join(',')}`)
  // logDebug('currentSettingData:', JSP(currentSettingData, 2))
  // logDebug('newSettings:', JSP(newSettings, 2))
  // logDebug('DataStore.settings:', JSP(DataStore.settings, 2))
  try {
    if (updateResult > 0 && DataStore && typeof DataStore.settings === 'object') {
      // WARNING: @jgclark at least once saw an 'undefined is not an object' error, which appeared to be for this line.
      // dbw added the following logging to try to track it down but it looks like, JS thinks that DataStore is not an object at times.
      // And yet, somehow the migration actually does work and migrates new settings. So, I'm not sure what's going on here.
      // We are going to leave this alone for the time being, but if you see this error again, please uncomment the following to keep hunting.
      // logDebug(
      //   `NPConfiguration/updateSettingData for ${pluginJsonData['plugin.id']} updateResult: ${updateResult}`,
      //   `typeof DataStore: ${typeof DataStore} isArray:${String(
      //     Array.isArray(DataStore),
      //   )} typeof DataStore.settings: ${typeof DataStore?.settings} typeof newSettings: ${typeof newSettings}`,
      // )
      logDebug(
        'NPConfiguration/updateSettingData',
        `About to update DataStore.settings to newSettings after an update. If you see a TypeError right after this, please ignore it. It's a known NP bug that doesn't seem to matter.`,
      )
      DataStore.settings = newSettings
    }
  } catch (error) {
    logError('updateSettingData', 
      'Plugin Settings Migration Failed. Was not able to automatically migrate your plugin settings to the new version. Please open the plugin settings, check them, and then save in order to update your settings.',
    )
    updateResult = -1
  }

  return updateResult
}

/**
 * Copy specific plugin settings from one (old) plugin to another (new) plugin
 * Typically called when the calling plugin is the new plugin
 * @param {string} oldPluginID
 * @param {string} newPluginID
 * @param {Array<string>} settingsList - an array of the names of the settings to copy
 */
export async function copySpecificSettings(oldPluginID: string, newPluginID: string, settingsList: Array<string>) {
  const oldPluginSettings = await getSettings(oldPluginID)
  const newPluginSettings = await getSettings(newPluginID)
  if (!oldPluginSettings) throw `copySpecificSettings: Could not load pluginJson for ${oldPluginID}`
  if (!newPluginSettings) throw `copySpecificSettings: Could not load pluginJson for ${newPluginID}`
  settingsList.forEach((settingName) => (oldPluginSettings.hasOwnProperty(settingName) ? (newPluginSettings[settingName] = oldPluginSettings[settingName]) : null)) // if the setting was set previously, copy it
  clo(newPluginSettings, `About to save revised settings after command migration to: ${newPluginID}`)
  await saveSettings(newPluginID, newPluginSettings, false)
}

/**
 * Get a specific setting from the given plugin's settings.json file.
 * @author @codedungeon
 * @param {string} pluginId
 * @param {string} key
 * @param {any} defaultValue
 * @returns {any} the value of the setting, or the defaultValue if the setting is not found
 */
export async function getSetting(pluginId: string, key: string, defaultValue?: any = ''): Promise<any | null> {
  const settings = await DataStore.loadJSON(`../${pluginId}/settings.json`)
  return typeof settings === 'object' && settings.hasOwnProperty(key) ? settings[key] : defaultValue
}

/**
 * Get all settings from the given plugin's settings.json file.
 * @author @codedungeon
 * @param {string} pluginId
 * @param {any} defaultValue
 * @returns {any} the settings object, or the defaultValue if the settings file is not found
 */
export async function getSettings(pluginId: string, defaultValue?: any = {}): any | null {
  const settings = await DataStore.loadJSON(`../${pluginId}/settings.json`)
  return typeof settings === 'object' ? settings : defaultValue
}

/**
 * Save given settings to the given plugin's settings.json file, which is stored in the Plugins/data/<plugin> folder.
 * @author @dwertheimer, updated by @jgclark
 * @param {string} pluginId
 * @param {any} value
 * @param {boolean?} triggerUpdateMechanism? (defaults to true)
 * @returns {boolean} success/failure
 */
export async function saveSettings(pluginId: string, value: any, triggerUpdateMechanism: boolean = true): Promise<boolean> {
  // logDebug('NPConfiguration/saveSettings', `starting to ${pluginId}/plugin.json with triggerUpdateMechanism? ${String(triggerUpdateMechanism)}`)
  if (triggerUpdateMechanism) {
    // save, and can't or don't want to turn off triggering onUpdateSettings
    return await DataStore.saveJSON(value, `../${pluginId}/settings.json`)
  } else {
    // save, but don't trigger onUpdateSettings
    // logDebug('NPConfiguration/saveSettings', `writing ${pluginId}/settings.json and asking to block trigger`)
    return await DataStore.saveJSON(value, `../${pluginId}/settings.json`, true)
  }
}

/**
 * Save given settings to the given plugin's plugin.json file, which is stored in the Plugins/<plugin> folder -- NOT in the data folder.
 * @author @dwertheimer, updated by @jgclark
 * @param {string?} pluginId
 * @param {any?} value
 * @param {boolean?} triggerUpdateMechanism
 * @returns {boolean} success/failure
 */
export async function savePluginJson(pluginId: string = '', value: any = {}, triggerUpdateMechanism: boolean = true): Promise<boolean> {
  // logDebug('NPConfiguration/savePluginJson', `starting for ${pluginId}/plugin.json triggerUpdateMechanism? ${String(triggerUpdateMechanism)}`)
  if (NotePlan.environment.buildVersion < 1045 || triggerUpdateMechanism) {
    // save, and can't or don't want to turn off triggering onUpdateSettings
    return await DataStore.saveJSON(value, `../../${pluginId}/plugin.json`)
  } else {
    // save, but don't trigger onUpdateSettings
    // logDebug('NPConfiguration/savePluginJson', `writing ${pluginId}/plugin.json and asking to block trigger`)
    return await DataStore.saveJSON(value, `../../${pluginId}/plugin.json`, true)
  }
}

/**
 * Get the plugin.json file from the given plugin's folder, which is stored in the Plugins/<plugin> folder -- NOT in the data folder.
 * @author @dwertheimer
 * @param {string} pluginId
 * @returns {any} the plugin.json object
 */
export async function getPluginJson(pluginId: string = ''): any {
  return await DataStore.loadJSON(`../../${pluginId}/plugin.json`)
}

/**
 * parseConfiguration
 * @author @codedungeon, adapted from @nmn
 * @param {string} block - contents of first codeblock as string (excludes ``` delimiters)
 * @return {mixed} structured version of this data, in the format specified by the first line of the codeblock
 */
export async function parseConfiguration(block: string): Promise<?{ [string]: ?mixed }> {
  try {
    if (block == null) {
      await CommandBar.prompt('NotePlan Error', 'No configuration block found in configuration file.')
      return {}
    }

    // eslint-disable-next-line no-unused-vars
    const [format, ...contentLines] = block.split('\n')
    const contents = contentLines.join('\n')

    const value: any = json5.parse(contents)
    return value
  } catch (error) {
    await CommandBar.prompt(
      'NotePlan Error',
      `Failed to parse your _configuration note, it seems to be malformed (e.g. a missing comma).\n\nPlease correct it, delete the plugin (click on the plugin name in the preferences to see the 'delete' button), and redownload it.\n\nError: ${error}`,
    )
  }
}

/**
 * Notify the user that a plugin was automatically updated. Typical usage:
 * @usage DataStore.installOrUpdatePluginsByID([pluginJson['plugin.id']], true, false, false).then((r) => pluginUpdated(pluginJson, r))
 * @author @dwertheimer
 * @param {{ code: number, message: string }} result
 */
export async function pluginUpdated(pluginJson: any, result: { code: number, message: string }, installSilently: boolean = false): Promise<void> {
  // result.codes = 0=no update, 1=updated, 2=installed, -1=error
  if (result.code >= 1) {
    const wasUpdated = result.code === 1
    logInfo(pluginJson, `Plugin was ${wasUpdated ? 'updated' : 'installed'}`)
    const newPluginJson = await getPluginJson(pluginJson['plugin.id'])
    logDebug(pluginJson, `pluginUpdated: newPluginJson:  ${newPluginJson['plugin.id']} ${newPluginJson['plugin.version']}`)
    // CommandBar.hide() // hide any open CommandBar before we open another prompt
    if (newPluginJson) {
      if (!installSilently) {
        const hasChangelog = newPluginJson['plugin.changelog']
        const hasUpdateMessage = newPluginJson['plugin.lastUpdateInfo']
        const updateMessage = hasUpdateMessage ? `Latest changes include:\n"${hasUpdateMessage}"\n\n` : ''
        const version = newPluginJson['plugin.version']
        const dialogMsg = `The '${newPluginJson['plugin.name']}' plugin ${
          wasUpdated ? 'was automatically updated to' : 'was installed.' // Plugin was installed
        } v${version}. ${updateMessage}Would you like to open the Plugin's ${wasUpdated && hasChangelog ? 'Change Log' : 'Documentation'} to see more details?`
        const openReadme = await showMessageYesNo(dialogMsg, ['Yes', 'No'], `Plugin ${wasUpdated ? 'Updated' : 'Installed'}`)
        if (openReadme === 'Yes') {
          const url = wasUpdated ? (hasChangelog ? newPluginJson['plugin.changelog'] : newPluginJson['plugin.url'] || '') : newPluginJson['plugin.url']
          NotePlan.openURL(url)
        }
        logDebug(pluginJson, `${dialogMsg.replace('\n', '')}: ${openReadme}; ${result.message || ''}`)
      }
      await checkForDependenciesAndCommandMigrations(newPluginJson)
    } else {
      logInfo(
        pluginJson,
        `Plugin was updated, but no new settings were loaded. ${result.code === 2 ? '(not necessary on new install) ' : ''}newPluginJson was:${JSP(newPluginJson)}`,
      )
    }
  } else if (result.code === -1) {
    logError(pluginJson, `Plugin update failed: ${result.message}`)
  }
}

/**
 * Get locale: from configIn.locale (if present), else get from NP environment (from 3.3.2), else default to 'en-US'.
 * `typeof NotePlan` is checked first so an undeclared NotePlan (as in Jest) falls back to en-US instead of throwing an error.
 * TODO: In time point to np.Shared config item
 * @author @jgclark
 * @param {Object} tempConfig
 * @returns {string}
 */
export function getLocale(configIn: Object): string {
  let envRegion = ''
  let envLanguage = ''
  if (typeof NotePlan !== 'undefined' && NotePlan != null && NotePlan.environment != null) {
    envRegion = NotePlan.environment.regionCode ?? ''
    envLanguage = NotePlan.environment.languageCode ?? ''
  }
  let tempLocale = castStringFromMixed(configIn, 'locale') ?? null
  tempLocale = tempLocale != null && tempLocale !== '' ? tempLocale : envRegion !== '' ? `${envLanguage}-${envRegion}` : 'en-US'
  return tempLocale
}

export type PluginObjectWithUpdateField = {
  ...PluginObject,
  updateIsAvailable: boolean,
  isInstalled: boolean,
  installedVersion: string,
  installLink?: string,
  documentation?: string,
  lastUpdateInfo?: string,
  author?: string,
}

/**
 * Find a plugin id and optionally minVersion from a list of plugins generated by DataStore.installedPlugins() etc.
 * @param {Array<any>} list - array of plugins
 * @param {string} pluginID - the ID of the plugin to find
 * @param {string?} minVersion - min version to find (optional)
 * @returns {any} the plugin object if the id is found and the minVersion matches (>= the minVersion)
 */
export const findPluginInList = (list: Array<any>, pluginID: string, minVersion?: string = '0.0.0'): any => {
  return list && Array.isArray(list)
    ? list.find((p) => {
        if (p.id === pluginID) {
          logDebug(
            `findPluginInList: ${p.id} ${p.version} (${semverVersionToNumber(p.version)}) >= ${minVersion} ${String(
              minVersion ? semverVersionToNumber(p.version) >= semverVersionToNumber(minVersion) : true,
            )}`,
          )
          return minVersion ? semverVersionToNumber(p.version) >= semverVersionToNumber(minVersion) : true
        }
        return false
      })
    : null
}

/**
 * Check if a plugin is installed with the minimum version.
 * @param {string} pluginID - the ID of the plugin
 * @param {string} minVersion - the minimum version of the plugin that is required
 * @returns {boolean} - true if the plugin is installed with the minimum version
 */
export function pluginIsInstalled(pluginID: string, minVersion?: string): boolean {
  const installedPlugins = DataStore.installedPlugins()
  return Boolean(findPluginInList(installedPlugins, pluginID, minVersion))
}

/**
 * Get list of all command names for a given plugin
 * @param {string} pluginID - the id of the plugin
 * @returns {Array<string>} - list of command names
 */
export function getPluginCommandNames(pluginID: string): Array<string> {
  const thisPluginObj = DataStore.installedPlugins().find((p) => p.id === pluginID)
  if (!thisPluginObj) {
    logWarn('getPluginCommandNames', `could not find installed plugin ${pluginID}`)
    return []
  }
  const thisPluginCommandObjs = thisPluginObj.commands
  return thisPluginCommandObjs.map((pco) => pco.name)
}

/**
 * Check if a plugin command is available for a given plugin.
 * If the command name is not found, or the plugin is not installed, return an empty string.
 * But be kind and check that the command name is the right capitalization by checking all install plugin command names for this plugin. Return the correctly capitalised version of the command name.
 * @param {string} commandName - the name of the command to check
 * @param {string} pluginID - the id of the plugin
 * @returns {string} - commandName if available, otherwise ''
 */
export function checkPluginCommandNameAvailable(commandName: string, pluginID: string): string {
  if (!pluginIsInstalled(pluginID)) return ''
  const commandNames = getPluginCommandNames(pluginID)
  for (const thisCN of commandNames) {
    if (caseInsensitiveMatch(commandName, thisCN)) {
      logDebug('checkPluginCommandNameAvailable', `Matched orig ${commandName} to ${thisCN} for plugin ${pluginID}`)
      return thisCN
    }
  }
  logWarn('checkPluginCommandNameAvailable', `Couldn't match orig ${commandName} to any installed commands for plugin ${pluginID}`)
  return ''
}

/**
 * Resolve a user-facing plugin title (display name), not the pluginID.
 * Prefers an explicit name/title on the dependency entry, then installed/online plugin.name, then id.
 * @param {string} pluginID
 * @param {{ name?: string, title?: string, ... } | null | void} depInfo - optional dependsOn / install entry (extra fields allowed)
 * @param {Array<any> | null} onlinePlugins - optional list from DataStore.listPlugins (avoids repeat fetches)
 * @returns {string}
 */
export function getPluginTitle(pluginID: string, depInfo: ?{ name?: string, title?: string, ... } = null, onlinePlugins: ?Array<any> = null): string {
  if (depInfo?.name) return depInfo.name
  if (depInfo?.title) return depInfo.title
  const installed = DataStore.installedPlugins().find((p) => p.id === pluginID)
  if (installed?.name) return installed.name
  if (onlinePlugins && Array.isArray(onlinePlugins)) {
    const online = onlinePlugins.find((p) => p.id === pluginID)
    if (online?.name) return online.name
  }
  return pluginID
}

/**
 * Format a dependency for user-facing messages: "Title" or "Title (>= minVersion)".
 * @param {string} title
 * @param {string} minVersion
 * @returns {string}
 */
function formatPluginTitleWithMinVersion(title: string, minVersion: string): string {
  return minVersion && minVersion !== '0.0.0' ? `${title} (>= ${minVersion})` : title
}

/**
 * Normalize plugin.dependsOn / offerToDownloadPlugin entries to { id, minVersion, name?, title? }.
 * @param {any} dep
 * @returns {{ id: string, minVersion: string, name?: string, title?: string } | null}
 */
function normalizePluginDep(dep: any): ?{ id: string, minVersion: string, name?: string, title?: string } {
  const depInfo = typeof dep === 'string' ? { id: dep, minVersion: '0.0.0' } : dep
  const id = depInfo?.id
  if (!id || typeof id !== 'string') return null
  return {
    id,
    minVersion: depInfo.minVersion || '0.0.0',
    name: depInfo.name,
    title: depInfo.title,
  }
}

/**
 * List dependsOn entries that are missing or below minVersion.
 * @param {Array<any>} pluginDependencies
 * @returns {Array<{ id: string, minVersion: string, name?: string, title?: string, reason: 'missing' | 'outdated' }>}
 */
function getMissingPluginDeps(pluginDependencies: Array<any>): Array<{ id: string, minVersion: string, name?: string, title?: string, reason: 'missing' | 'outdated' }> {
  const missing: Array<{ id: string, minVersion: string, name?: string, title?: string, reason: 'missing' | 'outdated' }> = []
  for (const dep of pluginDependencies) {
    const depInfo = normalizePluginDep(dep)
    if (!depInfo) continue
    if (pluginIsInstalled(depInfo.id, depInfo.minVersion)) continue
    const anyInstalled = DataStore.installedPlugins().find((p) => p.id === depInfo.id)
    missing.push({
      ...depInfo,
      reason: anyInstalled ? 'outdated' : 'missing',
    })
  }
  return missing
}

/**
 * Attempts to install a plugin if it's not already installed, and optionally shows a message to the user.
 * @param {any} pluginInfo - Information about the plugin to be installed.
 * @param {boolean} showMessageToUser - Whether to show a message to the user. Defaults to false.
 * @param {string} [messageToShowUser] - Optional message to show to the user if showMessageToUser is true.
 * @returns {Promise<any>} - returns either the pluginInstalled object
 */
async function installPlugin(pluginInfo: any): Promise<PluginObject | void> {
  if (!pluginInfo || !pluginInfo.id) {
    return
  }
  const { id, minVersion, preInstallMessage } = pluginInfo
  logDebug(`installPlugin: Start install process for: ${id}`)
  const isInstalled = pluginIsInstalled(id, minVersion)
  if (isInstalled) {
    logDebug(`installPlugin() ran but ${id} >= ${minVersion || '0.0.0'} was installed, so no need to do anything.`)
    return
  }

  const githubReleasedPlugins = await DataStore.listPlugins(false, true, false) // Released plugins .isOnline is true for all of them
  const newPlugin = await findPluginInList(githubReleasedPlugins, id, minVersion) // minversion can be null/undefined - means just look for any version installed
  if (!newPlugin) {
    const title = getPluginTitle(id, pluginInfo, githubReleasedPlugins)
    logError(`installPlugin() could not find plugin on github: ${id} (${title}) >= ${minVersion}`)
    await showMessage(`Could not find ${title} plugin >= v${minVersion} to download.`, 'OK', 'Plugin/Dependency Not Found')
    return
  }
  logDebug(`installPlugin(): ${id}, found version: ${newPlugin?.version} (>= ${minVersion}). Will install it now.`)
  if (preInstallMessage) {
    const res = await showMessageYesNo(preInstallMessage, ['Download', 'Cancel'], 'Download New Plugin')
    if (res !== 'Download') {
      logDebug(`installPlugin() cancelled by user for: ${id}`)
      return
    }
  }

  const installed = await DataStore.installPlugin(newPlugin, false)
  if (installed) logDebug(`installPlugin() after plugin download/install/settingsUpdate for: ${installed.id} / ${installed.name} / ${installed.version}`)
  return installed
}

/**
 * Install multiple plugins (either for dependencies or command migrations)
 * Copy settings from old plugin to new one if settingsToCopy field is set in plugin.json of the plugin kicking off the misgration
 * @param {Array<any>} pluginsToInstall - list of plugins to install, minimally, each with an id, e.g. {id}
 * @param {string|null} messageToShowUser
 * @param {any} migrateCommandsFrom - the pluginjson of the original plugin which is asking for other plugins to be installed
 */
export async function installPlugins(pluginsToInstall: Array<any>, migrateCommandsFrom: Object = null): Promise<void> {
  for (let i = 0; i < pluginsToInstall.length; i++) {
    const pluginToInstall = typeof pluginsToInstall[i] === 'string' ? { id: pluginsToInstall[i] } : pluginsToInstall[i]
    const pluginInstalledInfo = await installPlugin(pluginToInstall)
    if (pluginInstalledInfo) {
      const settingsToCopy = pluginToInstall.settingsToCopy // was migrateCommandsFrom?.settingsToCopy previously
      if (settingsToCopy) {
        logDebug(
          migrateCommandsFrom,
          `installPlugins() copying settings from old (${migrateCommandsFrom['plugin.id']}) to new (${pluginInstalledInfo.id}), ${settingsToCopy.length} settings.`,
        )
        if (settingsToCopy?.length) await copySpecificSettings(migrateCommandsFrom['plugin.id'], pluginInstalledInfo.id, settingsToCopy)
      }
      if (pluginToInstall.preInstallMessage) {
        // show an "installed" message if there was a preInstallMessage (otherwise it's a silent install)
        await pluginUpdated({ 'plugin.id': pluginInstalledInfo?.id, 'plugin.version': pluginInstalledInfo?.version }, { code: 2, message: 'Installed' })
      }
    }
  }
}

/**
 * Migrates commands if necessary, iterating over plugins with an index and handling optional user messages.
 * @param {any} pluginJson - JSON object containing the plugin's information, potentially with multiple plugins to migrate.
 * @returns {Promise<void>
 */
export async function migrateCommandsIfNecessary(pluginJson: any): Promise<void> {
  if (!pluginJson['offerToDownloadPlugin']) return
  const start = new Date()
  const pluginsToMigrate = Array.isArray(pluginJson['offerToDownloadPlugin']) ? pluginJson['offerToDownloadPlugin'] : [pluginJson['offerToDownloadPlugin']]
  if (pluginsToMigrate.length) {
    logInfo(pluginJson, `migrateCommandsIfNecessary: found ${pluginsToMigrate.length} plugins to check to migrate [${JSON.stringify(pluginsToMigrate)}] ...`)
    await installPlugins(pluginsToMigrate, pluginJson)
  }
  logDebug(pluginJson, `migrateCommandsIfNecessary() took ${timer(start)}`)
}

/**
 * Install / verify plugins listed in pluginJson['plugin.dependsOn'].
 * If any are missing or below minVersion:
 * 1) tell the user (using plugin titles, not pluginIDs)
 * 2) automatically try install/update via DataStore.installOrUpdatePluginsByID (progress UI, no success/fail prompts)
 * 3) only if still missing after that, ask the user to install/update manually
 * Call from an async command entry point (e.g. showDashboardReact), not from sync init():
 * init cannot await this work or abort the command that follows.
 * @param {any} pluginJson - calling plugin's plugin.json (must include plugin.dependsOn entries as { id, minVersion?, name?/title? })
 * @returns {Promise<boolean>} true if all dependsOn plugins are installed at the required version (or there are none)
 */
export async function installDependsOnPlugins(pluginJson: any): Promise<boolean> {
  if (!pluginJson['plugin.dependsOn']) return true
  const startTime = new Date()
  const pluginDependencies = Array.isArray(pluginJson['plugin.dependsOn']) ? pluginJson['plugin.dependsOn'] : [pluginJson['plugin.dependsOn']]
  if (!pluginDependencies.length) return true

  const pluginName = pluginJson['plugin.name'] || pluginJson['plugin.id'] || 'This plugin'
  logInfo(pluginJson, `installDependsOnPlugins: Checking ${pluginDependencies.length} plugins are installed [${JSON.stringify(pluginDependencies)}] ...`)

  const missingBefore = getMissingPluginDeps(pluginDependencies)
  if (!missingBefore.length) {
    logTimer(pluginJson, startTime, `installDependsOnPlugins() - all present`)
    return true
  }

  // Resolve titles (prefer dependsOn name/title, then installed/online .name)
  let onlinePlugins: ?Array<any> = null
  try {
    onlinePlugins = await DataStore.listPlugins(false, true, false)
  } catch (error) {
    logWarn(pluginJson, `installDependsOnPlugins: listPlugins failed while resolving titles: ${JSP(error)}`)
  }

  const missingLabels = missingBefore.map((m) => formatPluginTitleWithMinVersion(getPluginTitle(m.id, m, onlinePlugins), m.minVersion))
  const needsUpdate = missingBefore.some((m) => m.reason === 'outdated')
  const needsInstall = missingBefore.some((m) => m.reason === 'missing')
  const autoVerb = needsInstall && needsUpdate ? 'install or update' : needsUpdate ? 'update' : 'install'

  logInfo(pluginJson, `installDependsOnPlugins: missing/outdated: ${missingBefore.map((m) => `${m.id} (${m.reason})`).join(', ')}. Will auto-${autoVerb}.`)
  await showMessage(
    `${pluginName} requires the following plugin(s):\n${missingLabels.map((label) => `- ${label}`).join('\n')}\n\nI'll try to ${autoVerb} ${missingLabels.length === 1 ? 'it' : 'them'} automatically.`,
    'OK',
    pluginName,
  )

  // Background-style install/update: progress prompt only; we handle messaging ourselves
  const idsToInstall = missingBefore.map((m) => m.id)
  try {
    const result = await DataStore.installOrUpdatePluginsByID(idsToInstall, false, true, false)
    logInfo(pluginJson, `installDependsOnPlugins: installOrUpdatePluginsByID result code=${result?.code} message=${result?.message || ''}`)
  } catch (error) {
    logError(pluginJson, `installDependsOnPlugins: installOrUpdatePluginsByID threw: ${JSP(error)}`)
  }

  const stillMissing = getMissingPluginDeps(pluginDependencies)
  logTimer(pluginJson, startTime, `installDependsOnPlugins()`)

  if (stillMissing.length) {
    const stillLabels = stillMissing.map((m) => formatPluginTitleWithMinVersion(getPluginTitle(m.id, m, onlinePlugins), m.minVersion))
    logError(pluginJson, `Required plugin(s) still missing after install attempt: ${stillMissing.map((m) => m.id).join(', ')}. Stopping.`)
    await showMessage(
      `Sorry, ${pluginName} still needs the following plugin(s):\n${stillLabels.map((label) => `- ${label}`).join('\n')}\n\nPlease install or update them from Plugin Preferences, then try again.`,
      'OK',
      pluginName,
    )
    return false
  }
  return true
}

/**
 * checkForDependenciesAndCommandMigrations
 * @param {any} pluginJson
 */
export async function checkForDependenciesAndCommandMigrations(pluginJson: any): Promise<void> {
  const start = new Date()
  await installDependsOnPlugins(pluginJson)
  await migrateCommandsIfNecessary(pluginJson)
  logDebug(pluginJson, `checkForDependenciesAndCommandMigrations() took ${timer(start)}`)
}

//FIXME: I AM HERE -- need to go through the flow of original function to make sure it still prompts user correctly etc
// Also add the message to the object optionally and confirm on succcess/fail

/**
 * Get a list of plugins to ouput, either (depending on user choice):
 * 1) installed plugins only
 * 2) all latest plugins, local or online/released on github
 * @param {string} showInstalledOnly - show only installed plugins
 * @returns
 */
export async function getPluginList(showInstalledOnly: boolean = false, installedPlugins: Array<any> = DataStore.installedPlugins()): Promise<Array<PluginObjectWithUpdateField>> {
  try {
    // clo(installedPlugins, ` generatePluginCommandList installedPlugins`)
    // .listPlugins(showLoading, showHidden, skipMatchingLocalPlugins)
    logDebug(`getPluginList  calling: DataStore.listPlugins`)
    const githubReleasedPlugins = await DataStore.listPlugins(false, false, true) //released plugins .isOnline is true for all of them
    logDebug(`getPluginList  back from: DataStore.listPlugins`)

    // githubReleasedPlugins.forEach((p) => logDebug(`generatePluginCommandList githubPlugins`, `${p.id}`))
    // const localOnlyPlugins = installedPlugins.filter((p) => !githubReleasedPlugins.find((q) => q.id === p.id))
    // localOnlyPlugins.forEach((p) => logDebug(`generatePluginCommandList localOnlyPlugins`, `${p.id}`))
    const allLocalAndReleasedPlugins = [...installedPlugins, ...githubReleasedPlugins]
    let allLatestPlugins = allLocalAndReleasedPlugins.reduce((acc: Array<any>, p: any) => {
      const pluginsWithThisID = allLocalAndReleasedPlugins.filter((f) => f.id === p.id)
      if (pluginsWithThisID.length > 1) clo(pluginsWithThisID, `generatePluginCommandList pluginsWithThisID.length dupes ${p.id}: ${pluginsWithThisID.length}`)
      let latest = pluginsWithThisID[0]
      if (pluginsWithThisID.length > 1) {
        logDebug(
          `${p.id}: howMany:${pluginsWithThisID.length} onlineVersion (${pluginsWithThisID[1].version}):${semverVersionToNumber(
            pluginsWithThisID[1].version,
          )} <> installed version (${latest.version}): ${semverVersionToNumber(latest.version)}`,
        )
        if (semverVersionToNumber(pluginsWithThisID[1].version) > semverVersionToNumber(latest.version)) {
          latest = pluginsWithThisID[1] //assumes at most we have 2 versions (local and online) - could do a filter here if necessary
        }
      }
      if (!acc.find((f) => f.id === latest.id)) {
        acc.push(latest)
      }
      return acc
    }, [])
    allLatestPlugins = sortListBy(allLatestPlugins, 'name')
    // allLatestPlugins.forEach((p) => logDebug(`generatePluginCommandList allLatestPlugins`, `${p.name} (${p.id})`))
    const plugins = showInstalledOnly ? installedPlugins : allLatestPlugins
    // logDebug(
    //   `generatePluginCommandList`,
    //   `installedPlugins ${installedPlugins.length} githubPlugins ${githubReleasedPlugins.length} allLocalAndReleasedPlugins ${allLocalAndReleasedPlugins.length}`,
    // )
    // clo(installedPlugins[0], 'generatePluginCommandList installedPlugins')
    // clo(allPlugins[0], 'generatePluginCommandList allPlugins')
    const pluginListWithUpdateField = plugins.map((plugin) => {
      const pluginWithUpdateField: PluginObjectWithUpdateField = {
        ...copyObject(plugin),
        updateIsAvailable: plugin.isOnline,
        isInstalled: !plugin.isOnline,
        installedVersion: plugin.isOnline ? 'N/A' : plugin.version,
      }
      return pluginWithUpdateField
    })
    return pluginListWithUpdateField
  } catch (error) {
    logError(`getPluginList: caught error: ${JSP(error)}`)
    return []
  }
}

/**
 * Get a setting value from another plugin, or use a default.
 * Written because it's surprisingly easy to get this wrong, and land up querying the calling plugin.
 * @author @jgclark
 * @param {string} pluginID
 * @param {string} settingName
 * @param {any} defaultValue
 * @returns {Promise<any>}
 */
// eslint-disable-next-line no-unused-vars
export async function getSettingFromAnotherPlugin(pluginID: string, settingName: string, defaultValue: any): Promise<any> {
  try {
    const otherConfig: any = await DataStore.loadJSON(`../${pluginID}/settings.json`)
    const thisSetting = otherConfig?.[settingName] ?? defaultValue
    logDebug('getSettingFromAnotherPlugin', `${pluginID}.${settingName} -> type:${typeof thisSetting}: ${thisSetting}`)
    return thisSetting
  } catch (error) {
    logError('getSettingFromAnotherPlugin', `getSettingFromAnotherPlugin: caught error: ${JSP(error)}`)
  }
}

/**
 * Backup the settings.json file for 'pluginID' to a dated version in the plugin data folder.
 * Note: this fails if the file is not valid JSON, unfortunately. @jgclark can't find a way around this.
 * @author @jgclark
 * @param {string} pluginID
 * @param {string} reason
 * @param {boolean?} suppressMessage - (optional; default is true) If true, skip the showMessage call. Pass false for a manual backup command so the user sees the confirmation.
 * @returns {boolean} true if successful, false if not
 */
export async function backupSettings(pluginID: string, reason: string = 'backup', suppressMessage: boolean = true): Promise<boolean> {
  try {
    const pluginSettings = await DataStore.loadJSON(`../${pluginID}/settings.json`)
    const backupFilename = `settings_${reason}_${moment().format('YYYYMMDDHHmmss')}.json`
    const backupPath = `../${pluginID}/${backupFilename}`
    const res = await DataStore.saveJSON(pluginSettings, backupPath)
    if (!res) {
      throw new Error(`Error saving backup to ${backupPath}`)
    }
    if (!suppressMessage) {
      await showMessage(`Backup of ${pluginID} settings saved to ${backupPath}`, 'OK', `${pluginID} Settings Backup`)
    }
    logInfo('backupSettings', `Backup of ${pluginID} settings saved to ${backupPath}`)
    return res
  } catch (error) {
    if (!suppressMessage) {
      await showMessage(`Error trying to Backup ${pluginID} settings. Please see Plugin Console log for details.`, 'OK', `${pluginID} Settings Backup`)
    }
    logError('backupSettings', `Error: ${error.message}`)
    return false
  }
}
