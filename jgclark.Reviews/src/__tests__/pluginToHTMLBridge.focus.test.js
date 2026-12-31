/* globals beforeEach, describe, expect, jest, test */
//-----------------------------------------------------------------------------
// Tests that review actions don't call focus() on the project list window.
// In NotePlan (build 1560) that makes its web view lose the keyboard focus, so keyboard shortcuts stop working until it is clicked on.
// Last updated 2026-12-31 for v2.4.0.b6 by @jgclark with Claude
//-----------------------------------------------------------------------------

import { onMessageFromHTMLView } from '../pluginToHTMLBridge'
import { addProgressUpdate } from '../projects'
import { finishReviewForNote, skipReviewForNote } from '../reviews'

jest.mock('../reviews', () => ({ finishReviewForNote: jest.fn(), skipReviewForNote: jest.fn() }))
jest.mock('../projects', () => ({ addProgressUpdate: jest.fn() }))
jest.mock('../allProjectsListHelpers', () => ({}))
jest.mock('../reviewSettings', () => ({}))

const calls = []

beforeEach(() => {
  calls.length = 0
  const addWindow = (customId) => ({ customId, focus: () => calls.push(`focus ${customId}`) })
  global.NotePlan = { environment: {}, editors: [], htmlWindows: [addWindow('jgclark.Dashboard.main'), addWindow('jgclark.Reviews.rich-review-list')] }
  global.DataStore = { settings: { _logLevel: 'none' }, projectNoteByFilename: () => ({ filename: 'a.md' }) }
  addProgressUpdate.mockImplementation(() => Promise.resolve(calls.push('progress')))
  finishReviewForNote.mockImplementation(() => Promise.resolve(calls.push('finish')))
  skipReviewForNote.mockImplementation(() => Promise.resolve(calls.push('skip')))
})

describe('focus after review actions', () => {
  test.each([['reviewFinished', 'finish', 'finish'], ['setNextReviewDate', 'nr+1w', 'skip'], ['addProgress', 'progress', 'progress']])('%s', async (type, controlStr, action) => {
    await onMessageFromHTMLView('onClickProjectListItem', { itemID: '-', type, controlStr, encodedFilename: 'a.md', scrollPos: 0 })
    expect(calls).toEqual([action])
  })
})
