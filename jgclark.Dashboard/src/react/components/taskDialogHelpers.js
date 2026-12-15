// @flow
//--------------------------------------------------------------------------
// Pure helpers for the task actions / Interactive Processing dialog (DialogForTaskItems).
// Kept free of NotePlan API calls so they run in the WebView and in jest.
// Last updated 2026-12-11 for v2.7.0.b7 by @jgclark & @CursorAI
//--------------------------------------------------------------------------

import { RE_FIRST_SCHEDULED_DATE_CAPTURE } from '@helpers/regex'

const RE_ISO_DAY = /^\d{4}-\d{2}-\d{2}$/
// Daily calendar note filenames are YYYYMMDD.(md|txt), optionally inside a teamspace folder
const RE_DAILY_CALENDAR_FILENAME = /(^|\/)\d{8}\.(md|txt)$/
const RELATIVE_DAY_WORDS = ['today', 'tomorrow', 'yesterday']

export type TDueStatus = {
  text: string,
  /** overdue, or due today: show in the overdue colour */
  isUrgent: boolean,
}

/**
 * Parse an ISO 'YYYY-MM-DD' string as a local-time Date (avoids the UTC shift of `new Date('YYYY-MM-DD')`).
 * @param {?string} isoDate
 * @returns {?Date} null if not a valid ISO day string
 */
export function parseISODateLocal(isoDate: ?string): ?Date {
  if (!isoDate || !RE_ISO_DAY.test(isoDate)) return null
  const [y, m, d] = isoDate.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  // Reject impossible dates like 2026-02-31, which Date would silently roll over
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null
  return date
}

/**
 * Whole calendar days from todayISO to isoDate (positive = isoDate is in the future).
 * @param {string} isoDate
 * @param {string} todayISO
 * @returns {?number} null if either date is invalid
 */
export function daysFromToday(isoDate: string, todayISO: string): ?number {
  const target = parseISODateLocal(isoDate)
  const today = parseISODateLocal(todayISO)
  if (!target || !today) return null
  // Use UTC midnights so DST changes don't produce fractional days
  const msPerDay = 24 * 60 * 60 * 1000
  const targetUTC = Date.UTC(target.getFullYear(), target.getMonth(), target.getDate())
  const todayUTC = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
  return Math.round((targetUTC - todayUTC) / msPerDay)
}

/**
 * Short display date, e.g. 'Jul 15', adding the year when it differs from today's year ('Jul 15, 2025').
 * @param {string} isoDate
 * @param {string} todayISO
 * @param {string?} locale - defaults to the WebView's locale
 * @returns {string} '' if isoDate is invalid
 */
export function formatShortDate(isoDate: string, todayISO: string, locale?: string): string {
  const date = parseISODateLocal(isoDate)
  if (!date) return ''
  const today = parseISODateLocal(todayISO)
  const sameYear = today ? today.getFullYear() === date.getFullYear() : true
  const options: Intl$DateTimeFormatOptions = sameYear ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' }
  return date.toLocaleDateString(locale, options)
}

/**
 * Label for the 'complete then' button. 'Complete then' marks the item done on para.dueDate
 * (the first scheduled date, or the calendar note's date; see getDueDateOrStartOfCalendarDate()),
 * so show that date when we know it.
 * @param {?string} dueDate - para.dueDate (ISO date, '' or 'none')
 * @param {string} todayISO
 * @param {string?} locale
 * @returns {string} e.g. 'Done Jul 15', or 'Done then' if there's no usable date
 */
export function getCompleteThenLabel(dueDate: ?string, todayISO: string, locale?: string): string {
  const shortDate = dueDate ? formatShortDate(dueDate, todayISO, locale) : ''
  return shortDate ? `Done ${shortDate}` : 'Done then'
}

/**
 * Find a non-day scheduled period (e.g. '2026-W45', '2026-11', '2026-Q4', '2026') in content or the calendar note it lives in.
 * Overdue days aren't meaningful for these, and working out the period end needs the NotePlan week settings.
 * @param {string} content
 * @param {?string} filename
 * @returns {?string} the period string, or null if the item is day-scheduled or not scheduled
 */
function getNonDayScheduledPeriod(content: string, filename: ?string): ?string {
  const match = content.match(RE_FIRST_SCHEDULED_DATE_CAPTURE)
  if (match) {
    const dateStr = match[1]
    if (RELATIVE_DAY_WORDS.includes(dateStr) || RE_ISO_DAY.test(dateStr)) return null
    return dateStr
  }
  // Not scheduled in the content: then the due date comes from the calendar note (if any)
  if (filename && !RE_DAILY_CALENDAR_FILENAME.test(filename)) {
    const periodMatch = filename.match(/(^|\/)(\d{4}(-(W\d{2}|Q[1-4]|\d{2}))?)\.(md|txt)$/)
    if (periodMatch) return periodMatch[2]
  }
  return null
}

const RE_WEEK_PERIOD = /^\d{4}-W\d{2}$/

