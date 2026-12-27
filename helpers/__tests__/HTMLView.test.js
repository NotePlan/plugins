/* global describe, expect, test, beforeAll */

import colors from 'chalk'
import * as h from '../HTMLView'
import * as n from '../NPThemeToCSS'
import { Calendar, Clipboard, CommandBar, DataStore, Editor, NotePlan /*Note, Paragraph*/ } from '@mocks/index'

beforeAll(() => {
  global.Calendar = Calendar
  global.Clipboard = Clipboard
  global.CommandBar = CommandBar
  global.DataStore = DataStore
  global.Editor = Editor
  global.NotePlan = NotePlan
  DataStore.settings['_logLevel'] = 'none' //change this to DEBUG to get more logging or 'none' to turn off
})

// import { clo, logDebug, logError, logWarn } from '@helpers/dev'

const FILE = `${colors.yellow('helpers/NPSyncedCopies')}`

describe(`${FILE}`, () => {
  /*
   * buildHTMLWindowPostMessageJS()
   */
  describe('buildHTMLWindowPostMessageJS()', () => {
    test('returns a short string after posting so runJavaScript can resume', () => {
      const payload = JSON.stringify(JSON.stringify({ type: 'INFO', msg: 'refresh LW', timeout: 10000 }))
      const toastJs = h.buildHTMLWindowPostMessageJS('SHOW_TOAST', payload)
      expect(toastJs).toContain("type: 'SHOW_TOAST'")
      expect(toastJs).toContain('setTimeout(function() { window.postMessage(messageObj, \'*\'); }, 0);')
      expect(toastJs).toContain("return 'ok';")
      expect(toastJs).toContain("return 'err';")
      const updateJs = h.buildHTMLWindowPostMessageJS('UPDATE_DATA', payload)
      expect(updateJs).toContain('window.postMessage(messageObj, \'*\');')
      expect(updateJs).not.toContain('setTimeout')
    })
  })

  /*
   * generateScriptTags()
   */
  describe('generateScriptTags()' /* function */, () => {
    test('should return empty if scripts is undefined', () => {
      const result = h.generateScriptTags(undefined)
      expect(result).toEqual(``)
    })
    test('should return empty if scripts is null', () => {
      const result = h.generateScriptTags(null)
      expect(result).toEqual(``)
    })
    test('should return empty if scripts is empty string', () => {
      const result = h.generateScriptTags('')
      expect(result).toEqual(``)
    })
    test('should not add <script> tag if STRING already has it', () => {
      const input = '<script>foo</script>'
      const result = h.generateScriptTags(input)
      expect(result).toEqual(`${input}\n`)
    })
    test('should add <script> tag if STRING does not have it', () => {
      const input = 'foo'
      const result = h.generateScriptTags(input)
      expect(result).toEqual(`<script type="text/javascript">\n${input}\n</script>\n`)
    })
    test('should add <script> tag if OBJ does not have it', () => {
      const input = { code: 'foo' }
      const result = h.generateScriptTags(input)
      expect(result).toEqual(`<script type="text/javascript">\nfoo\n</script>\n`)
    })
    test('should not add <script> tag if OBJ does have it', () => {
      const input = { code: '<script>foo</script>' }
      const result = h.generateScriptTags(input)
      expect(result).toEqual('<script>foo</script>\n')
    })
    test('should add <script type="xxx"> tag if OBJ does have it', () => {
      const input = { code: 'foo', type: 'bar' }
      const result = h.generateScriptTags(input)
      expect(result).toEqual('<script type="bar">\nfoo\n</script>\n')
    })
    test('should add multiple mixed types', () => {
      const input = [{ code: 'foo', type: 'bar' }, 'foo']
      const result = h.generateScriptTags(input)
      expect(result).toEqual(`<script type="bar">\nfoo\n</script>\n\n<script type="text/javascript">\nfoo\n</script>\n`)
    })
  })

  /*
   * pruneTheme()
   */
  describe('pruneTheme()' /* function */, () => {
    test('should do nothing if nothing to trim (empty)', () => {
      const orig = {}
      const expected = null
      const result = h.pruneTheme(orig)
      expect(result).toEqual(expected)
    })
    test('should do nothing if nothing to trim 2', () => {
      const orig = { foo: 'bar' }
      // const expected = {}
      const result = h.pruneTheme(orig)
      expect(result).toEqual(orig)
    })
    test('should trim a top level item', () => {
      const orig = { __orderedStyles: ['title-mark1', 'title-mark2'] }
      const expected = null
      const result = h.pruneTheme(orig)
      expect(result).toEqual(expected)
    })
    test('should trim a top level item but leave others', () => {
      const orig = { __orderedStyles: ['title-mark1', 'title-mark2'], name: 'foo' }
      const expected = { name: 'foo' }
      const result = h.pruneTheme(orig)
      expect(result).toEqual(expected)
    })
    test('should remove properties inside of a style', () => {
      const orig = {
        styles: {
          'NoteLinks-main-cancelled': {
            font: 'noteplanstate',
            isRevealOnCursorRange: true,
            isMarkdownCharacter: true,
            matchPosition: 1,
            regex: '\\h(-\\[\\[)(.*?)(\\]\\])',
            color: '#C5487A',
          },
        },
      }
      const expected = {
        styles: {
          'NoteLinks-main-cancelled': {
            font: 'noteplanstate',
            color: '#C5487A',
          },
        },
      }
      const result = h.pruneTheme(orig)
      expect(result).toEqual(expected)
    })
    test('should remove property that has empty value', () => {
      const orig = {
        styles: {
          'NoteLinks-main-cancelled': {
            foo: '',
            font: 'noteplanstate',
            isRevealOnCursorRange: true,
            isMarkdownCharacter: true,
            matchPosition: 1,
            regex: '\\h(-\\[\\[)(.*?)(\\]\\])',
            color: '#C5487A',
          },
        },
      }
      const expected = {
        styles: {
          'NoteLinks-main-cancelled': {
            font: 'noteplanstate',
            color: '#C5487A',
          },
        },
      }
      const result = h.pruneTheme(orig)
      expect(result).toEqual(expected)
    })
    test('should remove properties inside of a style', () => {
      const orig = {
        __orderedStyles: ['title-mark1', 'title-mark2'],
        styles: {
          'NoteLinks-main-cancelled': {
            font: 'noteplanstate',
            isRevealOnCursorRange: true,
            isMarkdownCharacter: true,
            matchPosition: 1,
            regex: '\\h(-\\[\\[)(.*?)(\\]\\])',
            color: '#C5487A',
          },
        },
      }
      const expected = {
        styles: {
          'NoteLinks-main-cancelled': {
            font: 'noteplanstate',
            color: '#C5487A',
          },
        },
      }
      const result = h.pruneTheme(orig)
      expect(result).toEqual(expected)
    })
    test('should remove empty objects after removing all props', () => {
      const orig = {
        styles: {
          'NoteLinks-main-cancelled': {
            isRevealOnCursorRange: true,
            isMarkdownCharacter: true,
            matchPosition: 1,
            regex: '\\h(-\\[\\[)(.*?)(\\]\\])',
          },
        },
      }
      const expected = null
      const result = h.pruneTheme(orig)
      expect(result).toEqual(expected)
    })
  })
})

