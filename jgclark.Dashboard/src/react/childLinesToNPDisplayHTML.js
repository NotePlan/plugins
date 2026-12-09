// @flow
//--------------------------------------------------------------------------
// Turn the block of lines under a task (as edited in the task dialog: one line each, tabs for
// relative indent) into HTML that looks like NotePlan's editor: task / checklist state icons,
// bullets, quotes, headings, code blocks, and each line's inline markdown formatted by the
// same pipeline as Dashboard rows. Colours come from the theme CSS (.checked, .cancelled,
// .task-scheduled, .priorityN, --hN-color ...).
// Created 2026-12-06 by @dwertheimer & Claude (POC)
//--------------------------------------------------------------------------

import { makeStringContentToLookLikeNPDisplayInReact } from './dashboardLineToNPDisplayHTML.js'
import type { TReminderDisplayById } from '@helpers/NPReminders'
import { getLeadingPriorityMarkerLevel } from '@helpers/sorting'
import { NOTEPLAN_TASK_MARKER_DEFAULTS } from '@helpers/NPTaskMarkerPreferences'

export type TChildLineKind =
  | 'open'
  | 'done'
  | 'cancelled'
  | 'scheduled'
  | 'checklist'
  | 'checklistDone'
  | 'checklistCancelled'
  | 'checklistScheduled'
  | 'bullet'
  | 'quote'
  | 'heading'
  | 'separator'
  | 'text'

export type TParsedChildLine = { indent: number, kind: TChildLineKind, body: string, headingLevel?: number }

export type TChildRenderOptions = {
  asteriskIsTodo?: boolean, // NotePlan preference isAsteriskTodo (default true)
  dashIsTodo?: boolean, // NotePlan preference isDashTodo (default false)
  numbersAreTodo?: boolean, // NotePlan preference isNumbersTodo (default false)
  timeblockTextMustContainString?: string,
  reminderDisplayById?: TReminderDisplayById,
  hidePriorityMarkers?: boolean,
}

const TASK_STATE: { [string]: TChildLineKind } = { ' ': 'open', x: 'done', X: 'done', '-': 'cancelled', '>': 'scheduled' }
const CHECKLIST_STATE: { [string]: TChildLineKind } = { ' ': 'checklist', x: 'checklistDone', X: 'checklistDone', '-': 'checklistCancelled', '>': 'checklistScheduled' }

const MARKER_ICON: { [TChildLineKind]: string } = {
  open: 'fa-regular fa-circle',
  done: 'fa-regular fa-circle-check',
  cancelled: 'fa-regular fa-circle-xmark',
  scheduled: 'fa-regular fa-clock',
  checklist: 'fa-regular fa-square',
  checklistDone: 'fa-regular fa-square-check',
  checklistCancelled: 'fa-regular fa-square-xmark',
  checklistScheduled: 'fa-regular fa-square-arrow-right',
}
// Theme classes for finished lines (see helpers/NPThemeToCSS.js)
const LINE_STATE_CLASS: { [TChildLineKind]: string } = {
  done: 'checked',
  checklistDone: 'checked',
  cancelled: 'cancelled',
  checklistCancelled: 'cancelled',
  scheduled: 'task-scheduled',
  checklistScheduled: 'task-scheduled',
}
const OPEN_KINDS: Array<TChildLineKind> = ['open', 'checklist']

/**
 * What kind of line this is, how far it is indented (leading tabs), and its text without the line marker.
 * Follows NotePlan's rules: `[ ]`/`[x]`/`[-]`/`[>]` after `*` or `-` always make a task; a bare `*` or `-` is a task
 * only when the user's preference says so, and otherwise a bullet. `+` is a checklist.
 * @param {string} line
 * @param {TChildRenderOptions} options
 * @returns {TParsedChildLine}
 */
