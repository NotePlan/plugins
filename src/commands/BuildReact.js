/* eslint-disable */
const { colors, print } = require('@codedungeon/gunner')
const path = require('path')
const tildify = require('tildify')
const pluginUtils = require('./support/plugin-utils')
const { findPerformRollupPath, parseBuildReactArgv, runBuildReact } = require('./support/build-react')

module.exports = {
  name: 'build:react',
  description: 'Build React bundles (performRollup) then plugin:dev; optional --open <command>',

  disabled: false,
  hidden: false,
  usage: `build:react ${colors.magenta('<plugin>')} ${colors.cyan('[--open <command>]')} ${colors.blue('[options]')}`,
  examples: [
    `build:react ${colors.magenta('jgclark.Dashboard')} ${colors.gray('(performRollup + plugin:dev -nc)')}`,
    `build:react ${colors.magenta('jgclark.Dashboard')} ${colors.cyan('-nc --open showDashboard')}`,
    `build:react ${colors.magenta('jgclark.Dashboard')} ${colors.cyan('-wcn')} ${colors.gray('(watch React + plugin:dev)')}`,
    `build:react ${colors.magenta('np.Shared')} ${colors.cyan('-nc')}`,
  ],
  usePrompts: false,
  arguments: {
    plugin: {
      type: 'string',
      aliases: ['p'],
      description: 'Plugin id (folder name)',
      required: true,
    },
  },
  flags: {
    open: {
      type: 'string',
      help: '<command>',
      description: `After a one-shot build, open this NotePlan plugin command ${colors.gray('(x-callback runPlugin)')}`,
    },

    compact: {
      type: 'boolean',
      aliases: ['c'],
      description: `Forwarded to plugin:dev ${colors.gray('(default -nc when no plugin:dev flags)')}`,
    },
    notify: {
      type: 'boolean',
      aliases: ['n'],
      description: `Forwarded to plugin:dev ${colors.gray('(default -nc when no plugin:dev flags)')}`,
    },
    minify: {
      type: 'boolean',
      aliases: ['m'],
      description: 'Forwarded to plugin:dev',
    },
    watch: {
      type: 'boolean',
      aliases: ['w'],
      description: 'Watch React sources and run plugin:dev in watch mode',
    },
    silent: {
      type: 'boolean',
      aliases: ['s'],
      description: 'Forwarded to plugin:dev',
    },
  },

  async execute(toolbox) {
    const projectRoot = pluginUtils.getProjectRootDirectory()
    const { pluginId, pluginDevArgs, openCommand, watch } = parseBuildReactArgv(process.argv)

    if (!pluginId) {
      print.error('Missing plugin id. Usage: npc build:react <plugin-id> [options]', 'ERROR')
      process.exit(1)
    }

    if (!pluginUtils.isPluginRootDirectory()) {
      print.error(`You must be in project root directory`, 'ERROR')
      print.log(`        Check to make sure you are in ${colors.yellow(tildify(projectRoot))} directory`)
      process.exit(1)
    }

    if (!pluginUtils.isValidPlugin(pluginId)) {
      print.error(`Unable to locate plugin "${pluginId}" in current directory`, 'ERROR')
      print.warn(`        Make sure plugin name is spelled correct (case sensitive matters)`)
      process.exit(1)
    }

    const performRollupPath = findPerformRollupPath(pluginId, projectRoot)
    if (!performRollupPath) {
      print.error(
        `No performRollup.node.js found for "${pluginId}" (tried src/react/support/ and src/support/)`,
        'ERROR',
      )
      process.exit(1)
    }

    if (watch && openCommand) {
      print.warn(`--open is ignored in watch mode`, 'WARN')
    }

    console.log('')
    print.info(`React rollup: ${path.relative(projectRoot, performRollupPath)}`)
    print.info(`Then: plugin:dev ${pluginId} ${pluginDevArgs.join(' ')}`.trim())
    if (openCommand && !watch) {
      print.info(`Then open: ${openCommand}`)
    }
    console.log('')

    const exitCode = await runBuildReact({
      pluginId,
      projectRoot,
      performRollupPath,
      pluginDevArgs,
      watch,
      openCommand: watch ? null : openCommand,
      cliEntryPath: path.join(projectRoot, 'index.js'),
    })

    if (exitCode !== 0) {
      process.exit(exitCode)
    }
  },
}
