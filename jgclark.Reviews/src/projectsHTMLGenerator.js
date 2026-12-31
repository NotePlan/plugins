// @flow
//-----------------------------------------------------------------------------
// HTML Generation Functions for Reviews Plugin
// Consolidated HTML generation logic from multiple files
// by Jonathan Clark
// Last updated 2026-12-31 for v2.4.0.b6 by @jgclark with Claude
//-----------------------------------------------------------------------------

import moment from 'moment/min/moment-with-locales'
import { Project } from './projectClass'
import { getAllStatusHashtags, getProjectStatusHashtagForFilter } from './projectStatus'
import { addFAIcon, pluralise } from './reviewHelpers'
import type { ReviewConfig } from './reviewSettings'
import { checkBoolean, checkString } from '@helpers/checkType'
import { logDebug, logError, logInfo, logWarn } from '@helpers/dev'
import { getFolderDisplayName, getFolderDisplayNameForHTML } from '@helpers/folders'
import { makePluginCommandButton, redToGreenInterpolation } from '@helpers/HTMLView'
import { localeRelativeDateFromNumber } from '@helpers/NPdateTime'
import { getLineMainContentPos } from '@helpers/search'
import { encodeRFC3986URIComponent } from '@helpers/stringTransforms'
// Length truncation now handled in CSS (.nextActionText)
// import { encodeRFC3986URIComponent, prepAndTruncateMarkdownForDisplay } from '@helpers/stringTransforms'

//-----------------------------------------------------------------------------
// Project Row HTML Generation
//-----------------------------------------------------------------------------

/**
 * Folder label for a per-project row, matching folder header display (hideTopLevelFolder, root).
 * @param {Project} thisProject
 * @param {ReviewConfig} config
 * @returns {string}
 */
function projectFolderDisplayLabel(thisProject: Project, config: ReviewConfig): string {
  const folderDisplayName = getFolderDisplayNameForHTML(thisProject.folder)
  let folderPart = folderDisplayName
  if (config.hideTopLevelFolder) {
    if (folderDisplayName.includes(']')) {
      const match = folderDisplayName.match(/^(\[.*?\])\s*(.+)$/)
      if (match) {
        const pathPart = match[2]
        const pathParts = pathPart.split('/').filter((p) => p !== '')
        folderPart = `${match[1]} ${pathParts.length > 0 ? pathParts[pathParts.length - 1] : pathPart}`
      } else {
        folderPart = folderDisplayName.split('/').slice(-1)[0] || folderDisplayName
      }
    } else {
      const pathParts = folderDisplayName.split('/').filter((p) => p !== '')
      folderPart = pathParts.length > 0 ? pathParts[pathParts.length - 1] : folderDisplayName
    }
  }
  if (thisProject.folder === '/') folderPart = '(root folder)'
  return folderPart
}

/**
 * Inner HTML of the folder metadata line: folder icon + path, optional review interval, and review/due status <span>s.
 * Used by the list row (buildProjectFolderMetadataRowDiv) and by the project edit dialog (passed in its payload).
 * @param {Project} thisProject
 * @param {ReviewConfig} config
 * @returns {string}
 */
function buildProjectFolderMetadataInnerHtml(thisProject: Project, config: ReviewConfig): string {
  const folderPart = projectFolderDisplayLabel(thisProject, config)

  // Show review interval (for active projects only)
  const isActiveProject = !thisProject.isCompleted && !thisProject.isCancelled && !thisProject.isPaused
  const reviewIntervalStr = isActiveProject ? `・ <i class="fa-light fa-repeat pad-right"></i>${thisProject.reviewInterval}` : ''

  const statusLozenges = buildReviewAndDueStatusSpans(thisProject).join('\n')

  return `<span class="projectFolderIcon"><i class="fa-regular fa-folder"></i></span><span class="pad-left pad-right-larger projectFolderText">${folderPart}${reviewIntervalStr} ${statusLozenges}</span>`
}

/**
 * One HTML row '<div class="projectFolderRow">', with folder path, optional review interval, and review/due status <span>s.
 * Shown under the title when 'displayGroupedByFolder' is false.
 * @param {Project} thisProject
 * @param {ReviewConfig} config
 * @returns {string}
 */
function buildProjectFolderMetadataRowDiv(thisProject: Project, config: ReviewConfig): string {
  return `\n\t\t\t<div class="projectFolderRow project-metadata-row projectFolderText">${buildProjectFolderMetadataInnerHtml(thisProject, config)}</div>`
}

/**
 * Format one project for export: HTML list row (style === 'Rich'), Markdown line, or simple list line.
 * @param {Project} thisProject
 * @param {ReviewConfig} config
 * @param {string} style 'Rich' (HTML grid row), 'Markdown', or 'list'
 * @param {Array<string>?} wantedTagsForRow - when provided (single-section view), added as data-wanted-tags on the row for tag toggles
 * @returns {string} HTML or Markdown string for the project output line (or empty string if error)
 */
export function buildProjectLineForStyle(
  thisProject: Project,
  config: ReviewConfig,
  style: string,
  wantedTagsForRow?: Array<string>,
): string {
  const ignoreChecklistsInProgress = checkBoolean(DataStore.preference('ignoreChecklistsInProgress')) || false
  let output = ''
  let statsProgress = ''
  let thisPercent = ''
  if (thisProject.percentComplete != null) {
    thisPercent = (isNaN(thisProject.percentComplete)) ? '0%' : ` ${thisProject.percentComplete}%`
    const totalItemsStr = (isNaN(thisProject.numTotalItems)) ? '0' : thisProject.numTotalItems.toLocaleString()
    const numberToShow = thisProject.numCompletedItems + thisProject.numOpenItems
    if (ignoreChecklistsInProgress) {
      statsProgress = `${thisPercent} done (of ${totalItemsStr} ${pluralise('task', numberToShow)})`
    } else {
      statsProgress = `${thisPercent} done (of ${totalItemsStr} ${pluralise('item', numberToShow)})`
    }
  } else {
    statsProgress = '(0 tasks)'
  }

  if (style === 'Rich') {
    output = buildProjectListRowDiv(thisProject, config, wantedTagsForRow)
  } else if (style === 'Markdown' || style === 'list') {
    output = formatMarkdownProjectLine(thisProject, config, style, statsProgress, thisPercent)
  } else {
    logWarn('projectsHTMLGenerator::buildProjectLineForStyle', `Unknown style '${style}'; nothing returned.`)
    output = ''
  }
  return output
}

/**
 * Return HTML list row '<div class="project-grid-row projectRow">': title block, optional folder row, progress row, next-action rows.
 * @param {Project} thisProject
 * @param {ReviewConfig} config
 * @param {Array<string>?} wantedTagsForRow - when provided, output as data-wanted-tags for tag-toggle filtering
 * @returns {string}
 * @private
 */
