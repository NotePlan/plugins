// @flow
//----------------------------------------------------------
// Calendar Picker component.
// Used in DialogFor*Items components.
// Last updated 2026-12-21 for v2.8.0.b6 by @Claude
//----------------------------------------------------------
import React, { useState, useEffect } from 'react'
import { DayPicker } from 'react-day-picker'
// Import styles directly into component
import 'react-day-picker/dist/style.css' /* https://react-day-picker.js.org/basics/styling */
import '../css/CalendarPicker.css'
import { logDebug } from '@helpers/dev'

type Props = {
  onSelectDate: (date: Date) => void, // Callback function when date is selected
  numberOfMonths?: number, // Number of months to show in the calendar
  startingSelectedDate?: Date, // Date to start with selected
  positionFunction?: () => void, // Function to call to reposition the dialog because it will be taller when calendar is open
  resetDateToDefault?: boolean,
  shouldStartOpen?: boolean, // Default is false, so the calendar is closed when it is first rendered
  buttonText?: string, // Text shown after the icon in the trigger button
  iconClassName?: string, // Icon classes for the trigger button (callers that space icons themselves can drop the pad-* classes)
  segmentButtons?: React.Node, // Buttons to show before the trigger button, joined with it in one .buttonSegment group. The calendar still opens below the group.
  segmentLabel?: string, // Accessible name for that group
}

const CalendarPicker = ({
  onSelectDate,
  numberOfMonths = 2,
  startingSelectedDate,
  positionFunction,
  resetDateToDefault,
  shouldStartOpen = false,
  buttonText = '',
  iconClassName = 'fa-regular fa-calendar-plus pad-left pad-right',
  segmentButtons,
  segmentLabel,
}: Props): React.Node => {
  const [selectedDate, setSelectedDate] = useState <? Date > (startingSelectedDate)
  const [isOpen, setIsOpen] = useState(shouldStartOpen)

  const handleDateChange = (date: Date) => {
    setSelectedDate(date)
    onSelectDate(date) // Propagate the change up to the parent component
  }

  const callRepositionFunctionAfterOpening = () => (positionFunction ? window.setTimeout(() => positionFunction(), 100) : null)

  const toggleDatePicker = () => {
    if (!isOpen && positionFunction) callRepositionFunctionAfterOpening()
    setIsOpen(!isOpen)
  }

  // Reset selectedDate when resetDateToDefault prop changes
  useEffect(() => {
    if (resetDateToDefault) {
      setSelectedDate(undefined) // clear selection when parent resets picker
    }
  }, [resetDateToDefault])

  //----------------------------------------------------------
  // Render
  //----------------------------------------------------------

  const triggerButton = (
    <button className="PCButton" data-tooltip="Open calendar to pick a specific day" aria-label={buttonText === '' ? 'Pick a day' : undefined} onClick={toggleDatePicker}>
      <i className={iconClassName}></i>
      {buttonText !== '' ? <span className="buttonLabel">{buttonText}</span> : null}
    </button>
  )

  return (
    <>
      {segmentButtons ? (
        <div className="buttonSegment" role="group" aria-label={segmentLabel}>
          {segmentButtons}
          {triggerButton}
        </div>
      ) : (
        triggerButton
      )}
      {isOpen && (
        <div className="dayPicker-container">
          <DayPicker
            selected={selectedDate}
            onSelect={handleDateChange}
            mode="single"
            numberOfMonths={numberOfMonths}
            required
            fixedHeight
            // styles={calendarStyles}
            className="calendarPickerCustom"
          />
        </div>
      )}
    </>
  )
}

export default CalendarPicker
