// @flow
//--------------------------------------------------------------------------
// Represents a row item within a section.
// Could be: Task, Project (Review) Item, Filtered Indicator, No Tasks left, No Projects, No Search Results.
// Called by ItemGrid component.
// Last updated 2026-12-11 for v2.7.0.b7 by @jgclark + @CursorAI
//--------------------------------------------------------------------------

import React, { type Node } from 'react'
import type { TSectionItem, TSection } from '../../types.js'
import { ITEM_CONGRATS_FA_ICON_CLASS, WINS_SECTION_HEADER_FA_ICON_CLASS } from '../../constants.js'
import type { TChildDisplay } from './childDisplay.js'
import ProjectItem from './ProjectItem.jsx'
import ReminderItem from './ReminderItem.jsx'
import TaskItem from './TaskItem.jsx'
import TasksFiltered from './TasksFiltered.jsx'
import MessageOnlyItem from './MessageOnlyItem.jsx'
import RichMarkdownItem from './RichMarkdownItem.jsx'
import { logDebug, logInfo } from '@helpers/dev'
import './ItemRow.css'

type Props = {
  item: TSectionItem,
  thisSection: TSection,
  onToggleShowAll?: () => void,
  childDisplay?: TChildDisplay,
}

/**
 * Represents a row item within a section.
 * Loads the proper Component depending on itemType
 * Note: the contentClassName are CSS classes that are used to style the item row, and are defined in ItemRow.css
 */
function ItemRow({ item, thisSection, onToggleShowAll, childDisplay }: Props): Node {
  const { itemType } = item

  let itemCongratsMessage = 'Nothing on this list'
  if (itemType === 'itemCongrats') {
    itemCongratsMessage =
      thisSection.doneCounts?.completedTasks && thisSection.doneCounts.completedTasks > 0
        ? `All ${thisSection.doneCounts.completedTasks} items completed on this list`
        : `Nothing on this list`
  }

  let winsCongratsMessage = ''
  if (itemType === 'winsCongrats') {
    // Only shown after open wins existed and were all completed (Section.jsx / useSectionSortAndFilter).
    const winsClosedToday = thisSection.doneCounts?.completedWins ?? 0
    winsCongratsMessage =
      winsClosedToday > 0
        ? `Great work! You've completed all ${winsClosedToday} wins.`
        : `Great work! You've completed all wins.`
  }

  // Deal with the different item types, defaulting to a task/checklist at the end
  return (
    <>
      {itemType === 'project' ? (
        <ProjectItem item={item} thisSection={thisSection} />
      ) : itemType === 'reminder' ? (
        <ReminderItem item={item} thisSection={thisSection} />
      ) : itemType === 'projectCongrats' ? (
        <MessageOnlyItem message={'No Projects need reviewing: take a break'} contentClassName="projectCongrats" closingFAIconClassName="fa-solid fa-mug" />
      ) : itemType === 'noSearchResults' ? (
            <MessageOnlyItem message={item?.message ?? ''} contentClassName="messageItemRow" settingsDialogAnchor={item?.settingsDialogAnchor ?? ''} />
      ) : itemType === 'preLimitOverdues' ? (
        <MessageOnlyItem
          message={item?.message ?? ''}
                contentClassName="messageItemRow"
          settingsDialogAnchor={item?.settingsDialogAnchor ?? ''}
          rowIconClassName="fa-regular fa-plus"
        />
            ) : (itemType === 'filterIndicator' || itemType === 'offerToFilter') ? (
                <TasksFiltered item={item} onToggleShowAll={onToggleShowAll} />
      ) : itemType === 'itemCongrats' ? (
                  <MessageOnlyItem message={itemCongratsMessage} contentClassName="itemCongrats" closingFAIconClassName={`${ITEM_CONGRATS_FA_ICON_CLASS} pad-left`} />
                ) : itemType === 'winsCongrats' ? (
                  <MessageOnlyItem message={winsCongratsMessage} contentClassName="winsCongrats" closingFAIconClassName={`${WINS_SECTION_HEADER_FA_ICON_CLASS} pad-left`} />
      ) : itemType === 'info' ? (
                    <MessageOnlyItem message={item?.message ?? ''} contentClassName="infoItemRow" />
                      ) : itemType === 'richMarkdown' ? (
                        <RichMarkdownItem
                          html={item.html ?? item.message ?? ''}
                          includesMermaid={Boolean(item.includesMermaid)}
                        />
      ) : (
        <TaskItem item={item} thisSection={thisSection} childDisplay={childDisplay} />
      )}
    </>
  )
}

export default ItemRow
