'use strict'

const fs = require('fs')
const path = require('path')
const { spawn, spawnSync } = require('child_process')

const PERFORM_ROLLUP_CANDIDATES = ['src/react/support/performRollup.node.js', 'src/support/performRollup.node.js']

/**
 * Locate the plugin's performRollup.node.js (React skeleton vs Forms/Favorites layout).
 * @param {string} pluginId
 * @param {string} projectRoot
 * @returns {string|null} absolute path, or null if not found
 */
function findPerformRollupPath(pluginId, projectRoot) {
  for (const relativePath of PERFORM_ROLLUP_CANDIDATES) {
    const fullPath = path.join(projectRoot, pluginId, relativePath)
    if (fs.existsSync(fullPath)) {
      return fullPath
    }
  }
  return null
}

/**
 * Parse argv after `build:react`: plugin id, flags for plugin:dev, optional --open, watch.
 * Defaults to `-nc` when no plugin:dev flags were supplied (same as the old build*.sh scripts).
 * @param {Array<string>} argv process.argv
 * @returns {{ pluginId: string, pluginDevArgs: Array<string>, openCommand: string|null, watch: boolean }}
 */
function parseBuildReactArgv(argv) {
  const args = argv.slice(2)
  const commandIndex = args.findIndex((arg) => arg === 'build:react')
  const afterCommand = commandIndex >= 0 ? args.slice(commandIndex + 1) : args

  let pluginId = ''
  const pluginDevArgs = []
  let openCommand = null
  let watch = false

  for (let i = 0; i < afterCommand.length; i++) {
    const arg = afterCommand[i]

    if (!pluginId && !arg.startsWith('-')) {
      pluginId = arg
      continue
    }

    if (arg === '--open') {
      openCommand = afterCommand[i + 1] || null
      i += 1
      continue
    }

    if (arg.startsWith('--open=')) {
      openCommand = arg.slice('--open='.length)
      continue
    }

    if (arg === '--watch' || arg === '-w' || /^-[a-z]*w[a-z]*$/i.test(arg)) {
      watch = true
    }

    pluginDevArgs.push(arg)
  }

  if (pluginDevArgs.length === 0) {
    pluginDevArgs.push('-nc')
  }

  return { pluginId, pluginDevArgs, openCommand, watch }
}

/**
 * @param {string} command
 * @param {Array<string>} args
 * @param {{ cwd?: string }} [options]
 * @returns {number} exit code
 */
function runSync(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd,
    stdio: 'inherit',
    shell: false,
  })
  if (result.error) {
    throw result.error
  }
  return typeof result.status === 'number' ? result.status : 1
}

/**
 * Run performRollup then plugin:dev (one-shot), or both in watch mode.
 * @param {{
 *   pluginId: string,
 *   projectRoot: string,
 *   performRollupPath: string,
 *   pluginDevArgs: Array<string>,
 *   watch: boolean,
 *   openCommand: string|null,
 *   cliEntryPath: string,
 * }} options
 * @returns {Promise<number>} exit code
 */
function runBuildReact(options) {
  const { pluginId, projectRoot, performRollupPath, pluginDevArgs, watch, openCommand, cliEntryPath } = options

  if (watch) {
    return runWatchMode({
      projectRoot,
      performRollupPath,
      pluginId,
      pluginDevArgs,
      cliEntryPath,
    })
  }

  const rollupStatus = runSync(process.execPath, [performRollupPath], { cwd: projectRoot })
  if (rollupStatus !== 0) {
    return rollupStatus
  }

  const pluginDevStatus = runSync(process.execPath, [cliEntryPath, 'plugin:dev', pluginId, ...pluginDevArgs], {
    cwd: projectRoot,
  })
  if (pluginDevStatus !== 0) {
    return pluginDevStatus
  }

  if (openCommand) {
    const url = `noteplan://x-callback-url/runPlugin?pluginID=${encodeURIComponent(pluginId)}&command=${encodeURIComponent(
      openCommand,
    )}`
    const openStatus = runSync('open', [url], { cwd: projectRoot })
    if (openStatus !== 0) {
      return openStatus
    }
  }

  return 0
}

/**
 * @param {{
 *   projectRoot: string,
 *   performRollupPath: string,
 *   pluginId: string,
 *   pluginDevArgs: Array<string>,
 *   cliEntryPath: string,
 * }} options
 * @returns {Promise<number>}
 */
function runWatchMode(options) {
  const { projectRoot, performRollupPath, pluginId, pluginDevArgs, cliEntryPath } = options

  return new Promise((resolve) => {
    const children = []
    let settling = false

    const shutDown = (code) => {
      if (settling) {
        return
      }
      settling = true
      for (const child of children) {
        if (!child.killed) {
          child.kill('SIGINT')
        }
      }
      resolve(typeof code === 'number' ? code : 1)
    }

    const rollupChild = spawn(process.execPath, [performRollupPath, '--watch'], {
      cwd: projectRoot,
      stdio: 'inherit',
    })
    children.push(rollupChild)

    const pluginDevChild = spawn(process.execPath, [cliEntryPath, 'plugin:dev', pluginId, ...pluginDevArgs], {
      cwd: projectRoot,
      stdio: 'inherit',
    })
    children.push(pluginDevChild)

    rollupChild.on('exit', (code, signal) => {
      if (signal === 'SIGINT' || signal === 'SIGTERM') {
        shutDown(0)
        return
      }
      shutDown(code)
    })

    pluginDevChild.on('exit', (code, signal) => {
      if (signal === 'SIGINT' || signal === 'SIGTERM') {
        shutDown(0)
        return
      }
      shutDown(code)
    })

    process.on('SIGINT', () => shutDown(0))
    process.on('SIGTERM', () => shutDown(0))
  })
}

module.exports = {
  findPerformRollupPath,
  parseBuildReactArgv,
  runBuildReact,
  PERFORM_ROLLUP_CANDIDATES,
}
