// @flow
// ---------------------------------------------------------
// HTML helper functions for use with HTMLView API
// by @jgclark, @dwertheimer
// Last updated 2026-12-31 by @jgclark with Claude
// ---------------------------------------------------------
import showdown from 'showdown' // for Markdown -> HTML from https://github.com/showdownjs/showdown
import { smartypantsu } from 'smartypants' // for smart punctuation, output as Unicode characters
import { getReminderMarkerColors, RE_REMIND_UUID_IN_CONTENT, type TReminderDisplayById } from '@helpers/NPReminders'
import { hasFrontMatter } from '@helpers/NPFrontMatter'
import { getFolderFromFilename } from '@helpers/folders'
import { clo, logDebug, logError, logInfo, logWarn, JSP, timer } from '@helpers/dev'
import { getStoredWindowRect, getWindowFromCustomId, isHTMLWindowOpen, storeWindowRect } from '@helpers/NPWindows'
import { generateCSSFromTheme, RGBColourConvert } from '@helpers/NPThemeToCSS'
import { getTaskPriority, isTermInEventLinkHiddenPart, isTermInNotelinkOrURI, isTermInMarkdownPath } from '@helpers/paragraph'
import { RE_EVENT_LINK, RE_SYNC_MARKER } from '@helpers/regex'
import { getTimeBlockString, isTimeBlockLine } from '@helpers/timeblocks'
import { usersVersionHas } from '@helpers/NPVersions'
import { getUsersTaskMarkerPreferences } from '@helpers/NPTaskMarkerPreferences'

// ---------------------------------------------------------
// Constants and Types

const pluginJson = 'helpers/HTMLView'

const defaultBorderWidth = 8 // in pixels

/** Default max length for truncated note-link display text (before appending …). */
export const NOTE_LINK_DISPLAY_MAX_LENGTH = 50

export type TNoteContentAsHTMLOptions = {
  /** When true, show straight quotes as curly ones, `--` as an en dash, `---` as an em dash, and `...` as an ellipsis. Default false. */
  smartTypography?: boolean,
}

export type TNoteLinkForDisplay = {
  fullMatch: string,
  noteTitleInner: string,
  alias: string,
  displayText: string,
  startIndex: number,
}

// If reuseUsersWindowRect is true, then the window will be resized to the user's saved window rect. If this is not available, then use x/y/width/height if available, or failing that use paddingWidth/paddingHeight to fill the screen other than this padding.
// (This is useful when we don't know user's screen dimensions.)

// Note: This is a *superset* of window options required for the different API calls (showWindow, showWindowWithOptions, showInMainWindow)
export type HtmlWindowOptions = {
  +windowTitle?: string,
  +headerTags?: string,
  +generalCSSIn?: string,
  +specificCSS?: string,
  +makeModal?: boolean,
  +bodyOptions?: string,
  +preBodyScript?: string | ScriptObj | Array<string | ScriptObj>,
  +postBodyScript?: string | ScriptObj | Array<string | ScriptObj>,
  +savedFilename?: string,
  +width?: number,
  +height?: number,
  +x?: number,
  +y?: number,
  +paddingWidth?: number,
  +paddingHeight?: number,
  +reuseUsersWindowRect?: boolean,
  +includeCSSAsJS?: boolean,
  +shouldFocus?: boolean,
  // TODO: work out which of these 3 are actually needed, and remove the rest:
  +id?: string,
  +windowId?: string,
  +customId?: string,
  // New in 3.20 for loading into main window:
  +showInMainWindow?: boolean,
  +splitView?: boolean, // only usde if showInMainWindow is true
  +icon?: string, // only used if showInMainWindow is true
  +iconColor?: string, // only used if showInMainWindow is true
  +autoTopPadding?: boolean, // only used if showInMainWindow is true
  +showReloadButton?: boolean, // only used if showInMainWindow is true
  +reloadPluginID?: string, // only used if showInMainWindow is true, and presumably showReloadButton is true
  +reloadCommandName?: string, // only used if showInMainWindow is true, and presumably showReloadButton is true
}

/**
 * This function creates the webkit message handler for an action in HTML sending data back to the plugin. Generally passed through to showHTMLWindow as part of the pre or post body script.
 * @param {string} commandName - the *name* of the plugin command to be called (not the jsFunction) -- THIS NAME MUST BE ONE WORD, NO SPACES - generally a good idea for name/jsFunction to be the same for callbacks
 * @param {string} pluginID - the plugin ID
 * @param {string} returnPathFuncName - the name of the function in HTML/JS that NotePlan will call after receiving a message on the bridge (if one is passed/needed)
 * Note re: commandArgs - in the HTML/JS code, pass an array of values to be passed into the plugin command callback
 * @example
 * You could create one of these callbacks for each HTML element that needs to send data back to the plugin. However, that requires a lot of boilerplate code (in plugin.json, index.html, and your plugin file).
 * Alternatively, you could have one callback (onHTMLWindowAction) for multiple HTML elements, and the first argument could be the name of the action to be taken in the plugin
 * const cb = getCallbackCodeString('onHTMLWindowAction', 'dwertheimer.myplugin')
 * const myButton = `<button id="foo" onclick="onHTMLWindowAction(['colorWasPicked', document.getElementById('colorPicker').value])">Select this color</button>`
 * showHTMLWindow('Test', `<p>Test</p>${myButton}`, { savedFilename: 'test.html', postBodyScript: cb })
 * ...The HTML element in your HTML (myButton in this example) passes a static variable/string or the value of something in the HTML to the callback onClick
 * @returns
 */
export function getCallbackCodeString(jsFunctionName: string, commandName: string = '%%commandName%%', pluginID: string = '%%pluginID%%', returnPathFuncName: string = ''): string {
  const haveNotePlanExecute = JSON.stringify(`(async function() { await DataStore.invokePluginCommandByName("${commandName}", "${pluginID}", %%commandArgs%%);})()`)
  // logDebug(`getCallbackCodeString: (generated using getCallbackCodeString), use "${commandName}" to send data to NP, and use a func named <returnPathFuncName> to receive data back from NP`)
  // Note: could use "runCode()" as shorthand for the longer postMessage version below, but it does the same thing
  // "${returnPathFuncName}" was the onHandle, but since that function doesn't really do anything, I'm not sending it
  return `
    console.log(\`${jsFunctionName}: (generated using getCallbackCodeString) "\$\{commandName\}" to send data to NP, and use a func named "\$\{returnPathFuncName\}" to receive data back from NP\`)
    // This is a callback bridge from HTML to the plugin
    const ${jsFunctionName} = (commandName = "${commandName}", pluginID = "${pluginID}", commandArgs = []) => {
      // const code = ${haveNotePlanExecute}.replace("%%commandName%%",commandName).replace("%%pluginID%%",pluginID).replace("%%commandArgs%%", ()=>JSON.stringify(commandArgs));
          const code = \`${haveNotePlanExecute}\`
            .replace("%%commandName%%", commandName)
            .replace("%%pluginID%%", pluginID)
            .replace("%%commandArgs%%", () => JSON.stringify(commandArgs)); //This is important because it works around problems with $$ in commandArgs
      // console.log(\`${jsFunctionName}: Sending command "\$\{commandName\}" to NotePlan: "\$\{pluginID\}" with args: \$\{JSON.stringify(commandArgs)\}\`);
      console.log(\`window.${jsFunctionName}: Sending code: "\$\{code\}"\`)
      if (window.webkit) {
        window.webkit.messageHandlers.jsBridge.postMessage({
          code: code,
          onHandle: "${returnPathFuncName}" ,
          id: "1"
        });
      } else {
        console.log(\`window.${jsFunctionName}: \$\{commandName\} called with args:\`, commandArgs);
      }
    };
`
}

// A line of three or more hyphens at the start of a line (optional indent of up to 3 spaces).
const RE_HORIZONTAL_RULE = /^ {0,3}-{3,}[ \t]*$/
const RE_UNQUOTED_LIST_LINE = /^[ \t]*([*+-]|\d+\.)[ \t]+/
const RE_CODE_FENCE = /^ {0,3}(`{3,}|~{3,})/
// Lines that start something other than ordinary text: list item or task, heading, code fence, table row, or `<pre>`. (Horizontal rules are dealt with separately.)
const RE_NON_TEXT_LINE = /^(?:[ \t]*(?:[*+-]|\d+\.)[ \t]+| {0,3}#{1,6}[ \t]+| {0,3}(?:`{3,}|~{3,})| {0,3}\||<pre[\s>])/i

/**
 * Showdown treats a text line immediately followed by `---` as a setext h2.
 * Insert a blank line before body horizontal rules so they render as `<hr>`.
 * It also treats an unindented text line straight after a list as part of the last list item.
 * In NotePlan that line ends the list, so insert a blank line there too.
 * It also keeps every line after a blockquote in the quote, until a blank line. As in CommonMark, only allow that for text lines:
 * insert a blank line before anything else (e.g. a list or heading), so that it ends the quote.
 * Frontmatter fences are left as already processed. Lines inside fenced code or `<pre>` stay put.
 * @param {Array<string>} lines
 * @param {number} bodyStart - index of the first line after the frontmatter block (0 when there is none)
 * @returns {Array<string>}
 */
function separateBodyBlocks(lines: Array<string>, bodyStart: number): Array<string> {
  const out = lines.slice(0, bodyStart)
  let inFence = false
  let inPre = false
  let inList = false
  let inQuote = false
  for (let i = bodyStart; i < lines.length; i++) {
    const line = lines[i]
    if (!inFence && !inPre) {
      if (line.startsWith('>')) {
        inQuote = true
      } else if (line.trim() === '') {
        inQuote = false
      } else if (inQuote && RE_NON_TEXT_LINE.test(line)) {
        out.push('')
        inQuote = false
      }
      if (RE_UNQUOTED_LIST_LINE.test(line)) {
        inList = true
      } else if (inList && /^\S/.test(line)) {
        if (out[out.length - 1].trim() !== '') {
          out.push('')
        }
        inList = false
      }
    }
    if (!inFence && !inPre && /<pre[\s>]/i.test(line)) {
      inPre = true
    }
    if (inPre) {
      out.push(line)
      if (/<\/pre>/i.test(line)) {
        inPre = false
      }
      continue
    }
    if (RE_CODE_FENCE.test(line)) {
      inFence = !inFence
      out.push(line)
      continue
    }
    if (!inFence && RE_HORIZONTAL_RULE.test(line)) {
      const prev = out.length > 0 ? out[out.length - 1] : ''
      if (prev.trim() !== '') {
        out.push('')
      }
    }
    out.push(line)
  }
  return out
}

