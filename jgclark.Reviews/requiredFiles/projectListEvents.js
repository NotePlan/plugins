/* eslint-disable no-undef */
/* eslint-disable no-unused-vars */
//--------------------------------------------------------------------------------------
// Scripts for setting up and handling all of the HTML events in Project Lists
// Note: this file is run as a script in the Project List window, _so DO NOT USE TYPE ANNOTATIONS, or IMPORTs_.
// Last updated: 2026-12-31 for v2.4.0.b6 by @jgclark with Claude
//--------------------------------------------------------------------------------------

// Add event handler
addCommandButtonEventListeners()

  /**
   * Rich list project titles use <a class="noteTitle" href="#"> + data-encoded-filename; open via plugin smart split (same bridge type as dialog/review/content).
   * One listener per document lifecycle (HTML refresh may reload this script).
   */
  ; (function registerNoteTitleOpenDelegation() {
    if (typeof window !== 'undefined' && window.__reviewsNoteTitleDelegationAdded) {
      console.log('registerNoteTitleOpenDelegation: already added')
      return
    }
    if (typeof window !== 'undefined') {
      window.__reviewsNoteTitleDelegationAdded = true
    }
    document.addEventListener(
      'click',
      function (event) {
        const noteTitleLink = event.target.closest('a.noteTitle')
        if (!noteTitleLink || !noteTitleLink.dataset.encodedFilename) {
          return
        }
        event.preventDefault()
        onClickProjectListItem({
          itemID: '-',
          type: 'showNoteInEditorFromFilename',
          encodedFilename: noteTitleLink.dataset.encodedFilename,
          encodedContent: '',
        })
      },
      false,
    )
  // console.log('registerNoteTitleOpenDelegation: added')
})()

  /**
   * Rich list next-action rows: open project note in the main Editor and highlight the line (showLineInEditorFromFilename). 
   * Uses same pattern as Dashboard task clicks ('window' open, no split poll).
   * Note: Highlight may occasionally fail if the editor is not ready; note open should still succeed.
   */
  ; (function registerNextActionOpenDelegation() {
    if (typeof window !== 'undefined' && window.__reviewsNextActionDelegationAdded) {
      console.log('registerNextActionOpenDelegation: already added')
      return
    }
    if (typeof window !== 'undefined') {
      window.__reviewsNextActionDelegationAdded = true
    }
    document.addEventListener(
      'click',
      function (event) {
        const nextActionLink = event.target.closest('a.nextActionLink')
        const nextActionRow = nextActionLink ? nextActionLink.closest('.nextActionRow') : event.target.closest('.nextActionRow')
        if (!nextActionRow || !nextActionRow.dataset.encodedContent) {
          return
        }
        event.preventDefault()
        const encodedFilename = nextActionRow.dataset.encodedFilename
          || (nextActionRow.closest('.projectRow') && nextActionRow.closest('.projectRow').dataset.encodedFilename)
        if (!encodedFilename) {
          return
        }
        onClickProjectListItem({
          itemID: '-',
          type: 'showLineInEditorFromFilename',
          encodedFilename: encodedFilename,
          encodedContent: nextActionRow.dataset.encodedContent,
        })
      },
      false,
    )
// console.log('registerNextActionOpenDelegation: added')
  })()

//--------------------------------------------------------------------------------------
// Show Modal Dialog

/**
 * Show the action dialog to use on Project items
 * @param {any} dataObject 
 */
