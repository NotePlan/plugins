//--------------------------------------------------------------------------
// TaskItem.jsx
// Dashboard React component to create a full content line for a Task item: 
// icon, content, noteLink and the fa-edit icon at the end.
// 
// Last updated 2026-12-30 for v2.8.1 by @jgclark with Claude
//--------------------------------------------------------------------------
// @flow
import React, { type Node, useState } from 'react'
import type { MessageDataObject, TSection, TSectionItem } from '../../types'
import type { TChildDisplay } from './childDisplay.js'
import ItemContent from './ItemContent.jsx'
import { getItemKey } from './keyboardShortcuts.js'
import StatusIcon from './StatusIcon.jsx'
import { clo, JSP, logDebug, logInfo, logWarn } from '@helpers/dev'

type Props = {
  item: TSectionItem,
  thisSection: TSection,
  childDisplay?: TChildDisplay,
}

function TaskItem({ item, thisSection, childDisplay }: Props): Node {
  const [visible, setVisible] = useState(true)

  const effectiveSectionCode = item.sectionCode ?? thisSection.sectionCode
  const messageObject: MessageDataObject = {
    item: item,
    actionType: '(not yet set)',
    sectionCodes: [effectiveSectionCode], // for the DialogForTaskItems (Wins rollup keeps source section on item)
  }

  // Handle icon click, following action in the lower-level StatusIcon component (e.g. cancel/complete)
  function handleIconClick(_clickedItem: TSectionItem, actionType: string) {
    // The plugin asks before deleting, and the answer may be No. If it is Yes, the plugin removes this row.
    if (actionType === 'deleteItem') return

    const { itemType } = item

    switch (itemType) {
      case 'open':
      case 'checklist': {
        // Start the fade out effect
        const fadeElement = document.getElementById(item.ID)
        if (fadeElement) fadeElement.classList.add('fadeOutAndHide')
        // Set visible to false after 500ms
        setTimeout(() => {
          setVisible(false) // Do not hide, because the array is rewritten and it may hide the wrong item
        }, 500)
        break
      }
      case 'project': {
        messageObject.actionType = 'showNoteInEditorFromFilename'
        break
      }
      default: {
        logWarn(`ItemRow`, `Warning: handleIconClick: unknown itemType: ${itemType}`)
        break
      }
    }
    logDebug('TaskItem/handleIconClick', `-> actionType:${messageObject.actionType} for ID:${item.ID} itemType:${itemType} and i.p.content = ${item.para?.content ?? '-'}`)
  }

  // Indent one level per shown ancestor. A child whose parent row is not in this list stays flush.
  const indentLevelToDisplay = childDisplay?.displayIndent ?? 0
  // A project's next action stays indented, but its task icon lines up with the note icon and the comment info icon.
  const isProjectNextAction = (effectiveSectionCode === 'PROJACT' || effectiveSectionCode === 'PROJREVIEW') && indentLevelToDisplay > 0 && Boolean(item.parentID)

  return (
    visible ? (
      <div
        className={`sectionItemRow${isProjectNextAction ? ' projectNextActionRow' : ''}`}
        id={item.ID}
        data-item-key={getItemKey(item)}
        style={{
          paddingLeft: isProjectNextAction ? 'var(--projectNoteIconOffset)' : `calc(${indentLevelToDisplay} * var(--itemIndentWidth))`
        }} >
        <StatusIcon
          item={item}
          respondToClicks={true}
          onIconClick={handleIconClick}
        />
        <ItemContent item={item} thisSection={thisSection} orphanChild={childDisplay?.orphanChild === true} />
      </div>
    ) : null
  )
}

export default TaskItem