function buildProjectListRowDiv(thisProject: Project, config: ReviewConfig, wantedTagsForRow?: Array<string>): string {
  // Build the various HTML parts of the row, and store in 'parts'
  const parts: Array<string> = []
  const wantedTagsAttr = (wantedTagsForRow != null && wantedTagsForRow.length > 0)
    ? ` data-wanted-tags="${wantedTagsForRow.join(' ').replace(/"/g, '&quot;')}"`
    : ''
  const statusForRow = config.useProjectStatus === true ? getProjectStatusHashtagForFilter(thisProject) : ''
  const statusAttr = statusForRow !== ''
    ? ` data-status="${statusForRow.replace(/"/g, '&quot;')}"`
    : ''
  // Set the left border colour to the project progress indicator colour
  // And if this is a paused project, reduce opacity 
  const extraStyle = `style="border-left: 5px solid ${getProjectIndicatorColor(thisProject)}; ${thisProject.isPaused ? 'opacity: 0.6;' : ''}"`

  // Start the row with the outer <div>, and inject the colour style for its left border
  parts.push(`\t<div class="project-grid-row projectRow" data-encoded-filename="${encodeRFC3986URIComponent(thisProject.filename)}"${wantedTagsAttr}${statusAttr}${extraStyle}>\n\t\t`)

  // Edit button: pass the folder metadata line's HTML so the dialog can show it (frontend cannot import helpers)
  const encodedFilename = encodeRFC3986URIComponent(thisProject.filename)
  const encodedTitle = encodeRFC3986URIComponent(thisProject.title)
  const encodedLastProgress = encodeRFC3986URIComponent(thisProject.lastProgressComment ?? '')
  const encodedMetaRow = encodeRFC3986URIComponent(buildProjectFolderMetadataInnerHtml(thisProject, config))
  const projectIcon = thisProject.icon != null && thisProject.icon !== '' ? thisProject.icon : 'file-lines'
  const percentForDialog = (typeof thisProject.percentComplete === 'number' && !isNaN(thisProject.percentComplete)) ? thisProject.percentComplete : -1
  const indicatorColor = getProjectIndicatorColor(thisProject).replace(/'/g, '')
  const dialogPayload = `{encodedFilename: '${encodedFilename}', reviewInterval:'${thisProject.reviewInterval}', encodedTitle:'${encodedTitle}', encodedLastProgressComment:'${encodedLastProgress}', encodedMetaRow:'${encodedMetaRow}', percentComplete:${String(percentForDialog)}, isPaused:${thisProject.isPaused ? 'true' : 'false'}, indicatorColor:'${indicatorColor}', projectIcon:'${projectIcon.replace(/'/g, '')}'}`
  const editButtonSpan = `\t\t\t\t\t<span class="pad-left dialogTrigger" onclick="showProjectControlDialog(${dialogPayload})" title="Open action dialog for this project"><i class="fa-light fa-edit"></i></span>\n`

  const projectTags = buildProjectTagLozengeSpans(thisProject).join('\n')

  // Project title block
  if (!config.displayGroupedByFolder) {
    parts.push(`\n\t\t\t\t<span class="projectMainDetailsRow">${formatProjectTitleForStyle(thisProject, 'Rich', config)}
      ${editButtonSpan}
      <span class="projectTagsInline">${projectTags}</span>
      </span>`)
  } else {
    const statusLozenges = buildReviewAndDueStatusSpans(thisProject).join('\n')
    parts.push(`\n\t\t\t\t<span class="projectMainDetailsRow">${formatProjectTitleForStyle(thisProject, 'Rich', config)}
      ${editButtonSpan}
      <span class="projectTagsInline">${projectTags}${statusLozenges}</span>
      </span>`)
  }
  // Write possible row 2 under project title: folder path (if any)
  if (!config.displayGroupedByFolder) {
    parts.push(buildProjectFolderMetadataRowDiv(thisProject, config))
  }

  // Write possible rows 3 + 4 under project title: progress line row (if any) then stats then next actions (if any)
  parts.push(buildProjectProgressRowDiv(thisProject, config))
  parts.push(buildNextActionRowDivs(config, encodeRFC3986URIComponent(thisProject.filename), thisProject.nextActionsRawContent ?? []))

  // End the row with the outer </div>
  parts.push('\n\t</div>')

  return parts.join('')
}

/**
 * Get the color for the project indicator
 * @param {Project} thisProject
 * @returns {string}
 * @private
 */
function getProjectIndicatorColor(thisProject: Project): string {
  if (thisProject.isCompleted) {
    return 'var(--project-completed-color)'
  } else if (thisProject.isCancelled) {
    return 'var(--project-cancelled-color)'
  } else if (thisProject.isPaused) {
    return 'var(--project-paused-color)'
  } else if (thisProject.percentComplete == null || isNaN(thisProject.percentComplete)) {
    return 'var(--project-no-percent-color)'
  } else if (thisProject.percentComplete === 0) {
    return 'var(--project-zero-progress-color)'
  } else {
    return redToGreenInterpolation(thisProject.percentComplete)
  }
}

/**
 * Label for the progress line: localized open-task count as a numeric string, '' if inactive project.
 * When there are no open (non-future) tasks, returns '0'.
 * @param {Project} thisProject
 * @returns {string}
 * @private
 */
function formatOpenItemCountForProgressLine(thisProject: Project): string {
  // Only show counts for active projects
  if (thisProject.isCompleted || thisProject.isCancelled || thisProject.isPaused) {
    return ''
  }

  // Task count badge (circle): non-future open tasks
  const badgeNumber = (thisProject.numOpenItems - thisProject.numFutureItems > 0) ? thisProject.numOpenItems - thisProject.numFutureItems : 0
  return badgeNumber.toLocaleString()
}

/**
 * Project tag chips: each entry is one HTML <span class="metadata-lozenge"> string.
 * @param {Project} thisProject
 * @returns {Array<string>}
 * @private
 */
function buildProjectTagLozengeSpans(thisProject: Project): Array<string> {
  if (thisProject.allProjectTags == null || thisProject.allProjectTags.length === 0) return []
  const tagsToUse = thisProject.allProjectTags.filter((hashtag) => hashtag !== '#sequential')
  const parts = tagsToUse.map((hashtag) => `<span class="metadata-lozenge lozenge-general">${hashtag}</span>`)
  return parts
}

/**
 * Review and due chips: each entry is one HTML <span> string.
 * @param {Project} thisProject
 * @returns {Array<string>}
 * @private
 */
function buildReviewAndDueStatusSpans(thisProject: Project): Array<string> {
  const lozenges: Array<string> = []
  // return empty array if project is completed, cancelled or paused
  if (thisProject.isCompleted || thisProject.isCancelled || thisProject.isPaused) {
    return []
  }

  // Make Review status lozenge (from mapReviewDaysToStatus)
  if (thisProject.nextReviewDays != null && !isNaN(thisProject.nextReviewDays)) {
    const reviewStatus = mapReviewDaysToStatus(thisProject.nextReviewDays, thisProject.reviewInterval)
    if (reviewStatus.text !== '') {
      lozenges.push(
        `<span class="pad-left ${reviewStatus.colorClass}">${addFAIcon(reviewStatus.icon ?? '')} ${reviewStatus.text}</span>`,
      )
    }
  }

  // Make Due status lozenge (from mapDueDaysToStatus), follows review in same container
  if (thisProject.dueDays != null && !isNaN(thisProject.dueDays)) {
    const dueStatus = mapDueDaysToStatus(thisProject.dueDays)
    if (dueStatus.text !== '') {
      lozenges.push(
        `<span class="pad-left ${dueStatus.colorClass}">${addFAIcon(dueStatus.icon ?? '')} ${dueStatus.text}</span>`,
      )
    }
  }

  return lozenges
}

/**
 * One '<div class="projectProgressRow">' completion/cancel/pause line, percent and open count copy, optional progress comment.
 * Open task vs open item labels follow {@code DataStore.preference('ignoreChecklistsInProgress')} (same as {@link buildProjectLineForStyle}).
 * @param {Project} thisProject
 * @param {ReviewConfig} _config unused; kept so callers pass config unchanged
 * @returns {string}
 * @private
 */
function buildProjectProgressRowDiv(thisProject: Project, _config: ReviewConfig): string {
  // V2 with added info at start of line
  // if (!_config.displayProgress) return ''
  // Start with stat progress % and number of open tasks/items
  const timeAgoStr = (thisProject.isCompleted)
    ? moment(thisProject.completedDate).fromNow()
    : (thisProject.isCancelled)
      ? moment(thisProject.cancelledDate).fromNow()
      : (thisProject.isPaused)
        ? 'paused'
        : ''
  const extraClass = (thisProject.isCompleted)
    ? 'checked'
    : (thisProject.isCancelled)
      ? 'cancelled'
      : (thisProject.isPaused)
        ? 'paused'
        : ''
  const statsStr = (thisProject.isCompleted)
    ? `<i class="fa-solid fa-circle-check pad-right"></i> ${timeAgoStr}`
    : (thisProject.isCancelled)
      ? `<i class="fa-solid fa-circle-xmark pad-right"></i> ${timeAgoStr}`
      : (thisProject.isPaused)
        ? `<i class="fa-solid fa-circle-pause pad-right"></i> ${timeAgoStr}`
        : (typeof thisProject.percentComplete === 'number' && !isNaN(thisProject.percentComplete))
          ? `${thisProject.percentComplete}% done ・ `
          : ''
  let statsString = `<span class="progressText ${extraClass}">${statsStr}</span>`

  // Match buildProjectLineForStyle / Project counts: use NotePlan preference, not ReviewConfig (they can differ).
  const ignoreChecklistsInProgress = checkBoolean(DataStore.preference('ignoreChecklistsInProgress')) || false
  if (!thisProject.isCompleted && !thisProject.isCancelled && !thisProject.isPaused) {
    const itemCountsStr = formatOpenItemCountForProgressLine(thisProject)
    const openCountLabel = ignoreChecklistsInProgress ? pluralise('task', itemCountsStr) : pluralise('item', itemCountsStr)
    statsString += `<span class="pad-left progressOpenCount">${itemCountsStr} open ${openCountLabel}</span>`
  }

  // If there is a progress comment, show it in the progress line row, otherwise show only stats
  // logDebug('buildProjectProgressRowDiv', `for ${thisProject.title}: lastProgressComment: ${thisProject.lastProgressComment}`)
  if (thisProject.lastProgressComment !== '') {
    statsString += `<span 
    class="progressIcon pad-left-larger"><i class="fa-regular fa-circle-info"></i></span><span class="pad-left progressCommentText">${thisProject.lastProgressComment}</span>`
  // } else {
  //   //   return `${indent}<${tag} class="progress"><span class="progressText">${statsProgress}</span></${tag}>`
  //   return ''
  }
  const outputString = `\n\t\t\t\t<div class="projectProgressRow project-metadata-row">${statsString}</div>`
  return outputString
}

/**
 * Zero or more clickable '<div class="nextActionRow">' rows (plain text body), joined into one string. Long lines clip with CSS ellipsis.
 * @param {ReviewConfig} config
 * @param {string} encodedFilename - RFC3986-encoded project note filename (for bridge open/highlight)
 * @param {Array<string>} nextActionsRawContent - raw line content from Project (for highlight matching)
 * @returns {string}
 * @private
 */
function buildNextActionRowDivs(config: ReviewConfig, encodedFilename: string, nextActionsRawContent: Array<string>): string {
  if (!config.displayNextActions || nextActionsRawContent.length === 0) return ''

  const parts: Array<string> = []
  for (const rawAction of nextActionsRawContent) {
    const encodedContent = encodeRFC3986URIComponent(rawAction)
    const displayAction = rawAction.slice(getLineMainContentPos(rawAction))
    const displayNAContent = displayAction.replace(/\[([^\]]+)\]\(([^\)]+)\)/g, '[$1]')
    // Length truncation now handled in CSS (.nextActionText)
    // const truncatedNAContent = prepAndTruncateMarkdownForDisplay(displayAction, 80)
    parts.push(
      `\n\t\t\t<div class="nextActionRow project-metadata-row" data-encoded-filename="${encodedFilename}" data-encoded-content="${encodedContent}"><a class="nextActionLink" href="#"><span class="nextActionIcon"><i class="todo fa-regular fa-circle"></i></span><span class="pad-left-larger nextActionText">${displayNAContent}</span></a></div>`,
    )
  }
  return parts.join('')
}