function showProjectControlDialog(dataObject) {
  const openDialog = () => {
    dialog.showModal()
  }

  const closeDialog = () => {
    dialog.close()
  }

  const dialog = document.getElementById("projectControlDialog")

  // Title bar: progress circle, then the note's icon + title (no folder; that is on the line below)
  const thisEncodedFilename = dataObject.encodedFilename // i.e. the "data-encoded-filename" element, with auto camelCase transposition
  const thisFilename = decodeRFC3986URIComponent(dataObject.encodedFilename)
  const thisTitle = decodeRFC3986URIComponent(dataObject.encodedTitle)
  const dialogProgressElem = document.getElementById('dialogProjectProgress')
  if (dialogProgressElem) {
    if (dataObject.isPaused === true) {
      // Paused: the pause icon (as on the list row's progress line) instead of the progress circle
      dialogProgressElem.innerHTML = '<i class="fa-solid fa-circle-pause dialogPausedIcon" title="Paused"></i>'
    } else {
      const percent = (typeof dataObject.percentComplete === 'number') ? dataObject.percentComplete : -1
      dialogProgressElem.innerHTML = makeSmallProgressCircleSVG(percent, dataObject.indicatorColor || 'var(--project-no-percent-color)')
    }
  }
  const dialogProjectIconElem = document.getElementById('dialogProjectIcon')
  if (dialogProjectIconElem) {
    const projectIcon = (dataObject.projectIcon != null && dataObject.projectIcon !== '') ? dataObject.projectIcon : 'file-lines'
    dialogProjectIconElem.className = `fa-regular fa-${projectIcon}`
  }
  const dialogTitleElem = document.getElementById('dialogProjectTitle')
  dialogTitleElem.textContent = (thisTitle == null || thisTitle === '') ? thisFilename : thisTitle

  // One-time: add click handler to note name to open in the Editor
  const dialogItemNoteElem = document.getElementById('dialogProjectNote')
  dialogItemNoteElem.dataset.encodedFilename = thisEncodedFilename
  if (!dialogItemNoteElem._dialogNoteClickHandlerAdded) {
    dialogItemNoteElem._dialogNoteClickHandlerAdded = true
    dialogItemNoteElem.addEventListener('click', function (event) {
      event.preventDefault()
      const encodedFilename = event.currentTarget.dataset.encodedFilename
      if (encodedFilename) {
        onClickProjectListItem({ itemID: '-', type: 'showNoteInEditorFromFilename', encodedFilename: encodedFilename, encodedContent: '' })
      }
    }, false)
  }

  // Line under the title: same folder / interval / review + due chips as the list row (HTML built by the plugin)
  const thisReviewInterval = dataObject.reviewInterval == null ? '' : dataObject.reviewInterval
  const dialogMetaRowElem = document.getElementById('dialogProjectMetaRow')
  const metaRowHTML = dataObject.encodedMetaRow ? decodeRFC3986URIComponent(dataObject.encodedMetaRow) : ''
  dialogMetaRowElem.innerHTML = metaRowHTML
  dialogMetaRowElem.hidden = (metaRowHTML === '')

  // Pause button: 'Unpause' for a paused project, else 'Pause' (both send the same toggle)
  const pauseButton = dialog.querySelector('button[data-control-str="pause"]')
  if (pauseButton) {
    const isPaused = dataObject.isPaused === true
    const pauseLabel = pauseButton.querySelector('.buttonLabel')
    if (pauseLabel) pauseLabel.textContent = isPaused ? 'Unpause' : 'Pause'
    pauseButton.title = isPaused ? 'Unpause the project' : 'Mark the project as paused'
  }

  // Set latest progress summary (encoded for safe passing in onclick)
  const encodedLastProgress = dataObject.encodedLastProgressComment == null ? '' : dataObject.encodedLastProgressComment
  const lastProgressComment = encodedLastProgress ? decodeRFC3986URIComponent(encodedLastProgress) : ''
  document.getElementById('dialogLatestProgressText').textContent = lastProgressComment
  document.getElementById('dialogLatestProgress').hidden = (lastProgressComment === '')

  console.log(`showProjectControlDialog() starting for filename '${thisFilename}', interval '${thisReviewInterval}', title '${thisTitle}'`)

  const possibleControlTypes = [
    { controlStr: 'start', handlingFunction: 'startReview' },
    { controlStr: 'finish', handlingFunction: 'reviewFinished' },
    { controlStr: 'nr+1w', handlingFunction: 'setNextReviewDate' },
    { controlStr: 'nr+2w', handlingFunction: 'setNextReviewDate' },
    { controlStr: 'nr+1m', handlingFunction: 'setNextReviewDate' },
    { controlStr: 'nr+1q', handlingFunction: 'setNextReviewDate' },
    { controlStr: 'newrevint', handlingFunction: 'setNewReviewInterval' },
    { controlStr: 'addtask', handlingFunction: 'quickAddTaskUnderHeading' },
    { controlStr: 'progress', handlingFunction: 'addProgress' },
    { controlStr: 'pause', handlingFunction: 'togglePause' },
    { controlStr: 'complete', handlingFunction: 'completeProject' },
    { controlStr: 'cancel', handlingFunction: 'cancelProject' },
  ]

  let allDialogButtons = document.getElementById("projectDialogButtons").getElementsByTagName("BUTTON")
  // remove previous event handlers
  // V1: simple 'button.removeEventListener('click', function (event) { ...}, false) didn't work for some reason
  // V2 Instead: Workaround suggested by Codeium AI:
  // Clone all the button elements, and then remove them. Requires re-finding all references afterwards.
  let removed = 0
  for (const button of allDialogButtons) {
    const clonedButton = button.cloneNode(true)
    // Replace the original element with the cloned element
    button.parentNode.replaceChild(clonedButton, button)
    removed++
  }
  // console.log(`- removed ${String(removed)} buttons' ELs`)

  // Register click handlers for each button in the dialog with details of this item
  // Using [HTML data attributes](https://developer.mozilla.org/en-US/docs/Learn/HTML/Howto/Use_data_attributes)
  allDialogButtons = document.getElementById("projectDialogButtons").getElementsByTagName("BUTTON")
  let added = 0
  for (const button of allDialogButtons) {
    // Ignore the mainButton(s) (e.g. 'Close')
    if (button.className === 'mainButton') {
      continue
    }
    const thisControlStr = button.dataset.controlStr
    const matchedControl = possibleControlTypes.filter((p) => p.controlStr === thisControlStr)[0]
    const functionToInvoke = matchedControl.handlingFunction == null ? '?' : matchedControl.handlingFunction
    const buttonDisplayString = matchedControl.displayString == null ? '?' : matchedControl.displayString
    // console.log(`- adding button for ${thisControlStr} / ${functionToInvoke}`)

    // add event handler (display comes from the CSS, which lays these out as inline-flex)
    button.addEventListener('click', function (event) {
      event.preventDefault()
      handleButtonClick(functionToInvoke, thisControlStr, thisEncodedFilename, event.metaKey)
    }, false)
    added++
  }
  // console.log(`- ${String(added)} button ELs added`)

  // Add click handler to close dialog when clicking outside (keep ref so we can remove on close)
  const clickOutsideHandler = (event) => {
    const dialogDimensions = dialog.getBoundingClientRect()
    if (
      event.clientX < dialogDimensions.left ||
      event.clientX > dialogDimensions.right ||
      event.clientY < dialogDimensions.top ||
      event.clientY > dialogDimensions.bottom
    ) {
      closeDialog()
    }
  }
  dialog.addEventListener('click', clickOutsideHandler)

  // Remove click-outside listener when dialog closes (avoids accumulating listeners)
  dialog.addEventListener('close', function removeClickOutsideListener() {
    dialog.removeEventListener('click', clickOutsideHandler)
  }, { once: true })

  // Actually show the dialog (clearing any size left from an earlier open first, so the measurement below is its natural size)
  dialog.style.width = ''
  dialog.style.height = ''
  dialog.showModal()
  alignDialogHeaderToControls(dialog)

  // Measure after showModal so we can position with the real size; fall back if the rect is still 0
  const dialogRect = dialog.getBoundingClientRect()
  const approxDialogWidth = (dialogRect && dialogRect.width > 0) ? dialogRect.width : 505
  const approxDialogHeight = (dialogRect && dialogRect.height > 0) ? dialogRect.height : 120
  setPositionForDialog(approxDialogWidth, approxDialogHeight, dialog, event)

  // For clicking on dialog buttons
  function handleButtonClick(functionToInvoke, controlStr, encodedFilename, metaModifier) {
    console.log(`Button clicked on encodedFilename: ${encodedFilename} with controlStr: ${controlStr}, metaModifier: ${metaModifier}`)
    const scrollPos = typeof window.__reviewsGetScrollPos === 'function'
      ? window.__reviewsGetScrollPos()
      : 0
    // console.log(`Sending to backend: onClickProjectListItem(${functionToInvoke}) scrollPos=${String(scrollPos)}`)
    if (typeof window.__reviewsKeepSelectionPosition === 'function') window.__reviewsKeepSelectionPosition(encodedFilename)
    sendMessageToPlugin('onClickProjectListItem', { itemID: '-', type: functionToInvoke, controlStr: controlStr, encodedFilename: encodedFilename, metaModifier: metaModifier, scrollPos: scrollPos })
    // Dismiss dialog
    closeDialog()
  }
}