describe('convertNPReminderIDToHTML()' /* function */, () => {
  test('replaces @remind(UUID) with bell icon span', () => {
    const uuid = '123e4567-e89b-12d3-a456-426614174000'
    const input = `Do the thing @remind(:::${uuid}) now`
    const out = h.convertNPReminderIDToHTML(input)
    expect(out).toContain('fa-bell')
    expect(out).toContain('class="reminderMarker"')
    expect(out).not.toContain(`@remind(${uuid})`)
  })

  test('includes list colour and due time when display lookup is provided', () => {
    const uuid = '123e4567-e89b-12d3-a456-426614174000'
    const input = `Do the thing @remind(:::${uuid}) now`
    const out = h.convertNPReminderIDToHTML(input, { [uuid]: { color: '#FF3B30', time: '14:30' } })
    expect(out).toContain('#FF3B30')
    expect(out).toContain('14:30')
    expect(out).toContain('fa-bell pad-right')
  })

  test('bell-only marker omits pad-right on the icon', () => {
    const uuid = '123e4567-e89b-12d3-a456-426614174000'
    const input = `Do the thing @remind(:::${uuid}) now`
    const out = h.convertNPReminderIDToHTML(input)
    expect(out).toContain('fa-bell')
    expect(out).not.toContain('fa-bell pad-right')
  })

  test('ignores malformed tokens', () => {
    const input = 'Do @remind(123) nothing'
    const out = h.convertNPReminderIDToHTML(input)
    expect(out).toEqual(input)
  })

  test('ignores malformed tokens (missing colons)', () => {
    const uuid = '123e4567-e89b-12d3-a456-426614174000'
    const input = `Do the thing @remind(${uuid}) now`
    const out = h.convertNPReminderIDToHTML(input)
    expect(out).toEqual(input)
  })
})

