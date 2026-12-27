// @flow
//--------------------------------------------------------------
// Shared Markdown -> HTML helpers for Preview, Dashboard, and others.
// Mermaid fence prep + boot scripts lifted from np.Preview; conversion via showdown
// (same options as getNoteContentAsHTML) or full note path when a TNote is available.
// Last updated 2026-12-27 for Dashboard v2.8.1 by @jgclark with Claude
//--------------------------------------------------------------

import showdown from 'showdown'
import { extractCodeFences, restoreCodeFences } from '@helpers/codeFences'
import { getNoteContentAsHTML, smartTypographyExtension } from '@helpers/HTMLView'
import { logWarn } from '@helpers/dev'
import { EXTERNAL_LINK_ICON_HTML } from '@helpers/stringTransforms'

export const MERMAID_OFFLINE_FILENAME = 'mermaid@11.16.1.min.js'

export const SHOWDOWN_CONVERTER_OPTIONS = {
  emoji: true,
  footnotes: true,
  ghCodeBlocks: true,
  strikethrough: true,
  tables: true,
  tasklists: true,
  metadata: false,
  requireSpaceBeforeHeadingText: true,
  simpleLineBreaks: true,
}

export type TPrepareMermaidFencesResult = {
  markdown: string,
  includesMermaid: boolean,
}

export type TRenderMarkdownContentOptions = {
  /** When false, skip Mermaid fence rewrite. Default true. */
  mermaid?: boolean,
  /** Plugin id for rewriting relative image src (e.g. jgclark.Dashboard). */
  pluginId?: string,
  /** Extra Markdown appended after content (e.g. README footer). */
  appendFooterMarkdown?: string,
  /** When true, prepend showdown img max-size style (default true). When false, the note path's copy of that style is removed. */
  includeImgStyle?: boolean,
  /** When true, show straight quotes as curly ones, `--` as an en dash, `---` as an em dash, and `...` as an ellipsis. Default false. */
  smartTypography?: boolean,
}

export type TRenderMarkdownContentResult = {
  html: string,
  includesMermaid: boolean,
}

/**
 * Rewrite ``` mermaid fenced blocks to <pre class='mermaid'> ... </pre>
 * so showdown leaves them alone and the WebView can run mermaid.run().
 * @param {string} content
 * @returns {TPrepareMermaidFencesResult}
 */
