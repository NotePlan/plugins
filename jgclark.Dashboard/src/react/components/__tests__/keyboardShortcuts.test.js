// @flow
// Last updated 2026-12-30 for v2.9.0 by @jgclark with Claude
/* global describe, test, expect */

import { getMoveToDayMessage, getShortcutAction } from '../keyboardShortcuts.js'

describe('getShortcutAction()', () => {
  test.each([
    [{ key: 'ArrowDown' }, 'nextItem'],
    [{ key: 'ArrowUp', shiftKey: true }, 'previousSection'],
    [{ key: ' ' }, 'complete'],
    [{ key: 'X' }, 'cancel'], // Caps Lock
    [{ key: 'ø', code: 'KeyO', altKey: true }, 'openInSplit'],
    [{ key: '?', shiftKey: true }, 'showHelp'],
    [{ key: '/', shiftKey: true }, 'search'], // e.g. German layout
    [{ key: 's' }, 'search'],
    [{ key: 'X', shiftKey: true }, null],
    [{ key: 'r', metaKey: true }, null],
    [{ key: 'a', ctrlKey: true, altKey: true }, null], // the old shortcut
    [{ key: 'constructor' }, null],
  ])('%j -> %s', (event: any, expected: ?string) => {
    expect(getShortcutAction(event) ?? null).toBe(expected)
  })
})

describe('getMoveToDayMessage()', () => {
  const makeSection = (sectionCode: string): any => ({ ID: '1', sectionCode, sectionItems: [] })
  const makeTask = (sectionCode: string, noteType: string): any => ({ ID: '1-0', sectionCode, itemType: 'open', para: { filename: 'a', content: 'b', noteType } })

  test('moves an item in a calendar note', () => {
    const message = getMoveToDayMessage(makeTask('DY', 'Calendar'), makeSection('DY'), 'today', false)
    expect(message).toMatchObject({ actionType: 'moveFromCalToCal', controlStr: 't', sectionCodes: ['DY', 'DT'] })
  })
  test('reschedules if that is the setting, or if in a regular note', () => {
    expect(getMoveToDayMessage(makeTask('DT', 'Calendar'), makeSection('DT'), 'tomorrow', true)).toMatchObject({ actionType: 'rescheduleItem', controlStr: '+1d', sectionCodes: ['DT', 'DO'] })
    expect(getMoveToDayMessage(makeTask('TAG', 'Notes'), makeSection('TAG'), 'today', false)?.actionType).toBe('rescheduleItem')
  })
  test('uses the original section of an item in Wins', () => {
    expect(getMoveToDayMessage(makeTask('DT', 'Calendar'), makeSection('WINS'), 'today', false)).toBeNull()
  })
  test('reschedules reminders', () => {
    const reminder: any = { ID: 'REM-0', sectionCode: 'REM', itemType: 'reminder', reminder: { id: 'r1', title: 'x' } }
    expect(getMoveToDayMessage(reminder, makeSection('REM'), 'today', false)).toMatchObject({ actionType: 'rescheduleReminder', sectionCodes: ['REM', 'DT', 'TB'] })
  })
  test('ignores projects', () => {
    const project: any = { ID: 'P-0', sectionCode: 'PROJACT', itemType: 'project', project: { filename: 'p', title: 'P' } }
    expect(getMoveToDayMessage(project, makeSection('PROJACT'), 'today', false)).toBeNull()
  })
})
