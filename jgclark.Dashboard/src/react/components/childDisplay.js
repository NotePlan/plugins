// @flow
//--------------------------------------------------------------------------
// How far to indent a task row, and whether it needs the "parent not shown" marker.
// Indent follows shown ancestors only, one level per shown parent, so a middle task
// whose own parent is hidden stays flush while its child is indented under it.
//--------------------------------------------------------------------------

import type { TSectionItem } from '../../types'

export type TChildDisplay = {
  displayIndent: number,
  orphanChild: boolean,
}

/**
 * Display indent and orphan-child marker for each row, based on which parents are in this list.
 * @param {Array<TSectionItem>} items - the rows about to be shown, in display order
 * @returns {Array<TChildDisplay>}
 */
export function childDisplayForList(items: Array<TSectionItem>): Array<TChildDisplay> {
  const byID: Map<string, TSectionItem> = new Map()
  for (const item of items) {
    if (item?.ID) byID.set(item.ID, item)
  }

  return items.map((item) => {
    const immediateParentID = item?.parentID || ''
    const parentInList = immediateParentID !== '' && byID.has(immediateParentID)
    if (!(item?.para?.isAChild && parentInList)) {
      // Marker only when this section looked up the parent and it is not in the rows being shown.
      // Sections that never link parents (Overdue, Tag, Priority) stay unmarked.
      const parentWasFilteredOut = immediateParentID !== '' && !parentInList
      const orphanChild = Boolean(item?.para?.isAChild) && (item?.parentMissingFromSection === true || parentWasFilteredOut)
      return { displayIndent: 0, orphanChild }
    }

    let displayIndent = 0
    let parentID = immediateParentID
    const seen: Set<string> = new Set()
    while (parentID && byID.has(parentID) && !seen.has(parentID)) {
      seen.add(parentID)
      displayIndent += 1
      parentID = byID.get(parentID)?.parentID || ''
    }
    return { displayIndent, orphanChild: false }
  })
}
