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

  test('adds a globe icon to links that open outside NotePlan', () => {
    const icon = '<i class="fa-regular fa-globe externalLinkIcon"></i>'
    const html = markdownStringToHtml('[web](https://example.com) and [mail](mailto:a@example.com)', false)
    expect(html).toContain(`<a class="externalLink" href="https://example.com">${icon}web</a>`)
    expect(html).toContain(`${icon}mail</a>`)
    // but not to these
    const others = '[np](noteplan://x-callback-url/openNote?noteTitle=x) [here](#part) [![badge](https://example.com/b.png)](https://example.com) `<a href="https://example.com">`'
    expect(markdownStringToHtml(others, false)).not.toContain('externalLinkIcon')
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
    expect(html).toContain('<pre><code class="hljs">const x = 1</code></pre>')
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

describe('smartTypography option', () => {
  const note: any = { filename: 'Test/note.md', title: 'note' }
  const render = async (markdown: string, noteToUse: any, smartTypography?: boolean): Promise<string> =>
    (await renderMarkdownContentToHTML(markdown, noteToUse, { includeImgStyle: false, smartTypography })).html

  const paths: Array<[string, any]> = [
    ['string path', null],
    ['note path', note],
  ]
  describe.each(paths)('%s', (_name: string, noteToUse: any) => {
    test('is off by default', async () => {
      const html = await render(`"Don't" 1--2 a---b`, noteToUse)
      expect(html).toContain(`"Don't" 1--2 a---b`)
    })

    test('converts quotes, dashes and ellipses to Unicode characters', async () => {
      const html = await render(`"Don't" 1--2 a---b and "**bold**" wait...`, noteToUse, true)
      expect(html).toContain('\u201CDon\u2019t\u201D 1\u20132 a\u2014b and \u201C<strong>bold</strong>\u201D wait\u2026')
      expect(html).not.toContain('&#8')
    })

    test('leaves code, attributes and escaped HTML alone', async () => {
      const html = await render('`"a" -- b` &lt;x&gt; &amp; &quot;\n\n```\n"c" --- d\n```\n\n[link](https://example.com/a--b "it\'s")', noteToUse, true)
      expect(html).toContain('<code>"a" -- b</code>')
      expect(html).toContain('"c" --- d')
      expect(html).toContain('href="https://example.com/a--b"')
      expect(html).toContain('title="it\'s"')
      expect(html).toContain('&lt;x&gt; &amp;')
    })

    test('still makes horizontal rules, tables and mermaid blocks', async () => {
      const html = await render('one\n\n---\n\n| a | b |\n| --- | --- |\n| "c" | d |\n\n```mermaid\ngraph TD\nA-->B["x"]\n```', noteToUse, true)
      expect(html).toContain('<hr />')
      expect(html).toContain('<table>')
      expect(html).toContain('\u201Cc\u201D')
      expect(html).toContain('A-->B["x"]')
    })
  })

  test('leaves MathJax alone, but not the text around it', async () => {
    const math = [`$$x = f'(x) -- 2 \\text{"a"}$$`, `\\\\(f'(a) \\ne 0--1\\\\)`, `\\\\[a'' -- b\\\\]`, `\\begin{align}a' -- b\\end{align}`]
    for (const m of math) {
      const plain = await render(`Say "${m}" -- it's`, note, false)
      const html = await render(`Say "${m}" -- it's`, note, true)
      expect(html).toBe(plain.replace('Say "', 'Say \u201C').replace(`" -- it's`, '\u201D \u2013 it\u2019s'))
    }
  })

  test('leaves multi-line MathJax alone', async () => {
    const markdown = "$$\na' -- b\n= c'\n$$"
    expect(await render(markdown, note, true)).toBe(await render(markdown, note, false))
  })

  test('unpaired $$, or $$ in code, does not stop code being left alone', async () => {
    const html = await render('A $$ "b" and `echo $$ "c"` then "d" $$', note, true)
    expect(html).toContain('A $$ \u201Cb\u201D and')
    expect(html).toContain('<code>echo $$ "c"</code> then \u201Cd\u201D')
  })

  test('leaves URLs shown as text, and style blocks, alone', async () => {
    const html = await render(`"https://example.com/a--b" -- x\n\n<style>.a { font-family: "X--Y"; }</style>`, note, true)
    expect(html).toContain('\u201Chttps://example.com/a--b\u201D \u2013 x')
    expect(html).toContain('font-family: "X--Y"')
  })

  test('still styles hashtags, mentions and note links in quotes', async () => {
    const html = await render(`"#project/one" '@bob' it's "[[Bob's note]]"`, note, true)
    expect(html).toContain('\u201C<span class="hashtag">#project/one</span>\u201D')
    expect(html).toContain('<span class="attag">@bob</span>')
    expect(html).toContain('it\u2019s')
    expect(html).toContain('<span class="underlined">Bob\u2019s note</span>')
  })
})
