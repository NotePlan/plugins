// @flow
//-------------------------------------------------------------------------------
// Date functions that rely on NotePlan functions/types
// @jgclark except where shown
//-------------------------------------------------------------------------------

import { endOfWeek as dfEndOfWeek, format, startOfWeek as dfStartOfWeek, type Locale } from 'date-fns'
import moment from 'moment/min/moment-with-locales'
import { trimAnyQuotes } from './dataManipulation'
import * as dt from './dateTime'
import { clo, JSP, logDebug, logError, logInfo, logWarn } from './dev'
import { getFolderFromFilename } from './folders'
import { awaitBridgedValue, isThenable } from './npBridgeResolve'
import { RE_FIRST_SCHEDULED_DATE_CAPTURE, TEAMSPACE_INDICATOR } from './regex'
import { hasScheduledDate } from './utils'
import { getTeamspaceTitleFromID } from './NPTeamspace'
import { parseTeamspaceFilename } from './teamspace'

//--------------------------------------------------------------------------------
// Local copies of other helpers to avoid circular dependencies

type Option<T> = $ReadOnly<{ label: string, value: T }>

/**
 * Ask user to choose from a set of options (from nmn.sweep) using CommandBar.
 * From helpers/userInput.js
 */
async function chooseOption<T, TDefault = T>(message: string, options: $ReadOnlyArray<Option<T>>, defaultValue: TDefault | null = null): Promise<T | TDefault> {
  const { index } = await CommandBar.showOptions(
    options.map((option) => option.label),
    message,
  )
  return options[index]?.value ?? defaultValue ?? options[0].value
}

/**
 * Ask user to give arbitary input using CommandBar.
 * From helpers/userInput.js
 */
async function getInput(message: string, okLabel: string = 'OK', dialogTitle: string = 'Enter value', defaultValue: string = ''): Promise<false | string> {
  if (typeof CommandBar.textPrompt === 'function') {
    // i.e. do we have .textPrompt available?
    return await CommandBar.textPrompt(dialogTitle, message, defaultValue)
  } else {
    return await CommandBar.showInput(message, okLabel)
  }
}

//--------------------------------------------------------------------------------
// Types

export type NotePlanWeekInfo = {
  weekNumber: number,
  weekYear: number,
  weekString: string,
  startDate: Date,
  endDate: Date,
  date: Date,
}

export type NotePlanMonthInfo = {
  monthIndex: number /* 0-indexed */,
  monthString: number /* 2022-01 (1-indexed) */,
  startDate: Date,
  endDate: Date,
}

export type NotePlanQuarterInfo = {
  quarterIndex: number /* 0-indexed */,
  quarterString: number /* 2022-Q1 (1-indexed) */,
  startDate: Date,
  endDate: Date,
}

export type NotePlanYearInfo = {
  yearString: number /* 2022 */,
  startDate: Date,
  endDate: Date,
}

export type TPeriodCode = 'today' | 'week' | 'month' | 'quarter' | 'year' | 'all' | 'lw' | 'last7d' | 'last2w' | 'last4w' | 'last3m' | 'wtd' | 'userwtd' | 'ow' | 'lm' | 'mtd' | 'om' | 'lq' | 'qtd' | 'oq' | 'ly' | 'ytd' | 'oy' | 'custom'

//--------------------------------------------------------------------------------
// Functions

// TODO: work out how to test these next few functions
export function setMomentLocaleFromEnvironment(): void {
  // logDebug('NPdateTime', `NP reports languageCode = ${NotePlan.environment.languageCode ?? '<not set>'}`)
  // logDebug('NPdateTime', `NP reports regionCode   = ${NotePlan.environment.regionCode ?? '<not set>'}`)
  // Locale-specific date + time formats
  // Set locale for moment library
  const userLocaleSetting = `${NotePlan.environment.languageCode}${NotePlan.environment.regionCode ? `-${NotePlan.environment.regionCode}` : ''}`
  moment.locale(userLocaleSetting)
  // logDebug('NPdateTime', `locale for moment library is now ${moment.locale()}`)
}

export function nowLocaleShortDateTime(): string {
  setMomentLocaleFromEnvironment()
  return moment().format('l LT') // format('L LT')
}
export function nowLocaleDate(): string {
  setMomentLocaleFromEnvironment()
  return moment().format('l') // format('L')
}
export function nowLocaleShortTime(): string {
  setMomentLocaleFromEnvironment()
  return moment().format('LT')
}

/**
 * Returns datetime suitable for use in @done(), in local time (i.e. 12hr format adds AM/PM)
 * Note: If NotePlan object not available, default to 24hr time format
 */
export function nowDoneDateTimeString(): string {
  return NotePlan?.environment.is12hFormat ?? false ? moment().format('YYYY-MM-DD HH:mm A') : moment().format('YYYY-MM-DD HH:mm')
}

// TODO: Finish moving references to this file from dateTime.js
// TODO: Or can this now be deprecated in favour of newer functions above?
export function toLocaleDateTimeString(dateObj: Date, locale: string | Array<string> = [], options: Intl$DateTimeFormatOptions = {}): string {
  /**
   * TODO: use details from NotePlan.environment...
   *  "languageCode": "en",
   *   "regionCode": "GB",
   *   "is12hFormat": 0,
   *   "preferredLanguages": [
   *     "en-GB"
   *   ],
   */
  return dateObj.toLocaleString(locale, options)
}

export const nowLocaleDateTime: string = moment().toDate().toLocaleString()

export function localeDateStr(dateIn: Date): string {
  setMomentLocaleFromEnvironment()
  return moment(dateIn).format('l')
}

// TODO: Finish moving references to this file from dateTime.js
// TODO: Or can this now be deprecated in favour of newer functions above?
export function toNPLocaleDateString(dateObj: Date, dateStyle: string = 'short'): string {
  /**
   * TODO: use details from NotePlan.environment...
   *  "languageCode": "en",
   *   "regionCode": "GB",
   *   "preferredLanguages": [
   *     "en-GB"
   *   ],
   */
  const shortDateFmt = new Intl.DateTimeFormat(NotePlan.environment.preferredLanguages[0], {
    dateStyle: dateStyle,
  })
  return shortDateFmt.format(dateObj)
}

// TODO: Finish moving references to this file from dateTime.js
// TODO: Or can this now be deprecated in favour of newer functions above?
export function toLocaleTime(dateObj: Date, locale: string | Array<string> = [], options: Intl$DateTimeFormatOptions = {}): string {
  /**
   * TODO: use details from NotePlan.environment...
   *  "languageCode": "en",
   *   "regionCode": "GB",
   *   "is12hFormat": 0,
   *   "preferredLanguages": [
   *     "en-GB"
   *   ],
   */
  return dateObj.toLocaleTimeString(locale, options)
}

export function printDateRange(dr: DateRange) {
  console.log(`DateRange <${dt.toISOShortDateTimeString(dr.start)} - ${dt.toISOShortDateTimeString(dr.end)}>`)
}

/**
 * Return quarter start and end dates for a given quarter
 * TODO: write tests for this function. Then:
 * TODO: change to use date arithmetic in moment library and move to dateTime.js
 * @param {number} qtr - quarter number in year (1-4)
 * @param {number} year - year (4-digits)
 * @returns {[Date, Date]}} - start and end dates (as JS Dates)
 */
export function quarterStartEnd(qtr: number, year: number): [Date, Date] {
  // Default values are needed to account for the
  // default case of the switch statement below.
  // Otherwise, these variables will never get initialized before
  // being used.
  let startDate: Date = new Date()
  let endDate: Date = new Date()

  // Because this seems to use ISO dates, we appear to need to take timezone
  // offset into account in order to avoid landing up crossing date boundaries.
  // I.e. when in BST (=UTC+0100) it's calculating dates which are often 1 too early.
  // Get TZOffset in minutes. If positive then behind UTC; if negative then ahead.
  const TZOffset = new Date().getTimezoneOffset()

  switch (qtr) {
    case 1: {
      startDate = Calendar.addUnitToDate(Calendar.dateFrom(year, 1, 1, 0, 0, 0), 'minute', -TZOffset)
      endDate = Calendar.addUnitToDate(Calendar.dateFrom(year, 3, 31, 0, 0, 0), 'minute', -TZOffset)
      break
    }
    case 2: {
      startDate = Calendar.addUnitToDate(Calendar.dateFrom(year, 4, 1, 0, 0, 0), 'minute', -TZOffset)
      endDate = Calendar.addUnitToDate(Calendar.dateFrom(year, 6, 30, 0, 0, 0), 'minute', -TZOffset)
      break
    }
    case 3: {
      startDate = Calendar.addUnitToDate(Calendar.dateFrom(year, 7, 1, 0, 0, 0), 'minute', -TZOffset)
      endDate = Calendar.addUnitToDate(Calendar.dateFrom(year, 9, 30, 0, 0, 0), 'minute', -TZOffset)
      break
    }
    case 4: {
      startDate = Calendar.addUnitToDate(Calendar.dateFrom(year, 10, 1, 0, 0, 0), 'minute', -TZOffset)
      endDate = Calendar.addUnitToDate(Calendar.dateFrom(year, 12, 31, 0, 0, 0), 'minute', -TZOffset)
      break
    }
    default: {
      console.log(`error: invalid quarter given: ${qtr}`)
      break
    }
  }
  return [startDate, endDate]
}

/**
 * Returns the user's chosen day of the week in the specified date according to UTC, where 0 represents Sunday.
 * @author @jgclark
 * @returns {number}
 */
export function getUsersFirstDayOfWeekUTC(): number {
  // Get user preference for start of week.
  // In NP this is Sunday = 1 ...Sat = 6.  Can also be undefined -> 1.
  return typeof DataStore.preference('firstDayOfWeek') === 'number' ? Number(DataStore.preference('firstDayOfWeek')) - 1 : 1
}

/**
 * Array of period types and their descriptions, as used by getPeriodStartEndDates() when we need to ask user for a period.
 * (Not dependent on NotePlan functions, but easier to keep it with the function that uses it.)
 */
export const periodTypesAndDescriptions = [
  {
    label: 'Last Week',
    value: 'lw',
  },
  {
    label: 'This week (so far)',
    value: 'userwtd',
  },
  {
    label: 'Other Week',
    value: 'ow',
  },
  {
    label: 'Last Month',
    value: 'lm',
  },
  {
    label: 'This Month (to date)',
    value: 'mtd',
  },
  {
    label: 'Other Month',
    value: 'om',
  },
  {
    label: 'Last Quarter',
    value: 'lq',
  },
  {
    label: 'This Quarter (to date)',
    value: 'qtd',
  },
  {
    label: 'Other Quarter',
    value: 'oq',
  },
  {
    label: 'Last Year',
    value: 'ly',
  },
  {
    label: 'Year to date',
    value: 'ytd',
  },
  {
    label: 'Other Year',
    value: 'oy',
  },
  {
    label: 'All Time',
    value: 'all',
  },
]

/**
 * Get a time period from 'periodTypesAndDescriptions' (e.g. 'Last Quarter') and returns a set of details for it:
 * - {Date} start (js) date of time period
 * - {Date} end (js) date of time period
 * - {string} periodShortCode    (e.g. 'lq' for 'Last Quarter')
 * - {string} periodString  (e.g. '2022 Q2 (Apr-June)')
 * - {string} periodAndPartStr (e.g. 'day 4' showing how far through we are in a partial ('... to date') time period)
 * - {number} periodNumber (e.g. 1 for first month/quarter etc.) or NaN if not valid.
 * Normally does this by asking user, unless param 'periodShortCode' is supplied.
 * Parameter 'periodShortCodeArg' can be a YYYY-MM-DD date or one of the following periodShortCodes:
 * 'today', 'week', 'month', 'quarter', 'year', 'all', 'lw', 'last7d', 'last2w', 'last4w',
 * 'last3m', 'wtd', 'userwtd', 'ow', 'lm', 'mtd', 'om', 'lq', 'qtd', 'oq', 'ly', 'ytd', 'oy'
 * @author @jgclark
 *
 * @param {string?} question to show user
 * @param {boolean?} excludeToday? (default true)
 * @param {TPeriodCode?} periodShortCodeArg? lm | mtd | om etc. | today | a YYYY-MM-DD date. If not provided ask user.
 * @param {boolean?} offerCustomDateRange? (default false) also offer the user a custom date range, whose end can be in the future
 * @returns {[Date, Date, TPeriodCode, string, string, number]}
 */
