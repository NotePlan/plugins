/* global jest, describe, test, expect, beforeAll, afterAll, beforeEach, afterEach */
import { _ } from 'lodash'
import * as s from '../sorting'
import { CustomConsole, LogType, LogMessage } from '@jest/console' // see note below
import { Calendar, Clipboard, CommandBar, DataStore, Editor, NotePlan, simpleFormatter, Paragraph /* Note, mockWasCalledWithString, Paragraph */ } from '@mocks/index'

const PLUGIN_NAME = `helpers`
const FILENAME = `NPNote`

beforeAll(() => {
  global.Calendar = Calendar
  global.Clipboard = Clipboard
  global.CommandBar = CommandBar
  global.DataStore = DataStore
  global.Editor = Editor
  global.NotePlan = NotePlan
  global.console = new CustomConsole(process.stdout, process.stderr, simpleFormatter) // minimize log footprint
  DataStore.settings['_logLevel'] = 'none' //change this to DEBUG to get more logging (or 'none' for none)
})

/* Samples:
expect(result).toMatch(/someString/)
expect(result).not.toMatch(/someString/)
expect(result).toEqual([])
import { mockWasCalledWith } from '@mocks/mockHelpers'
      const spy = jest.spyOn(console, 'log')
      const result = mainFile.getConfig()
      expect(mockWasCalledWith(spy, /config was empty/)).toBe(true)
      spy.mockRestore()

      test('should return the command object', () => {
        const result = f.getPluginCommands({ 'plugin.commands': [{ a: 'foo' }] })
        expect(result).toEqual([{ a: 'foo' }])
      })
*/

