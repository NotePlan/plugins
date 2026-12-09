/* global jest, describe, test, expect, beforeAll */
/* eslint-disable */

import { CustomConsole } from '@jest/console'
import { Calendar, Clipboard, CommandBar, DataStore, Editor, Note, NotePlan, simpleFormatter } from '@mocks/index'
import { updateFrontMatterVars } from '@helpers/NPFrontMatter'
import { getInput } from '@helpers/userInput'
import { addItemToFrontmatter, getSettings, isCrossRealmNoteMove, parseTriggerString, rewriteLocalHeadingMarkdownLinks } from '../src/noteHelpers'

jest.mock('@helpers/NPFrontMatter', () => {
  const actual = jest.requireActual('@helpers/NPFrontMatter')
  return {
    ...actual,
    updateFrontMatterVars: jest.fn(() => true),
  }
})

jest.mock('@helpers/userInput', () => {
  const actual = jest.requireActual('@helpers/userInput')
  return {
    ...actual,
    getInput: jest.fn(),
    showMessage: jest.fn(async () => {}),
  }
})

beforeAll(() => {
  global.Calendar = Calendar
  global.Clipboard = Clipboard
  global.CommandBar = CommandBar
  global.DataStore = DataStore
  global.Editor = Editor
  global.NotePlan = new NotePlan()
  global.console = new CustomConsole(process.stdout, process.stderr, simpleFormatter)
  DataStore.settings['_logLevel'] = 'none'
})

describe('rewriteLocalHeadingMarkdownLinks', () => {
  test('rewrites a local heading link using arg0 not arg1', () => {
    const input = 'See [Tasks](#Tasks) below'
    const out = rewriteLocalHeadingMarkdownLinks(input)
    expect(out).toContain('command=jump%20to%20heading')
    expect(out).toContain('arg0=')
    expect(out).not.toContain('arg1=')
    expect(out).toContain(`arg0=${encodeURIComponent('Tasks')}`)
  })

  test('leaves non-heading markdown links unchanged', () => {
    const input = 'See [site](https://example.com) please'
    expect(rewriteLocalHeadingMarkdownLinks(input)).toEqual(input)
  })
})

describe('addItemToFrontmatter', () => {
  test('uses the supplied value argument and does not prompt', async () => {
    getInput.mockClear()
    updateFrontMatterVars.mockClear()
    const note = new Note({
      content: '---\ntitle: Test\n---\nBody\n',
      filename: 'Projects/Test.md',
      type: 'Notes',
    })
    const res = await addItemToFrontmatter(note, 'status', 'active')
    expect(res).toEqual(true)
    expect(getInput).not.toHaveBeenCalled()
    expect(updateFrontMatterVars).toHaveBeenCalledWith(note, { status: 'active' })
  })
})

describe('parseTriggerString', () => {
  test('parses a frontmatter-style trigger string', () => {
    expect(parseTriggerString('onEditorWillSave => jgclark.DashboardReact.decideWhetherToUpdateDashboard')).toEqual({
      triggerName: 'onEditorWillSave',
      pluginID: 'jgclark.DashboardReact',
      commandName: 'decideWhetherToUpdateDashboard',
    })
  })

  test('returns null for empty or malformed strings', () => {
    expect(parseTriggerString('')).toEqual(null)
    expect(parseTriggerString('onEditorWillSave')).toEqual(null)
    expect(parseTriggerString('onEditorWillSave => onlyonepart')).toEqual(null)
  })
})

describe('getSettings', () => {
  test('returns live DataStore.settings when present', async () => {
    DataStore.settings = { _logLevel: 'none', defaultFMText: 'author: test', authorID: 'JC', dateFormat: 'ISO' }
    const config = await getSettings()
    expect(config.defaultFMText).toEqual('author: test')
    expect(config.authorID).toEqual('JC')
  })
})

describe('isCrossRealmNoteMove', () => {
  const spaceA = '%%NotePlanCloud%%/c484b190-77dd-4d40-a05c-e7d7144f24e1'
  const spaceB = '%%NotePlanCloud%%/1b91b194-4c76-4a48-8d4d-4c499d64a919'
  const spaceNote = `${spaceA}/FolderName/5a31e9ea-732f-45ba-8464-11260522e0de`
  const spaceFolder = `${spaceA}/FolderName`
  const otherSpaceFolder = `${spaceB}/Other`

  test('false for personal to personal', () => {
    expect(isCrossRealmNoteMove('Projects/Plan.md', 'Archive')).toEqual(false)
    expect(isCrossRealmNoteMove('Plan.md', '/')).toEqual(false)
  })

  test('false for same Space note and folder', () => {
    expect(isCrossRealmNoteMove(spaceNote, spaceFolder)).toEqual(false)
    expect(isCrossRealmNoteMove(spaceNote, spaceA)).toEqual(false)
  })

  test('true for Space note to personal folder', () => {
    expect(isCrossRealmNoteMove(spaceNote, 'FolderName')).toEqual(true)
    expect(isCrossRealmNoteMove(spaceNote, '/')).toEqual(true)
  })

  test('true for personal note to Space folder', () => {
    expect(isCrossRealmNoteMove('Projects/Plan.md', spaceFolder)).toEqual(true)
  })

  test('true for note in one Space to another Space', () => {
    expect(isCrossRealmNoteMove(spaceNote, otherSpaceFolder)).toEqual(true)
  })
})