export function parseChildLine(line: string, options: TChildRenderOptions = {}): TParsedChildLine {
  const indent = (line.match(/^\t*/) ?? [''])[0].length
  const rest = line.slice(indent)
  const asteriskIsTodo = options.asteriskIsTodo ?? true
  const dashIsTodo = options.dashIsTodo ?? false
  const numbersAreTodo = options.numbersAreTodo ?? false

  let m = rest.match(/^(#{1,6})\s+(.*)$/)
  if (m) return { indent, kind: 'heading', body: m[2], headingLevel: m[1].length }
  if (/^(-{3,}|\*{3,}|_{3,})\s*$/.test(rest)) return { indent, kind: 'separator', body: '' }

  m = rest.match(/^[*-]\s+\[([ xX>-])\]\s?(.*)$/)
  if (m) return { indent, kind: TASK_STATE[m[1]], body: m[2] }
  m = rest.match(/^\+\s+\[([ xX>-])\]\s?(.*)$/)
  if (m) return { indent, kind: CHECKLIST_STATE[m[1]], body: m[2] }
  m = rest.match(/^\+\s+(.*)$/)
  if (m) return { indent, kind: 'checklist', body: m[1] }
  m = rest.match(/^([*-])\s+(.*)$/)
  if (m) {
    const isTodo = m[1] === '*' ? asteriskIsTodo : dashIsTodo
    return { indent, kind: isTodo ? 'open' : 'bullet', body: m[2] }
  }
  m = rest.match(/^\d+\.\s+(.*)$/)
  if (m && numbersAreTodo) return { indent, kind: 'open', body: m[1] }
  m = rest.match(/^>\s?(.*)$/)
  if (m) return { indent, kind: 'quote', body: m[1] }
  return { indent, kind: 'text', body: rest }
}

function escapeHTML(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function indentStyle(indent: number): string {
  return indent > 0 ? ` style="--child-indent:${indent}"` : ''
}

/**
 * One line's text through the Dashboard-row pipeline (links, tags, mentions, bold/italic, code, highlight, dates ...).
 * @param {string} body
 * @param {number} priority - 0 for none
 * @param {TChildRenderOptions} options
 * @returns {string}
 */
function inlineHTML(body: string, priority: number, options: TChildRenderOptions): string {
  let html = makeStringContentToLookLikeNPDisplayInReact(body, {
    taskPriority: priority,
    keepRelativeScheduledDates: true,
    timeblockTextMustContainString: options.timeblockTextMustContainString ?? '',
    reminderDisplayById: options.reminderDisplayById,
  })
  // Rows put this HTML inside an <a>, so the pipeline closes it before a note link and reopens it after ('</a>link<a>').
  // Here there is no enclosing <a>: drop those, or the browser leaves empty links around the text.
  html = html.replace(/<\/a>(?=<a class="noteTitle)/g, '').replace(/(<a class="noteTitle[^>]*>[\s\S]*?<\/a>)<a>/g, '$1')
  if (options.hidePriorityMarkers && priority > 0) {
    html = html.replace(/^(<span class="priority\d">)(!{1,3}|>>)\s+/, '$1')
  }
  return html
}

/**
 * HTML for the whole block. Fenced code (``` ... ```) is shown as a code box, its lines unformatted.
 * @param {string} text - the editor's text
 * @param {TChildRenderOptions} options
 * @returns {string} '' when there is nothing to show
 */
export function renderChildBlockHTML(text: string, options: TChildRenderOptions = {}): string {
  if (text.trim() === '') return ''
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const out: Array<string> = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (line.trim() === '') continue
    const fence = line.match(/^(\t*)```\s*(\S*)\s*$/)
    if (fence) {
      // Gather to the closing fence (or the end, if it never closes)
      const codeLines = []
      let j = i + 1
      while (j < lines.length && !/^\t*```\s*$/.test(lines[j])) {
        codeLines.push(lines[j].slice(Math.min(fence[1].length, (lines[j].match(/^\t*/) ?? [''])[0].length)))
        j++
      }
      const lang = fence[2] ? `<div class="childCodeLang">${escapeHTML(fence[2])}</div>` : ''
      out.push(`<div class="childLine childCodeBlock"${indentStyle(fence[1].length)}>${lang}<pre>${escapeHTML(codeLines.join('\n'))}</pre></div>`)
      i = j
      continue
    }

    const p = parseChildLine(line, options)
    const style = indentStyle(p.indent)
    switch (p.kind) {
      case 'separator':
        out.push(`<div class="childLine"${style}><hr class="childSeparator"/></div>`)
        break
      case 'heading':
        out.push(`<div class="childLine childHeading childH${String(p.headingLevel ?? 1)}"${style}>${inlineHTML(p.body, 0, options)}</div>`)
        break
      case 'quote':
        out.push(`<div class="childLine childQuote"${style}><span class="childQuoteText">${inlineHTML(p.body, 0, options)}</span></div>`)
        break
      case 'bullet':
        out.push(`<div class="childLine"${style}><span class="childMarker childBullet">•</span><span class="childText">${inlineHTML(p.body, 0, options)}</span></div>`)
        break
      case 'text':
        out.push(`<div class="childLine"${style}><span class="childText">${inlineHTML(p.body, 0, options)}</span></div>`)
        break
      default: {
        // Tasks and checklists: state icon, theme colour for finished ones, priority highlight for open ones
        const isOpen = OPEN_KINDS.includes(p.kind)
        const priority = isOpen ? getLeadingPriorityMarkerLevel(p.body) : 0
        const stateClass = LINE_STATE_CLASS[p.kind] ?? ''
        const icon = `<i class="childMarker ${isOpen ? 'todo ' : ''}fa-fw ${MARKER_ICON[p.kind]}"></i>`
        out.push(`<div class="childLine childTask ${stateClass}"${style}>${icon}<span class="childText">${inlineHTML(p.body, priority, options)}</span></div>`)
      }
    }
  }
  return out.join('')
}

type TTaskMarkerPrefs = { isAsteriskTodo?: boolean, isDashTodo?: boolean, isNumbersTodo?: boolean, defaultTodoCharacter?: string, ... }

/**
 * Which list markers make a task, from (in order): NotePlan's preferences as passed in at window start;
 * then defaultTodoCharacter (the marker NotePlan writes for new tasks is certainly a task marker); then how NotePlan
 * parsed bare '* ' / '- ' lines in this note; then NotePlan's defaults.
 * @param {?TTaskMarkerPrefs} prefs - pluginData.notePlanSettings
 * @param {?{ isAsteriskTodo?: boolean, isDashTodo?: boolean }} fromNote - from getItemChildren
 * @returns {{ asteriskIsTodo: boolean, dashIsTodo: boolean, numbersAreTodo: boolean }}
 */
export function resolveTaskMarkers(
  prefs: ?TTaskMarkerPrefs,
  fromNote: ?{ isAsteriskTodo?: boolean, isDashTodo?: boolean, ... },
): { asteriskIsTodo: boolean, dashIsTodo: boolean, numbersAreTodo: boolean } {
  const todoChar = prefs?.defaultTodoCharacter
  return {
    asteriskIsTodo: prefs?.isAsteriskTodo ?? (todoChar === '*' ? true : undefined) ?? fromNote?.isAsteriskTodo ?? NOTEPLAN_TASK_MARKER_DEFAULTS.isAsteriskTodo,
    dashIsTodo: prefs?.isDashTodo ?? (todoChar === '-' ? true : undefined) ?? fromNote?.isDashTodo ?? NOTEPLAN_TASK_MARKER_DEFAULTS.isDashTodo,
    numbersAreTodo: prefs?.isNumbersTodo ?? NOTEPLAN_TASK_MARKER_DEFAULTS.isNumbersTodo,
  }
}
