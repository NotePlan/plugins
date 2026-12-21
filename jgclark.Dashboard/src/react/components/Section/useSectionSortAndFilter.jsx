// @flow
//-----------------------------------------------------------------------------
// useSectionSortAndFilter.jsx
// Filters, Limits and Sorts items to be shown in a Section.
// - Filter = filter out types we don't want to see (e.g. checklists), or lower-priority items
// - Sort = sort items by priority, startTime, endTime (using itemSort() below)
//   Exception: OVERDUE and TAG keep the plugin-side order from overdueSortOrder
//   (priority / earliest / due date / most recent) -- do not re-sort by priority here.
// - Limit = only show the first N of M items
//
// Last updated 2026-11-01 for v2.6.0.b, @jgclark + @CursorAI
//-----------------------------------------------------------------------------

import { useState, useEffect, useMemo } from 'react'
import type { TSection, TSectionItem } from '../../../types.js'
import { TREAT_SINGLE_ITEM_TYPES_AS_ZERO_ITEMS } from '../../../constants.js'
import { isWinItem } from '../../../dashboardHelpers.js'
import { clo, clof, JSP, logDebug, logError, logInfo } from '@helpers/dev'

//----------------------------------------------------------------------
// Constants & Types
//----------------------------------------------------------------------

/**
 * Effective display/filter priority for a section item: task para.priority or reminder.priority.
 * @param {TSectionItem} item
 * @returns {number}
 */
export function getItemDisplayPriority(item: TSectionItem): number {
  if (item.itemType === 'reminder') {
    return item.reminder?.priority ?? 0
  }
  return item.para?.priority ?? 0
}

/**
 * Apply Filter Priority Items to Apple Reminder rows using only this REM section's own max.
 * Ignores NP-task currentMaxPriorityFromAllVisibleSections: undated reminders are almost
 * always priority 0, so a !!! in Today would empty REM after incremental startup.
 * @param {Array<TSectionItem>} items
 * @param {boolean} filterByPriority
 * @param {boolean} showAllTasks
 * @param {number} remMaxPriority
 * @returns {Array<TSectionItem>}
 */
export function filterRemItemsByOwnPriority(
  items: Array<TSectionItem>,
  filterByPriority: boolean,
  showAllTasks: boolean,
  remMaxPriority: number,
): Array<TSectionItem> {
  if (!filterByPriority || showAllTasks || remMaxPriority <= 0) {
    return items
  }
  return items.filter((item) => getItemDisplayPriority(item) >= remMaxPriority)
}

type TPriorityFilterFooterItem = {
  itemType: 'filterIndicator' | 'offerToFilter',
  message: string,
}

/**
 * Footer row for the per-section priority filter.
 * The display cap (maxItemsToShowInSection) always applies. Omit the row when a click would not change the visible list:
 * the filter is off, nothing is hidden by priority, or the cap is already full so lower-priority items still would not appear.
 * Only describe "Showing all N items" when every type-wanted item is actually shown.
 * If there are 0 items, the itemCongrats message (e.g., "Nothing on this list") handles the empty state.
 * @param {boolean} showAllTasks - User has turned the priority filter off for this section
 * @param {boolean} filterByPriority - Dashboard setting filterPriorityItems
 * @param {number} typeWantedCount - Items eligible to show, after checklist/wins exclusion, before the priority filter and cap
 * @param {number} priorityFilteredCount - Count after the priority filter, before the display cap
 * @param {number} shownCount - Rows actually shown after the cap
 * @param {number} limitToApply - maxItemsToShowInSection; 0 means no cap
 * @returns {TPriorityFilterFooterItem | null}
 */
