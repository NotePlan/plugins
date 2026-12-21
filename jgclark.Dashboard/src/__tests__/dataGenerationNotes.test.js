// @flow
// Last updated 2026-12-21 for v2.8.0.b3 by @Claude
/* global describe, test, jest, expect, beforeAll, beforeEach */

import { DataStore, Editor, CommandBar, NotePlan } from '@mocks/index'
import { getNoteFromFilename } from '@helpers/NPnote'
import { planSectionRefreshAfterDashboardSettingsChange } from '../clickHandlers'
import { DEFAULT_SECTION_DISPLAY_ORDER } from '../constants'
import { getListOfEnabledSections, mergeSectionsForRefresh } from '../dashboardHelpers'
import { getDashboardSettingsDefaults } from '../dashboardSettingsDefaults'
import { getNoteBodyMarkdown, getNotesSectionData } from '../dataGenerationNotes'
import { mergeDashboardSettingsForPerspectiveDef } from '../perspectiveHelpers'
import { createFilterDropdownItems } from '../react/components/Header/filterDropdownItems'
import { sectionWouldDisplayAfterRefresh, sortSections } from '../react/components/Section/sectionHelpers'

jest.mock('@helpers/NPnote', () => ({ ...jest.requireActual('@helpers/NPnote'), getNoteFromFilename: jest.fn() }))

/**
 * Make a minimal note from its text.
 * @param {string} content
 * @param {string} title
 * @param {string} type
 * @returns {any}
 */
function makeNote(content: string, title: string = 'My title', type: string = 'Notes'): any {
  const paragraphs = content.split('\n').map((line, lineIndex) => ({ type: line === '---' ? 'separator' : 'text', content: line, rawContent: line, lineIndex }))
  return { filename: 'Work/focus.md', type, title, content, paragraphs }
}

beforeAll(() => {
  global.DataStore = { ...DataStore, settings: { _logLevel: 'none' } }
  global.Editor = Editor
  global.CommandBar = CommandBar
  global.NotePlan = new NotePlan()
})

describe('getNoteBodyMarkdown', () => {
  test.each([
    ['H1 title', '# My title\n\nBody\n## Sub', 'Body\n## Sub'],
    ['frontmatter with title', '---\ntitle: My title\nicon: star\n---\nBody', 'Body'],
    ['frontmatter title repeated as H1', '---\ntitle: My title\n---\n# My title\nBody', 'Body'],
    ['frontmatter title, then a different H1', '---\ntitle: My title\n---\n# Other\nBody', '# Other\nBody'],
    ['frontmatter without title, then H1 title', '---\nicon: star\n---\n# My title\nBody', 'Body'],
    ['later separators are kept', '# My title\nBody\n---\nMore\n---\nEnd', 'Body\n---\nMore\n---\nEnd'],
    ['indent of first body line is kept', '# My title\n\n\t- item', '\t- item'],
    ['title only', '# My title', ''],
    ['empty note', '', ''],
  ])('%s', (_name: string, content: string, expected: string) => {
    expect(getNoteBodyMarkdown(makeNote(content))).toBe(expected)
  })

  test('keeps the first line of a calendar note, as it has no title', () => {
    expect(getNoteBodyMarkdown(makeNote('# Plan\nBody', '2026-12-21', 'Calendar'))).toBe('# Plan\nBody')
  })
})