// Quote prefix, indent, list marker, optional NotePlan checkbox, then the rest of the line.
const RE_TASK_OR_LIST_LINE = /^((?:>\s*)*)([ \t]*)([*+-]|\d+\.)[ \t]+(?:(\[[ xX>\-]\])[ \t]+)?(.*)$/

/**
 * A list marker with no checkbox is an open task only when the user's Markdown prefs say so
 * (never-set prefs count as NotePlan's defaults: `*` yes, `-` and `1.` no).
 * `+` is always a checklist. Explicit `[ ]` / `[x]` / `[-]` / `[>]` are handled separately.
 * @param {string} marker
 * @returns {boolean}
 */
function markerCountsAsOpenTodo(marker: string): boolean {
  if (marker === '+') return true
  const prefs = getUsersTaskMarkerPreferences()
  if (marker === '*') return prefs.isAsteriskTodo
  if (marker === '-') return prefs.isDashTodo
  if (/^\d+\.$/.test(marker)) return prefs.isNumbersTodo
  return false
}

/**
 * Map a checkbox (or its absence) to a theme state class.
 * @param {string} box - `[ ]`, `[x]`, `[-]`, `[>]`, or ''
 * @param {string} marker
 * @returns {string} `todo`, `checked`, `cancelled`, `task-scheduled`, or '' when this is a plain bullet
 */
function taskStateFromBox(box: string, marker: string): string {
  if (box.toLowerCase() === '[x]') return 'checked'
  if (box === '[-]') return 'cancelled'
  if (box === '[>]') return 'task-scheduled'
  if (box === '[ ]' || (box === '' && markerCountsAsOpenTodo(marker))) return 'todo'
  return ''
}

/**
 * Leading `!` / `!!` / `!!!` / `>>` on the task text. These are the only supported priority markers.
 * @param {string} text
 * @returns {string} `priority1`..`priority4`, or ''
 */
function priorityClassFromTaskText(text: string): string {
  const level = getTaskPriority(text)
  return level > 0 ? `priority${String(level)}` : ''
}

/**
 * Font Awesome icon for a task (circle) or checklist (square). Scheduled uses a clock at 4.
 * @param {string} kind - `task` or `checklist`
 * @param {string} state
 * @returns {string} icon class without the `fa-regular` prefix
 */
function taskStateIcon(kind: string, state: string): string {
  if (kind === 'checklist') {
    if (state === 'checked') return 'fa-square-check'
    if (state === 'cancelled') return 'fa-square-xmark'
    return 'fa-square'
  }
  if (state === 'checked') return 'fa-circle-check'
  if (state === 'cancelled') return 'fa-circle-xmark'
  if (state === 'task-scheduled') return 'fa-clock-four'
  return 'fa-circle'
}

/**
 * Checklist scheduled has no square clock in the shared Font Awesome set, so the hands at 4 sit in a square outline.
 * @param {string} kind
 * @param {string} state
 * @returns {string}
 */
function taskStateIconHtml(kind: string, state: string): string {
  if (kind === 'checklist' && state === 'task-scheduled') {
    return '<i class="fa-fw task-icon-square-clock" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3.25" y="3.25" width="17.5" height="17.5" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"></rect><line x1="12" y1="12" x2="12" y2="7.6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"></line><line x1="12" y1="12" x2="15.7" y2="14.1" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"></line></svg></i>'
  }
  return `<i class="fa-regular fa-fw ${taskStateIcon(kind, state)}"></i>`
}

/**
 * Turn a NotePlan task or checklist into a GFM task list plus a marker comment.
 * Showdown only understands `[ ]` and `[x]`, so scheduled and cancelled are carried in the comment
 * and later drawn as icons. Indent and a leading quote are kept. Plain bullets are left alone.
 * @param {string} line
 * @returns {string}
 */
function rewriteTaskLineForPreview(line: string): string {
  const match = line.match(RE_TASK_OR_LIST_LINE)
  if (!match) return line
  const quote = match[1]
  const indent = match[2]
  const marker = match[3]
  const box = match[4] ?? ''
  const rest = match[5] ?? ''
  const state = taskStateFromBox(box, marker)
  if (state === '') return line
  const kind = marker === '+' ? 'checklist' : 'task'
  const priority = priorityClassFromTaskText(rest.replace(/^\s+/, ''))
  const gfmMarker = /^\d+\.$/.test(marker) ? '-' : marker
  const gfmBox = state === 'checked' ? '[x]' : '[ ]'
  const body = rest.replace(/^\s+/, '')
  const priorityPart = priority === '' ? '' : `:${priority}`
  const comment = `<!--np-preview-task:${state}:${kind}${priorityPart}-->`
  const afterBox = body === '' ? ' ' : ` ${body} `
  return `${quote}${indent}${gfmMarker} ${gfmBox}${afterBox}${comment}`
}

/**
 * Replace the GFM checkbox with a Font Awesome icon and apply the theme state class.
 * A priority class on the list item picks up the theme foreground and background.
 * @param {string} html
 * @returns {string}
 */
