// @flow
//--------------------------------------------------------------------------
// Dashboard React component to show the title of a Section's note as a clickable link, in the Section heading.
// Same link as ItemNoteLink, but without folder or Teamspace names. Used by the NOTES section.
// Last updated 2026-12-21 for v2.8.0.b3 by @Claude
//--------------------------------------------------------------------------

import React from 'react'
import type { TNoteForDashboard, TSection } from '../../../types.js'
import { useAppContext } from '../AppContext.jsx'
import NoteTitleLink from '../NoteTitleLink.jsx'
import TooltipOnKeyPress from '../ToolTipOnModifierPress.jsx'

type Props = {
  section: TSection,
  note: TNoteForDashboard,
}

/**
 * @param {Props} props
 * @returns {React.Node}
 */
function SectionNoteLink({ section, note }: Props): React.Node {
  const { reactSettings } = useAppContext()
  return (
    <TooltipOnKeyPress
      altKey={{ text: 'Open in Split View' }}
      metaKey={{ text: 'Open in Floating Window' }}
      label={`${section.name}_Open Note Link`}
      enabled={!reactSettings?.dialogData?.isOpen}
    >
      <span className="sectionNoteLink">
        <NoteTitleLink item={section.sectionItems[0]} noteData={note} actionType="showNoteInEditorFromFilename" iconClassName="margin-right" />
      </span>
    </TooltipOnKeyPress>
  )
}

export default SectionNoteLink