/*
 * replaceMarkdownLinkWithHTMLLink()
 */
describe('replaceMarkdownLinkWithHTMLLink()' /* function */, () => {
  test('should not do anything if no url', () => {
    const orig = 'foo bar'
    const result = h.replaceMarkdownLinkWithHTMLLink(orig)
    expect(result).toEqual(orig)
  })
  test('should replace a url', () => {
    const orig = 'foo [link](http://) bar'
    const result = h.replaceMarkdownLinkWithHTMLLink(orig)
    const expected = 'foo <a href="http://">link</a> bar'
    expect(result).toEqual(expected)
  })
  test('should replace > 1 url', () => {
    const orig = 'foo [link](http://) bar [link2](http://) baz [link3](noteplan://)'
    const result = h.replaceMarkdownLinkWithHTMLLink(orig)
    const expected = 'foo <a href="http://">link</a> bar <a href="http://">link2</a> baz <a href="noteplan://">link3</a>'
    expect(result).toEqual(expected)
  })
})

/*
 * convertBoldAndItalicToHTML()
 */
describe('convertBoldAndItalicToHTML()' /* function */, () => {
  test('with no url or bold/italic', () => {
    const orig = 'foo bar and nothing else'
    const result = h.convertBoldAndItalicToHTML(orig)
    expect(result).toEqual(orig)
  })
  test('with url', () => {
    const orig = 'Has a URL [NP Help](http://help.noteplan.co/) and nothing else'
    const result = h.convertBoldAndItalicToHTML(orig)
    expect(result).toEqual(orig)
  })
  test('with bold-italic and bold', () => {
    const orig = 'foo **bar** and ***nothing else*** ok?'
    const result = h.convertBoldAndItalicToHTML(orig)
    const expected = 'foo <b>bar</b> and <b><em>nothing else</em></b> ok?'
    expect(result).toEqual(expected)
  })
  test('with bold', () => {
    const orig = 'foo **bar** and __nothing else__ ok?'
    const result = h.convertBoldAndItalicToHTML(orig)
    const expected = 'foo <b>bar</b> and <b>nothing else</b> ok?'
    expect(result).toEqual(expected)
  })
  test('with bold and some in a URL', () => {
    const orig = 'foo **bar** and http://help.noteplan.co/something/this__and__that a more complex URL'
    const result = h.convertBoldAndItalicToHTML(orig)
    const expected = 'foo <b>bar</b> and http://help.noteplan.co/something/this__and__that a more complex URL'
    expect(result).toEqual(expected)
  })
  test('with bold and some in a URL', () => {
    const orig = 'foo **bar** and http://help.noteplan.co/something/this__end with a later__ to ignore'
    const result = h.convertBoldAndItalicToHTML(orig)
    const expected = 'foo <b>bar</b> and http://help.noteplan.co/something/this__end with a later__ to ignore'
    expect(result).toEqual(expected)
  })

  test('with italic', () => {
    const orig = 'foo *bar* and _nothing else_ ok?'
    const result = h.convertBoldAndItalicToHTML(orig)
    const expected = 'foo <em>bar</em> and <em>nothing else</em> ok?'
    expect(result).toEqual(expected)
  })
  test('with italic and some in a URL', () => {
    const orig = 'foo *bar* and http://help.noteplan.co/something/this_and_that a more complex URL'
    const result = h.convertBoldAndItalicToHTML(orig)
    const expected = 'foo <em>bar</em> and http://help.noteplan.co/something/this_and_that a more complex URL'
    expect(result).toEqual(expected)
  })
  test('with italic and some in a URL', () => {
    const orig = 'foo *bar* and http://help.noteplan.co/something/this_end with a later_ to ignore'
    const result = h.convertBoldAndItalicToHTML(orig)
    const expected = 'foo <em>bar</em> and http://help.noteplan.co/something/this_end with a later_ to ignore'
    expect(result).toEqual(expected)
  })
})

  describe('convertUnderlinedToHTML()' /* function */, () => {
    test('with no url or underlined', () => {
      const orig = 'foo bar and nothing else'
      const result = h.convertUnderlinedToHTML(orig)
      expect(result).toEqual(orig)
    })
    test('with url', () => {
      const orig = 'Has a URL [NP Help](http://help.noteplan.co/) and nothing else'
      const result = h.convertUnderlinedToHTML(orig)
      expect(result).toEqual(orig)
    })
    test('with underlined', () => {
      const orig = 'foo ~bar~ and nothing else'
      const result = h.convertUnderlinedToHTML(orig)
      expect(result).toEqual('foo <span class="underlined">bar</span> and nothing else')
    })
    test('with more underlined', () => {
      const orig = 'foo ~bar and baz~ and nothing else'
      const result = h.convertUnderlinedToHTML(orig)
      expect(result).toEqual('foo <span class="underlined">bar and baz</span> and nothing else')
    })
    test('with underlined and some in a URL', () => {
      const orig = 'Listen to [Test Markdown URL](https://clicks.test.com/some/with~underlined~pair-ok/ending)'
      const result = h.convertUnderlinedToHTML(orig)
      expect(result).toEqual(orig)
    })
    test('with long zoe link', () => {
      const orig = 'Listen to <a class="externalLink" href="https:\/\/clicks\.zoe\.com\/f\/a\/ZUR-0srQ-voOYivE4-3Cbg~~\/AAAHahA~\/fH9o0ZGdoctxiA8NAti-k_kpEV5DfcBrJIeeam2Wljd6UlF32coJF72IbaXEqXuz2Rc3802HgSB89r9AF3WTETv_oTnTmiMO1PJUB6L0lyl4zgV0wIeqN-cN7UCKE-w9ae9gwDezk5Le3Ki1PnFnKakfEhdrxfgAgdX28SS8PyM~"><i class="fa-regular fa-globe externalLinkIcon"><\/i>Protein on a plant-based diet | Prof. Tim Spector and Dr. Rupy Aujla ~ ZOE</a>$'
      const result = h.convertUnderlinedToHTML(orig)
      expect(result).toEqual(orig)
    })
  })

  describe('convertStrikethroughToHTML()' /* function */, () => {
    test('with no url or strikethrough', () => {
      const orig = 'foo bar and nothing else'
      const result = h.convertStrikethroughToHTML(orig)
      expect(result).toEqual(orig)
    })
    test('with url', () => {
      const orig = 'Has a URL [NP Help](http://help.noteplan.co/) and nothing else'
      const result = h.convertStrikethroughToHTML(orig)
      expect(result).toEqual(orig)
    })
    test('with strikethrough', () => {
      const orig = 'foo ~~bar~~ and nothing else'
      const result = h.convertStrikethroughToHTML(orig)
      expect(result).toEqual('foo <span class="strikethrough">bar</span> and nothing else')
    })
    test('with strikethrough and some in a URL', () => {
      const orig = 'Listen to [Low-carb diets and sugar spikes | Prof. Tim Spector ~ ZOE](https://clicks.zoe.com/f/a/dAgKh6AB8eEXtAsfVZAruQ~~/AAAHahA~/fH9o0ZGdoctxiA8NAti-k_kpEV5DfcBrJIeeam2Wljfzbxj0fcKOfK3AYKbmVevONgJ47zckYA_4vS_pNxs7JgRkrShVwPCAhgMGMHCRYPhB_HHOjoSolH6GF-1WvM08xMcWon8sQI9tDzxayAenpO0u1CJCyUeKVsDziwbA6RY~)'
      const result = h.convertStrikethroughToHTML(orig)
      expect(result).toEqual(orig)
    })
  })