export async function getPeriodStartEndDates(
  question: string = 'Create stats for which period?',
  excludeToday: boolean = true /* currently only used when a date is passed through as periodShortCode */,
  periodShortCodeArg?: TPeriodCode,
  offerCustomDateRange: boolean = false,
): Promise<[Date, Date, TPeriodCode, string, string, number]> {
  // Note: typed `string`, not TPeriodCode, because (as documented above) a YYYY-MM-DD date is also accepted here,
  // and the `default:` branch of the switch below relies on that.
  let periodShortCode: string
  // If we're passed the period, then use that, otherwise ask user
  if (periodShortCodeArg) {
    // It may come with surrounding quotes, so remove those
    periodShortCode = trimAnyQuotes(periodShortCodeArg)
  } else {
    // Ask user what date interval to do tag counts for
    const customOption = { label: 'Custom Date Range (YYYY-MM-DD to YYYY-MM-DD) …', value: 'custom' }
    const options = offerCustomDateRange ? [customOption, ...periodTypesAndDescriptions] : periodTypesAndDescriptions
    periodShortCode = await chooseOption(question, options, 'mtd')
  }
  let fromDateMom = new moment()
  let fromDate: Date = fromDateMom.toDate()
  let toDateMom = new moment()
  let toDate: Date = toDateMom.toDate()
  let periodString = ''
  let periodAndPartStr = ''
  let periodNumber = NaN

  logDebug('getPeriodStartEndDates', `starting with periodShortCode = ${periodShortCode}, excludeToday? ${String(excludeToday)}.`)

  const todaysDate = toDateMom.toDate()
  // couldn't get const { y, m, d } = getYearMonthDate(todaysDate) to work ??
  const y = todaysDate.getFullYear()
  const m = todaysDate.getMonth() + 1 // so we can count from 1
  const d = todaysDate.getDate()

  switch (periodShortCode) {
    case 'custom': {
      // Ask user for from date and to date
      const fromReply = await getInput('Enter from date (YYYY-MM-DD)')
      const toReply = fromReply ? await getInput('Enter to date (YYYY-MM-DD)') : false
      const fromMom = moment(fromReply || '', 'YYYY-MM-DD', true)
      const toMom = moment(toReply || '', 'YYYY-MM-DD', true)
      if (!fromMom.isValid() || !toMom.isValid()) {
        throw new Error('No valid date range given')
      }
      if (fromMom.isAfter(toMom)) {
        throw new Error('From date is after to date')
      }
      fromDate = fromMom.toDate()
      toDate = toMom.toDate()
      periodString = `${fromMom.format('YYYY-MM-DD')} - ${toMom.format('YYYY-MM-DD')}`
      periodAndPartStr = periodString
      break
    }
    case 'all': {
      // Find first calendar note date
      const firstCalendarNoteDate = getEarliestCalendarNoteDate()
      if (!firstCalendarNoteDate) {
        throw new Error('No earliest calendar note found')
      }
      logInfo('getPeriodStartEndDatesFromPeriodCode', `First calendar note date: ${String(firstCalendarNoteDate)}`)
      fromDate = firstCalendarNoteDate
      toDate = toDateMom.toDate()
      fromDateMom = moment(firstCalendarNoteDate)
      toDateMom = moment(toDateMom).endOf('day')
      periodString = `all dates`
      periodAndPartStr = `all dates`
      break
    }
    case 'ly': {
      const lastY = y - 1
      fromDateMom = moment().startOf('year').subtract(1, 'year')
      toDateMom = moment(fromDateMom).endOf('year')
      fromDate = fromDateMom.toDate()
      toDate = toDateMom.toDate()
      periodString = `${lastY}`
      periodNumber = lastY
      break
    }
    case 'ytd': {
      fromDateMom = moment().startOf('year')
      fromDate = fromDateMom.toDate()
      periodString = `${y}`
      periodAndPartStr = `${periodString} (to ${dt.todaysDateISOString})`
      periodNumber = y
      break
    }
    case 'oy': {
      const theYear = Number(await getInput(`Choose year, e.g. ${y}`, 'OK', 'Counts for Year', String(y)))
      fromDateMom = moment({ year: theYear, month: 0, day: 1 })
      toDateMom = moment(fromDateMom).endOf('year')
      fromDate = fromDateMom.toDate()
      toDate = toDateMom.toDate()
      periodString = `${theYear}`
      periodNumber = theYear
      break
    }

    case 'lq': {
      fromDateMom = moment().startOf('quarter').subtract(1, 'quarter')
      toDateMom = moment(fromDateMom).endOf('quarter') // have to clone otherwise
      fromDate = fromDateMom.toDate()
      toDate = toDateMom.toDate()
      periodString = fromDateMom.format('YYYY [Q]Q (MMM-') + toDateMom.format('MMM)')
      periodNumber = Number(fromDateMom.format('Q'))
      break
    }
    case 'qtd': {
      fromDateMom = moment(toDate).startOf('quarter')
      fromDate = fromDateMom.toDate()
      periodString = fromDateMom.format('YYYY [Q]Q')
      periodAndPartStr = `${periodString} (to ${dt.todaysDateISOString})`
      periodNumber = Number(fromDateMom.format('Q'))
      break
    }
    case 'oq': {
      const theY = Number(await getInput(`Choose year, e.g. ${y}`, 'OK', 'Counts for Quarter', String(y)))
      const theQ = Number(await getInput('Choose quarter, (1-4)', 'OK', 'Counts for Quarter'))
      const theQStartMonth = (theQ - 1) * 3 + 1
      fromDateMom = moment({ year: theY, month: theQStartMonth - 1, day: 1 })
      toDateMom = moment(fromDateMom).endOf('quarter') // have to clone otherwise fromDateMom mutates
      fromDate = fromDateMom.toDate()
      toDate = toDateMom.toDate()
      periodString = fromDateMom.format('YYYY [Q]Q (MMM-') + toDateMom.format('MMM)')
      periodNumber = Number(fromDateMom.format('Q'))
      break
    }

    case 'lm': {
      fromDateMom = fromDateMom.subtract(1, 'month').startOf('month') //.subtract(6, 'days')
      fromDate = fromDateMom.toDate()
      toDateMom = moment(toDate).startOf('month').subtract(1, 'days')
      toDate = toDateMom.toDate()
      periodString = fromDateMom.format('MMM YYYY')
      periodNumber = fromDateMom.month() + 1
      break
    }
    case 'mtd': {
      fromDateMom = moment(toDate).startOf('month')
      fromDate = fromDateMom.toDate()
      periodString = fromDateMom.format('MMM YYYY')
      periodAndPartStr = `${periodString}, day ${d}`
      periodNumber = fromDateMom.month() + 1
      break
    }
    case 'om': {
      const theY = Number(await getInput(`Choose year, e.g. ${y}`, 'OK', 'Counts for Month', String(y)))
      const theM = Number(await getInput('Choose month, (1-12)', 'OK', 'Counts for Month'))
      fromDateMom = moment({ year: theY, month: theM - 1, day: 1 })
      toDateMom = moment(fromDateMom).endOf('month') // have to clone otherwise fromDateMom mutates
      // logDebug('', `om: ${fromDateMom.format()} - ${toDateMom.format()}`)
      fromDate = fromDateMom.toDate()
      toDate = toDateMom.toDate()
      periodString = fromDateMom.format('MMM YYYY')
      periodNumber = fromDateMom.month() + 1
      break
    }

    case 'lw': {
      // last week, using ISO 8601 date definition, which always starts on a Monday
      let theYear = y
      const currentWeekNum = dt.getWeek(todaysDate)
      // First deal with edge case: after start of ordinal year but before first week starts
      if (currentWeekNum === 52 && m === 1) {
        theYear -= 1
      }
      let lastWeekNum = 0
      if (currentWeekNum === 1) {
        lastWeekNum = 52
        theYear--
      } else {
        lastWeekNum = currentWeekNum - 1
      }
      ;[fromDate, toDate] = dt.isoWeekStartEndDates(lastWeekNum, theYear)
      periodString = `${String(theYear)}-W${lastWeekNum < 10 ? `0${String(lastWeekNum)}` : String(lastWeekNum)}`
      periodNumber = lastWeekNum
      break
    }
    case 'userwtd': {
      // week to date from user's chosen Week Start (in app settings)
      const dayOfWeekWithSundayZero = new Date().getDay()
      // Get user preference for start of week, with Sunday = 0 ...
      const usersStartOfWeekWithSundayZero = getUsersFirstDayOfWeekUTC()
      // Work out day number (1..7) within user's week
      const dateWithinInterval = ((dayOfWeekWithSundayZero + 7 - usersStartOfWeekWithSundayZero) % 7) + 1
      logDebug(
        'getPeriodStartEndDates',
        `userwtd: dayOfWeekWithSundayZero: ${dayOfWeekWithSundayZero}, usersStartOfWeekWithSundayZero: ${usersStartOfWeekWithSundayZero}, dateWithinInterval: ${dateWithinInterval}`,
      )
      fromDate = Calendar.startOfWeek(new Date())
      toDate = Calendar.addUnitToDate(fromDate, 'day', dateWithinInterval - 1) // Eduard, 3rd March '23: week to date means the start of the week till today? Before it went till the end.
      logDebug('getPeriodStartEndDates', `userwtd: fromDate: ${String(fromDate)}, ${String(toDate)}`)

      periodString = `this week`
      periodAndPartStr = `at day ${dateWithinInterval} of this week`
      periodNumber = NaN // TODO: improve this
      break
    }
    case 'wtd': {
      // week to date, using ISO 8601 date definition, which always starts on a Monday
      let theYear = y
      const currentWeekNum = dt.getWeek(todaysDate)
      // First deal with edge case: after start of ordinal year but before first week starts
      if (currentWeekNum === 52 && m === 1) {
        theYear -= 1
      }
      // I don't know why the [from, to] construct doesn't work here, but using tempObj instead
      const tempObj = dt.isoWeekStartEndDates(currentWeekNum, theYear)
      fromDate = tempObj[0]
      toDate = tempObj[1]
      periodString = `${theYear}-W${currentWeekNum < 10 ? `0${String(currentWeekNum)}` : String(currentWeekNum)}`
      // get ISO dayOfWeek (Monday = 1 to Sunday = 7)
      const todaysISODayOfWeek = moment().isoWeekday()
      periodAndPartStr = `day ${todaysISODayOfWeek}, ${periodString}`
      logDebug('getPeriodStartEndDates', `wtd: currentWeekNum: ${currentWeekNum}, theYear: ${theYear}, todaysISODayOfWeek: ${todaysISODayOfWeek}`)
      periodNumber = currentWeekNum
      break
    }
    case 'last7d': {
      // last 7 days, including today
      periodString = `last 7 days`
      periodAndPartStr = ``
      toDateMom = moment(toDate).startOf('day')
      fromDateMom = toDateMom.subtract(6, 'days')
      fromDate = fromDateMom.toDate()
      logDebug('last7d', `${fromDateMom.toLocaleString()} - ${toDateMom.toLocaleString()}}`)
      periodNumber = NaN
      break
    }
    case 'last2w': {
      // last 2 weeks, including today
      periodString = `last 2 weeks`
      periodAndPartStr = ``
      toDateMom = moment(toDate).startOf('day')
      fromDateMom = toDateMom.subtract(13, 'days')
      fromDate = fromDateMom.toDate()
      logDebug('last2w', `${fromDateMom.toLocaleString()} - ${toDateMom.toLocaleString()}}`)
      periodNumber = NaN
      break
    }
    case 'last4w': {
      // last 4 weeks, including today
      periodString = `last 4 weeks`
      periodAndPartStr = ``
      toDateMom = moment(toDate).startOf('day')
      fromDateMom = moment(toDateMom).subtract(27, 'days')
      fromDate = fromDateMom.toDate()
      logDebug('last4w', `${fromDateMom.toLocaleString()} - ${toDateMom.toLocaleString()}}`)
      periodNumber = NaN
      break
    }
    case 'last3m': {
      // last 3 months, including today (rolling 3 calendar months)
      periodString = `last 3 months`
      periodAndPartStr = ``
      toDateMom = moment(toDate).startOf('day')
      fromDateMom = moment(toDateMom).subtract(3, 'month')
      fromDate = fromDateMom.toDate()
      logDebug('last3m', `${fromDateMom.toLocaleString()} - ${toDateMom.toLocaleString()}}`)
      periodNumber = NaN
      break
    }
    case 'ow': {
      // other week
      const theYear = Number(await getInput(`Choose year, e.g. ${y}`, 'OK', 'Counts for Week', String(y)))
      const weekNum = Number(await getInput('Choose week number, 1-53', 'OK', 'Counts for Week'))
      // I don't know why the [from, to] form doesn't work here, but using tempObj instead
      const tempObj = dt.isoWeekStartEndDates(weekNum, theYear)
      fromDate = tempObj[0]
      toDate = tempObj[1]
      periodString = `${theYear}-W${weekNum < 10 ? `0${String(weekNum)}` : String(weekNum)}`
      periodNumber = weekNum
      break
    }

    case 'today': {
      fromDateMom = fromDateMom.startOf('day')
      fromDate = fromDateMom.toDate()
      toDateMom = toDateMom.endOf('day')
      toDate = toDateMom.toDate()
      periodString = 'today'
      periodNumber = NaN // not valid
      break
    }

    default: {
      // check to see if it's an ISO8601 date instead
      if (new RegExp(`^${dt.RE_DATE}$`).test(periodShortCode)) {
        // It is, then use that as from date, and today as to date.
        toDateMom = moment(toDate).startOf('day')
        fromDateMom = moment(periodShortCode)
        fromDate = fromDateMom.toDate()
        periodString = `since ${periodShortCode}`
        const daysBetween = toDateMom.diff(fromDateMom, 'days')
        periodAndPartStr = `${daysBetween} days since ${periodShortCode}`
        logDebug('getPeriodStartEndDates 8601date', `${fromDateMom.toLocaleString()} - ${toDateMom.toLocaleString()}}`)
        periodNumber = NaN // not valid
        break
      }
      periodString = `<Error: couldn't parse interval type '${periodShortCode}'>`
    }
  }

  // Cap toDate at today so period stats (and similar callers) don't include future dates
  toDateMom = moment(toDate)
  const todayEnd = moment().endOf('day')
  if (periodShortCode !== 'custom' && toDateMom.isAfter(todayEnd)) {
    logDebug('getPeriodStartEndDates', `- capping toDate to today (period end was in the future)`)
    toDateMom = moment().endOf('day')
    toDate = toDateMom.toDate()
  }
  if (excludeToday) {
    logDebug('getPeriodStartEndDates', `- as requested, today's date will be excluded`)
    toDateMom = moment(toDate).subtract(1, 'day')
    toDate = toDateMom.toDate()
  }
  logDebug('getPeriodStartEndDates', `-> ${fromDate.toString()}, ${toDate.toString()}, ${periodString} / ${periodAndPartStr}`)
  // Note: index 2 is declared TPeriodCode, but a YYYY-MM-DD date can also be passed in and is passed back out here.
  // That can't be expressed without widening the exported TPeriodCode type to plain `string` for all its other users.
  // $FlowFixMe[incompatible-type] see above
  return [fromDate, toDate, periodShortCode, periodString, periodAndPartStr, periodNumber]
}