function applyTaskThemeInHtml(html: string): string {
  const withIcons = html.replace(
    /<li class="task-list-item"([^>]*)>([\s\S]*?)<!--np-preview-task:(todo|checked|cancelled|task-scheduled):(task|checklist)(?::(priority[1-4]))?-->/g,
    (_match, attrs, inner, state, kind, priority) => {
      const iconHtml = taskStateIconHtml(kind, state)
      const classes = ['task-list-item', state]
      if (kind === 'checklist') classes.push('checklist')
      if (priority) classes.push(priority)
      const withoutInput = inner.replace(/<input\b[^>]*>\s*/, '')
      const nestedAt = withoutInput.search(/<(?:ul|ol)\b/)
      const textPart = (nestedAt === -1 ? withoutInput : withoutInput.slice(0, nestedAt)).trim()
      const nestedHtml = nestedAt === -1 ? '' : withoutInput.slice(nestedAt)
      return `<li class="${classes.join(' ')}"${attrs}>${iconHtml}<span class="task-text">${textPart}</span>${nestedHtml}`
    },
  )
  return withIcons.replace(/<ul>(\s*<li class="task-list-item)/g, '<ul class="task-list">$1')
}

function escapeHtmlText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function stripWrappingYamlQuotes(value: string): string {
  const match = value.match(/^["']([\s\S]*)["']$/)
  return match ? match[1] : value
}

function isYamlBlockScalar(value: string): boolean {
  return value === '|' || value === '>' || value === '|-' || value === '>-' || value === '|+' || value === '>+'
}

/**
 * Render frontmatter fields as a two-column table so values share one left edge.
 * Borders are left to CSS (Preview hides them). Title is already removed by the caller.
 * @param {Array<string>} fieldLines - lines between the frontmatter fences, excluding the closing blank
 * @returns {string} table HTML, or '' when there is nothing to show
 */
function frontmatterFieldsToTableHtml(fieldLines: Array<string>): string {
  const rows: Array<{ key: string, valueHtml: string }> = []
  for (const rawLine of fieldLines) {
    const line = rawLine.replace(/\s+$/, '')
    if (line.trim() === '') continue
    const kv = !/^\s/.test(line) ? line.match(/^([^:\s][^:]*?):\s*(.*)$/) : null
    if (kv) {
      const rawValue = kv[2].trim()
      rows.push({
        key: kv[1].trim(),
        valueHtml: isYamlBlockScalar(rawValue) ? '' : escapeHtmlText(stripWrappingYamlQuotes(rawValue)),
      })
    } else if (rows.length > 0) {
      const extra = escapeHtmlText(line.trim())
      const prev = rows[rows.length - 1]
      prev.valueHtml = prev.valueHtml === '' ? extra : `${prev.valueHtml}<br>${extra}`
    }
  }
  if (rows.length === 0) return ''
  const rowHtml = rows
    .map((row) => `<tr><td class="frontmatter-key">${escapeHtmlText(row.key)}</td><td class="frontmatter-value">${row.valueHtml}</td></tr>`)
    .join('')
  return `<table class="frontmatter-fields"><tbody>${rowHtml}</tbody></table>`
}

// Parts of showdown's HTML output that smart punctuation must not change:
// - `<style>` blocks
// - MathJax: `$$...$$`, `\(...\)`, `\[...\]` and `\begin{x}...\end{x}`, but not running on into another block or code
// - URLs shown as text
const MATH_CONTENT = '(?:(?!</?(?:p|pre|code|li|td|th|h\\d)\\b)[\\s\\S])+?'
const RE_NO_SMART_TYPOGRAPHY_G: RegExp = new RegExp(
  [
    '<style\\b[\\s\\S]*?</style>',
    `\\$\\$${MATH_CONTENT}\\$\\$`,
    `\\\\\\(${MATH_CONTENT}\\\\\\)`,
    `\\\\\\[${MATH_CONTENT}\\\\\\]`,
    `\\\\begin\\{([^}]+)\\}${MATH_CONTENT}\\\\end\\{\\1\\}`,
    'https?://[^\\s<>"\']+',
  ].join('|'),
  'g',
)

/**
 * Apply smart punctuation to HTML, leaving tags, code, CSS, MathJax and URLs alone.
 * @param {string} html
 * @returns {string}
 */
function applySmartTypography(html: string): string {
  // Swap the protected parts for placeholders made of private-use characters, which smartypants treats as ordinary text
  const protectedParts: Array<string> = []
  const working = html.replace(RE_NO_SMART_TYPOGRAPHY_G, (part) => `\uE000${String(protectedParts.push(part) - 1)}\uE001`)
  // '2' = `--` for en dash, `---` for em dash
  return smartypantsu(working, '2').replace(/\uE000(\d+)\uE001/g, (placeholder, index) => protectedParts[Number(index)] ?? placeholder)
}

/**
 * Showdown extension for smart punctuation: curly quotes, `--` as an en dash, `---` as an em dash, and `...` as an ellipsis.
 * It runs on the HTML that showdown outputs, so horizontal rules, tables, tag attributes and code are left alone. So are MathJax and URLs.
 * Uses Unicode characters, not entities (e.g. `&#8217;`), as later steps look for `#hashtags` and truncate note links.
 * @returns {Array<{ type: string, filter: (html: string) => string }>}
 */
export function smartTypographyExtension(): Array<{ type: string, filter: (html: string) => string }> {
  return [{ type: 'output', filter: applySmartTypography }]
}

/**
 * Convert a note's content to HTML and include any images as base64
 * @param {string} content
 * @param {TNote} Note
 * @param {TNoteContentAsHTMLOptions} options?
 * @returns {string} HTML
 */
export async function getNoteContentAsHTML(content: string, note: TNote, options: TNoteContentAsHTMLOptions = {}): Promise<string> {
  try {
    let lines = content?.split('\n') ?? []

    let hasFrontmatter = hasFrontMatter(content ?? '')
    let bodyStart = 0
    let frontmatterTableHtml = ''

    // Work on a copy of the note's content
    // Change frontmatter for this note (if present)
    // In particular remove trigger line
    if (hasFrontmatter) {
      let fmTitleText = ''
      // look for 2nd '---' and double it, because of showdown bug
      for (let i = 1; i < lines.length; i++) {
        const titleMatch = lines[i].match(/^title:\s*(.*)$/)
        if (titleMatch) {
          // Strip optional YAML quotes around the value
          fmTitleText = titleMatch[1].trim().replace(/^["'](.*)["']$/, '$1').trim()
          logDebug('getNoteContentAsHTML', `removing title line ${String(i)}`)
          lines.splice(i, 1)
        }
        if (lines[i] != null && lines[i].trim() === '---') {
          lines.splice(i, 0, '') // add a blank before second HR to stop it acting as an ATX header line
          // After this splice: blank at i, closing --- at i+1; body starts at i+2
          bodyStart = i + 2
          // If the first H1 in the body already matches the frontmatter title, do not inject a second H1
          let bodyHasSameTitleH1 = false
          if (fmTitleText !== '') {
            for (let j = i + 2; j < lines.length; j++) {
              const h1Match = lines[j].match(/^#\s+(.+)$/)
              if (h1Match) {
                if (h1Match[1].trim() === fmTitleText) {
                  bodyHasSameTitleH1 = true
                  logDebug('getNoteContentAsHTML', `skipping frontmatter title injection; body already has matching first H1 '${fmTitleText}'`)
                }
                break
              }
            }
          }
          if (fmTitleText !== '' && !bodyHasSameTitleH1) {
            lines.splice(i + 2, 0, `# ${fmTitleText}`) // add the title as an H1 once
          }
          break
        }
      }

      // If we now have empty frontmatter (so, just 3 sets of '---'), then remove them all
      if (lines[0] === '---' && lines[1] === '' && lines[2] === '---') {
        lines.splice(0, 3)
        hasFrontmatter = false
        bodyStart = 0
      } else if (bodyStart >= 2) {
        // lines[1 .. bodyStart-2] are the fields; bodyStart-2 is the blank before the closing fence
        frontmatterTableHtml = frontmatterFieldsToTableHtml(lines.slice(1, bodyStart - 2))
      }
    }

    // Text straight after a list should not be part of its last item, nor a list, heading etc. straight after a quote be part of the quote. And body `---` after the frontmatter pair (or anywhere, when there is no frontmatter) should be an <hr>, not a setext heading
    lines = separateBodyBlocks(lines, bodyStart)

    // Make some necessary changes before conversion to HTML
    let inCodeFence = false
    for (let i = 0; i < lines.length; i++) {
      // remove any sync link markers (blockIds)
      // TODO: there's a helper function for this, I think.
      lines[i] = lines[i].replace(/\^[A-z0-9]{6}([^A-z0-9]|$)/g, '').trimRight()

      if (RE_CODE_FENCE.test(lines[i])) {
        inCodeFence = !inCodeFence
      } else if (!inCodeFence) {
        // Show calendar event links as NotePlan does, except in `inline code` (the odd-numbered parts of the split)
        lines[i] = lines[i]
          .split(/(`[^`]+`)/)
          .map((part, p) => (p % 2 === 1 ? part : simplifyNPEventLinksForHTML(part)))
          .join('')
        // Rewrite NotePlan tasks and checklists so showdown emits a task list item. The checkbox is replaced later.
        lines[i] = rewriteTaskLineForPreview(lines[i])
      }
    }

    // Make this proper Markdown -> HTML via showdown library
    // Set some options to turn on various more advanced HTML conversions (see actual code at https://github.com/showdownjs/showdown/blob/master/src/options.js#L109):
    const converterOptions = {
      emoji: true,
      footnotes: true,
      ghCodeBlocks: true,
      strikethrough: true,
      tables: true,
      tasklists: true,
      metadata: false, // otherwise metadata is swallowed
      requireSpaceBeforeHeadingText: true,
      simpleLineBreaks: true, // Makes this GFM style. TODO: make an option?
      extensions: options.smartTypography === true ? [smartTypographyExtension] : [],
    }
    const converter = new showdown.Converter(converterOptions)
    let body = converter.makeHtml(lines.join(`\n`))
    body = `<style>img { background: white; max-width: 100%; max-height: 100%; }</style>${body}` // fix for bug in showdown

    const imgTagRegex = /<img src=\"(.*?)\"/g
    const matches = [...body.matchAll(imgTagRegex)]
    const noteDirPath = getFolderFromFilename(note.filename)

    for (const match of matches) {
      const imagePath = match[1]
      try {
        // Handle both absolute and relative paths
        let fullPath = `../../../Notes/${noteDirPath}/${decodeURI(imagePath)}`
        if (fullPath.endsWith('.drawing')) {
          fullPath = fullPath.replace('.drawing', '.png')
        }
        const data = await DataStore.loadData(fullPath, false)
        if (data) {
          const base64Data = `data:image/png;base64,${(data: any).toString('base64')}`
          body = body.replaceAll(imagePath, base64Data)
        }
      } catch (err) {
        logWarn('getNoteContentAsHTML', `Failed to load image "${imagePath}". Error: ${err.message}`)
      }
    }

    // TODO: Ideally build a frontmatter styler extension (to use above) but for now ...
    // Tweak body output to put frontmatter in a box if it exists.
    // Swap the rendered fields for a two-column table so values line up.
    if (hasFrontmatter) {
      // replace first '<hr />' with start of div
      body = body.replace('<hr />', '<div class="frontmatter">')
      // replace what is now the first '<hr />' with end of div
      body = body.replace('<hr />', '</div>')
      if (frontmatterTableHtml !== '') {
        const openTag = '<div class="frontmatter">'
        const start = body.indexOf(openTag)
        const end = start === -1 ? -1 : body.indexOf('</div>', start)
        if (start !== -1 && end !== -1) {
          body = `${body.slice(0, start)}${openTag}${frontmatterTableHtml}${body.slice(end)}`
        }
      }
    }
    // logDebug(pluginJson, body)

    // Make other changes to the HTML to cater for NotePlan-specific syntax
    lines = body.split('\n')
    const modifiedLines = []
    for (let line of lines) {
      const origLine = line

      // Display hashtags with .hashtag style
      line = convertHashtagsToHTML(line)

      // Display mentions with .attag style
      line = convertMentionsToHTML(line)

      // Display highlights with .highlight style
      line = convertHighlightsToHTML(line)

      // Replace [[notelinks]] (and [alias]([[title]]) forms) with underlined truncated display text
      const noteLinks = findNoteLinksForDisplay(line)
      for (const noteLink of noteLinks) {
        line = `${line.slice(0, noteLink.startIndex)}~${noteLink.displayText}~${line.slice(noteLink.startIndex + noteLink.fullMatch.length)}`
      }
      // Display underlining with .underlined style
      line = convertUnderlinedToHTML(line)

      // Remove any blockIDs
      line = line.replace(RE_SYNC_MARKER, '')

      if (line !== origLine) {
        logDebug('getNoteContentAsHTML', `modified {${origLine}} -> {${line}}`)
      }
      modifiedLines.push(line)
    }
    return applyTaskThemeInHtml(modifiedLines.join('\n'))
  } catch (error) {
    logError('getNoteContentAsHTML', error.message)
    return '<conversion error>'
  }
}

/**
 * This function creates the webkit console.log/error handler for HTML messages to get back to NP console.log
 * @returns {string} - the javascript (without a tag)
 */
export const getErrorBridgeCodeString = (): string => `
  // This is a bridge to get errors from the HTML window back to the NP console.log
  window.onerror = (msg, url, line, column, error) => {
      const message = {
        message: msg,
        url: url,
        line: line,
        column: column,
        error: JSON.stringify(error)
      }

      if (window.webkit) {
        window.webkit.messageHandlers.error.postMessage(message);
      } else {
        console.log("Error:", message);
      }
    };  `

/**
 * Remove selectors and props we know we will never use in CSS-to-JS
 * @author @dwertheimer
 * @param {any} themeObj
 * @returns {any}
 */
export function pruneTheme(themeObj: any): any {
  // remove selectors we know we will never use
  const selectorsToPrune = ['__orderedStyles', 'author']
  // any object that contains these keys will have these props erased
  const propsToPrune = ['regex', 'matchPosition', 'isMarkdownCharacter', 'isRevealOnCursorRange', 'isHiddenWithoutCursor', 'headIndent']
  Object.keys(themeObj).forEach((key) => {
    if (selectorsToPrune.includes(key)) {
      delete themeObj[key]
    } else {
      if (typeof themeObj[key] === 'object') {
        if (Array.isArray(themeObj[key]) && themeObj[key].length > 0) {
          themeObj[key] = themeObj[key].map(pruneTheme)
        } else {
          Object.keys(themeObj[key]).forEach((prop) => {
            if (propsToPrune.includes(prop)) {
              delete themeObj[key][prop]
            } else {
              themeObj[key][prop] = pruneTheme(themeObj[key][prop])
            }
            if (!themeObj[key][prop]) delete themeObj[key][prop]
          })
        }
      } else {
        if (propsToPrune.includes(key) || !themeObj[key] || themeObj[key] === '') {
          delete themeObj[key]
        }
      }
    }
    if (typeof themeObj[key] === 'object' && Object.keys(themeObj[key]).length === 0) delete themeObj[key]
  })
  if (typeof themeObj === 'object' && Object.keys(themeObj).length === 0) return null
  return themeObj
}

/**
 * Get the basic colors for CSS-in-JS
 * All code lifted from @jgclark CSS conversion above - thank you!
 * @author @dwertheimer
 * @param {any} themeJSON - theme file (e.g. theme.values) from Editor
 */
const getBasicColors = (themeJSON: any) => {
  if (!themeJSON) return {}
  return {
    backgroundColor: themeJSON.editor?.backgroundColor ?? '#1D1E1F',
    textColor: RGBColourConvert(themeJSON.editor?.textColor) ?? '#FFFFFF',
    h1: RGBColourConvert(themeJSON.styles?.title1?.color ?? '#CC6666'),
    h2: RGBColourConvert(themeJSON.styles?.title2?.color ?? '#E9C062'),
    h3: RGBColourConvert(themeJSON.styles?.title3?.color ?? '#E9C062'),
    h4: RGBColourConvert(themeJSON.styles?.title4?.color ?? '#E9C062'),
    tintColor: RGBColourConvert(themeJSON.editor?.tintColor) ?? '#E9C0A2',
    altColor: RGBColourConvert(themeJSON.editor?.altBackgroundColor) ?? (RGBColourConvert(themeJSON.editor?.altColor) || '#2E2F30'),
    baseFontSize: Number(DataStore.preference('fontSize')) ?? 14,
  }
}

/**
 * Get the current theme as a JSON string that can be passed to Javascript in the HTML window for CSS-in-JS styling
 * Mainly, we are doing this to get the Editor object with the core styles, but we can also get the custom styles (optionally)
 * @author @dwertheimer
 * @param {boolean} cleanIt - clean properties we know we won't use to save space (default: true, set to false for no pruning/cleaning)
 * @param {boolean} includeSpecificStyles - include the "styles" object with all the specific custom styles (default: false)
 * @returns {any} - object to be stringified or null if there are no styles to send
 */
export function getThemeJS(cleanIt: boolean = true, includeSpecificStyles: boolean = false): any {
  const theme = NotePlan.currentTheme || { ...Editor.currentTheme }
  // logDebug(pluginJson, `getThemeJS currentTheme="${theme?.name}"`)
  if (!includeSpecificStyles && theme?.values?.styles) delete theme.values.styles
  if (cleanIt) theme.values = pruneTheme(theme.values)
  if (!theme.values) {
    // clo(NotePlan.currentTheme || Editor.currentTheme, `getThemeJS currentTheme = "${theme?.name || ''}"`)
    throw 'No theme values found in theme, cannot continue'
  }
  theme.values.base = getBasicColors(theme.values)
  return theme
}

type ScriptObj = {
  // script code with or without <script> tags
  code: string,
  // script type (e.g. "text/babel" for React/JSX, or blank for "text/javascript")
  type?: string,
}

/**
 * Generate scripts string from array of strings or objects with code and type
 * Strings are assumed to be javascript
 * Use ScriptObj type to specify type (typically "text/babel" for React/JSX)
 * @author @dwertheimer
 * @param {string|ScriptObj | Array<string|ScriptObj>} scripts
 * @returns {string} the fully formed string with all the scripts
 * @tests exist
 */
export function generateScriptTags(scripts: string | ScriptObj | Array<string | ScriptObj>): string {
  if (!scripts || (!scripts?.length && typeof scripts !== 'object')) return ''
  const scriptsArr = Array.isArray(scripts) ? scripts : [scripts]
  const output = []
  scriptsArr.forEach((script) => {
    let hasScriptTag
    let scriptText = ''
    if (typeof script === 'string') {
      if (script !== '') {
        hasScriptTag = script.includes('<script')
        scriptText = hasScriptTag ? '' : '<script type="text/javascript">\n'
        scriptText += script
      }
    } else {
      const { code, type } = script || {}
      hasScriptTag = code.includes('<script')
      if (hasScriptTag && type !== 'text/javascript') {
        logError(pluginJson, `generateScriptTags script had <script tag and type:"${type || ''}" and value:"${code}" - this is not supported (send only the code)`)
      }
      scriptText += hasScriptTag ? '' : `<script type="${type ?? 'text/javascript'}">\n`
      scriptText += code
    }
    if (script !== '') scriptText += hasScriptTag ? '\n' : '\n</script>\n'
    output.push(scriptText)
  })
  return output.join('\n')
}

/**
 * Assemble/collate the HTML to use from its various parts.
 * @author @jgclark
 * @param {string} body
 * @param {HtmlWindowOptions} winOpts
 * @returns
 */
export function assembleHTMLParts(body: string, title: string, winOpts: HtmlWindowOptions): string {
  try {
    const fullHTML = []
    fullHTML.push('<!DOCTYPE html>') // needed to let emojis work without special coding
    fullHTML.push('<html>')
    fullHTML.push('<head>')
    fullHTML.push(`<title>${title}</title>`)
    fullHTML.push('<meta charset="utf-8">') // CRITICAL: Ensure UTF-8 encoding for Unicode characters (emojis, etc.)
    fullHTML.push(`<meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no, maximum-scale=1, viewport-fit=cover">`)
    const preScript = generateScriptTags(winOpts.preBodyScript ?? '')
    if (preScript !== '') {
      fullHTML.push(preScript) // dbw moved to top because we need the logging bridge to be loaded before any content which could have errors
    }
    fullHTML.push(winOpts.headerTags ?? '')
    fullHTML.push('<style type="text/css" title="Original Theme Styles">')
    // If generalCSSIn is empty, then generate it from the current theme. (Note: could extend this to save CSS from theme, and then check if it can be reused.)
    const generalCSS = winOpts.generalCSSIn && winOpts.generalCSSIn !== '' ? winOpts.generalCSSIn : generateCSSFromTheme('')
    fullHTML.push(generalCSS)
    fullHTML.push(winOpts.specificCSS ?? '')
    fullHTML.push('</style>')
    fullHTML.push('</head>')
    fullHTML.push(winOpts.bodyOptions ? `\n<body ${winOpts.bodyOptions}>` : `\n<body>`)
    fullHTML.push(body)
    fullHTML.push('\n</body>')
    const postScript = generateScriptTags(winOpts.postBodyScript ?? '')
    if (postScript !== '') {
      fullHTML.push(postScript)
    }
    fullHTML.push('</html>')
    const fullHTMLStr = fullHTML.join('\n')
    return fullHTMLStr
  } catch (err) {
    logError(pluginJson, err.message)
    return ''
  }
}

/**
 * Helper function to construct HTML and decide how and where to show it in a window.
 * Automatically provides the user's current NP theme through a complex them-to-CSS translation process.
 * Most data comes via an opts object, to ease future expansion.
 * Supports running as "main window" (i.e. in Editor) on all platforms, as modal windows on all platforms, and as floating windows on macOS.
 * Adds ability to automatically display floating windows at the last position and size that the user had left them at. To enable this:
 * - set opts.reuseUsersWindowRect to true
 * - supply a opts.customId to distinguish which window this is to the plugin (e.g. 'review-list'). I suggest this is lower-case-with-dashes. (If customId not passed, it will fall back to using opts.windowTitle instead.)
 * - (optional) still supply default opts.width and opts.height to use the first time
 * Under the hood it saves the windowRect to local preference "<plugin.id>.<customId>".
 * Note: Could allow for style file via saving arbitrary data file, and have it triggered on theme change.
 * @author @jgclark
 * @param {string} body
 * @param {HtmlWindowOptions} opts
 */
export async function showHTMLV2(body: string, opts: HtmlWindowOptions): Promise<boolean> {
  try {
    const screenWidth = NotePlan.environment.screenWidth
    const screenHeight = NotePlan.environment.screenHeight
    logDebug(
      'HTMLView / showHTMLV2',
      `starting with customId ${opts.customId ?? ''} and reuseUsersWindowRect ${String(opts.reuseUsersWindowRect) ?? '??'} for screen dimensions ${screenWidth}x${screenHeight}`,
    )

    // Assemble the parts of the HTML into a single string
    const fullHTMLStr = assembleHTMLParts(body, opts.windowTitle ?? '', opts)

    // Ensure we have a window ID to use
    const cId = opts.customId ?? opts.windowTitle ?? 'fallback'

    // If wanted, write the HTML to a file early so we have a copy even if opening the window throws.
    // Saved to Plugins/Data/<Plugin> folder, not a user-accessible Note.
    if (opts.savedFilename != null && opts.savedFilename !== '') {
      const thisFilename = opts.savedFilename ?? ''
      const filenameWithoutSpaces = thisFilename.split(' ').join('') ?? ''
      const res = DataStore.saveData(fullHTMLStr, filenameWithoutSpaces, true)
      if (res) {
        logDebug('showHTMLV2', `- Saved copy of HTML for '${opts.windowTitle ?? '?'}' to ${thisFilename}`)
      } else {
        logError('showHTMLV2', `- Couldn't save resulting HTML for '${opts.windowTitle ?? '?'}' to ${thisFilename}.`)
      }
    }

    // Before showing anything, see if the window is already open, and if so save its x/y/w/h (if requested)
    if (isHTMLWindowOpen(cId)) {
      logDebug('showHTMLV2', `Window is already open, and will save its x/y/w/h`)
      storeWindowRect(cId)
    }

    // Decide which of the appropriate functions to call
    if (opts.makeModal) {
      logDebug('showHTMLV2', `Using modal 'sheet' view for ${NotePlan.environment.buildVersion} build on ${NotePlan.environment.platform}`)
      HTMLView.showSheet(fullHTMLStr, opts.width, opts.height)
      return true
    } else {
      // Make a non-modal window (either floating or in main window; this gets decided below)
      let winOptions: HtmlWindowOptions = {}

      // First set to the values set in the opts object, using x/y/w/h if available, or if not, then use paddingWidth/paddingHeight to fill the screen other than this padding.
      winOptions = ({
        x: opts.x ?? (screenWidth - (screenWidth - (opts.paddingWidth ?? 0) * 2)) / 2,
        y: opts.y ?? (screenHeight - (screenHeight - (opts.paddingHeight ?? 0) * 2)) / 2,
        width: opts.width ?? screenWidth - (opts.paddingWidth ?? 0) * 2,
        height: opts.height ?? screenHeight - (opts.paddingHeight ?? 0) * 2,
        shouldFocus: opts.shouldFocus,
        id: cId, // TODO: don't need both ... but trying to work out which is the current one for the API
        windowId: cId,
      }: HtmlWindowOptions)

      // Now override with saved x/y/w/h for this window if wanted, and if available
      if (opts.reuseUsersWindowRect && cId) {
        // logDebug('showHTMLV2', `- Trying to use user's saved Rect from pref for ${cId}`)
        const storedRect = getStoredWindowRect(cId)
        if (storedRect) {
          winOptions = ({
            x: storedRect.x,
            y: storedRect.y,
            width: storedRect.width,
            height: storedRect.height,
            shouldFocus: opts.shouldFocus,
            id: cId, // TODO: don't need both ... but trying to work out which is the current one for the API
            windowId: cId,
          }: HtmlWindowOptions)
          logDebug('showHTMLV2', `- Read user's saved Rect from pref from ${cId}`)
        }
      }
      // clo(winOptions, 'showHTMLV2 using winOptions:')

      // Test to see if requested window dimensions would exceed screen dimensions; if so reduce them accordingly
      logDebug('showHTMLV2', `- screen dimensions are ${String(screenWidth)} x ${String(screenHeight)} for device ${NotePlan.environment.machineName}`)
      if (winOptions.width > screenWidth) {
        logDebug('showHTMLV2', `- Constrained width from ${String(winOptions.width)} to ${String(screenWidth)}`)
        ;(winOptions: any).width = screenWidth - defaultBorderWidth * 2
      }
      if (winOptions.height > screenHeight) {
        logDebug('showHTMLV2', `- Constrained height from ${String(winOptions.height)} to ${String(screenHeight)}`)
        ;(winOptions: any).height = screenHeight - defaultBorderWidth * 2
      }

      // Check window will be visible on screen and if not, move accordingly
      if (winOptions?.x && winOptions.x < 0) {
        ;(winOptions: any).x = 0
      }
      if (winOptions?.y && winOptions.y < 0) {
        ;(winOptions: any).y = 0
      }

      let win: HTMLView | TEditor | false
      let success: boolean = false
      logDebug('showHTMLV2', `- NotePlan build ${NotePlan.environment.buildVersion} on platform ${NotePlan.environment.platform}`)
      logDebug('showHTMLV2', `- opts.showInMainWindow: ${String(opts.showInMainWindow)} and usersVersionHas('showInMainWindow'): ${String(usersVersionHas('showInMainWindow'))}`)

      // Decided what type of window to use.
      // - If macOS v3.20.0 or later, then choice of main/split/new, otherwise show in floating window.
      // - If iPadOS or iOS in v3.20.1 or later, then force main, otherwise show in floating window, which will be modal.
      let useMainWindow = false
      if ((opts.showInMainWindow && NotePlan.environment.platform === 'macOS' && usersVersionHas('showInMainWindow')) ||
        (NotePlan.environment.platform === 'iPadOS' || NotePlan.environment.platform === 'iOS' && usersVersionHas('showInMainWindowOniOS'))) {
        useMainWindow = true
      }
      if (useMainWindow) {
        // Split window only available on macOS
        ;(winOptions: any).splitView = 'splitView' in opts && NotePlan.environment.platform === 'macOS' ? opts.splitView : false
        ;(winOptions: any).icon = 'icon' in opts ? opts.icon : ''
        ;(winOptions: any).iconColor = 'iconColor' in opts ? opts.iconColor : ''
        ;(winOptions: any).autoTopPadding = 'autoTopPadding' in opts ? opts.autoTopPadding : true
        ;(winOptions: any).showReloadButton = 'showReloadButton' in opts ? opts.showReloadButton : false
        ;(winOptions: any).reloadPluginID = ("reloadPluginID" in opts) ? opts.reloadPluginID : ''
        ;(winOptions: any).reloadCommandName = ("reloadCommandName" in opts) ? opts.reloadCommandName : ''

        // Title must be non-empty: an empty string becomes "Untitled" in NotePlan's main-window chrome.
        // Pass both id and customId so the view reuses sidebarView.windowID when present.
        const mainWindowTitle = opts.windowTitle || cId || 'NotePlan'
        logDebug('showHTMLV2', `- Showing in main window titled '${mainWindowTitle}' with options: ${JSON.stringify(winOptions)}`)
        const mainWindowSpecificOptions = {
          id: cId,
          customId: cId,
          splitView: opts.splitView,
          icon: opts.icon,
          iconColor: opts.iconColor,
          autoTopPadding: opts.autoTopPadding,
          showReloadButton: opts.showReloadButton,
          reloadPluginID: opts.reloadPluginID,
          reloadCommandName: opts.reloadCommandName,
        }
        const mainWindowResult = await HTMLView.showInMainWindow(fullHTMLStr, mainWindowTitle, mainWindowSpecificOptions)
        if (mainWindowResult && mainWindowResult.success) {
          success = true
          logDebug('showHTMLV2', `- Main view window opened successfully with ID '${mainWindowResult.windowID || ''}'`)
          win = getWindowFromCustomId(mainWindowResult.windowID)
        }
      } else {
        logDebug('showHTMLV2', `- Showing in floating window with options: ${JSON.stringify(winOptions)}`)
        win = await HTMLView.showWindowWithOptions(fullHTMLStr, opts.windowTitle ?? '', winOptions)
        if (win) {
          logDebug('showHTMLV2', `- Window opened successfully with ID '${win.id}'`)
          success = true
        }
      }

      // Note: the customId for this window is set by NP.
      // Double-check: read back from the window itself
      if (win) {
        logDebug('showHTMLV2', `- Window has customId:'${win?.customId || ''}' / id:"${win?.id || ''}" / success:${String(success)}`)
        return success
      } else {
        logWarn('showHTMLV2', `- Window customID not found after opening. Win: ${JSP(win)}`)
        return false
      }
    }
  } catch (error) {
    logError('HTMLView / showHTMLV2', error.message)
    return false
  }
}

/**
 * Draw (animated) percent ring with the number in the middle.
 * If 'textToShow' is given then use this instead of the percentage.
 * Note: harder than it looks to change text color: see my contribution at https://stackoverflow.com/questions/17466707/how-to-apply-a-color-to-a-svg-text-element/73538662#73538662 when I worked out how.
 * Note: It needs to be followed by call to JS function setPercentRing() to set the ring's state.
 * @param {number} percent 0-100
 * @param {string?} color for ring and text (as colour name or #RGB)
 * @param {string?} textToShow inside ring (which can be different from just the percent)
 * @param {ID} string identifier for this ring (unique within the HTML page)
 * @returns {string} SVG code to insert in HTML
 */
export function makeSVGPercentRing(percent: number, color: string, textToShow: string, ID: string): string {
  return `<svg id="pring${ID}" class="percent-ring" height="200" width="200" viewBox="0 0 100 100" onload="setPercentRing(${percent}, 'pring${ID}');">
    <circle class="percent-ring-circle" stroke="${color}" stroke-width=12% fill="transparent" r=40% cx=50% cy=50% />
    <g class="circle-percent-text" color=${color}>
    <text class="circle-percent-text" x=50% y=53% dominant-baseline="middle" text-anchor="middle" fill="currentcolor" stroke="currentcolor">${textToShow}</text>
    </g>
  </svg>`
}

/**
 * Draw pause icon (adapted on https://www.svgrepo.com/svg/135248/pause)
 * Note: not animated, and doesn't need any following call to activate.
 * @returns {string} SVG code to insert in HTML
 */
export function makeSVGPauseIcon(): string {
  return `<svg id="pause" x="0px" y="0px"
	 viewBox="0 0 58 58" style="enable-background:new 0 0 58 58;" xml:space="preserve"><circle style="fill:#979797;" cx="29" cy="29" r="29"/><g><rect x="17" y="18" style="fill:#FFFFFF;" width="8" height="22"/></g><g><rect x="33" y="18" style="fill:#FFFFFF;" width="8" height="22"/></g></svg>`
}

/**
 * Create an interpolated colour from red (0%) to green (100%), passing through yellow.
 * Note: not using quite pure red to pure green, to make it less harsh, and spending more time from red to yellow than yellow to green, to make it look better.
 * Tweaked from https://stackoverflow.com/a/6394340/3238281
 * @param {number} percent
 * @returns {string} #RRGGBB value
 */
export function redToGreenInterpolation(percent: number): string {
  // Work out colour ranges from nearly pure red to nearly full green, passing through yellow
  const red = (percent > 60 ? 1 - (2 * (percent - 60)) / 100.0 : 1.0) * 223
  const green = (percent > 40 ? 1.0 : (2 * percent) / 100.0) * 187 // 223
  const blue = Math.abs(50.0 - percent) // add some blue increasingly at both red and green ends
  return rgbToHex(Math.round(red), Math.round(green), Math.round(blue))
}

/**
 * Create '#RRGGBB' string from RGB values each from 0-255
 * From https://stackoverflow.com/a/5624139/3238281
 * @param {number} r
 * @param {number} g
 * @param {number} b
 * @returns {string} #RRGGBB value
 */
export function rgbToHex(r: number, g: number, b: number): string {
  // eslint-disable-next-line prefer-template
  return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)
}

/**
 * Convert a Markdown link to HTML
 * @param {string} str
 * @returns {string} the new URL HTML anchor
 * @tests in jest file
 */
export function replaceMarkdownLinkWithHTMLLink(str: string): string {
  return str.replace(/\[(.*?)\]\((.*?)\)/gm, `<a href="$2">$1</a>`)
}

/**
 * Message action types
 * SET_TITLE - update the title of the HTML window (send {title: 'new title'} in the payload)
 * SHOW_BANNER - display a message in the top of the page (use the helper sendBannerMessage(pluginJson['plugin.id'],'message'))
 * SET_DATA - tell the HTML window to update its state with the data passed
 * RETURN_VALUE - the async return value of a call that came in fron the React Window to the Plugin
 */

/**
 * JavaScript that posts one message into the WebView.
 * The function must return a short string. With no return, `HTMLView.runJavaScript` never
 * resumes, so the plugin stays on that await. A failure toast then never reaches the
 * section refresh that the toast promised (Last Week stayed stale after a missing line).
 * Toasts and banners also defer `postMessage`. Running that handler inside `runJavaScript`
 * still never resumes, even when the script returns 'ok' (This Year, 2026-12-12).
 * `UPDATE_DATA` stays synchronous so a refresh is applied before the plugin continues.
 * @param {string} actionType
 * @param {string} doubleStringifiedPayload - JSON.stringify(JSON.stringify(payload))
 * @returns {string}
 */
export function buildHTMLWindowPostMessageJS(actionType: string, doubleStringifiedPayload: string): string {
  const deferPost = actionType === 'SHOW_TOAST' || actionType === 'REMOVE_TOAST' || actionType === 'SHOW_BANNER' || actionType === 'REMOVE_BANNER'
  const postLine = deferPost
    ? `setTimeout(function() { window.postMessage(messageObj, '*'); }, 0);`
    : `window.postMessage(messageObj, '*');`
  return `
      (function() {
        try {
          const payloadDataString = ${doubleStringifiedPayload};
          const payloadData = JSON.parse(payloadDataString);
          const messageObj = {
            type: '${actionType}',
            payload: payloadData
          };
          ${postLine}
          return 'ok';
        } catch (error) {
          console.error('sendToHTMLWindow: Error in postMessage:', error);
          return 'err';
        }
      })();
    `
}

/**
 * Send some data to the HTML window (to be written to globalSharedData) using postMessage message passing
 * Note: we can (and do) write to globalSharedData directly, but we should try to use this function
 * to do so, because it will allow us to use message passing to update the state in the HTML window
 * which gives us more visibility into what's happening on the HTML side
 * @param {string} windowId - the id of the window to send the message to (should be the same as the window's id attribute)
 * @param {string - see above} actionType - the reducer-type action to be dispatched (tells the app how to act on the data passed)
 * @param {any} data - the data to be passed to the app (and ultimately to be written to globalSharedData)
 * @param {string} updateInfo - the message to be sent to the app
 * @return {any} - 'ok' or 'err' from the WebView script (a missing return never resumes this await)
 * @author @dwertheimer
 */

export async function sendToHTMLWindow(windowId: string, actionType: string, data: any = {}, updateInfo: string = ''): Promise<any> {
  try {
    // If HTMLView API isn't available (older platforms / builds), quietly skip sending
    if (typeof HTMLView === 'undefined' || typeof HTMLView.runJavaScript !== 'function') {
      logWarn('sendToHTMLWindow', `HTMLView API is not available on this platform/build; skipping message "${actionType}" to HTML window`)
      return
    }

    const windowExists = isHTMLWindowOpen(windowId)
    if (!windowExists) logWarn(`sendToHTMLWindow`, `Window ${windowId} does not exist; setting NPWindowID = undefined`)
    // TEST: Not sure the comment about iphone/ipad is still relevant, but leaving it in for now.
    const windowIdToSend = windowExists ? windowId : undefined // for iphone/ipad you have to send undefined

    const dataWithUpdated = {
      ...data,
      ...{
        lastUpdated: {
          msg: `${actionType}${updateInfo ? ` ${updateInfo}` : ''}`,
          date: new Date().toLocaleString(),
        },
      },
      NPWindowID: windowExists ? windowId : undefined,
    }

    // Double-stringify approach (like getCallbackCodeString) to safely embed JSON in JavaScript
    // First stringify the data, then stringify that string again for safe embedding
    const stringifiedPayload = JSON.stringify(dataWithUpdated)
    const doubleStringified = JSON.stringify(stringifiedPayload)

    const jsCodeToExecute = buildHTMLWindowPostMessageJS(actionType, doubleStringified)
    const result = await HTMLView.runJavaScript(jsCodeToExecute, windowIdToSend)
    return result
  } catch (error) {
    logError(pluginJson, `Bridge::sendToHTMLWindow: ${error.message}`)
  }
}

/**
 * Get the current state of globalSharedData from the HTML window (SHARED DATA MUST BE OBJECTS)
 * Returns actual object or undefined if the global var doesn't exist (along with some noisy log errors)
 * See notes above
 * NOTE: this function should only be called after the window has fully set up, the global var has been set
 * @author @dwertheimer
 * @param {string} varName - the name of the global variable to be updated (by default "globalSharedData")
 * @param {string} windowId - the id of the window to send the message to (should be the same as the window's id attribute)
 * @returns {Object} - the current state of globalSharedData
 */
export async function getGlobalSharedData(windowId: string, varName: string = 'globalSharedData'): Promise<any> {
  try {
    // If HTMLView API isn't available (older platforms / builds, or JSContext without NotePlan globals), skip quietly
    if (typeof HTMLView === 'undefined' || typeof HTMLView.runJavaScript !== 'function') {
      logWarn('getGlobalSharedData', `HTMLView API is not available; cannot read '${varName}' from window '${windowId}'`)
      return undefined
    }
    // logDebug(pluginJson, `getGlobalSharedData getting var '${varName}' from window ID '${windowId}'`)
    const currentValue = await HTMLView.runJavaScript(`${varName};`, windowId)
    // if (currentValue !== undefined) logDebug(`getGlobalSharedData`, `got ${varName}: ${JSON.stringify(currentValue)}`)
    return currentValue
  } catch (error) {
    logError(pluginJson, JSP(error))
  }
}

/**
 * Check to see if the theme has changed since we initially drew the window
 * This can happen when your computer goes from light to dark mode or you change the theme.
 * Note: if/when we get a themeChanged trigger, then this can be simplified.
 * Note: assumes you have a field in pluginData called themeName.
 * @param {string} windowID - The ID of the window to check.
 * @param {string} overrideThemeName (optional) - The theme name to check against. If not provided, the current Editor theme will be used.
 * @returns {Promise<boolean>} - true if the theme has changed, false otherwise.
 */
export async function themeHasChanged(windowID: string, overrideThemeName?: string): Promise<boolean> {
  // Read only themeName. Returning the whole globalSharedData object from a WebView-invoked
  // command never resumes, so every later section refresh (including after a move) was skipped.
  let themeInWindow = ''
  try {
    if (typeof HTMLView === 'undefined' || typeof HTMLView.runJavaScript !== 'function') {
      logWarn('themeHasChanged', `HTMLView API is not available; skipping theme check for window '${windowID}'`)
      return false
    }
    const value = await HTMLView.runJavaScript(
      `(typeof globalSharedData !== 'undefined' && globalSharedData && globalSharedData.pluginData && globalSharedData.pluginData.themeName) ? String(globalSharedData.pluginData.themeName) : ''`,
      windowID,
    )
    themeInWindow = value == null ? '' : String(value)
  } catch (error) {
    logWarn('themeHasChanged', `Could not read themeName from window '${windowID}': ${error.message}`)
    return false
  }
  if (!themeInWindow) {
    logWarn('themeHasChanged', `No themeName in window '${windowID}'; skipping theme check`)
    return false
  }

  const notePlanThemeName = typeof NotePlan !== 'undefined' && NotePlan.currentTheme ? NotePlan.currentTheme.name : null
  const editorThemeName = typeof Editor !== 'undefined' && Editor.currentTheme ? Editor.currentTheme.name : null
  const currentTheme = overrideThemeName ? overrideThemeName : notePlanThemeName || editorThemeName

  if (!currentTheme) {
    logError('themeHasChanged', `Could not find currentTheme: "${String(currentTheme)}", overrideThemeName: "${overrideThemeName || ''}", themeInReactWindow: "${themeInWindow}"`)
    return false
  }
  if (currentTheme !== themeInWindow) {
    logDebug('themeHasChanged', `theme changed from "${themeInWindow}" to "${currentTheme}"`)
    return true
  }
  return false
}

/**
 * Generally, we will try not to update the global shared object directly, but instead use message passing to let React update the state. But there will be times we need to update the state from here (e.g. when we hit limits of message passing).
 * @author @dwertheimer
 * @param {string} windowId - the id of the window to send the message to (should be the same as the window's id attribute)
 * @param {any} data - the full object to be written to globalSharedData (SHARED DATA MUST BE OBJECTS)
 * @param {boolean} mergeData - if true (default), will merge the new data with the existing data, if false, will fully overwrite
 * @param {string} varName - the name of the global variable to be updated (by default "globalSharedData")
 * @returns {any} 'ok' from the WebView script. The script must not return `data`: a large object never resumes this await.
 */
export async function updateGlobalSharedData(windowId: string, data: any, mergeData: boolean = true, varName: string = 'globalSharedData'): Promise<any> {
  if (typeof HTMLView === 'undefined' || typeof HTMLView.runJavaScript !== 'function') {
    logWarn('updateGlobalSharedData', `HTMLView API is not available; cannot update '${varName}' in window '${windowId}'`)
    return undefined
  }
  let newData
  if (mergeData) {
  // Only read back from the WebView when merging. A full replace already has the payload;
  // getGlobalSharedData serializes the whole window state and can hang after a large UPDATE_DATA.
    const currentData = await getGlobalSharedData(windowId, varName)
    if (currentData === undefined) {
      logDebug(`updateGlobalSharedData`, `Variable ${varName} was not defined (creating it now)...ignore the WebView error above ^^^`)
      // `let name = {}` returns nothing, so runJavaScript would not resume. Assign and return 'ok'.
      await HTMLView.runJavaScript(`(function(){ ${varName} = {}; return 'ok'; })();`, windowId)
      newData = { ...data }
    } else {
      newData = { ...currentData, ...data }
    }
  } else {
    newData = data
  }
  // logDebug(`updateGlobalSharedData`, `writing globalSharedData (merged=${String(mergeData)}) to ${JSON.stringify(newData)}`)
  // JSON.stringify output is valid JS literal syntax; do NOT use JSON.parse(${JSON.stringify(...)}) — that
  // inlines an object literal so JSON.parse receives an Object and throws ("[object Object]" is not valid JSON).
  // An assignment expression returns the object. Returning that object does not resume. Return 'ok' instead.
  const code = `(function(){ ${varName} = ${JSON.stringify(newData)}; return 'ok'; })();`
  // Note: following turned off as can be very verbose
  // logDebug(pluginJson, `updateGlobalSharedData code=\n${code}\n`)
  // logDebug(pluginJson, `updateGlobalSharedData: ${varName} assigned via JSON literal (not JSON.parse(interpolation))`)
  return await HTMLView.runJavaScript(code, windowId)
}

/**
 * Send a warning message to the HTML window (displays a warning message at the top of page). Takes various parameters. Newer version that allows for more easier specifiation of message severity level.
 * @param {string} windowId - the id of the window to send the message to (should be the same as the window's id attribute)
 * @param {string} message - the message to be displayed
 * @param {string} type - the type of the message: 'INFO', 'WARN', 'ERROR', or 'REMOVE'
 * @param {number} timeout (optional) - the number of milliseconds to wait before the message disappears
 */
export async function sendBannerMessage(windowId: string, message: string, type: string, timeout: number = NaN): Promise<any> {
  logDebug(`sendBannerMessage`, `message: ${message}, type: ${type}, timeout: ${timeout}`)
  if (type === 'REMOVE') {
    return await sendToHTMLWindow(windowId, 'REMOVE_BANNER', {}, '')
  }

  let colorClass = 'color-error'
  let borderClass = 'border-error'
  let icon = 'fa-regular fa-circle-exclamation'
  switch (type) {
    case 'INFO':
      colorClass = 'color-info'
      borderClass = 'border-info'
      icon = 'fa-regular fa-circle-info'
      break
    case 'WARN':
      colorClass = 'color-warn'
      borderClass = 'border-warn'
      icon = 'fa-regular fa-triangle-exclamation'
      break
  }
  logDebug(`sendBannerMessage`, `colorClass: ${colorClass}, borderClass: ${borderClass}, icon: ${icon}`)
  return await sendToHTMLWindow(windowId, 'SHOW_BANNER', { type, msg: message, color: colorClass, border: borderClass, icon, timeout }, '')
}

/**
 * Send a toast notification to the HTML window (top-right, auto-dismisses when timeout > 0).
 * Root derives color/border/icon from `type` when those fields are omitted.
 * @param {string} windowId - the id of the window to send the message to
 * @param {string} message - the message to be displayed
 * @param {string} type - 'INFO' | 'WARN' | 'ERROR' | 'SUCCESS' | 'REMOVE'
 * @param {number} timeout - milliseconds before auto-dismiss (default 3000; use 0 to keep until closed)
 */
export async function sendToastMessage(windowId: string, message: string, type: string = 'INFO', timeout: number = 3000): Promise<any> {
  logDebug(`sendToastMessage`, `message: ${message}, type: ${type}, timeout: ${timeout}`)
  if (type === 'REMOVE') {
    return await sendToHTMLWindow(windowId, 'REMOVE_TOAST', {}, '')
  }
  return await sendToHTMLWindow(windowId, 'SHOW_TOAST', { type, msg: message, timeout }, '')
}

/**
 * add basic ***bolditalic*** styling
 * add basic **bold** or __bold__ styling
 * add basic *italic* or _italic_ styling
 * In each of these, if the text is within a URL, don't add the ***bolditalic*** or **bold** or *italic* styling
 * @param {string} input
 * @returns
 */
export function convertBoldAndItalicToHTML(input: string): string {
  let output = input
  const RE_URL = new RegExp(/https?:\/\/(www\.)?[-a-zA-Z0-9@:%._\+~#=]{1,256}\.[a-zA-Z0-9()]{1,6}\b([-a-zA-Z0-9()@:%_\+.~#?&//=]*)/, 'g')
  const urls = input.match(RE_URL) ?? []
  // clo(urls, 'urls')

  // start with ***bolditalic*** styling
  const RE_BOLD_ITALIC_PHRASE = new RegExp(/\*\*\*\b(.*?)\b\*\*\*/, 'g')
  const BIMatches = output.match(RE_BOLD_ITALIC_PHRASE)
  if (BIMatches) {
    // clo(BIMatches, 'BIMatches')
    const filteredMatches = BIMatches.filter((match) => {
      const index = input.indexOf(match)
      return !urls.some((url) => input.indexOf(url) < index && input.indexOf(url) + url.length > index)
    })
    for (const match of filteredMatches) {
      // logDebug('convertBoldAndItalicToHTML', `- making bold-italic with [${String(match)}]`)
      output = output.replace(match, `<b><em>${match.slice(3, match.length - 3)}</em></b>`)
    }
  }

  // add basic **bold** or __bold__ styling
  // Use word boundaries for underscore-based bold formatting to ignore underscores in middle of words
  const RE_BOLD_PHRASE = new RegExp(/(\*\*|\b__)([^_*]+?)\1/, 'g')
  const boldMatches = output.match(RE_BOLD_PHRASE)
  if (boldMatches) {
    // clo(boldMatches, 'boldMatches')
    const filteredMatches = boldMatches.filter((match) => {
      const index = input.indexOf(match)
      return !urls.some((url) => input.indexOf(url) < index && input.indexOf(url) + url.length > index)
    })
    for (const match of filteredMatches) {
      // logDebug('convertBoldAndItalicToHTML', `- making bold with [${String(match)}]`)
      output = output.replace(match, `<b>${match.slice(2, match.length - 2)}</b>`)
    }
  }

  // add basic *italic* or _italic_ styling
  // Note: uses a simplified regex that needs to come after bold above
  // Use word boundaries for underscore-based italic formatting to ignore underscores in middle of words
  const RE_ITALIC_PHRASE = new RegExp(/(\*|\b_)([^*]+?)\1/, 'g')
  const italicMatches = output.match(RE_ITALIC_PHRASE)
  if (italicMatches) {
    // clo(italicMatches, 'italicMatches')
    const filteredMatches = italicMatches.filter((match) => {
      const index = input.indexOf(match)
      return !urls.some((url) => input.indexOf(url) < index && input.indexOf(url) + url.length > index)
    })
    for (const match of filteredMatches) {
      // logDebug('convertBoldAndItalicToHTML', `- making italic with [${String(match)}]`)
      output = output.replace(match, `<em>${match.slice(1, match.length - 1)}</em>`)
    }
  }
  // logDebug('convertBoldAndItalicToHTML', `-> ${output}`)
  return output
}

/**
 * Compute display text for a NotePlan note link.
 * Order: use alias if present; else drop `#heading` from title; then truncate over maxLength with ….
 * NotePlan alias syntax is `[alias]([[wiki-link]])` (see help.noteplan.co/article/179-link-alias).
 * @param {string} noteTitleInner - content inside [[...]], e.g. "Title#Heading"
 * @param {string} alias - optional display alias from [alias]([[...]])
 * @param {number} maxLength - max chars before appending … (default 50)
 * @returns {string}
 */
export function getNoteLinkDisplayText(noteTitleInner: string, alias: string = '', maxLength: number = NOTE_LINK_DISPLAY_MAX_LENGTH): string {
  const aliasTrimmed = alias.trim()
  let text = aliasTrimmed !== '' ? aliasTrimmed : noteTitleInner.split('#')[0]
  if (text.length > maxLength) {
    text = `${text.slice(0, maxLength)}…`
  }
  return text
}

/**
 * Find NotePlan note links in a string, including aliased form [alias]([[title]]).
 * Plain [[...]] matches that sit inside an aliased match are skipped.
 * Results are sorted by startIndex descending so callers can replace from the end safely.
 * @param {string} input
 * @param {number} maxLength - passed through to getNoteLinkDisplayText
 * @returns {Array<TNoteLinkForDisplay>}
 */
export function findNoteLinksForDisplay(input: string, maxLength: number = NOTE_LINK_DISPLAY_MAX_LENGTH): Array<TNoteLinkForDisplay> {
  const results: Array<TNoteLinkForDisplay> = []
  const coveredRanges: Array<{ start: number, end: number }> = []

  const aliasedRE = /\[([^\]]+)\]\(\[\[([^\]]+)\]\]\)/g
  let match = aliasedRE.exec(input)
  while (match) {
    const fullMatch = match[0]
    const alias = match[1] ?? ''
    const noteTitleInner = match[2] ?? ''
    const startIndex = match.index
    const end = startIndex + fullMatch.length
    coveredRanges.push({ start: startIndex, end })
    results.push({
      fullMatch,
      noteTitleInner,
      alias,
      displayText: getNoteLinkDisplayText(noteTitleInner, alias, maxLength),
      startIndex,
    })
    match = aliasedRE.exec(input)
  }

  const plainRE = /\[\[([^\]]+)\]\]/g
  match = plainRE.exec(input)
  while (match) {
    const fullMatch = match[0]
    const noteTitleInner = match[1] ?? ''
    const startIndex = match.index
    const end = startIndex + fullMatch.length
    const alreadyCovered = coveredRanges.some((range) => startIndex >= range.start && end <= range.end)
    if (!alreadyCovered) {
      results.push({
        fullMatch,
        noteTitleInner,
        alias: '',
        displayText: getNoteLinkDisplayText(noteTitleInner, '', maxLength),
        startIndex,
      })
    }
    match = plainRE.exec(input)
  }

  return results.sort((a, b) => b.startIndex - a.startIndex)
}

/**
 * Simplify NP event links, showing them as NotePlan does: a calendar icon, then the event's title in a box, with a dot in the calendar's colour.
 * They have the form `![📅](2023-01-13 18:00:::F9766457-9C4E-49C8-BC45-D8D821280889:::NA:::Contact X about Y:::#63DA38)`
 * The dot, box and icon colour come from the `.event-link` rules in generateCSSFromTheme().
 * @param {string} input
 * @returns {string}
 */
export function simplifyNPEventLinksForHTML(input: string): string {
  try {
    return input.replace(
      new RegExp(RE_EVENT_LINK.source, 'g'),
      (_match, eventTitle, eventColor) =>
        `<i class="fa-regular fa-calendar event-link-icon"></i> <span class="event-link" style="--event-color: ${eventColor}">${eventTitle}</span>`,
    )
  } catch (error) {
    logError(pluginJson, `simplifyNPEventLinksForHTML: ${error.message}`)
    return input
  }
}

// Simplify embedded images of the form ![image](...) by replacing with an icon.
// (This also helps remove false positives for ! priority indicator)
export function simplifyInlineImagesForHTML(input: string): string {
  try {
    let output = input
    const captures = output.match(/!\[image\]\([^\)]+\)/g)
    if (captures) {
      // clo(captures, 'results from embedded image match:')
      for (const capture of captures) {
        // logDebug(`simplifyInlineImagesForHTML`, capture)
        output = output.replace(capture, `<i class="fa-regular fa-image"></i> `)
        // logDebug(`simplifyInlineImagesForHTML`, `-> ${output}`)
      }
    }
    // logDebug('simplifyInlineImagesForHTML', `{${input}} -> {${output}}`)
    return output
  } catch (error) {
    logError(pluginJson, `simplifyInlineImagesForHTML: ${error.message}`)
    return input
  }
}

/**
 * Display hashtags with .hashtag style. Now includes multi-part hashtags (e.g. #one/two/three)
 * Ignores hashtag-like strings in URLs, markdown links, and event links.
 * Now also ignores CSS style definitions (e.g.`style="color: #1BADF8"`)
 * Note: need to make only one capture group, and use 'g'lobal flag.
 * @param {string} input
 * @returns {string}
 */
export function convertHashtagsToHTML(input: string): string {
  try {
    // const RE_HASHTAG_G = new RegExp(/(\s|^|\"|\'|\(|\[|\{)(?!#[\d[:punct:]]+(\s|$))(#([^[:punct:]\s]|[\-_\/])+?\(.*?\)|#([^[:punct:]\s]|[\-_\/])+)/, 'g') // regex from @EduardMe's file
    // const RE_HASHTAG_G = new RegExp(/(\s|^|\"|\'|\(|\[|\{)(?!#[\d\'\"]+(\s|$))(#([^\'\"\s]|[\-_\/])+?\(.*?\)|#([^\'\"\s]|[\-_\/])+)/, 'g') // regex from @EduardMe's file without :punct:
    // now copes with Unicode characters, with help from https://stackoverflow.com/a/74926188/3238281
    const RE_HASHTAG_G = new RegExp(/\B(?:#|＃)((?![\p{N}_\/\-]+(?:$|\s|\b))(?:[\p{L}\p{M}\p{N}_\/\-]{1,60}))/, 'gu')
    const matches = input.match(RE_HASHTAG_G)
    let output = input
    if (matches) {
      // logDebug('convertHashtagsToHTML', `results from hashtag matches: ${String(matches)}`)
      for (const match of matches) {
        // logDebug('convertHashtagsToHTML', `- match: ${String(match)}`)
        if (
          isTermInNotelinkOrURI(match, output) ||
          isTermInMarkdownPath(match, output) ||
          isTermInEventLinkHiddenPart(match, output) ||
          isTermInStyleAttribute(match, output)
        ) {
          continue
        }
        output = output.replace(match, `<span class="hashtag">${match}</span>`)
      }
    }
    // logDebug('convertHashtagsToHTML', `{${input}} -> {${output}}`)
    return output
  } catch (error) {
    logError(pluginJson, `convertHashtagsToHTML: ${error.message}`)
    return input
  }
}

/**
 * Skip hashtag conversion when #term appears inside an HTML style="..." attribute
 * (reminder marker lozenges, inline colour styles, var(..., #hex) fallbacks, etc.).
 * @param {string} term - matched hashtag including leading #
 * @param {string} input
 * @returns {boolean}
 */
function isTermInStyleAttribute(term: string, input: string): boolean {
  const styleAttrs = input.match(/style="[^"]*"/g)
  if (!styleAttrs) {
    return false
  }
  return styleAttrs.some((attr) => attr.includes(term))
}

/**
 * Display mentions with .attag style. Now includes also parts in brackets directly after it.
 * Ignores mention-like strings in URLs, markdown links, and event links.
 * Note: need to make only one capture group, and use 'g'lobal flag.
 * @param {string} input
 * @returns {string}
 */
export function convertMentionsToHTML(input: string): string {
  try {
    let output = input
    // regex from @EduardMe's file
    // const RE_MENTION_G = new RegExp(/(\s|^|\"|\'|\(|\[|\{)(?!@[\d[:punct:]]+(\s|$))(@([^[:punct:]\s]|[\-_\/])+?\(.*?\)|@([^[:punct:]\s]|[\-_\/])+)/, 'g')
    // regex from @EduardMe's file, without [:punct:]
    // const RE_MENTION_G = new RegExp(/(\s|^|\"|\'|\(|\[|\{)(?!@[\d\`\"]+(\s|$))(@([^\`\"\s]|[\-_\/])+?\(.*?\)|@([^\`\"\s]|[\-_\/])+)/, 'g')
    // now copes with Unicode characters, with help from https://stackoverflow.com/a/74926188/3238281
    const RE_MENTION_G = new RegExp(/\B@((?![\p{N}_]+(?:$|\s|\b))(?:[\p{L}\p{M}\p{N}_\/\-]{1,60})(\(.*?\))?)/, 'gu')
    const matches = input.match(RE_MENTION_G)
    if (matches) {
      // logDebug('convertMentionsToHTML', `results from mention matches: ${String(matches)}`)
      for (const match of matches) {
        // logDebug('convertMentionsToHTML', `- match: ${String(match)}`)
        if (isTermInNotelinkOrURI(match, output) || isTermInMarkdownPath(match, output) || isTermInEventLinkHiddenPart(match, output)) {
          continue
        }
        output = output.replace(match, `<span class="attag">${match}</span>`)
      }
    }
    // logDebug('convertMentionsToHTML', `{${input}} -> {${output}}`)
    return output
  } catch (error) {
    logError(pluginJson, `convertMentionsToHTML: ${error.message}`)
    return input
  }
}

/**
 * Turn an `@repeat(...)` token into a span: a Font Awesome repeat icon, then the `(...)` text.
 * Uses `.attag` so it takes the same colour as tags and mentions.
 * Callers should apply this before `convertMentionsToHTML`, which would otherwise wrap the whole `@repeat(...)` as a plain mention.
 * @param {string} repeatStr - full token, e.g. `@repeat(+1w)` or `@repeat(1m, 2026-10-01)`
 * @returns {string} HTML span, or the original string when it is not an `@repeat(...)` token
 */
export function makeRepeatMarkerHTML(repeatStr: string): string {
  try {
    const match = repeatStr.match(/^@repeat(\(.*\))$/)
    if (!match) {
      return repeatStr
    }
    const parenText = match[1]
    return `<span class="attag repeatMarker"><i class="fa-regular fa-repeat pad-right-small"></i>${parenText}</span>`
  } catch (error) {
    logError(pluginJson, `makeRepeatMarkerHTML: ${error.message}`)
    return repeatStr
  }
}

/**
 * Convert markdown `pre-formatted` fragments to HTML with .code class
 * @param {string} input
 * @returns {string}
 */
export function convertPreformattedToHTML(input: string): string {
  let output = input
  const captures = output.match(/`.*?`/g)
  if (captures) {
    // clo(captures, 'results from code matches:')
    for (const capture of captures) {
      const match = capture
      output = output.replace(match, `<span class="code">${match.slice(1, -1)}</span>`)
    }
  }
  return output
}

// Display mentions with .code style
export function convertHighlightsToHTML(input: string): string {
  let output = input
  const captures = output.match(/==.*?==/g)
  if (captures) {
    // clo(captures, 'results from highlight matches:')
    for (const capture of captures) {
      const match = capture
      output = output.replace(match, `<span class="highlighted">${match.slice(2, -2)}</span>`)
    }
  }
  return output
}

/**
 * Display time blocks with .timeBlock style
 * Note: uses definition of time block syntax from plugin helpers, not directly from NP itself. So it may vary slightly.
 * WARNING: can't be used from React, as this calls a DataStore function
 * @param {string} input
 * @param {string} timeblockTextMustContainString (optional)
 * @returns {string}
 */
export function convertTimeBlockToHTML(input: string, timeblockTextMustContainString: string = ''): string {
  let output = input
  if (isTimeBlockLine(input, timeblockTextMustContainString)) {
    const timeBlockPart = getTimeBlockString(input)
    // logDebug('convertTimeBlockToHTML', `found time block '${timeBlockPart}'`)
    output = output.replace(timeBlockPart, `<span class="timeBlock pad-right-larger"><i class="fa-regular fa-clock pad-right"></i>${timeBlockPart}</span>`)
  }
  return output
}

// Change markdown ~underlined~ to HTML with .underlined style
// Ignores ~ in URLs
export function convertUnderlinedToHTML(input: string): string {
  let output = input
  const captures = output.match(/~[^~]*?~/g)
  if (captures) {
    // clo(captures, 'results from underlined matches:')
    for (const capture of captures) {
      // Check if the capture is part of a URL (either markdown links or HTML anchor tags)
      const isInMarkdownURL = new RegExp(`\\[.*?\\]\\(.*?${capture}.*?\\)`).test(input)
      const isInHTMLURL = new RegExp(`<a[^>]*href=["'][^"']*${capture}[^"']*["'][^>]*>`).test(input)
      if (!isInMarkdownURL && !isInHTMLURL) {
        const match = capture
        output = output.replace(match, `<span class="underlined">${match.slice(1, -1)}</span>`)
      }
    }
  }
  return output
}

// Display strike text with .strikethrough style
// Ignores ~~ in URLs
export function convertStrikethroughToHTML(input: string): string {
  let output = input
  const captures = output.match(/~~.*?~~/g)
  if (captures) {
    // clo(captures, 'results from strikethrough matches:')
    for (const capture of captures) {
      const match = capture
      output = output.replace(match, `<span class="strikethrough">${match.slice(2, -2)}</span>`)
    }
  }
  return output
}

/**
 * Replace blockID sync indicator with icon
 * Note: needs to go after #hashtag change above, as it includes a # marker for colors.
 * @param {string} input
 * @returns {string}
 */
export function convertNPBlockIDToHTML(input: string): string {
  let output = input
  const captures = output.match(RE_SYNC_MARKER)
  if (captures) {
    // clo(captures, 'results from RE_SYNC_MARKER match:')
    for (const capture of captures) {
      output = output.replace(capture, `<i class="fa-solid fa-asterisk" style="color: var(--block-id-color);"></i>`)
    }
  }
  return output
}

/**
 * HTML for a reminder marker lozenge (bell, optionally with due time), matching NP native style.
 * @param {?string} listColor - Apple Reminders list colour
 * @param {?string} time - local HH:MM due time, when set
 * @returns {string}
 */
export function makeReminderMarkerHTML(listColor?: ?string, time?: ?string): string {
  const { color, backgroundColor } = getReminderMarkerColors(listColor)
  const timePart = time && time.trim() !== '' ? ` ${time.trim()}` : ''
  const bellClass = timePart ? 'fa-regular fa-fw fa-bell pad-right' : 'fa-regular fa-fw fa-bell'
  return `<span class="reminderMarker" style="color:${color};background-color:${backgroundColor}"><i class="${bellClass}"></i>${timePart}</span>`
}

/**
 * Replace @remind(<UUID>) tokens with a reminder marker lozenge (list-coloured bell, plus time when known).
 * Designed to be reusable by other plugins. Matches strict UUIDs only.
 * @param {string} input
 * @param {?TReminderDisplayById} reminderDisplayById - optional id -> { color, time } from fetched reminders
 * @returns {string}
 */
export function convertNPReminderIDToHTML(input: string, reminderDisplayById?: ?TReminderDisplayById): string {
  try {
    const re = new RegExp(RE_REMIND_UUID_IN_CONTENT.source, 'g')
    return input.replace(re, (_fullMatch, id) => {
      const info = reminderDisplayById?.[id]
      return makeReminderMarkerHTML(info?.color, info?.time)
    })
  } catch (error) {
    logError(pluginJson, `convertNPReminderIDToHTML: ${error.message}`)
    return input
  }
}

/**
 * Make HTML for a real button that is used to call a plugin's command, by sending params for a invokePluginCommandByName() call
 * Note: follows earlier makeRealCallbackButton()
 * @param {string} buttonText to display on button
 * @param {string} pluginName of command to call
 * @param {string} commandName to call when button is 'clicked'
 * @param {string} commandArgs (may be empty)
 * @param {string?} tooltipText to hover display next to button
 * @param {boolean} nativeTooltips use native browser tooltips (default: false)
 * @returns {string}
 */
export function makePluginCommandButton(
  buttonText: string,
  pluginName: string,
  commandName: string,
  commandArgs: string,
  tooltipText: string = '',
  nativeTooltips: boolean = false,
): string {
  const output = tooltipText
    ? nativeTooltips
      ? `<button class="PCButton" title="${tooltipText}" data-plugin-id="${pluginName}" data-command="${commandName}" data-command-args="${String(
          commandArgs,
        )}">${buttonText}</button>`
      : `<button class="PCButton tooltip" data-tooltip="${tooltipText}" data-plugin-id="${pluginName}" data-command="${commandName}" data-command-args="${String(
          commandArgs,
        )}">${buttonText}</button>`
    : `<button class="PCButton" data-plugin-id="${pluginName}" data-command="${commandName}" data-command-args="${commandArgs}" >${buttonText}</button>`
  return output
}
