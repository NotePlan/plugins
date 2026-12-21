// @flow
//--------------------------------------------------------------------------
// Dashboard React dialog for Apple Reminder items (Interactive Processing + actions).
// Edit title/notes/time, reschedule, complete / convert to today / delete / open in Reminders.
// Last updated 2026-12-21 for v2.8.0.b6 by @Claude
//--------------------------------------------------------------------------

import React, { useRef, useLayoutEffect, useState, useCallback } from 'react'
import type { MessageDataObject, TSectionCode, TSectionCodeOrLogical } from '../../types'
import { useAppContext } from './AppContext.jsx'
import CalendarPicker from './CalendarPicker.jsx'
import { resolveSectionCodesToRefresh } from './dialogRefreshHelpers.js'
import { playDialogEnterAnimation, playDialogExitAnimation } from './dialogTransitions.js'
import { canOpenAddDialog, requestOpenAddDialog } from './Header/openAddDialog'
import { buildReactSettingsAfterIPAdvance, buildReactSettingsForIPBackNavigate, canNavigateBackInIP } from './interactiveProcessingHelpers.js'
import { DASHBOARD_BUSY_TOAST, daysFromToday, getDueStatus, getTopAfterDialogGrows, releaseNarrowDialogPosition } from './taskDialogHelpers.js'
import { labelledTooltip } from './tooltipHelpers.js'
import { getAppleRemindersOpenURL } from '@helpers/NPReminders'
import { getDateObjFromDateString, getTodaysDateHyphenated, hyphenatedDateString } from '@helpers/dateTime'
import { logDebug, logWarn } from '@helpers/dev'
import EditableInput from '@helpers/react/EditableInput.jsx'
import { extractModifierKeys } from '@helpers/react/reactMouseKeyboard.js'
import '../css/animation.css'

//----------------------------------------------------------------------

type Props = {
  onClose: (xWasClicked: boolean) => void,
  details: MessageDataObject,
  positionDialog: (dialogRef: { current: ?HTMLElement }) => void,
  setHiddenForAdd?: (hidden: boolean) => void, // hide this dialog (kept mounted) while Add item's Add dialog is open
}

type DialogButtonProps = {
  label: string,
  controlStr: string,
  handlingFunction: string,
  description?: string,
  icons?: Array<{ className: string, position: 'left' | 'right' }>,
  sectionCodesToRefresh?: Array<TSectionCodeOrLogical>,
}

type EditableInputHandle = { getValue: () => string }

/** The reminder's editable fields, as last saved (or as loaded) */
type TReminderFields = { title: string, notes: string, time: string }

/**
 * Reminder actions dialog used by Interactive Processing and by the row edit icon (non-IP).
 * Does not use validateAndFlattenMessageObject (that helper requires a note filename / para).
 * @param {Props} props
 * @returns {?React.Node}
 */
