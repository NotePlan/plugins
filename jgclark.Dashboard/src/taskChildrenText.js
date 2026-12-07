// @flow
//--------------------------------------------------------------------------
// Pure helpers for the lines indented under a task ("children"), shown and edited
// as one block of text in the task dialog. Used by both the plugin (request
// handlers) and the React dialog, so no NotePlan API calls in here.
// Created 2026-12-06 by @dwertheimer & Claude (POC)
//--------------------------------------------------------------------------

/** Minimal shape of a paragraph that these helpers need (TParagraph and TParagraphForDashboard both fit). */
export interface TChildLineSource {
  +type: string;
  +rawContent: string;
  +indents?: number;
  +lineIndex: number;
}


/**
 * Indent level of a line, taking the larger of the API's .indents and the leading tabs/spaces in rawContent.
 * (The API sometimes reports 0 for an indented line. See makeDashboardParas.)
 * @param {TChildLineSource} p
 * @returns {number}
 */
export function effectiveIndentOf(p: TChildLineSource): number {
  const fromApi = typeof p.indents === 'number' ? p.indents : 0
  return Math.max(fromApi, indentLevelOfText(p.rawContent ?? ''))
}

/**
 * Indent level from leading whitespace: a tab is one level, and so are 2 spaces (same rule as getIndentLevelFromRawContent).
 * @param {string} text
 * @returns {number}
 */
export function indentLevelOfText(text: string): number {
  let level = 0
  let i = 0
  while (i < text.length) {
    if (text[i] === '\t') {
      level++
      i++
    } else if (text[i] === ' ') {
      let spaces = 0
      while (i < text.length && text[i] === ' ') {
        spaces++
        i++
      }
      level += Math.floor(spaces / 2)
    } else {
      break
    }
  }
  return level
}

/**
 * The contiguous block of lines under a parent line: every following line indented deeper than the parent,
 * stopping at the first line that is not, or at a blank line.
 * Indent decides, not type: NotePlan parses an indented `# Heading` as type 'title' (and could an indented `---`
 * as 'separator'), and those are still children. An unindented heading or separator ends the block by its indent.
 * Includes grandchildren, in note order.
 * @param {TChildLineSource} parent
 * @param {Array<TChildLineSource>} allParas - all paragraphs of the note, in lineIndex order
 * @returns {Array<TChildLineSource>}
 */
export function getChildBlock<T: TChildLineSource>(parent: TChildLineSource, allParas: $ReadOnlyArray<T>): Array<T> {
  const parentIndent = effectiveIndentOf(parent)
  const block: Array<T> = []
  for (let i = parent.lineIndex + 1; i < allParas.length; i++) {
    const p = allParas[i]
    if (!p || p.type === 'empty' || (p.rawContent ?? '').trim() === '') break
    if (effectiveIndentOf(p) <= parentIndent) break
    block.push(p)
  }
  return block
}

/**
 * Turn the child lines into the text shown in the dialog's editor: one line each, with indents relative to the
 * shallowest child (so direct children start at the left margin), as tabs.
 * @param {Array<TChildLineSource>} childParas
 * @returns {string}
 */
export function childBlockToEditableText(childParas: $ReadOnlyArray<TChildLineSource>): string {
  if (childParas.length === 0) return ''
  const indents = childParas.map(effectiveIndentOf)
  const base = Math.min(...indents)
  return childParas.map((p, i) => '\t'.repeat(indents[i] - base) + stripLeadingWhitespace(p.rawContent ?? '')).join('\n')
}

/**
 * Turn the editor's text back into raw note lines, indented one level deeper than the parent.
 * - Leading tabs (or pairs of spaces) are kept as relative indents, written as tabs (NotePlan drops space indents).
 * - Blank lines are dropped: a blank line would end the task's block, cutting off everything after it.
 * @param {string} text
 * @param {number} parentIndent
 * @returns {Array<string>}
 */
export function editableTextToChildLines(text: string, parentIndent: number): Array<string> {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const out: Array<string> = []
  for (const line of lines) {
    const body = stripLeadingWhitespace(line).replace(/\s+$/, '')
    if (body === '') continue
    out.push('\t'.repeat(parentIndent + 1 + indentLevelOfText(line)) + body)
  }
  return out
}

/**
 * Do two sets of raw lines say the same thing, ignoring indent spelling (tabs vs spaces) and trailing space?
 * Used to check nothing changed in the note between showing the children and saving them.
 * @param {Array<string>} a
 * @param {Array<string>} b
 * @returns {boolean}
 */
export function sameChildLines(a: $ReadOnlyArray<string>, b: $ReadOnlyArray<string>): boolean {
  if (a.length !== b.length) return false
  const norm = (s: string) => `${indentLevelOfText(s)}|${stripLeadingWhitespace(s).replace(/\s+$/, '')}`
  return a.every((line, i) => norm(line) === norm(b[i]))
}

