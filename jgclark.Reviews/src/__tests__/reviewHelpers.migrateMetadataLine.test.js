// @flow
/* globals beforeAll, describe, expect, test */
//-----------------------------------------------------------------------------
// Tests for migrating project metadata from the note body to frontmatter
// Last updated 2026-12-31 for v2.4.0.b5 by @jgclark with Claude
//-----------------------------------------------------------------------------

import { migrateProjectMetadataLineInEditor, migrateProjectMetadataLineInNote } from '../reviewHelpers'

const MIGRATED_MESSAGE = '_Project metadata has been migrated to frontmatter._'

const preferenceValues: { [string]: string } = {
  projectMetadataFrontmatterKey: 'project',
  reviewIntervalMentionStr: '@review',
  reviewedMentionStr: '@reviewed',
  startMentionStr: '@start',
  dueMentionStr: '@due',
}

beforeAll(() => {
  global.DataStore = {
    settings: { _logLevel: 'none' },
    preference: (key: string): any => preferenceValues[key] ?? '',
    fileExists: (): boolean => false,
    loadData: (): string => '',
    saveData: (): boolean => true,
  }
})

/**
 * Minimal note where each read of `.paragraphs` is a new snapshot, and `updateParagraph()` writes to the paragraph's own lineIndex.
 * The shared Note mock returns its live array instead, which hides mistakes from using out-of-date paragraphs.
 */
class SnapshotNote {
  lines: Array<string>
  type: string = 'Notes'
  filename: string = 'Test Project.md'

  constructor(text: string) {
    this.lines = text.split('\n')
  }
  // $FlowIgnore[unsafe-getters-setters]
  get title(): string {
    return (this.lines.find((l) => l.startsWith('# ')) ?? '').slice(2)
  }
  // $FlowIgnore[unsafe-getters-setters]
  get content(): string {
    return this.lines.join('\n')
  }
  // $FlowIgnore[unsafe-getters-setters]
  get paragraphs(): Array<any> {
    return this.lines.map((line, lineIndex) => ({
      content: line.replace(/^# /, ''),
      rawContent: line,
      lineIndex,
      indents: 0,
      headingLevel: line.startsWith('# ') ? 1 : 0,
      type: line === '---' ? 'separator' : line.startsWith('# ') ? 'title' : line === '' ? 'empty' : 'text',
    }))
  }
  endOfFrontmatter(): number {
    return this.lines[0] === '---' ? this.lines.indexOf('---', 1) : -1
  }
  // $FlowIgnore[unsafe-getters-setters]
  get frontmatterAttributes(): { [string]: string } {
    const attributes: { [string]: string } = {}
    for (const line of this.lines.slice(1, Math.max(1, this.endOfFrontmatter()))) {
      const colonPos = line.indexOf(':')
      if (colonPos > 0) attributes[line.slice(0, colonPos)] = line.slice(colonPos + 1).trim()
    }
    return attributes
  }
  // $FlowIgnore[unsafe-getters-setters]
  set frontmatterAttributes(attributes: { [string]: string }) {
    const body = this.lines.slice(this.endOfFrontmatter() + 1)
    this.lines = ['---', ...Object.keys(attributes).map((key) => `${key}: ${attributes[key]}`), '---', ...body]
  }
  insertParagraph(content: string, lineIndex: number): void {
    this.lines.splice(lineIndex, 0, ...content.split('\n'))
  }
  updateParagraph(para: any): void {
    this.lines[para.lineIndex] = para.content
  }
  bodyLines(): Array<string> {
    return this.lines.slice(this.endOfFrontmatter() + 1)
  }
}

describe('migrateProjectMetadataLineInNote', () => {
  test('leaves a note with no frontmatter and no body metadata unchanged', () => {
    const text = '# Test Project\nAn intro\nMore text'
    const note = new SnapshotNote(text)
    expect(migrateProjectMetadataLineInNote((note: any))).toBeNull()
    expect(note.content).toBe(text)
  })

  test('migrates metadata under the title first time, when there is no frontmatter', () => {
    const note = new SnapshotNote('# Test Project\n#project @review(1w) @reviewed(2026-01-01)\nAn intro\nMore text')
    expect(migrateProjectMetadataLineInNote((note: any))).toBe('ok')
    expect(note.frontmatterAttributes).toEqual({ title: 'Test Project', project: '#project', review: '1w', reviewed: '2026-01-01' })
    expect(note.bodyLines()).toEqual(['# Test Project', MIGRATED_MESSAGE, 'An intro', 'More text'])
  })

  test('changes the right lines when metadata is further down a note with no frontmatter', () => {
    const note = new SnapshotNote('# Test Project\n\n\n\n#project @review(1w)\nAn intro\nMore text\nLast line')
    expect(migrateProjectMetadataLineInNote((note: any))).toBe('ok')
    expect(note.frontmatterAttributes).toEqual({ title: 'Test Project', project: '#project', review: '1w' })
    expect(note.bodyLines()).toEqual(['# Test Project', '', '', '', MIGRATED_MESSAGE, 'An intro', 'More text', 'Last line'])
  })

  test('changes the right lines when existing frontmatter grows', () => {
    const note = new SnapshotNote('---\ntitle: Test Project\n---\n# Test Project\n#project @review(1w)\nAn intro\nMore text')
    expect(migrateProjectMetadataLineInNote((note: any))).toBe('ok')
    expect(note.frontmatterAttributes).toEqual({ title: 'Test Project', project: '#project', review: '1w' })
    expect(note.bodyLines()).toEqual(['# Test Project', MIGRATED_MESSAGE, 'An intro', 'More text'])
  })

  test('migrates every line of a multi-line metadata block', () => {
    const note = new SnapshotNote('# Test Project\n#project @review(1w)\n@reviewed(2026-01-01)\nAn intro')
    expect(migrateProjectMetadataLineInNote((note: any))).toBe('ok')
    expect(note.frontmatterAttributes).toEqual({ title: 'Test Project', project: '#project', review: '1w', reviewed: '2026-01-01' })
    expect(note.bodyLines()).toEqual(['# Test Project', MIGRATED_MESSAGE, '', 'An intro'])
  })

  test('a second run only clears the migration message', () => {
    const note = new SnapshotNote('# Test Project\n#project @review(1w)\nAn intro')
    migrateProjectMetadataLineInNote((note: any))
    const attributesAfterFirstRun = note.frontmatterAttributes
    expect(migrateProjectMetadataLineInNote((note: any))).toBe('ok')
    expect(note.frontmatterAttributes).toEqual(attributesAfterFirstRun)
    expect(note.bodyLines()).toEqual(['# Test Project', '', 'An intro'])
  })
})

describe('migrateProjectMetadataLineInEditor', () => {
  test('migrates metadata from an open note with no frontmatter', () => {
    const editor: any = new SnapshotNote('# Test Project\n#project @review(1w)\nAn intro')
    editor.note = editor
    expect(migrateProjectMetadataLineInEditor(editor)).toBe('ok')
    expect(editor.frontmatterAttributes).toEqual({ title: 'Test Project', project: '#project', review: '1w' })
    expect(editor.bodyLines()).toEqual(['# Test Project', MIGRATED_MESSAGE, 'An intro'])
  })
})
