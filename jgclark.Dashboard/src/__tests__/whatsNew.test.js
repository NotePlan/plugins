// @flow
//--------------------------------------------------------------
// Tests for What's New visibility helpers
// Last updated 2026-12-24 for v2.8.1 by @jgclark with Claude
//--------------------------------------------------------------
/* globals beforeEach, describe, expect, jest, test */

import pluginJson from '../../plugin.json'
import { getWhatsNewVersionString, shouldShowWhatsNew } from '../dataGenerationWhatsNew'

jest.mock('../../plugin.json', () => ({}))
const mockPluginJson: { [string]: any } = (pluginJson: any)

describe('shouldShowWhatsNew', () => {
  beforeEach(() => {
    mockPluginJson['plugin.version'] = '2.8.1'
    mockPluginJson['plugin.whatsNewVersion'] = '2.8.0'
    mockPluginJson['plugin.showWhatsNew'] = true
  })

  test('stays hidden in a bug-fix release for people who dismissed these notes', () => {
    expect(shouldShowWhatsNew('2.8.0')).toBe(false)
  })

  test('shows when upgrading from before these notes, or if nothing was dismissed', () => {
    expect(shouldShowWhatsNew('2.7.0')).toBe(true)
    expect(shouldShowWhatsNew(null)).toBe(true)
  })

  test('shows again when the notes are for a new version', () => {
    mockPluginJson['plugin.whatsNewVersion'] = '2.9.0'
    expect(shouldShowWhatsNew('2.8.0')).toBe(true)
  })

  test('never shows when the flag is off', () => {
    mockPluginJson['plugin.showWhatsNew'] = false
    expect(shouldShowWhatsNew(null)).toBe(false)
  })

  test('uses the plugin version if whatsNewVersion is missing', () => {
    delete mockPluginJson['plugin.whatsNewVersion']
    expect(getWhatsNewVersionString()).toBe('2.8.1')
    expect(shouldShowWhatsNew('2.8.0')).toBe(true)
    expect(shouldShowWhatsNew('2.8.1')).toBe(false)
  })
})
