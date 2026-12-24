// @flow
/* globals afterEach, describe, expect, jest, test */

import { mergeRefreshedSectionsInWebView, mergeSectionsForRefresh } from '../dashboardHelpers.js'

jest.mock('@helpers/NPWindows', () => ({
  ...jest.requireActual('@helpers/NPWindows'),
  isHTMLWindowOpen: () => true,
}))

const options = {
  dropReferenced: false,
  enabledTagNames: ['@home'],
  syntheticSectionCodes: ['WINS'],
}

describe('mergeSectionsForRefresh', () => {
  test('replaces Last Week and keeps the other sections', () => {
    const existing = [
      { ID: 'LW', sectionCode: 'LW', name: 'Last Week', sectionItems: [{ ID: 'old' }] },
      { ID: 'W', sectionCode: 'W', name: 'This Week', sectionItems: [{ ID: 'week' }] },
      { ID: 'WINS', sectionCode: 'WINS', name: 'Wins', sectionItems: [] },
    ]
    const incoming = [{ ID: 'LW', sectionCode: 'LW', name: 'Last Week', sectionItems: [] }]
    const merged = mergeSectionsForRefresh(existing, incoming, options)
    expect(merged.map((section) => section.sectionCode)).toEqual(['LW', 'W'])
    expect(merged[0].sectionItems).toEqual([])
    expect(merged[1].sectionItems).toEqual([{ ID: 'week' }])
  })

  test('drops a tag that is no longer enabled and a referenced section when asked', () => {
    const existing = [
      { ID: 'TAG:@home', sectionCode: 'TAG', name: '@home', sectionItems: [] },
      { ID: 'TAG:@old', sectionCode: 'TAG', name: '@old', sectionItems: [] },
      { ID: 'DT_REF', sectionCode: 'DT', name: 'Referenced', isReferenced: true, sectionItems: [] },
    ]
    const merged = mergeSectionsForRefresh(existing, [], { ...options, dropReferenced: true })
    expect(merged.map((section) => section.ID)).toEqual(['TAG:@home'])
  })
})

describe('mergeRefreshedSectionsInWebView', () => {
  afterEach(() => {
    delete global.HTMLView
    delete global.globalSharedData
    delete global.window
  })

  // Release builds are minified, so the function's source arrives in the WebView under another name.
  test.each(['mergeSectionsForRefresh', 'cS'])('merges and clears refreshing when the function is named %s', async (builtName: string) => {
    global.DataStore = { settings: { _logLevel: 'none' } }
    global.window = { postMessage: jest.fn() }
    global.globalSharedData = { pluginData: { refreshing: ['NOTES'], sections: [{ ID: 'DT', sectionCode: 'DT', name: 'Today', sectionItems: [] }] } }
    global.HTMLView = {
      runJavaScript: (code: string) => {
        const built = code.replace('function mergeSectionsForRefresh(', `function ${builtName}(`)
        // eslint-disable-next-line no-eval
        return Promise.resolve((0, eval)(built))
      },
    }
    const incoming = [{ ID: 'NOTES', sectionCode: 'NOTES', name: 'Notes', sectionItems: [] }]
    const result = await mergeRefreshedSectionsInWebView(incoming, { refreshing: false }, options, null, 'test')
    expect(result).toBe('ok')
    expect(global.globalSharedData.pluginData.refreshing).toBe(false)
    expect(global.globalSharedData.pluginData.sections.map((section) => section.ID)).toEqual(['DT', 'NOTES'])
  })
})