export function prepareMermaidFences(content: string): TPrepareMermaidFencesResult {
  const lines = content.split('\n')
  let includesMermaid = false
  let inMermaidCodeblock = false
  for (let i = 0; i < lines.length; i++) {
    if (inMermaidCodeblock && lines[i].trim() === '```') {
      lines[i] = '</pre>'
      inMermaidCodeblock = false
    }
    if (!inMermaidCodeblock && lines[i].trim().match(/```\s*mermaid/)) {
      lines[i] = "<pre class='mermaid'>"
      inMermaidCodeblock = true
      includesMermaid = true
    }
  }
  return { markdown: lines.join('\n'), includesMermaid }
}

/**
 * Build Mermaid boot script for an HTML window or WebView.
 * Tries CDN Mermaid 11.x first; falls back to a local UMD path.
 * @param {string} theme - Mermaid theme name (e.g. 'default' | 'dark')
 * @param {string} localUmdSrc - script src for offline UMD (relative to the HTML document)
 * @returns {string} HTML module script tag
 */
export function getMermaidBootScript(theme: string = 'default', localUmdSrc: string = `./${MERMAID_OFFLINE_FILENAME}`): string {
  return `
<script type="module">
const theme = ${JSON.stringify(theme)};
const CDN = 'https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs';
const LOCAL = ${JSON.stringify(localUmdSrc)};

async function loadLocalUmd() {
  await new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = LOCAL
    s.onload = resolve
    s.onerror = reject
    document.head.appendChild(s)
  })
  return window.mermaid
}

async function getMermaid() {
  try {
    return (await import(CDN)).default
  } catch (_e) {
    return await loadLocalUmd()
  }
}

const mermaid = await getMermaid()
mermaid.initialize({ startOnLoad: false, theme })
await mermaid.run()
</script>
`
}

/**
 * MathJax script tag used by np.Preview (relative to saved preview HTML).
 * @param {string} src - path to tex-chtml.js
 * @returns {string}
 */
export function getMathJaxScriptTag(src: string = 'tex-chtml.js'): string {
  return `
<script type="text/javascript" id="MathJax-script" async
  src="${src}">
</script>
`
}

/**
 * Add `.externalLink` so Markdown links use the same rule (from generateCSSFromTheme()) as Dashboard's task rows.
 * Links that open outside NotePlan also get the same globe icon before their title. Links within the page (e.g. footnotes), to NotePlan itself, or that start with an image don't.
 * `<code>` and `<strong>` stay as showdown emits them; theme CSS styles `code, .code` and `b, strong`.
 * @param {string} html
 * @returns {string}
 */
export function applyThemeClassesToMarkdownHtml(html: string): string {
  return html.replace(/<a\b([^>]*?)>(\s*<img\b|\s*<i\b[^>]*\bexternalLinkIcon\b)?/gi, (_match, attrs, imageOrIcon = '') => {
    const openTag = addClassToOpenTag(`<a${attrs}>`, attrs, 'externalLink')
    const href = attrs.match(/\bhref=(["'])(.*?)\1/i)?.[2] ?? ''
    // Has a scheme (e.g. https:, mailto:) other than NotePlan's, or is a bare web address
    const opensOutsideNP = /^(?:(?!noteplan:)[a-z][a-z0-9+.-]*:|www\.)/i.test(href)
    return `${openTag}${opensOutsideNP && !imageOrIcon ? EXTERNAL_LINK_ICON_HTML : ''}${imageOrIcon}`
  })
}

/**
 * Add a class to an opening tag when it is not already there.
 * @param {string} openTag
 * @param {string} attrs
 * @param {string} className
 * @returns {string}
 */
function addClassToOpenTag(openTag: string, attrs: string, className: string): string {
  const classMatch = attrs.match(/\bclass=(["'])([^"']*)\1/)
  if (classMatch) {
    const classes = classMatch[2].split(/\s+/)
    if (classes.includes(className)) return openTag
    return openTag.replace(classMatch[0], `class=${classMatch[1]}${className} ${classMatch[2]}${classMatch[1]}`)
  }
  const tagName = openTag.match(/^<([a-zA-Z0-9]+)/)
  const name = tagName ? tagName[1] : 'span'
  return `<${name} class="${className}"${attrs}>`
}

/**
 * Re-indent nested list items to 4 spaces per level, which showdown needs to nest them.
 * Markdown often uses 2 spaces, and showdown then flattens the sub-items into their parent list.
 * (Showdown's `disableForced4SpacesIndentedSublists` option is not enough: it flattens the third level into the second.)
 * Other indented lines under an item (wrapped text, images, code) shift along with it.
 * @param {string} markdown
 * @returns {string}
 */
export function normalizeListIndentation(markdown: string): string {
  const SPACES_PER_LEVEL = 4
  let openItemIndents: Array<number> = [] // original indent of the current list item and each of its parents
  let shift = 0 // spaces to add to (or remove from) lines belonging to the current item
  let inFence = false
  let previousLineBlank = true

  const lines = markdown.split('\n').map((line) => {
    const text = line.trimStart()
    if (text === '') {
      previousLineBlank = true
      return line
    }
    const indent = line.slice(0, line.length - text.length).replace(/\t/g, '    ').length
    const isFenceMarker = /^(```|~~~)/.test(text)
    const isListItem = !inFence && /^([-*+]|\d+[.)])\s/.test(text)

    if (isListItem && (openItemIndents.length > 0 || indent < SPACES_PER_LEVEL)) {
      while (openItemIndents.length > 1 && indent < openItemIndents[openItemIndents.length - 1]) openItemIndents.pop()
      if (openItemIndents.length === 0 || indent >= openItemIndents[openItemIndents.length - 1] + 2) openItemIndents.push(indent)
      shift = (openItemIndents.length - 1) * SPACES_PER_LEVEL - indent
    } else if (!inFence && indent === 0 && (previousLineBlank || isFenceMarker || /^#{1,6}\s/.test(text))) {
      // Unindented text after a blank line, a heading, or a code fence ends the list
      openItemIndents = []
      shift = 0
    }
    if (isFenceMarker) inFence = !inFence
    previousLineBlank = false
    return shift === 0 || (indent === 0 && !isListItem) ? line : ' '.repeat(Math.max(0, indent + shift)) + text
  })
  return lines.join('\n')
}