/**
 * Take a given periodCode (week | month | quarter | year | YYYY-MM-DD) and periodNumber within that, and
 * returns a set of details for the supplied date period:
 * - {Date} start (js) date of time period
 * - {Date} end (js) date of time period
 * - {string} periodCode    (e.g. 'lq' for 'Last Quarter')
 * - {string} periodString  (e.g. '2022 Q2 (Apr-June)')
 * - {string} periodAndPartStr (e.g. 'day 4' showing how far through we are in a partial ('... to date') time period)
 * @author @jgclark
 * @tests some in jest file; doesn't cover the JS Date returns
 * @param {TPeriodCodes} periodCode: week | month | quarter | year | YYYY-MM-DD | all
 * @param {number} periodNumber e.g. 3 for '3rd Quarter' or '3rd month' etc. (ignored for periodCode 'year' or YYYY-MM-DD)
 * @param {number} year
 * @param {boolean?} excludeToday? (default: true)
 * @param {boolean?} excludeFutureDates? (default: true)
 * @returns {[Date, Date, TPeriodCode, string, string]}
 */
export function getPeriodStartEndDatesFromPeriodCode(
  periodCode: TPeriodCode,
  periodNumber: number,
  year: number,
  excludeToday: boolean = true,
  excludeFutureDates: boolean = true
): [Date, Date, TPeriodCode, string, string] {
  let fromDateMom = new moment()
  let toDateMom = new moment()
  let fromDate: Date = fromDateMom.toDate()
  let toDate: Date = toDateMom.toDate()
  let periodString = ''
  let periodAndPartStr = ''
  const todaysDateMom = new moment()

  // logDebug('getPeriodStartEndDatesFromPeriodCode', `Starting with code ${periodCode}`)
  switch (periodCode) {
    case 'all': {
      const firstCalendarNoteDate = getEarliestCalendarNoteDate()
      if (!firstCalendarNoteDate) {
        throw new Error('No earliest calendar note found')
      }
      logInfo('getPeriodStartEndDatesFromPeriodCode', `First calendar note date: ${String(firstCalendarNoteDate)}`)
      fromDate = firstCalendarNoteDate
      fromDateMom = moment(firstCalendarNoteDate)
      toDate = toDateMom.toDate()
      toDateMom = moment(toDateMom).endOf('day')
      periodString = `all dates`
      periodAndPartStr = `all dates`
      break
    }
    case 'year': {
      fromDateMom = moment({ year: year, month: 0, day: 1 })
      toDateMom = moment(fromDateMom).endOf('year') // have to clone otherwise fromDateMom mutates
      periodString = `${String(year)}`
      periodAndPartStr = todaysDateMom < toDateMom ? `${periodString} (to date)` : periodString
      break
    }
    case 'quarter': {
      const theQStartMonth = (periodNumber - 1) * 3 + 1
      fromDateMom = moment({ year: year, month: theQStartMonth - 1, day: 1 })
      toDateMom = moment(fromDateMom).endOf('quarter') // have to clone otherwise fromDateMom mutates
      periodString = fromDateMom.format('YYYY [Q]Q (MMM-') + toDateMom.format('MMM)')
      periodAndPartStr = todaysDateMom < toDateMom ? `${fromDateMom.format('YYYY [Q]Q')} (to date)` : periodString
      break
    }
    case 'month': {
      fromDateMom = moment({ year: year, month: periodNumber - 1, day: 1 })
      toDateMom = moment(fromDateMom).endOf('month')
      periodString = fromDateMom.format('MMM YYYY')
      periodAndPartStr = todaysDateMom < toDateMom ? `${periodString} (to date)` : periodString
      break
    }
    case 'week': {
      // Using moment+locale functions here so that it lines up with what the NP GUI says.
      setMomentLocaleFromEnvironment() // this will stop jest test
      logDebug('getPeriodStartEndDatesFromPeriodCode', `locale = ${moment.locale()}`)
      // const week41yDate = new Date(2023, 0, 4, 0, 0, 0)
      // const NPSOYWeek = Calendar.weekNumber(week41yDate)
      // logDebug('NP week for 4.1.year', String(NPSOYWeek))

      fromDateMom = moment([year, 0, 4])
        .add(periodNumber - 1, 'weeks')
        .startOf('week')
      toDateMom = moment([year, 0, 4])
        .add(periodNumber - 1, 'weeks')
        .endOf('week')
      // logDebug('moment attempt from', fromDateMom.toString())
      // logDebug('moment attempt to', toDateMom.toString())
      periodString = `${year}-W${periodNumber < 10 ? `0${String(periodNumber)}` : String(periodNumber)}`
      periodAndPartStr = todaysDateMom < toDateMom ? `${periodString} (to date)` : periodString
      break
    }
    case 'today': {
      setMomentLocaleFromEnvironment() // this will stop jest test
      logDebug('getPeriodStartEndDatesFromPeriodCode', `locale = ${moment.locale()}`)
      fromDateMom = fromDateMom.startOf('day')
      toDateMom = toDateMom.endOf('day')
      periodString = 'today'
      periodAndPartStr = `Today (${fromDateMom.format('ll')})` // short-ish locale format
      break
    }
    default: {
      // check to see if it's an ISO8601 date instead. Note: just do that one day, not as it does in the other function above
      if (new RegExp(`^${dt.RE_DATE}$`).test(periodCode)) {
        fromDateMom = moment(periodCode)
        toDateMom = moment(fromDateMom).endOf('day')
        periodString = periodCode
        periodAndPartStr = fromDateMom.format('ll') // short-ish locale format
        logDebug('getPeriodStartEndDatesFromPeriodCode', `matched 8601date: ${fromDateMom.toLocaleString()} - ${toDateMom.toLocaleString()}}`)
      } else {
        periodString = `<Error: couldn't parse interval type '${periodCode}'>`
        logWarn('getPeriodStartEndDatesFromPeriodCode', `couldn't match ${periodCode}`)
      }
    }
  }

  fromDate = fromDateMom.toDate()
  toDate = toDateMom.toDate()

  // if 'excludeFutureDates' is true, cap toDate at today so period stats (and similar callers) don't include future dates
  if (excludeFutureDates) {
    const todayEnd = moment().endOf('day')
    if (moment(toDate).isAfter(todayEnd)) {
      logDebug('getPeriodStartEndDatesFromPeriodCode', `- capping toDate to today (period end was in the future)`)
      toDateMom = todayEnd
      toDate = toDateMom.toDate()
    }
  }
  if (excludeToday) {
    logDebug('getPeriodStartEndDatesFromPeriodCode', `- as requested, today's date will be excluded`)
    toDateMom = moment(toDate).subtract(1, 'day')
    toDate = toDateMom.toDate()
  }
  logDebug('getPeriodStartEndDatesFromPeriodCode', `-> ${fromDate.toString()}, ${toDate.toString()}, ${periodString} / ${periodAndPartStr}`)
  return [fromDate, toDate, periodCode, periodString, periodAndPartStr]
}

/**
 * Returns a YYYYMMDD string representation of a Calendar note's last date that it covers, from its filename (e.g. '2022-Q4.md' -> '20221231').
 * Note: see related getDateStrForEndofPeriodFromCalendarFilename() in dateTime.js file.
 * WARNING: Probably not reliable as it relies on the Calendar note existing, I think.
 * @param {string} filename
 * @returns {string} YYYYMMDD for last date in period
 */
export function getDateStrForEndofPeriodFromCalendarFilename(filename: string): string {
  try {
    // Trying a shortcut way first: seems to work
    // logDebug('dateTime / gDSFEOPFCF', `for ${filename} ...`)
    const dateStr = dt.getDateStringFromCalendarFilename(filename)
    if (dateStr) {
      const dateOut = getLastDateInPeriod(dateStr) ?? '(error)'
      // logDebug('gDSFEOPFCF', `${filename} -> ${dateStr} -> ${dateOut}`)
      return dateOut
    } else {
      throw new Error(`Error in getting note's date from ${filename}`)
    }
  } catch (err) {
    logError('dateTime / gDSFEOPFCF', err.message)
    return '(invalid date)' // for completeness
  }
}

/**
 * Get the earliest calendar note date, ignoring teamspace ones
 * Note: Based on helpers/note.js::calendarNotesSortedByDate(), but not imported because it would create a circular dependency
 * @author @jgclark
 * @returns {Date} the earliest calendar note date, or null if there's an error
 */
export function getEarliestCalendarNoteDate(): ?Date {
  // get all calendar notes, ignoring future and teamspace ones
  const startOfTodayDate = moment().startOf('day').toDate()
  const calendarNotesToConsider = DataStore.calendarNotes.slice().filter((note) => {
    return (note.date < startOfTodayDate) && (!note.filename.startsWith(TEAMSPACE_INDICATOR))
  }).sort((first: TNote, second: TNote) => (first.date?.getTime() ?? 0) - (second.date?.getTime() ?? 0))
  const earliestCalendarNote = calendarNotesToConsider[0]
  logDebug('getEarliestCalendarNote', `Earliest calendar note: ${earliestCalendarNote.filename} from ${calendarNotesToConsider.length} calendar notes`)
  return earliestCalendarNote.date ?? null
}

export function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n)
}

/**
 * Parse dateIn + offset into a moment instance and JS Date for week calculations.
 * Shared by sync getNPWeekData() and async getNPWeekDataBridged().
 *
 * @param {string | Date} dateIn
 * @param {number} offsetIncrement
 * @param {string} offsetType
 * @returns {{ newMom: any, date: Date } | null}
 */
function parseInputForNPWeek(dateIn: string | Date, offsetIncrement: number, offsetType: string): ?{| newMom: any, date: Date |} {
  let dateStrFormat = 'YYYY-MM-DD'
  let newMom
  if (typeof dateIn === 'string') {
    if (new RegExp(dt.RE_YYYYMMDD_DATE).test(dateIn)) dateStrFormat = 'YYYYMMDD'
    if (new RegExp(dt.RE_NP_WEEK_SPEC).test(dateIn)) dateStrFormat = 'YYYY-[W]WW'
    newMom = dt.addInterval(moment(dateIn, dateStrFormat), offsetIncrement, offsetType)
  } else {
    newMom = dt.addInterval(moment(dateIn), offsetIncrement, offsetType)
  }
  if (!newMom) {
    return null
  }
  const date = newMom.toDate()
  if (!date) {
    return null
  }
  return { newMom, date }
}

/**
 * Moment-based week boundaries when Calendar.* is unavailable or returns unusable values.
 * Note: uses ISO weeks (Monday start), not necessarily the user's NotePlan setting. This matches how week strings (e.g. '2026-W53') are parsed.
 * Don't use moment's locale weeks here: in the default US locale 2026-12-30 is in week 1 of 2027, not 2026-W53.
 *
 * @param {any} newMom - moment instance for the target date (may be mutated like legacy getNPWeekData)
 * @returns {{ weekNumber: number, startDate: Date, endDate: Date }}
 */
function momentWeekFallback(newMom: any): {| weekNumber: number, startDate: Date, endDate: Date |} {
  return {
    weekNumber: newMom.isoWeek(),
    startDate: newMom.startOf('isoWeek').toDate(),
    endDate: newMom.endOf('isoWeek').toDate(),
  }
}

