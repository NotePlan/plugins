// @flow
//--------------------------------------------------------------
// Fenced code blocks (``` ... ```) -> HTML with syntax highlighting, for use in Markdown -> HTML conversion.
// Uses highlight.js, as NotePlan does. Its 'common' build has the same languages as NotePlan's copy.
// The matching CSS comes from generateCSSFromTheme().
// Last updated 2026-12-27 by @jgclark with Claude
//--------------------------------------------------------------

import hljs from 'highlight.js/lib/common'
import { logWarn } from '@helpers/dev'

// Opening line of a fence: indent, marker, language (NotePlan allows a space before it), then anything else
const RE_FENCE_OPEN = /^([ \t]*)(`{3,}|~{3,})[ \t]*([^\s`]*)([^`]*)$/
const RE_LIST_ITEM = /^[ \t]*(?:[*+-]|\d+[.)])[ \t]+/
const RE_PLACEHOLDER = /NPCODEFENCE(\d+)ENDNPCODEFENCE/

export type TExtractCodeFencesResult = {
  markdown: string,
  codeBlocksHtml: Array<string>,
}

/**
 * Escape text for use between HTML tags (not in attributes).
 * @param {string} text
 * @returns {string}
 */
function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/**
 * Make the HTML for one code block. Code is only highlighted if its fence names a language that highlight.js knows.
 * @param {string} code
 * @param {string} language as given after the opening fence (may be empty)
 * @returns {string}
 */
export function codeBlockToHtml(code: string, language: string = ''): string {
  let codeHtml = escapeHtml(code)
  if (language !== '' && hljs.getLanguage(language)) {
    try {
      codeHtml = hljs.highlight(code, { language, ignoreIllegals: true }).value
    } catch (error) {
      logWarn('codeBlockToHtml', `Couldn't highlight '${language}' code, so showing it plain. Error: ${error.message}`)
    }
  }
  const languageHtml = language !== '' ? `<div class="code-fence-language">${escapeHtml(language)}</div>` : ''
  return `<div class="code-fence">${languageHtml}<pre><code class="hljs">${codeHtml}</code></pre></div>`
}

/**
 * Swap each fenced code block for a placeholder, so that Markdown conversion can't change the code (e.g. treat `#include` as a hashtag).
 * After conversion, use restoreCodeFences() to put in the HTML for the blocks.
 * A fence that is never closed is left alone.
 * @param {string} markdown
 * @returns {TExtractCodeFencesResult}
 */
export function extractCodeFences(markdown: string): TExtractCodeFencesResult {
  const lines = markdown.split('\n')
  const output: Array<string> = []
  const codeBlocksHtml: Array<string> = []
  let inList = false

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const open = line.match(RE_FENCE_OPEN)
    let closeIndex = -1
    if (open) {
      const marker = open[2]
      closeIndex = lines.findIndex((l, j) => {
        const text = l.trim()
        return j > i && text.length >= marker.length && text === marker[0].repeat(text.length)
      })
    }
    if (!open || closeIndex === -1) {
      if (RE_LIST_ITEM.test(line)) inList = true
      else if (/^\S/.test(line)) inList = false
      output.push(line)
      continue
    }

    const [, indent, , language] = open
    // Remove the fence's own indent from the code, as far as each line has it
    const code = lines
      .slice(i + 1, closeIndex)
      .map((l) => {
        let n = 0
        while (n < indent.length && (l[n] === ' ' || l[n] === '\t')) n++
        return l.slice(n)
      })
      .join('\n')
    const placeholder = `NPCODEFENCE${String(codeBlocksHtml.length)}ENDNPCODEFENCE`
    codeBlocksHtml.push(codeBlockToHtml(code, language))
    if (inList && indent !== '') {
      // Part of the list item, so keep it there
      output.push(`${indent}${placeholder}`)
    } else {
      output.push('', placeholder, '')
      inList = false
    }
    i = closeIndex
  }
  return { markdown: output.join('\n'), codeBlocksHtml }
}

/**
 * Put the HTML for code blocks in place of the placeholders left by extractCodeFences().
 * @param {string} html
 * @param {Array<string>} codeBlocksHtml
 * @returns {string}
 */
export function restoreCodeFences(html: string, codeBlocksHtml: Array<string>): string {
  if (codeBlocksHtml.length === 0) return html
  const p = RE_PLACEHOLDER.source
  const blockFor = (match: string, index: string): string => codeBlocksHtml[Number(index)] ?? match
  return html
    .replace(new RegExp(`<p>${p}</p>`, 'g'), blockFor)
    .replace(new RegExp(`(?:<br ?/?>\\s*)?${p}(?:\\s*<br ?/?>)?`, 'g'), blockFor)
}