/**
 * Title fragment for one project: Rich HTML link + icon, Markdown wikilinks, or list-style wikilinks (not necessarily a single root element).
 * @param {Project} thisProject
 * @param {string} style 'Rich' | 'Markdown' | 'list'
 * @param {any} config
 * @return {string}
 */
function formatProjectTitleForStyle(thisProject: Project, style: string, config: any): string {
  const titlePart = thisProject.title ?? '(error, not available)'
  switch (style) {
    case 'Rich': {
      // v1: make [[notelinks]] via x-callbacks
      // v2: x-callback using note title
      // v3: x-callback using filename
      // Note: using an "onclick="window.location.href='${noteOpenActionURL}'" handler instead of an anchor tag doesn't work in the NP constrained environment.
      // Note: now using splitView if running in the main window on macOS
      // const noteOpenActionURL = createOpenOrDeleteNoteCallbackUrl(thisProject.filename, "filename", "", "splitView", false)
      // v4: Open via HTML bridge: showNoteInEditorFromFilename then call to smarter openNoteInSplitViewIfNotOpenAlready (projectListEvents.js delegated click). 
      const encodedFilenameAttr = encodeRFC3986URIComponent(thisProject.filename)

      const extraClasses = (thisProject.isCompleted) ? 'checked' : (thisProject.isCancelled) ? 'cancelled' : (thisProject.isPaused) ? 'paused' : ''

      const folderNamePart = config.showFolderName ? getFolderDisplayNameForHTML(thisProject.folder) : ''
      
      // Use icon from frontmatter if available, otherwise default to fa-file-lines
      const iconClass = thisProject.icon != null && thisProject.icon !== '' ? thisProject.icon : 'file-lines'
      // TEST: commenting out colour, to see if it helps the look and feel
      // const tailwindColor = thisProject.iconColor != null && thisProject.iconColor !== '' ? thisProject.iconColor : ''
      const iconColorStyle = '' // tailwindColor !== '' ? ` style="color: ${tailwindToHsl(tailwindColor)};"` : ''
      const iconHTML = `<i class="fa-regular fa-${iconClass}"${iconColorStyle}></i>`
      
      // v3:
      // return `<a class="noteTitle" href="${noteOpenActionURL}"><span class="noteTitleIcon">${iconHTML}</span><span class="noteTitleText ${extraClasses}">${folderNamePart}${titlePart}</span></a> `
      // v4:
      return `<a class="noteTitle" href="#" data-encoded-filename="${encodedFilenameAttr}" ><span class="noteTitleIcon">${iconHTML}</span><span class="noteTitleText ${extraClasses}">${folderNamePart}${titlePart}</span></a >`
    }

    case 'Markdown': {
      const folderNamePart = config.showFolderName ? getFolderDisplayName(thisProject.folder, true) : ''
      
      if (thisProject.isCancelled) {
        return `[-] ${folderNamePart}[[${titlePart}]]`
      } else if (thisProject.isCompleted) {
        return `[x] ${folderNamePart}[[${titlePart}]]`
      } else if (thisProject.isPaused) {
        return `⏸ **Paused**: ${folderNamePart}[[${titlePart}]]`
      } else {
        return `${folderNamePart}[[${titlePart}]]` // if this has a [ ] prefix then it of course turns it into a task, which is probably not what we want.
      }
    }

    case 'list': {
      const folderNamePart = config.showFolderName ? getFolderDisplayName(thisProject.folder, true) : ''
      const folderPrefix = folderNamePart!=='' ? `${folderNamePart} / ` : ''
      if (thisProject.isCancelled) {
        return `~~${folderPrefix}[[${titlePart}]]~~`
      } else if (thisProject.isCompleted) {
        return `${folderPrefix}[[${titlePart}]]`
      } else if (thisProject.isPaused) {
        return `⏸ **Paused**: ${folderPrefix}[[${titlePart}]]`
      } else {
        return `${folderPrefix}[[${titlePart}]]` // if this has a [ ] prefix then it of course turns it into a task, which is probably not what we want.
      }
    }

    default:
      logWarn('projectsHTMLGenerator::formatProjectTitleForStyle', `Unknown style '${style}'; nothing returned.`)
      return ''
  }
}

