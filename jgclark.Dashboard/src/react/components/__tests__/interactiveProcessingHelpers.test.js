// @flow
/* globals describe, expect, test */
import { withUpdatedItemContent } from '../interactiveProcessingHelpers.js'

const makeItem = (ID: string, content: string): any => ({ ID, itemType: 'open', para: { content, filename: 'Notes/a.md' } })

describe('interactiveProcessingHelpers', () => {
  describe('withUpdatedItemContent', () => {
    test('updates the open dialog item and the matching IP list entry, leaving others alone', () => {
      const a = makeItem('1', 'old text')
      const b = makeItem('2', 'other')
      const prev = {
        dialogData: { isOpen: true, details: { item: a, sectionCodes: ['DO'] } },
        interactiveProcessing: { currentIPIndex: 0, totalTasks: 2, visibleItems: [a, b] },
      }
      const next = withUpdatedItemContent(prev, '1', 'new text')
      expect(next.dialogData.details.item.para.content).toBe('new text')
      expect(next.dialogData.details.sectionCodes).toEqual(['DO'])
      expect(next.interactiveProcessing.visibleItems[0].para.content).toBe('new text')
      expect(next.interactiveProcessing.visibleItems[1]).toBe(b)
      expect(next.interactiveProcessing.currentIPIndex).toBe(0)
    })
    test('does not change the previous settings objects', () => {
      const a = makeItem('1', 'old text')
      const prev = { dialogData: { details: { item: a } }, interactiveProcessing: { visibleItems: [a] } }
      withUpdatedItemContent(prev, '1', 'new text')
      expect(a.para.content).toBe('old text')
      expect(prev.interactiveProcessing.visibleItems[0]).toBe(a)
    })
    test('works outside Interactive Processing', () => {
      const prev = { dialogData: { details: { item: makeItem('1', 'old') } }, interactiveProcessing: null }
      const next = withUpdatedItemContent(prev, '1', 'new')
      expect(next.dialogData.details.item.para.content).toBe('new')
      expect(next.interactiveProcessing).toBeNull()
    })
    test('returns the same settings when no item matches', () => {
      const prev = { dialogData: { details: { item: makeItem('1', 'old') } }, interactiveProcessing: { visibleItems: [] } }
      expect(withUpdatedItemContent(prev, '9', 'new')).toBe(prev)
    })
  })
})
