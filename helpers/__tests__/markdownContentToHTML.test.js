// @flow
//--------------------------------------------------------------
// Tests for helpers/markdownContentToHTML.js
//--------------------------------------------------------------

import {
  markdownStringToHtml,
  prepareMermaidFences,
  rewritePluginRelativeImageSrcs,
  renderMarkdownContentToHTML,
} from '../markdownContentToHTML'

describe('prepareMermaidFences', () => {
  test('rewrites mermaid fences and reports includesMermaid', () => {
    const input = 'Intro\n\n``` mermaid\ngraph TD\n  A-->B\n```\n\nDone'
    const { markdown, includesMermaid } = prepareMermaidFences(input)
    expect(includesMermaid).toBe(true)
    expect(markdown).toContain("<pre class='mermaid'>")
    expect(markdown).toContain('</pre>')
    expect(markdown).not.toMatch(/```\s*mermaid/)
  })

  test('leaves non-mermaid content alone', () => {
    const input = 'Hello\n\n```js\nconst x = 1\n```'
    const { markdown, includesMermaid } = prepareMermaidFences(input)
    expect(includesMermaid).toBe(false)
    expect(markdown).toBe(input)
  })
})

describe('rewritePluginRelativeImageSrcs', () => {
  test('rewrites bare relative src', () => {
    const html = '<p><img src="whatsNew-dialog.png" alt="x"></p>'
    expect(rewritePluginRelativeImageSrcs(html, 'jgclark.Dashboard')).toBe(
      '<p><img src="../jgclark.Dashboard/whatsNew-dialog.png" alt="x"></p>',
    )
  })

  test('leaves remote and data urls alone', () => {
    const html =
      '<img src="https://example.com/a.png"><img src="data:image/png;base64,abc"><img src="../other/x.png">'
    expect(rewritePluginRelativeImageSrcs(html, 'jgclark.Dashboard')).toBe(html)
  })
})

describe('markdownStringToHtml', () => {
  test('converts links and headings', () => {
    const html = markdownStringToHtml('# Title\n\nSee [docs](https://example.com).', false)
    expect(html).toContain('<h1')
    expect(html).toContain('class="externalLink"')
    expect(html).toContain('href="https://example.com"')
  })

  test('leaves code and strong tags for the theme selectors', () => {
    const html = markdownStringToHtml('Use `!` and **bold**', false)
    expect(html).toContain('<code>!</code>')
    expect(html).not.toContain('<span class="code">')
    expect(html).toContain('<strong>bold</strong>')
    expect(html).not.toContain('<b>bold</b>')
  })

  test('keeps a fenced block as pre and code', () => {
    const html = markdownStringToHtml('```\nconst x = 1\n```', false)
    expect(html).toContain('<pre>')
    expect(html).toContain('<code>')
    expect(html).not.toContain('<span class="code">')
  })
})

describe('renderMarkdownContentToHTML', () => {
  test('string path appends footer and rewrites images', async () => {
    const { html, includesMermaid } = await renderMarkdownContentToHTML(
      'Hello ![shot](whatsNew-a.png)',
      null,
      {
        pluginId: 'jgclark.Dashboard',
        appendFooterMarkdown: '[Full documentation (README)](https://github.com/NotePlan/plugins/blob/main/jgclark.Dashboard/README.md)',
        includeImgStyle: false,
      },
    )
    expect(includesMermaid).toBe(false)
    expect(html).toContain('../jgclark.Dashboard/whatsNew-a.png')
    expect(html).toContain('github.com/NotePlan/plugins/blob/main/jgclark.Dashboard/README.md')
  })

  test('detects mermaid fences on string path', async () => {
    const { html, includesMermaid } = await renderMarkdownContentToHTML(
      '```mermaid\ngraph TD\nA-->B\n```',
      null,
      { includeImgStyle: false },
    )
    expect(includesMermaid).toBe(true)
    expect(html).toContain("class='mermaid'")
  })
})