describe('convertHashtagsToHTML()' /* function */, () => {
  test('with no hashtag', () => {
    const orig = 'foo bar and nothing else'
    const result = h.convertHashtagsToHTML(orig)
    expect(result).toEqual(orig)
  })
  test('with hashtag', () => {
    const orig = 'foo #bar and nothing else'
    const expected = 'foo <span class="hashtag">#bar</span> and nothing else'
    const result = h.convertHashtagsToHTML(orig)
    expect(result).toEqual(expected)
  })
  test.skip('with emoji hashtag', () => {
    const orig = 'foo #🇺🇸 and nothing else'
    const expected = 'foo <span class="hashtag">#🇺🇸</span> and nothing else'
    const result = h.convertHashtagsToHTML(orig)
    expect(result).toEqual(expected)
  })
  test('with unicode hashtag', () => {
    const orig = 'foo #КЛМНОПРСТУФ and nothing else'
    const expected = 'foo <span class="hashtag">#КЛМНОПРСТУФ</span> and nothing else'
    const result = h.convertHashtagsToHTML(orig)
    expect(result).toEqual(expected)
  })
  test('with multi-part hashtag', () => {
    const orig = 'foo #company/team/project bar'
    const expected = 'foo <span class="hashtag">#company/team/project</span> bar'
    const result = h.convertHashtagsToHTML(orig)
    expect(result).toEqual(expected)
  })
  test('with multiple hashtags', () => {
    const orig = 'foo #bar #baz and #nothing else'
    const expected = 'foo <span class="hashtag">#bar</span> <span class="hashtag">#baz</span> and <span class="hashtag">#nothing</span> else'
    const result = h.convertHashtagsToHTML(orig)
    expect(result).toEqual(expected)
  })
  test('does not treat hex colours inside style attributes as hashtags', () => {
    const orig =
      'TEST <span class="reminderMarker" style="color:var(--fg-reminderMarker, #26709e);background-color:var(--bg-reminderMarker, #d7ebf8)"><i class="fa-regular fa-fw fa-bell"></i></span>'
    const result = h.convertHashtagsToHTML(orig)
    expect(result).toEqual(orig)
    expect(result).not.toContain('class="hashtag"')
  })
})