export function buildPriorityFilterFooterItem(
  showAllTasks: boolean,
  filterByPriority: boolean,
  typeWantedCount: number,
  priorityFilteredCount: number,
  shownCount: number,
  limitToApply: number,
): ?TPriorityFilterFooterItem {
  if (!filterByPriority || typeWantedCount <= 0) {
    return null
  }

  const cap = limitToApply > 0 ? limitToApply : typeWantedCount
  const shownWithFilter = Math.min(priorityFilteredCount, cap)
  const shownIfFilterOff = Math.min(typeWantedCount, cap)
  const hiddenByPriority = Math.max(0, typeWantedCount - priorityFilteredCount)

  if (showAllTasks) {
    // Note: offerToFilter should not start with the + icon (TasksFiltered renders an empty icon for this type)
    if (shownCount >= typeWantedCount) {
      return {
        itemType: 'offerToFilter',
        message: `Showing all ${String(typeWantedCount)} items (click to filter by priority)`,
      }
    }
    return {
      itemType: 'offerToFilter',
      message: `Priority filter off; showing first ${String(shownCount)} of ${String(typeWantedCount)} (click to filter by priority)`,
    }
  }

  // Click would not reveal any additional rows
  if (hiddenByPriority <= 0 || shownIfFilterOff <= shownWithFilter) {
    return null
  }

  const plural = hiddenByPriority >= 2
  const verb = plural ? 'are' : 'is'
  const noun = plural ? 'items' : 'item'
  const limitNote = shownIfFilterOff < typeWantedCount ? `; list stays limited to ${String(limitToApply)}` : ''
  return {
    itemType: 'filterIndicator',
    message: `There ${verb} also ${String(hiddenByPriority)} lower-priority ${noun} currently hidden (click to show lower priorities${limitNote})`,
  }
}

type UseSectionSortAndFilter = {
  filteredItems: Array<TSectionItem>,
  itemsToShow: Array<TSectionItem>,
  /** All type-wanted items after sort/reorder, before priority filter and display limit. Used by Interactive Processing when moveOnlyShownItemsWhenFiltered is false. */
  allSortedItems: Array<TSectionItem>,
  numFilteredOutThisSection: number,
  limitApplied: boolean,
  maxPrioritySeenInThisSection: number,
  toggleShowAllTasks: () => void,
}

const DEFAULT_MAX_ITEMS_TO_SHOW = 20
const DEFAULT_FILTER_BY_PRIORITY = false

//----------------------------------------------------------------------
// Main function
//----------------------------------------------------------------------