/**
 * Coerce a WebView/bridge Calendar Date return into a JS Date.
 * The HTML bridge serializes Date arguments as ISO strings, but Date return values
 * often arrive as ISO strings, timestamps, or empty objects (`{}`) with no enumerable props.
 *
 * @param {mixed} value
 * @returns {Date | null}
 */
function coerceBridgedDate(value: mixed): Date | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    const fromNumber = new Date(value)
    return Number.isNaN(fromNumber.getTime()) ? null : fromNumber
  }
  if (typeof value === 'string' && value !== '') {
    const fromString = new Date(value)
    return Number.isNaN(fromString.getTime()) ? null : fromString
  }
  return null
}

/**
 * Week start/end for an anchor date using JS weekday 0=Sunday ... 6=Saturday (date-fns weekStartsOn).
 *
 * @param {Date} date
 * @param {number} weekStartsOn
 * @returns {{ startDate: Date, endDate: Date }}
 */
function weekBoundariesFromFirstDayOfWeek(date: Date, weekStartsOn: number): {| startDate: Date, endDate: Date |} {
  const startsOn = ((Math.floor(weekStartsOn) % 7) + 7) % 7
  // Annotate so the missing optional `locale` is allowed. date-fns types that property invariantly.
  const options: {| locale?: Locale, weekStartsOn?: 0 | 1 | 2 | 3 | 4 | 5 | 6 |} = { weekStartsOn: (startsOn: any) }
  return {
    startDate: dfStartOfWeek(date, options),
    endDate: dfEndOfWeek(date, options),
  }
}

/**
 * Resolve the user's NotePlan firstDayOfWeek to JS weekday (0=Sunday).
 * Awaits a bridged preference Thenable. Same mapping as getUsersFirstDayOfWeekUTC().
 *
 * @returns {Promise<number>}
 */
async function getUsersFirstDayOfWeekBridged(): Promise<number> {
  if (typeof DataStore === 'undefined' || DataStore == null || typeof DataStore.preference !== 'function') {
    return 1
  }
  const pref = await awaitBridgedValue(DataStore.preference('firstDayOfWeek'))
  return typeof pref === 'number' ? Number(pref) - 1 : 1
}

// WebView Calendar.startOfWeek / endOfWeek often resolve to `{}` (Date return values do not JSON-serialize).
// After the first failure, skip those bridge calls for the rest of this JSContext. Calendar.weekNumber still works.
let calendarWeekBoundariesUnusable: boolean = false
let loggedCalendarWeekBoundariesUnusable: boolean = false

/**
 * Reset the WebView Calendar week-boundary skip flag.
 * Used by tests; also available if a later NotePlan build starts returning real Dates again in the same context.
 *
 * @returns {void}
 */
export function resetCalendarWeekBoundariesBridgeState(): void {
  calendarWeekBoundariesUnusable = false
  loggedCalendarWeekBoundariesUnusable = false
}

/**
 * Reconstruct week start/end from firstDayOfWeek when Calendar Date returns are unusable.
 * Logs once at debug for this JSContext.
 *
 * @param {Date} date
 * @param {number} weekNumber - Calendar week number being kept
 * @returns {Promise<{ startDate: Date, endDate: Date }>}
 */
async function reconstructWeekBoundariesFromPreference(date: Date, weekNumber: number): Promise<{| startDate: Date, endDate: Date |}> {
  if (!loggedCalendarWeekBoundariesUnusable) {
    logDebug(
      'NPdateTime::getNPWeekDataBridged',
      `Calendar startOfWeek/endOfWeek unusable after await; reconstructing week boundaries from firstDayOfWeek (keeping weekNumber=${String(weekNumber)})`,
    )
    loggedCalendarWeekBoundariesUnusable = true
  }
  const weekStartsOn = await getUsersFirstDayOfWeekBridged()
  return weekBoundariesFromFirstDayOfWeek(date, weekStartsOn)
}

/**
 * Build the NotePlanWeekInfo object from resolved week number and boundary dates.
 *
 * @param {number} weekNumber
 * @param {Date} startDate
 * @param {Date} endDate
 * @param {Date} date - anchor date within the week
 * @returns {NotePlanWeekInfo}
 */
function composeNotePlanWeekInfo(weekNumber: number, startDate: Date, endDate: Date, date: Date): NotePlanWeekInfo {
  const weekStartYear = startDate.getFullYear()
  const weekEndYear = endDate.getFullYear()
  const weekYear = weekStartYear === weekEndYear ? weekStartYear : weekNumber === 1 ? weekEndYear : weekStartYear
  const weekString = `${weekYear}-W${pad(weekNumber)}`
  return { weekNumber, startDate, endDate, weekYear, date, weekString }
}

/**
 * Get all the week details for a given unhyphenated|hyphenated(ISO8601) date string, a week string (YYYY-Wnn) or a Date object
 * Week info is offset depending on the NotePlan setting for the first day of the week
 * Note: requires NP API calls introduced in v3.7.0.
 * Note: gracefully falls back to using moment calls if NP API calls not available
 * @param {string} dateIn - date string in format YYYY-MM-DD, YYYYMMDD, YYYY-Wnn OR a Date object (default = today).
 * Note: Make sure that if you send in a date object that it's a date in the correct time/timezone you want.
 * If you create a new date of your own without a time (e.g. new Date("2022-01-01")) it could produce a date
 * in a previous or next day depending on your timezone. So if you are creating the date, just send through the date string rather than a date object.
 * @param {number} offsetIncrement - number of days|weeks|month to add (or negative=subtract) to date (default: 0)
 * @param {string} offsetType - the increment to add/subtract: 'day'|'week'|'month'|'year'|'business' (default: 'week'). 'business' skips weekends. Note: not quarters!
 * @returns { NotePlanWeekInfo | null } - an object with all the week details, or null if there's an error
 * getNPWeekData: alias weekInfo, weekData, getWeek, weeklyNote
 * {
 *   weekNumber: number, // e.g. 1
 *   weekYear: number, // e.g. 2022
 *   weekString: string, // e.g. 2022-W01
 *   startDate: Date,
 *   endDate: Date,
 *   date: Date,
 * }
 * @author @dwertheimer, extended by @jgclark
 * @tests in jest file
 */
export function getNPWeekData(dateIn: string | Date = new Date(), offsetIncrement: number = 0, offsetType: string = 'week'): NotePlanWeekInfo | null {
  try {
    const parsed = parseInputForNPWeek(dateIn, offsetIncrement, offsetType)
    if (!parsed) {
      throw new Error(`Cannot get date from dateIn '${String(dateIn)}'`)
    }
    const { newMom, date } = parsed

    let weekNumber: number
    let startDate: Date
    let endDate: Date
    // This might be run from React side, where Calendar.* is not available.
    // If this happens, then instead offer the ISO week number.
    if (!Calendar || typeof Calendar !== 'object' || typeof Calendar.weekNumber !== 'function') {
      logDebug('NPdateTime::getNPWeekData', `NP's Calendar API functions are not available, so I will use moment instead. This doesn't know what your chosen first day of week is.`)
      const fallback = momentWeekFallback(newMom)
      weekNumber = fallback.weekNumber
      startDate = fallback.startDate
      endDate = fallback.endDate
    } else {
      weekNumber = Calendar.weekNumber(date)
      // Note: In some environments the Calendar API can return non-Date objects (e.g. {}) during early startup / WebView contexts.
      // In WebView, startOfWeek/endOfWeek often return Thenables (Promises) that sync code cannot await.
      // Treat both as equivalent to Calendar being unavailable and fall back to moment-based week boundaries.
      // For WebView callers that can await, use getNPWeekDataBridged() instead.
      startDate = Calendar.startOfWeek(date)
      endDate = Calendar.endOfWeek(date)
      const startIsThenable = isThenable(startDate)
      const endIsThenable = isThenable(endDate)
      const weekNumberIsThenable = isThenable(weekNumber)
      if (startIsThenable || endIsThenable || weekNumberIsThenable || !dt.isValidDateObject(startDate) || !dt.isValidDateObject(endDate)) {
        // Thenables are expected in WebView - fall back quietly. Warn only for unexpected invalid objects.
        if (!startIsThenable && !endIsThenable && !weekNumberIsThenable) {
          logWarn('NPdateTime::getNPWeekData', `Calendar returned invalid week boundaries (start=${String(startDate)} end=${String(endDate)}), falling back to moment week boundaries`)
        }
        const fallback = momentWeekFallback(newMom)
        weekNumber = fallback.weekNumber
        startDate = fallback.startDate
        endDate = fallback.endDate
      }
    }

    return composeNotePlanWeekInfo(weekNumber, startDate, endDate, date)
  } catch (err) {
    logError('NPdateTime::getNPWeekData', err.message)
    return null
  }
}

/**
 * Async variant of getNPWeekData() for WebView / HTML contexts where Calendar.* bridge calls
 * return Thenables (Promises) that must be awaited before the real Date or week number is available.
 *
 * Why this exists:
 * - Sync getNPWeekData() cannot await bridge Promises, so it falls back to moment week boundaries.
 * - Moment uses locale week start (often Sunday), which may not match the user's NotePlan setting.
 * - Calendar.weekNumber serializes as a number and is usable after await.
 * - Calendar.startOfWeek / endOfWeek Date returns often arrive as `{}` (no enumerable props) or ISO strings.
 * - When boundaries are unusable, keep Calendar's weekNumber and reconstruct start/end from firstDayOfWeek.
 * - Full moment fallback only when weekNumber itself is not a number.
 *
 * Use from async code paths (NPDateStrings, Dashboard startup refresh). Plugin-side sync code
 * should keep using getNPWeekData().
 *
 * @param {string | Date} dateIn - same as getNPWeekData()
 * @param {number} offsetIncrement - same as getNPWeekData()
 * @param {string} offsetType - same as getNPWeekData()
 * @returns {Promise<NotePlanWeekInfo | null>}
 */
export async function getNPWeekDataBridged(
  dateIn: string | Date = new Date(),
  offsetIncrement: number = 0,
  offsetType: string = 'week',
): Promise<NotePlanWeekInfo | null> {
  try {
    const parsed = parseInputForNPWeek(dateIn, offsetIncrement, offsetType)
    if (!parsed) {
      throw new Error(`Cannot get date from dateIn '${String(dateIn)}'`)
    }
    const { newMom, date } = parsed

    if (!Calendar || typeof Calendar !== 'object' || typeof Calendar.weekNumber !== 'function') {
      logDebug('NPdateTime::getNPWeekDataBridged', `Calendar API not available; using moment week boundaries`)
      const fallback = momentWeekFallback(newMom)
      return composeNotePlanWeekInfo(fallback.weekNumber, fallback.startDate, fallback.endDate, date)
    }

    // Each Calendar call may return a Thenable. awaitBridgedValue unwraps one level (Promise or { then }).
    const weekNumber = await awaitBridgedValue(Calendar.weekNumber(date))
    if (typeof weekNumber !== 'number') {
      logWarn(
        'NPdateTime::getNPWeekDataBridged',
        `Calendar returned invalid weekNumber after await (${String(weekNumber)}); falling back to moment week boundaries`,
      )
      const fallback = momentWeekFallback(newMom)
      return composeNotePlanWeekInfo(fallback.weekNumber, fallback.startDate, fallback.endDate, date)
    }

    let startDate: Date
    let endDate: Date
    if (
      !calendarWeekBoundariesUnusable &&
      typeof Calendar.startOfWeek === 'function' &&
      typeof Calendar.endOfWeek === 'function'
    ) {
      const coercedStart = coerceBridgedDate(await awaitBridgedValue(Calendar.startOfWeek(date)))
      const coercedEnd = coerceBridgedDate(await awaitBridgedValue(Calendar.endOfWeek(date)))
      if (coercedStart instanceof Date && coercedEnd instanceof Date && dt.isValidDateObject(coercedStart) && dt.isValidDateObject(coercedEnd)) {
        startDate = coercedStart
        endDate = coercedEnd
      } else {
        calendarWeekBoundariesUnusable = true
        const reconstructed = await reconstructWeekBoundariesFromPreference(date, weekNumber)
        startDate = reconstructed.startDate
        endDate = reconstructed.endDate
      }
    } else {
      const reconstructed = await reconstructWeekBoundariesFromPreference(date, weekNumber)
      startDate = reconstructed.startDate
      endDate = reconstructed.endDate
    }

    return composeNotePlanWeekInfo(weekNumber, startDate, endDate, date)
  } catch (err) {
    logError('NPdateTime::getNPWeekDataBridged', err.message)
    return null
  }
}