describe('convertMentionsToHTML()' /* function */, () => {
  test('with no mention', () => {
    const orig = 'foo bar and nothing else'
    const result = h.convertMentionsToHTML(orig)
    expect(result).toEqual(orig)
  })
  test('with mention', () => {
    const orig = 'foo @bar and nothing else'
    const expected = 'foo <span class="attag">@bar</span> and nothing else'
    const result = h.convertMentionsToHTML(orig)
    expect(result).toEqual(expected)
  })
  test('with mention with (...)', () => {
    const orig = 'foo @bar(+2w) and nothing else'
    const expected = 'foo <span class="attag">@bar(+2w)</span> and nothing else'
    const result = h.convertMentionsToHTML(orig)
    expect(result).toEqual(expected)
  })
  test.skip('with emoji mention', () => {
    const orig = 'foo @🇺🇸 and nothing else'
    const expected = 'foo <span class="attag">@🇺🇸</span> and nothing else'
    const result = h.convertMentionsToHTML(orig)
    expect(result).toEqual(expected)
  })
  test('with unicode mention', () => {
    const orig = 'foo @КЛМНОПРСТУФ and nothing else'
    const expected = 'foo <span class="attag">@КЛМНОПРСТУФ</span> and nothing else'
    const result = h.convertMentionsToHTML(orig)
    expect(result).toEqual(expected)
  })
  test('with multi-part mention', () => {
    const orig = 'foo @company/team/project bar'
    const expected = 'foo <span class="attag">@company/team/project</span> bar'
    const result = h.convertMentionsToHTML(orig)
    expect(result).toEqual(expected)
  })
  test('with multiple mentions', () => {
    const orig = 'foo @bar @baz and @nothing else'
    const expected = 'foo <span class="attag">@bar</span> <span class="attag">@baz</span> and <span class="attag">@nothing</span> else'
    const result = h.convertMentionsToHTML(orig)
    expect(result).toEqual(expected)
  })
})

describe('makeRepeatMarkerHTML()' /* function */, () => {
  test('replaces @repeat with a repeat icon and keeps the parenthetical text', () => {
    const result = h.makeRepeatMarkerHTML('@repeat(+1w)')
    expect(result).toEqual('<span class="attag repeatMarker"><i class="fa-regular fa-repeat pad-right-small"></i>(+1w)</span>')
  })
  test('keeps interval and concrete date inside the parentheses', () => {
    const result = h.makeRepeatMarkerHTML('@repeat(1m, 2026-10-01)')
    expect(result).toEqual('<span class="attag repeatMarker"><i class="fa-regular fa-repeat pad-right-small"></i>(1m, 2026-10-01)</span>')
  })
  test('keeps native progress form such as (2/7)', () => {
    const result = h.makeRepeatMarkerHTML('@repeat(2/7)')
    expect(result).toContain('(2/7)')
    expect(result).toContain('fa-regular fa-repeat')
    expect(result).not.toContain('@repeat')
  })
  test('returns the original string when it is not an @repeat token', () => {
    expect(h.makeRepeatMarkerHTML('@Alice')).toEqual('@Alice')
    expect(h.makeRepeatMarkerHTML('')).toEqual('')
  })
})

