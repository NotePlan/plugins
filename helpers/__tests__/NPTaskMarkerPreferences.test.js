/* global describe, expect, test, beforeEach, afterEach */
// @flow
import { getRawTaskMarkerPreferences, getUsersTaskMarkerPreferences, resolveTaskMarkerPreferences, NOTEPLAN_TASK_MARKER_DEFAULTS } from '../NPTaskMarkerPreferences'
import { formRegExForUsersOpenTasks } from '../regex'
import { makeBasicParasFromContent } from '../NPParagraph'
import { DataStore } from '@mocks/index'

// DataStore.preference() stand-in: only the keys given are "set"; everything else returns undefined, as NotePlan does
function usePrefs(prefs: { [string]: mixed }) {
  global.DataStore = { ...DataStore, settings: { _logLevel: 'none' }, preference: (key: string) => prefs[key] }
}

describe('NPTaskMarkerPreferences', () => {
  const savedDataStore = global.DataStore
  afterEach(() => {
    global.DataStore = savedDataStore
  })

  describe('resolveTaskMarkerPreferences', () => {
    test('nothing set -> NotePlan defaults (* task, - and 1. not)', () => {
      expect(resolveTaskMarkerPreferences({})).toEqual(NOTEPLAN_TASK_MARKER_DEFAULTS)
      expect(NOTEPLAN_TASK_MARKER_DEFAULTS).toEqual({ isAsteriskTodo: true, isDashTodo: false, isNumbersTodo: false })
    })
    test('set values win, including false', () => {
      expect(resolveTaskMarkerPreferences({ isAsteriskTodo: false, isDashTodo: true, isNumbersTodo: true })).toEqual({ isAsteriskTodo: false, isDashTodo: true, isNumbersTodo: true })
    })
    test('defaultTodoCharacter makes its marker a task when that preference is unset', () => {
      expect(resolveTaskMarkerPreferences({ defaultTodoCharacter: '-' }).isDashTodo).toBe(true)
      expect(resolveTaskMarkerPreferences({ defaultTodoCharacter: '-', isDashTodo: false }).isDashTodo).toBe(false)
    })
  })

  describe('reading DataStore', () => {
    beforeEach(() => usePrefs({}))
    test('never-set preferences come back undefined raw, and as defaults resolved', () => {
      expect(getRawTaskMarkerPreferences()).toEqual({ isAsteriskTodo: undefined, isDashTodo: undefined, isNumbersTodo: undefined, defaultTodoCharacter: undefined })
      expect(getUsersTaskMarkerPreferences()).toEqual(NOTEPLAN_TASK_MARKER_DEFAULTS)
    })
    test("'' counts as not set", () => {
      usePrefs({ isAsteriskTodo: '', defaultTodoCharacter: '' })
      expect(getUsersTaskMarkerPreferences().isAsteriskTodo).toBe(true)
    })
    test('set values are read (NotePlan returns 1/0 or booleans)', () => {
      usePrefs({ isAsteriskTodo: 0, isDashTodo: 1 })
      expect(getUsersTaskMarkerPreferences()).toEqual({ isAsteriskTodo: false, isDashTodo: true, isNumbersTodo: false })
    })
  })

  // The bug this fixes: with nothing set, these used to treat `* task` as not a task
  describe('callers, with nothing set', () => {
    beforeEach(() => usePrefs({}))
    test('formRegExForUsersOpenTasks matches a bare * task, not a bare - line', () => {
      const re = formRegExForUsersOpenTasks(false)
      expect(re.test('* a task')).toBe(true)
      expect(re.test('- a bullet')).toBe(false)
    })
    test('makeBasicParasFromContent types * as open and - as list', () => {
      const paras = makeBasicParasFromContent('* a task\n- a bullet')
      expect(paras.map((p) => p.type)).toEqual(['open', 'list'])
    })
    test('with "Recognize - as Task" on, - is a task too', () => {
      usePrefs({ isDashTodo: true })
      expect(makeBasicParasFromContent('- a task')[0].type).toBe('open')
    })
  })
})
