// @flow
//--------------------------------------------------------------------------
// NotePlan's Markdown preferences for which list markers make a task:
//   isAsteriskTodo  "Recognize * as Task"
//   isDashTodo      "Recognize - as Task"
//   isNumbersTodo   "Recognize 1. as Task"
//   defaultTodoCharacter  "Use * / dash as default": '*' or '-'
//
// DataStore.preference() returns nothing for any of these the user has never changed
// (confirmed 2026-12-06: absent from NotePlan's prefs file, undefined from the API, while
// NotePlan itself treats `*` as a task). So "not set" must mean NotePlan's default, never false.
//
// No imports, and DataStore is only touched inside functions, so this is safe to import anywhere
// (including modules that end up in React bundles).
// Created 2026-12-06 by @dwertheimer & Claude
//--------------------------------------------------------------------------

export type TTaskMarkerPreferences = {
  isAsteriskTodo: boolean,
  isDashTodo: boolean,
  isNumbersTodo: boolean,
}

export type TRawTaskMarkerPreferences = {
  isAsteriskTodo?: boolean,
  isDashTodo?: boolean,
  isNumbersTodo?: boolean,
  defaultTodoCharacter?: string,
}

/** What NotePlan does when the user hasn't changed these settings */
export const NOTEPLAN_TASK_MARKER_DEFAULTS: TTaskMarkerPreferences = {
  isAsteriskTodo: true,
  isDashTodo: false,
  isNumbersTodo: false,
}

/**
 * A preference's value, or undefined if NotePlan returned nothing for it (never set). '' counts as nothing too.
 * @param {string} key
 * @returns {mixed}
 */
function readSetPreference(key: string): mixed {
  const value = DataStore.preference(key)
  return value == null || value === '' ? undefined : value
}

/**
 * The task-marker preferences exactly as NotePlan returns them: undefined for any never set.
 * Use this when you have other evidence to fall back on before the defaults (e.g. how NotePlan typed a note's lines).
 * @returns {TRawTaskMarkerPreferences}
 */
export function getRawTaskMarkerPreferences(): TRawTaskMarkerPreferences {
  const asBoolean = (key: string): boolean | void => {
    const value = readSetPreference(key)
    return value === undefined ? undefined : Boolean(value)
  }
  const todoChar = readSetPreference('defaultTodoCharacter')
  return {
    isAsteriskTodo: asBoolean('isAsteriskTodo'),
    isDashTodo: asBoolean('isDashTodo'),
    isNumbersTodo: asBoolean('isNumbersTodo'),
    defaultTodoCharacter: todoChar === undefined ? undefined : String(todoChar),
  }
}

/**
 * Fill in unset preferences. A set value wins; then defaultTodoCharacter (the marker NotePlan writes for new tasks is
 * certainly one it recognises as a task); then NotePlan's defaults.
 * @tests in jest file
 * @param {TRawTaskMarkerPreferences} raw
 * @returns {TTaskMarkerPreferences}
 */
export function resolveTaskMarkerPreferences(raw: TRawTaskMarkerPreferences): TTaskMarkerPreferences {
  const todoChar = raw.defaultTodoCharacter
  return {
    isAsteriskTodo: raw.isAsteriskTodo ?? (todoChar === '*' ? true : undefined) ?? NOTEPLAN_TASK_MARKER_DEFAULTS.isAsteriskTodo,
    isDashTodo: raw.isDashTodo ?? (todoChar === '-' ? true : undefined) ?? NOTEPLAN_TASK_MARKER_DEFAULTS.isDashTodo,
    isNumbersTodo: raw.isNumbersTodo ?? NOTEPLAN_TASK_MARKER_DEFAULTS.isNumbersTodo,
  }
}

/**
 * Which list markers make a task for this user, with never-set preferences taken as NotePlan's defaults.
 * Plugin side only (reads DataStore).
 * @returns {TTaskMarkerPreferences}
 */
export function getUsersTaskMarkerPreferences(): TTaskMarkerPreferences {
  return resolveTaskMarkerPreferences(getRawTaskMarkerPreferences())
}
