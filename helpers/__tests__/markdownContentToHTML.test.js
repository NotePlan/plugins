// @flow
//--------------------------------------------------------------
// Tests for helpers/markdownContentToHTML.js
//--------------------------------------------------------------

import {
  markdownStringToHtml,
  normalizeListIndentation,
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

describe('normalizeListIndentation', () => {
  test('widens 2-space nesting to 4 spaces per level', () => {
    expect(normalizeListIndentation('- a\n  - b\n    - c\n  - d\n- e')).toBe('- a\n    - b\n        - c\n    - d\n- e')
  })

  test('leaves 4-space nesting alone', () => {
    const md = '- a\n    - b\n        - c\n- d'
    expect(normalizeListIndentation(md)).toBe(md)
  })

  test('shifts indented lines that belong to a nested item', () => {
    expect(normalizeListIndentation('- a\n  - b\n    ![x](y.png)\n- c')).toBe('- a\n    - b\n      ![x](y.png)\n- c')
  })

  test('does not touch code blocks outside a list', () => {
    const md = '- a\n\n```\n- x\n  - y\n```\n\nText\n\n    - code'
    expect(normalizeListIndentation(md)).toBe(md)
  })
})

describe('markdownStringToHtml nested lists', () => {
  test('nests three levels of 2-space lists', () => {
    const html = markdownStringToHtml('- a\n  - b\n    - c\n- d', false).replace(/\n/g, '')
    expect(html).toBe('<ul><li>a<ul><li>b<ul><li>c</li></ul></li></ul></li><li>d</li></ul>')
  })

  test('nests bullets under a numbered item', () => {
    const html = markdownStringToHtml('1. a\n   - b\n2. c', false).replace(/\n/g, '')
    expect(html).toBe('<ol><li>a<ul><li>b</li></ul></li><li>c</li></ol>')
  })

  test('keeps an image inside its nested item', () => {
    const html = markdownStringToHtml('- a\n  - b\n    <img src="https://x.com/y.png" width="450px">\n  - c', false).replace(/\n/g, '')
    expect(html).toBe('<ul><li>a<ul><li>b<br /><img src="https://x.com/y.png" width="450px"></li><li>c</li></ul></li></ul>')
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