/**
 * Get all the month details for a given unhyphenated|hyphenated(ISO8601) date string or a Date object
 * Note: Returns results in local timezone (which is good), but make sure you expect that!
 * Note: doesn't use NP API calls, but lives here alongside other very related functions that do
 * @param {string | Date} dateIn
 * @param {number} offsetIncrement (optional) - number of days|weeks|month to add (or negative=subtract) to date (default: 0)
 * @param {string} offsetType (optional) - the increment to add/subtract: 'day'|'week'|'month'|'year' (default: 'month'
 * @returns {
    monthIndex: number; /* 0-indexed
    monthString: number; e.g. 2022-01 (1-indexed)
    startDate: Date; // start of month (date object in your local timezone -- could be another day in GMT)
    endDate: Date; // end of month (date object in your local timezone -- could be another day in GMT)
}
  * @tests in jest file
 */
export function getMonthData(dateIn: string | Date = new Date(), offsetIncrement: number = 0, offsetType: string = 'month'): NotePlanMonthInfo | null {
  let dateStrFormat = 'YYYY-MM-DD',
    newMom
  if (typeof dateIn === 'string') {
    if (new RegExp(dt.RE_YYYYMMDD_DATE).test(dateIn)) dateStrFormat = 'YYYYMMDD'
    if (new RegExp(dt.RE_NP_MONTH_SPEC).test(dateIn)) dateStrFormat = 'YYYY-MM'
    newMom = moment(dateIn, dateStrFormat).add(offsetIncrement, offsetType)
  } else {
    newMom = moment(dateIn).add(offsetIncrement, offsetType)
  }
  if (newMom) {
    const monthIndex = newMom.month()
    const monthString = newMom.format('YYYY-MM')
    const startDate = newMom.startOf('month').toDate()
    const endDate = newMom.endOf('month').toDate()

    return { monthIndex, monthString, startDate, endDate }
  }
  return null
}

/**
 * Get all the quarter details for a given unhyphenated|hyphenated(ISO8601) date string or a Date object
 * Note: Returns results in local timezone (which is good), but make sure you expect that!
 * Note: doesn't use NP API calls, but lives here alongside other very related functions that do
 * @param {string | Date} dateIn
 * @param {number} offsetIncrement (optional) - number of days|weeks|month to add (or negative=subtract) to date (default: 0)
 * @param {string} offsetType (optional) - the increment to add/subtract: 'day'|'week'|'month'|'year' (default: 'quarter'
 * @returns {
  quarterIndex: number  0-indexed ,
  quarterString: number 2022-Q1 (1-indexed) ,
  startDate: Date,
  endDate: Date,
}
  * @tests in jest file
 */
export function getQuarterData(dateIn: string | Date = new Date(), offsetIncrement: number = 0, offsetType: string = 'quarter'): NotePlanQuarterInfo | null {
  let dateStrFormat = 'YYYY-[Q]Q',
    newMom
  if (typeof dateIn === 'string') {
    if (new RegExp(dt.RE_YYYYMMDD_DATE).test(dateIn)) dateStrFormat = 'YYYYMMDD'
    if (new RegExp(dt.RE_DATE).test(dateIn)) dateStrFormat = 'YYYY-MM-DD'
    if (new RegExp(dt.RE_NP_QUARTER_SPEC).test(dateIn)) dateStrFormat = 'YYYY-[Q]Q'
    newMom = moment(dateIn, dateStrFormat).add(offsetIncrement, offsetType)
  } else {
    newMom = moment(dateIn).add(offsetIncrement, offsetType)
  }
  if (newMom) {
    const quarterIndex = newMom.quarter()
    const quarterString = newMom.format('YYYY-[Q]Q')
    const startDate = newMom.startOf('quarter').toDate()
    const endDate = newMom.endOf('quarter').toDate()

    return { quarterIndex, quarterString, startDate, endDate }
  }
  return null
}

/**
 * Get all the year details for a given unhyphenated|hyphenated(ISO8601) date string or a Date object
 * Note: Returns results in local timezone (which is good), but make sure you expect that!
 * Note: doesn't use NP API calls, but lives here alongside other very related functions that do
 * @param {string | Date} dateIn
 * @param {number} offsetIncrement (optional) - number of days|weeks|month to add (or negative=subtract) to date (default: 0)
 * @param {string} offsetType (optional) - the increment to add/subtract: 'day'|'week'|'month'|'year' (default: 'month'
 * @returns {
  yearString: number /* 2022 ,
  startDate: Date,
  endDate: Date,
  }
  * @tests in jest file
*/
export function getYearData(dateIn: string | Date = new Date(), offsetIncrement: number = 0, offsetType: string = 'year'): NotePlanYearInfo | null {
  let dateStrFormat = 'YYYY',
    newMom
  if (typeof dateIn === 'string') {
    if (new RegExp(dt.RE_YYYYMMDD_DATE).test(dateIn)) dateStrFormat = 'YYYYMMDD'
    if (new RegExp(dt.RE_DATE).test(dateIn)) dateStrFormat = 'YYYY-MM-DD'
    if (new RegExp(dt.RE_NP_MONTH_SPEC).test(dateIn)) dateStrFormat = 'YYYY-MM'
    newMom = moment(dateIn, dateStrFormat).add(offsetIncrement, offsetType)
  } else {
    newMom = moment(dateIn).add(offsetIncrement, offsetType)
  }
  if (newMom) {
    const yearString = newMom.format('YYYY')
    const startDate = newMom.startOf('year').toDate()
    const endDate = newMom.endOf('year').toDate()

    return { yearString, startDate, endDate }
  }
  return null
}

/**
 * Get the first date in a period, given a NotePlan date string (e.g. '2022-01-01', '2022-W01', '2022-Q1', '2022'), or 'today'.
 * If the date string is already a day date, it will be returned as is.
 * If the date string starts with '>' then it will be trimmed off.
 * TODO: can/should this move to dateTime.js?
 * @param {string} NPDateStringIn - NotePlan date string (or 'today')
 * @returns {string} - the first date in the period
 * @tests in jest file
 */
export function getFirstDateInPeriod(NPDateStringIn: string): string {
  try {
    if (!NPDateStringIn || NPDateStringIn === '') {
      throw new Error(`Input param NPDateStringIn is undefined or empty.`)
    }
    let NPDateString = NPDateStringIn
    if (NPDateString.startsWith('>')) {
      NPDateString = NPDateString.slice(1)
    }
    let firstDateStr = ''
    if (NPDateString === 'today') {
      firstDateStr = dt.todaysDateISOString
    } else if (dt.isDailyDateStr(NPDateString)) {
      // logDebug('getFirstDateInPeriod', `'${NPDateString}' was already a day date`)
      firstDateStr = NPDateString
    } else {
      // It's not a day date, so need to convert to one. Take the first day of the week/month/quarter/year.
      let NPInfo: NotePlanWeekInfo | NotePlanMonthInfo | NotePlanQuarterInfo | NotePlanYearInfo | null
      if (dt.isWeeklyDateStr(NPDateString)) {
        NPInfo = getNPWeekData(NPDateString)
      } else if (dt.isMonthlyDateStr(NPDateString)) {
        NPInfo = getMonthData(NPDateString)
      } else if (dt.isQuarterlyDateStr(NPDateString)) {
        NPInfo = getQuarterData(NPDateString)
      } else if (dt.isYearlyDateStr(NPDateString)) {
        NPInfo = getYearData(NPDateString)
      } else {
        throw new Error(`unexpected date format ${NPDateString}, so won't use it`)
      }
      firstDateStr = NPInfo && NPInfo.startDate ? dt.hyphenatedDateString(NPInfo?.startDate) : ''
    }
    // logDebug('getFirstDateInPeriod', `first date of ${NPDateString} = '${firstDateStr}'`)
    return firstDateStr
  } catch (err) {
    logError('getFirstDateInPeriod', err.message)
    return '(error)'
  }
}

/**
 * Get the last date in a period, given a NotePlan date string (e.g. '2022-01-01', '2022-W01', '2022-Q1', '2022'), or 'today'.
 * If the date string is already a day date, it will be returned as is.
 * If the date string starts with '>' then it will be trimmed off.
 * @param {string} NPDateStringIn - NotePlan date string (or 'today')
 * @returns {string} - the last date in the period
 * @tests in jest file
 */
export function getLastDateInPeriod(NPDateStringIn: string): string {
  try {
    let NPDateString = NPDateStringIn
    if (NPDateString.startsWith('>')) {
      NPDateString = NPDateString.slice(1)
    }
    let lastDateStr = ''
    if (NPDateString === 'today') {
      lastDateStr = dt.todaysDateISOString
    } else if (dt.isDailyDateStr(NPDateString)) {
      // logDebug('getLastDateInPeriod', `'${NPDateString}' was already a day date`)
      lastDateStr = NPDateString
    } else {
      // It's not a day date, so need to convert to one. Take the first day of the week/month/quarter/year.
      let NPInfo: NotePlanWeekInfo | NotePlanMonthInfo | NotePlanQuarterInfo | NotePlanYearInfo | null
      if (dt.isWeeklyDateStr(NPDateString)) {
        NPInfo = getNPWeekData(NPDateString)
      } else if (dt.isMonthlyDateStr(NPDateString)) {
        NPInfo = getMonthData(NPDateString)
      } else if (dt.isQuarterlyDateStr(NPDateString)) {
        NPInfo = getQuarterData(NPDateString)
      } else if (dt.isYearlyDateStr(NPDateString)) {
        NPInfo = getYearData(NPDateString)
      } else {
        throw new Error(`unexpected date format ${NPDateString}, so won't use it`)
      }
      lastDateStr = NPInfo && NPInfo.endDate ? dt.hyphenatedDateString(NPInfo?.endDate) : ''
    }
    // logDebug('getLastDateInPeriod', `last date of ${NPDateString} = '${lastDateStr}'`)
    return lastDateStr
  } catch (err) {
    logError('getLastDateInPeriod', err.message)
    return '(error)'
  }
}

/**
 * Get upcoming date string options for use in chooseOption
 * Note: the day-specific version of this function is in ./dateTime (getDateOptions)
 * Builds weeks via getNPWeekData(now, i) so that "this week" and "next week" respect
 * NotePlan's "Start Week On" setting (eachWeekOfInterval uses Sunday by default and caused bugs).
 * @author: @dwertheimer
 */
export function getWeekOptions(): $ReadOnlyArray<{ label: string, value: string }> {
  const now = new moment().toDate() // use moment instead of `new Date` to ensure we get a date in the local timezone
  const formats = {
    withDay: ' (EEE, yyyy-MM-dd)',
    noDay: 'yyyy-MM-dd',
    arrowDay: '>yyyy-MM-dd',
    arrowISOWeek: '>yyyy[W]II',
  }
  // Build weeks using getNPWeekData(now, i) so boundaries match NotePlan's week start (Sunday/Monday/etc.)
  const weeksCount = 26 // ~6 months of weekly options
  const weekOpts = []
  for (let i = 0; i < weeksCount; i++) {
    const weekData = getNPWeekData(now, i, 'week')
    if (weekData) {
      const start = weekData.startDate
      const end = weekData.endDate
      const arrowWeek = `>${weekData.weekString}`
      const arrowWeekLabel = `>${weekData.weekString} Weekly Note`
      weekOpts.push({
        label: `${arrowWeekLabel} (${format(start, formats.noDay)} - ${format(end, formats.noDay)})`,
        value: arrowWeek,
      })
    }
  }
  if (weekOpts?.length >= 2 && weekOpts[0]?.label && weekOpts[1]?.label) {
    const extras = [
      { ...weekOpts[0], label: `>thisweek (${weekOpts[0].label})` },
      { ...weekOpts[1], label: `>nextweek (${weekOpts[1].label})` },
    ]
    return [...extras, ...weekOpts]
  }
  return []
}

/**
 * Return relative string version of difference between date and today, using locale-aware formatting provided by moment library, as picked up by NP environment.
 * Returns just the most significant unit ("in 2 months", "a week ago" etc.)
 * Note: uses the moment library (instead of my original), but if 'useShortStyle' set then tweaks output slightly (in English), to match my original.
 * Note: non-locale original version at dateTime::relativeDateFromNumber()
 * @author @jgclark
 * @param {number} diffIn - number of days difference (positive or negative)
 * @param {boolean?} shortStyle?
 * @returns {string} - relative date string in locale picked up from NP environment (e.g. today, 3w ago, 2m, 4y ago.)
 */
export function localeRelativeDateFromNumber(diffIn: number, useShortStyle: boolean = false): string {
  if (diffIn == null || diffIn === undefined || isNaN(diffIn)) {
    logWarn('NPdateTime / localeRelativeDateFromNumber', `diffIn param is undefined`)
    return 'unknown date'
  }
  // Set locale for moment from NP environment
  setMomentLocaleFromEnvironment()
  const todayMom = moment().startOf('day')
  let output = diffIn < 0 ? todayMom.add(diffIn, 'days').fromNow() : diffIn === 0 ? 'today' : todayMom.add(diffIn, 'days').fromNow()
  output = output.replace(/month[s]/, 'mon') // shorten 'months' -> 'mon' (in English)
  if (useShortStyle) {
    // Shorten output (in English)
    output = output
      .replace(/ year[s]/, 'y')
      .replace(/ month[s]/, 'm')
      .replace(/ week[s]/, 'w')
      .replace(/ day[s]/, 'd')
  }
  // logDebug('NPdateTime / localeRelativeDateFromNumber', `--> ${output}`)
  return output
}

