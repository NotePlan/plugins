/* globals describe, expect, test */
import { getPriorityLevel, getPriorityMarker, nextPriorityLevel, removePriorityMarker, setPriorityLevel } from '../taskPriority'

describe('taskPriority', () => {
  describe('getPriorityLevel()', () => {
    test.each([
      ['! task', 1],
      ['!! task', 2],
      ['!!! task', 3],
      ['>> task', 4],
      ['  !! indented task', 2],
      ['!task (no space)', 0],
      ['>>task (no space)', 0],
      ['!!!! four is not a NotePlan marker', 0],
      ['task !! (not at the start)', 0],
      ['task >> (not at the start)', 0],
      ['!2026-12-05 due date first', 0],
      ['!>2026-12-05 due date first', 0],
      ['!>2026-W49 due week first', 0],
      ['Pay rent !>2026-12-05', 0],
      ['! Pay rent !>2026-12-05', 1],
      ['![image](a.png) first', 0],
      ['Wow! Great', 0],
      ['', 0],
      ['!', 0],
    ])('%j -> %i', (content, expected) => {
      expect(getPriorityLevel(content)).toBe(expected)
    })
  })

  test('getPriorityMarker() returns the marker itself', () => {
    expect(getPriorityMarker('!!! x')).toBe('!!!')
    expect(getPriorityMarker('>> x')).toBe('>>')
    expect(getPriorityMarker('x')).toBe('')
  })

  describe('removePriorityMarker()', () => {
    test('removes only the leading marker and its space', () => {
      expect(removePriorityMarker('!! Pay rent !>2026-12-05')).toBe('Pay rent !>2026-12-05')
      expect(removePriorityMarker('>> Wow! Great ![img](a.png)')).toBe('Wow! Great ![img](a.png)')
    })
    test('leaves text without a NotePlan marker unchanged', () => {
      expect(removePriorityMarker('!>2026-12-05 Pay rent')).toBe('!>2026-12-05 Pay rent')
      expect(removePriorityMarker('!!!! four')).toBe('!!!! four')
      expect(removePriorityMarker('Call Bob !!')).toBe('Call Bob !!')
    })
    test('keeps leading whitespace', () => {
      expect(removePriorityMarker('  ! x')).toBe('  x')
    })
  })

  describe('setPriorityLevel()', () => {
    test('adds, replaces and removes the leading marker', () => {
      expect(setPriorityLevel('Pay rent', 2)).toBe('!! Pay rent')
      expect(setPriorityLevel('! Pay rent', 4)).toBe('>> Pay rent')
      expect(setPriorityLevel('>> Pay rent', 0)).toBe('Pay rent')
    })
    test('leaves due dates, images and other ! alone', () => {
      expect(setPriorityLevel('Pay rent !>2026-12-05', 1)).toBe('! Pay rent !>2026-12-05')
      expect(setPriorityLevel('!>2026-12-05 Pay rent', 3)).toBe('!!! !>2026-12-05 Pay rent')
      expect(setPriorityLevel('Wow! Great ![img](a.png)', 1)).toBe('! Wow! Great ![img](a.png)')
    })
    test('out-of-range levels mean no priority', () => {
      expect(setPriorityLevel('!! x', 7)).toBe('x')
      expect(setPriorityLevel('!! x', -1)).toBe('x')
    })
  })

  describe('nextPriorityLevel()', () => {
    test('up: none -> ! -> !! -> !!! -> >> -> none', () => {
      expect([0, 1, 2, 3, 4].map((l) => nextPriorityLevel(l, 'up'))).toEqual([1, 2, 3, 4, 0])
    })
    test('down: none -> >> -> !!! -> !! -> ! -> none', () => {
      expect([0, 1, 2, 3, 4].map((l) => nextPriorityLevel(l, 'down'))).toEqual([4, 0, 1, 2, 3])
    })
  })
})
