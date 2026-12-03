/* global describe, expect, test, beforeAll, beforeEach, it */
import * as p from '../paragraph'

import { Calendar, Clipboard, CommandBar, DataStore, Editor, NotePlan, Note, Paragraph } from '@mocks/index'

beforeAll(() => {
  global.Calendar = Calendar
  global.Clipboard = Clipboard
  global.CommandBar = CommandBar
  global.DataStore = DataStore
  global.Editor = Editor
  global.NotePlan = NotePlan
  DataStore.settings['_logLevel'] = 'none' //change this to DEBUG to get more logging. Or 'none' to get none.
})

beforeEach(() => {
  const paragraphs = [
    new Paragraph({ type: 'title', content: 'theTitle', headingLevel: 1, indents: 0, lineIndex: 0 }),
    new Paragraph({ type: 'text', content: 'line 2', headingLevel: 1, indents: 0, lineIndex: 1 }),
    new Paragraph({ type: 'empty', content: '', headingLevel: 1, indents: 0, lineIndex: 2 }),
    new Paragraph({ type: 'text', content: 'line 3', headingLevel: 1, indents: 0, lineIndex: 3 }),
  ]
  Editor.note = new Note({ paragraphs })
})

describe('paragraph.js', () => {
  describe('stripAllURIsAndNoteLinks()', () => {
    test('should return empty string for empty input', () => {
      const result = p.stripAllURIsAndNoteLinks('')
      expect(result).toEqual('')
    })
    test('should leave text alone without any URIs or note links', () => {
      const result = p.stripAllURIsAndNoteLinks('Something about tennis')
      expect(result).toEqual('Something about tennis')
    })
    test('should remove all URLs', () => {
      const result = p.stripAllURIsAndNoteLinks('Something about http://www.tennis.org/ and https://www.wimbledon.org/')
      expect(result).toEqual('Something about  and')
    })
    test('should remove all note links', () => {
      const result = p.stripAllURIsAndNoteLinks('Something about [[link with#tag]] and [[link without that tag]]')
      expect(result).toEqual('Something about  and')
    })
    test('should remove all types', () => {
      const result = p.stripAllURIsAndNoteLinks(
        'Something about http://www.tennis.org/ and [Wimbledon](https://www.wimbledon.org/) and [[link with#tag]] and [[link without that tag]]',
      )
      expect(result).toEqual('Something about  and Wimbledon and  and')
    })
    test('should remove all URIs and note links', () => {
      const result = p.stripAllURIsAndNoteLinks('Something about http://www.tennis.org/ and https://www.wimbledon.org/ and [[link with#tag]] and [[link without that tag]]')
      expect(result).toEqual('Something about  and  and  and')
    })
    test('should leave markdown title', () => {
      const result = p.stripAllURIsAndNoteLinks('Something about [title](http://www.tennis.org/)')
      expect(result).toEqual('Something about title')
    })
    test('should leave markdown image title', () => {
      const result = p.stripAllURIsAndNoteLinks('Something about ![image title](http://www.tennis.org/)')
      expect(result).toEqual('Something about !image title')
    })
    test('should leave bare domain name', () => {
      const result = p.stripAllURIsAndNoteLinks('* !!! buy epic passes www.beavercreek.com for family (breakeven at 4 days of skiing) for family (breakeven at 4 days of skiing) @repeat(2/7) ^sleu9a >2025-10-07')
      expect(result).toEqual('* !!! buy epic passes www.beavercreek.com for family (breakeven at 4 days of skiing) for family (breakeven at 4 days of skiing) @repeat(2/7) ^sleu9a >2025-10-07')
    })
  })

  describe('stripDoneDateTimeMentions()', () => {
    test('should remove @done(YYYY-MM-DD HH:MM) mention', () => {
      const result = p.stripDoneDateTimeMentions('Something about @done(2025-01-01 12:30)')
      expect(result).toEqual('Something about')
    })
    test('should remove @done(YYYY-MM-DD HH:MMAM) mention', () => {
      const result = p.stripDoneDateTimeMentions('Something about @done(2025-01-01 12:30AM)')
      expect(result).toEqual('Something about')
    })
    test('should remove @done(YYYY-MM-DD HH:MM PM) mention', () => {
      const result = p.stripDoneDateTimeMentions('Something about @done(2025-01-01 12:30 PM)')
      expect(result).toEqual('Something about')
    })
    test('should not remove @done(YYYY-MM-DD) mention (without time)', () => {
      const result = p.stripDoneDateTimeMentions('Something about @done(2025-01-01)')
      expect(result).toEqual('Something about @done(2025-01-01)')
    })
    test('should remove multiple @done(with time) mentions', () => {
      const result = p.stripDoneDateTimeMentions('Something about @done(2025-01-01) @done(2025-01-01 12:30AM)  @done(2025-01-01 12:30 PM) @done')
      expect(result).toEqual('Something about @done(2025-01-01) @done')
    })
  })

  describe('stripDoneMentions()', () => {
    test('removes a date-only @done mention and the space before it', () => {
      expect(p.stripDoneMentions('* [ ] Call @done(2026-05-03)')).toEqual('* [ ] Call')
    })
    test('removes an @done mention that includes a time', () => {
      expect(p.stripDoneMentions('* [ ] Call @done(2026-05-03 10:30 AM) tomorrow')).toEqual('* [ ] Call tomorrow')
    })
    test('removes an @done mention that includes a time', () => {
      expect(p.stripDoneMentions('* [ ] Call @done(2026-05-03 04:30PM) tomorrow')).toEqual('* [ ] Call tomorrow')
    })
    test('leaves a line with no @done mention unchanged', () => {
      expect(p.stripDoneMentions('* [ ] Call >2026-05-03')).toEqual('* [ ] Call >2026-05-03')
    })
    test('removes a line with bare @done mention', () => {
      expect(p.stripDoneMentions('* [ ] Call >2026-05-03 @done')).toEqual('* [ ] Call >2026-05-03')
    })
    test('removes a line with multiple @done mentions', () => {
      expect(p.stripDoneMentions('* [ ] Call >2026-05-03 @done(2026-05-03 10:30 AM) @done')).toEqual('* [ ] Call >2026-05-03')
    })
  })

  describe('isTermInURL()', () => {
    test('should find search term in a URL', () => {
      const result = p.isTermInURL('tennis', 'Something about http://www.tennis.org/')
      expect(result).toEqual(true)
    })
    test('should not find search term in a URL as it is also in rest of line (1)', () => {
      const result = p.isTermInURL('tennis', 'Something about tennis in http://www.tennis.org/')
      expect(result).toEqual(false)
    })
    test('should not find search term in a URL as it is also in rest of line (2)', () => {
      const result = p.isTermInURL('return', '* TEST  [Returns](https://www.energyavenue.com/returns/)')
      expect(result).toEqual(false)
    })
    test('should find search term in a markdown link URL', () => {
      const result = p.isTermInURL('tennis', 'Something about [title](http://www.tennis.org/booster).')
      expect(result).toEqual(true)
    })
    test('should not find search term in a file path as in rest of line as well', () => {
      const result = p.isTermInURL('tennis', 'Something about [tennis](http://www.tennis.org/booster).')
      expect(result).toEqual(false)
    })
    test('should find search term in a file path', () => {
      const result = p.isTermInURL('tennis', 'Something about file://bob/things/tennis/booster.')
      expect(result).toEqual(true)
    })
    test('should find search term in a NotePlan callback', () => {
      const result = p.isTermInURL(
        'callback',
        "<@763430583702519878> I think I may have discovered an issue with the Search Extensions plugin. I'm using '/saveSearchOverNotes' and I'm unable to update the document using the url link. My search terms do have @mentions in them so I thought it might be the issue you identified the other day, but I've noticed that the url uses the plugin command, 'saveSearchResults' rather than 'saveSearchOverNotes'.I think it may be doing this for the other versions of save search too. When I manually change the url, it refreshes fine. See eg: noteplan://x-callback-url/runPlugin?pluginID=jgclark.SearchExtensions&command=saveSearchResults&arg0=",
      )
      expect(result).toEqual(true)
    })
    test('should not find search term in a file path as it is in rest of line', () => {
      const result = p.isTermInURL('tennis', 'Something about tennis in file://bob/things/tennis/booster.')
      expect(result).toEqual(false)
    })
    test('should not find term in regular text with unrelated URL', () => {
      const result = p.isTermInURL('tennis', 'And http://www.bbc.co.uk/ and then tennis.org')
      expect(result).toEqual(false)
    })
    test('should find term in regular text with mixed Caps', () => {
      const result = p.isTermInURL('Tennis', 'And http://www.tennis.org/')
      expect(result).toEqual(true)
    })
    test('should find term in regular text with ALL CAPS', () => {
      const result = p.isTermInURL('TENNIS', 'And http://www.tennis.org/')
      expect(result).toEqual(true)
    })
    test('should not find term in string with no URI', () => {
      const result = p.isTermInURL('tennis', 'Lots about tennis, but no URI at all')
      expect(result).toEqual(false)
    })
    test('should not find term in string with several URIs', () => {
      const result = p.isTermInURL('tennis', 'Lots about tennis, but not in this https://example.com/ or this https://example2.com/')
      expect(result).toEqual(false)
    })
    test('should match term #test in string with multiple URIs that contain it', () => {
      const result = p.isTermInURL(
        '#term',
        'The [`test do`](https://rubydoc.brew.sh/Formula#test-class_method) block automatically creates and changes to a temporary directory which is deleted after run. You can access this [`Pathname`](https://rubydoc.brew.sh/Pathname) with the [`testpath`](https://rubydoc.brew.sh/Formula#testpath-instance_method) function. The environment variable `HOME` is set to [`testpath`](https://rubydoc.brew.sh/Formula#testpath-instance_method) within the [`test do`](https://rubydoc.brew.sh/Formula#test-class_method) block.',
      )
      expect(result).toEqual(true)
    })
    test('should match term #test in string with one URI that contains it our of several URIs', () => {
      const result = p.isTermInURL(
        '#term',
        'The [do](https://rubydoc.brew.sh/Formula-test-class_method) block automatically creates and changes to a temporary directory which is deleted after run. You can access this [Pathname](https://rubydoc.brew.sh/Pathname) with the [`testpath`](https://rubydoc.brew.sh/Formula-#test-path-instance_method) function. The environment variable `HOME` is set to [`testpath`](https://rubydoc.brew.sh/Formula#testpath-instance_method) within the [do](https://rubydoc.brew.sh/Formula-test-class_method) block.',
      )
      expect(result).toEqual(true)
    })
  })

  describe('isTermInMarkdownPath()', () => {
    test('should find search term in an markdown link URL', () => {
      const result = p.isTermInMarkdownPath('tennis', 'Something in [title](http://www.tennis.org/)')
      expect(result).toEqual(true)
    })
    test('should find search term in an markdown image URL', () => {
      const result = p.isTermInMarkdownPath('tennis', 'Something in ![image](http://www.tennis.org/)')
      expect(result).toEqual(true)
    })
    test('should not find search term in a markdown link URL as it is in rest of line', () => {
      const result = p.isTermInMarkdownPath('tennis', 'Something about tennis in [file title](http://www.bbc.org/booster).')
      expect(result).toEqual(false)
    })
    test('should not find search term in a markdown link title', () => {
      const result = p.isTermInMarkdownPath('tennis', 'Something about [tennis](http://www.bbc.org/booster).')
      expect(result).toEqual(false)
    })
    test('should find search term in a file path', () => {
      const result = p.isTermInMarkdownPath('tennis', 'Something about Bob in [Bob link](file://bob/things/tennis/booster) here.')
      expect(result).toEqual(true)
    })
    test('should not find search term in a file path as it is in rest of line', () => {
      const result = p.isTermInMarkdownPath('tennis', 'Something about tennis in file://bob/things/tennis/booster.')
      expect(result).toEqual(false)
    })
    test('should find search term with no caps', () => {
      const result = p.isTermInMarkdownPath('cabbage', 'Something in [this link](http://example.com/cabbage/patch).')
      expect(result).toEqual(true)
    })
    test('should find search term with Initial Caps', () => {
      const result = p.isTermInMarkdownPath('Cabbage', 'Something in [this link](http://example.com/cabbage/patch).')
      expect(result).toEqual(true)
    })
    test('should find search term with All CAPS', () => {
      const result = p.isTermInMarkdownPath('CABBAGE', 'Something in [this link](http://example.com/cabbage/patch).')
      expect(result).toEqual(true)
    })
  })

  describe('isTermInEventLinkHiddenPart()', () => {
    test('should return false for empty search term', () => {
      const result = p.isTermInEventLinkHiddenPart('', 'This is an event: ![📅](2022-05-06 07:15:::6qr6nbulhd7k3aakvf61atfsrd@google.com:::NA:::Work-out @ Home:::#1BADF8)')
      expect(result).toEqual(false)
    })
    test('should return false with empty input string', () => {
      const result = p.isTermInEventLinkHiddenPart('07:15', '')
      expect(result).toEqual(false)
    })
    test('should return false when term is not in any part of input string', () => {
      const result = p.isTermInEventLinkHiddenPart(
        'Home',
        'This is a work event: ![📅](2022-05-06 07:15:::6qr6nbulhd7k3aakvf61atfsrd@google.com:::NA:::Work event with @Bob:::#1BADF8)',
      )
      expect(result).toEqual(false)
    })
    test('should return false when term is within datetime part of an event link', () => {
      const result = p.isTermInEventLinkHiddenPart('07:15', '![📅](2022-05-06 07:15:::F9766457-9C4E-49C8-BC45-D8D821280889:::NA:::Work-out @ Home:::#1BADF8)')
      expect(result).toEqual(false)
    })
    test('should return false when term is within title part of an event link', () => {
      const result = p.isTermInEventLinkHiddenPart('Home', 'This is an event: ![📅](2022-05-06 07:15:::F9766457-9C4E-49C8-BC45-D8D821280889:::NA:::Work-out @ Home:::#1BADF8)')
      expect(result).toEqual(false)
    })
    test('should find color-code (like a hashtag) within colour part of event link', () => {
      const result = p.isTermInEventLinkHiddenPart('#1BADF8', '![📅](2022-05-06 07:15:::F9766457-9C4E-49C8-BC45-D8D821280889:::NA:::Work-out @ Home:::#1BADF8)')
      expect(result).toEqual(true)
    })
    test('should find color-code (like a hashtag) within colour part of event link test 2', () => {
      const result = p.isTermInEventLinkHiddenPart('#1BADF8', `![📅](2025-08-28 10:00:::F11EDC8D-95A8-4753-B767-714108536904:::NA:::decide 31/8 sermon point \'"Meals with the Risen Jesus"' %28Luke 24.13-35%29 at:::#1BADF8)`)
      expect(result).toEqual(true)
    })
    test('should find "BC45" within UUID part of event link', () => {
      const result = p.isTermInEventLinkHiddenPart('BC45', '![📅](2022-05-06 07:15:::F9766457-9C4E-49C8-BC45-D8D821280889:::NA:::Work-out @ Home:::#1BADF8)')
      expect(result).toEqual(true)
    })
  })

  /** tests for isTermInNotelinkOrURI */
  describe('isTermInNotelinkOrURI', () => {
    test('should return false for empty search term', () => {
      expect(p.isTermInNotelinkOrURI('', '[[link with#tag]] but empty search term')).toBe(false)
    })

    test('should return true when term is in notelink', () => {
      expect(p.isTermInNotelinkOrURI('#tag', '[[link with#tag]]')).toBe(true)
    })

    test('should return false when term is not in notelink', () => {
      expect(p.isTermInNotelinkOrURI('#tag', '[[link without that tag]]')).toBe(false)
    })

    test('should return false when term is outside notelink', () => {
      expect(p.isTermInNotelinkOrURI('#tag', 'string has #tag [[but link without]]')).toBe(false)
    })

    test('should return false when term is after notelink', () => {
      expect(p.isTermInNotelinkOrURI('#tag', 'string has [[but link without]] and  #tag after')).toBe(false)
    })

    test('should return true when term is in URL', () => {
      expect(p.isTermInNotelinkOrURI('#tag', 'term is in URL http://bob.com/page#tag')).toBe(true)
    })

    test('should return false (but not error) when complex mention is in URL', () => {
      expect(p.isTermInNotelinkOrURI('@repeat(+2w)', 'term is in URL http://bob.com/page#tag')).toBe(false)
    })

    test('should return false when term is outside URL', () => {
      expect(p.isTermInNotelinkOrURI('#tag', 'string has http://bob.com/page #tag')).toBe(false)
    })
    test('should return false when term is before URL', () => {
      expect(p.isTermInNotelinkOrURI('#tag', 'string has #tag before not in http://bob.com/URL')).toBe(false)
    })
  })

  describe('findStartOfActivePartOfNote()', () => {
    // Note: needs to be created this way to trigger the mock required for the appendParagraph() function
    let paras = [new Paragraph()]
    const noteA = new Note({ paras })
    test('should return 0 (empty note A)', () => {
      const result = p.findStartOfActivePartOfNote(noteA)
      expect(result).toEqual(0)
    })

    // Note: needs to be created this way to trigger the mock required for the appendParagraph() function
    // TODO(@dwertheimer):, I don't understand why lineIndex needs to be set, for it looks like the note mock covers the setting of these?
    paras = [new Paragraph({ type: 'title', lineIndex: 0, content: 'NoteB Title', headingLevel: 1 })]
    const noteB = new Note({ paras })
    test('should find at line 0 (note B)', () => {
      const result = p.findStartOfActivePartOfNote(noteB)
      expect(result).toEqual(0)
    })

    const noteCA = {
      paragraphs: [
        { type: 'title', lineIndex: 0, content: 'NoteCA Title', headingLevel: 1 },
        { type: 'empty', lineIndex: 1 },
        { type: 'title', lineIndex: 2, content: 'Section 1', headingLevel: 2 },
      ],
    }
    test('should find at line 1 (note C)', () => {
      const result = p.findStartOfActivePartOfNote(noteCA)
      expect(result).toEqual(1)
    })

    const noteCB = {
      paragraphs: [
        { type: 'title', lineIndex: 0, content: 'Section 1', headingLevel: 2 },
        { type: 'empty', lineIndex: 1 },
        { type: 'title', lineIndex: 2, content: 'Section 2', headingLevel: 2 },
      ],
    }
    test('should find at line 0 (note CB)', () => {
      const result = p.findStartOfActivePartOfNote(noteCB)
      expect(result).toEqual(0)
    })

    const noteD = {
      paragraphs: [
        { type: 'separator', lineIndex: 0, content: '---', headingLevel: 0 },
        { type: 'text', lineIndex: 1, content: 'title: NoteD', headingLevel: 0 },
        { type: 'text', lineIndex: 2, content: 'field: value here', headingLevel: 0 },
        { type: 'separator', lineIndex: 3, content: '---', headingLevel: 0 },
        { type: 'title', lineIndex: 4, content: 'Section A heading level 2 ', headingLevel: 2 },
        { type: 'text', lineIndex: 5, content: 'A note line', headingLevel: 2 },
      ],
    }
    test('should find at line 4 (note D)', () => {
      const result = p.findStartOfActivePartOfNote(noteD)
      expect(result).toEqual(4)
    })

    const noteE = {
      paragraphs: [
        { type: 'separator', lineIndex: 0, content: '---', headingLevel: 0 },
        { type: 'text', lineIndex: 1, content: 'title: NoteE', headingLevel: 0 },
        { type: 'text', lineIndex: 2, content: 'field: value here', headingLevel: 0 },
        { type: 'separator', lineIndex: 3, content: '---', headingLevel: 0 },
        { type: 'text', lineIndex: 4, content: '#metadata line', headingLevel: 2 },
        { type: 'empty', lineIndex: 5 },
        { type: 'text', lineIndex: 6, content: 'A note line', headingLevel: 2 },
      ],
    }
    test('should find at line 4 (note E) — first line after frontmatter, no preamble skip', () => {
      const result = p.findStartOfActivePartOfNote(noteE)
      expect(result).toEqual(4)
    })

    const noteF = {
      paragraphs: [
        { type: 'title', lineIndex: 0, content: 'NoteF Title', headingLevel: 1 },
        { type: 'text', lineIndex: 1, content: '#metadata line', headingLevel: 2 },
        { type: 'title', lineIndex: 2, content: 'Section 1', headingLevel: 2 },
      ],
    }
    test('should find at line 1 (note F) — first line after title, no preamble skip', () => {
      const result = p.findStartOfActivePartOfNote(noteF)
      expect(result).toEqual(1)
    })

    const noteG = {
      paragraphs: [
        { type: 'title', lineIndex: 0, content: 'NoteG Title', headingLevel: 1 },
        { type: 'text', lineIndex: 1, content: 'first line of preamble' },
        { type: 'text', lineIndex: 2, content: 'next preamble followed by blank line' },
        { type: 'empty', lineIndex: 3 },
        { type: 'title', lineIndex: 4, content: 'Section 1', headingLevel: 2 },
        { type: 'open', lineIndex: 5, content: 'task 1' },
        { type: 'text', lineIndex: 6, content: 'some ordinary text' },
        { type: 'empty', lineIndex: 7 },
        { type: 'title', lineIndex: 8, content: 'Section 2', headingLevel: 3 },
        { type: 'quote', lineIndex: 9, content: 'quotation' },
        { type: 'done', lineIndex: 10, content: 'task 3 done' },
      ],
    }
    test('note G: find at lineIndex 1 (first line after title)', () => {
      const result = p.findStartOfActivePartOfNote(noteG)
      expect(result).toEqual(1)
    })

    const noteH = {
      paragraphs: [
        { type: 'title', lineIndex: 0, content: 'NoteH Title', headingLevel: 1 },
        { type: 'text', lineIndex: 1, content: 'first line of preamble' },
        { type: 'text', lineIndex: 2, content: 'next preamble followed by separator' },
        { type: 'separator', lineIndex: 3, content: '---' },
        { type: 'title', lineIndex: 4, content: 'Section 1', headingLevel: 2 },
        { type: 'open', lineIndex: 5, content: 'task 1' },
        { type: 'text', lineIndex: 6, content: 'some ordinary text' },
        { type: 'empty', lineIndex: 7 },
        { type: 'title', lineIndex: 8, content: 'Section 2', headingLevel: 3 },
        { type: 'quote', lineIndex: 9, content: 'quotation' },
        { type: 'done', lineIndex: 10, content: 'task 3 done' },
      ],
    }
    test('note H: find at lineIndex 1 (first line after title)', () => {
      const result = p.findStartOfActivePartOfNote(noteH)
      expect(result).toEqual(1)
    })

    const noteI = {
      paragraphs: [
        { type: 'title', lineIndex: 0, content: 'NoteI Title', headingLevel: 1 },
        { type: 'text', lineIndex: 1, content: 'first line of preamble' },
        { type: 'text', lineIndex: 2, content: 'next preamble followed by blank line' },
        { type: 'title', lineIndex: 3, content: 'Section 1', headingLevel: 2 },
        { type: 'open', lineIndex: 4, content: 'task 1' },
        { type: 'text', lineIndex: 5, content: 'some ordinary text' },
        { type: 'empty', lineIndex: 6 },
        { type: 'title', lineIndex: 7, content: 'Section 2', headingLevel: 3 },
        { type: 'quote', lineIndex: 8, content: 'quotation' },
        { type: 'done', lineIndex: 9, content: 'task 3 done' },
      ],
    }
    test('note I: find at lineIndex 1 (first line after title)', () => {
      const result = p.findStartOfActivePartOfNote(noteI)
      expect(result).toEqual(1)
    })
  })

  describe('endOfPreambleSection()', () => {
    test('after metadata and blank, find at lineIndex 6', () => {
      const noteE = {
        paragraphs: [
          { type: 'separator', lineIndex: 0, content: '---', headingLevel: 0 },
          { type: 'text', lineIndex: 1, content: 'title: NoteE', headingLevel: 0 },
          { type: 'text', lineIndex: 2, content: 'field: value here', headingLevel: 0 },
          { type: 'separator', lineIndex: 3, content: '---', headingLevel: 0 },
          { type: 'text', lineIndex: 4, content: '#metadata line', headingLevel: 2 },
          { type: 'empty', lineIndex: 5 },
          { type: 'text', lineIndex: 6, content: 'A note line', headingLevel: 2 },
        ],
      }
      const result = p.endOfPreambleSection(noteE)
      expect(result).toEqual(6)
    })

    test('note F: after #metadata line, find at lineIndex 2 (Section 1)', () => {
      const noteF = {
        paragraphs: [
          { type: 'title', lineIndex: 0, content: 'NoteF Title', headingLevel: 1 },
          { type: 'text', lineIndex: 1, content: '#metadata line', headingLevel: 2 },
          { type: 'title', lineIndex: 2, content: 'Section 1', headingLevel: 2 },
        ],
      }
      const result = p.endOfPreambleSection(noteF)
      expect(result).toEqual(2)
    })

    test('note G: after preamble and blank, find at lineIndex 4 (Section 1)', () => {
      const noteG = {
        paragraphs: [
          { type: 'title', lineIndex: 0, content: 'NoteG Title', headingLevel: 1 },
          { type: 'text', lineIndex: 1, content: 'first line of preamble' },
          { type: 'text', lineIndex: 2, content: 'next preamble followed by blank line' },
          { type: 'empty', lineIndex: 3 },
          { type: 'title', lineIndex: 4, content: 'Section 1', headingLevel: 2 },
          { type: 'open', lineIndex: 5, content: 'task 1' },
          { type: 'text', lineIndex: 6, content: 'some ordinary text' },
          { type: 'empty', lineIndex: 7 },
          { type: 'title', lineIndex: 8, content: 'Section 2', headingLevel: 3 },
          { type: 'quote', lineIndex: 9, content: 'quotation' },
          { type: 'done', lineIndex: 10, content: 'task 3 done' },
        ],
      }
      const result = p.endOfPreambleSection(noteG)
      expect(result).toEqual(4)
    })

    test('note H: after preamble and separator, find at lineIndex 4 (Section 1)', () => {
      const noteH = {
        paragraphs: [
          { type: 'title', lineIndex: 0, content: 'NoteH Title', headingLevel: 1 },
          { type: 'text', lineIndex: 1, content: 'first line of preamble' },
          { type: 'text', lineIndex: 2, content: 'next preamble followed by separator' },
          { type: 'separator', lineIndex: 3, content: '---' },
          { type: 'title', lineIndex: 4, content: 'Section 1', headingLevel: 2 },
          { type: 'open', lineIndex: 5, content: 'task 1' },
          { type: 'text', lineIndex: 6, content: 'some ordinary text' },
          { type: 'empty', lineIndex: 7 },
          { type: 'title', lineIndex: 8, content: 'Section 2', headingLevel: 3 },
          { type: 'quote', lineIndex: 9, content: 'quotation' },
          { type: 'done', lineIndex: 10, content: 'task 3 done' },
        ],
      }
      const result = p.endOfPreambleSection(noteH)
      expect(result).toEqual(4)
    })

    test('note I: after preamble (no separator), find at lineIndex 3 (Section 1)', () => {
      const noteI = {
        paragraphs: [
          { type: 'title', lineIndex: 0, content: 'NoteI Title', headingLevel: 1 },
          { type: 'text', lineIndex: 1, content: 'first line of preamble' },
          { type: 'text', lineIndex: 2, content: 'next preamble followed by blank line' },
          { type: 'open', lineIndex: 3, content: 'task 1' },
          { type: 'text', lineIndex: 4, content: 'some ordinary text' },
          { type: 'empty', lineIndex: 5 },
          { type: 'title', lineIndex: 6, content: 'Section 2', headingLevel: 3 },
          { type: 'quote', lineIndex: 7, content: 'quotation' },
          { type: 'done', lineIndex: 8, content: 'task 3 done' },
        ],
      }
      const result = p.endOfPreambleSection(noteI)
      expect(result).toEqual(3)
    })
  })

  describe('findEndOfActivePartOfNote()', () => {
    const noteA = {
      paragraphs: [
        { type: 'title', lineIndex: 0, content: 'NoteA Title', headingLevel: 1 },
        { type: 'empty', lineIndex: 1 },
        { type: 'title', lineIndex: 2, content: 'Section 1', headingLevel: 2 },
        { type: 'open', lineIndex: 3, content: 'task 1' },
        { type: 'text', lineIndex: 4, content: 'some ordinary text' },
        { type: 'empty', lineIndex: 5 },
        { type: 'title', lineIndex: 6, content: 'Done …', headingLevel: 2 },
        { type: 'done', lineIndex: 7, content: 'task 2 done' },
        { type: 'done', lineIndex: 8, content: 'task 3 done' },
        { type: 'empty', lineIndex: 9 },
        { type: 'title', lineIndex: 10, content: 'Cancelled', headingLevel: 2 },
        { type: 'cancelled', lineIndex: 11, content: 'task 4 not done' },
        { type: 'title', lineIndex: 12, content: 'Done (more)', headingLevel: 2 },
      ],
    }
    test('(note A) should find at line 5 (after folded Done section)', () => {
      const result = p.findEndOfActivePartOfNote(noteA)
      expect(result).toEqual(5)
    })
    const noteB = {
      paragraphs: [
        { type: 'title', lineIndex: 0, content: 'NoteA Title', headingLevel: 1 },
        { type: 'empty', lineIndex: 1 },
        { type: 'title', lineIndex: 2, content: 'Section 1', headingLevel: 2 },
        { type: 'open', lineIndex: 3, content: 'task 1' },
        { type: 'text', lineIndex: 4, content: 'some ordinary text' },
        { type: 'separator', lineIndex: 5 },
        { type: 'title', lineIndex: 6, content: 'Done …', headingLevel: 2 },
        { type: 'done', lineIndex: 7, content: 'task 2 done' },
        { type: 'done', lineIndex: 8, content: 'task 3 done' },
        { type: 'empty', lineIndex: 9 },
        { type: 'title', lineIndex: 10, content: 'Cancelled', headingLevel: 2 },
        { type: 'cancelled', lineIndex: 11, content: 'task 4 not done' },
        { type: 'title', lineIndex: 12, content: 'Done (more)', headingLevel: 2 },
      ],
    }
    test('note B: should find at line 4 (before separator before folded Done section)', () => {
      const result = p.findEndOfActivePartOfNote(noteB)
      expect(result).toEqual(4)
    })
    const noteC = {
      paragraphs: [
        { type: 'title', lineIndex: 0, content: 'NoteB Title', headingLevel: 1 },
        { type: 'empty', lineIndex: 1 },
        { type: 'title', lineIndex: 2, content: 'Section 1', headingLevel: 2 },
        { type: 'open', lineIndex: 3, content: 'task 1' },
        { type: 'text', lineIndex: 4, content: 'some ordinary text' },
        { type: 'empty', lineIndex: 5 },
        { type: 'title', lineIndex: 6, content: 'Section 2', headingLevel: 3 },
        { type: 'quote', lineIndex: 7, content: 'quotation' },
        { type: 'done', lineIndex: 8, content: 'task 3 done' },
        { type: 'empty', lineIndex: 9 },
        { type: 'title', lineIndex: 10, content: 'Cancelled', headingLevel: 2 },
        { type: 'cancelled', lineIndex: 11, content: 'task 4 not done' },
      ],
    }
    test('note C: should find at line 9 (before unfolded Cancelled section)', () => {
      const result = p.findEndOfActivePartOfNote(noteC)
      expect(result).toEqual(9)
    })
    const noteD = {
      paragraphs: [
        { type: 'title', lineIndex: 0, content: 'NoteB Title', headingLevel: 1 },
        { type: 'empty', lineIndex: 1, content: '' },
        { type: 'title', lineIndex: 2, content: 'Section 1', headingLevel: 2 },
        { type: 'open', lineIndex: 3, content: 'task 1' },
        { type: 'text', lineIndex: 4, content: 'some ordinary text' },
        { type: 'empty', lineIndex: 5, content: '' },
        { type: 'title', lineIndex: 6, content: 'Section 2', headingLevel: 3 },
        { type: 'quote', lineIndex: 7, content: 'quotation' },
        { type: 'done', lineIndex: 8, content: 'task 3 done' },
        { type: 'empty', lineIndex: 9, content: '' },
        { type: 'title', lineIndex: 10, content: 'Section 3…', headingLevel: 2 },
        { type: 'cancelled', lineIndex: 11, content: 'task 4 not done' },
        { type: 'empty', lineIndex: 12, content: '' },
      ],
    }
    test('note D: should not find either, so do last non-empty lineIndex (11)', () => {
      const result = p.findEndOfActivePartOfNote(noteD)
      expect(result).toEqual(11)
    })
    const noteE = {
      paragraphs: [{ type: 'empty', lineIndex: 0, content: '' }],
    }
    test('should return 0 for single empty para', () => {
      const result = p.findEndOfActivePartOfNote(noteE)
      expect(result).toEqual(0)
    })
    const noteF = {
      paragraphs: [{ type: 'text', lineIndex: 0, content: 'Single line only' }],
    }
    test('should return 0 for single para only', () => {
      const result = p.findEndOfActivePartOfNote(noteF)
      expect(result).toEqual(0)
    })
    const noteG = {
      paragraphs: [],
    }
    test('should return 0 for no paras at all', () => {
      const result = p.findEndOfActivePartOfNote(noteG)
      expect(result).toEqual(0)
    })
    const noteH = {
      paragraphs: [
        { type: 'open', lineIndex: 0, content: 'task' },
        { type: 'title', lineIndex: 1, content: 'Done', headingLevel: 2 },
        { type: 'done', lineIndex: 2, content: 'archived' },
      ],
    }
    test('note H: Done on the second line stops after the first line', () => {
      const result = p.findEndOfActivePartOfNote(noteH)
      expect(result).toEqual(0)
    })
    const noteI = {
      paragraphs: [
        { type: 'title', lineIndex: 0, content: 'Done', headingLevel: 2 },
        { type: 'done', lineIndex: 1, content: 'archived' },
      ],
    }
    test('note I: Done on the first line means there is no active line', () => {
      const result = p.findEndOfActivePartOfNote(noteI)
      expect(result).toEqual(-1)
    })
    const noteJ = {
      paragraphs: [
        { type: 'open', lineIndex: 0, content: 'task' },
        { type: 'title', lineIndex: 1, content: 'Cancelled', headingLevel: 2 },
        { type: 'cancelled', lineIndex: 2, content: 'archived' },
      ],
    }
    test('note J: Cancelled on the second line stops after the first line', () => {
      const result = p.findEndOfActivePartOfNote(noteJ)
      expect(result).toEqual(0)
    })
  })

  describe('getFieldsFromNote()', () => {
    test('returns field values from main section and ignores Done section', () => {
      const note = {
        paragraphs: [
          { type: 'title', lineIndex: 0, content: 'Note Title', headingLevel: 1 },
          { type: 'text', lineIndex: 1, content: 'fieldA: value 1' },
          { type: 'text', lineIndex: 2, content: 'fieldA: value 2' },
          { type: 'title', lineIndex: 3, content: 'Done', headingLevel: 2 },
          { type: 'done', lineIndex: 4, content: 'fieldA: done value' },
        ],
      }

      const result = p.getFieldsFromNote(note, 'fieldA')
      expect(result).toEqual(['value 1', 'value 2'])
    })

    test('matches field name case-insensitively and skips empty values', () => {
      const note = {
        paragraphs: [
          { type: 'title', lineIndex: 0, content: 'Note Title', headingLevel: 1 },
          { type: 'text', lineIndex: 1, content: 'FieldA: value 1' },
          { type: 'text', lineIndex: 2, content: 'fielda: value 2' },
          { type: 'text', lineIndex: 3, content: 'fieldA:' },
        ],
      }

      const result = p.getFieldsFromNote(note, 'fielda')
      expect(result).toEqual(['value 1', 'value 2'])
    })

    test('returns empty array when no matching fields', () => {
      const note = {
        paragraphs: [
          { type: 'title', lineIndex: 0, content: 'Note Title', headingLevel: 1 },
          { type: 'text', lineIndex: 1, content: 'otherField: value' },
        ],
      }

      const result = p.getFieldsFromNote(note, 'fieldA')
      expect(result).toEqual([])
    })
  })

  describe('getFieldParagraphsFromNote()', () => {
    test('returns only field paragraphs from active section, excluding frontmatter and Done section', () => {
      const note = {
        paragraphs: [
          { type: 'separator', lineIndex: 0, content: '---', headingLevel: 0 },
          { type: 'text', lineIndex: 1, content: 'title: Note', headingLevel: 0 },
          { type: 'text', lineIndex: 2, content: 'fieldX: frontmatter value', headingLevel: 0 },
          { type: 'separator', lineIndex: 3, content: '---', headingLevel: 0 },
          { type: 'title', lineIndex: 4, content: 'Section 1', headingLevel: 2 },
          { type: 'text', lineIndex: 5, content: 'fieldX: active value 1', headingLevel: 2 },
          { type: 'text', lineIndex: 6, content: 'FIELDx: active value 2', headingLevel: 2 },
          { type: 'empty', lineIndex: 7, content: '' },
          { type: 'title', lineIndex: 8, content: 'Done', headingLevel: 2 },
          { type: 'done', lineIndex: 9, content: 'fieldX: done value', headingLevel: 2 },
        ],
      }

      const result = p.getFieldParagraphsFromNote(note, 'fieldx')
      const contents = result.map((para) => para.content)

      expect(contents).toEqual(['fieldX: active value 1', 'FIELDx: active value 2'])
    })

    test('returns field paragraph from special preamble section in main body of note + others', () => {
      const note = {
        paragraphs: [
          { type: 'separator', lineIndex: 0, content: '---', headingLevel: 0 },
          { type: 'text', lineIndex: 1, content: 'title: Note title', headingLevel: 0 },
          { type: 'text', lineIndex: 2, content: 'fieldX: frontmatter value', headingLevel: 0 },
          { type: 'separator', lineIndex: 3, content: '---', headingLevel: 0 },
          { type: 'title', lineIndex: 4, content: 'Note title', headingLevel: 1 },
          { type: 'text', lineIndex: 5, content: '#metadata line', headingLevel: 0 },
          { type: 'text', lineIndex: 6, content: 'fieldX: active value 1', headingLevel: 0 },
          { type: 'title', lineIndex: 7, content: 'Section 1', headingLevel: 2 },
          { type: 'text', lineIndex: 8, content: 'FIELDx: active value 2', headingLevel: 2 },
          { type: 'empty', lineIndex: 9, content: '' },
          { type: 'title', lineIndex: 10, content: 'Done', headingLevel: 2 },
          { type: 'done', lineIndex: 11, content: 'fieldX: done value', headingLevel: 2 },
        ],
      }

      const result = p.getFieldParagraphsFromNote(note, 'fieldx')
      const contents = result.map((para) => para.content)

      expect(contents).toEqual(['fieldX: active value 1', 'FIELDx: active value 2'])
    })

    test('returns empty array when no matching field paragraphs in active section (without any frontmatter)', () => {
      const note = {
        paragraphs: [
          { type: 'title', lineIndex: 0, content: 'Note Title', headingLevel: 1 },
          { type: 'text', lineIndex: 1, content: 'otherField: value 1' },
          { type: 'text', lineIndex: 2, content: 'otherField: value 2' },
        ],
      }

      const result = p.getFieldParagraphsFromNote(note, 'fieldX')
      expect(result).toEqual([])
    })

    test('returns empty array when no matching field paragraphs in active section (with frontmatter)', () => {
      const note = {
        paragraphs: [
          { type: 'separator', lineIndex: 0, content: '---', headingLevel: 0 },
          { type: 'text', lineIndex: 1, content: 'title: Note title', headingLevel: 0 },
          { type: 'text', lineIndex: 2, content: 'fieldX: frontmatter value', headingLevel: 0 },
          { type: 'separator', lineIndex: 3, content: '---', headingLevel: 0 },
          { type: 'title', lineIndex: 4, content: 'Note Title', headingLevel: 1 },
          { type: 'text', lineIndex: 5, content: 'otherField: value 1' },
          { type: 'text', lineIndex: 6, content: 'otherField: value 2' },
        ],
      }

      const result = p.getFieldParagraphsFromNote(note, 'fieldX')
      expect(result).toEqual([])
    })
  })

  describe('removeDuplicateSyncedLines()', () => {
    test('should pass through unsynced lines with duplicate values', () => {
      const linesBefore = [{ content: 'some ordinary text' }, { content: 'some ordinary text' }]
      expect(p.removeDuplicateSyncedLines(linesBefore)).toEqual(linesBefore)
    })
    test('should undupe duplicate blockIDs', () => {
      const linesBefore = [
        { content: 'some ordinary text', blockId: '^123456' },
        { content: 'some ordinary text', blockId: '^123456' },
      ]
      expect(p.removeDuplicateSyncedLines(linesBefore).length).toEqual(1)
    })
    test('should pass through different blockIDs', () => {
      const linesBefore = [
        { content: 'some ordinary text', blockId: '^aaaaaa' },
        { content: 'some ordinary text', blockId: '^123456' },
      ]
      expect(p.removeDuplicateSyncedLines(linesBefore)).toEqual(linesBefore)
    })
  })

  describe('findHeading()', () => {
    const noteFolded = {
      paragraphs: [
        { type: 'title', lineIndex: 0, content: 'Note Title', headingLevel: 1 },
        { type: 'title', lineIndex: 1, content: 'Section A …', headingLevel: 2 },
        { type: 'open', lineIndex: 2, content: 'task 1' },
        { type: 'title', lineIndex: 3, content: 'Done ...', headingLevel: 2 },
      ],
    }
    test('matches clean name against folded heading content', () => {
      const found = p.findHeading(noteFolded, 'Section A')
      expect(found).toBeDefined()
      expect(found?.content).toBe('Section A …')
    })
    test('matches when search term itself has fold ellipsis', () => {
      const found = p.findHeading(noteFolded, 'Done …')
      expect(found).toBeDefined()
      expect(found?.content).toBe('Done ...')
    })
    test('returns null when no heading matches', () => {
      expect(p.findHeading(noteFolded, 'Missing')).toBeNull()
    })
  })

  describe('findHeadingStartsWith()', () => {
    const noteA = {
      paragraphs: [
        { type: 'title', lineIndex: 0, content: 'NoteA Title', headingLevel: 1 },
        { type: 'empty', lineIndex: 1 },
        { type: 'title', lineIndex: 2, content: 'Tasks for 3.4.22', headingLevel: 2 },
        { type: 'open', lineIndex: 3, content: 'task 1' },
        { type: 'title', lineIndex: 4, content: 'Journal for 3.4.22' },
        { type: 'list', lineIndex: 5, content: 'first journal entry' },
        { type: 'list', lineIndex: 6, content: 'second journal entry' },
        { type: 'empty', lineIndex: 7 },
        { type: 'title', lineIndex: 8, content: 'Done ...', headingLevel: 2 },
        { type: 'title', lineIndex: 9, content: 'Cancelled', headingLevel: 2 },
        { type: 'cancelled', lineIndex: 10, content: 'task 4 not done' },
      ],
    }
    test('should not match with empty search term', () => {
      expect(p.findHeadingStartsWith(noteA, '')).toEqual('')
    })
    test("should match 'Journal' with line 'Journal for 3.4.22'", () => {
      expect(p.findHeadingStartsWith(noteA, 'Journal')).toEqual('Journal for 3.4.22')
    })
    test("should match 'JOURNAL' with line 'Journal for 3.4.22'", () => {
      expect(p.findHeadingStartsWith(noteA, 'JOURNAL')).toEqual('Journal for 3.4.22')
    })
    test("should match 'journal' with line 'Journal for 3.4.22'", () => {
      expect(p.findHeadingStartsWith(noteA, 'JOURNAL')).toEqual('Journal for 3.4.22')
    })
    test("should match 'Journal for 3.4.22' to 'Journal for 3.4.22'", () => {
      expect(p.findHeadingStartsWith(noteA, 'Journal')).toEqual('Journal for 3.4.22')
    })
    test("should match 'Journal for 3.4.22' with 'Journal'", () => {
      expect(p.findHeadingStartsWith(noteA, 'Journal')).toEqual('Journal for 3.4.22')
    })
    test("should not match 'second' as there's no title line that starts with that", () => {
      expect(p.findHeadingStartsWith(noteA, 'second')).toEqual('')
    })
  })
  describe('getTagsFromString', () => {
    it(`should not find anything if no tags`, () => {
      const text = `word something nothing`
      const tags = p.getTagsFromString(text)
      expect(tags).toEqual({ hashtags: [], mentions: [] })
    })
    it(`should find tags/mentions and return them in an object`, () => {
      const text = `text1 #tag1 #tag2 text2 @mention1 @mention2 text3`
      const tags = p.getTagsFromString(text)
      expect(tags).toEqual({
        hashtags: ['#tag1', '#tag2'],
        mentions: ['@mention1', '@mention2'],
      })
    })
  })

  describe('getIndentLevelFromRawContent()', () => {
    test('returns 0 for empty string', () => {
      const result = p.getIndentLevelFromRawContent('')
      expect(result).toEqual(0)
    })

    test('returns 0 for line with no leading whitespace', () => {
      const result = p.getIndentLevelFromRawContent('* Task at root')
      expect(result).toEqual(0)
    })

    test('returns 1 for line starting with single tab', () => {
      const result = p.getIndentLevelFromRawContent('\t* Indented once')
      expect(result).toEqual(1)
    })

    test('returns 2 for line starting with two tabs', () => {
      const result = p.getIndentLevelFromRawContent('\t\t* Indented twice')
      expect(result).toEqual(2)
    })

    test('treats every two leading spaces as one indent', () => {
      const resultOneIndent = p.getIndentLevelFromRawContent('  * Indented once with 2 spaces')
      const resultTwoIndents = p.getIndentLevelFromRawContent('    * Indented twice with 4 spaces')
      expect(resultOneIndent).toEqual(1)
      expect(resultTwoIndents).toEqual(2)
    })

    test('treats odd number of leading spaces as one fewer', () => {
      const resultOneIndent = p.getIndentLevelFromRawContent('   * Indented once with 3 spaces')
      const resultTwoIndents = p.getIndentLevelFromRawContent('     * Indented twice with 5 spaces')
      expect(resultOneIndent).toEqual(1)
      expect(resultTwoIndents).toEqual(2)
    })

    test('ignores spaces after markdown markers', () => {
      const result = p.getIndentLevelFromRawContent('\t*  Indented once, extra spaces after marker')
      expect(result).toEqual(1)
    })

    test('handles mixed leading spaces and tabs', () => {
      const result = p.getIndentLevelFromRawContent('  \t\t* Mixed leading whitespace')
      // Two spaces = 1 indent, plus 2 tabs = 2 more indents -> total 3
      expect(result).toEqual(3)
    })
  })

  describe('isBlankParagraph()', () => {
    test('is true for an empty paragraph and for whitespace-only content', () => {
      expect(p.isBlankParagraph({ type: 'empty', content: '', rawContent: '' })).toBe(true)
      expect(p.isBlankParagraph({ type: 'text', content: '   ', rawContent: '   ' })).toBe(true)
    })

    test('is false for a separator and for a line with text', () => {
      expect(p.isBlankParagraph({ type: 'separator', content: '---', rawContent: '---' })).toBe(false)
      expect(p.isBlankParagraph({ type: 'text', content: 'note', rawContent: 'note' })).toBe(false)
    })
  })

  // Issue #796. A marker counts only at the start of the main content, with whitespace after it.
  describe('getTaskPriority()', () => {
    test.each([
      ['Pay rent !>2026-12-05', 0],
      ['Pay rent !2026-12-05', 0],
      ['Wow! Great news', 0],
      ['See ![chart](img.png) here', 0],
      ['>>Urgent no space', 0],
      ['Plain task', 0],
      ['!!! Top task', 3],
      ['!>2026-12-05 Pay rent', 0],
      ['!2026-12-05 Pay rent', 0],
      ['!>2026-W01 Pay rent', 0],
      ['!2026-W01 Pay rent', 0],
      ['! Pay rent !>2026-12-05', 1],
      ['!Pay rent', 0],
      ['Pay rent !!', 0],
      ['!!!! Four', 0], // NotePlan has no '!!!!' marker
      ['!!!!! Five', 0],
      ['>>Urgent', 0],
      ['>> Urgent', 4],
      ['![chart](img.png) here', 0],
      ['* ! Pay rent', 1],
      ['  - [ ] !! Pay rent', 2],
      ['\t* [x] >> done today', 4],
      ['+ [ ] ! checklist', 1],
      ['* !Pay', 0],
      ['* Pay ! rent', 0],
      ['    ! indented', 1],
    ])('reads "%s" as priority %i', (content, expected) => {
      expect(p.getTaskPriority(content)).toEqual(expected)
    })
  })

  describe('changePriority()', () => {
    const task = (content) => new Paragraph({ type: 'open', content, filename: 'testFile.md', note: null })

    test('sets a priority without turning a due date into a scheduled date', () => {
      expect(p.changePriority(task('Pay rent !>2026-12-05'), '!!')).toEqual('!! Pay rent !>2026-12-05')
      expect(p.changePriority(task('Pay rent !2026-12-05'), '!')).toEqual('! Pay rent !2026-12-05')
      expect(p.changePriority(task('!>2026-12-05 Pay rent'), '!!')).toEqual('!! !>2026-12-05 Pay rent')
      expect(p.changePriority(task('!2026-W01 Pay rent'), '>>')).toEqual('>> !2026-W01 Pay rent')
    })

    test('leaves ! inside words and image links', () => {
      expect(p.changePriority(task('Wow! Great news'), '!')).toEqual('! Wow! Great news')
      expect(p.changePriority(task('See ![chart](img.png) here'), '!!')).toEqual('!! See ![chart](img.png) here')
      expect(p.changePriority(task('![chart](img.png) here'), '!')).toEqual('! ![chart](img.png) here')
    })

    test('replaces a leading marker that has whitespace after it', () => {
      expect(p.changePriority(task('!!! Top task'), '')).toEqual('Top task')
      expect(p.changePriority(task('>>Urgent no space'), '!')).toEqual('! >>Urgent no space')
      expect(p.changePriority(task('! Pay rent !>2026-12-05'), '>>')).toEqual('>> Pay rent !>2026-12-05')
      expect(p.changePriority(task('Pay rent !!'), '!')).toEqual('! Pay rent !!')
    })

    test("treats a marker NotePlan doesn't recognise ('!!!!') as no priority", () => {
      expect(p.changePriority(task('! Pay rent'), '!!!!')).toEqual('Pay rent')
      expect(p.changePriority(task('!!!! Four'), '')).toEqual('!!!! Four')
    })

    test('keeps indent and a task marker, and writes the new marker at the start of the main content', () => {
      expect(p.changePriority(task('* ! Pay rent'), '!!')).toEqual('* !! Pay rent')
      expect(p.changePriority(task('  - [ ] >> Pay rent'), '')).toEqual('  - [ ] Pay rent')
      expect(p.changePriority(task('\t* [x] done'), '!')).toEqual('\t* [x] ! done')
      expect(p.changePriority(task('    ! indented'), '!!')).toEqual('    !! indented')
    })
  })

  describe('cyclePriorityStateUp() / cyclePriorityStateDown()', () => {
    const task = (content) => new Paragraph({ type: 'open', content, filename: 'testFile.md', note: null })

    test.each([
      ['Pay rent !>2026-12-05', '! Pay rent !>2026-12-05', '>> Pay rent !>2026-12-05'],
      ['Pay rent !2026-12-05', '! Pay rent !2026-12-05', '>> Pay rent !2026-12-05'],
      ['Wow! Great news', '! Wow! Great news', '>> Wow! Great news'],
      ['See ![chart](img.png) here', '! See ![chart](img.png) here', '>> See ![chart](img.png) here'],
      ['>>Urgent no space', '! >>Urgent no space', '>> >>Urgent no space'],
      ['Plain task', '! Plain task', '>> Plain task'],
      ['!!! Top task', '>> Top task', '!! Top task'],
      ['!>2026-12-05 Pay rent', '! !>2026-12-05 Pay rent', '>> !>2026-12-05 Pay rent'],
      ['!2026-12-05 Pay rent', '! !2026-12-05 Pay rent', '>> !2026-12-05 Pay rent'],
      ['! Pay rent !>2026-12-05', '!! Pay rent !>2026-12-05', 'Pay rent !>2026-12-05'],
      ['!Pay rent', '! !Pay rent', '>> !Pay rent'],
      ['Pay rent !!', '! Pay rent !!', '>> Pay rent !!'],
      ['!!!! Four', '! !!!! Four', '>> !!!! Four'],
      ['>>Urgent', '! >>Urgent', '>> >>Urgent'],
      ['* ! Pay rent', '* !! Pay rent', '* Pay rent'],
      ['\t- [ ] >> done', '\t- [ ] done', '\t- [ ] !!! done'],
    ])('cycles "%s"', (content, cycledUp, cycledDown) => {
      expect(p.cyclePriorityStateUp(task(content))).toEqual(cycledUp)
      expect(p.cyclePriorityStateDown(task(content))).toEqual(cycledDown)
    })
  })
})
