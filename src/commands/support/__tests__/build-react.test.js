'use strict'

const path = require('path')
const { parseBuildReactArgv, findPerformRollupPath } = require('../build-react')

const projectRoot = path.resolve(__dirname, '../../../..')

describe('parseBuildReactArgv', () => {
  test('defaults to -nc when no plugin:dev flags', () => {
    expect(parseBuildReactArgv(['node', 'index.js', 'build:react', 'jgclark.Dashboard'])).toEqual({
      pluginId: 'jgclark.Dashboard',
      pluginDevArgs: ['-nc'],
      openCommand: null,
      watch: false,
    })
  })

  test('forwards flags and parses --open', () => {
    expect(
      parseBuildReactArgv(['node', 'index.js', 'build:react', 'jgclark.Dashboard', '-nc', '--open', 'showDashboard']),
    ).toEqual({
      pluginId: 'jgclark.Dashboard',
      pluginDevArgs: ['-nc'],
      openCommand: 'showDashboard',
      watch: false,
    })
  })

  test('detects watch from combined short flags', () => {
    expect(parseBuildReactArgv(['node', 'index.js', 'build:react', 'jgclark.Dashboard', '-wcn'])).toEqual({
      pluginId: 'jgclark.Dashboard',
      pluginDevArgs: ['-wcn'],
      openCommand: null,
      watch: true,
    })
  })

  test('supports --open=value', () => {
    expect(parseBuildReactArgv(['node', 'index.js', 'build:react', 'np.Shared', '--open=Show Demo Dashboard'])).toEqual({
      pluginId: 'np.Shared',
      pluginDevArgs: ['-nc'],
      openCommand: 'Show Demo Dashboard',
      watch: false,
    })
  })
})

describe('findPerformRollupPath', () => {
  test('finds react/support and support layouts', () => {
    expect(findPerformRollupPath('jgclark.Dashboard', projectRoot)).toMatch(/performRollup\.node\.js$/)
    expect(findPerformRollupPath('dwertheimer.Forms', projectRoot)).toMatch(/src\/support\/performRollup\.node\.js$/)
    expect(findPerformRollupPath('jgclark.NoteHelpers', projectRoot)).toBeNull()
  })
})