//--------------------------------------------------------------------------------------
// Utility Functions

/**
 * Line up the dialog's title and metadata rows with the first button below them.
 * The label column is only as wide as its longest label, so CSS can't know where the buttons start.
 * Measures it (the dialog must be open) and sets --controls-start on the dialog for projectListDialog.css.
 * @param {HTMLElement} dialog
 */
function alignDialogHeaderToControls(dialog) {
  const firstControls = dialog.querySelector('.taskDialogControls')
  if (!firstControls) return
  dialog.style.removeProperty('--controls-start')
  const offset = firstControls.getBoundingClientRect().left - dialog.getBoundingClientRect().left - dialog.clientLeft
  if (offset > 0) dialog.style.setProperty('--controls-start', `${Math.round(offset)}px`)
}

/**
 * Small progress circle for the dialog title bar.
 * Plain-JS port of Dashboard's CircularProgressBar, with the settings that SmallCircularProgressIndicator uses.
 * @param {number} percent 0-100, or < 0 when there is no percentage (draws the track only)
 * @param {string} color CSS colour for track and indicator
 * @returns {string} HTML for a 1rem wrapper holding the SVG
 */
function makeSmallProgressCircleSVG(percent, color) {
  const trackWidth = 6 // % of container
  const trackRadius = (100 - trackWidth) / 2
  const indicatorRadius = 25 // % of container
  const indicatorWidth = 50 // % of container
  const dashArray = 2 * Math.PI * indicatorRadius
  const clamped = Math.max(0, Math.min(100, percent))
  const dashOffset = dashArray * ((100 - clamped) / 100)
  const indicator = (percent >= 0)
    ? `<circle class="svg-pi-indicator" cx="50%" cy="50%" fill="transparent" r="${indicatorRadius}%" stroke="${color}" stroke-width="${indicatorWidth}%" stroke-dasharray="${dashArray}" stroke-dashoffset="${dashOffset}" stroke-linecap="butt"></circle>`
    : ''
  return `<div class="svg-pi-wrapper" title="${percent >= 0 ? `${percent}% done` : ''}"><svg class="svg-pi" viewBox="0 0 100 100"><circle class="svg-pi-track" cx="50%" cy="50%" fill="var(--bg-alt-color)" r="${trackRadius}%" stroke-width="${trackWidth}%" stroke="${color}"></circle>${indicator}</svg></div>`
}