const useSectionSortAndFilter = (
  section: TSection,
  items: Array<TSectionItem>,
  dashboardSettings: any,
  currentMaxPriorityFromAllVisibleSections: number,
): UseSectionSortAndFilter => {
  //----------------------------------------------------------------------
  // Context
  //----------------------------------------------------------------------

  // Memoize the items array to prevent unnecessary re-renders
  const memoizedItems = useMemo(() => items, [items])
  const memoizedDashboardSettings = useMemo(() => dashboardSettings, [dashboardSettings])
  // const memoizedcurrentMaxPriorityFromAllVisibleSections = useMemo(() => currentMaxPriorityFromAllVisibleSections, [currentMaxPriorityFromAllVisibleSections])

  //----------------------------------------------------------------------
  // State
  //----------------------------------------------------------------------

  const [filteredItems, setFilteredItems] = useState<Array<TSectionItem>>([])
  const [itemsToShow, setItemsToShow] = useState<Array<TSectionItem>>([])
  const [allSortedItems, setAllSortedItems] = useState<Array<TSectionItem>>([])
  const [numFilteredOutThisSection, setNumFilteredOutThisSection] = useState < number > (0)
  const [limitApplied, setLimitApplied] = useState<boolean>(false)

  // Store the calculated max priority to return immediately
  const [calculatedMaxPriority, setCalculatedMaxPriority] = useState<number>(-1)

  // Local state to track whether to show all tasks (ignore priority filtering)
  const [showAllTasks, setShowAllTasks] = useState<boolean>(false)

  //----------------------------------------------------------------------
  // Constants
  // ---------------------------------------------------------------------

  const limitToApply = memoizedDashboardSettings.maxItemsToShowInSection ?? DEFAULT_MAX_ITEMS_TO_SHOW
  const filterByPriority = memoizedDashboardSettings.filterPriorityItems ?? DEFAULT_FILTER_BY_PRIORITY

  //----------------------------------------------------------------------
  // Effects
  //----------------------------------------------------------------------

  // This useEffect is responsible for updating the filtered and displayed items in the Dashboard section whenever the relevant inputs change (such as the section, items, dashboard settings, or priority filter).
  // It applies filtering based on checklist/task type, special message handling, section-specific logic (like for timeblocks), and any limit or priority-based filters, then sets the resulting items to display and other related state.
  useEffect(() => {
    // logDebug('useSectionSortAndFilter', `Section ${section.sectionCode}${section.sectionCode === 'TAG' ? ` (${section.name})` : ''} useEffect running with ${memoizedItems.length} items`)
    if (memoizedItems.length === 0) {
      setFilteredItems([])
      setItemsToShow([])
      setAllSortedItems([])
      setNumFilteredOutThisSection(0)
      setLimitApplied(false)
      setCalculatedMaxPriority(-1)
      return
    }

    // Handle TB section differently
    if (section.sectionCode === 'TB') {
      // logDebug('useSectionSortAndFilter/timeblock', `Starting for TB section with ${memoizedItems.length} items`)
      // Show all active or future timeblocks (items are already filtered by isActiveOrFutureTimeBlockPara in data generation)
      // Note: assumes they come in (start) time order.
      // All items passed here should already be valid timeblocks, so we can show them all
      setItemsToShow(memoizedItems)
      setAllSortedItems(memoizedItems)
    }
    // Handle REM section differently: generator already sorted (time / priority / date).
    // Filter Priority Items uses this section's own reminder.priority only -- not the NP-task global max.
    // Undated Apple Reminders are usually priority 0; a !!! in Today would otherwise empty REM after startup.
    // Backend may slice to maxItemsToShowInSection and set totalCount; surface that via limitApplied for {countWithLimit}
    // TODO(future): Enable flagged-first sort mention if the API is extended to cover flagged status
    // TODO(later): periodic auto-refresh while Dashboard is visible
    else if (section.sectionCode === 'REM') {
      const remMaxPriority = getMaxPriorityInItems(memoizedItems, memoizedDashboardSettings)
      const remItems = filterRemItemsByOwnPriority(memoizedItems, filterByPriority, showAllTasks, remMaxPriority)
      setItemsToShow(remItems)
      setAllSortedItems(memoizedItems)
      const remTotal = section.totalCount ?? memoizedItems.length
      setLimitApplied(remTotal > memoizedItems.length)
      setCalculatedMaxPriority(remMaxPriority)
      setNumFilteredOutThisSection(Math.max(0, memoizedItems.length - remItems.length))
      setFilteredItems(remItems)
    }
    // Handle NOTES / WHATSNEW differently: no filtering (rich Markdown bodies)
    else if (section.sectionCode === 'NOTES' || section.sectionCode === 'WHATSNEW') {
      setItemsToShow(memoizedItems)
      setAllSortedItems(memoizedItems)
      setLimitApplied(false)
    }
    // If we have a Synthetic Wins section, show >> / priority-4 items only; do not contribute to global filterPriority max
    else if (section.sectionCode === 'WINS') {
      const specialMessageItems = memoizedItems.filter((item) => TREAT_SINGLE_ITEM_TYPES_AS_ZERO_ITEMS.includes(item.itemType))
      const taskItems = memoizedItems.filter((item) => !TREAT_SINGLE_ITEM_TYPES_AS_ZERO_ITEMS.includes(item.itemType))
      let toShow = taskItems
      if (memoizedDashboardSettings?.ignoreChecklistItems) {
        toShow = toShow.filter((si) => !(si.para?.type === 'checklist'))
      }
      setCalculatedMaxPriority(-1)
      if (toShow.length === 0) {
        // Only keep winsCongrats if Section.jsx already injected it (local last-item complete).
        // Never invent an empty-state here when no wins were defined - hide the section instead.
        const emptyOrCongrats: Array<TSectionItem> = specialMessageItems.length > 0 ? specialMessageItems : []
        setFilteredItems([])
        setItemsToShow(emptyOrCongrats)
        setAllSortedItems([])
        setNumFilteredOutThisSection(0)
        setLimitApplied(false)
      } else {
        toShow.sort(itemSort)
        const ordered = reorderChildrenAfterParents(toShow)
        const needToApplyLimit = limitToApply > 0 && ordered.length > limitToApply
        const limited = needToApplyLimit ? ordered.slice(0, limitToApply) : ordered
        setFilteredItems(limited)
        setItemsToShow(limited)
        setAllSortedItems(ordered)
        setNumFilteredOutThisSection(0)
        setLimitApplied(needToApplyLimit)
      }
    }
    // Handle PROJECT sections differently: no priorities
    else if (section.sectionCode === 'PROJREVIEW' || section.sectionCode === 'PROJACT') {
      const orderedProjectItems = reorderChildrenAfterParents(memoizedItems)
      const projectRows = orderedProjectItems.filter((item) => item.itemType === 'project')
      const needToApplyLimit = limitToApply > 0 && projectRows.length > limitToApply
      const allowedProjectIDs = new Set(projectRows.slice(0, limitToApply).map((item) => item.ID))
      const limitedItemsToShow = needToApplyLimit
        ? orderedProjectItems.filter((item) => {
          if (item.itemType === 'project') {
            return allowedProjectIDs.has(item.ID)
          }
          return Boolean(item.parentID) && allowedProjectIDs.has(item.parentID)
        })
        : orderedProjectItems
      setFilteredItems(limitedItemsToShow)
      setNumFilteredOutThisSection(0)
      setItemsToShow(limitedItemsToShow)
      setAllSortedItems(orderedProjectItems)
      setLimitApplied(needToApplyLimit)
    }
    // Handle all other sections
    else {
      // Separate special message types from regular task items
      const specialMessageItems = memoizedItems.filter((item) => TREAT_SINGLE_ITEM_TYPES_AS_ZERO_ITEMS.includes(item.itemType))
      const regularTaskItems = memoizedItems.filter((item) => !TREAT_SINGLE_ITEM_TYPES_AS_ZERO_ITEMS.includes(item.itemType))

      // Drop checklist items (if 'ignoreChecklistItems' is set)
      let typeWantedItems = regularTaskItems
      // let totalCountToUse = section.totalCount ?? 0
      if (typeWantedItems.length > 0 && memoizedDashboardSettings && memoizedDashboardSettings.ignoreChecklistItems) {
        typeWantedItems = typeWantedItems.filter((si) => !(si.para?.type === 'checklist'))
        // totalCountToUse = totalCountToUse - (regularTaskItems.length - typeWantedItems.length)
      }

      const calendarCodesForWinsSplit = ['DT', 'W', 'M', 'Q', 'Y']
      if (
        memoizedDashboardSettings?.treatTopPriorityAsWins &&
        memoizedDashboardSettings?.showWinsSection !== false &&
        calendarCodesForWinsSplit.includes(section.sectionCode)
      ) {
        const winsPriorityMarker = memoizedDashboardSettings?.winsPriorityMarker || '>>'
        typeWantedItems = typeWantedItems.filter((si) => !isWinItem(si, winsPriorityMarker))
      }

      // If we want to filter by priority, find highest priority seen (globally), and then filter out lower-priority items.
      // Only calculate max priority from remaining regular task items, not special message types
      let filteredItems = typeWantedItems
      if (filterByPriority) {
        const thisSectionCalculatedMaxPriority = getMaxPriorityInItems(typeWantedItems, memoizedDashboardSettings)
        // logDebug('useSectionSortAndFilter', `Section ${section.sectionCode} calculated max priority: ${thisSectionCalculatedMaxPriority}`)
        setCalculatedMaxPriority(thisSectionCalculatedMaxPriority)
        // Global raise/lower is owned by Dashboard.calculateMaxPriorityAcrossAllSections (not per-Section updates).

        // Clear items if priority filtering is enabled AND we're waiting for global priority calculation.
        // (This prevents showing items prematurely during initial load when global priority hasn't been calculated yet.)
        // if (currentMaxPriorityFromAllVisibleSections === -1 && thisSectionCalculatedMaxPriority === -1) {
        if (currentMaxPriorityFromAllVisibleSections === -1) {
          // Wait for priority calculation - don't show items yet if no priority items exist anywhere
          logDebug('useSectionSortAndFilter', `- ${section.sectionCode} waiting for priority calculations to be available ( all ${String(currentMaxPriorityFromAllVisibleSections)} / this ${String(thisSectionCalculatedMaxPriority)})`)
          filteredItems = []
        }
        else {
          // Filter the regular (non-message) items based on priority, unless showAllTasks is true, which means user has overridden the priority filtering for this section.
          if (!showAllTasks) {
            // if (!showAllTasks && thisSectionCalculatedMaxPriority > 0) {
            // // When priority filtering is enabled, filter by this section's max priority
            // Use the global max priority if available, otherwise use this section's max priority
            const priorityToUse = currentMaxPriorityFromAllVisibleSections > -1
              ? currentMaxPriorityFromAllVisibleSections
              : thisSectionCalculatedMaxPriority
            // logDebug('useSectionSortAndFilter', `${section.sectionCode}: starting to filter ${String(typeWantedItems.length)} items with all ${String(currentMaxPriorityFromAllVisibleSections)} / this ${String(thisSectionCalculatedMaxPriority)}`)
            filteredItems = filteredItems.filter((f) => getItemDisplayPriority(f) >= priorityToUse)
            // logDebug('useSectionSortAndFilter', `  filtered to ${filteredItems.length} items using priority ${priorityToUse}`)
          } else {
            // logDebug('useSectionSortAndFilter', `${section.sectionCode}: no priority filtering`)
          }
        }

        // logDebug('useSectionSortAndFilter',
        //   `=> ${filteredItems.length} items from ${memoizedItems.length} (all  ${String(
        //     currentMaxPriorityFromAllVisibleSections,
        //   )} / this ${String(thisSectionCalculatedMaxPriority)})`,
        // )
      }
      // OVERDUE and TAG are already sorted in data generation by overdueSortOrder.
      // Re-running itemSort (priority-first) would overwrite earliest / due date / most recent.
      const preservePluginSortOrder = section.sectionCode === 'OVERDUE' || section.sectionCode === 'TAG'
      // Full list for Interactive Processing when moveOnlyShownItemsWhenFiltered is false (before priority filter / limit)
      const allItemsForSort = typeWantedItems.slice()
      if (!preservePluginSortOrder) {
        allItemsForSort.sort(itemSort)
      }
      const allSortedBeforeDisplayFilter = reorderChildrenAfterParents(allItemsForSort)

      if (!preservePluginSortOrder) {
        filteredItems.sort(itemSort)
      }
      // logDebug('useSectionSortAndFilter', `sorted: ${String(filteredItems.map(fi => fi.ID).join(','))}`)

      const orderedFilteredItems = reorderChildrenAfterParents(filteredItems)
      // logDebug('useSectionSortAndFilter', `after reordering children: ${String(orderedFilteredItems.map(fi => fi.ID).join(','))}`)

      // If more than limitToApply items, then just keep the first 'maxItemsToShowInSection' items, otherwise keep all
      const orderedFilteredLimitedItems = limitToApply > 0 ? orderedFilteredItems.slice(0, limitToApply) : orderedFilteredItems.slice()

      // If we are filtering items out, add 'filtered out' display line
      // Use regularTaskItems.length since orderedFilteredLimitedItems only contains items from regularTaskItems (not special message items)
      const numFilteredOutThisSection = regularTaskItems.length - orderedFilteredLimitedItems.length
      // Footer counts type-wanted items only. The display cap is unchanged; the row is omitted when a click would not reveal more.
      const priorityFilterFooter = buildPriorityFilterFooterItem(
        showAllTasks,
        filterByPriority,
        typeWantedItems.length,
        orderedFilteredItems.length,
        orderedFilteredLimitedItems.length,
        limitToApply,
      )
      if (priorityFilterFooter) {
        const messageItem: TSectionItem = {
          itemType: priorityFilterFooter.itemType,
          ID: priorityFilterFooter.itemType === 'offerToFilter' ? `${section.ID}-FilterOffer` : `${section.ID}-FilterIndicator`,
          // Note: ideally indicate here that the display of offerToFilter shouldn't start with the + icon
          sectionCode: section.sectionCode,
          message: priorityFilterFooter.message,
        }
        // logDebug('useSectionSortAndFilter', `- ${section.sectionCode} adding messageItem: ${messageItem.message}`)
        specialMessageItems.unshift(messageItem)
      }

      const itemsToShow = orderedFilteredLimitedItems.concat(specialMessageItems)
      // logDebug('useSectionSortAndFilter', `${section.sectionCode}: typeWantedItems: ${String(typeWantedItems.length)}; numFilteredOutThisSection: ${String(numFilteredOutThisSection)}; itemsToShow: ${String(itemsToShow.length)}; totalCountToUse: ${String(totalCountToUse)}; limitToApply: ${String(limitToApply)}`)

      setFilteredItems(filteredItems)
      setItemsToShow(itemsToShow)
      setAllSortedItems(allSortedBeforeDisplayFilter)
      setNumFilteredOutThisSection(numFilteredOutThisSection)
      // Local slice OR backend already limited (totalCount > items passed) -- surface via {countWithLimit}
      const backendLimitApplied =
        typeof section.totalCount === 'number' && section.totalCount > orderedFilteredItems.length
      const limitAppliedHere =
        (limitToApply > 0 && orderedFilteredItems.length > limitToApply) || backendLimitApplied
      setLimitApplied(limitAppliedHere)
    }
  }, [section, memoizedItems, memoizedDashboardSettings, currentMaxPriorityFromAllVisibleSections, showAllTasks])

  // Function to toggle showing all tasks
  const toggleShowAllTasks = () => {
    setShowAllTasks(!showAllTasks)
  }

  // logDebug('useSectionSortAndFilter', `Section ${section.sectionCode} returning: maxPrioritySeenInThisSection: ${calculatedMaxPriority}; itemsToShow: ${itemsToShow.length}; numFilteredOut: ${String(numFilteredOut)}; limitApplied: ${String(limitApplied)}`)
  return { filteredItems, itemsToShow, allSortedItems, numFilteredOutThisSection, limitApplied, maxPrioritySeenInThisSection: calculatedMaxPriority, toggleShowAllTasks }
}