/**
 * True when the item is dated to a week: scheduled `>YYYY-Www`, or it lives in a weekly note
 * and has no day schedule of its own. Month, quarter, and year periods are not week dates.
 * Required to accurately determine week dated tasks in Priority, Search, Tags Sections.
 * @param {string} content
 * @param {?string} filename
 * @returns {boolean}
 */
export function itemHasWeekDate(content: string, filename: ?string): boolean {
  const period = getNonDayScheduledPeriod(content ?? '', filename)
  return period != null && RE_WEEK_PERIOD.test(period)
}

/**
 * ISO date that is `days` after todayISO (negative for earlier).
 * @param {string} todayISO
 * @param {number} days
 * @returns {string} '' if todayISO is invalid
 */
export function addDaysISO(todayISO: string, days: number): string {
  const today = parseISODateLocal(todayISO)
  if (!today) return ''
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + days)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function pluralDays(n: number): string {
  return `${n} ${n === 1 ? 'day' : 'days'}`
}

/**
 * Short status line for the dialog's editor footer.
 * A due date / deadline (`!YYYY-MM-DD`, `!>YYYY-MM-DD`, week forms) wins over a scheduled (start) date, matching how the
 * Dashboard decides what is overdue (v2.6.0). Examples:
 * - deadline: 'Due Dec 2', 'Due today', '3 days overdue · due Nov 16'
 * - scheduled only: '127 days overdue · scheduled Jul 15', 'Scheduled for today', 'Scheduled Dec 2', 'Scheduled for 2026-W45'
 * @param {?string} dueDate - para.dueDate: first scheduled date, or the calendar note's date (ISO date, '' or 'none')
 * @param {string} content - the item's content
 * @param {?string} filename - the item's note filename
 * @param {string} todayISO
 * @param {string?} locale
 * @param {?number} daysToDeadline - from daysBeforeDueDate(content) in @helpers/dueStartDates; null/undefined when there's no deadline
 * @returns {?TDueStatus} null when there's nothing useful to say
 */
export function getDueStatus(
  dueDate: ?string,
  content: string,
  filename: ?string,
  todayISO: string,
  locale?: string,
  daysToDeadline?: ?number,
): ?TDueStatus {
  if (daysToDeadline != null) {
    const deadlineShort = formatShortDate(addDaysISO(todayISO, daysToDeadline), todayISO, locale)
    if (daysToDeadline < 0) return { text: `${pluralDays(-daysToDeadline)} overdue · due ${deadlineShort}`, isUrgent: true }
    if (daysToDeadline === 0) return { text: 'Due today', isUrgent: true }
    return { text: `Due ${deadlineShort}`, isUrgent: false }
  }

  const period = getNonDayScheduledPeriod(content ?? '', filename)
  if (period) return { text: `Scheduled for ${period}`, isUrgent: false }

  if (!dueDate) return null
  const diff = daysFromToday(dueDate, todayISO)
  if (diff == null) return null
  const shortDate = formatShortDate(dueDate, todayISO, locale)
  if (diff < 0) return { text: `${pluralDays(-diff)} overdue · scheduled ${shortDate}`, isUrgent: true }
  if (diff === 0) return { text: 'Scheduled for today', isUrgent: false }
  return { text: `Scheduled ${shortDate}`, isUrgent: false }
}

/** Matches the phone dialog frame in DashboardDialog.css (`width <= 500px`). */
export const NARROW_DIALOG_MAX_WIDTH = 500

/**
 * On a phone-width viewport the stylesheet owns left, top, and width.
 * Clear any inline position so those rules apply, and report that the caller should stop.
 * @param {?HTMLElement} dialog
 * @returns {boolean} true when the viewport is narrow and the caller should not set a position
 */
export function releaseNarrowDialogPosition(dialog: ?HTMLElement): boolean {
  const viewportWidth = window.visualViewport?.width ?? window.innerWidth
  if (viewportWidth > NARROW_DIALOG_MAX_WIDTH) return false
  if (dialog) {
    dialog.style.left = ''
    dialog.style.top = ''
    dialog.style.width = ''
  }
  return true
}

/**
 * Where to put the dialog's top after it grows in place (e.g. the calendar opening).
 * The top stays exactly where it is; the dialog only moves up if its new bottom would run off the viewport,
 * and then only as far as needed (never above minTop, unless it already started above it).
 * @param {number} currentTop - the dialog's current top, in viewport px
 * @param {number} dialogHeight - the dialog's height after growing
 * @param {number} viewportHeight
 * @param {number} minTop - highest the dialog may be pushed to (leaves room for the NP header bar)
 * @param {number} bottomMargin - gap to keep below the dialog
 * @returns {number} the new top, in px
 */
export function getTopAfterDialogGrows(currentTop: number, dialogHeight: number, viewportHeight: number, minTop: number, bottomMargin: number): number {
  const maxTop = viewportHeight - bottomMargin - dialogHeight
  if (currentTop <= maxTop) return currentTop
  return Math.max(Math.min(currentTop, minTop), maxTop)
}

