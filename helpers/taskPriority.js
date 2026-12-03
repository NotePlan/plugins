// @flow
//--------------------------------------------------------------------------
// NotePlan task priority markers: the one place that says what counts as one.
//
// NotePlan only recognises a priority marker at the START of a task's text, and only when a space follows it:
//   '! '   -> 1
//   '!! '  -> 2
//   '!!! ' -> 3
//   '>> '  -> 4 ('working on')
// So these are NOT priorities: '!Pay rent' (no space), 'Pay rent !!' (not at the start), '!!!! four' (not a NotePlan
// marker), and due dates such as '!2026-12-05' or '!>2026-12-05' (the '!' is followed by a date, not a space).
//
// No imports, so that helpers/paragraph.js, helpers/sorting.js, helpers/HTMLView.js and React code can all use it.
// Last updated 2026-12-03 by @dwertheimer & @Claude
//--------------------------------------------------------------------------

/** The marker for each priority level, indexed by level (0 = none) */
export const PRIORITY_MARKERS: $ReadOnlyArray<string> = ['', '!', '!!', '!!!', '>>']

/** Highest priority level ('>>') */
export const MAX_PRIORITY_LEVEL = 4

// Leading whitespace is allowed, as NotePlan allows it. Longest '!' run first, so '!!! x' is 3, not 1.
const RE_LEADING_PRIORITY_MARKER = /^(\s*)(!!!|!!|!|>>)\s+/

/**
 * The priority marker at the start of a task's text, if NotePlan would treat it as one.
 * @param {string} content - the task's text (without the task marker '* ' / '- ' / '+ ')
 * @returns {string} '!', '!!', '!!!', '>>', or '' if none
 */
export function getPriorityMarker(content: string): string {
  const match = (content ?? '').match(RE_LEADING_PRIORITY_MARKER)
  return match ? match[2] : ''
}

/**
 * The priority level of a task's text, as NotePlan reads it.
 * @param {string} content - the task's text
 * @returns {number} 0 (none), 1 ('!'), 2 ('!!'), 3 ('!!!') or 4 ('>>')
 */
export function getPriorityLevel(content: string): number {
  const marker = getPriorityMarker(content)
  return marker ? PRIORITY_MARKERS.indexOf(marker) : 0
}

/**
 * Remove the leading priority marker (and the space after it), leaving everything else in the text untouched.
 * @param {string} content - the task's text
 * @returns {string}
 */
export function removePriorityMarker(content: string): string {
  return (content ?? '').replace(RE_LEADING_PRIORITY_MARKER, '$1')
}

/**
 * Set a task's priority level, replacing any existing leading marker. Nothing else in the text changes.
 * @param {string} content - the task's text
 * @param {number} level - 0 (none) to 4 ('>>'); out-of-range values mean none
 * @returns {string}
 */
export function setPriorityLevel(content: string, level: number): string {
  const rest = removePriorityMarker(content)
  const marker = Number.isInteger(level) && level > 0 && level <= MAX_PRIORITY_LEVEL ? PRIORITY_MARKERS[level] : ''
  if (!marker) return rest
  // Keep any leading whitespace before the new marker
  const leading = rest.match(/^\s*/)?.[0] ?? ''
  return `${leading}${marker} ${rest.slice(leading.length)}`
}

/**
 * The next level when cycling priority: up goes none -> ! -> !! -> !!! -> >> -> none; down goes the other way.
 * @param {number} level - current level, 0-4
 * @param {'up' | 'down'} direction
 * @returns {number}
 */
export function nextPriorityLevel(level: number, direction: 'up' | 'down'): number {
  const count = MAX_PRIORITY_LEVEL + 1
  const current = Number.isInteger(level) && level >= 0 && level <= MAX_PRIORITY_LEVEL ? level : 0
  return direction === 'up' ? (current + 1) % count : (current + count - 1) % count
}
