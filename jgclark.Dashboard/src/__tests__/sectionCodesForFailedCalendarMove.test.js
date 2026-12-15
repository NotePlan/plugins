// @flow
/* globals describe, expect, test */

import { sectionCodesForFailedCalendarMove } from '../moveClickHandlers'

describe('sectionCodesForFailedCalendarMove', () => {
  test('uses the dialog section list (This Year plus the destination)', () => {
    expect(sectionCodesForFailedCalendarMove(['Y', 'DT'], undefined, 'Y')).toEqual(['Y', 'DT'])
  })

  test('drops an empty thisSectionCode and uses the item section', () => {
    const codes = ([undefined]: Array<any>)
    expect(sectionCodesForFailedCalendarMove(codes, undefined, 'Y')).toEqual(['Y'])
  })

  test('returns nothing when no section was named', () => {
    expect(sectionCodesForFailedCalendarMove(undefined, undefined, undefined)).toEqual([])
  })
})
