// @flow
/* eslint-disable no-unused-vars */
/* global jest, describe, test, expect, beforeAll */
import { CustomConsole } from '@jest/console'
import type { CopyMode, DuplicateLine } from '../src/smartDuplicate'
import { buildDuplicateLines, paragraphsInActivePart } from '../src/smartDuplicate'
import { DataStore, Editor, simpleFormatter } from '@mocks/index'
import { findEndOfActivePartOfNote } from '@helpers/paragraph'

beforeAll(() => {
  global.DataStore = DataStore
  global.Editor = Editor
  global.console = new CustomConsole(process.stdout, process.stderr, simpleFormatter)
  DataStore.settings['_logLevel'] = 'none'
})

/**
 * NotePlan paragraph types for a raw line: * tasks, + checklists, - bullets, # headings.
 * @param {string} raw
 * @param {number} lineIndex
 * @returns {DuplicateLine}
 */
function paragraphFromRaw(raw: string, lineIndex: number): DuplicateLine {
  const indentMatch = raw.match(/^\t*/)
  const indents = indentMatch ? indentMatch[0].length : 0
  const body = raw.slice(indents)
  const blockMatch = raw.match(/\^[A-Za-z0-9]{6}(?![A-Za-z0-9])/)
  const blockId = blockMatch ? blockMatch[0] : ''
  let type = 'text'
  let headingLevel = 0
  let content = body
  if (raw.trim() === '') {
    type = 'empty'
    content = ''
  } else if (body.trim() === '---') {
    type = 'separator'
    content = '---'
  } else if (/^#{1,6}\s+/.test(body)) {
    const marks = body.match(/^#+/)
    headingLevel = marks ? marks[0].length : 0
    type = 'title'
    content = body.replace(/^#{1,6}\s+/, '')
  } else if (/^\+\s+\[[xX]\]/.test(body)) {
    type = 'checklistDone'
    content = body.replace(/^\+\s+\[[xX]\]\s*/, '')
  } else if (/^\+\s+\[-\]/.test(body)) {
    type = 'checklistCancelled'
    content = body.replace(/^\+\s+\[-\]\s*/, '')
  } else if (/^\+\s+/.test(body)) {
    type = 'checklist'
    content = body.replace(/^\+\s+/, '')
  } else if (/^[*\-]\s+\[[xX]\]/.test(body)) {
    type = 'done'
    content = body.replace(/^[*\-]\s+\[[xX]\]\s*/, '')
  } else if (/^[*\-]\s+\[-\]/.test(body)) {
    type = 'cancelled'
    content = body.replace(/^[*\-]\s+\[-\]\s*/, '')
  } else if (/^\*\s+/.test(body)) {
    type = 'open'
    content = body.replace(/^\*\s+/, '')
  } else if (/^-\s+/.test(body)) {
    type = 'list'
    content = body.replace(/^-\s+/, '')
  } else if (/^>/.test(body)) {
    type = 'quote'
    content = body.replace(/^>\s?/, '')
  }
  return {
    type,
    content,
    rawContent: raw,
    indents,
    headingLevel,
    blockId,
    lineIndex,
  }
}

/**
 * Active part of a whole note, then smart duplicate with no sorting. Year comes from the 2026 title.
 * @param {Array<string>} sourceLines
 * @param {CopyMode} mode
 * @param {string} newTitle
 * @param {string} sourceTitle
 * @param {string} notePeriod 'quarter' or 'year'
 * @returns {string}
 */
function duplicateNote(sourceLines: Array<string>, mode: CopyMode, newTitle: string, sourceTitle: string, notePeriod: 'quarter' | 'year' = 'year'): string {
  const paras = sourceLines.map((raw, lineIndex) => paragraphFromRaw(raw, lineIndex))
  const endIndex = findEndOfActivePartOfNote(({ paragraphs: paras }: any), ['Done', 'Completed'])
  const active = paragraphsInActivePart(paras, endIndex)
  const built = buildDuplicateLines(active, mode, newTitle, sourceTitle, notePeriod)
  return built.rawLines.join('\n')
}

describe('smartDuplicate note samples', () => {
  test('only keep open items and no sorting copies Smart Duplicate 1 TEST 2026 to the 2027 note', () => {
    const sourceLines = [
      '# Smart Duplicate 1 TEST 2026',
      'Aim: test simpler Area note, not to carry forward completed items',
      '## Topic-1',
      '### Section A',
      '* [x] Only completed @done(2026-11-18 17:00)',
      '',
      '### Section B @2026-05-05',
      'Section B intro text',
      '* B task 1',
      '\t* B1 subtask 1',
      '\t* [x] B2 subtask 1 @done(2026-11-18 16:58)',
      '+ [x] B checklist 1 completed',
      '\t> with quote',
      '+ B checklist 2',
      '\t- with bullet',
      '',
      '## Topic-2',
      "With sync'd tasks",
      '* [x] With a completed synced task^343434 @done(2026-11-18 17:00)',
      "* And an open sync'd task^434343",
      '---',
      '## Done',
      '* [x] Done 1 @done(2026-11-18 17:01)',
      '* [x] Done 2 @done(2026-11-18 17:02)',
      '',
      '## Cancelled',
      '* [-] Cancelled 1',
      '* [-] Cancelled 2',
      '',
    ]
    const expected = [
      '---',
      'title: Smart Duplicate 1 TEST 2027',
      '---',
      '# Smart Duplicate 1 TEST 2027',
      'Note: _This has been smart duplicated from [[Smart Duplicate 1 TEST 2026]] carrying over its notes and open items_.',
      'Aim: test simpler Area note, not to carry forward completed items',
      '## Topic-1',
      '### Section A',
      '',
      '### Section B [? @2026-05-05 ?]',
      'Section B intro text',
      '* B task 1',
      '\t* B1 subtask 1',
      '+ B checklist 2',
      '\t- with bullet',
      '',
      '## Topic-2',
      "With sync'd tasks",
      "* And an open sync'd task",
    ].join('\n')
    expect(duplicateNote(sourceLines, 'open', 'Smart Duplicate 1 TEST 2027', 'Smart Duplicate 1 TEST 2026')).toBe(expected)
  })

  test('reopen completed items and no sorting copies Smart Duplicate 2 TEST 2026 to the 2027 note', () => {
    const sourceLines = [
      '# Smart Duplicate 2 TEST 2026',
      'Aim: test simpler Area note, to carry forward all items 1 year',
      '## Topic-1',
      '### Section A',
      '* [x] Only completed @done(2026-11-18 17:31)',
      '### Section B @2026-05-05',
      'Section B intro text',
      '* B task 1',
      '\t* B1 subtask 1',
      '\t* [x] B2 subtask 1 @done',
      '    * [ ] B2 subsubtask 1',
      '+ [x] B checklist 1 completed',
      '\t> with quote',
      '* B task 2 open with date >2026-12-31',
      '\t- and a bullet',
      '* [x] B task 3 closed with date >2026-04-04 @done(2026-04-04 12:34)',
      '',
      '## Topic-2',
      "Originally with sync'd tasks",
      '* [x] With a completed synced task^343434 @done(2026-11-18 17:00)',
      "* And an open sync'd task^434343",
      '---',
      '## Done',
      '* [x] Done 1 @done(2026-11-18 17:01)',
      '* [x] Done 2 @done(2026-11-18 17:02)',
      '',
      '## Cancelled',
      '* [-] Cancelled 1',
      '* [-] Cancelled 2',
      '',
    ]
    const expected = [
      '---',
      'title: Smart Duplicate 2 TEST 2027',
      '---',
      '# Smart Duplicate 2 TEST 2027',
      'Note: _This has been smart duplicated from [[Smart Duplicate 2 TEST 2026]] carrying over its notes and re-opened all tasks/checklists._ You will want to check any dated items.',
      'Aim: test simpler Area note, to carry forward all items 1 year',
      '## Topic-1',
      '### Section A',
      '* [ ] Only completed',
      '### Section B [? @2026-05-05 ?]',
      'Section B intro text',
      '* B task 1',
      '\t* B1 subtask 1',
      '\t* [ ] B2 subtask 1',
      '    * [ ] B2 subsubtask 1',
      '+ [ ] B checklist 1 completed',
      '\t> with quote',
      '* B task 2 open with date >2027-12-31',
      '\t- and a bullet',
      '* [ ] B task 3 closed with date >2027-04-04',
      '',
      '## Topic-2',
      "Originally with sync'd tasks",
      '* [ ] With a completed synced task',
      "* And an open sync'd task",
    ].join('\n')
    expect(duplicateNote(sourceLines, 'reopen', 'Smart Duplicate 2 TEST 2027', 'Smart Duplicate 2 TEST 2026')).toBe(expected)
  })

  test('only keep open items and no sorting copies Smart Duplicate 3 TEST 2026-Q4 to the 2027-Q1 note', () => {
    const sourceLines = [
      '---',
      'title: Smart Duplicate 3 TEST 2026-Q4',
      'icon: anchor',
      'icon-color: fuchsia-600',
      '---',
      '# Smart Duplicate 3 TEST 2026-Q4',
      'Aim: test Area note, to carry forward only open items 1 quarter',
      '## Topic-1',
      '### Section A',
      '* [x] Only completed @done(2026-11-18 17:31)',
      '### Section B @2026-05-05',
      'Section B intro text',
      '* B task 1',
      '\t* B1 subtask 1',
      '\t* [x] B2 subtask 1 @done',
      '+ [x] B checklist 1 completed',
      '\t> with quote',
      '* B task 2 open with date >2026-12-31',
      '\t- and a bullet',
      '* [x] B task 3 closed with date >2026-10-04 @done(2026-10-05 12:34)',
      '',
      '## Topic-2',
      "Originally with sync'd tasks",
      '* [x] With a completed synced task^343434 @done(2026-11-18 17:00)',
      "* And an open sync'd task on a week^434343 >2026-W50",
      '---',
      '## Done',
      '* [x] Done 1 @done(2026-11-18 17:01)',
      '* [x] Done 2 @done(2026-11-18 17:02)',
      '',
      '## Cancelled',
      '* [-] Cancelled 1',
      '* [-] Cancelled 2',
    ]
    const expected = [
      '---',
      'title: Smart Duplicate 3 TEST 2027-Q1',
      'icon: anchor',
      'icon-color: fuchsia-600',
      '---',
      '# Smart Duplicate 3 TEST 2027-Q1',
      'Note: _This has been smart duplicated from [[Smart Duplicate 3 TEST 2026-Q4]] carrying over its notes and open items_.',
      'Aim: test Area note, to carry forward only open items 1 quarter',
      '## Topic-1',
      '### Section A',
      '### Section B [? @2026-05-05 ?]',
      'Section B intro text',
      '* B task 1',
      '\t* B1 subtask 1',
      '* B task 2 open with date >2027-03-31',
      '\t- and a bullet',
      '',
      '## Topic-2',
      "Originally with sync'd tasks",
      "* And an open sync'd task on a week >2027-W09",
    ].join('\n')
    expect(duplicateNote(sourceLines, 'open', 'Smart Duplicate 3 TEST 2027-Q1', 'Smart Duplicate 3 TEST 2026-Q4', 'quarter')).toBe(expected)
  })
})
