// @flow
/* global describe, expect, test */
//--------------------------------------------------------------
// Tests for helpers/codeFences.js
//--------------------------------------------------------------

import { codeBlockToHtml, extractCodeFences } from '../codeFences'
import { markdownStringToHtml } from '../markdownContentToHTML'

describe('codeBlockToHtml', () => {
  test('highlights a known language', () => {
    const html = codeBlockToHtml('const a = "<b>"', 'js')
    expect(html).toContain('<div class="code-fence-language">js</div>')
    expect(html).toContain('<span class="hljs-keyword">const</span>')
    expect(html).toContain('&lt;b&gt;')
  })
  test('shows code plain for an unknown or missing language', () => {
    expect(codeBlockToHtml('if <x> && y', 'nonsense')).toContain('<pre><code class="hljs">if &lt;x&gt; &amp;&amp; y</code></pre>')
    expect(codeBlockToHtml('const a', '')).toBe('<div class="code-fence"><pre><code class="hljs">const a</code></pre></div>')
  })
})

describe('extractCodeFences', () => {
  test('leaves inline code and unclosed fences alone', () => {
    const md = 'Use ```this``` here\n\n```js\nconst a = 1'
    expect(extractCodeFences(md)).toEqual({ markdown: md, codeBlocksHtml: [] })
  })
  test('only a marker at least as long as the opening one closes the fence', () => {
    const { codeBlocksHtml } = extractCodeFences('````\n```\nx\n```\n````')
    expect(codeBlocksHtml.length).toBe(1)
    expect(codeBlocksHtml[0]).toContain('```\nx\n```')
  })
})

describe('fenced code in markdownStringToHtml', () => {
  test('does not treat code as Markdown, and keeps blank lines and indents', () => {
    const html = markdownStringToHtml('Before\n```\n# a\n\n  **b** $& #tag\n```\nAfter', false)
    expect(html).toContain('<code class="hljs"># a\n\n  **b** $&amp; #tag</code>')
    expect(html).toMatch(/<p>Before<\/p>\s*<div class="code-fence">[\s\S]*<\/div>\s*<p>After<\/p>/)
  })
  test('copes with a title after the language', () => {
    expect(markdownStringToHtml('``` js title\nlet a\n```', false)).toContain('<span class="hljs-keyword">let</span>')
  })
  test('keeps an indented fence in its list item, without its indent', () => {
    const html = markdownStringToHtml('- one\n\t```\n\tx\n\t  y\n\t```\n- two', false)
    expect(html).toMatch(/<li>one\s*<div class="code-fence"><pre><code class="hljs">x\n {2}y<\/code><\/pre><\/div><\/li>/)
    expect(html).toContain('<li>two</li>')
  })
  test('handles more than ten blocks', () => {
    const md = Array.from({ length: 12 }, (_v, i) => `\`\`\`\nblock${String(i)}\n\`\`\``).join('\n')
    const html = markdownStringToHtml(md, false)
    expect(html).not.toContain('NPCODEFENCE')
    expect(html.match(/block\d+/g)?.join()).toBe(Array.from({ length: 12 }, (_v, i) => `block${String(i)}`).join())
  })
})
