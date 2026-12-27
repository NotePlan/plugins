// @flow
//-----------------------------------------------------------------------------
// TEMPORARY test of the fix for https://github.com/NotePlan/plugins/issues/807
// "DataStore.search() returns wrong results when the query has search operators"
// Expected results are taken from @EduardMe's comment on that issue of 2026-12-20.
// Read-only: it runs searches over your real notes, and changes nothing.
// Note: any plugin window that sends messages (e.g. Dashboard's auto-refresh each minute) can stop this test part-way, with no error:
// NotePlan starts a new JS context for the message, and the result of the pending DataStore.search() is lost. (Similar to issues 793 and 806.)
// So close those windows first. Each part can also be run separately, but not at the same time as another.
// To remove: delete this file, its export in index.js, and its command in plugin.json.
// Last updated 2026-12-27 for v0.4.0 by @jgclark with Claude
//-----------------------------------------------------------------------------

import moment from 'moment/min/moment-with-locales'
import pluginJson from '../plugin.json'
import { RE_IS_SCHEDULED, RE_SCHEDULED_DATES_G } from '@helpers/dateTime'
import { logError, logInfo, logWarn } from '@helpers/dev'

const LAST_BUILD_WITH_BUG = 1556 // the build the issue was reported against (v3.22.1)
const DEFAULT_TERM = 'the'
const MAX_SAMPLES = 5
const PARTS = ['1', '2', '3', '4']

// Just the details needed from each result, so we only read each paragraph from the API once
type Line = { key: string, filename: string, isCalendar: boolean, type: string, heading: string, rawContent: string }
type Status = 'PASS' | 'FAIL' | 'SKIP'
type Check = { status: Status, name: string, detail: string }
type DateRange = { start: string, end: string } // both YYYY-MM-DD, inclusive

//-----------------------------------------------------------------------------
// Helpers

/** Get first and last days covered by a NP date string (without the '>'), or null if not recognised. */
function getRangeOfDateStr(dateStr: string): ?DateRange {
  if (dateStr === 'today') {
    const today = moment().format('YYYY-MM-DD')
    return { start: today, end: today }
  }
  const formats = [
    { re: /^\d{4}-\d{2}-\d{2}$/, format: 'YYYY-MM-DD', unit: 'day' },
    { re: /^\d{4}-W\d{2}$/, format: 'GGGG-[W]WW', unit: 'isoWeek' },
    { re: /^\d{4}-\d{2}$/, format: 'YYYY-MM', unit: 'month' },
    { re: /^\d{4}-Q\d$/, format: 'YYYY-[Q]Q', unit: 'quarter' },
    { re: /^\d{4}$/, format: 'YYYY', unit: 'year' },
  ]
  const match = formats.find((f) => f.re.test(dateStr))
  if (!match) return null
  const m = moment(dateStr, match.format)
  return { start: m.clone().startOf(match.unit).format('YYYY-MM-DD'), end: m.clone().endOf(match.unit).format('YYYY-MM-DD') }
}

/** Get this week's range, using the first day of the week set in NotePlan (1 = Sunday). */
function getThisWeekRange(): DateRange {
  const pref = DataStore.preference('firstDayOfWeek')
  const firstDay = typeof pref === 'number' ? pref - 1 : 1
  const start = moment().subtract((moment().day() - firstDay + 7) % 7, 'days')
  return { start: start.format('YYYY-MM-DD'), end: start.clone().add(6, 'days').format('YYYY-MM-DD') }
}

function getScheduledDateStrs(line: Line): Array<string> {
  return (line.rawContent.match(RE_SCHEDULED_DATES_G) ?? []).map((d) => d.slice(1))
}

/** Does any scheduled date in the line overlap the range? */
function isScheduledInRange(line: Line, range: DateRange): boolean {
  return getScheduledDateStrs(line).some((d) => {
    const r = getRangeOfDateStr(d)
    return r != null && r.start <= range.end && r.end >= range.start
  })
}

