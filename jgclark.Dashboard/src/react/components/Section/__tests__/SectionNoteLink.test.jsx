// @flow
// Last updated 2026-12-21 for v2.8.0.b3 by @Claude
/* global describe, test, jest, expect, beforeEach */

import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import '@testing-library/jest-dom'
import SectionNoteLink from '../SectionNoteLink.jsx'
import { useAppContext } from '../../AppContext.jsx'
import type { TNoteForDashboard } from '../../../../types.js'

jest.mock('../../AppContext.jsx', () => ({ useAppContext: jest.fn() }))

const sendActionToPlugin = jest.fn<Array<any>, any>()
const note: TNoteForDashboard = { filename: 'Work/focus.md', title: 'Current focus', icon: 'star' }
const section: any = { ID: 'NOTES', sectionCode: 'NOTES', name: 'Notes', sectionItems: [{ ID: 'NOTES-body' }], note }

describe('SectionNoteLink', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    ;(useAppContext: any).mockReturnValue({ sendActionToPlugin, reactSettings: {} })
  })

  test('shows just the title and icon, without the folder', () => {
    const { container } = render(<SectionNoteLink section={section} note={note} />)
    expect(container.querySelector('.sectionNoteLink')?.textContent).toBe('Current focus')
    expect(container.querySelector('i.fa-star')).toBeInTheDocument()
  })

  test.each([
    ['click', {}, ''],
    ['cmd-click', { metaKey: true }, 'meta'],
    ['opt-click', { altKey: true }, 'alt'],
  ])('%s opens the note', (_name: string, eventInit: any, modifierKey: string) => {
    render(<SectionNoteLink section={section} note={note} />)
    fireEvent.click(screen.getByText('Current focus'), eventInit)
    const [actionType, data] = sendActionToPlugin.mock.calls[0]
    expect(actionType).toBe('showNoteInEditorFromFilename')
    expect(data.filename).toBe('Work/focus.md')
    expect(data.modifierKey || '').toContain(modifierKey)
  })
})
