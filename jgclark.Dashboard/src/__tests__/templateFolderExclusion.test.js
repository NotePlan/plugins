// @flow
/* globals describe, expect, test */

import { withTemplatesFolderAlwaysExcluded } from '../templateFolderExclusion.js'

describe('withTemplatesFolderAlwaysExcluded', () => {
  test('adds @Templates when the perspective exclude list omits it', () => {
    expect(withTemplatesFolderAlwaysExcluded(['Work', '@Archive'])).toEqual(['Work', '@Archive', '@Templates'])
  })

  test('does not add a second entry when it is already listed', () => {
    expect(withTemplatesFolderAlwaysExcluded(['@templates', 'Work'])).toEqual(['@templates', 'Work'])
  })

  test('adds @Templates to an empty list', () => {
    expect(withTemplatesFolderAlwaysExcluded([])).toEqual(['@Templates'])
  })
})