describe('getNotesSectionData', () => {
  const config: any = { ...getDashboardSettingsDefaults(), showNotesSection: true, notesSectionFilename: 'Work/focus.md' }

  beforeEach(() => {
    ;(getNoteFromFilename: any).mockReset()
  })

  test('renders the note body, without its title or frontmatter', async () => {
    ;(getNoteFromFilename: any).mockReturnValue(makeNote('---\ntitle: My title\nicon: star\n---\n## Aims\n**Bold**'))
    const [section] = await getNotesSectionData(config)
    expect(section).toMatchObject({ sectionCode: 'NOTES', note: { filename: 'Work/focus.md', title: 'My title' }, sectionFilename: 'Work/focus.md' })
    const html = section.sectionItems[0].html ?? ''
    expect(html).toContain('<strong>Bold</strong>')
    expect(html).toContain('Aims</h2>')
    expect(html).not.toContain('My title')
    expect(html).not.toContain('icon')
    expect(html).not.toContain('<style>')
  })

  test('a body that starts with a separator is not taken as frontmatter', async () => {
    ;(getNoteFromFilename: any).mockReturnValue(makeNote('# My title\n---\nFirst: part\n---\nSecond'))
    const [section] = await getNotesSectionData(config)
    expect(section.sectionItems[0].html).not.toContain('frontmatter')
    expect(section.sectionItems[0].html).toContain('First: part')
  })

  test('blank setting returns a section with no items, to replace any earlier one', async () => {
    const [section] = await getNotesSectionData({ ...config, notesSectionFilename: ' ' })
    expect(section.ID).toBe('NOTES')
    expect(section.sectionItems).toEqual([])
    expect(getNoteFromFilename).not.toHaveBeenCalled()
  })

  test('clearing the setting replaces the section in the window with one that is hidden', async () => {
    ;(getNoteFromFilename: any).mockReturnValue(makeNote('# My title\nBody'))
    const before = await getNotesSectionData(config)
    expect(sectionWouldDisplayAfterRefresh(before[0], config)).toBe(true)
    const clearedConfig = { ...config, notesSectionFilename: '' }
    const merged = mergeSectionsForRefresh(before, await getNotesSectionData(clearedConfig), { dropReferenced: false, enabledTagNames: [], syntheticSectionCodes: [] })
    expect(merged.length).toBe(1)
    expect(merged[0].note).toBeUndefined()
    expect(sectionWouldDisplayAfterRefresh(merged[0], clearedConfig)).toBe(false)
  })

  test('says so if the note cannot be found', async () => {
    ;(getNoteFromFilename: any).mockReturnValue(null)
    const [section] = await getNotesSectionData(config)
    expect(section.sectionItems[0].html).toContain('<code>Work/focus.md</code>')
    expect(section.sectionFilename).toBeUndefined()
  })
})

describe('NOTES section settings', () => {
  const defaults = getDashboardSettingsDefaults()

  test('default to off, with no note', () => {
    expect(defaults.showNotesSection).toBe(false)
    expect(defaults.notesSectionFilename).toBe('')
    expect(getListOfEnabledSections(defaults)).not.toContain('NOTES')
    expect(getListOfEnabledSections({ ...defaults, showNotesSection: true })).toContain('NOTES')
  })

  test('Filter menu has the switch, which is off even if the setting is missing', () => {
    const settings: any = { ...defaults }
    delete settings.showNotesSection
    const [sectionItems] = createFilterDropdownItems(settings)
    expect(sectionItems.find((item) => item.key === 'showNotesSection')).toMatchObject({ label: 'Show Notes', checked: false })
  })

  test('changing the note, or turning the section on, refreshes only NOTES', () => {
    const on: any = { ...defaults, showNotesSection: true }
    expect(planSectionRefreshAfterDashboardSettingsChange(on, { ...on, notesSectionFilename: 'a.md' }).resultExtra.sectionCodes).toEqual(['NOTES'])
    expect(planSectionRefreshAfterDashboardSettingsChange({ ...on, notesSectionFilename: 'a.md' }, on).resultExtra.sectionCodes).toEqual(['NOTES'])
    expect(planSectionRefreshAfterDashboardSettingsChange(defaults, on).resultExtra.sectionCodes).toEqual(['NOTES'])
  })

  test('are not carried over from the previous Perspective', () => {
    const prev: any = { ...defaults, showNotesSection: true, notesSectionFilename: 'Work/focus.md' }
    const def: any = { name: 'Older', isModified: false, isActive: true, dashboardSettings: { includedFolders: 'Archive' } }
    expect(mergeDashboardSettingsForPerspectiveDef(def, prev, defaults)).toMatchObject({ showNotesSection: false, notesSectionFilename: '' })
  })
})

describe('NOTES section position', () => {
  const sections: Array<any> = ['PROJACT', 'TB', 'DT', 'NOTES', 'SEARCH'].map((code) => ({ ID: code, sectionCode: code, name: code, sectionItems: [] }))
  const order: any = DEFAULT_SECTION_DISPLAY_ORDER

  test.each([
    ['default order', [], ['SEARCH', 'NOTES', 'TB', 'DT', 'PROJACT']],
    ['order saved before NOTES existed', order.filter((c) => c !== 'NOTES').concat('INFO'), ['SEARCH', 'NOTES', 'TB', 'DT', 'PROJACT']],
    ['reordered before NOTES existed', ['PROJACT', 'DT', 'TB'], ['SEARCH', 'NOTES', 'PROJACT', 'DT', 'TB']],
    ['NOTES moved by the user', ['TB', 'DT', 'NOTES', 'PROJACT'], ['SEARCH', 'TB', 'DT', 'NOTES', 'PROJACT']],
  ])('%s', (_name: string, savedOrder: any, expected: Array<string>) => {
    expect(sortSections([...sections], order, savedOrder).map((s) => s.sectionCode)).toEqual(expected)
  })
})