/**
 * Bracketed phrase about when a completed / cancelled project finished, in markdown/list lines written to notes.
 * Prefers "after 3m" (duration from start). Skips relative phrases such as "a day ago".
 * With no start-based duration, uses the finish month (e.g. "in Nov"), then a short word.
 * @param {?string} duration
 * @param {?string} finishDate
 * @param {string} fallback
 * @returns {string}
 */
export function formatFinishedProjectRef(duration: ?string, finishDate: ?string, fallback: string): string {
  if (duration != null && duration !== '' && duration.startsWith('after ')) {
    return duration
  }
  if (finishDate != null && finishDate !== '') {
    const finishMom = moment(finishDate)
    if (finishMom.isValid()) {
      return `in ${finishMom.format('MMM')}`
    }
  }
  return fallback
}

/**
 * One Markdown or list-format line for a project (plain text / markdown, not HTML row markup).
 * @param {Project} thisProject
 * @param {any} config
 * @param {string} style {@code 'Markdown'} | {@code 'list'}
 * @param {string} statsProgress
 * @param {string} thisPercent
 * @returns {string}
 * @private
 */
function formatMarkdownProjectLine(thisProject: Project, config: any, style: string, statsProgress: string, thisPercent: string): string {
  const parts: Array<string> = []
  parts.push('- ')
  parts.push(formatProjectTitleForStyle(thisProject, style, config))

  if (config.displayDates && !thisProject.isPaused) {
    if (thisProject.isCancelled) {
      parts.push(`\t(${formatFinishedProjectRef(thisProject.cancelledDuration, thisProject.cancelledDate, 'cancelled')})`)
    } else if (thisProject.isCompleted) {
      parts.push(`\t(${formatFinishedProjectRef(thisProject.completedDuration, thisProject.completedDate, 'completed')})`)
    }
  }

  let metadataLine = ''
  if (config.displayProgress && !thisProject.isCompleted && !thisProject.isCancelled) {
    if (thisProject.lastProgressComment !== '') {
      metadataLine += `${thisPercent} done: ${thisProject.lastProgressComment}`
    } else {
      metadataLine += `${statsProgress}`
    }
  }

  if (config.displayDates && !thisProject.isPaused && !thisProject.isCompleted && !thisProject.isCancelled) {
    if (thisProject.dueDays != null && !isNaN(thisProject.dueDays)) {
      metadataLine += `. Due ${localeRelativeDateFromNumber(thisProject.dueDays)}`
    }
    if (thisProject.nextReviewDays != null && !isNaN(thisProject.nextReviewDays)) {
      const reviewDate = localeRelativeDateFromNumber(thisProject.nextReviewDays)
      if (thisProject.nextReviewDays > 0) {
        metadataLine += `. Review ${reviewDate}`
      } else {
        metadataLine += `. Review due **${reviewDate}**`
      }
    }
  }
  if (metadataLine !== '') {
    parts.push(`\n\t${metadataLine}`)
  }

  // Add nextAction output if wanted and it exists
  if (config.displayNextActions && thisProject.nextActionsRawContent.length > 0 && !thisProject.isCompleted && !thisProject.isCancelled) {
    const nextActionsContent: Array<string> = thisProject.nextActionsRawContent.map((na) => na.slice(getLineMainContentPos(na)))
    for (const nextActionContent of nextActionsContent) {
      parts.push(`\n\tNext action: ${nextActionContent}`)
    }
  }

  return parts.join('')
}