/** 
 * Local Copy of the type RelativeDate from helpers/react/dateStrings.js
 * WARNING: Deprecated, along with its associated function. Use helpers/dateStrings.js instead.
 */
type RelativeDateWithNote = {
  relName: string,
  dateStr: string,
  note: ?TNote,
}

/**
 * Relative week names and their week offsets used by getRelativeDates() and refreshRelativeDatesISOCache().
 * NP week numbering can differ from ISO/moment, so offsets go through getNPWeekData() / getNPWeekDataBridged().
 *
 * @returns {Array<{ offset: number, relName: string }>}
 */
function getRelativeWeekOffsetEntries(): Array<{ offset: number, relName: string }> {
  const entries: Array<{ offset: number, relName: string }> = [
    { offset: 0, relName: 'this week' },
    { offset: -1, relName: 'last week' },
    { offset: 1, relName: 'next week' },
  ]
  for (let i = -11; i < -1; i++) {
    entries.push({ offset: i, relName: `${-i} weeks ago` })
  }
  for (let i = 2; i < 11; i++) {
    entries.push({ offset: i, relName: `${i} weeks' time` })
  }
  return entries
}

/**
 * WARNING: DEPRECATED: This function is deprecated from NP v3.21. Use helpers/NPDateStrings.js instead, as that now uses the NotePlan API if available, or falls back to a simpler implementation if not available.
 * Note: This should really now be called getRelativeDatesWithNotes(), as it returns the note objects; the type name is now correct at least, to flag this.
 * 
 * Get array of dates relative to today for day, week and month. Returns a list of objects with the following properties:
 * - relName: string - the relative date name (e.g. 'today', 'yesterday', 'in 2 days', 'this week', 'last week', 'next week', 'this month', 'last month', 'next month', 'this quarter', 'last quarter', 'next quarter')
 * - dateStr: string - the date string in the format of the note title (e.g. '2025-01-01', '2025-01-02', '2025-01-03', '2025-01-04', '2025-01-05', '2025-01-06', '2025-01-07', '2025-01-08', '2025-01-09', '2025-01-10')
 * - note: TNote - the note object for the relative date (if available)
 *
 * @author @jgclark
 * @param {boolean?} useISODailyDates? - if true, use ISO daily dates (e.g. '2025-01-01') instead of NP filename-style dates (e.g. '20250101')
 * @returns {Array<RelativeDate>} relative date name, relative date string, TNote for that relative date
 */
export function getRelativeDates(useISODailyDates: boolean = false): Array<RelativeDateWithNote> {
  try {
    const relativeDates = []
    const todayMom = moment()

    logDebug('NPdateTime::getRelativeDates', `Starting, with typeof DataStore = ${typeof DataStore}`)
    if (!DataStore || typeof DataStore !== 'object') {
      // logDebug('NPdateTime::getRelativeDates', `NP DataStore functions are not available, so returning an empty set.`)
      return []
    }
    // DataStore exists but calendarNoteByDateString can be undefined in WebView or when invoked across plugins
    // console.log(`typeof DataStore.calendarNoteByDateString = '${(typeof DataStore.calendarNoteByDateString)}'`)
    if (typeof DataStore.calendarNoteByDateString !== 'function') {
      logWarn('NPdateTime::getRelativeDates', `NP DataStore.calendarNoteByDateString function is not available, so returning an empty set. Look at using helpers/NPDateStrings.js instead?`)
      return []
    }

    // Calculate relative dates. Remember to clone todayMom first as moments aren't immutable!
    // Days
    let thisDateStr = moment(todayMom).format(useISODailyDates ? dt.MOMENT_FORMAT_NP_ISO : dt.MOMENT_FORMAT_NP_DAY)
    relativeDates.push({ relName: 'today', dateStr: thisDateStr, note: DataStore.calendarNoteByDateString(thisDateStr) })
    thisDateStr = moment(todayMom).subtract(1, 'days').startOf('day').format(useISODailyDates ? dt.MOMENT_FORMAT_NP_ISO : dt.MOMENT_FORMAT_NP_DAY)
    relativeDates.push({ relName: 'yesterday', dateStr: thisDateStr, note: DataStore.calendarNoteByDateString(thisDateStr) })
    thisDateStr = moment(todayMom).add(1, 'days').startOf('day').format(useISODailyDates ? dt.MOMENT_FORMAT_NP_ISO : dt.MOMENT_FORMAT_NP_DAY)
    relativeDates.push({ relName: 'tomorrow', dateStr: thisDateStr, note: DataStore.calendarNoteByDateString(thisDateStr) })
    for (let i = 6; i > 1; i--) {
      thisDateStr = moment(todayMom).subtract(i, 'days').startOf('day').format(useISODailyDates ? dt.MOMENT_FORMAT_NP_ISO : dt.MOMENT_FORMAT_NP_DAY)
      relativeDates.push({ relName: `${i} days ago`, dateStr: thisDateStr, note: DataStore.calendarNoteByDateString(thisDateStr) })
    }
    for (let i = 2; i < 7; i++) {
      thisDateStr = moment(todayMom).add(i, 'days').startOf('day').format(useISODailyDates ? dt.MOMENT_FORMAT_NP_ISO : dt.MOMENT_FORMAT_NP_DAY)
      relativeDates.push({ relName: `in ${i} days`, dateStr: thisDateStr, note: DataStore.calendarNoteByDateString(thisDateStr) })
    }

    // Weeks
    // Note: can't start with moment as NP weeks count differently
    const addRelativeWeek = (relName: string, offset: number = 0): void => {
      const thisNPWeekInfo: ?NotePlanWeekInfo = getNPWeekData(new Date(), offset)
      if (!thisNPWeekInfo || !thisNPWeekInfo.weekString) {
        logWarn('NPdateTime::getRelativeDates', `Couldn't calculate '${relName}' (offset=${String(offset)}), skipping`)
        return
      }
      const weekStr = thisNPWeekInfo.weekString
      relativeDates.push({ relName, dateStr: weekStr, note: DataStore.calendarNoteByDateString(weekStr) })
    }
    addRelativeWeek('this week', 0)
    addRelativeWeek('last week', -1)
    addRelativeWeek('next week', 1)
    for (const { offset, relName } of getRelativeWeekOffsetEntries()) {
      if (offset < -1 || offset > 1) {
        addRelativeWeek(relName, offset)
      }
    }

    // Months
    for (let i = -12; i < -1; i++) {
      thisDateStr = moment(todayMom).add(i, 'months').startOf('month').format(dt.MOMENT_FORMAT_NP_MONTH)
      relativeDates.push({ relName: `${-i} months ago`, dateStr: thisDateStr, note: DataStore.calendarNoteByDateString(thisDateStr) })
    }
    thisDateStr = moment(todayMom).subtract(1, 'month').startOf('month').format(dt.MOMENT_FORMAT_NP_MONTH)
    relativeDates.push({ relName: 'last month', dateStr: thisDateStr, note: DataStore.calendarNoteByDateString(thisDateStr) })
    thisDateStr = moment(todayMom).startOf('month').format(dt.MOMENT_FORMAT_NP_MONTH)
    relativeDates.push({ relName: 'this month', dateStr: thisDateStr, note: DataStore.calendarNoteByDateString(thisDateStr) })
    thisDateStr = moment(todayMom).add(1, 'month').startOf('month').format(dt.MOMENT_FORMAT_NP_MONTH)
    relativeDates.push({ relName: 'next month', dateStr: thisDateStr, note: DataStore.calendarNoteByDateString(thisDateStr) })
    for (let i = 2; i < 12; i++) {
      thisDateStr = moment(todayMom).add(i, 'months').startOf('month').format(dt.MOMENT_FORMAT_NP_MONTH)
      relativeDates.push({ relName: `${i} months' time`, dateStr: thisDateStr, note: DataStore.calendarNoteByDateString(thisDateStr) })
    }

    // Quarters
    for (let i = -4; i < -1; i++) {
      thisDateStr = moment(todayMom).add(i, 'quarters').startOf('quarter').format(dt.MOMENT_FORMAT_NP_QUARTER)
      relativeDates.push({ relName: `${-i} quarters ago`, dateStr: thisDateStr, note: DataStore.calendarNoteByDateString(thisDateStr) })
    }
    thisDateStr = moment(todayMom).subtract(1, 'quarter').startOf('quarter').format(dt.MOMENT_FORMAT_NP_QUARTER)
    relativeDates.push({ relName: 'last quarter', dateStr: thisDateStr, note: DataStore.calendarNoteByDateString(thisDateStr) })
    thisDateStr = moment(todayMom).startOf('quarter').format(dt.MOMENT_FORMAT_NP_QUARTER)
    relativeDates.push({ relName: 'this quarter', dateStr: thisDateStr, note: DataStore.calendarNoteByDateString(thisDateStr) })
    thisDateStr = moment(todayMom).add(1, 'quarter').startOf('quarter').format(dt.MOMENT_FORMAT_NP_QUARTER)
    relativeDates.push({ relName: 'next quarter', dateStr: thisDateStr, note: DataStore.calendarNoteByDateString(thisDateStr) })
    for (let i = 2; i < 5; i++) {
      thisDateStr = moment(todayMom).add(i, 'quarters').startOf('quarter').format(dt.MOMENT_FORMAT_NP_QUARTER)
      relativeDates.push({ relName: `${i} quarters' time`, dateStr: thisDateStr, note: DataStore.calendarNoteByDateString(thisDateStr) })
    }

    // for (const rd of relativeDates) {
    //   const noteTitle = (rd.note) ? displayTitle(rd.note) : '(error)'
    //   logDebug('getRelativeDates', `${rd.relName ?? ''}: ${rd.dateStr ?? ''} / ${noteTitle}`)
    // }
    return relativeDates
  } catch (err) {
    logError('getRelativeDates', `${err.name}: ${err.message}`)
    return [] // for completeness
  }
}

// Lazy ISO relative-dates cache for sync helpers (getDateStrFromRelativeDateString, displayTitleWithRelDate).
// Do NOT build at module import: in WebView, Calendar.* may return Thenables or {} during early startup.
// First sync access uses getNPWeekData() (moment fallback for weeks). refreshRelativeDatesISOCache()
// re-applies week entries via getNPWeekDataBridged() once the Calendar bridge is ready.
let relativeDatesISOCache: ?Array<RelativeDateWithNote> = null
let relativeDatesISOCacheVersion: number = 0

/**
 * Ensure the ISO relative-dates cache exists (lazy, sync). Week entries may use moment fallback until refreshed.
 *
 * @returns {Array<RelativeDateWithNote>}
 */
function ensureRelativeDatesISOCache(): Array<RelativeDateWithNote> {
  if (relativeDatesISOCache == null) {
    relativeDatesISOCache = getRelativeDates(true)
  }
  return relativeDatesISOCache
}

/**
 * Read the lazy ISO relative-dates cache. Prefer this over calling getRelativeDates(true) directly
 * so all consumers share the same cache (and any refresh from refreshRelativeDatesISOCache()).
 *
 * @returns {Array<RelativeDateWithNote>}
 */
export function getRelativeDatesISOCache(): Array<RelativeDateWithNote> {
  return ensureRelativeDatesISOCache()
}

/**
 * Monotonic version counter bumped when refreshRelativeDatesISOCache() updates week entries.
 * Consumers with their own short-lived cache (e.g. noteChooserFilenameResolve) can invalidate on change.
 *
 * @returns {number}
 */
export function getRelativeDatesISOCacheVersion(): number {
  return relativeDatesISOCacheVersion
}

/**
 * Re-apply week entries in the ISO relative-dates cache using async Calendar bridge (getNPWeekDataBridged).
 * Call from WebView after mount when Calendar Thenables have had time to resolve.
 * Day/month/quarter entries are left unchanged; only week relNames are updated.
 *
 * @returns {Promise<void>}
 */
export async function refreshRelativeDatesISOCache(): Promise<void> {
  const cache = ensureRelativeDatesISOCache()
  let refreshedCount = 0
  for (const { offset, relName } of getRelativeWeekOffsetEntries()) {
    const weekInfo = await getNPWeekDataBridged(new Date(), offset)
    if (!weekInfo?.weekString) {
      logWarn('NPdateTime::refreshRelativeDatesISOCache', `Couldn't refresh '${relName}' (offset=${String(offset)}), leaving existing cache entry`)
      continue
    }
    const note =
      typeof DataStore !== 'undefined' && DataStore && typeof DataStore.calendarNoteByDateString === 'function'
        ? DataStore.calendarNoteByDateString(weekInfo.weekString)
        : null
    const entry: RelativeDateWithNote = { relName, dateStr: weekInfo.weekString, note }
    const idx = cache.findIndex((rd) => rd.relName === relName)
    if (idx >= 0) {
      cache[idx] = entry
    } else {
      cache.push(entry)
    }
    refreshedCount++
  }
  relativeDatesISOCache = cache
  relativeDatesISOCacheVersion++
  logDebug('NPdateTime::refreshRelativeDatesISOCache', `Refreshed ${String(refreshedCount)} week entries via Calendar bridge (cache version ${String(relativeDatesISOCacheVersion)})`)
}