function stripLeadingWhitespace(s: string): string {
  return s.replace(/^[\t ]+/, '')
}

/**
 * Tab / Shift-Tab in the children editor. With a caret (no selection) Tab inserts a tab there; otherwise, and always
 * for Shift-Tab, every line the selection touches is indented (or outdented by one tab or two spaces).
 * @param {string} text
 * @param {number} selStart
 * @param {number} selEnd
 * @param {boolean} outdent - Shift-Tab
 * @returns {{ text: string, selStart: number, selEnd: number }}
 */
export function indentSelection(text: string, selStart: number, selEnd: number, outdent: boolean): { text: string, selStart: number, selEnd: number } {
  if (!outdent && selStart === selEnd) {
    return { text: `${text.slice(0, selStart)}\t${text.slice(selEnd)}`, selStart: selStart + 1, selEnd: selStart + 1 }
  }
  const blockStart = text.lastIndexOf('\n', selStart - 1) + 1
  // A selection ending just after a newline doesn't touch the next line
  const lastCharIndex = selEnd > selStart && text[selEnd - 1] === '\n' ? selEnd - 1 : selEnd
  const nextNewline = text.indexOf('\n', lastCharIndex)
  const blockEnd = nextNewline === -1 ? text.length : nextNewline
  const lines = text.slice(blockStart, blockEnd).split('\n')
  let startShift = 0
  let totalShift = 0
  const changed = lines.map((line, i) => {
    let delta = 0
    let newLine = line
    if (!outdent) {
      newLine = `\t${line}`
      delta = 1
    } else if (line.startsWith('\t')) {
      newLine = line.slice(1)
      delta = -1
    } else if (line.startsWith('  ')) {
      newLine = line.slice(2)
      delta = -2
    }
    if (i === 0) startShift = delta
    totalShift += delta
    return newLine
  })
  return {
    text: text.slice(0, blockStart) + changed.join('\n') + text.slice(blockEnd),
    selStart: Math.max(blockStart, selStart + startShift),
    selEnd: Math.max(blockStart, selEnd + totalShift),
  }
}

/**
 * How to turn the lines now under a task into the edited ones with the fewest changes to the note:
 * - lines present in both (by position) are rewritten in place, and only where their text changed
 * - extra new lines are inserted after them, or surplus old lines removed.
 * Rewriting in place leaves untouched lines alone, so their identity (e.g. a synced line's block ID) and any
 * other plugin's view of them survive an edit elsewhere in the block.
 * @param {Array<string>} oldLines - raw lines now in the note
 * @param {Array<string>} newLines - raw lines wanted
 * @returns {{ rewrite: Array<{ offset: number, raw: string }>, insert: Array<string>, removeFrom: ?number }}
 *   offsets/removeFrom count from the first line under the task
 */
export function planChildBlockWrite(
  oldLines: $ReadOnlyArray<string>,
  newLines: $ReadOnlyArray<string>,
): { rewrite: Array<{ offset: number, raw: string }>, insert: Array<string>, removeFrom: ?number } {
  const shared = Math.min(oldLines.length, newLines.length)
  const rewrite = []
  for (let i = 0; i < shared; i++) {
    if (!sameChildLines([oldLines[i]], [newLines[i]])) rewrite.push({ offset: i, raw: newLines[i] })
  }
  return {
    rewrite,
    insert: newLines.slice(shared),
    removeFrom: oldLines.length > shared ? shared : null,
  }
}

const TASK_PARA_TYPES = ['open', 'done', 'scheduled', 'cancelled']

/**
 * Whether a bare `* ` / `- ` line is a task, as NotePlan itself parsed this note's lines. More reliable than the
 * isAsteriskTodo / isDashTodo preferences, which are unset (so NotePlan's defaults apply) until the user changes them.
 * Lines with `[ ]`-style brackets don't count: those are tasks whatever the preference.
 * @param {$ReadOnlyArray<TChildLineSource>} paras
 * @returns {{ isAsteriskTodo?: boolean, isDashTodo?: boolean }} only the markers seen in the note
 */
export function detectTaskMarkersFromParas(paras: $ReadOnlyArray<TChildLineSource>): { isAsteriskTodo?: boolean, isDashTodo?: boolean } {
  const out: { isAsteriskTodo?: boolean, isDashTodo?: boolean } = {}
  for (const p of paras) {
    const m = (p.rawContent ?? '').match(/^\s*([*-])\s+(?!\[[ xX>-]\])\S/)
    if (!m) continue
    const isTask = TASK_PARA_TYPES.includes(p.type)
    if (m[1] === '*' && out.isAsteriskTodo == null) out.isAsteriskTodo = isTask
    if (m[1] === '-' && out.isDashTodo == null) out.isDashTodo = isTask
    if (out.isAsteriskTodo != null && out.isDashTodo != null) break
  }
  return out
}
