// @flow
//--------------------------------------------------------------------------
// A grid layout for items within a section.
// Called by ItemGrid component.
// Last updated 2026-12-15 for v2.7.0.b8 by @jgclark + @Claude
//--------------------------------------------------------------------------

import React from 'react'
import type { TSectionItem, TSection } from '../../types.js'
import { SINGLE_COLUMN_SECTION_CODES } from '../../constants.js'
import { childDisplayForList } from './childDisplay.js'
import ItemRow from './ItemRow.jsx'
import { logDebug, logInfo } from '@helpers/dev'

// Set to true to see some subtle shading of section backgrounds
// const showColoredBackgrounds = true

type Props = {
  items: Array<TSectionItem>,
  thisSection: TSection,
  onToggleShowAll?: () => void,
}

/**
 * Stable React key for a section row. Prefer reminder.id (Calendar UUID) over index-based REM-N IDs
 * so StatusIcon local state is not reused when a mid-list item is removed and remaining rows renumber.
 * @param {TSectionItem} item
 * @returns {string}
 */
function itemRowKey(item: TSectionItem): string {
  if (item.reminder?.id) return `reminder:${item.reminder.id}`
  const contentKey = item.para?.content || item.project?.title || item.reminder?.title || item.message || ''
  return `${item.ID}_${contentKey}`
}

function ItemGrid({ items, thisSection, onToggleShowAll }: Props): React.Node {
  const childDisplays = childDisplayForList(items)
  const visibleItems = items.length
    ? items.map((item, index) => (
        // Using a complex key to ensure React updates components when item content changes (not just when ID changes)
        <ItemRow
          key={itemRowKey(item)}
          item={item}
          thisSection={thisSection}
          onToggleShowAll={onToggleShowAll}
          childDisplay={childDisplays[index]}
        />
      ))
    : []

  // Subtle section background:
  // - WINS: theme alt background
  // - empty / congrats: light green tint
  // - otherwise: showColoredBackground + sectionTitleColorPart (e.g. SEARCH, WHATSNEW)
  const firstItemType = items[0]?.itemType
  const sectionBackgroundColor =
    thisSection.sectionCode === 'WINS'
      ? 'var(--bg-alt-color)'
      : items.length === 0 || firstItemType === 'itemCongrats'
      ? `color-mix(in srgb, var(--bg-main-color), green 4%)`
      : thisSection.showColoredBackground && thisSection.sectionTitleColorPart
      ? `color-mix(in srgb, var(--bg-main-color), var(--fg-${thisSection.sectionTitleColorPart}) 4%)`
      : 'var(--bg-main-color)'
  // if (sectionBackgroundColor !== 'var(--bg-main-color)') logDebug('ItemGrid', `sectionBackgroundColor: ${sectionBackgroundColor} from ${String(items.length)} items`)

  // RENDER ------------------------------------------------------------

  return (
    <div className={`sectionItemsGrid${SINGLE_COLUMN_SECTION_CODES.includes(thisSection.sectionCode) ? ' singleColumnItemsGrid' : ''}`} id={`${thisSection.ID}-Section`} style={{ backgroundColor: sectionBackgroundColor }}>
      {visibleItems}
    </div>
  )
}

export default ItemGrid