describe('getNoteLinkDisplayText()', () => {
  test('returns plain title unchanged when short', () => {
    expect(h.getNoteLinkDisplayText('Foo')).toEqual('Foo')
  })
  test('uses alias instead of title', () => {
    expect(h.getNoteLinkDisplayText('Very Long Note Title#Heading', 'short')).toEqual('short')
  })
  test('drops #heading when no alias', () => {
    expect(h.getNoteLinkDisplayText('Acme Project#Timeline')).toEqual('Acme Project')
  })
  test('truncates titles longer than 50 with …', () => {
    const long = 'A'.repeat(60)
    expect(h.getNoteLinkDisplayText(long)).toEqual(`${'A'.repeat(50)}…`)
  })
  test('truncates alias longer than 50 with …', () => {
    const longAlias = 'B'.repeat(55)
    expect(h.getNoteLinkDisplayText('Title#H', longAlias)).toEqual(`${'B'.repeat(50)}…`)
  })
  test('drops heading then truncates', () => {
    const long = `${'C'.repeat(60)}#Heading`
    expect(h.getNoteLinkDisplayText(long)).toEqual(`${'C'.repeat(50)}…`)
  })
})

describe('getNoteContentAsHTML() horizontal rules', () => {
  const note = { filename: 'Notes/Example.md' }

  test('renders --- after frontmatter as a horizontal rule, not a setext heading', async () => {
    const content = ['---', 'title: My Note', 'tags: a', '---', 'My Note', '---', 'Hello'].join('\n')
    const html = await h.getNoteContentAsHTML(content, note)
    expect(html).toContain('<h1 id="mynote">My Note</h1>')
    expect(html).not.toContain('<h2')
    expect(html).toContain('<hr />')
    expect(html).toContain('class="frontmatter"')
  })

  test('leaves --- inside a fenced code block', async () => {
    const content = ['---', 'title: My Note', 'tags: a', '---', '# My Note', '', '```', 'keep', '---', 'me', '```'].join('\n')
    const html = await h.getNoteContentAsHTML(content, note)
    expect(html).not.toContain('<hr />')
    expect(html).toContain('---')
  })

  test('renders frontmatter fields as a two-column table and keeps title as the H1', async () => {
    const content = ['---', 'title: "My Note"', 'author: Jonathan', 'link: https://example.com/a', 'note: a < b & c', '---', '# My Note', 'Hello'].join('\n')
    const html = await h.getNoteContentAsHTML(content, note)
    expect(html).toContain('<h1 id="mynote">My Note</h1>')
    expect(html).toContain('<table class="frontmatter-fields"><tbody>')
    expect(html).toContain('<td class="frontmatter-key">author</td><td class="frontmatter-value">Jonathan</td>')
    expect(html).toContain('<td class="frontmatter-key">link</td><td class="frontmatter-value">https://example.com/a</td>')
    expect(html).toContain('<td class="frontmatter-key">note</td><td class="frontmatter-value">a &lt; b &amp; c</td>')
    expect(html).not.toContain('frontmatter-key">title<')
    expect(html).not.toContain('<p>author:')
  })

  test('keeps wrapped frontmatter values in the value cell', async () => {
    const content = ['---', 'notes: |', '  hello', '  world', 'tags:', '  - one', '  - two', 'status: draft', '---', 'Body'].join('\n')
    const html = await h.getNoteContentAsHTML(content, note)
    expect(html).toContain('<td class="frontmatter-key">notes</td><td class="frontmatter-value">hello<br>world</td>')
    expect(html).toContain('<td class="frontmatter-key">tags</td><td class="frontmatter-value">- one<br>- two</td>')
    expect(html).toContain('<td class="frontmatter-key">status</td><td class="frontmatter-value">draft</td>')
  })

  test('renders a body --- with no frontmatter as a horizontal rule', async () => {
    const content = ['Hello', '---', 'There'].join('\n')
    const html = await h.getNoteContentAsHTML(content, note)
    expect(html).not.toContain('<h2')
    expect(html).toContain('<hr />')
    expect(html).toContain('<p>Hello</p>')
    expect(html).toContain('<p>There</p>')
  })
})