// Set place in the HTML window for dialog to appear
function setPositionForDialog(approxDialogWidth, approxDialogHeight, dialog, event) {
  const fudgeFactor = 20 // pixels to take account of scrollbars etc.
  // Clear any size left over from an earlier open
  dialog.style.width = ''
  dialog.style.height = ''
  // Phone width: the CSS media query places and sizes the dialog, so write no inline position
  if (window.innerWidth <= 500) {
    dialog.style.left = ''
    dialog.style.top = ''
    return
  }
  const mousex = event.clientX  // Horizontal
  const mousey = event.clientY  // Vertical

  // Harder than it looks in Safari, as left/top seem to be relative to middle of window, not top-left.
  // And, in Safari, it leaves quite a clear area around edge of window where it will not put the dialog.
  // Note: in the future the draft spec for CSS Anchor Positioning could be helpful for positioning this dialog relative to other things
  // Check if this is going to be outside available window width
  // Note: not sure why window.clientWidth doesn't work, so using innerWidth/innerHeight which then requires a fudge factor for scrollbars
  console.log(`Window dimensions (approx): w${window.innerWidth} x h${window.innerHeight}`)
  console.log(`Mouse at x${mousex}, y${mousey}`)
  console.log(`Dialog dimensions: w${approxDialogWidth} x h${approxDialogHeight} / fudgeFactor ${String(fudgeFactor)}`)
  let x = mousex - Math.round((approxDialogWidth + fudgeFactor) / 3)
  if (x < fudgeFactor) { x = fudgeFactor }
  if ((x + (approxDialogWidth + fudgeFactor)) > window.innerWidth) {
    x = window.innerWidth - (approxDialogWidth + fudgeFactor)
    console.log(`Move left: now x${String(x)}`)
  }
  if (x < fudgeFactor) {
    x = fudgeFactor
    const maxW = Math.round(window.innerWidth * 0.9)
    dialog.style.width = `${String(Math.min(window.innerWidth - fudgeFactor, maxW))}px`
    console.log(`Off left: now x=0; width=${dialog.style.width}`)
  }

  let y = mousey - Math.round((approxDialogHeight + fudgeFactor) / 2)
  if (y < fudgeFactor) { y = fudgeFactor }
  if ((y + (approxDialogHeight + fudgeFactor)) > window.innerHeight) {
    y = window.innerHeight - (approxDialogHeight + fudgeFactor)
    console.log(`Move up: now y${String(y)}`)
  }
  if (y < fudgeFactor) {
    y = fudgeFactor
    dialog.style.height = `${String(window.innerHeight - fudgeFactor)}px`
    console.log(`Off top: now y=0; height=${dialog.style.height}`)
  }

  dialog.style.left = `${String(x)}px`
  dialog.style.top = `${String(y)}px`
  console.log(`-> x${x}, y${y} / w${dialog.style.width} x h${dialog.style.height}`)
}

