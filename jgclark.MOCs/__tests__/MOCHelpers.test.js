// @flow
/* globals describe, expect, test */

import { countTermMatches, isInSpecialFolder, isWholeWordMatch } from '../src/MOCHelpers'

describe('isWholeWordMatch()', () => {
  test.each([
    ['foo', 'foo'],
    ['foo', 'foo bar'],
    ['foo', 'a foo'],
    ['foo', 'a foo b'],
    ['foo', 'a foo, b'],
    ['foo', '(Foo)'],
    ['foo', '**foo** and _bar_'],
    ['bar', '**foo** and _bar_'],
    ['foo', 'food then foo'],
    ['foo bar', 'some Foo Bar.'],
    ['C++', 'I like C++'],
    ['a.b', 'see a.b here'],
    ['foo-bar', 'a foo-bar b'],
    ['#project', 'a #project/home'],
    ['@bob', '@bob said'],
    ['café', 'le Café.'],
    ['foo', '[foo](https://example.com/)'],
    ['foo', '[[foo]]'],
    ['https://example.com/foo', 'see https://example.com/foo'],
  ])('%s matches in: %s', (term: string, content: string) => {
    expect(isWholeWordMatch(term, content)).toBe(true)
  })
  test.each([
    ['foo', 'a food b'],
    ['foo', 'barfoo'],
    ['foo', 'foo2'],
    ['caf', 'café'],
    ['a.b', 'axb'],
    ['#project', '#projects'],
    ['foo', '[link](https://example.com/foo)'],
    ['foo', 'see https://example.com/foo/bar'],
  ])('%s does not match in: %s', (term: string, content: string) => {
    expect(isWholeWordMatch(term, content)).toBe(false)
  })
})

describe('countTermMatches()', () => {
  test.each([
    ['foo', 'foo foo, Foo (foo) food', true, 4],
    ['foo', 'foo foo, Foo (foo) food', false, 5],
    ['foo', 'nothing here', true, 0],
    ['C++', 'C++ and c++', true, 2],
    ['C++', 'C++ and c++', false, 2],
    ['foo', 'foo [foo](https://example.com/foo)', true, 2],
    ['', 'anything', false, 0],
  ])('%s in: %s (whole words: %s) -> %d', (term: string, content: string, wholeWords: boolean, expected: number) => {
    expect(countTermMatches(term, content, wholeWords)).toBe(expected)
  })
})

describe('isInSpecialFolder()', () => {
  test('special folders and their sub-folders', () => {
    expect(isInSpecialFolder('@Archive/a.md')).toBe(true)
    expect(isInSpecialFolder('@Templates/sub/a.md')).toBe(true)
    expect(isInSpecialFolder('@Trash/a.md')).toBe(true)
    expect(isInSpecialFolder('My Templates/a.md', 'My Templates')).toBe(true)
  })
  test('(Team)Space note', () => {
    expect(isInSpecialFolder('%%NotePlanCloud%%/c484b190-77dd-4d40-a05c-e7d7144f24e1/@Archive/a.md')).toBe(true)
  })
  test('other folders', () => {
    expect(isInSpecialFolder('a.md')).toBe(false)
    expect(isInSpecialFolder('Projects/@Archive/a.md')).toBe(false)
    expect(isInSpecialFolder('@Archived/a.md')).toBe(false)
  })
})
