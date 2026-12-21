// @flow
//--------------------------------------------------------------------------
// Dashboard React component to show the title of a Section's note as a clickable link, in the Section heading.
// Same link as ItemNoteLink, but without folder or Teamspace names. Used by the NOTES section.
// Last updated 2026-12-21 for v2.8.0.b6 by @Claude
//--------------------------------------------------------------------------

import React from 'react'
import type { TNoteForDashboard, TSection } from '../../../types.js'
import NoteTitleLink from '../NoteTitleLink.jsx'
import { OPEN_NOTE_TOOLTIPS } from '../tooltipHelpers.js'

type Props = {
  section: TSection,
  note: TNoteForDashboard,
}

/**
 * @param {Props} props
 * @returns {React.Node}
 */
function SectionNoteLink({ section, note }: Props): React.Node {
  return (
    <span className="sectionNoteLink" {...OPEN_NOTE_TOOLTIPS}>
      <NoteTitleLink item={section.sectionItems[0]} noteData={note} actionType="showNoteInEditorFromFilename" iconClassName="margin-right" />
    </span>
  )
}

export default SectionNoteLink