//----------------------------------------------------------------------
// Supporting Functions
//----------------------------------------------------------------------

/**
 * Calculate the maximum priority in a list of items. Returns -1 if there are no items. Returns the highest priority found, or 0 if no items have a priority.
 * When `dashboardSettings.treatTopPriorityAsWins`, items matching the configured `winsPriorityMarker` (default `>>`) are ignored so filterPriorityItems uses the highest among the remaining ! / !! / !!! only.
 * @param {Array<TSectionItem>} items
 * @param {Object} [dashboardSettings]
 * @returns {number} The maximum priority found, or -1 if there are no items, or 0 if no items have a priority.
 */
export function getMaxPriorityInItems(items: Array<TSectionItem>, dashboardSettings?: { treatTopPriorityAsWins?: boolean, winsPriorityMarker?: string, ... }): number {
  if (items.length === 0) {
    return -1
  }
  const ignoreTopPriority = dashboardSettings?.treatTopPriorityAsWins === true
  const winsPriorityMarker: string = dashboardSettings?.winsPriorityMarker || '>>'
  let maxPrioritySeen = 0
  for (const i of items) {
    // Skip special message types when calculating max priority
    if (TREAT_SINGLE_ITEM_TYPES_AS_ZERO_ITEMS.includes(i.itemType)) {
      continue
    }
    const p = getItemDisplayPriority(i)
    if (!p) {
      continue
    }
    // Ignore items that count as a Win (chosen marker) so the priority filter
    // uses only the highest among ! / !! / !!! tiers (excluding the Win marker).
    if (ignoreTopPriority && isWinItem(i, winsPriorityMarker)) {
      continue
    }
    if (p > maxPrioritySeen) {
      maxPrioritySeen = p
    // logDebug('useSectionSortAndFilter', `- raised max priority to ${String(maxPrioritySeen)}`)
    }
  }
  return maxPrioritySeen
}

