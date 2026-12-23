// @flow
//--------------------------------------------------------------
// 'widgets' functions for templates shown in the NOTES section, and a starter template that uses them.
// TODO(later): remove WIDGETS_CODE once np.Templating has its own 'widgets' module. See https://github.com/NotePlan/plugins/issues/809
// Last updated 2026-12-23 for v2.8.0.b8 by @dwertheimer with Claude
//--------------------------------------------------------------

import { logError, logInfo } from '@helpers/dev'
import { getUsersFirstDayOfWeekUTC } from '@helpers/NPdateTime'
import { showMessage, showMessageYesNo } from '@helpers/userInput'

// What a widget returns when it has nothing to show, so that removeHiddenWidgets() can remove its whole line
const HIDDEN_WIDGET = '<!-- hidden widget -->'

/**
 * Template code that defines `widgets`. This is text, not functions, as it runs inside the Templating plugin, and
 * functions can't be passed between plugins. `moment` is supplied by Templating.
 * It is joined into one line before use, to keep it short in Templating's error messages. So every statement needs
 * its semicolon, and there can be no `//` comments. It also can't use template literals.
 * - countdown(label, date, daysAhead = 60): hidden if the date has passed, or is more than daysAhead away.
 *   date is 'YYYY-MM-DD', 'MM-DD' (every year), or a holiday name. Chanukah and Passover are counted to the evening they begin.
 * - progress(period = 'year'): bar for how much of the week, month, quarter or year has gone.
 * - workdaysLeft(period = 'month'): number of weekdays left, including today.
 */
const WIDGETS_CODE = String.raw`
const widgets = (() => {
  const FIRST_DAY_OF_WEEK = __FIRST_DAY_OF_WEEK__;
  const ISO = 'YYYY-MM-DD';
  const today = () => moment().startOf('day');
  const daysTo = (dateStr) => moment(dateStr, ISO).startOf('day').diff(today(), 'days');
  const firstUpcoming = (dateForYear) => {
    const thisYear = today().year();
    for (let year = thisYear; year <= thisYear + 8; year++) {
      const dateStr = dateForYear(year);
      if (moment(dateStr, ISO, true).isValid() && daysTo(dateStr) >= 0) return dateStr;
    }
    return '';
  };
  const hebrewDate = (month, day) => {
    const formatter = new Intl.DateTimeFormat('en-u-ca-hebrew', { day: 'numeric', month: 'long' });
    for (let ahead = 0; ahead <= 400; ahead++) {
      const candidate = today().add(ahead, 'days').hour(12);
      const parts = formatter.formatToParts(candidate.toDate());
      const partOf = (type) => parts.find((part) => part.type === type).value;
      if (partOf('month') === month && Number(partOf('day')) === day) return candidate.format(ISO);
    }
    return '';
  };
  const easterDate = (year) => {
    const a = year % 19;
    const b = Math.floor(year / 100);
    const c = year % 100;
    const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
    const k = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
    const m = Math.floor((a + 11 * h + 22 * k) / 451);
    const n = h + k - 7 * m + 114;
    return moment([year, Math.floor(n / 31) - 1, (n % 31) + 1]).format(ISO);
  };
  const thanksgivingDate = (year) => {
    const first = moment([year, 10, 1]);
    return first.add(((4 - first.day() + 7) % 7) + 21, 'days').format(ISO);
  };
  const holidays = {
    chanukah: () => hebrewDate('Kislev', 24),
    passover: () => hebrewDate('Nisan', 14),
    easter: () => firstUpcoming(easterDate),
    thanksgiving: () => firstUpcoming(thanksgivingDate),
  };
  const resolveDate = (when) => {
    const text = String(when).trim().toLowerCase();
    if (Object.keys(holidays).includes(text)) return holidays[text]();
    if (/^\d\d-\d\d$/.test(text)) return firstUpcoming((year) => year + '-' + text);
    return moment(text, ISO, true).isValid() ? text : '';
  };
  const periodRange = (period) => {
    if (!['week', 'month', 'quarter', 'year'].includes(period)) return null;
    if (period !== 'week') return { start: moment().startOf(period), end: moment().endOf(period).startOf('day') };
    const start = today().subtract((today().day() - FIRST_DAY_OF_WEEK + 7) % 7, 'days');
    return { start, end: start.clone().add(6, 'days') };
  };
  const badPeriod = (period) => '❗️ Unknown period "' + period + '": use week, month, quarter or year';
  const countdown = (label, when, daysAhead = 60) => {
    const dateStr = resolveDate(when);
    if (dateStr === '') return '❗️ ' + label + ': cannot understand date "' + when + '"';
    const days = daysTo(dateStr);
    if (days < 0 || days > daysAhead) return '__HIDDEN_WIDGET__';
    return days === 0 ? label + ' is today!' : days + (days === 1 ? ' day' : ' days') + ' to ' + label;
  };
  const progress = (period = 'year') => {
    const range = periodRange(period);
    if (!range) return badPeriod(period);
    const total = range.end.diff(range.start, 'days') + 1;
    const dayNumber = today().diff(range.start, 'days') + 1;
    const percent = Math.round((dayNumber / total) * 100);
    const names = { week: 'This week', month: moment().format('MMMM'), quarter: 'Q' + moment().quarter(), year: moment().format('YYYY') };
    const bar = '<span class="widget-bar" role="img" aria-label="' + percent + '%"><span style="width: ' + percent + '%"></span></span>';
    return '<span class="widget-progress">' + names[period] + ' ' + bar + ' ' + percent + '% (day ' + dayNumber + ' of ' + total + ')</span>';
  };
  const workdaysLeft = (period = 'month') => {
    const range = periodRange(period);
    if (!range) return badPeriod(period);
    let count = 0;
    for (const day = today(); !day.isAfter(range.end); day.add(1, 'days')) {
      if (day.day() !== 0 && day.day() !== 6) count += 1;
    }
    return count;
  };
  return { countdown, progress, workdaysLeft };
})();
`