type IntervalStatus = {
  colorClass: string,
  icon: string,
  text: string,
}

/**
 * Map a review interval (days until/since due) to a display color and label.
 * @param {number} interval - days until due (negative = overdue, positive = due in future)
 * @returns {{ color: string, text: string }}
 */
function mapDueDaysToStatus(interval: number): IntervalStatus {
  // if (interval < -90) return { color: 'red', icon: 'fa-solid fa-flag-checkered', text: 'very overdue' }
  if (interval < -7) return { colorClass: 'overdue', icon: 'fa-light fa-flag-checkered', text: 'overdue' }
  if (interval < 7) return { colorClass: 'due', icon: 'fa-light fa-flag-checkered', text: 'due now' }
  if (interval < 21) return { colorClass: 'soon', icon: 'fa-light fa-flag-checkered', text: 'due soon' }
  return { text: '', colorClass: '', icon: '' }
}

/** Widest review-chip windows. A long interval lands on these caps. */
const REVIEW_STATUS_SOON_CAP = 7
const REVIEW_STATUS_NOW_CAP = 2
const REVIEW_STATUS_LATE_CAP = 5

/**
 * Nominal calendar days for one review-interval unit.
 * `b` counts as 1 so the window tracks the number of business days.
 * @param {string} unit
 * @returns {number}
 */
function nominalDaysForIntervalUnit(unit: string): number {
  switch (unit) {
    case 'b':
    case 'd':
      return 1
    case 'w':
      return 7
    case 'm':
      return 30
    case 'q':
      return 91
    case 'y':
      return 365
    default:
      return NaN
  }
}

/**
 * Review interval string (for example `2w` or `3d`) as a day count for chip windows.
 * @param {string} reviewInterval
 * @returns {number} day count, or NaN when the interval cannot be parsed
 */
export function reviewIntervalToDays(reviewInterval: string): number {
  const match = /^([+\-]?\d+)([bdwmqy])$/i.exec(String(reviewInterval ?? '').trim())
  if (!match) return NaN
  const count = Math.abs(Number(match[1]))
  const unitDays = nominalDaysForIntervalUnit(match[2].toLowerCase())
  if (!Number.isFinite(count) || count === 0 || !Number.isFinite(unitDays)) return NaN
  return count * unitDays
}

/**
 * Chip windows for a review interval, as fractions of that interval, never wider than the fixed caps.
 * soon starts at 1/4 of the interval (max 7 days), now at 1/45 (max 2, and at least the due day),
 * and overdue starts after 1/12 late (max 5). An unparseable interval uses the caps.
 * @param {string} reviewInterval
 * @returns {{ soonLimit: number, nowLimit: number, lateLimit: number }}
 */
export function reviewStatusLimits(reviewInterval: string): { soonLimit: number, nowLimit: number, lateLimit: number } {
  const intervalDays = reviewIntervalToDays(reviewInterval)
  if (!Number.isFinite(intervalDays) || intervalDays <= 0) {
    return { soonLimit: REVIEW_STATUS_SOON_CAP, nowLimit: REVIEW_STATUS_NOW_CAP, lateLimit: REVIEW_STATUS_LATE_CAP }
  }
  const soonLimit = Math.min(REVIEW_STATUS_SOON_CAP, Math.max(1, Math.round(intervalDays / 4)))
  const nowLimit = Math.min(REVIEW_STATUS_NOW_CAP, Math.max(1, Math.round(intervalDays / 45)))
  const lateLimit = Math.min(REVIEW_STATUS_LATE_CAP, Math.max(0, Math.round(intervalDays / 12)))
  return {
    soonLimit: Math.max(soonLimit, nowLimit),
    nowLimit,
    lateLimit,
  }
}

/**
 * Map days-until-next-review to icon/text/css class for a status <span>.
 * Windows scale with the review interval (see {@link reviewStatusLimits}).
 * @param {number} daysUntilReview - days until next review (negative = overdue, positive = due in future)
 * @param {string} reviewInterval - interval such as `1w` or `3m`
 * @returns {IntervalStatus}
 */
export function mapReviewDaysToStatus(daysUntilReview: number, reviewInterval: string): IntervalStatus {
  // if (daysUntilReview < -90) return { color: 'red', icon: 'fa-solid fa-user-clock', text: 'very overdue' }
  const limits = reviewStatusLimits(reviewInterval)
  if (daysUntilReview < -limits.lateLimit) return { colorClass: 'overdue', icon: 'fa-light fa-user-clock', text: 'overdue' }
  if (daysUntilReview < limits.nowLimit) return { colorClass: 'due', icon: 'fa-light fa-user-clock', text: 'review now' }
  if (daysUntilReview < limits.soonLimit) return { colorClass: 'soon', icon: 'fa-light fa-user-clock', text: 'review soon' }
  return { text: '', colorClass: '', icon: '' }
}

/** ID of the inner scroll container for Rich project list body content */
export const PROJECT_LIST_SCROLL_ID = 'project-list-scroll'

//-----------------------------------------------------------------------------
// HTML Structure Generation
//-----------------------------------------------------------------------------

/**
 * Sticky top bar <div>: perspective + count, refresh, review command buttons, filters dropdown, settings.
 * @param {any} config
 * @returns {string}
 */