/**
 * Convert a Markdown string to HTML, without needing a note.
 * @param {string} markdown
 * @param {boolean} includeImgStyle? prepend the img max-size style (default true)
 * @param {boolean} smartTypography? use curly quotes and en/em dashes (default false)
 * @returns {string}
 */
export function markdownStringToHtml(markdown: string, includeImgStyle: boolean = true, smartTypography: boolean = false): string {
  const converter = new showdown.Converter({ ...SHOWDOWN_CONVERTER_OPTIONS, extensions: smartTypography ? [smartTypographyExtension] : [] })
  const { markdown: markdownWithoutCode, codeBlocksHtml } = extractCodeFences(markdown)
  let body = restoreCodeFences(applyThemeClassesToMarkdownHtml(converter.makeHtml(normalizeListIndentation(markdownWithoutCode))), codeBlocksHtml)
  if (includeImgStyle) {
    body = `<style>img { background: white; max-width: 100%; max-height: 100%; }</style>${body}`
  }
  return body
}

/**
 * Rewrite relative / bare image src to WebView-relative plugin paths.
 * Leaves http(s), data:, and absolute paths alone.
 * @param {string} html
 * @param {string} pluginId
 * @returns {string}
 */
export function rewritePluginRelativeImageSrcs(html: string, pluginId: string): string {
  if (!pluginId) return html
  return html.replace(/<img\b([^>]*?)\bsrc=["']([^"']+)["']([^>]*)>/gi, (full, before, src, after) => {
    const trimmed = String(src).trim()
    if (
      trimmed.startsWith('http://') ||
      trimmed.startsWith('https://') ||
      trimmed.startsWith('data:') ||
      trimmed.startsWith('../') ||
      trimmed.startsWith('/')
    ) {
      return full
    }
    const rewritten = `../${pluginId}/${trimmed}`
    return `<img${before}src="${rewritten}"${after}>`
  })
}

/**
 * Render Markdown content to HTML for Preview / Dashboard / others.
 * When note is set, uses full getNoteContentAsHTML (vault images, NP polish).
 * When note is null, uses showdown string path + optional plugin-relative image rewrite.
 * @param {string} content
 * @param {?TNote} note
 * @param {TRenderMarkdownContentOptions} options
 * @returns {Promise<TRenderMarkdownContentResult>}
 */
export async function renderMarkdownContentToHTML(
  content: string,
  note: ?TNote,
  options: TRenderMarkdownContentOptions = {},
): Promise<TRenderMarkdownContentResult> {
  const useMermaid = options.mermaid !== false
  let working = content
  const footerMarkdown = options.appendFooterMarkdown
  if (footerMarkdown) {
    working = `${working.trimEnd()}\n\n${footerMarkdown.trim()}\n`
  }

  let includesMermaid = false
  if (useMermaid) {
    const prepared = prepareMermaidFences(working)
    working = prepared.markdown
    includesMermaid = prepared.includesMermaid
  }

  let html: string
  if (note) {
    const { markdown: markdownWithoutCode, codeBlocksHtml } = extractCodeFences(working)
    const noteHtml = (await getNoteContentAsHTML(markdownWithoutCode, note, { smartTypography: options.smartTypography === true })) ?? ''
    html = restoreCodeFences(applyThemeClassesToMarkdownHtml(noteHtml), codeBlocksHtml)
    // This style applies to every image in the window, not just this content
    if (options.includeImgStyle === false) html = html.replace(/^<style>[^<]*<\/style>/, '')
  } else {
    html = markdownStringToHtml(working, options.includeImgStyle !== false, options.smartTypography === true)
    if (options.pluginId) {
      html = rewritePluginRelativeImageSrcs(html, options.pluginId)
    }
  }

  if (!html) {
    logWarn('markdownContentToHTML', 'renderMarkdownContentToHTML produced empty HTML')
  }

  return { html, includesMermaid }
}