//--------------------------------------------------------------------------------------
// add various Event Listeners

/**
 * Add event listener added to all todo + checklist icons
 */
function addIconClickEventListeners() {
  // console.log('add Event Listeners to Icons ...')

  // Add event handlers for task icons
  const allTodos = document.getElementsByClassName("sectionItemTodo")
  for (const thisTodo of allTodos) {
    const itemElem = thisTodo.parentElement
    const thisId = itemElem.id
    const thisEncodedFilename = itemElem.dataset.encodedFilename
    const thisEncodedContent = itemElem.dataset.encodedContent
    // console.log('-> (', thisId, 'open', thisEncodedFilename, thisEncodedContent, 'meta?', ')')
    thisTodo.addEventListener('click', function () {
      const metaModifier = event.metaKey
      handleIconClick(thisId, 'open', thisEncodedFilename, thisEncodedContent, metaModifier)
    }, false)
  }
  console.log(`${String(allTodos.length)} sectionItemTodo ELs added (to icons)`)

  // Add event handlers for checklist icons
  const allChecklists = document.getElementsByClassName("sectionItemChecklist")
  for (const thisChecklist of allChecklists) {
    const itemElem = thisChecklist.parentElement
    const thisId = itemElem.id
    const thisEncodedFilename = itemElem.dataset.encodedFilename
    const thisEncodedContent = itemElem.dataset.encodedContent
    // console.log('-> (', thisId, 'checklist', thisEncodedFilename, thisEncodedContent, 'meta?', ')')
    thisChecklist.addEventListener('click', function () {
      const metaModifier = event.metaKey
      handleIconClick(thisId, 'checklist', thisEncodedFilename, thisEncodedContent, metaModifier)
    }, false)
  }
  console.log(`${String(allChecklists.length)} sectionItemChecklist ELs added (to icons)`)
}

/**
 * Add an event listener to all content items (not the icons),
 * except ones with class 'noteTitle', as they get their own onClick definition
 * Uses [HTML data attributes](https://developer.mozilla.org/en-US/docs/Learn/HTML/Howto/Use_data_attributes)
 */