// Jest suite
describe('sorting.js', () => {
  describe('caseInsensitiveCompare()', () => {
    test('should sorted default (caps first)', () => {
      const unsorted = ['ee', 'B', 'a', 'c', 'F', 'cc', 'D']
      const sortedCapsFirst = ['B', 'D', 'F', 'a', 'c', 'cc', 'ee']
      expect(unsorted.sort()).toEqual(sortedCapsFirst)
    })
    test('should sorted default (caps first)', () => {
      const unsorted = ['ee', 'B', 'a', 'c', 'F', 'cc', 'D']
      const sortedIgnoreCaps = ['a', 'B', 'c', 'cc', 'D', 'ee', 'F']
      expect(unsorted.sort(s.caseInsensitiveCompare)).toEqual(sortedIgnoreCaps)
    })
  })

  describe('firstValue()', () => {
    test('sorting - firstValue ', () => {
      expect(s.firstValue('string')).toEqual('string')
    })
    test('sorting - firstValue ', () => {
      expect(s.firstValue('StrinG')).toEqual('string')
    })
    test('sorting - firstValue ', () => {
      expect(s.firstValue(['StrinG', 'foo'])).toEqual('string')
    })
    test('sorting - firstValue ', () => {
      expect(s.firstValue(99)).toEqual(99)
    })
  })

  /*
     * fieldSorter()
       (indirectly testing fieldSorter which is hard to
        test because it returns a function - so it is getting exercised in sortListBy)
     */
  describe('fieldSorter()' /* function */, () => {
    test.skip('should do something', () => {
      const result = s.fieldSorter()
      expect(result).toEqual(true)
    })
  })

  /*
   * sortListBy()
   */
  describe('sortListBy()' /* function */, () => {
    test('should sort by alpha field ASC', () => {
      const a = { text: 'B' }
      const b = { text: 'A' }
      const list = [a, b]
      const result = s.sortListBy(list, 'text')
      expect(result).toEqual([b, a])
    })
    test('should sort by alpha field DESC', () => {
      const a = { text: 'B' }
      const b = { text: 'A' }
      const list = [a, b]
      const result = s.sortListBy(list, '-text')
      expect(result).toEqual([a, b])
    })
    test('should sort by object property n levels down', () => {
      const a = { text: 'B', level1: { level2: '3' } }
      const b = { text: 'C', level1: { level2: '5' } }
      const c = { text: 'A', level1: { level2: '1' } }
      const list = [a, b, c]
      const result = s.sortListBy(list, 'level1.level2')
      expect(result).toEqual([c, a, b])
    })
    test('should sort by object property n levels down in reverse', () => {
      const a = { text: 'B', level1: { level2: '3' } }
      const b = { text: 'C', level1: { level2: '5' } }
      const c = { text: 'A', level1: { level2: '1' } }
      const list = [a, b, c]
      const result = s.sortListBy(list, '-level1.level2')
      expect(result).toEqual([b, a, c])
    })
    test('should sort by numeric field DESC', () => {
      const a = { num: 2 }
      const b = { num: 1 }
      const list = [a, b]
      const result = s.sortListBy(list, '-num')
      expect(result).toEqual([a, b])
    })
    test('should sort by numeric field ASC', () => {
      const a = { num: 1 }
      const b = { num: 2 }
      const list = [a, b]
      const result = s.sortListBy(list, 'num')
      expect(result).toEqual([a, b])
    })
    test('should sort by numeric decimal field ASC', () => {
      const a = { num: 1.2 }
      const b = { num: 1.1 }
      const list = [a, b]
      const result = s.sortListBy(list, 'num')
      expect(result).toEqual([b, a])
    })
    test('should sort by numeric decimal field DESC', () => {
      const a = { num: 1.2 }
      const b = { num: 1.1 }
      const list = [a, b]
      const result = s.sortListBy(list, '-num')
      expect(result).toEqual([a, b])
    })
    test('should sort by negative numbers too', () => {
      const a = { num: 1 }
      const b = { num: 0 }
      const c = { num: -1 }
      const d = { num: -10 }
      const list = [a, b, c, d]
      const result = s.sortListBy(list, 'num')
      expect(result).toEqual([d, c, b, a])
    })
    test('should sort by negative numbers that *look* like strings!', () => {
      const a = { num: '1' }
      const b = { num: '0' }
      const c = { num: '-1' }
      const list = [a, b, c]
      const result = s.sortListBy(list, 'num')
      expect(result).toEqual([c, b, a])
    })
    test('should sort by multi-digit negative numbers that *look* like strings!', () => {
      const a = { num: '1' }
      const b = { num: '0' }
      const c = { num: '-100' }
      const d = { num: '-10' }
      const e = { num: '-1' }
      const list = [a, b, c, d, e]
      const result = s.sortListBy(list, 'num')
      expect(result).toEqual([c, d, e, b, a])
    })
    test('should sort by date field ASC', () => {
      const a = { date: new Date('2022-01-01') }
      const b = { date: new Date('2021-01-01') }
      const list = [a, b]
      const result = s.sortListBy(list, 'date')
      expect(result).toEqual([b, a])
    })
    test('should sort by date field DESC', () => {
      const a = { date: new Date('2022-01-01') }
      const b = { date: new Date('2021-01-01') }
      const list = [a, b]
      const result = s.sortListBy(list, '-date')
      expect(result).toEqual([a, b])
    })
    test('should sort by date field with empty', () => {
      const a = { date: new Date('2022-01-01') }
      const b = { date: new Date('2021-01-01') }
      const c = { date: null }
      const list = [a, b, c]
      const result = s.sortListBy(list, 'date')
      expect(result).toEqual([b, a, c])
    })
    test('should sort list of arrays instead of object (using number keys)', () => {
      const a = ['a', 'h', 'x']
      const b = ['b', 'f', 'x']
      const c = ['c', 'g', 'x']
      const list = [a, b, c]
      const result = s.sortListBy(list, '1')
      expect(result).toEqual([b, c, a])
    })
    test('should sort list of arrays instead of object (using number keys) DESC', () => {
      const a = ['a', 'h', 'x']
      const b = ['b', 'f', 'x']
      const c = ['c', 'g', 'x']
      const list = [a, b, c]
      const result = s.sortListBy(list, '-1')
      expect(result).toEqual([a, c, b])
    })
    test('should sort list of arrays instead of object (using number keys) multiple keys', () => {
      const a = ['a', 'h', 'x']
      const b = ['b', 'f', 'x']
      const c = ['c', 'g', 'a']
      const list = [a, b, c]
      const result = s.sortListBy(list, ['2', '-0'])
      expect(result).toEqual([c, b, a])
    })
    // older (basic) tests (need to refactor to use newer test format ^^^)
    test('sorting - sortListBy ', () => {
      const list = [{ propA: 10, propB: 0 }, { propA: 0, propB: 4 }, { propA: 5, propB: 10 }, { propA: 0, propB: 0 }, { propA: 6 }, { propB: 7 }]
      const immutableOrigList = _.cloneDeep(list)
      // sort by propA (string, not array)
      let sorted = s.sortListBy(list, 'propA')
      expect(sorted[0]).toEqual(immutableOrigList[1])
      expect(sorted[2]).toEqual(immutableOrigList[2])
      // sort by propA (array)
      sorted = s.sortListBy(list, ['propA'])
      expect(sorted[0]).toEqual(immutableOrigList[1])
      expect(sorted[2]).toEqual(immutableOrigList[2])
      // sort by propB
      sorted = s.sortListBy(list, ['propB', 'propA'])
      expect(sorted[0].propB).toEqual(0)
      expect(sorted[3]).toEqual(immutableOrigList[5])
      expect(sorted[0]).toEqual(immutableOrigList[3])
      // undefined should be last
      expect(sorted[5]).toEqual(immutableOrigList[4])
      // sort in reverse/DESC by propB
      sorted = s.sortListBy(list, '-propB')
      expect(sorted[0]).toEqual(immutableOrigList[2])
      expect(sorted[1]).toEqual(immutableOrigList[5])
      // undefined should be last in DESC sort also
      expect(sorted[5]).toEqual(immutableOrigList[4])
    })

    // @jgclark's tests, to support SearchExtensions
    test('should sort by alpha field ASC then lineIndex', () => {
      const unsortedList = [
        { title: 'Title B', lineIndex: 20 },
        { title: 'Title B', lineIndex: 200 },
        { title: 'Title B', lineIndex: 2 },
        { title: 'Title AA', lineIndex: 30 },
        { title: 'Title AA', lineIndex: 300 },
        { title: 'Title AA', lineIndex: 3 },
        { title: 'Title CCC', lineIndex: 10 },
        { title: 'Title CCC', lineIndex: 100 },
        { title: 'Title CCC', lineIndex: 1 },
        { title: 'Title CCC', lineIndex: 11 },
      ]
      const sortedList = [
        { title: 'Title AA', lineIndex: 3 },
        { title: 'Title AA', lineIndex: 30 },
        { title: 'Title AA', lineIndex: 300 },
        { title: 'Title B', lineIndex: 2 },
        { title: 'Title B', lineIndex: 20 },
        { title: 'Title B', lineIndex: 200 },
        { title: 'Title CCC', lineIndex: 1 },
        { title: 'Title CCC', lineIndex: 10 },
        { title: 'Title CCC', lineIndex: 11 },
        { title: 'Title CCC', lineIndex: 100 },
      ]
      const result = s.sortListBy(unsortedList, ['title', 'lineIndex'])
      expect(result).toEqual(sortedList)
    })

    // @jgclark's test to support jgclark.Reviews/reviews.js
    test('should sort object array by folder ASC then numeric reviewDays ASC. With empty numbers as empty strings', () => {
      const sortSpec = ['folder', 'reviewDays']
      const unsortedList = [
        { reviewDays: 'NaN', folder: 'CCC Areas' },
        { reviewDays: 'NaN', folder: 'CCC Areas' },
        { reviewDays: 'NaN', folder: 'TEST' },
        { reviewDays: '1', folder: 'CCC Areas' },
        { reviewDays: '13', folder: 'CCC Areas' },
        { reviewDays: '135', folder: 'CCC Areas' },
        { reviewDays: '-560', folder: 'TEST' },
        { reviewDays: '-30', folder: 'TEST' },
        { reviewDays: '0', folder: 'CCC Areas' },
        { reviewDays: '-24', folder: 'TEST' },
        { reviewDays: 'NaN', folder: 'TEST' },
      ]
      const sortedList = [
        { reviewDays: '0', folder: 'CCC Areas' },
        { reviewDays: '1', folder: 'CCC Areas' },
        { reviewDays: '13', folder: 'CCC Areas' },
        { reviewDays: '135', folder: 'CCC Areas' },
        { reviewDays: 'NaN', folder: 'CCC Areas' },
        { reviewDays: 'NaN', folder: 'CCC Areas' },
        { reviewDays: '-560', folder: 'TEST' },
        { reviewDays: '-30', folder: 'TEST' },
        { reviewDays: '-24', folder: 'TEST' },
        { reviewDays: 'NaN', folder: 'TEST' },
        { reviewDays: 'NaN', folder: 'TEST' },
      ]
      const result = s.sortListBy(unsortedList, sortSpec)
      expect(result).toEqual(sortedList)
    })
  })

  /**
   * getTasksByType()
   */
  describe('getTasksByType()', () => {
    test('Should group tasks by type', () => {
      const paragraphs = [
        {
          type: 'open',
          indents: 0,
          content: 'test content',
          rawContent: '* test content',
        },
        {
          type: 'scheduled',
          indents: 0,
          content: 'test content',
          rawContent: '* test content',
        },
      ]
      const taskList = s.getTasksByType(paragraphs)
      expect(taskList['open'].length).toEqual(1)
      expect(taskList['scheduled'].length).toEqual(1)
      expect(taskList['done'].length).toEqual(0)
      expect(taskList['cancelled'].length).toEqual(0)
      expect(taskList['checklist'].length).toEqual(0)
      expect(taskList['checklistDone'].length).toEqual(0)
      expect(taskList['checklistScheduled'].length).toEqual(0)
      expect(taskList['checklistCancelled'].length).toEqual(0)
      expect(taskList['open'][0].content).toEqual(paragraphs[0].content)
    })
    test('Should calculate open+checklist that are implicitly scheduled when useCalculatedScheduled is true', () => {
      const paragraphs = [
        {
          type: 'open',
          indents: 0,
          content: 'test content',
          rawContent: '* test content',
        },
        {
          type: 'open',
          indents: 0,
          content: 'test content >2022-01-01',
          rawContent: '* test content',
        },
        {
          type: 'checklistDone',
          indents: 0,
          content: 'test content',
          rawContent: '+ [x] test content',
        },
        {
          type: 'checklist',
          indents: 0,
          content: 'test content',
          rawContent: '+ [>] test content',
        },
        {
          type: 'checklistCancelled',
          indents: 0,
          content: 'test content',
          rawContent: '+ [-] test content',
        },
        {
          type: 'checklist',
          indents: 0,
          content: 'test content >2022-01',
          rawContent: '+ test content',
        },
      ]
      const taskList = s.getTasksByType(paragraphs, false, true)
      expect(taskList['open'].length).toEqual(1)
      expect(taskList['scheduled'].length).toEqual(1)
      expect(taskList['checklist'].length).toEqual(1)
      expect(taskList['checklistDone'].length).toEqual(1)
      expect(taskList['checklistScheduled'].length).toEqual(1)
      expect(taskList['checklistCancelled'].length).toEqual(1)
      expect(taskList['done']).toEqual([])
    })
    test('Should include checklists as their API-stated type when useCalculatedScheduled is off', () => {
      const paragraphs = [
        {
          type: 'open',
          indents: 0,
          content: 'test content',
          rawContent: '* test content',
        },
        {
          type: 'open',
          indents: 0,
          content: 'test content >2022-01-01',
          rawContent: '* test content',
        },
        {
          type: 'checklistDone',
          indents: 0,
          content: 'test content',
          rawContent: '+ [x] test content',
        },
        {
          type: 'checklist',
          indents: 0,
          content: 'test content',
          rawContent: '+ [>] test content',
        },
        {
          type: 'checklistCancelled',
          indents: 0,
          content: 'test content',
          rawContent: '+ [-] test content',
        },
        {
          type: 'checklist',
          indents: 0,
          content: 'test content >2022-01',
          rawContent: '+ test content',
        },
      ]
      const taskList = s.getTasksByType(paragraphs)
      expect(taskList['open'].length).toEqual(2)
      expect(taskList['scheduled'].length).toEqual(0)
      expect(taskList['checklist'].length).toEqual(2)
      expect(taskList['checklistDone'].length).toEqual(1)
      expect(taskList['checklistScheduled'].length).toEqual(0)
      expect(taskList['checklistCancelled'].length).toEqual(1)
      expect(taskList['done']).toEqual([])
    })
  })
  /*
   * calculateParagraphType()
   */
  describe('calculateParagraphType()' /* function */, () => {
    test('should return a standard type', () => {
      const paragraph = new Paragraph({ type: 'open', content: 'test content' })
      const result = s.calculateParagraphType(paragraph)
      expect(result).toEqual('open')
    })
    test('should return a checklistScheduled type', () => {
      const paragraph = new Paragraph({ type: 'checklist', content: 'test content >2022' })
      const result = s.calculateParagraphType(paragraph)
      expect(result).toEqual('checklistScheduled')
    })
    test('should return a scheduled type', () => {
      const paragraph = new Paragraph({ type: 'open', content: 'test content >2022-10' })
      const result = s.calculateParagraphType(paragraph)
      expect(result).toEqual('scheduled')
    })
  })
  /*
   * getSortableTask()
   */
  describe('getSortableTask()' /* function */, () => {
    const defaultPriority = 0
    test('should create basic task object', () => {
      const paragraph = new Paragraph({ type: 'open', content: 'test content', filename: 'testFile.md', lineIndex: 15 })
      const result = s.getSortableTask(paragraph)
      const expected = {
        calculatedType: 'open',
        children: [],
        content: 'test content',
        /* "due": 2023-02-14T00:18:49.298Z, */
        exclamations: [],
        filename: 'testFile.md',
        hashtags: [],
        heading: '',
        indents: 0,
        index: 0,
        mentions: [],
      }
      expect(result).toHaveProperty('index', 15)
      expect(result).toHaveProperty('content', 'test content')
      expect(result).toHaveProperty('filename', 'testFile.md')
    })
    test('should have hashtags', () => {
      const paragraph = new Paragraph({ type: 'open', content: 'test content #foo', filename: 'testFile.md' })
      const result = s.getSortableTask(paragraph)
      expect(result).toHaveProperty('hashtags', ['foo'])
    })
    test('should have mentions', () => {
      const paragraph = new Paragraph({ type: 'open', content: 'test content @foo', filename: 'testFile.md' })
      const result = s.getSortableTask(paragraph)
      expect(result).toHaveProperty('mentions', ['foo'])
    })
    /**
     * Tag/mention character set (issue #776).
     * Every expectation below was read back from NotePlan's OWN parser (paragraph.hashtags /
     * paragraph.mentions) on a probe note, so these lock our regex to the app's behaviour.
     * The rule: letters/marks/digits of any script + any Unicode symbol + the three punctuation
     * exceptions - _ / ; every other punctuation character and whitespace ends the tag.
     */
    describe('hashtag/mention character set (issue #776)', () => {
      const hashtagsOf = (content) => s.getSortableTask(new Paragraph({ type: 'open', content, filename: 'testFile.md' })).hashtags
      const mentionsOf = (content) => s.getSortableTask(new Paragraph({ type: 'open', content, filename: 'testFile.md' })).mentions

      test('should keep accented characters in a hashtag (the reported bug)', () => {
        expect(hashtagsOf('!!! #Führen #Roadmap → Priorisierung 1')).toEqual(['Führen', 'Roadmap'])
      })
      test('should keep non-Latin scripts, combining marks and emoji in a hashtag', () => {
        expect(hashtagsOf('test #日本語 #Ålesund #café #a😀b')).toEqual(['日本語', 'Ålesund', 'café', 'a😀b'])
      })
      test('should keep the - _ / punctuation exceptions', () => {
        expect(hashtagsOf('test #a-b #c_d #tag/sub #a/b/c #-lead #_lead #trail-')).toEqual(['a-b', 'c_d', 'tag/sub', 'a/b/c', '-lead', '_lead', 'trail-'])
      })
      test('should keep Unicode symbols ($ + = ~ ^ < | and currency)', () => {
        expect(hashtagsOf('test #a$b #a+b #a=b #a~b #a^b #a<b #a|b #a€b #a£b #a°b #a→b')).toEqual([
          'a$b',
          'a+b',
          'a=b',
          'a~b',
          'a^b',
          'a<b',
          'a|b',
          'a€b',
          'a£b',
          'a°b',
          'a→b',
        ])
      })
      test('should stop at any other punctuation character', () => {
        expect(hashtagsOf(`#a.b #a,b #a%b #a&b #a'b #a!b #a?b #a:b #a;b #a(b #a[b #a*b #a@b #a"b #a{b`)).toEqual(Array(15).fill('a'))
      })
      test('should trim trailing sentence punctuation', () => {
        expect(hashtagsOf('buy milk #shopping. and #errands, and #chores)')).toEqual(['shopping', 'errands', 'chores'])
      })
      test('should trim a trailing slash', () => {
        expect(hashtagsOf('test #tag/')).toEqual(['tag'])
      })
      test('should keep a multi-level tag as one full path, not split into levels', () => {
        // Deliberate: NotePlan's own paragraph.hashtags returns every level (["#a", "#a/b", "#a/b/c"]),
        // but the sort key is hashtags[0], so emitting parents would collapse all "#project/*" tasks into
        // a single "#project" group. Full paths still sort adjacently and in tree order.
        expect(hashtagsOf('test #project/alpha')).toEqual(['project/alpha'])
        const tasks = ['#work', '#project/beta', '#project/alpha', '#project', '#zebra'].map((tag) => hashtagsOf(`task ${tag}`)[0])
        expect([...tasks].sort()).toEqual(['project', 'project/alpha', 'project/beta', 'work', 'zebra'])
      })
      test('should not treat a digits-only tag as a hashtag', () => {
        expect(hashtagsOf('test #123 #2024-05 #foo2 #a1b2')).toEqual(['foo2', 'a1b2'])
      })
      test('should not treat a # in the middle of a word as a hashtag', () => {
        expect(hashtagsOf('word#nottag')).toEqual([])
      })
      test('should find a hashtag wrapped in parentheses', () => {
        expect(hashtagsOf('(#parens) done')).toEqual(['parens'])
      })
      test('should apply the same rules to mentions', () => {
        expect(mentionsOf('test @Müller @a-b @a_b @a/b @a$b @日本語')).toEqual(['Müller', 'a-b', 'a_b', 'a/b', 'a$b', '日本語'])
        expect(mentionsOf('test @a.b @a%b')).toEqual(['a', 'a'])
        expect(mentionsOf('test @123')).toEqual([])
      })
      test('should drop the parenthetical part of a mention, as NotePlan does, so siblings group together', () => {
        expect(mentionsOf('test @estimate(2) @done(2026-08-11)')).toEqual(['estimate', 'done'])
      })
    })
    test('should not have exclamation mark priority', () => {
      const paragraph = new Paragraph({ type: 'open', content: 'test content !!!', filename: 'testFile.md' })
      const result = s.getSortableTask(paragraph)
      expect(result).toHaveProperty('priority', defaultPriority)
      expect(result).toHaveProperty('exclamations', [])
    })
    test('should have parens priority', () => {
      const paragraph = new Paragraph({ type: 'open', content: '(B) test content', filename: 'testFile.md' })
      const result = s.getSortableTask(paragraph)
      expect(result).toHaveProperty('priority', 2)
      expect(result).toHaveProperty('parensPriority', ['B'])
    })
    test('should have calculatedType', () => {
      const paragraph = new Paragraph({ type: 'checklist', content: 'test content >2020-01-01', filename: 'testFile.md' })
      const result = s.getSortableTask(paragraph)
      expect(result).toHaveProperty('calculatedType', 'checklistScheduled')
    })
  })

  describe('getNumericPriority()', () => {
    const defaultPriority = 0
    const noPriority = -1
    test('should return -1 for empty paragraph', () => {
      const paragraph = new Paragraph({ type: 'open', content: '', filename: 'testFile.md' })
      const result = s.getNumericPriority(s.getSortableTask(paragraph))
      expect(result).toEqual(noPriority)
    })

    test('should return -1 from exclamation marks in words', () => {
      const paragraph = new Paragraph({ type: 'open', content: 'test content !!!', filename: 'testFile.md' })
      const result = s.getNumericPriority(s.getSortableTask(paragraph))
      expect(result).toEqual(defaultPriority)
    })

    test('should return -1 from exclamation marks in words', () => {
      const paragraph = new Paragraph({ type: 'open', content: 'test content !!!', filename: 'testFile.md' })
      const result = s.getNumericPriority(s.getSortableTask(paragraph))
      expect(result).toEqual(defaultPriority)
    })

    test('should return priority 3 from exclamation marks (even with 6 in line)', () => {
      const paragraph = new Paragraph({ type: 'open', content: '!!! test content !!!', filename: 'testFile.md' })
      const result = s.getNumericPriority(s.getSortableTask(paragraph))
      expect(result).toEqual(3)
    })

    test('should return no priority from exclamation marks at end', () => {
      const paragraph = new Paragraph({ type: 'open', content: 'test content !!!', filename: 'testFile.md' })
      const result = s.getNumericPriority(s.getSortableTask(paragraph))
      expect(result).toEqual(defaultPriority)
    })

    test('should return priority from parentheses', () => {
      const paragraph = new Paragraph({ type: 'open', content: '(B) test content', filename: 'testFile.md' })
      const result = s.getNumericPriority(s.getSortableTask(paragraph))
      expect(result).toEqual(2)
    })

    test('should return priority 4 from starting >>', () => {
      const paragraph = new Paragraph({ type: 'open', content: '>> test content', filename: 'testFile.md' })
      const result = s.getNumericPriority(s.getSortableTask(paragraph))
      expect(result).toEqual(4)
    })

    test('should return priority 4 from included (W)', () => {
      const paragraph = new Paragraph({ type: 'open', content: '(W) test content', filename: 'testFile.md' })
      const result = s.getNumericPriority(s.getSortableTask(paragraph))
      expect(result).toEqual(4)
    })

    test('should return no priority from ending >>', () => {
      const paragraph = new Paragraph({ type: 'open', content: 'test content >>', filename: 'testFile.md' })
      const result = s.getNumericPriority(s.getSortableTask(paragraph))
      expect(result).toEqual(defaultPriority)
    })

    test('should return -1 for unknown priority', () => {
      const paragraph = new Paragraph({ type: 'open', content: 'test content ??', filename: 'testFile.md' })
      const result = s.getNumericPriority(s.getSortableTask(paragraph))
      expect(result).toEqual(defaultPriority)
    })

    // Issue #796. A marker counts only at the start of the main content, with whitespace after it.
    test.each([
      ['!>2026-12-05 Pay rent', 0],
      ['!2026-12-05 Pay rent', 0],
      ['!>2026-W01 Pay rent', 0],
      ['!2026-W01 Pay rent', 0],
      ['Pay rent !>2026-12-05', 0],
      ['! Pay rent !>2026-12-05', 1],
      ['!Pay rent', 0],
      ['Pay rent !!', 0],
      ['!!!! Four', 0], // NotePlan has no '!!!!' marker
      ['!!!!! Five', 0],
      ['>>Urgent', 0],
      ['>> Urgent', 4],
      ['![chart](img.png) here', 0],
      ['Wow! Great news', 0],
      ['* ! Pay rent', 1],
      ['  - [ ] !! Pay rent', 2],
      ['\t* [x] >> done today', 4],
      ['+ [ ] ! checklist', 1],
      ['* !Pay', 0],
      ['* Pay ! rent', 0],
      ['    ! indented', 1],
    ])('reads "%s" as priority %i', (content, expected) => {
      const paragraph = new Paragraph({ type: 'open', content, filename: 'testFile.md' })
      expect(s.getNumericPriority(s.getSortableTask(paragraph))).toEqual(expected)
      expect(s.getLeadingPriorityMarkerLevel(content)).toEqual(expected)
    })
  })
})