export function buildProjectListTopBarHtml(config: any): string {
  const topbarClasses = config.usePerspectives ? 'topbar' : 'topbar topbar-no-perspective'
  const parts: Array<string> = []
  const displayOrder = (typeof config.displayOrder === 'string' && config.displayOrder !== '') ? config.displayOrder : 'review'
  const projectsShownCount = Number.isFinite(config.projectsShownCount) ? config.projectsShownCount : 0
  const projectsCountHtml = `<span id="richProjectListVisibleCount" class="topbar-project-visible-count">${projectsShownCount} ${pluralise('project', projectsShownCount)}</span>`
  
  // Add buttons for various commands
  const refreshPCButton = makePluginCommandButton(
    `<span class="refresh-icon"><i class="fa-solid fa-arrow-rotate-right"></i></span><span class="hideable-label"> Refresh</span>`,
    'jgclark.Reviews',
    'project lists',
    '',
    'Recalculate project lists and update this window',
    true
  )
  const startReviewPCButton = makePluginCommandButton(
    `<i class="fa-solid fa-play"></i><span class="hideable-label"> Start</span>`,
    'jgclark.Reviews',
    'start reviews',
    '',
    'Opens the next project to review in the NP editor',
    true
  )
  const reviewedPCButton = makePluginCommandButton(
    `<i class="fa-regular fa-calendar-check"></i><span class="hideable-label"> Finish</span>`,
    'jgclark.Reviews',
    'finish project review',
    '',
    `Update the ${checkString(DataStore.preference('reviewedMentionStr'))}() date for the Project you're currently editing`,
    true
  )
  const finishAndNextReviewPCButton = makePluginCommandButton(
    `<i class="fa-regular fa-calendar-check"></i><span class="hideable-label"> Finish +</span><i class="fa-solid fa-calendar-arrow-down pad-left"></i><span class="hideable-label"> Next</span>`,
    'jgclark.Reviews',
    'finish project review and start next',
    '',
    `Finish review of currently open Project and start the next review`,
    true
  )
  const nextReviewPCButton = makePluginCommandButton(
    `<i class="fa-solid fa-calendar-arrow-down"></i><span class="hideable-label"> Next</span>`,
    'jgclark.Reviews',
    'next project review',
    '',
    `Move on to the next project to review`,
    true
  )
  const settingsGearButton = makePluginCommandButton(
    `<i class="fa-solid fa-gear"></i>`,
    'jgclark.Reviews',
    'Projects: update plugin settings',
    '',
    'Open Projects + Reviews plugin settings',
    true
  )

  // Start with a sticky top bar (grid with 4 elements spaced out, or 3 if not using perspectives)
  parts.push(`<div class="${topbarClasses}">`)
  if (config.usePerspectives) {
    const perspectiveSection = `<div id="persp" class="topbar-item">Persp: <span class="perspective-name">${config.perspectiveName}</span>: ${projectsCountHtml}</div>`
    parts.push(perspectiveSection)
  }

  const countBeforeRefresh = config.usePerspectives ? '' : `<span class="topbar-item pad-right-larger">${projectsCountHtml}</span>`
  const refreshSection = `<div id="refresh">${countBeforeRefresh}${refreshPCButton}\n<span class="topbar-item"><span id="timer">just now</span>\n</span></div>`
  parts.push(refreshSection)

  const controlButtons = `
<div class="topbar-center-cluster">
  <div id="reviews" class="topbar-item">Reviews: <span class="topbar-button-group">${startReviewPCButton}${reviewedPCButton}${finishAndNextReviewPCButton}${nextReviewPCButton}</span>
  </div>
</div>`
  parts.push(controlButtons)

  parts.push(`<div class="topbar-right-cluster">`)
  // Display filters: right-side button opens dropdown; click outside saves, Escape cancels
  const displayOnlyDue = config.displayOnlyDue ?? false
  const displayFinished = config.displayFinished ?? false
  const displayPaused = config.displayPaused ?? true
  const displayNextActions = config.displayNextActions ?? false
  const useProjectStatus = config.useProjectStatus === true
  parts.push(`<span id="toggles" class="display-filters-wrapper">`)
  parts.push(`  <button type="button" class="PCButton" id="displayFiltersButton" aria-haspopup="true" aria-expanded="false" title="Open dropdown to change Filtering and Ordering of the list"><i class="fa-solid fa-filter pad-right"></i><span class="hideable-label">Filter +</span><i class="fa-regular fa-arrow-down-short-wide pad-left"></i><span class="hideable-label">Order…</span></button>`)
  parts.push(`  <div class="display-filters-dropdown" id="displayFiltersDropdown" role="menu" aria-label="Filter and order">`)
  parts.push(`    <div class="display-filters-dropdown-content">`)
  // Tag toggles: one per wanted tag; show a project iff it has ≥1 currently-ON tag (client-side). (n) = rows in this list with that tag.
  // Checked state is restored from config.hiddenProjectTypeTags (persisted with other Filter + Order settings).
  const projectTypeTags = config.projectTypeTags != null && typeof config.projectTypeTags === 'string' ? [config.projectTypeTags] : (config.projectTypeTags ?? [])
  const tagActiveCounts = config.tagActiveCounts ?? []
  const hiddenProjectTypeTags: Array<string> = Array.isArray(config.hiddenProjectTypeTags) ? config.hiddenProjectTypeTags : []
  if (projectTypeTags.length > 0) {
    parts.push(`      <div id="tagToggles" class="display-filters-tag-toggles">`)
    for (let i = 0; i < projectTypeTags.length; i++) {
      const tag = projectTypeTags[i]
      const count = tagActiveCounts[i] != null ? tagActiveCounts[i] : 0
      const safeId = `tagToggle-${tag.replace(/[^a-zA-Z0-9-_]/g, '_')}`
      const isChecked = !hiddenProjectTypeTags.includes(tag)
      parts.push(`        <label class="display-filters-option display-filters-option--tag-row">`)
      parts.push(`          <span class="display-filters-option-text">${tag}</span> <span class="display-filters-option-count">(${count})</span>`)
      parts.push(`          <input type="checkbox" class="apple-switch" data-tag-toggle="${tag.replace(/"/g, '&quot;')}" id="${safeId}"${isChecked ? ' checked' : ''}>`)
      parts.push(`        </label>`)
    }
    parts.push(`      </div>`)
    parts.push(`      <hr class="display-filters-divider">`)
  }
  // Status hashtag toggles (when Kanban status feature is on): replace finished/paused switches
  if (useProjectStatus) {
    const statusTags = getAllStatusHashtags()
    const statusActiveCounts = config.statusActiveCounts ?? []
    const hiddenStatusTags: Array<string> = Array.isArray(config.hiddenStatusTags) ? config.hiddenStatusTags : []
    parts.push(`      <div id="statusToggles" class="display-filters-tag-toggles">`)
    for (let i = 0; i < statusTags.length; i++) {
      const tag = statusTags[i]
      const count = statusActiveCounts[i] != null ? statusActiveCounts[i] : 0
      const safeId = `statusToggle-${tag.replace(/[^a-zA-Z0-9-_]/g, '_')}`
      const isChecked = !hiddenStatusTags.includes(tag)
      parts.push(`        <label class="display-filters-option display-filters-option--tag-row">`)
      parts.push(`          <span class="display-filters-option-text">${tag}</span> <span class="display-filters-option-count">(${count})</span>`)
      parts.push(`          <input type="checkbox" class="apple-switch" data-status-toggle="${tag.replace(/"/g, '&quot;')}" id="${safeId}"${isChecked ? ' checked' : ''}>`)
      parts.push(`        </label>`)
    }
    parts.push(`      </div>`)
    parts.push(`      <hr class="display-filters-divider">`)
  }
  parts.push(`      <label class="display-filters-option">Show only projects ready for review?<input class="apple-switch pad-left" type="checkbox" ${displayOnlyDue ? 'checked' : ''} name="displayOnlyDue" data-display-filter="true"></label>`)
  if (!useProjectStatus) {
    parts.push(`      <label class="display-filters-option">Show finished projects?<input class="apple-switch pad-left" type="checkbox" ${displayFinished ? 'checked' : ''} name="displayFinished" data-display-filter="true"></label>`)
    parts.push(`      <label class="display-filters-option">Show paused projects?<input class="apple-switch pad-left" type="checkbox" ${displayPaused ? 'checked' : ''} name="displayPaused" data-display-filter="true"></label>`)
  }
  parts.push(`      <label class="display-filters-option">Show next actions?<input class="apple-switch pad-left" type="checkbox" ${displayNextActions ? 'checked' : ''} name="displayNextActions" data-display-filter="true"></label>`)
  parts.push(`      <hr class="display-filters-divider">`)
  parts.push(`      <div class="display-filters-order-row">`)
  parts.push(`        <label for="displayOrderSelect" class="display-filters-order-label">Order by</label>`)
  parts.push(`        <select id="displayOrderSelect" class="topbar-select display-filters-order-select" name="displayOrder" aria-label="Sort projects by">`)
  parts.push(`          <option value="review" ${displayOrder === 'review' ? 'selected' : ''}>Review date</option>`)
  parts.push(`          <option value="due" ${displayOrder === 'due' ? 'selected' : ''}>Due date</option>`)
  parts.push(`          <option value="firstTag" ${displayOrder === 'firstTag' ? 'selected' : ''}>(first) Project tag</option>`)
  parts.push(`          <option value="title" ${displayOrder === 'title' ? 'selected' : ''}>Title</option>`)
  parts.push(`        </select>`)
  parts.push(`      </div>`)
  parts.push(`    </div>`)
  parts.push(`  </div>`)
  parts.push(`</span>`)
  parts.push(settingsGearButton)

  parts.push(`</div>`)

  // Finish the sticky top bar
  parts.push(`</div>`)

  return parts.join('\n')
}