function addContentEventListeners() {
  // console.log('add Event Listeners to Content...')

  // Add click handler to all sectionItemContent items (which already have a basic <a>...</a> wrapper)
  // const allContentItems = document.getElementsByClassName("sectionItemContent")
  const allContentItems = document.getElementsByClassName("content")
  for (const contentItem of allContentItems) {
    // const thisRowElem = contentItem.parentElement
    const thisRowElem = contentItem.parentElement.parentElement
    const thisID = thisRowElem.id
    const thisEncodedContent = thisRowElem.dataset.encodedContent // i.e. the "data-encoded-content" element, with auto camelCase transposition
    const thisEncodedFilename = thisRowElem.dataset.encodedFilename // contentItem.id
    // console.log('- sIC on ' + thisID + ' / ' + thisEncodedFilename + ' / ' + thisEncodedContent)

    // add event handler to each <a> (normally only 1 per item),
    // unless it's a noteTitle, which gets its own click handler.
    const thisLink = contentItem
    // console.log('- A on ' + thisID + ' / ' + thisEncodedFilename + ' / ' + thisEncodedContent + ' / ' + thisLink.className)
    if (!thisLink.className.match('noteTitle')) {
      thisLink.addEventListener('click', function (event) {
        event.preventDefault()
        handleContentClick(event, thisID, thisEncodedFilename, thisEncodedContent)
      }, false)
    }
  }
  console.log(`${String(allContentItems.length)} sectionItem ELs added (to content links)`)
  // handleContentClick is defined at script level below
}

/**
 * Add an event listener to all class="reviewProject" items
 */
function addReviewProjectEventListeners() {
  // console.log('add Event Listeners to reviewProject items...')

  // Add click handler to all 'review' class items (which already have a basic <a>...</a> wrapper)
  // Using [HTML data attributes](https://developer.mozilla.org/en-US/docs/Learn/HTML/Howto/Use_data_attributes)
  const allReviewItems = document.getElementsByClassName("reviewProject")
  for (const reviewItem of allReviewItems) {
    const thisID = reviewItem.parentElement.id
    const thisEncodedFilename = reviewItem.parentElement.dataset.encodedFilename // i.e. the "data-encoded-review" element, with auto camelCase transposition
    // add event handler
    reviewItem.addEventListener('click', function (event) {
      event.preventDefault()
      handleIconClick(thisID, 'review', thisEncodedFilename, '-', event.metaKey)
    }, false)
  }
  // console.log(`${String(allReviewItems.length)} review ELs added`)
}

/**
 * Show a refreshed project list without reloading the page. (A reload makes the web view lose the keyboard focus until it is clicked on.)
 * Called by updateProjectListWindowInPlace() in reviewsList.js.
 * @param {{ bodyHTML: string, pageSignature: string, startTime: string }} data
 * @returns {string} 'ok', or 'reload' if the page needs a full reload instead
 */
function updateProjectListInPlace(data) {
  try {
    const signatureMeta = document.querySelector('meta[name="pageSignature"]')
    if (!signatureMeta || signatureMeta.getAttribute('content') !== data.pageSignature) return 'reload'

    const template = document.createElement('template')
    template.innerHTML = data.bodyHTML
    const newTopbar = template.content.querySelector('.topbar')
    const newList = template.content.querySelector('#project-list-scroll')
    const topbar = document.querySelector('.topbar')
    const list = document.getElementById('project-list-scroll')
    if (!newTopbar || !newList || !topbar || !list) return 'reload'

    // If a top bar button has the focus, find it again afterwards
    const focused = topbar.contains(document.activeElement) ? document.activeElement : null
    const focusedSelector = !focused ? '' : focused.dataset.command ? `.topbar [data-command="${focused.dataset.command}"]` : focused.id ? `#${focused.id}` : ''

    topbar.replaceWith(newTopbar)
    list.replaceChildren(...newList.childNodes) // keeps the scroll position
    const banner = document.getElementById('projectListStatusBanner')
    if (banner) banner.remove()
    const startTimeMeta = document.querySelector('meta[name="startTime"]')
    if (startTimeMeta) startTimeMeta.setAttribute('content', data.startTime)

    addCommandButtonEventListeners(newTopbar)
    addCommandButtonEventListeners(list)
    window.__reviewsInitDisplayFilters()
    window.__reviewsInitTagToggles()
    window.__reviewsRestoreSelection()
    const toFocus = focusedSelector ? document.querySelector(focusedSelector) : null
    if (toFocus) toFocus.focus()
    return 'ok'
  } catch (error) {
    console.error(`updateProjectListInPlace: ${error.message}`)
    return 'reload'
  }
}