/**
 * Calculate the maximum priority across all visible sections
 * @param {Array<TSection>} sections - All sections to check
 * @param {Object} [dashboardSettings] - When treatTopPriorityAsWins, skip synthetic WINS and ignore items matching `winsPriorityMarker` in max
 * @returns {number} The maximum priority found across all sections, or -1 if no items have priority
 */
export function calculateMaxPriorityAcrossAllSections(
  sections: Array<TSection>,
  dashboardSettings?: { treatTopPriorityAsWins?: boolean, winsPriorityMarker?: string, ... },
): number {
  let globalMaxPriority = -1

  sections.forEach((section) => {
    if (section.sectionCode === 'WINS') {
      return
    }
    if (section.sectionItems && section.sectionItems.length > 0) {
      const sectionMaxPriority = getMaxPriorityInItems(section.sectionItems, dashboardSettings)
      if (sectionMaxPriority > globalMaxPriority) {
        globalMaxPriority = sectionMaxPriority
      }
    }
  })

  return globalMaxPriority
}

// sort items by itemType, priority, startTime, endTime
// Note: deliberately not using alphabetic on content, so original note order is preserved as far as possible
export function itemSort(a: TSectionItem, b: TSectionItem): number {
  // Sort by itemType (first) with 'open' and 'checklist' coming before all other types
  // Note: this is a bit of a hack. Ideally we would filter these out before using itemSort.
  const itemTypeA = ['open', 'checklist'].includes(a.itemType) ? 1 : 0
  const itemTypeB = ['open', 'checklist'].includes(b.itemType) ? 1 : 0
  if (itemTypeA !== itemTypeB) {
    return itemTypeB - itemTypeA
  }

  // Sort by priority (second) - tasks use para.priority; reminders use reminder.priority
  const priorityA = getItemDisplayPriority(a)
  const priorityB = getItemDisplayPriority(b)
  if (priorityA !== priorityB) {
    return priorityB - priorityA
  }

  // Sort by startTime
  if (a.para?.startTime && b.para?.startTime) {
    const startTimeComparison = a.para.startTime.localeCompare(b.para.startTime)
    if (startTimeComparison !== 0) return startTimeComparison
  } else if (a.para?.startTime) {
    return -1
  } else if (b.para?.startTime) {
    return 1
  }

  // Sort by endTime
  if (a.para?.endTime && b.para?.endTime) {
    const endTimeComparison = a.para.endTime.localeCompare(b.para.endTime)
    if (endTimeComparison !== 0) return endTimeComparison
  } else if (a.para?.endTime) {
    return -1
  } else if (b.para?.endTime) {
    return 1
  }

  // Leave in original order
  return 0
}