/**
 * Folder group heading row ({@code <div class="folder-header-row">}).
 * @param {string} folderPart - Display name for folder
 * @returns {string}
 */
export function buildFolderGroupHeaderHtml(folderPart: string): string {
  const parts: Array<string> = []
  parts.push(` <div class="folder-header-row">`)
  parts.push(`  <div class="project-grid-cell project-grid-cell--span-2 folder-header">${folderPart}</div>`)
  parts.push(` </div>`)
  return parts.join('')
}

/**
 * Escape text for safe inclusion in HTML body content.
 * @param {string} text
 * @returns {string}
 */
function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&dquot;')
}

/**
 * Display escaped setting name or value as <code>...</code>
 * @param {string} text
 * @returns {string}
 */
function displayEscapedSettingNameOrValue(text: string): string {
  return `<code>${escapeHtmlText(text)}</code>`
}

/**
 * Format projectTypeTags (Hashtags to Review) for display in help text.
 * @param {ReviewConfig} config
 * @returns {string} e.g. "#project, #area" or "(none set)"
 */
function formatProjectTypeTagsForHelp(config: ReviewConfig): string {
  const tags = config.projectTypeTags != null && typeof config.projectTypeTags === 'string'
    ? [config.projectTypeTags]
    : (config.projectTypeTags ?? [])
  if (tags.length === 0) return '(none set)'
  return tags.map((t) => escapeHtmlText(String(t))).join(', ')
}

/**
 * Folder-scope sentence for the empty-list help panel.
 * @param {ReviewConfig} config
 * @returns {string} HTML fragment (already escaped where needed)
 */
function buildFolderScopeHelpSentence(config: ReviewConfig): string {
  if (config.usePerspectives) {
    const perspName = config.perspectiveName ? escapeHtmlText(String(config.perspectiveName)) : '(unknown)'
    return `This list is taken from your active Dashboard Perspective (currently <b>${perspName}</b>).`
  }
  const includes = Array.isArray(config.foldersToInclude) ? config.foldersToInclude.filter(Boolean) : []
  const ignores = Array.isArray(config.foldersToIgnore) ? config.foldersToIgnore.filter(Boolean) : []
  if (includes.length > 0) {
    return `This list is set by your <b>Folders to Include</b> setting (currently ${displayEscapedSettingNameOrValue(includes.join(', '))}).`
  }
  if (ignores.length > 0) {
    return `All folders are included except those matching <b>Folders to Exclude</b> setting (${displayEscapedSettingNameOrValue(ignores.join(', '))}).`
  }
  return `Notes from all folders are included (apart from Templates, Archive and Trash).`
}

/**
 * Help panel shown in the Rich project list when there are no rows to display.
 * Explains how notes are included and which hashtags the plugin is looking for.
 * @param {ReviewConfig} config
 * @param {number} [projectsBeforeDisplayFilters=0] - count of projects in the cached list before finished/paused/due filters
 * @returns {string} HTML
 */
export function buildEmptyProjectListHelpHtml(config: ReviewConfig, projectsBeforeDisplayFilters: number = 0): string {
  const tagsList = formatProjectTypeTagsForHelp(config)
  const filterHint = projectsBeforeDisplayFilters > 0
    ? `<p class="empty-help-filters">There ${projectsBeforeDisplayFilters === 1 ? 'is' : 'are'} <b>${String(projectsBeforeDisplayFilters)}</b> matching project${projectsBeforeDisplayFilters === 1 ? '' : 's'} in your list, but current <b>Filter + Order…</b> settings are hiding ${projectsBeforeDisplayFilters === 1 ? 'it' : 'them'}. Try turning on finished/paused projects, or turning off "ready for review only".</p>`
    : ''
  const frontmatterKey = displayEscapedSettingNameOrValue((config: any).projectMetadataFrontmatterKey ?? 'project:')
  const folderSentence = buildFolderScopeHelpSentence(config)
  const settingsGearButton = makePluginCommandButton(
    `<i class="fa-solid fa-gear"></i>`,
    'jgclark.Reviews',
    'Projects: update plugin settings',
    '',
    'Open Projects + Reviews plugin settings',
    true
  )

  return `
<div class="empty-help-container">
  <p class="empty-help-title">No projects to show</p>
  ${filterHint}
  <p class="empty-help-text">To get project notes shown here:</p>
  <ol class="empty-help-steps">
    <li>The <b>note tags</b> I'm looking for are the 'Hashtags to Review' setting (currently ${displayEscapedSettingNameOrValue(tagsList)}). Add one of those tags in the note's <b>frontmatter</b> (under the ${frontmatterKey} key), or run <b>Create new project</b> / <b>convert to project</b>.</li>
    <li>Set a review interval in frontmatter, e.g. <code>review: 2w</code> (for 2 weeks; also supports d/m/q/y).</li>
    <li>Check I'm looking in the right folders. ${folderSentence}</li>
  </ol>
  <p class="empty-help-text">Change the settings under plugin settings ${settingsGearButton}, and then save, which will refresh this window.</p>
</div>`
}

