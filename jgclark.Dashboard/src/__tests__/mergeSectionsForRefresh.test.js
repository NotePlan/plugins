// @flow
/* globals describe, expect, test */

import { mergeSectionsForRefresh } from '../dashboardHelpers.js'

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