describe('getNoteContentAsHTML() tasks and checklists', () => {
  const note = { filename: 'Notes/Example.md' }

  test('renders a cancelled task with the theme class and an x-mark icon', async () => {
    const content = '* [-] Add the iOS settings updater system back in #na'
    const html = await h.getNoteContentAsHTML(content, note)
    expect(html).toContain('class="task-list-item cancelled"')
    expect(html).toContain('fa-circle-xmark')
    expect(html).toContain('Add the iOS settings updater system back in')
    expect(html).toContain('<span class="hashtag">#na</span>')
    expect(html).not.toContain('type="checkbox"')
    expect(html).not.toContain('<del')
    expect(html).not.toContain('[-]')
    expect(html).not.toContain('np-preview-task')
  })

  test('renders a cancelled checklist item and a quoted cancelled task', async () => {
    const content = ['+ [-] checklist item', '> * [-] quoted cancel'].join('\n')
    const html = await h.getNoteContentAsHTML(content, note)
    expect(html).toContain('class="task-list-item cancelled checklist"')
    expect(html).toContain('fa-square-xmark')
    expect(html).toContain('fa-circle-xmark')
    expect(html).toContain('checklist item')
    expect(html).toContain('quoted cancel')
    expect(html).toContain('<blockquote>')
    expect(html).not.toContain('[-]')
    expect(html).not.toContain('type="checkbox"')
  })

  test('renders open, done, and scheduled tasks with distinct icons', async () => {
    const content = ['* [ ] open task', '* [x] done thing', '* [>] later item'].join('\n')
    const html = await h.getNoteContentAsHTML(content, note)
    expect(html).toContain('<ul class="task-list">')
    expect(html).toContain('class="task-list-item todo"')
    expect(html).toContain('<span class="task-text">open task</span>')
    expect(html).toContain('fa-fw fa-circle"')
    expect(html).toContain('class="task-list-item checked"')
    expect(html).toContain('fa-circle-check')
    expect(html).toContain('class="task-list-item task-scheduled"')
    expect(html).toContain('fa-clock-four')
    expect(html).not.toContain('fa-circle-arrow-right')
    expect(html).not.toContain('type="checkbox"')
    expect(html).not.toContain('<del')
  })

  test('renders a scheduled checklist with a square clock', async () => {
    const content = '+ [>] later check'
    const html = await h.getNoteContentAsHTML(content, note)
    expect(html).toContain('class="task-list-item task-scheduled checklist"')
    expect(html).toContain('task-icon-square-clock')
    expect(html).not.toContain('fa-clock-four')
  })

  test('renders an open checklist with a square icon', async () => {
    const content = '+ [ ] checklist item'
    const html = await h.getNoteContentAsHTML(content, note)
    expect(html).toContain('class="task-list-item todo checklist"')
    expect(html).toContain('fa-square')
    expect(html).not.toContain('fa-circle')
  })

  test('keeps a nested task inside its parent item', async () => {
    const content = ['* [ ] parent', '    * [ ] child task'].join('\n')
    const html = await h.getNoteContentAsHTML(content, note)
    expect(html).toContain('parent')
    expect(html).toContain('child task')
    expect(html).toMatch(/<li class="task-list-item todo"[^>]*>[\s\S]*<ul[\s\S]*child task/)
  })

  test('adds the theme priority class for !, !!, !!!, and >>', async () => {
    const content = ['* [ ] ! low', '* [x] !! mid', '+ [ ] !!! high', '* [>] >> working'].join('\n')
    const html = await h.getNoteContentAsHTML(content, note)
    expect(html).toContain('class="task-list-item todo priority1"')
    expect(html).toContain('class="task-list-item checked priority2"')
    expect(html).toContain('class="task-list-item todo checklist priority3"')
    expect(html).toContain('class="task-list-item task-scheduled priority4"')
  })

  test('leaves a cancelled task inside a code fence unchanged', async () => {
    const content = ['```', '* [-] not a task', '```'].join('\n')
    const html = await h.getNoteContentAsHTML(content, note)
    expect(html).toContain('[-]')
    expect(html).not.toContain('np-preview-task')
    expect(html).not.toContain('fa-circle-xmark')
  })
})

describe('getNoteContentAsHTML() text after lists', () => {
  const note = { filename: 'Notes/Example.md' }

  test('unindented text straight after a nested list is a new paragraph', async () => {
    const html = await h.getNoteContentAsHTML('- one\n\t- two\nText after\n- three', note)
    expect(html).toMatch(/two<\/li><\/ul><\/li>\s*<\/ul>\s*<p>Text after<\/p>\s*<ul>\s*<li>three/)
  })

  test('indented text after a bullet stays in the list item', async () => {
    const html = await h.getNoteContentAsHTML('- one\n  more', note)
    expect(html).not.toContain('<p>')
  })

  test('code fence content that looks like a list is unchanged', async () => {
    const html = await h.getNoteContentAsHTML('```\n- one\ntext\n```', note)
    expect(html).toContain('- one\ntext')
  })
})