/** Does the line have a @done(...) date in the range? */
function isDoneInRange(line: Line, range: DateRange): boolean {
  const doneDate = line.rawContent.match(/@done\((\d{4}-\d{2}-\d{2})/)?.[1]
  return doneDate != null && doneDate >= range.start && doneDate <= range.end
}

/** Is this an open item with a >YYYY-MM-DD date in the range? These are the clear-cut lines a date: search must return. */
function isOpenWithDayInRange(line: Line, range: DateRange): boolean {
  return ['open', 'checklist'].includes(line.type) && getScheduledDateStrs(line).some((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= range.start && d <= range.end)
}

function isInFolder(line: Line, folder: string): boolean {
  return line.filename.toLowerCase().startsWith(`${folder.toLowerCase()}/`)
}

/** Lines in 'a' that are not in 'b' */
function minus(a: Array<Line>, b: Array<Line>): Array<Line> {
  const keys = new Set(b.map((l) => l.key))
  return a.filter((l) => !keys.has(l.key))
}

/** Find the most common non-empty value, or '' if there are none */
function mostCommon(values: Array<string>): string {
  const counts: Map<string, number> = new Map()
  values.filter((v) => v !== '').forEach((v) => counts.set(v, (counts.get(v) ?? 0) + 1))
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
}

const regularOnly = (lines: Array<Line>): Array<Line> => lines.filter((l) => !l.isCalendar)
const calendarOnly = (lines: Array<Line>): Array<Line> => lines.filter((l) => l.isCalendar)

//-----------------------------------------------------------------------------

/**
 * Run all the checks for issue 807, writing details to the plugin log, and showing a summary.
 * A check is a SKIP if your notes have nothing that could show the bug: try again with a different term.
 * @param {string} termIn - single word found in both calendar and regular notes. If not given, then asks for it.
 * @param {string} partIn - which part to run: '1' (calendar notes), '2' (date:), '3' (folders) or '4' (source:). If not given, then runs all.
 */
export async function testSearchOperators(termIn: string = '', partIn: string = ''): Promise<void> {
  try {
    const partsToRun = PARTS.includes(String(partIn)) ? [String(partIn)] : PARTS
    const openWindows = NotePlan.htmlWindows ?? []
    if (openWindows.length > 0) {
      const titles = openWindows.map((w) => `- ${w.customId}`).join('\n')
      const message = `These plugin windows are open:\n${titles}\n\nIf one of them refreshes during the test (as Dashboard does), the test will stop part-way without an error. Best to close them first.`
      const choice = await CommandBar.prompt('Test DataStore.search operators', message, ['Cancel', 'Run anyway'])
      if (choice !== 1) return
    }

    const answer = termIn !== '' ? termIn : await CommandBar.textPrompt('Test DataStore.search operators', 'Word to search for (found in both calendar and regular notes):', DEFAULT_TERM)
    if (typeof answer !== 'string' || answer.trim() === '') return
    const term = answer.trim()

    const checks: Array<Check> = []
    const cache: Map<string, Array<Line>> = new Map()

    const addCheck = (status: Status, name: string, detail: string): void => {
      checks.push({ status, name, detail })
      const msg = `${status}: ${name} -- ${detail}`
      if (status === 'FAIL') logWarn(pluginJson, msg)
      else logInfo(pluginJson, msg)
    }

    // Check there are no 'wrong' lines. 'relevantCount' is how many lines could have shown the problem: if 0 then it's a SKIP.
    const checkNone = (name: string, wrong: Array<Line>, relevantCount: number, detail: string): void => {
      if (wrong.length > 0) {
        const samples = wrong.slice(0, MAX_SAMPLES).map((l) => `\n    ${l.key} [${l.type}] ${l.rawContent.trim().slice(0, 100)}`)
        addCheck('FAIL', name, `${wrong.length} wrong lines; ${detail}. First ones:${samples.join('')}`)
      } else {
        addCheck(relevantCount > 0 ? 'PASS' : 'SKIP', name, relevantCount > 0 ? detail : `no lines to test with; ${detail}`)
      }
    }

    const checkSame = (name: string, actual: Array<Line>, expected: Array<Line>): void => {
      const missing = minus(expected, actual)
      const extra = minus(actual, expected)
      checkNone(name, [...missing, ...extra], expected.length, `got ${actual.length}, expected ${expected.length} (${missing.length} missing, ${extra.length} extra)`)
    }

    // Call the API, and check there are no duplicates in what it returns
    const search = async (
      query: string,
      types: Array<string>,
      inFolders: Array<string> = [],
      notInFolders: Array<string> = [],
      loadDated: boolean = false,
    ): Promise<Array<Line>> => {
      const callStr = `search('${query}', ${JSON.stringify(types)}, ${JSON.stringify(inFolders)}, ${JSON.stringify(notInFolders)}, ${String(loadDated)})`
      const cached = cache.get(callStr)
      if (cached) return cached

      CommandBar.showLoading(true, `Running search ${cache.size + 1}: ${query}`)
      const paras = await DataStore.search(query, types, inFolders, notInFolders, loadDated)
      const lines: Array<Line> = paras.map((p) => {
        const note = p.note
        const filename = note?.filename ?? '<no note>'
        return { key: `${filename}:${p.lineIndex}`, filename, isCalendar: note?.type === 'Calendar', type: p.type, heading: p.heading ?? '', rawContent: p.rawContent }
      })
      cache.set(callStr, lines)
      logInfo(pluginJson, `${callStr} -> ${lines.length} lines (${calendarOnly(lines).length} calendar, ${regularOnly(lines).length} regular)`)

      // Calls without operators weren't changed by the fix, so don't check them
      if (query !== term) {
        const seen: Set<string> = new Set()
        const duplicates = lines.filter((l) => {
          const isDuplicate = seen.has(l.key)
          seen.add(l.key)
          return isDuplicate
        })
        if (duplicates.length > 0) checkNone(`No duplicates from ${callStr}`, duplicates, lines.length, `${lines.length} returned`)
      }
      return lines
    }

    const { buildVersion, version } = NotePlan.environment
    logInfo(pluginJson, `Starting test of issue 807 (parts ${partsToRun.join(', ')}) for term '${term}' in NotePlan ${String(version)} (${String(buildVersion)})`)
    if (Number(buildVersion) <= LAST_BUILD_WITH_BUG) logWarn(pluginJson, `This NotePlan build is from before the fix, so expect failures`)

    const allCalendar = await search(term, ['calendar'])
    const allRegular = await search(term, ['notes'])

    const thisYear = moment().format('YYYY')
    const yearOp = `date:${thisYear}`
    const yearRange: DateRange = { start: `${thisYear}-01-01`, end: `${thisYear}-12-31` }

    // ---- Problem 1: operators without source: found nothing in calendar notes ----
    if (partsToRun.includes('1')) {
      // Use a real heading from the results. Only a single word, to avoid also testing how quoting works.
      const heading = mostCommon(allCalendar.map((l) => l.heading).filter((h) => /^[A-Za-z]+$/.test(h)))
      const operators = ['date:this-week', 'date:past', 'date:all', 'is:open', ...(heading !== '' ? [`heading:${heading}`] : [])]
      if (heading === '') addCheck('SKIP', '1: heading:', 'no single-word headings found in calendar results')
      for (const op of operators) {
        const query = `${op} ${term}`
        const fromCalendar = await search(query, ['calendar'])
        checkSame(`1: '${op}' with ['calendar'] is same as with source:calendar`, fromCalendar, await search(`source:calendar ${query}`, ['calendar']))
        checkNone(`1: '${op}' with ['calendar'] only returns calendar lines that match the term`, minus(fromCalendar, allCalendar), fromCalendar.length, `${fromCalendar.length} returned`)

        const fromBoth = await search(query, ['notes', 'calendar'])
        checkSame(`1: '${op}' with ['notes','calendar'] is same as both searched separately`, fromBoth, [...fromCalendar, ...(await search(query, ['notes']))])
        checkSame(`1: '${op}' with [] is same as with ['notes','calendar']`, await search(query, []), fromBoth)
      }
      checkSame(`1: 'date:all' with ['calendar'] is same as no operator`, await search(`date:all ${term}`, ['calendar']), allCalendar)
      checkSame(`1: 'date:all' with ['notes'] is same as no operator`, await search(`date:all ${term}`, ['notes']), allRegular)
    }

    // ---- Problem 2: date: was ignored for regular notes ----
    if (partsToRun.includes('2')) {
      const ranges: Array<{ op: string, range: DateRange }> = [
        { op: 'date:this-week', range: getThisWeekRange() },
        { op: 'date:past', range: { start: '0000-01-01', end: moment().subtract(1, 'day').format('YYYY-MM-DD') } },
        { op: yearOp, range: yearRange },
      ]
      for (const { op, range } of ranges) {
        for (const query of [`${op} ${term}`, `source:notes ${op} ${term}`]) {
          const found = await search(query, ['notes'])
          const notScheduled = found.filter((l) => l.isCalendar || !isScheduledInRange(l, range))
          const onlyDone = notScheduled.filter((l) => !l.isCalendar && isDoneInRange(l, range))
          // If nothing was returned, that's still a valid test as long as there were lines that should have been left out
          checkNone(`2: '${query}' with ['notes'] only returns lines scheduled or done ${range.start} to ${range.end}`, minus(notScheduled, onlyDone), allRegular.length, `${found.length} returned of ${allRegular.length} without date:`)
          // Eduard says "regular notes return only their dated lines (lines scheduled with `>date`)", so report lines with just a @done(date) separately
          checkNone(`2: '${query}' with ['notes'] doesn't return lines that just have a @done(date) in that range`, onlyDone, found.length, `${found.length} returned`)
          const shouldBeFound = allRegular.filter((l) => isOpenWithDayInRange(l, range))
          checkNone(`2: '${query}' with ['notes'] returns all open lines scheduled in that range`, minus(shouldBeFound, found), shouldBeFound.length, `${shouldBeFound.length} expected`)
        }
      }
    }

    // ---- Problem 3: folder parameters were ignored for dated lines from regular notes ----
    if (partsToRun.includes('3')) {
      const folderQueries = [
        { query: `source:dated-notes ${yearOp} ${term}`, types: ['calendar'], loadDated: true }, // as in the issue, but for a longer period
        { query: `${yearOp} ${term}`, types: ['notes', 'calendar'], loadDated: true },
        { query: `${yearOp} ${term}`, types: ['notes', 'calendar'], loadDated: false },
      ]
      for (const { query, types, loadDated } of folderQueries) {
        const label = `3: '${query}' with ${JSON.stringify(types)}, ${String(loadDated)}`
        const everything = await search(query, types, [], [], loadDated)
        const regular = regularOnly(everything)
        // Use the top-level folder with most results, that doesn't have all of them. (Ignore root folder and Teamspaces.)
        const topFolders = regular.map((l) => (l.filename.includes('/') && !l.filename.startsWith('%%') ? l.filename.split('/')[0] : ''))
        const folder = mostCommon(topFolders.filter((f) => regular.some((l) => !isInFolder(l, f))))
        if (folder === '') {
          addCheck('SKIP', label, `need dated lines from at least 2 folders, but only have ${regular.length} dated lines`)
          continue
        }
        const included = await search(query, types, [folder], [], loadDated)
        const excluded = await search(query, types, [], [folder], loadDated)
        checkSame(`${label}: inFolders ['${folder}'] limits regular notes`, regularOnly(included), regular.filter((l) => isInFolder(l, folder)))
        checkSame(`${label}: notInFolders ['${folder}'] limits regular notes`, regularOnly(excluded), regular.filter((l) => !isInFolder(l, folder)))
        checkSame(`${label}: inFolders doesn't limit calendar notes`, calendarOnly(included), calendarOnly(everything))
        checkSame(`${label}: notInFolders doesn't limit calendar notes`, calendarOnly(excluded), calendarOnly(everything))
      }
    }

    // ---- How typesToInclude and source: now work together ----
    if (partsToRun.includes('4')) {
      const both = [...allCalendar, ...allRegular]
      checkSame(`4: 'source:calendar' with ['notes'] searches both`, await search(`source:calendar ${term}`, ['notes']), both)
      checkSame(`4: 'source:notes' with ['calendar'] searches both`, await search(`source:notes ${term}`, ['calendar']), both)

      const datedQuery = `source:dated-notes ${yearOp} ${term}`
      const datedOnly = await search(datedQuery, [])
      const notDated = datedOnly.filter((l) => l.isCalendar || !RE_IS_SCHEDULED.test(l.rawContent))
      checkNone(`4: 'source:dated-notes' with [] only returns dated lines of regular notes`, notDated, datedOnly.length, `${datedOnly.length} returned`)
      const shouldBeDated = allRegular.filter((l) => isOpenWithDayInRange(l, yearRange))
      checkNone(`4: 'source:dated-notes' works when shouldLoadDatedTodos is false`, minus(shouldBeDated, datedOnly), shouldBeDated.length, `${shouldBeDated.length} expected`)
      checkSame(`4: 'source:dated-notes' with ['calendar'] adds calendar notes`, await search(datedQuery, ['calendar']), [...datedOnly, ...(await search(`${yearOp} ${term}`, ['calendar']))])
    }

    // ---- Summary ----
    CommandBar.showLoading(false)
    const failed = checks.filter((c) => c.status === 'FAIL')
    const skipped = checks.filter((c) => c.status === 'SKIP')
    const summary = `${checks.length - failed.length - skipped.length} passed, ${failed.length} failed, ${skipped.length} skipped`
    logInfo(pluginJson, `Finished test of issue 807 (parts ${partsToRun.join(', ')}): ${summary}`)
    const problems = [...failed, ...skipped].map((c) => `${c.status}: ${c.name}`)
    await CommandBar.prompt(`Issue 807 parts ${partsToRun.join(', ')}: ${summary}`, `NotePlan ${String(version)} (${String(buildVersion)}), term '${term}'. Details are in the plugin log.\n\n${problems.join('\n')}`)
  } catch (error) {
    CommandBar.showLoading(false)
    logError(pluginJson, `testSearchOperators: ${error.message}`)
    await CommandBar.prompt('Issue 807: test stopped with an error', error.message)
  }
}