/**
 * Add an event listener to all class="PCButton" items
 * @param {Document | HTMLElement} parent to look in
 */
function addCommandButtonEventListeners(parent = document) {
  // Register click handlers for each 'PCButton' on the window with URL to call
  const allPCButtons = parent.getElementsByClassName("PCButton")
  let added = 0
  for (const button of allPCButtons) {
    // Skip Display filters button (opens dropdown, no plugin command)
    if (button.id === 'displayFiltersButton') continue
    // add event handler and make visible
    // console.log(`- displaying button for PCB function ${button.dataset.command}`)
    button.addEventListener('click', function (event) {
      event.preventDefault()
      // Refresh: spin the icon in this turn, then regenerate (same path as auto-refresh).
      if (button.dataset.command === 'project lists') {
        if (typeof requestProjectListRefresh === 'function') {
          requestProjectListRefresh()
        } else {
          const scrollPos = typeof window.__reviewsGetScrollPos === 'function'
            ? window.__reviewsGetScrollPos()
            : 0
          sendMessageToPlugin('refresh', { scrollPos: scrollPos })
        }
        return
      }

      // console.log(`Attempting to send plugin command '${button.dataset.command}' ...`)
      const scrollPos = typeof window.__reviewsGetScrollPos === 'function'
        ? window.__reviewsGetScrollPos()
        : 0
      const theseCommandArgs = (button.dataset.commandArgs).split(',')
      sendMessageToPlugin('runPluginCommand', { pluginID: button.dataset.pluginId, commandName: button.dataset.command, commandArgs: theseCommandArgs, scrollPos: scrollPos })
    }, false)
    added++
  }
  // console.log(`- ${String(added)} PCButton ELs added`)
}

//--------------------------------------------------------------------------------------
// Click Handlers

/**
 * Handle clicking on item icons
 */
function handleIconClick(id, itemType, encodedfilename, encodedcontent, metaModifier) {
  console.log(`handleIconClick( ${id} / ${itemType} / ${encodedfilename}/ {${encodedcontent}} / ${String(metaModifier)} )`)
  const encodedFilename = encodedfilename
  const encodedContent = encodedcontent

  switch (itemType) {
    case 'open': {
      onClickProjectListItem({ itemID: id, type: (metaModifier) ? 'cancelTask' : 'completeTask', encodedFilename: encodedFilename, encodedContent: encodedContent })
      break
    }
    case 'checklist': {
      onClickProjectListItem({ itemID: id, type: (metaModifier) ? 'cancelChecklist' : 'completeChecklist', encodedFilename: encodedFilename, encodedContent: encodedContent })
      break
    }
    case 'review': {
      onClickProjectListItem({ itemID: id, type: 'showNoteInEditorFromFilename', encodedFilename: encodedFilename, encodedContent: '' })
      break
    }
    default: {
      console.error(`- unknown itemType: ${itemType}`)
      break
    }
  }
}

/**
 * Handle clicking on main 'paragraph content'. Used by addContentEventListeners() when content links are clicked.
 * @param {Event} event - DOM click event
 * @param {string} id - item ID
 * @param {string} encodedfilename - RFC3986-encoded filename
 * @param {string} encodedcontent - RFC3986-encoded content
 */
function handleContentClick(event, id, encodedfilename, encodedcontent) {
  console.log(`handleContentClick( ${id} / ${encodedfilename} / ${encodedcontent} ) for event currentTarget: ${event.currentTarget}`)
  const encodedFilename = encodedfilename
  const encodedContent = encodedcontent
  onClickProjectListItem({ itemID: id, type: 'showNoteInEditorFromFilename', encodedFilename: encodedFilename, encodedContent: '' })
}