/**
 * Get the date string (YYYY-MM-DD etc.) from a relative date string (e.g. 'today', 'tomorrow', 'yesterday', 'this week', 'next week', 'last week', 'this month', 'next month', 'last month', 'this year', 'next year', 'last year').
 * If there's no match, returns an empty string.
 * @param {string} relDateStr
 * @returns {string}
 */
export function getDateStrFromRelativeDateString(relDateStr: string): string {
  for (const rd of ensureRelativeDatesISOCache()) {
    if (relDateStr === rd.relName) {
      return rd.dateStr
    }
  }
  return ''
}

/**
 * V2 of displayTitle that optionally adds the relative date string after relevant calendar note titles, to make it easier to spot last/this/next D/W/M/Q
 * Note: that this returns ISO title for daily notes (YYYY-MM-DD) not the one from the filename. This is different from the original displayTitle.
 * Note: Developed from simpler version in helpers/general.js, but needed here anyway to avoid a circular dependency
 * @param {CoreNoteFields} noteIn
 * @param {boolean} showRelativeDates? (default: true)
 * @param {boolean} showFolderPath? (default: false)
 * @returns {string}
 */
export function displayTitleWithRelDate(
  noteIn: CoreNoteFields,
  showRelativeDates: boolean = true,
  showFolderPath: boolean = false,
): string {
  if (noteIn.type === 'Calendar') {
    let calNoteTitle = dt.getDateStringFromCalendarFilename(noteIn.filename, true) ?? '(error)'
    if (showRelativeDates) {
      for (const rd of ensureRelativeDatesISOCache()) {
        if (calNoteTitle === rd.dateStr) {
          // logDebug('displayTitleWithRelDate',`Found match with ${rd.dateStr} => ${rd.relName}`)
          calNoteTitle = `${rd.dateStr}\t(${rd.relName})`
          break
        }
      }
    }
    return calNoteTitle
  } else {
    return showFolderPath ? getDisplayTitleAndPathForRegularNote(noteIn) : noteIn.title ?? '(error)'
  }
}

/**
 * Return rough relative string version of difference between 'dateStrA' date and 'dateStrB' (or if not given, today).
 * Returns a short code (e.g. "0d" = today, "-3w", "2m", "-4y" etc.) for the most significant unit (year, month, week, day).
 * FIXME: doesn't do the expected thing for weeks yet (the usual problem of NP weeks being different from ISO/moment weeks)
 * @author @jgclark
 * @param {string} dateStrA - date to calculate relative for (in NP display form)
 * @param {string?} dateStrBIn - day to calculate relative to (in YYYY-MM-DD) -- if not given, defaults to today
 * @returns {[string, string]} - [relative date code (e.g. "0d" = today, "-3w", "2m", "-4y" etc.), relative date string (e.g. "last month")]
 */
export function getShortOffsetDateFromDateString(dateStrA: string, dateStrBIn: string = ''): [string, string] {
  try {
    if (!dt.isValidCalendarNoteTitleStr(dateStrA)) {
      throw new Error(`${dateStrA} doesn't seem to be a valid NP date`)
    }
    const dateStrB = dateStrBIn === '' ? dt.todaysDateISOString : dateStrBIn
    if (!dt.isDailyDateStr(dateStrB)) {
      throw new Error(`${dateStrB} doesn't seem to be a valid YYYY-MM-DD date`)
    }

    let codeStr = ''
    let periodStr = '?'
    let diff = NaN
    const momB = dateStrB !== '' ? moment(dateStrB) : moment()
    logDebug('NPdateTime / getShortOffsetDateFromDateString', `Starting for ${dateStrA} relative to ${dateStrB}`)
    // Need to tailor it to date type of dateStr
    if (dt.isDailyDateStr(dateStrA)) {
      logDebug('NPdateTime / getShortOffsetDateFromDateString', `dailyNote`)
      const momA = moment(dateStrA)
      // diff = momB.startOf('day').diff(dateStrA, 'days')
      diff = momA.diff(momB.startOf('day'), 'days')
      codeStr = `${diff}d`
      periodStr = diff === -1 ? 'yesterday' : diff === 0 ? 'today' : diff === 1 ? 'tomorrow' : `${diff} days`
    } else if (dt.isWeeklyDateStr(dateStrA)) {
      // TODO:
      // const momA = moment(dateStrA, "YYYY-[W]WW") // not NP weeks, but as we're working with relative weeks it doesn't matter
      // diff = momB.startOf('week').diff(dateStrA, 'weeks')
      // const BISOSOW = getISODateStringFromYYYYMMDD(weekStartDateStr(dateStrB))
      // diff = momA.diff(moment(BISOSOW), 'weeks')

      // change to use moment not NP weeks, but as the output are relative weeks it doesn't matter
      const momA = moment(dateStrA, 'YYYY-[W]WW')
      const dateStrBToUse = dateStrB ?? dt.todaysDateISOString
      logDebug('dateTime / getShortOffsetDateFromDateString', dateStrBToUse)
      const BNPWeekData = getNPWeekData(dateStrBToUse)
      // clo(BNPWeekData, 'BNPWeekData')
      const momB = moment(BNPWeekData?.weekString, 'YYYY-[W]WW')
      diff = momA.diff(momB, 'weeks')
      logDebug('dateTime / getShortOffsetDateFromDateString', `weeklyNote with momA ${momA} and momB ${momB}`)
      codeStr = `${diff}w`
      periodStr = `${diff} weeks`
    } else if (dt.isMonthlyDateStr(dateStrA)) {
      logDebug('dateTime / getShortOffsetDateFromDateString', `monthlyNote`)
      const momA = moment(dateStrA, 'YYYY-MM')
      // diff = momB.startOf('month').diff(dateStrA, 'months')
      diff = momA.diff(momB.startOf('month'), 'months')
      codeStr = `${diff}m`
      periodStr = `${diff} months`
    } else if (dt.isQuarterlyDateStr(dateStrA)) {
      const momA = moment(dateStrA, 'YYYY-[Q]Q')
      logDebug('dateTime / getShortOffsetDateFromDateString', `quarterlyNote`)
      // diff = Math.floor(momB.startOf('quarter').diff(dateStrA, 'months')/3.0) // moment can't diff quarters
      diff = Math.floor(momA.diff(momB.startOf('quarter'), 'months') / 3.0) // moment can't diff quarters
      codeStr = `${diff}q`
      periodStr = `${diff} quarters`
    } else if (dt.isYearlyDateStr(dateStrA)) {
      const momA = moment(dateStrA, 'YYYY')
      logDebug('dateTime / getShortOffsetDateFromDateString', `yearlyNote`)
      // diff = momB.startOf('year').diff(dateStrA, 'years')
      diff = momA.diff(momB.startOf('year'), 'years')
      codeStr = `${diff}y`
      periodStr = `${diff} years`
    } else {
      throw new Error(`${dateStrA} doesn't seem to be a valid NP date`)
    }

    // Make periodStr more idiomatic where possible (in English!)
    if (periodStr[0] === '0') {
      periodStr = `this ${periodStr.slice(2, -1)}`
    } else if (periodStr.startsWith('1')) {
      periodStr = `next ${periodStr.slice(2, -1)}`
    } else if (periodStr.startsWith('-1')) {
      periodStr = `last ${periodStr.slice(3, -1)}`
    }

    logDebug('dateTime / getShortOffsetDateFromDateString', `--> ${codeStr} (${periodStr})`)
    return [codeStr, periodStr]
  } catch (e) {
    logError('dateTime / getShortOffsetDateFromDateString', e.message)
    return ['(error)', '(error)']
  }
}

/**
 * Get the display title and path for a regular note, with support for Teamspace notes.
 * @param {CoreNoteFields} noteIn
 * @returns {string}
 */
export function getDisplayTitleAndPathForRegularNote(noteIn: CoreNoteFields): string {
  if (noteIn.type === 'Calendar') {
    logError('getDisplayTitleAndPathForRegularNote', `Calendar note ${noteIn.filename} passed in`)
    return noteIn.filename
  }
  if (!noteIn.title) {
    logError('getDisplayTitleAndPathForRegularNote', `Regular note ${noteIn.filename} has no title`)
    return noteIn.filename
  }
  const title = noteIn.title
  let displayTitle = ''
  const possTeamspaceDetails = parseTeamspaceFilename(noteIn.filename)
  if (possTeamspaceDetails.isTeamspace) {
    const teamspaceName = possTeamspaceDetails.teamspaceID ? `[👥 ${getTeamspaceTitleFromID(possTeamspaceDetails.teamspaceID)}] ` : ''
    // const filenameToUse = possTeamspaceDetails.filename
    // const path = filenameToUse !== '' ? `${filenameToUse} / ` : ''
    let path = possTeamspaceDetails.filepath
    path = path !== '/' ? `${path} / ` : ''
    displayTitle = `${teamspaceName}${path}${title}`
  } else {
    const folder = getFolderFromFilename(noteIn.filename)
    const path = folder === '/' ? '' : `${folder} / `
    displayTitle = `${path}${title}`
  }
  return displayTitle
}

/**n
 * Returns the NP string representation of a Calendar note's date, from its filename. Covers daily to yearly notes.
 * @param {string} dateStr YYYYMMDD.md / YYYY-Wnn.txt / YYYY-mm.md etc. (some only from NP v3.7.2)
 * @returns {string} filename
 */
export function getCalendarFilenameFromDateString(dateStr: string): string {
  try {
    const usersNoteExtension = DataStore.defaultFileExtension
    // logDebug('gCFFDS', `for ${filename} ...`)
    if (
      dateStr.match(dt.RE_YYYYMMDD_DATE) ||
      dateStr.match(dt.RE_NP_WEEK_SPEC) ||
      dateStr.match(dt.RE_NP_MONTH_SPEC) ||
      dateStr.match(dt.RE_NP_QUARTER_SPEC) ||
      dateStr.match(dt.RE_NP_YEAR_SPEC)
    ) {
      return `${dateStr}.${usersNoteExtension}`
    } else {
      throw new Error(`Invalid dateStr: ${dateStr}`)
    }
  } catch (err) {
    logError('dateTime / getDateStringFromCalendarFilename', err.message)
    return '(invalid dateStr)' // for completeness
  }
}

export function getTimeRangeFromTimeBlockString(timeBlockStr: string): [string, string] {
  try {
    const parsedRanges: $ReadOnlyArray<ParsedTextDateRange> = Calendar.parseDateText(timeBlockStr)
    if (parsedRanges.length === 0) {
      throw new Error(`Couldn't find any time ranges`)
    }

    const firstRange = parsedRanges[0]
    const startStr = toLocaleTime(firstRange.start)
    const endStr = toLocaleTime(firstRange.end)
    // logDebug('getTimeRangeFromTimeBlockString', `Found times: ${startStr} / ${endStr} in time block '${timeBlockStr}'`)
    return [startStr, endStr]
  } catch (error) {
    logError('getTimeRangeFromTimeBlockString', `${error.message} from time block '${timeBlockStr}'`)
    return ['23:59', '23:59'] // report as being at end of day
  }
}

/**
 * Get the due date from paragraph content, or if none, then start of period of calendar note, or if a regular note, then empty string.
 * @param {TParagraph} p
 * @param {boolean} useISOFormatOutput? if true, then return the date in ISO YYYY-MM-DD format, otherwise YYYYMMDD format
 * @returns {string} date or empty string
 */
export function getDueDateOrStartOfCalendarDate(p: TParagraph, useISOFormatOutput: boolean = true): string {
  try {
    let dueDateStr = ''
    const hasDueDate = hasScheduledDate(p.content)
    if (hasDueDate) {
      // Get the first scheduled date from the content
      const dueDateMatch = p.content.match(RE_FIRST_SCHEDULED_DATE_CAPTURE)
      if (dueDateMatch) {
        dueDateStr = getFirstDateInPeriod(dueDateMatch[1])
      }
    } else {
      // If this is from a calendar note, then use that date instead
      // Note: hoisted to a local const, so the null check below survives the later property reads
      const thisNote = p.note
      if (!thisNote) {
        throw new Error(`No note found for para {${p.content}}`)
      }
      if (thisNote.type === 'Calendar' && thisNote.title) {
        const dueDate = getFirstDateInPeriod(thisNote.title)
        if (dueDate) {
          dueDateStr = dueDate
        }
      }
    }
    // logDebug('getDueDateOrStartOfCalendarDate', `dueDateStr: ${dueDateStr} in note ${note.filename}`)
    return useISOFormatOutput ? dueDateStr : dt.convertISODateFilenameToNPDayFilename(dueDateStr)
  } catch (error) {
    logError('getDueDateOrStartOfCalendarDate', error.message)
    return ''
  }
}

