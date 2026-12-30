// @flow
/* globals describe, expect, test, jest */
// Last updated 2026-12-30 for v2.8.1 by @jgclark with Claude

import { doDeleteItem } from '../clickHandlers'
import * as NPParagraph from '@helpers/NPParagraph'

jest.mock('@helpers/NPParagraph', () => ({
  ...jest.requireActual('@helpers/NPParagraph'),
  deleteItem: jest.fn(),
  findParaFromStringAndFilename: jest.fn(() => ({ content: 'A' })),
}))

const data: any = {
  actionType: 'deleteItem',
  item: { ID: '0-0', sectionCode: 'DT', itemType: 'open', para: { filename: '20261230.md', content: 'A' } },
}

describe('doDeleteItem()', () => {
  const deleteItem: any = NPParagraph.deleteItem

  test('removes the line once deleted', async () => {
    deleteItem.mockResolvedValueOnce('deleted')
    const result = await doDeleteItem(data)
    expect(result.success).toBe(true)
    expect(result.actionsOnSuccess).toContain('REMOVE_LINE_FROM_JSON')
  })

  test('does nothing, and gives no warning, if the user says No', async () => {
    deleteItem.mockResolvedValueOnce('declined')
    expect(await doDeleteItem(data)).toEqual({ success: true, actionsOnSuccess: [] })
  })

  test('still warns if the delete failed', async () => {
    deleteItem.mockResolvedValueOnce('failed')
    const result = await doDeleteItem(data)
    expect(result.success).toBe(false)
    expect(result.errorMsg).toContain(`Couldn't delete item`)
  })
})