/**
 * {@code <dialog id="projectControlDialog">} markup for per-project actions.
 * Layout and class names follow Dashboard's DialogForProjectItems (v2.7.0); CSS is in projectListDialog.css.
 * The title, progress circle, metadata line and latest progress are filled in by showProjectControlDialog() in projectListEvents.js.
 * @returns {string}
 */
export function buildProjectControlDialogHtml(): string {
  /**
   * One dialog action button.
   * @param {string} controlStr - data-control-str, mapped to a handler in projectListEvents.js
   * @param {string} label
   * @param {string} iconClass - FA classes, or '' for none
   * @param {string} description - tooltip
   * @param {string} extraClass
   * @returns {string}
   */
  const btn = (controlStr: string, label: string, iconClass: string, description: string, extraClass: string = ''): string =>
    `<button type="button" class="PCButton${extraClass !== '' ? ` ${extraClass}` : ''}" data-control-str="${controlStr}" title="${description}">${iconClass !== '' ? `<i class="${iconClass}"></i>` : ''}<span class="buttonLabel">${label}</span></button>`

  return `
  <!----------- Dialog to show on Project items ----------->
  <dialog id="projectControlDialog" class="projectControlDialog" aria-labelledby="Actions Dialog"
    aria-describedby="Actions that can be taken on projects">
    <div class="dialogTitle">
      <div id="dialogProjectProgress" class="projectIcon"></div>
      <span class="dialogItemNote"><a id="dialogProjectNote" class="noteTitle dialogProjectNoteLink" href="#"><i id="dialogProjectIcon" class="fa-regular fa-file-lines"></i><span id="dialogProjectTitle">?</span></a></span>
      <div class="dialog-top-right">
        <form><button id="closeButton" class="closeButton" title="Close">
        <i class="fa-solid fa-circle-xmark"></i>
      </button></form></div>
    </div>
    <div id="dialogProjectMetaRow" class="dialogMetaRow projectFolderRow"></div>
    <div class="dialogBody taskDialogBody" id="projectDialogButtons">
      <div class="taskDialogSection">
        <div class="taskDialogLabel">Review</div>
        <div class="taskDialogControls">
          ${btn('start', 'Start', 'fa-solid fa-play', 'Open the project note in the Editor')}
          ${btn('finish', 'Finish Review', 'fa-regular fa-calendar-check', 'Update the @review(...) date on the project to today')}
          <div class="buttonSegment" role="group" aria-label="Skip review">
            ${btn('nr+1w', 'Skip 1w', 'fa-solid fa-forward', 'Add a @nextReview(...) date for 1 week to the project metadata')}
            ${btn('nr+2w', '2w', '', 'Add a @nextReview(...) date for 2 weeks to the project metadata')}
            ${btn('nr+1m', '1m', '', 'Add a @nextReview(...) date for 1 month to the project metadata')}
            ${btn('nr+1q', '1q', '', 'Add a @nextReview(...) date for 1 quarter to the project metadata')}
          </div>
        </div>
      </div>
      <div class="taskDialogSection">
        <div class="taskDialogLabel">Project</div>
        <div class="taskDialogControls">
          ${btn('pause', 'Pause', 'fa-solid fa-circle-pause', 'Mark the project as paused')}
          ${btn('complete', 'Complete', 'fa-solid fa-circle-check', 'Add @completed(...) date to project metadata and remove from review lists', 'primaryAction')}
          ${btn('cancel', 'Cancel', 'fa-solid fa-circle-xmark', 'Add @cancelled(...) date to project metadata and remove from review lists')}
          ${btn('newrevint', 'New Interval', 'fa-solid fa-arrows-left-right', 'Change the @review(...) interval for this project')}
          ${btn('addtask', 'Add Task', 'fa-solid fa-circle-plus', 'Add a task to this project, under a heading of your choice')}
        </div>
      </div>
      <div class="taskDialogSection">
        <div class="taskDialogLabel">Progress</div>
        <div class="taskDialogControls">
          ${btn('progress', 'Add', 'fa-solid fa-comment-lines', 'Add a progress comment to the project')}
          <div id="dialogLatestProgress" class="dialogLatestProgress"><span class="dialogLatestProgressLabel">Latest: </span><span id="dialogLatestProgressText" class="dialogLatestProgressText"></span></div>
        </div>
      </div>
    </div>
  </dialog>
`
}

/**
 * {@code <dialog id="shortcutsDialog">} markup, listing the keyboard shortcuts. Opened by pressing '?'.
 * Keep in step with projectListShortcuts.js, and the README.
 * @returns {string}
 */
export function buildShortcutsDialogHtml(): string {
  const groups = [
    {
      title: 'Projects',
      shortcuts: [
        { keys: ['↓'], description: 'Select next project' },
        { keys: ['↑'], description: 'Select previous project' },
        { keys: ['o'], description: 'Open note of selected project' },
        { keys: ['e'], description: 'Edit selected project' },
        { keys: ['f'], description: 'Finish review of selected project' },
        { keys: ['Esc'], description: 'Clear the selection' },
      ],
    },
    {
      title: 'Header bar',
      shortcuts: [
        { keys: ['r'], description: 'Refresh' },
        { keys: ['v'], description: 'Filter + Order menu' },
        { keys: [','], description: 'Settings' },
        { keys: ['Tab', '⇧Tab'], description: 'Next / previous button' },
        { keys: ['Enter'], description: 'Press the button' },
        { keys: ['?'], description: 'Show this list' },
      ],
    },
  ]
  const groupsHtml = groups.map(({ title, shortcuts }) => {
    const rows = shortcuts.map(({ keys, description }) =>
      `<tr><td>${keys.map((key) => `<kbd>${key}</kbd>`).join('')}</td><td>${description}</td></tr>`)
    return `<table class="shortcutsGroup"><caption>${title}</caption><tbody>${rows.join('')}</tbody></table>`
  })

  return `
  <!----------- Dialog listing keyboard shortcuts ----------->
  <dialog id="shortcutsDialog" class="shortcutsDialog" aria-label="Keyboard shortcuts">
    <div class="dialogTitle">
      <b>Keyboard shortcuts</b>
      <form method="dialog"><button class="closeButton" title="Close" aria-label="Close"><i class="fa-solid fa-circle-xmark"></i></button></form>
    </div>
    <div class="shortcutsGroups">${groupsHtml.join('')}</div>
  </dialog>
`
}