/** Minimum horizontal travel (px) for a swipe to count */
export const SWIPE_MIN_DISTANCE = 60
/** Slowest swipe (ms) that still counts: longer drags are treated as the user changing their mind */
export const SWIPE_MAX_DURATION = 800

/**
 * Whether a finished touch drag is a 'skip to next item' swipe in Interactive Processing:
 * leftward, clearly horizontal (at least twice as wide as tall), long enough, and quick enough.
 * (There is no rightward 'back' swipe: NotePlan uses that edge gesture to open its sidebar.)
 * @param {number} dx - horizontal travel in px (positive = rightward)
 * @param {number} dy - vertical travel in px
 * @param {number} durationMs - time from touch start to end
 * @returns {boolean}
 */
export function isSkipSwipe(dx: number, dy: number, durationMs: number): boolean {
  if (durationMs > SWIPE_MAX_DURATION) return false
  if (dx > -SWIPE_MIN_DISTANCE) return false
  return Math.abs(dx) >= 2 * Math.abs(dy)
}

/** Find the start of the n-th (1-based) occurrence of needle in haystack, or -1 */
function nthIndexOf(haystack: string, needle: string, n: number): number {
  let at = -1
  for (let i = 0; i < n; i++) {
    at = haystack.indexOf(needle, at + 1)
    if (at === -1) return -1
  }
  return at
}

/** Count (possibly overlapping) occurrences of needle in haystack */
function countOccurrences(haystack: string, needle: string): number {
  let count = 0
  let at = haystack.indexOf(needle)
  while (at !== -1) {
    count++
    at = haystack.indexOf(needle, at + 1)
  }
  return count
}

/**
 * Where to put the caret in the raw item text, given where the user clicked in its formatted version.
 * The formatted text is mostly the raw text with markup removed (link URLs, block IDs, markers), so match the few
 * characters either side of the click back to the raw text, taking the same occurrence when the snippet repeats.
 * Tries the text before the click first (longest snippet first), then the text after it; if nothing matches,
 * falls back to the same proportion of the way through.
 * @param {string} rendered - the formatted text, as the user sees it (textContent)
 * @param {string} raw - the raw item text
 * @param {number} renderedOffset - character offset of the click in rendered
 * @returns {number} offset in raw, 0..raw.length
 */
export function mapRenderedOffsetToRaw(rendered: string, raw: string, renderedOffset: number): number {
  const norm = (s: string) => s.replace(/\u00a0/g, ' ')
  const r = norm(rendered)
  const w = norm(raw)
  const offset = Math.max(0, Math.min(renderedOffset, r.length))
  const MAX_SNIPPET = 16
  const MIN_SNIPPET = 2

  // Text just before the click: the caret goes at the end of its matching occurrence in the raw text
  for (let len = Math.min(MAX_SNIPPET, offset); len >= MIN_SNIPPET; len--) {
    const snippet = r.slice(offset - len, offset)
    const nth = countOccurrences(r.slice(0, offset), snippet)
    const at = nthIndexOf(w, snippet, nth)
    if (at !== -1) return at + len
  }
  // Text just after the click: the caret goes at the start of its matching occurrence
  for (let len = Math.min(MAX_SNIPPET, r.length - offset); len >= MIN_SNIPPET; len--) {
    const snippet = r.slice(offset, offset + len)
    const nth = countOccurrences(r.slice(0, offset + len), snippet)
    const at = nthIndexOf(w, snippet, nth)
    if (at !== -1) return at
  }
  if (offset === 0) return 0
  if (offset >= r.length) return w.length
  return Math.round((w.length * offset) / r.length)
}

/**
 * The current text of the dialog's line, as the Dashboard's latest data has it. Actions that leave the dialog open
 * (e.g. the priority buttons) change the line in the note, and the plugin sends back updated section data; the
 * dialog must pick that text up, because the plugin finds the line by its text next time.
 * Matches on note filename + line number rather than item ID, as IDs are positional and can be reused after a refresh.
 * @param {?Array<any>} sections - pluginData.sections
 * @param {?{ filename?: string, lineIndex?: number }} dialogPara - the dialog item's para
 * @returns {?string} the line's latest text, or null if it isn't in the data
 */
export function findLatestLineContent(sections: ?Array<any>, dialogPara: ?{ +filename?: string, +lineIndex?: number, ... }): ?string {
  if (!sections || !dialogPara?.filename || typeof dialogPara.lineIndex !== 'number') return null
  for (const section of sections) {
    for (const item of section?.sectionItems ?? []) {
      const p = item?.para
      if (p && p.filename === dialogPara.filename && p.lineIndex === dialogPara.lineIndex && typeof p.content === 'string') return p.content
    }
  }
  return null
}

/** Shown when the WebView refused to send a dialog action because the plugin is still busy (#805). */
export const DASHBOARD_BUSY_TOAST = {
  type: 'WARN',
  msg: 'Dashboard is still busy with the last action. Please try again.',
  timeout: 4000,
}