/**
 * Reorders an array of objects so that children follow their parents. Relies on having .ID and .parentID? fields in the top level of the object.
 *
 * @param {Array<Object>} data - The array of objects to be reordered. Each object should have a `parentID` property.
 * @returns {Array<Object>} - The reordered array where each child object follows its parent.
 */
export function reorderChildrenAfterParents(data: Array<Object>): Array<Object> {
  const orderedData = []
  const ids: Set<string> = new Set()
  data.forEach((obj) => {
    if (obj?.ID) ids.add(obj.ID)
  })
  // Explicit type arguments: the values are the buckets pushed to below, keyed by parentID.
  // A parentID that is not in this array is treated as no parent, so the child stays in sort order
  // instead of being dropped or attached to a different task.
  const map: Map<string, Array<Object>> = new Map()

  // Create a map to store objects by parent
  data.forEach((obj) => {
    const parent = obj.parentID && ids.has(obj.parentID) ? obj.parentID : ''
    if (!map.has(parent)) {
      map.set(parent, [])
    }
    // Cast: Map.get() is typed V | void, and the map.has(parent) guard above is invalidated by the
    // intervening map.set() call, so Flow can't see the bucket exists.
    ;(map.get(parent): any).push(obj)
  })

  // Recursive function to build the sorted array
  const buildSorted = (parentID: string) => {
    const children = map.get(parentID ?? '') || []
    children.forEach((child) => {
      orderedData.push(child)
      buildSorted(child.ID)
    })
  }

  // Start by adding top-level parents
  buildSorted('')
  return orderedData
}

export default useSectionSortAndFilter
