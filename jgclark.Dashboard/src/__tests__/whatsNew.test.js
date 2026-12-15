// @flow
//--------------------------------------------------------------
// Tests for What's New visibility helpers
//--------------------------------------------------------------

import pluginJson from '../../plugin.json'
import { shouldShowWhatsNew } from '../dataGenerationWhatsNew'

describe('shouldShowWhatsNew', () => {
  test('returns false when dismissed version matches current plugin version', () => {
    if (pluginJson['plugin.showWhatsNew'] !== true) {
      expect(shouldShowWhatsNew(null)).toBe(false)
      return
    }
    expect(shouldShowWhatsNew(pluginJson['plugin.version'])).toBe(false)
  })

  test('returns true when flag is on and dismissed version differs or is missing', () => {
    if (pluginJson['plugin.showWhatsNew'] !== true) {
      expect(shouldShowWhatsNew(null)).toBe(false)
      return
    }
    expect(shouldShowWhatsNew(null)).toBe(true)
    expect(shouldShowWhatsNew('0.0.0')).toBe(true)
    expect(shouldShowWhatsNew('2.7.0.b5')).toBe(true)
  })

  test('stays hidden after dismiss until a different version (same version stays dismissed)', () => {
    if (pluginJson['plugin.showWhatsNew'] !== true) return
    const current = String(pluginJson['plugin.version'])
    expect(shouldShowWhatsNew(current)).toBe(false)
    // Quiet releases keep the same dismissed version; a later release bumps plugin.version
    // (and typically sets plugin.showWhatsNew again) so shouldShowWhatsNew becomes true.
    expect(shouldShowWhatsNew(`${current}-next`)).toBe(true)
  })
})