/**
 * Returns a YYYYMMDD string representation of a Calendar note's first date that it covers, from its filename (e.g. '2022-Q4.md' -> '20221001').
 * Note: see related getDateStringFromCalendarFilename().
 * WARNING: Probably not reliable as it relies on the Calendar note existing, I think.
 * @param {string} filename
 * @returns {string} YYYYMMDD for first date in period
 */
export function getDateStrForStartofPeriodFromCalendarFilename(filename: string): string {
  try {
    // Trying a shortcut way first: seems to work
    // logDebug('dateTime / gDSFSOPFCF', `for ${filename} ...`)
    const thisNote = DataStore.noteByFilename(filename, 'Calendar')
    if (thisNote && thisNote.date) {
      const dateOut = dt.YYYYMMDDDateStringFromDate(thisNote.date) ?? '(error)'
      // logDebug('gDSFSOPFCF', `-> ${dateOut}`)
      return dateOut
    } else {
      throw new Error(`Error in getting note.date from ${filename}`)
    }
  } catch (err) {
    logError('dateTime / gDSFSOPFCF', err.message)
    return '(invalid date)' // for completeness
  }
}

/**
 * Return rough relative string version of difference between date and today.
 * Don't return all the detail, but just the most significant unit (year, month, week, day)
 * If date is in the past then adds 'ago'.
 * @param {Date} date - calculate difference between this date and today
 * @return {string} - relative date string (e.g. today, 3w ago, 2m, 4y ago.)
 */
export function relativeDateFromDate(date: Date): string {
  // Wrapper to relativeDateFromNumber(), accepting JS date instead of number
  if (typeof Calendar !== 'undefined' && Calendar && typeof Calendar.unitsBetween === 'function') {
    const diff = Calendar.unitsBetween(date, new Date(), 'day')
    return dt.relativeDateFromNumber(diff)
  }
  // Fallback for environments where Calendar isn't available (e.g. WebView): approximate using moment day boundaries
  const diff = moment(date).startOf('day').diff(moment().startOf('day'), 'days')
  return dt.relativeDateFromNumber(diff)
}

/**
 * Format a Date as an ISO week string (YYYY-Wnn format).
 * Uses ISO 8601 week definition, which always starts on Monday.
 * TODO: Try to remove all uses of this, to respect user's start-of-week preference.
 * @param {Date} date - The date to format
 * @returns {string} Week string in format YYYY-Wnn
 */
function formatISOWeek(date: Date): string {
  const m = moment(date)
  const year = m.isoWeekYear()
  const week = m.isoWeek()
  return `${year}-W${week < 10 ? `0${week}` : week}`
}

/**
 * Format a Date as a week string (YYYY-Wnn format).
 * Uses NotePlan's Calendar API when available (respects user's week start preference), otherwise falls back to ISO 8601 week definition (always Monday start).
 * @param {Date} date - The date to format
 * @returns {string} Week string in format YYYY-Wnn
 */
export function formatNPWeek(date: Date): string {
  // Use NotePlan's Calendar API when available (respects user's week start preference)
  if (typeof Calendar !== 'undefined' && Calendar && typeof Calendar.weekNumber === 'function') {
    const weekNumber = Calendar.weekNumber(date)
    const startDate = Calendar.startOfWeek(date)
    const endDate = Calendar.endOfWeek(date)
    const startIsThenable = isThenable(startDate)
    const endIsThenable = isThenable(endDate)
    const weekNumberIsThenable = isThenable(weekNumber)
    if (startIsThenable || endIsThenable || weekNumberIsThenable || !dt.isValidDateObject(startDate) || !dt.isValidDateObject(endDate)) {
      // Thenables are expected in WebView - fall back quietly. Warn only for unexpected invalid objects.
      if (!startIsThenable && !endIsThenable && !weekNumberIsThenable) {
        logWarn('formatNPWeek', `Calendar returned invalid week boundaries (start=${String(startDate)} end=${String(endDate)}), falling back to ISO week`)
      }
      return formatISOWeek(date)
    }
    const weekStartYear = startDate.getFullYear()
    const weekEndYear = endDate.getFullYear()
    // Determine week year: if week spans year boundary, use end year for week 1, otherwise start year
    const weekYear = weekStartYear === weekEndYear ? weekStartYear : weekNumber === 1 ? weekEndYear : weekStartYear
    return `${weekYear}-W${weekNumber < 10 ? `0${weekNumber}` : weekNumber}`
  }
  // Fallback to ISO 8601 week definition (always Monday start)
  return formatISOWeek(date)
}


/**
 * Calculate an offset date of any date interval NP supports, and return _in whichever format was supplied_.
 * v5 method, using 'moment/min/moment-with-locales' library to avoid using NP calls, now extended to allow for Weekly, Monthly etc. strings as well.
 * WARNING: don't use when you want the output to be in week format, as the moment library doesn't understand different start-of-weeks. Use NPdateTime::getNPWeekData() instead.
 * Moment docs: https://momentjs.com/docs/#/get-set/
 * - 'baseDateIn' the base date as a string in any of the formats that NP supports: YYYY-MM-DD, YYYYMMDD (filename format), YYYY-Wnn, YYYY-MM, YYYY-Qn, YYYY.
 * - 'offsetInterval' of form +nn[bdwmq] or -nn[bdwmq], where 'b' is weekday (i.e. Monday - Friday in Europe and Americas)
 * - 'adaptOutputInterval' (optional). Options: 'shorter', 'longer', 'offset', 'base', 'day', 'week', 'month', 'quarter', 'year'
 * @author @jgclark with help from Cursor AI
 * 
 * @param {string} baseDateIn the base date as a string in any of the formats that NP supports: YYYY-MM-DD, YYYYMMDD (filename format), YYYY-Wnn, YYYY-MM, YYYY-Qn, YYYY.
 * @param {string} offsetInterval of form +nn[bdwmq] or -nn[bdwmq], where 'b' is weekday (i.e. Monday - Friday in Europe and Americas)
 * @param {string?} adaptOutputInterval. Options: 'shorter', 'longer', 'offset', 'base', 'day', 'week', 'month', 'quarter', 'year'
 * - 'shorter': keep the shorter of the two calendar types. E.g. a daily date + 1w -> daily date. Or '2023-07' + '2w' -> '2023-W28'.
 * - 'longer': use the longer of the two calendar types. E.g. a daily date + 1w -> weekly date.
 * - 'offset': keep type of the offsetInterval.
 * - 'base': (default)  keep the type of the base date.
 * - 'day', 'week', 'month', 'quarter', 'year': lock to that calendar type.
 * @returns {string} new date in the requested format
 * @tests - available in jest file (though not for the most recent adaptOutputInterval options)
 */
export function calcOffsetDateStr(baseDateIn: string, offsetInterval: string, adaptOutputInterval: string = 'base'): string {
  try {
    if (baseDateIn === '') {
      throw new Error('Empty baseDateIn string')
    }
    if (offsetInterval === '') {
      throw new Error('Empty offsetInterval string')
    }
    const offsetUnit = offsetInterval.charAt(offsetInterval.length - 1).toLowerCase() // get last character; b/B and W/w are the same unit
    // logDebug('dateTime / cODS', `Starting with ${adaptOutputInterval} adapt for ${baseDateIn} + ${offsetInterval}`)

    // calc offset date
    // (Note: library functions cope with negative nums, so just always use 'add' function)
    const offsetDate = dt.calcOffsetDate(baseDateIn, offsetInterval)
    if (!offsetDate) {
      throw new Error('Invalid return from calcOffsetDate()')
    }
    // Now decide how to format the new date.
    // Start with using baseDateIn's format
    const calendarTypeOrder = 'dbwmqy'
    let newDateStr = ''
    let baseDateMomentFormat = ''
    let baseDateUnit = ''
    if (baseDateIn.match(dt.RE_ISO_DATE)) {
      baseDateMomentFormat = dt.MOMENT_FORMAT_NP_ISO
      baseDateUnit = 'd'
    } else if (baseDateIn.match(dt.RE_YYYYMMDD_DATE)) {
      baseDateMomentFormat = dt.MOMENT_FORMAT_NP_DAY
      baseDateUnit = 'd'
    } else if (baseDateIn.match(dt.RE_NP_WEEK_SPEC)) {
      baseDateMomentFormat = dt.MOMENT_FORMAT_NP_WEEK
      baseDateUnit = 'w'
    } else if (baseDateIn.match(dt.RE_NP_MONTH_SPEC)) {
      // NB: test has to go after ISO check
      baseDateMomentFormat = dt.MOMENT_FORMAT_NP_MONTH
      baseDateUnit = 'm'
    } else if (baseDateIn.match(dt.RE_NP_QUARTER_SPEC)) {
      baseDateMomentFormat = dt.MOMENT_FORMAT_NP_QUARTER
      baseDateUnit = 'q'
    } else if (baseDateIn.match(dt.RE_NP_YEAR_SPEC)) {
      // NB: test has to go at end as it will match all longer formats
      baseDateMomentFormat = dt.MOMENT_FORMAT_NP_YEAR
      baseDateUnit = 'y'
    } else {
      throw new Error('Invalid date string')
    }
    // Format base date type
    // Always use NotePlan week formatting (respects user's week start preference when Calendar API available)
    const newDateStrFromBaseDateType = baseDateUnit === 'w' ? formatNPWeek(offsetDate) : moment(offsetDate).format(baseDateMomentFormat)
    newDateStr = newDateStrFromBaseDateType

    // Also calculate offset's output format
    const offsetMomentFormat = offsetUnit === 'd' && baseDateIn.match(dt.RE_YYYYMMDD_DATE) ? dt.MOMENT_FORMAT_NP_DAY : dt.getNPDateFormatForDisplayFromOffsetUnit(offsetUnit)
    // Always use NotePlan week formatting for consistency
    const newDateStrFromOffsetDateType = offsetUnit === 'w' ? formatNPWeek(offsetDate) : moment(offsetDate).format(offsetMomentFormat)

    // If we want to adapt smaller
    switch (adaptOutputInterval) {
      case 'offset': {
        newDateStr = newDateStrFromOffsetDateType
        logDebug('dateTime / cODS', `- 'offset' output: -> ${newDateStrFromOffsetDateType}`)
        break
      }
      case 'shorter': {
        if (calendarTypeOrder.indexOf(offsetUnit) < calendarTypeOrder.indexOf(baseDateUnit)) {
          newDateStr = newDateStrFromOffsetDateType
          logDebug('dateTime / cODS', `- 'shorter' output: changed format to ${offsetMomentFormat}`)
        }
        break
      }
      case 'longer': {
        if (calendarTypeOrder.indexOf(offsetUnit) > calendarTypeOrder.indexOf(baseDateUnit)) {
          newDateStr = newDateStrFromOffsetDateType
          logDebug('dateTime / cODS', `- 'longer' output: changed format to ${offsetMomentFormat}`)
        } else {
          logDebug('dateTime / cODS', `- 'longer' output: NO change to format`)
        }
        break
      }
      case 'day': {
        const offsetMomentFormat = dt.getNPDateFormatForDisplayFromOffsetUnit('d')
        newDateStr = moment(offsetDate).format(offsetMomentFormat)
        logDebug('dateTime / cODS', `- 'day' output: changed format to ${offsetMomentFormat}`)
        break
      }
      case 'week': {
        // Always use NotePlan week formatting
        newDateStr = formatNPWeek(offsetDate)
        logDebug('dateTime / cODS', `- 'week' output: changed format to NotePlan week`)
        break
      }
      case 'month': {
        const offsetMomentFormat = dt.getNPDateFormatForDisplayFromOffsetUnit('m')
        newDateStr = moment(offsetDate).format(offsetMomentFormat)
        logDebug('dateTime / cODS', `- 'month' output: changed format to ${offsetMomentFormat}`)
        break
      }
      case 'quarter': {
        const offsetMomentFormat = dt.getNPDateFormatForDisplayFromOffsetUnit('q')
        newDateStr = moment(offsetDate).format(offsetMomentFormat)
        logDebug('dateTime / cODS', `- 'quarter' output: changed format to ${offsetMomentFormat}`)
        break
      }
      case 'year': {
        const offsetMomentFormat = dt.getNPDateFormatForDisplayFromOffsetUnit('y')
        newDateStr = moment(offsetDate).format(offsetMomentFormat)
        logDebug('dateTime / cODS', `- 'year' output: changed format to ${offsetMomentFormat}`)
        break
      }
      default: {
        // i.e. 'base'
        newDateStr = newDateStrFromBaseDateType
        break
      }
    }
    // logDebug('dateTime / cODS', `for '${baseDateIn}' date, offsetInterval ${offsetInterval} using type ${adaptOutputInterval} -> '${newDateStr}'`)
    return newDateStr
  } catch (e) {
    logError('dateTime / cODS', `${e.message} for '${baseDateIn}' date, offsetInterval '${offsetInterval}'`)
    return '(error)'
  }
}