const DialogForReminderItems = ({ details: detailsMessageObject, onClose, positionDialog, setHiddenForAdd }: Props): React.Node => {
  //----------------------------------------------------------------------
  // Refs & state (before any early return - Rules of Hooks)
  //----------------------------------------------------------------------
  const dialogRef: React$RefObject<?HTMLElement> = useRef<?HTMLElement>(null)
  const inputRef: React$RefObject<?EditableInputHandle> = useRef<?EditableInputHandle>(null)
  const notesInputRef: React$RefObject<?EditableInputHandle> = useRef<?EditableInputHandle>(null)
  const timeInputRef: React$RefObject<?HTMLInputElement> = useRef<?HTMLInputElement>(null)
  const prevIPIndexRef: { current: ?number } = useRef(null)
  const exitAnimationRef: { current: any } = useRef(null)
  const [animationClass, setAnimationClass] = useState('')
  const [resetCalendar, setResetCalendar] = useState(false)
  const [titleChanged, setTitleChanged] = useState(false)
  const [notesChanged, setNotesChanged] = useState(false)
  const [timeChanged, setTimeChanged] = useState(false)
  const [editorKey, setEditorKey] = useState(0) // bumped to remount the inputs (Revert)
  // What Update last saved, so the dialog shows and compares against it (the item in dialogData still has the old values)
  const [savedFields, setSavedFields] = useState<?TReminderFields>(null)

  const { sendActionToPlugin, dispatch, reactSettings, setReactSettings, dashboardSettings, pluginData } = useAppContext()
  const { interactiveProcessing } = reactSettings ?? {}
  const { currentIPIndex, totalTasks } = interactiveProcessing || {}
  const { enableInteractiveProcessing, enableInteractiveProcessingTransitions } = dashboardSettings || {}
  const showAnimations = Boolean(interactiveProcessing && enableInteractiveProcessing && enableInteractiveProcessingTransitions)

  const item = detailsMessageObject?.item
  const reminder = item?.reminder
  const reminderId = reminder?.id ?? ''
  // Prefer TSectionCode | '' (not | string) so unshift into Array<TSectionCode> type-checks after the truthiness guard.
  const sectionCode: TSectionCode | '' = item?.sectionCode || detailsMessageObject.sectionCodes?.[0] || ''
  const canOpenInReminders = Boolean(pluginData?.appleAppCallbacksAvailable && reminder?.id)
  const isDesktop = pluginData?.platform === 'macOS'
  const isTouchDevice = pluginData?.platform === 'iOS' || pluginData?.platform === 'iPadOS'
  const monthsToShow = 2 // fits on phones too, with the smaller cells set in DashboardDialog.css
  const shouldStartCalendarOpen = Boolean(detailsMessageObject.modifierKey)
  const startingSelectedDate = reminder?.date ? getDateObjFromDateString(reminder.date) : new Date()

  const baseline: TReminderFields = savedFields ?? { title: reminder?.title || '', notes: reminder?.notes || '', time: reminder?.time || '' }
  const hasChanges = titleChanged || notesChanged || timeChanged

  //----------------------------------------------------------------------
  // Effects
  //----------------------------------------------------------------------

  useLayoutEffect(() => {
    positionDialog(dialogRef)
  }, [positionDialog])

  useLayoutEffect(() => {
    if (showAnimations) {
      setAnimationClass('zoom-in')
    }
    return () => {
      if (showAnimations) {
        setAnimationClass('zoom-out')
      }
    }
  }, [showAnimations])

  // A different reminder (the next IP item): forget the last one's saved values and edits
  useLayoutEffect(() => {
    setSavedFields(null)
    setTitleChanged(false)
    setNotesChanged(false)
    setTimeChanged(false)
  }, [reminderId])

  // Moving to another IP item keeps this dialog mounted, so the zoom above only plays on first open.
  // Slide the new item in, as the task dialog does (from the right going forward, from the left going back).
  useLayoutEffect(() => {
    const prevIndex = prevIPIndexRef.current
    prevIPIndexRef.current = typeof currentIPIndex === 'number' ? currentIPIndex : null
    const dialog = dialogRef.current
    if (!dialog) return
    if (exitAnimationRef.current) {
      exitAnimationRef.current.cancel()
      exitAnimationRef.current = null
    }
    if (!showAnimations || typeof prevIndex !== 'number' || typeof currentIPIndex !== 'number' || prevIndex === currentIPIndex) return
    playDialogEnterAnimation(dialog, currentIPIndex > prevIndex)
  }, [currentIPIndex])

  //----------------------------------------------------------------------
  // Edits
  //----------------------------------------------------------------------

  const getEditedFields = (): TReminderFields => ({
    title: inputRef?.current?.getValue() || baseline.title,
    notes: notesInputRef?.current?.getValue() ?? baseline.notes,
    time: timeInputRef?.current?.value ?? baseline.time,
  })

  /** The reminder as the plugin should see it: with anything Update already saved */
  const getItemForAction = () => ({
    ...item,
    sectionCode: item?.sectionCode || sectionCode,
    reminder: savedFields && reminder ? { ...reminder, title: savedFields.title, notes: savedFields.notes, time: savedFields.time || undefined } : reminder,
  })

  /**
   * Unsaved edits to send along with an action (only the fields that changed).
   * Omit updatedContent when the title is unchanged. An empty string is applied as the new title
   * and fails with "Reminder text cannot be empty" (notes-only and time-only Updates).
   */
  const getPendingEdits = (): {| updatedContent?: string, updatedNotes?: string, updatedTime?: string |} => {
    const edited = getEditedFields()
    const payload: {| updatedContent?: string, updatedNotes?: string, updatedTime?: string |} = {}
    if (edited.title !== baseline.title) payload.updatedContent = edited.title
    if (edited.notes !== baseline.notes) payload.updatedNotes = edited.notes
    if (edited.time !== baseline.time) payload.updatedTime = edited.time
    return payload
  }

  const clearChangeFlags = () => {
    setTitleChanged(false)
    setNotesChanged(false)
    setTimeChanged(false)
  }

  //----------------------------------------------------------------------
  // IP navigation & closing
  //----------------------------------------------------------------------

  const handleIPItemProcessed = useCallback(
    (skippedItem?: boolean = false, skipForward?: boolean = true) => {
      logDebug('DialogForReminderItems', `handleIPItemProcessed skipped=${String(skippedItem)} skipForward=${String(skipForward)}`)
      clearChangeFlags()
      setReactSettings((prevSettings) =>
        buildReactSettingsAfterIPAdvance(prevSettings, {
          skippedItem,
          skipForward,
          markTaskChildren: false,
        }),
      )
    },
    [setReactSettings],
  )

  const closeDialog = useCallback(
    (forceClose: boolean = false) => {
      logDebug(`DialogForReminderItems`, `closeDialog(forceClose=${String(forceClose)})`)
      if (reactSettings?.interactiveProcessing) {
        if (forceClose) {
          setReactSettings((prevSettings) => ({
            ...prevSettings,
            interactiveProcessing: null,
            dialogData: {
              ...prevSettings.dialogData,
              isOpen: false,
              isTask: true,
            },
          }))
        } else {
          handleIPItemProcessed(false)
        }
        return
      }
      if (showAnimations) {
        setAnimationClass('zoom-out')
      }
      setTimeout(
        () => {
          setReactSettings((prevSettings) => ({
            ...prevSettings,
            dialogData: {
              ...prevSettings.dialogData,
              isOpen: false,
              isTask: true,
            },
          }))
          onClose(forceClose)
        },
        showAnimations ? 300 : 0,
      )
    },
    [handleIPItemProcessed, onClose, reactSettings?.interactiveProcessing, setReactSettings, showAnimations],
  )

  const handleSkipClick = (skipForward: boolean) => {
    if (!reactSettings?.interactiveProcessing) return
    handleIPItemProcessed(true, skipForward)
  }

  const handleBackNavigateClick = () => {
    if (!reactSettings?.interactiveProcessing) return
    logDebug('DialogForReminderItems', 'handleBackNavigateClick')
    setReactSettings((prevSettings) => buildReactSettingsForIPBackNavigate(prevSettings))
  }

  //----------------------------------------------------------------------
  // Actions
  //----------------------------------------------------------------------

  const handleButtonClick = (event: MouseEvent, controlStr: string, handlingFunction: string, sectionCodesToRefresh: Array<TSectionCodeOrLogical> = []) => {
    const { metaKey } = extractModifierKeys(event)
    logDebug('DialogForReminderItems/handleButtonClick', `controlStr=${controlStr} handlingFunction=${handlingFunction}`)

    if (!item || !reminder) {
      logWarn('DialogForReminderItems', 'Button click with no reminder item')
      return
    }

    // Resolve ITEM_ORIG_SECTION -> sectionCode; no longer auto-prepend source section
    const sectionCodesToSend = resolveSectionCodesToRefresh(sectionCodesToRefresh, sectionCode)
    const itemForAction = getItemForAction()

    if (handlingFunction === 'openURL') {
      if (!reminder.id) {
        logWarn('DialogForReminderItems', 'openURL requested but reminder.id missing')
        return
      }
      const url = getAppleRemindersOpenURL(reminder.id)
      sendActionToPlugin('openURL', { ...detailsMessageObject, actionType: 'openURL', controlStr, url, item: itemForAction }, 'Dialog open reminder in Reminders app', true)
      return
    }

    const pendingEdits = getPendingEdits()
    const hasPendingEdits = pendingEdits.updatedContent !== undefined || pendingEdits.updatedNotes !== undefined || pendingEdits.updatedTime !== undefined
    if (handlingFunction === 'updateReminderContent' && !hasPendingEdits) {
      logDebug('DialogForReminderItems/handleButtonClick', `skipping no-op updateReminderContent`)
      clearChangeFlags()
      return
    }

    const sent = sendActionToPlugin(
      handlingFunction,
      {
        ...detailsMessageObject,
        actionType: handlingFunction,
        controlStr,
        item: itemForAction,
        sectionCodes: sectionCodesToSend,
        ...pendingEdits,
      },
      `Dialog requesting ${handlingFunction}`,
      true,
    )
    // A refused send must not close the dialog or move Interactive Processing on: that action never ran (#805)
    if (!sent) {
      dispatch('SHOW_TOAST', DASHBOARD_BUSY_TOAST)
      return
    }
    clearChangeFlags()

    if (!reactSettings?.interactiveProcessing) {
      setAnimationClass('zoom-out')
    }
    if (!metaKey) {
      setTimeout(() => {
        closeDialog(false)
      }, 300)
    } else {
      closeDialog(false)
    }
  }

  /** Update: save the text, notes and time, and keep the dialog open to do something else with the reminder */
  const handleSaveAndStay = () => {
    if (!item || !reminder) return
    const pendingEdits = getPendingEdits()
    const edited = getEditedFields()
    const sent = sendActionToPlugin(
      'updateReminderContent',
      {
        ...detailsMessageObject,
        actionType: 'updateReminderContent',
        controlStr: 'updateReminderContent',
        item: getItemForAction(),
        sectionCodes: resolveSectionCodesToRefresh(['ITEM_ORIG_SECTION'], sectionCode),
        ...pendingEdits,
      },
      'Dialog saving reminder edits (staying open)',
      true,
    )
    if (!sent) {
      dispatch('SHOW_TOAST', DASHBOARD_BUSY_TOAST)
      return
    }
    setSavedFields(edited)
    clearChangeFlags()
    // Dismiss the on-screen keyboard, so the rest of the dialog is visible again
    const active: any = document.activeElement
    if (isTouchDevice && active?.blur) active.blur()
  }

  /** Return: save and close (or go on to the next item in Interactive Processing) */
  const handleEnterPress = () => {
    handleButtonClick(({}: any), 'updateReminderContent', 'updateReminderContent', ['ITEM_ORIG_SECTION'])
  }

  const handleRevert = () => {
    clearChangeFlags()
    setEditorKey((k) => k + 1)
  }

  const handleDateSelect = (date: Date) => {
    if (!date) return
    const isoDateStr = hyphenatedDateString(date)
    handleButtonClick(({}: any), isoDateStr, 'rescheduleReminder', ['ITEM_ORIG_SECTION'])
    setResetCalendar(true)
    setTimeout(() => setResetCalendar(false), 0)
  }

  /**
   * Add item: show the header's Add dialog (task, checklist, or reminder) in place of this one,
   * then bring this dialog back on the same reminder when it is submitted or cancelled.
   */
  const openAddDialogForAddItem = () => {
    if (!setHiddenForAdd || !canOpenAddDialog()) {
      logWarn('DialogForReminderItems', 'Add item clicked but the Add dialog is not available')
      return
    }
    const active: any = document.activeElement
    if (isTouchDevice && active?.blur) active.blur()
    const dialog = dialogRef.current
    const rect = dialog?.getBoundingClientRect()

    // Bring this dialog back where it was, sliding in from the left (the way it went out)
    const comeBack = (added: boolean) => {
      logDebug('DialogForReminderItems', `Add dialog closed (added=${String(added)}); showing this dialog again`)
      setHiddenForAdd(false)
      requestAnimationFrame(() => {
        if (exitAnimationRef.current) {
          exitAnimationRef.current.cancel()
          exitAnimationRef.current = null
        }
        const shown = dialogRef.current
        if (shown) playDialogEnterAnimation(shown, false)
      })
    }

    let handedOver = false
    const handOver = () => {
      if (handedOver) return
      handedOver = true
      const opened = requestOpenAddDialog({
        itemKind: 'reminder',
        // Same top and left edge as this dialog, so it reads as one dialog changing
        anchor: rect ? { top: rect.top, left: rect.left } : undefined,
        onDone: comeBack,
      })
      if (opened) {
        setHiddenForAdd(true)
      } else if (exitAnimationRef.current) {
        exitAnimationRef.current.cancel()
        exitAnimationRef.current = null
      }
    }

    // Slide this dialog out to the left, then the Add dialog slides in from the right in its place
    const exit = dialog ? playDialogExitAnimation(dialog) : null
    if (exit) {
      exitAnimationRef.current = exit
      exit.onfinish = handOver
      setTimeout(handOver, 400) // in case onfinish never fires
    } else {
      handOver()
    }
  }

  /** When the calendar opens the dialog grows downward: keep its top where it is unless it would run off the bottom */
  const repositionCalendarForPicker = (): void => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (releaseNarrowDialogPosition(dialog)) return
    const rect = dialog.getBoundingClientRect()
    const headerHeight = parseInt(getComputedStyle((document.documentElement: any)).getPropertyValue('--noteplan-header-height') || '0', 10)
    const newTop = getTopAfterDialogGrows(rect.top, rect.height, window.visualViewport?.height ?? window.innerHeight, 40 + headerHeight, 12)
    if (newTop !== rect.top) dialog.style.top = `${newTop}px`
  }

  //----------------------------------------------------------------------
  // Validate after hooks
  //----------------------------------------------------------------------

  if (!item || item.itemType !== 'reminder' || !reminder) {
    logWarn('DialogForReminderItems', 'No reminder item to render; bailing.')
    return null
  }

  // Day-scale reschedule only (week/month/quarter shortcuts omitted for reminders)
  // ITEM_ORIG_SECTION resolves at click time to the open item's sectionCode (source section to refresh).
  const dayButtons: Array<DialogButtonProps> = [
    { label: 'today', controlStr: 't', sectionCodesToRefresh: ['ITEM_ORIG_SECTION', 'DT', 'TB'], handlingFunction: 'rescheduleReminder', description: 'Re-schedule to today' },
    { label: '+1d', controlStr: '+1d', sectionCodesToRefresh: ['ITEM_ORIG_SECTION', 'DO'], handlingFunction: 'rescheduleReminder', description: 'Re-schedule to tomorrow' },
    { label: '+1b', controlStr: '+1b', sectionCodesToRefresh: ['ITEM_ORIG_SECTION', 'DO'], handlingFunction: 'rescheduleReminder', description: 'Re-schedule to next business day' },
    { label: '+2d', controlStr: '+2d', sectionCodesToRefresh: ['ITEM_ORIG_SECTION'], handlingFunction: 'rescheduleReminder', description: 'Re-schedule to 2 days later' },
    { label: '+3d', controlStr: '+3d', sectionCodesToRefresh: ['ITEM_ORIG_SECTION'], handlingFunction: 'rescheduleReminder', description: 'Re-schedule to 3 days later' },
  ]
  if (sectionCode === 'DT') {
    dayButtons.splice(0, 1) // remove 'today' when already in Today
  }
  // Outcomes finish with the reminder; edits change it but keep it
  const outcomeButtons: Array<DialogButtonProps> = [
    {
      label: 'Complete',
      controlStr: 'completereminder',
      description: 'Complete reminder',
      handlingFunction: 'completeReminder',
      icons: [{ className: 'fa-regular fa-circle-check', position: 'left' }],
      sectionCodesToRefresh: ['ITEM_ORIG_SECTION'],
    },
    {
      label: 'To task',
      controlStr: 'converttotoday',
      description: "Convert to a task in today's note (and delete the reminder)",
      handlingFunction: 'convertReminderToTask',
      icons: [{ className: 'fa-regular fa-circle', position: 'left' }],
      sectionCodesToRefresh: ['ITEM_ORIG_SECTION', 'DT', 'TB'],
    },
    {
      label: 'Delete',
      controlStr: 'deletereminder',
      description: 'Delete reminder',
      handlingFunction: 'deleteReminder',
      icons: [{ className: 'fa-regular fa-trash-can', position: 'left' }],
      sectionCodesToRefresh: ['ITEM_ORIG_SECTION'],
    },
  ]
  const editButtons: Array<DialogButtonProps> = []
  if (canOpenInReminders) {
    editButtons.push({
      label: 'Open in Reminders',
      controlStr: 'openreminder',
      description: 'Open in Apple Reminders',
      handlingFunction: 'openURL',
      icons: [{ className: 'fa-regular fa-arrow-up-right-from-square', position: 'left' }],
      sectionCodesToRefresh: [],
    })
  }

  // Footer status: when it's due, or how overdue
  const todayISO = getTodaysDateHyphenated()
  const daysToDue = reminder.date ? daysFromToday(reminder.date, todayISO) : null
  const dueStatus = daysToDue != null ? getDueStatus(null, '', null, todayISO, undefined, daysToDue) : { text: 'No due date', isUrgent: false }

  const showBackNavigate = canNavigateBackInIP(currentIPIndex)
  const ipPosition = typeof currentIPIndex === 'number' ? currentIPIndex + 1 : 0 // 1-based position of this item in IP
  const showIPStatus = Boolean(interactiveProcessing) && ipPosition > 0
  const ipProgressPercent = showIPStatus && totalTasks ? Math.min(100, Math.round((ipPosition / totalTasks) * 1000) / 10) : 0

  logDebug('DialogForReminderItems', `Rendering reminder "${reminder.title || ''}" section=${String(sectionCode)}`)

  // Render one action button from its config (icons left/right of the label)
  const renderActionButton = (button: DialogButtonProps, extraClassName: string = ''): React.Node => (
    <button
      key={button.controlStr}
      className={`PCButton ${extraClassName}`}
      data-tooltip={button.description}
      aria-label={button.label === '' ? button.description : undefined}
      onClick={(e) => handleButtonClick(e, button.controlStr, button.handlingFunction, button.sectionCodesToRefresh ?? [])}
    >
      {button.icons
        ?.filter((icon) => icon.position === 'left')
        .map((icon) => (
          <i key={icon.className} className={icon.className}></i>
        ))}
      {button.label !== '' ? <span className="buttonLabel">{button.label}</span> : null}
      {button.icons
        ?.filter((icon) => icon.position === 'right')
        .map((icon) => (
          <i key={icon.className} className={icon.className}></i>
        ))}
    </button>
  )

  const inputsKey = `${reminderId}-${editorKey}`

  return (
    // CSS: shares the task dialog's .taskControlDialog styles; reminder-only bits are under .reminderControlDialog in DashboardDialog.css
    <dialog className={`itemControlDialog taskControlDialog reminderControlDialog ${animationClass}`} aria-labelledby="Reminder Actions Dialog" ref={dialogRef}>
      <div className="dialogTitle">
        <div className="preText">List:</div>
        <div className="dialogItemNote reminderDialogFromLabel">
          <i className="fa-regular fa-bell reminderDialogBellIcon" style={reminder.color ? { color: reminder.color } : undefined} />
          <span>{reminder.listname || 'Apple Reminders'}</span>
        </div>
        <div className="dialog-top-right">
          {showIPStatus && (
            <span className="interactive-processing-status">
              {showBackNavigate && (
                <button className="skip-button" onClick={handleBackNavigateClick} {...labelledTooltip('Go back to previous item')}>
                  <i className="fa-solid fa-backward"></i>
                </button>
              )}
              <span className="ipCount">
                <b>{ipPosition}</b> of {totalTasks}
              </span>
              <button className="skip-button" onClick={() => handleSkipClick(true)} {...labelledTooltip('Skip this item')}>
                <i className="fa-solid fa-forward"></i>
              </button>
            </span>
          )}
          <button className="closeButton" onClick={() => closeDialog(true)} {...labelledTooltip('Close')}>
            <i className="fa-solid fa-circle-xmark"></i>
          </button>
        </div>
      </div>
      {showIPStatus ? (
        <div className="ipProgress" role="progressbar" aria-valuemin={0} aria-valuemax={totalTasks} aria-valuenow={ipPosition}>
          <span style={{ width: `${ipProgressPercent}%` }}></span>
        </div>
      ) : null}

      <div className="dialogBody taskDialogBody">
        {/* Title, notes and time in one editor box, with status + Update in its footer ---------------- */}
        <div className={`taskEditor ${hasChanges ? 'isDirty' : ''}`}>
          <div className="taskEditorText">
            {/* $FlowFixMe[incompatible-type] */}
            <EditableInput
              key={`title-${inputsKey}`}
              ref={inputRef}
              initialValue={baseline.title}
              className="fullTextInput dialogItemContent"
              useTextArea={true}
              onEnterPress={handleEnterPress}
              onChange={(value: string) => setTitleChanged(value !== baseline.title)}
              // Not on iOS, where focusing brings up the keyboard and hides most of the dialog
              autofocusMe={!isTouchDevice}
            />
          </div>
          <div className="reminderNotesText">
            {/* $FlowFixMe[incompatible-type] */}
            <EditableInput
              key={`notes-${inputsKey}`}
              ref={notesInputRef}
              initialValue={baseline.notes}
              placeholder="Notes"
              className="fullTextInput dialogItemContent reminderNotesInput"
              useTextArea={true}
              onEnterPress={handleEnterPress}
              onChange={(value: string) => setNotesChanged(value !== baseline.notes)}
              autofocusMe={false}
            />
          </div>
          <div className="taskEditorFooter">
            <label className="reminderTimeField" data-tooltip="Due time (optional)">
              <i className="fa-regular fa-clock"></i>
              <input
                key={`time-${inputsKey}`}
                ref={timeInputRef}
                className="reminderTimeInput"
                defaultValue={baseline.time}
                placeholder="HH:MM"
                aria-label="Due time"
                onChange={(e) => setTimeChanged(e.currentTarget.value !== baseline.time)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleEnterPress()
                }}
              />
            </label>
            <span className={`taskEditorStatus ${dueStatus?.isUrgent ? 'isUrgent' : ''}`}>{dueStatus?.text ?? ''}</span>
            {/* Revert / Update (and the Return hint) only appear once something has been changed */}
            {hasChanges ? (
              <>
                <span className="taskEditorHint">
                  {isDesktop ? (
                    <>
                      <kbd>↩</kbd> save &amp; {interactiveProcessing ? 'next' : 'close'}
                    </>
                  ) : null}
                </span>
                <button className="PCButton taskRevertButton" data-tooltip="Discard your edits" onPointerDown={(e) => e.preventDefault()} onClick={handleRevert}>
                  Revert
                </button>
                <button
                  className="updateItemContentButton PCButton"
                  data-tooltip="Save the text, notes and time, and keep this dialog open to make other changes"
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={handleSaveAndStay}
                >
                  Update
                </button>
              </>
            ) : (
              <span className="taskEditorHint"></span>
            )}
          </div>
        </div>

        {/* Reschedule ---------------- */}
        <div className="taskDialogSection">
          <div className="taskDialogLabel">Schedule</div>
          <div id="reminderControlDialogMoveControls" className="taskDialogControls taskRescheduleControls">
            <div className="buttonSegment daySegment">
              {dayButtons.map((button) => (
                <button
                  key={button.controlStr}
                  className="PCButton"
                  data-tooltip={button.description ?? ''}
                  onClick={(e) => handleButtonClick(e, button.controlStr, button.handlingFunction, button.sectionCodesToRefresh ?? [])}
                >
                  <span className="buttonLabel">{button.label}</span>
                </button>
              ))}
            </div>
            <CalendarPicker
              onSelectDate={handleDateSelect}
              positionFunction={repositionCalendarForPicker}
              numberOfMonths={monthsToShow}
              resetDateToDefault={resetCalendar}
              startingSelectedDate={startingSelectedDate || new Date()}
              shouldStartOpen={shouldStartCalendarOpen}
              iconClassName="fa-regular fa-calendar-plus"
              buttonText="Pick date"
            />
            {reminder.date ?
            <button
              key="unsched"
              className="PCButton"
              data-tooltip="Remove the due date from this reminder"
              onClick={(e) => handleButtonClick(e, 'unsched', 'rescheduleReminder', ['ITEM_ORIG_SECTION', 'REM'])}>
              <span className="buttonLabel">Unschedule</span>
            </button>
            : null}
          </div>
        </div>

        {/* Actions: outcomes, then edits ---------------- */}
        <div className="taskDialogSection">
          <div className="taskDialogLabel">Actions</div>
          <div id="reminderControlDialogActions" className="taskDialogControls taskActionControls">
            <div className="taskOutcomeButtons">
              {outcomeButtons.map((button) => renderActionButton(button, button.controlStr === 'completereminder' ? 'primaryAction' : ''))}
            </div>
            {editButtons.length > 0 ? <div className="taskEditButtons">{editButtons.map((button) => renderActionButton(button))}</div> : null}
          </div>
        </div>

        {/* Add: the header's Add dialog, on its own row ---------------- */}
        <div className="taskDialogSection">
          <div className="taskDialogLabel">Add</div>
          <div className="taskDialogControls">
            <button className="PCButton" data-tooltip="Add task, checklist, or reminder" onClick={openAddDialogForAddItem}>
              <i className="fa-solid fa-circle-plus"></i>
              <span className="buttonLabel">Add item</span>
            </button>
          </div>
        </div>
      </div>
    </dialog>
  )
}

export default DialogForReminderItems