describe('getNoteContentAsHTML() lines after blockquotes', () => {
  const note = { filename: 'Notes/Example.md' }
  const afterQuote = async (rest) => (await h.getNoteContentAsHTML(`> quote\n${rest}`, note)).split('</blockquote>')[1]

  test.each([
    ['bullet', '- item', '<li>item'],
    ['task', '* [ ] item', 'task-list-item'],
    ['numbered item', '1. item', '<ol>'],
    ['heading', '## Heading', '<h2'],
    ['code fence', '```\ncode\n```', '<pre><code>code'],
    ['table', '| a | b |\n| --- | --- |\n| c | d |', '<table>'],
    ['mermaid block', "<pre class='mermaid'>\ngraph TD\n</pre>", "<pre class='mermaid'>"],
    ['horizontal rule', '---', '<hr />'],
    ['bullet after a wrapped text line', 'more\n- item', '<li>item'],
  ])('a %s ends the quote', async (_name, rest, expected) => {
    expect(await afterQuote(rest)).toContain(expected)
  })

  test('text and further quote lines stay in the quote', async () => {
    const html = await h.getNoteContentAsHTML('> quote\nmore\n> - item\n> last', note)
    expect(html.match(/<blockquote>/g)).toHaveLength(1)
    expect(html.trim().endsWith('</blockquote>')).toBe(true)
    expect(html).toContain('more')
  })
})

describe('NP calendar event links', () => {
  const note = { filename: 'Notes/Example.md' }
  const link = (title, id = '8A2C2207-98C9-40C1-9489-242CFFF95435') => `![📅](2023-10-26 14:00:::${id}:::NA:::${title}:::#1BADF8)`

  test('getNoteContentAsHTML() shows icon and title, not the raw link', async () => {
    const html = await h.getNoteContentAsHTML(`- one\n\t- two\nA calendar event: ${link('1CB Team #meeting')}`, note, { smartTypography: true })
    expect(html).toContain(
      '<p>A calendar event: <i class="fa-regular fa-calendar event-link-icon"></i> <span class="event-link" style="--event-color: #1BADF8">1CB Team <span class="hashtag">#meeting</span></span></p>',
    )
    expect(html).not.toContain('8A2C2207')
  })

  test('getNoteContentAsHTML() leaves event links in code alone', async () => {
    const html = await h.getNoteContentAsHTML(`\`${link('A')}\`\n\n\`\`\`\n${link('B')}\n\`\`\``, note)
    expect(html).not.toContain('event-link')
  })

  test('simplifyNPEventLinksForHTML() handles several links, colons in titles, and non-UUID ids', () => {
    const html = h.simplifyNPEventLinksForHTML(`${link('Call: Bob')} and ${link('Lunch', '6qr6nbulhd7k3aakvf61atfsrd@google.com')}`)
    expect(html).toContain('>Call: Bob</span> and <i')
    expect(html).toContain('>Lunch</span>')
  })
})

describe('findNoteLinksForDisplay()', () => {
  test('returns empty array when no note links', () => {
    expect(h.findNoteLinksForDisplay('no links here')).toEqual([])
  })
  test('finds plain note link and strips heading in displayText', () => {
    const results = h.findNoteLinksForDisplay('See [[Acme Project#Timeline]] today')
    expect(results).toHaveLength(1)
    expect(results[0].noteTitleInner).toEqual('Acme Project#Timeline')
    expect(results[0].displayText).toEqual('Acme Project')
    expect(results[0].alias).toEqual('')
  })
  test('finds aliased note link and prefers alias for displayText', () => {
    const results = h.findNoteLinksForDisplay('See [short]([[Very Long Title#Section]]) today')
    expect(results).toHaveLength(1)
    expect(results[0].fullMatch).toEqual('[short]([[Very Long Title#Section]])')
    expect(results[0].noteTitleInner).toEqual('Very Long Title#Section')
    expect(results[0].alias).toEqual('short')
    expect(results[0].displayText).toEqual('short')
  })
  test('does not also return the inner [[...]] of an aliased link', () => {
    const results = h.findNoteLinksForDisplay('[a]([[Title]]) and [[Other]]')
    expect(results).toHaveLength(2)
    const displayTexts = results.map((r) => r.displayText).sort()
    expect(displayTexts).toEqual(['Other', 'a'])
  })
  test('truncates long plain titles', () => {
    const long = 'X'.repeat(60)
    const results = h.findNoteLinksForDisplay(`[[${long}]]`)
    expect(results[0].displayText).toEqual(`${'X'.repeat(50)}…`)
  })
  test('returns matches sorted by startIndex descending', () => {
    const results = h.findNoteLinksForDisplay('[[First]] then [[Second]]')
    expect(results[0].noteTitleInner).toEqual('Second')
    expect(results[1].noteTitleInner).toEqual('First')
    expect(results[0].startIndex).toBeGreaterThan(results[1].startIndex)
  })
})