/**
 * Add the code that defines `widgets` to the start of a template body, if it uses them.
 * @param {string} templateBody - without its frontmatter
 * @returns {string}
 */
export function addWidgetsToTemplateBody(templateBody: string): string {
  if (!/\bwidgets\./.test(templateBody)) return templateBody
  const code = WIDGETS_CODE.replace('__FIRST_DAY_OF_WEEK__', String(getUsersFirstDayOfWeekUTC()))
    .replace('__HIDDEN_WIDGET__', HIDDEN_WIDGET)
    .trim()
    .replace(/\n\s*/g, ' ')
  return `<% ${code} -%>\n${templateBody}`
}

/**
 * Remove widgets that have nothing to show from a rendered template, including the line if there is nothing else on it.
 * Otherwise they would leave blank lines, which split up the lines around them.
 * @param {string} rendered
 * @returns {string}
 */
export function removeHiddenWidgets(rendered: string): string {
  return rendered
    .split('\n')
    .filter((line) => line.trim() !== HIDDEN_WIDGET)
    .join('\n')
    .replaceAll(HIDDEN_WIDGET, '')
}

export const STARTER_TEMPLATE_FOLDER = '@Templates'
export const STARTER_TEMPLATE_TITLE = 'Dashboard Widgets'
export const STARTER_TEMPLATE_CONTENT = `---
title: ${STARTER_TEMPLATE_TITLE}
---
<%# Countdowns: give a label, a date, and how many days ahead to start showing it. Put each one on its own line. %>
<%# Dates can be '2027-06-01' (once), '12-25' (every year), or 'chanukah', 'passover', 'easter' or 'thanksgiving'. %>
<%- widgets.countdown('🦃 Thanksgiving', 'thanksgiving', 30) %>
<%- widgets.countdown('🕎 Chanukah', 'chanukah', 60) %>
<%- widgets.countdown('🎄 Christmas', '12-25', 60) %>
<%- widgets.countdown('🎆 New Year', '01-01', 60) %>

🗓️ <%- widgets.workdaysLeft('month') %> working days left in <%- date.format('MMMM') %>

<%# Progress can be for the 'week', 'month', 'quarter' or 'year'. %>
<%- widgets.progress('month') %>
<%- widgets.progress('year') %>

<%# The quote, weather and Bible verse are fetched each time the Dashboard refreshes. Delete these lines if you don't want them. %>
> <%- quote() %>

<%- weather(':emoji: :condition:, :temperature::temperatureUnit: in :cityName:') %>

<%- verse() %>

<%# To show a random line from one of your own notes, change the title, and then change the '#' to '-'. %>
<%# note.getRandomLine('My Favourite Quotes') %>

<%# To show today's totals from the Habits & Summaries plugin, change the list of items, and then change the '#' to '-'. %>
<%# todayProgressFromTemplate({ todayProgressItems: '@exercise,@water', todayProgressHeading: '' }) %>
`

/**
 * Command to create the starter template. If it is already there, and has been changed, ask whether to overwrite it.
 * @returns {Promise<void>}
 */
export async function createWidgetsTemplate(): Promise<void> {
  const dialogTitle = 'Dashboard Widgets template'
  const howToShow = "To show it in the Dashboard, choose it in the 'Note to show' setting."
  try {
    const existing = (DataStore.projectNoteByTitle(STARTER_TEMPLATE_TITLE, true, false) ?? []).find((note) => note.filename.startsWith(`${STARTER_TEMPLATE_FOLDER}/`))
    if (!existing) {
      const filename = DataStore.newNoteWithContent(STARTER_TEMPLATE_CONTENT, STARTER_TEMPLATE_FOLDER)
      if (!filename) throw new Error('NotePlan did not create the note')
      logInfo('createWidgetsTemplate', `Created '${filename}'`)
      await Editor.openNoteByFilename(filename)
      await showMessage(`Created '${filename}'. ${howToShow}`, 'OK', dialogTitle)
      return
    }

    const { filename } = existing
    if ((existing.content ?? '').trim() === STARTER_TEMPLATE_CONTENT.trim()) {
      logInfo('createWidgetsTemplate', `'${filename}' is already the same as the starter template`)
      await Editor.openNoteByFilename(filename)
      await showMessage(`'${filename}' already exists, and is the same as the latest starter template. ${howToShow}`, 'OK', dialogTitle)
      return
    }

    const answer = await showMessageYesNo(
      `'${filename}' already exists. Do you want to overwrite it with the latest starter template? Any changes you have made to it will be lost.`,
      ['Keep mine', 'Overwrite'],
      dialogTitle,
    )
    if (answer === 'Overwrite') existing.content = STARTER_TEMPLATE_CONTENT
    logInfo('createWidgetsTemplate', `${answer === 'Overwrite' ? 'Overwrote' : 'Kept'} existing '${filename}'`)
    await Editor.openNoteByFilename(filename)
  } catch (error) {
    logError('createWidgetsTemplate', error.message)
    await showMessage(`Could not create the template: ${error.message}`, 'OK', dialogTitle)
  }
}
