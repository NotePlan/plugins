// @flow
//-----------------------------------------------------------------------------
// Paragraph and block-level helpers functions
//-----------------------------------------------------------------------------

import { getDateStringFromCalendarFilename, RE_DONE_DATE_OPT_TIME } from '@helpers/dateTime'
import { clo, logDebug, logError, logInfo, logWarn } from '@helpers/dev'
import { endOfFrontmatterLineIndex } from '@helpers/NPFrontMatter'
import { isParaAMatchForHeading, stripFoldedHeadingEllipsis } from '@helpers/headings'
import {
  RE_DONE_MENTION_G,
  RE_EVENT_LINK,
  RE_MARKDOWN_LINK_PATH_CAPTURE,
  RE_MARKDOWN_LINK_PATH_CAPTURE_G,
  RE_NOTELINK_G,
  RE_SIMPLE_URI_MATCH,
  RE_SIMPLE_URI_MATCH_G,
} from '@helpers/regex'
import { collapseRepeatedSpaces, stripLinksFromString } from '@helpers/stringTransforms'
import { getLineMainContentPos } from '@helpers/search'
import { getElementsFromTask, getLeadingPriorityMarkerLevel, getNumericPriorityFromPara, setLeadingPriorityMarker, stripLeadingPriorityMarker } from '@helpers/sorting'
import { parseTeamspaceFilename } from '@helpers/teamspace'

//-----------------------------------------------------------------------------

/**
 * Perform substring match, ignoring case
 * Note: COPY TO AVOID CIRCULAR DEPENDENCY from search.js
 */
function caseInsensitiveSubstringMatch(searchTerm: string, textToSearch: string): boolean {
  try {
    // First need to escape any special characters in the search term
    const escapedSearchTerm = searchTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const re = new RegExp(`${escapedSearchTerm}`, 'i') // = case insensitive match
    return re.test(textToSearch)
  } catch (error) {
    logError('paragraph/caseInsensitiveSubstringMatch', `Error matching '${searchTerm}' to '${textToSearch}': ${error.message}`)
    return false
  }
}

/**
 * Return a version of 'input' that removes the path of any markdown links, and any URLs, and the contents of any note links.
 * Also trims off whitespace from the result.
 * @author @jgclark
 *
 * @param {string} input
 * @returns {string}
 */
export function stripAllURIsAndNoteLinks(input: string): string {
  let output = input
  output = output.replace(RE_SIMPLE_URI_MATCH_G, '')
  output = output.replace(RE_NOTELINK_G, '')
  // Remove the path of any markdown links
  const matches = Array.from(output.matchAll(RE_MARKDOWN_LINK_PATH_CAPTURE_G))
  // logDebug('stripAllURIsAndNoteLinks', `matches: ${String(matches)}`)
  if (matches) {
    for (const match of matches) {
      // replace the whole markdown link match with just the title
      output = output.replace(match[0], match[1])
    }
  }
  output = output.trim()
  return output
}

/**
 * Remove all @done(YYYY-MM-DD HH:MM[AM|PM]) mentions from a string, then tidy spacing.
 * @author @jgclark
 *
 * @tests available in jest file
 * @param {string} input
 * @returns {string}
 */
export function stripDoneDateTimeMentions(input: string): string {
  return collapseRepeatedSpaces(input.replace(RE_DONE_MENTION_G, ''))
}

/**
 * Remove every `@done`, `@done(YYYY-MM-DD)`, or `@done(YYYY-MM-DD time)` mention from a line, then tidy spacing.
 * Note: Date-only `@done(...)` or bare `@done` is left in place by stripDoneDateTimeMentions().
 * The dated form is matched first so a bare `@done` does not leave the parentheses behind.
 * @param {string} input
 * @returns {string}
 */
export function stripDoneMentions(input: string): string {
  const re = new RegExp(`\\s*(?:${RE_DONE_DATE_OPT_TIME.source}|@done\\b)`, 'gi')
  return collapseRepeatedSpaces(input.replace(re, ''))
}

/**
 * Check to see if search term is present within a string potentially containing aURL or file path, using case insensitive searching.
 * Now updated to _not match_ if the search term is present in the rest of the line.
 * @author @jgclark
 *
 * @tests available in jest file
 * @param {string} term - term to check
 * @param {string} string - string to check in
 * @return {boolean} true if found
 */
export function isTermInURL(term: string, searchString: string): boolean {
  // create version of searchString that doesn't include the URL and test that first
  const searchStringWithoutURL = stripLinksFromString(searchString)
  const success = caseInsensitiveSubstringMatch(term, searchStringWithoutURL) ? false : RE_SIMPLE_URI_MATCH.test(searchString)

  // logDebug('isTermInURL', `looking for ${term} in ${searchString} ${String(caseInsensitiveSubstringMatch(term, searchStringWithoutURL))} / ${searchStringWithoutURL} ${String(RE_SIMPLE_URI_MATCH.test(searchStringWithoutURL))} -> ${String(success)}`)
  return success
}

/**
 * Is 'term' (typically a #tag) found in a string potentially containing a URL [[...]] or a URL in a string which may contain 0 or more notelinks and URLs?
 *
 * @tests available in jest file
 * @param {string} term - term to check for
 * @param {string} input - string to search in
 * @returns {boolean} true if found
 */
export function isTermInNotelinkOrURI(term: string, input: string): boolean {
  try {
    if (term === '') {
      logWarn(`isTermInNotelinkOrURI`, `empty search term`)
      return false
    }
    if (input === '') {
      logWarn(`isTermInNotelinkOrURI`, `empty input string to search`)
      return false
    }
    // Where is the term in the input?
    const index = input.indexOf(term)
    if (index < 0) {
      // logDebug(`isTermInNotelinkOrURI`, `term ${term} not found in '${input}'`)
      return false
    }
    // Find any [[...]] ranges
    const matches = input.matchAll(RE_NOTELINK_G)
    if (matches) {
      for (const match of matches) {
        const rangeStart = match.index
        const rangeEnd = match.index + match[0].length
        // logDebug(`isTermInNotelinkOrURI`, `[[...]] range: ${String(rangeStart)}-${String(rangeEnd)}`)
        if (index >= rangeStart && index <= rangeEnd) {
          return true
        }
      }
    }
    // Check for URL ranges. Following isn't perfect, but close enough for URLs on their own or in a [markdown](link).
    return isTermInURL(term, input)
  } catch (error) {
    logError(`isTermInNotelinkOrURI`, error.message)
    return false
  }
}

/**
 * Is 'term' (typically a #tag) found in hidden parts of an NP Event Link `![📅](...)`?  I.e. Returns true only if it matches within UUID or Color-code part.
 *
 * @tests available in jest file
 * @param {string} term - term to check for
 * @param {string} input - string to search in
 * @returns {boolean} true if found
 */
export function isTermInEventLinkHiddenPart(term: string, input: string): boolean {
  try {
    if (term === '') {
      logWarn(`isTermInEventLinkHiddenPart`, `empty search term`)
      return false
    }
    if (input === '') {
      logWarn(`isTermInEventLinkHiddenPart`, `empty input string to search`)
      return false
    }
    // Where is the term in the input?
    const index = input.indexOf(term)
    if (index < 0) {
      // logDebug(`isTermInEventLinkHiddenPart`, `term ${term} not found in '${input}'`)
      return false
    }
    // Find the (first) event link
    const matches = input.match(RE_EVENT_LINK)
    // logDebug(`isTermInEventLinkHiddenPart`, `matches: ${String(matches)}`)
    if (matches) {
      const eventUUID = matches[0].split(':::')[1]
      const eventColorCode = matches[2]
      logDebug(`isTermInEventLinkHiddenPart`, `Match in {${matches[0]}} / eventUUID: ${eventUUID} eventColorCode: ${eventColorCode} index: ${index}`)
      if (eventUUID.includes(term) || eventColorCode.includes(term)) {
        return true
      }
    }
    return false
  } catch (error) {
    logError(`isTermInEventLinkHiddenPart`, error.message)
    return false
  }
}

/**
 * Check to see if search term is present in 'path' part of a string potentially containing a markdown link [...](path), using case insensitive searching.
 * Now updated to _not match_ if the search term is present in the rest of the line.
 * @author @jgclark
 *
 * @tests available in jest file
 * @param {string} term - term to check
 * @param {string} string - string to check in
 * @return {boolean} true if found
 */
export function isTermInMarkdownPath(term: string, searchString: string): boolean {
  try {
    // create version of searchString that doesn't include the URL and test that first
    const MDPathMatches = searchString.match(RE_MARKDOWN_LINK_PATH_CAPTURE) ?? []
    const thisMDPath = MDPathMatches[1] ?? ''
    if (thisMDPath !== '') {
      const restOfLine = searchString.replace(thisMDPath, '')
      // logDebug('isTermInMarkdownPath', `MDPathMatches: ${String(MDPathMatches)} / thisMDPath: ${thisMDPath} / restOfLine: ${restOfLine}`)
      if (caseInsensitiveSubstringMatch(term, restOfLine)) {
        // logDebug('isTermInMarkdownPath', `Found in rest of line -> false`)
        return false
      } else {
        return caseInsensitiveSubstringMatch(term, thisMDPath)
        // earlier: create tailored Regex to test for presence of the term
        // const testTermInMDPath = `\[.+?\]\([^\\s]*?${term}[^\\s]*?\)`
      }
    } else {
      // logDebug('isTermInMarkdownPath', `No MD path -> false`)
      return false
    }
  } catch (error) {
    logError(`isTermInMarkdownPath`, error.message)
    return false
  }
}

/**
 * Pretty print range information
 * Note: This is a copy of what's in general.js to avoid circular dependency.
 * @author @EduardMe
 */
export function rangeToString(r: TRange): string {
  if (r == null) {
    return 'Range is undefined!'
  }
  return `range: ${r.start}-${r.end}`
}

/**
 * Pretty print range information
 * Note: This is a copy of what's in general.js to avoid circular dependency.
 * @author @EduardMe
 */
export function contentRangeToString(content: string, r: TRange): string {
  if (r == null) {
    return 'Range is undefined!'
  }
  return `${content.slice(r.start, r.end + 1)} [${r.start}-${r.end}]`
}

/**
 * Return title of note useful for display.
 * Now updated for Teamspace notes (with 👥 icon).
 * Note: this is a local copy of the main helpers/general.js to avoid a circular dependency
 * @author @jgclark
 *
 * @param {CoreNoteFields} note to get title for
 * @param {boolean} addTeamspaceIconAndName - whether to add the 👥 icon and teamspace name to the title, where relevant
 * @return {string}
 */
export function displayTitle(note: CoreNoteFields, addTeamspaceIconAndName: boolean = true): string {
  if (!note) {
    logError('general/displayTitle', 'No note found')
    return '(error: no note found)'
  }
  const basicDisplayTitle = note.title ?? '?'
  const isTeamspaceNote = note.isTeamspaceNote
  if (isTeamspaceNote && addTeamspaceIconAndName) {
    const teamspaceName = note.teamspaceTitle ?? '?'
    const teamspaceDetails = parseTeamspaceFilename(note.filename)
    const filenameWithoutTeamspaceID = teamspaceDetails.filename ?? '?'
    
    if (note.type === 'Calendar') {
      return `[👥 ${teamspaceName}] ${filenameWithoutTeamspaceID}`
    } else {
      return `[👥 ${teamspaceName}] ${basicDisplayTitle}`
    }
  } else {
    if (note.type === 'Calendar') {
      if (getDateStringFromCalendarFilename(note.filename)) {
        return getDateStringFromCalendarFilename(note.filename)
      }
    } else {
      if (note.title) {
        return note.title
      }
    }
  }
  logError('general/displayTitle', 'No title found')
  return '(error: no title found)'
}

/**
 * Convert paragraph(s) to single raw text string that can be used to add multiple lines in a single API call,
 * without losing indents.
 * @author @jgclark
 *
 * @param {[TParagraph]} paras - array of paragraphs
 * @return {string} - string representation of those paragraphs, without trailling newline
 */
export function parasToText(paras: Array<TParagraph>): string {
  try {
    // logDebug('paragraph/parasToText', `starting with ${paras.length} paragraphs`)
    let text = ''
    for (let i = 0; i < paras.length; i++) {
      const p = paras[i]
      text += `${p.rawContent}\n` // NB: rawContent needed here
    }
    const parasAsText = text.trimEnd() // remove extra newline not wanted after last line
    return parasAsText
  } catch (error) {
    logError('parasToText', error.message)
    return ''
  }
}

/**
 * Print out all data for a paragraph as JSON-style string
 * @author @EduardMe
 *
 * @param {TParagraph} p - paragraph to print
 */
export function printParagraph(p: TParagraph) {
  // $FlowFixMe[invalid-compare]
  if (p === null) {
    logError('paragraph/printParagraph', `paragraph is undefined`)
    return
  }

  const { content, type, prefix, contentRange, lineIndex, date, heading, headingRange, headingLevel, isRecurring, indents, filename, noteType, linkedNoteTitles } = p

  const logObject = {
    content,
    type,
    prefix,
    contentRange,
    lineIndex,
    date,
    heading,
    headingRange,
    headingLevel,
    isRecurring,
    indents,
    filename,
    noteType,
    linkedNoteTitles,
  }
  logDebug('paragraph/printParagraph', JSON.stringify(logObject, null, 2))
}

/** The heading levels that Note.insertHeading() accepts. */
export type HeadingLevelType = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8

/**
 * Coerce an arithmetically-derived heading level into the 1-8 range that Note.insertHeading() accepts.
 * Values outside that range are clamped (NotePlan has no headings deeper than H8, and there is no H0).
 * @author @dwertheimer
 * @param {number} level
 * @returns {HeadingLevelType} a valid heading level
 */
export function asValidHeadingLevel(level: number): HeadingLevelType {
  const clamped = Math.min(8, Math.max(1, Math.round(level)))
  switch (clamped) {
    case 1:
      return 1
    case 2:
      return 2
    case 3:
      return 3
    case 4:
      return 4
    case 5:
      return 5
    case 6:
      return 6
    case 7:
      return 7
    default:
      return 8
  }
}

/**
 * Appends text to a chosen note, but more smartly than usual.
 * I.e. adds before any ## Done or ## Completed archive section.
 * @author @jgclark
 *
 * @param {CoreNoteFields} note - the note (or Editor) to append to
 * @param {string} paraText - the text to append
 * @param {ParagraphType} paragraphType - the usual paragraph type to append
 */
export function smartAppendPara(note: CoreNoteFields, paraText: string, paragraphType: ParagraphType): void {
  // Insert the text at the smarter point (+ 1 as the API call inserts before the line in question)
  note.insertParagraph(paraText, findEndOfActivePartOfNote(note) + 1, paragraphType)
}

/**
 * Prepends text to a chosen note, but more smartly than usual.
 * I.e. if the note starts with YAML frontmatter
 * or a metadata line (= starts with a hashtag), then add after that.
 * Note: see smartPrependParas that works on multiple lines
 * @author @jgclark
 *
 * @param {CoreNoteFields} note - the note (or Editor) to prepend to
 * @param {string} paraText - the text to prepend
 * @param {ParagraphType} paragraphType - the usual paragraph type to prepend
 */
export function smartPrependPara(note: CoreNoteFields, paraText: string, paragraphType: ParagraphType): void {
  // Insert the text at the smarter point
  note.insertParagraph(paraText, findStartOfActivePartOfNote(note), paragraphType)
}

/**
 * Appends multiple lines of text to a chosen note, as separate paragraphs, but more smartly than usual.
 * I.e. adds before any ## Done or ## Completed archive section.
 * Note: does work on a single line too
 * @author @jgclark
 * @test in jgclark.QuickCapture/index.js
 *
 * @param {CoreNoteFields} note - the note (or Editor) to append to
 * @param {Array<string>} paraTextArr - an array of text to append
 * @param {Array<ParagraphType>} paragraphTypeArr - a matching array of the type of the paragraphs to append
 */
export function smartAppendParas(note: CoreNoteFields, paraTextArr: Array<string>, paraTypeArr: Array<ParagraphType>): void {
  // Get the smarter insertion point
  const firstInsertionLine = findEndOfActivePartOfNote(note) + 1
  logDebug('paragraph/smartAppendParas', `inserting ${String(paraTextArr.length)} paras; firstInsertionLine = ${firstInsertionLine}`)
  // Insert the text as paragraphs from this point
  for (let i = 0; i < paraTextArr.length; i++) {
    logDebug('paragraph/smartAppendParas', `- ${String(i)}: "${paraTextArr[i]}" type ${paraTypeArr[i]}`)
    note.insertParagraph(paraTextArr[i], firstInsertionLine + i, paraTypeArr[i])
  }
}

/**
 * Prepends multiple lines of text to a chosen note, as separate paragraphs, but more smartly than usual.
 * I.e. if the note starts with YAML frontmatter
 * or a metadata line (= starts with a hashtag), then add after that.
 * Note: does work on a single line too
 * @author @jgclark
 * @test in jgclark.QuickCapture/index.js
 *
 * @param {CoreNoteFields} note - the note (or Editor) to prepend to
 * @param {Array<string>} paraTextArr - an array of text to prepend
 * @param {Array<ParagraphType>} paragraphTypeArr - a matching array of the type of the paragraphs to prepend
 */
export function smartPrependParas(note: CoreNoteFields, paraTextArr: Array<string>, paraTypeArr: Array<ParagraphType>): void {
  // Get the smarter insertion point
  const firstInsertionLine = findStartOfActivePartOfNote(note)
  logDebug('paragraph/smartPrependParas', `inserting ${String(paraTextArr.length)} paras; firstInsertionLine = ${firstInsertionLine}`)
  // Insert the text as paragraphs from this point
  for (let i = 0; i < paraTextArr.length; i++) {
    logDebug('paragraph/smartPrependParas', `- ${String(i)}: "${paraTextArr[i]}" type ${paraTypeArr[i]}`)
    note.insertParagraph(paraTextArr[i], firstInsertionLine + i, paraTypeArr[i])
  }
}

/**
 * Find which of a hierarchy of headings already exist in a note. Blank headings in the note are never matched.
 * An exact match is preferred to one that only differs in case. Trailing fold ellipses are ignored.
 * A sub-heading only matches within the section of its parent, so the same sub-heading under a different parent isn't used by mistake.
 * The exception is when the parent is an H1, as that's normally the note's title, which will differ between notes.
 * @author @jgclark with Claude
 * @param {CoreNoteFields} note
 * @param {Array<string>} headingArray - from highest level to lowest
 * @param {number} firstHeadingLevel - level of the first heading
 * @returns {Array<TParagraph | null>} parallel array to headingArray, with null for any that don't exist
 */
function findHeadingHierarchyInNote(note: CoreNoteFields, headingArray: Array<string>, firstHeadingLevel: number): Array<TParagraph | null> {
  const paras = note.paragraphs
  const found: Array<TParagraph | null> = []
  headingArray.forEach((heading, i) => {
    const wanted = stripFoldedHeadingEllipsis(heading)
    const bestMatch = (candidates: $ReadOnlyArray<TParagraph>): TParagraph | null => {
      const titles = candidates.filter((p) => p.type === 'title' && stripFoldedHeadingEllipsis(p.content) !== '')
      return (
        titles.find((p) => stripFoldedHeadingEllipsis(p.content) === wanted) ??
        titles.find((p) => stripFoldedHeadingEllipsis(p.content).toLowerCase() === wanted.toLowerCase()) ??
        null
      )
    }
    if (i === 0) {
      found.push(bestMatch(paras))
      return
    }
    const parent = found[i - 1]
    let match: TParagraph | null = null
    if (parent) {
      const parentIndex = parent.lineIndex
      const parentLevel = parent.headingLevel ?? 1
      const sectionLength = paras.slice(parentIndex + 1).findIndex((p) => p.type === 'title' && (p.headingLevel ?? 1) <= parentLevel)
      match = bestMatch(paras.slice(parentIndex + 1, sectionLength === -1 ? paras.length : parentIndex + 1 + sectionLength))
    }
    if (!match && firstHeadingLevel + i - 1 === 1) match = bestMatch(paras)
    found.push(match)
  })
  return found
}

/**
 * Add a new paragraph and preceding heading(s) to a note. If the headings already exist, then don't add them again, but insert the paragraph after the existing headings.
 * Note: blank headings in headingArray are ignored. See findHeadingHierarchyInNote() for how existing headings are matched.
 * @test in jgclark.QuickCapture/index.js, and helpers/__tests__/NPMoveItems.test.js
 *
 * @param {TNote} destNote
 * @param {string} paraText
 * @param {ParagraphType} paragraphType
 * @param {Array<string>} headingArray - the headings from H1 (or H2) downwards
 * @param {number} firstHeadingLevel - the level of the first heading given (1, 2, 3, etc.)
 * @param {boolean?} shouldAppend? - whether to append the paragraph after the headings or not. (Default: false)
 * @param {boolean} createMissingHeadings? - if false, then use the lowest heading in the hierarchy that already exists, or the start of the note if none do (default: true)
 */
export function smartCreateSectionsAndPara(
  destNote: TNote,
  paraText: string,
  paragraphType: ParagraphType,
  headingArray: Array<string>,
  firstHeadingLevel: number,
  shouldAppend: boolean = false,
  createMissingHeadings: boolean = true,
): void {
  try {
    // Ignore blank headings, as they can never be matched, and so would be added again on every call
    const headings = headingArray.filter((h) => stripFoldedHeadingEllipsis(h ?? '') !== '')

    // Note: call this before reading paragraphs, as it can add a line to an empty note
    const startOfActive = findStartOfActivePartOfNote(destNote)
    const parasBefore = destNote.paragraphs
    const existingHeadingParas = findHeadingHierarchyInNote(destNote, headings, firstHeadingLevel)
    logDebug('paragraph/smartCreateSectionsAndPara', `existingHeadingParas: [${String(existingHeadingParas.map((p) => p?.content ?? ''))}]`)

    // The heading to add the para under: its text as it is in destNote, and its line
    let targetHeading = ''
    let targetLineIndex = NaN

    if (createMissingHeadings) {
      let latestInsertionLineIndex = startOfActive
      const insertedAt: Array<number> = []
      // Allow for any headings added above a line since we read its lineIndex
      const currentLineIndex = (originalLineIndex: number): number =>
        insertedAt.reduce((lineIndex, inserted) => (inserted <= lineIndex ? lineIndex + 1 : lineIndex), originalLineIndex)
      for (let i = 0; i < headings.length; i++) {
        const thisHeadingPara = existingHeadingParas[i]
        if (thisHeadingPara) {
          targetLineIndex = currentLineIndex(thisHeadingPara.lineIndex)
          targetHeading = thisHeadingPara.content
          // Any new sub-heading needs to go after the lines directly under this heading, otherwise it would take them over
          let endOfOwnLines = thisHeadingPara.lineIndex + 1
          while (endOfOwnLines < parasBefore.length && parasBefore[endOfOwnLines].type !== 'title') endOfOwnLines++
          while (endOfOwnLines > thisHeadingPara.lineIndex + 1 && parasBefore[endOfOwnLines - 1].type === 'empty') endOfOwnLines--
          latestInsertionLineIndex = currentLineIndex(endOfOwnLines)
        } else {
          // Heading doesn't exist, so add it
          targetLineIndex = shouldAppend ? findEndOfActivePartOfNote(destNote) + 1 : latestInsertionLineIndex
          targetHeading = headings[i]
          destNote.insertHeading(targetHeading, targetLineIndex, asValidHeadingLevel(firstHeadingLevel + i))
          insertedAt.push(targetLineIndex)
          logDebug('paragraph/smartCreateSectionsAndPara', `added heading "${targetHeading}" at line ${String(targetLineIndex)} level ${String(firstHeadingLevel + i)}`)
          latestInsertionLineIndex = targetLineIndex + 1
        }
      }
    } else {
      for (const p of existingHeadingParas) {
        if (p) {
          targetHeading = p.content
          targetLineIndex = p.lineIndex
        }
      }
    }

    // Finally add the paragraph in the section of the lowest heading. ShouldAppend determines whether to add it at the start or end of that section.
    if (targetHeading === '') {
      logDebug('paragraph/smartCreateSectionsAndPara', `no heading to use, so adding para to ${shouldAppend ? 'end' : 'start'} of note`)
      if (shouldAppend) {
        smartAppendPara(destNote, paraText, paragraphType)
      } else {
        smartPrependPara(destNote, paraText, paragraphType)
      }
    } else if (shouldAppend) {
      destNote.addParagraphBelowHeadingTitle(paraText, paragraphType, targetHeading, true, false)
    } else {
      // Use line index not heading title, as the title can be in the note more than once, or be folded
      destNote.insertParagraph(paraText, targetLineIndex + 1, paragraphType)
    }
    logDebug('paragraph/smartCreateSectionsAndPara', `added para under heading "${targetHeading}"`)
  } catch (err) {
    logError('paragraph/smartCreateSectionsAndPara', err.message)
  }
}

/**
 * Add a new paragraph and preceding heading(s) to a note. If the headings already exist, then don't add them again, but insert the paragraph after the existing headings.
 * @test in jgclark.QuickCapture/index.js
 *
 * @param {TNote} destNote
 * @param {string} paraText
 * @param {ParagraphType} paragraphType
 * @param {Array<string>} headingArray - the headings from H1 (or H2) downwards
 * @param {number} firstHeadingLevel - the level of the first heading given (1, 2, 3, etc.)
 * @param {boolean?} shouldAppend? - whether to append the paragraph after the headings or not. (Default: false)
 */
export function createSectionsAndParaAfterPreamble(
  destNote: TNote,
  paraText: string,
  paragraphType: ParagraphType,
  headingArray: Array<string>,
  firstHeadingLevel: number,
): void {
  try {
    // Work out which of the given headings already exist.
    // Form a parallel array of existing headings, with empty strings for any that don't exist.
    const existingHeadingParas: Array<TParagraph | string> = []
    let notExistingHeadings = 0
    for (const h of headingArray) {
      const existingHeading = findHeading(destNote, h)
      if (existingHeading) {
        existingHeadingParas.push(existingHeading)
      } else {
        // Heading doesn't exist, so add an empty string to the array
        existingHeadingParas.push('')
        notExistingHeadings++
      }
    }

    logDebug('paragraph/smartCreateSectionsAndPara', `existingHeadingParas: [${String(existingHeadingParas.map((p) => p.content || ''))}]`)
    let latestInsertionLineIndex = endOfPreambleSection(destNote)

    // Now use insertHeading() to add any headings that don't already exist
    if (notExistingHeadings > 0) {
      // Get start of active part of note
      // Add the headings
      for (let i = 0; i < existingHeadingParas.length; i++) {
        if (typeof existingHeadingParas[i] !== 'string') {
          const thisHeadingPara = existingHeadingParas[i]
          latestInsertionLineIndex = thisHeadingPara.lineIndex + 1
          logDebug(
            'paragraph/smartCreateSectionsAndPara',
            `noting existing heading "${thisHeadingPara.content}" at line ${String(latestInsertionLineIndex - 1)} level ${String(thisHeadingPara.headingLevel)}`,
          )
        } else {
          // Heading doesn't exist, so add it
          let insertionIndex = 0
          insertionIndex = latestInsertionLineIndex
          const thisHeadingLevel = asValidHeadingLevel(firstHeadingLevel + i)
          destNote.insertHeading(headingArray[i], insertionIndex, thisHeadingLevel) // add the heading
          logDebug('paragraph/smartCreateSectionsAndPara', `added heading "${headingArray[i]}" at line ${String(insertionIndex)} level ${String(firstHeadingLevel + i)}`)
          latestInsertionLineIndex = insertionIndex + 1
        }
      }
    } else {
      logDebug('paragraph/smartCreateSectionsAndPara', `all existingHeadingParas found, so only need to add the paragraph`)
    }

    // Finally add the paragraph after the last heading in headingArray
    destNote.addParagraphBelowHeadingTitle(paraText, paragraphType, headingArray[headingArray.length - 1], false, false)
    logDebug('paragraph/smartCreateSectionsAndPara', `inserting para after heading "${headingArray[headingArray.length - 1]}" (i.e. line ${String(latestInsertionLineIndex + 1)})`)
  } catch (err) {
    logError('paragraph/smartCreateSectionsAndPara', err.message)
  }
}

/**
 * Insert multiple lines of text to a chosen note, as separate paragraphs
 * Note: does work on a single line too.
 * @author @jgclark
 * @test in jgclark.QuickCapture/index.js
 *
 * @param {CoreNoteFields} note - the note (or Editor) to prepend to
 * @param {number} insertionIndex - the line to insert the text at
 * @param {Array<string>} paraTextArr - an array of text to prepend
 * @param {Array<ParagraphType>} paragraphTypeArr - a matching array of the type of the paragraphs to prepend
 */
export function insertParas(note: TNote, insertionIndex: number, paraTextArr: Array<string>, paraTypeArr: Array<ParagraphType>): void {
  if (!note) {
    logError('paragraph/insertParas', `note is undefined`)
    return
  }
  if (insertionIndex < 0) {
    logError('paragraph/insertParas', `insertionIndex is negative: ${insertionIndex}. Stopping.`)
    return
  }
  if (insertionIndex > note.paragraphs.length) {
    logError('paragraph/insertParas', `insertionIndex (${insertionIndex}) is greater than the number of paragraphs in the note (${note.paragraphs.length}). Stopping.`)
    return
  }
  logDebug('paragraph/insertParas', `inserting ${String(paraTextArr.length)} paras; starting at line = ${insertionIndex}`)
  // Insert the text as paragraphs from this point
  for (let i = 0; i < paraTextArr.length; i++) {
    logDebug('paragraph/insertParas', `- ${String(i)}: "${paraTextArr[i]}" type ${paraTypeArr[i]}`)
    note.insertParagraph(paraTextArr[i], insertionIndex + i, paraTypeArr[i])
  }
}

/**
 * True for an empty line (type 'empty', or whitespace-only content).
 * Separators are not blank; callers stop on those separately.
 * @param {TParagraph} para
 * @returns {boolean}
 */
export function isBlankParagraph(para: TParagraph): boolean {
  if (para.type === 'empty') return true
  const text = para.rawContent ?? para.content ?? ''
  return text.trim() === ''
}

/**
 * Works out where the first 'active' line of the note is, following the first paragraph of type 'title', or frontmatter (if present).
 * Note: given this is a precursor to writing to a note, it first checks if the note is completely empty (0 lines). If so, a first 'empty' line is added, to avoid edge cases in calling code.
 * Note: now also copes with a frontmatter section but with a `# title` line that comes after it.
 * Note: For the line index after skipping any preamble (e.g. #metadata lines), use endOfPreambleSection().
 * Note: Really should live in helpers/NPParagraph.js, but that introduces a circular dependency, so leaving here.
 * @author @jgclark
 * @tests in jest file
 * @param {TNote} note - the note to assess
 * @returns {number} - the line index number
 */
export function findStartOfActivePartOfNote(note: CoreNoteFields): number {
  try {
    let startOfActive = NaN
    let paras = note.paragraphs
    // First check there's actually anything at all! If note, add a first empty paragraph
    if (paras.length === 0) {
      logInfo(`paragraph/findStartOfActivePartOfNote`, `Note was empty; adding a blank line to make writing to the note work`)
      note.appendParagraph('', 'empty')
      return 0
    }

    const endOfFMIndex: number = endOfFrontmatterLineIndex(note) || 0
    // logDebug(`paragraph/findStartOfActivePartOfNote`, `endOfFMIndex: ${String(endOfFMIndex)}`)
    if (endOfFMIndex === 0) {
      // No frontmatter found
      if (paras[0].type === 'title' && paras[0].headingLevel === 1) {
        // logDebug(`paragraph/findStartOfActivePartOfNote`, `No frontmatter, but H1 title found -> next line`)
        startOfActive = 1
      } else {
        // logDebug(`paragraph/findStartOfActivePartOfNote`, `No frontmatter or H1 title found -> first line`)
        startOfActive = 0
      }
    } else {
      // logDebug(`paragraph/findStartOfActivePartOfNote`, `Frontmatter found, finishing at line ${String(endOfFMIndex)}, so looking at line after it`)
      startOfActive = endOfFMIndex + 1
      // But if that line is a `# title` line, then skip it
      if (paras[startOfActive].type === 'title' && paras[startOfActive].headingLevel === 1) {
        startOfActive += 1
      }
    }
    // If there is no line after title or FM, add a blank line to use (NB: length = line index + 1)
    if (paras.length === startOfActive) {
      logDebug(
        'paragraph/findStartOfActivePartOfNote',
        `Added a blank line after title/frontmatter of '${displayTitle(note)}' because paras.length=${paras.length} === startOfActive=${startOfActive}`,
      )
      note.appendParagraph('', 'empty')
      paras = note.paragraphs
      startOfActive = paras.length - 1
    }

    return startOfActive
  } catch (err) {
    logError('paragraph/findStartOfActivePartOfNote', err.message)
    return NaN // for completeness
  }
}

/**
 * Returns the line index of the first content line after any preamble (e.g. #metadata or plain text) following title/frontmatter.
 * Skips past any front-matter-like section in a project note: from the start-of-active line, scans to the next heading, task/checklist, code, or separator/blank.
 * @author @jgclark
 * @tests in jest file
 * @param {CoreNoteFields} note - the note to assess
 * @returns {number} - the line index number
 */
export function endOfPreambleSection(note: CoreNoteFields): number {
  try {
    let startOfActive = findStartOfActivePartOfNote(note)
    const paras = note.paragraphs
    // Skip past any preamble: run on to next heading, task/checklist, code, or separator/blank
    for (let i = startOfActive; i < paras.length; i++) {
      const p = paras[i]
      if (['open', 'done', 'scheduled', 'cancelled', 'checklist', 'checklistDone', 'checklistScheduled', 'checklistCancelled', 'title', 'code'].includes(p.type)) {
        startOfActive = i
        break
      } else if (p.type === 'separator' || p.type === 'empty') {
        startOfActive = i + 1
        break
      }
    }
    return startOfActive
  } catch (err) {
    logError('paragraph/endOfPreambleSection', err.message)
    return NaN
  }
}

/**
 * Works out where the first ## Done (or other supplied archive heading names) or ## Cancelled section starts, if present, and returns the paragraph before that.
 * Works with folded Done or Cancelled sections.
 * If the result is a separator, use the line before that instead
 * If neither Done or Cancelled present, return the last non-empty lineIndex.
 * Returns -1 when a Done or Cancelled heading is the first paragraph, so there is no active line before it.
 * Pass the same paragraph list you will index. Editor.paragraphs and Editor.note.paragraphs differ when the note has frontmatter.
 * @author @jgclark
 * @tests in jest file
 *
 * @param {TNote} note - the note to assess
 * @param {Array<string>} doneHeadingNames? - optional list of level-2 heading names that mark the start of an archive section (default: ['Done'])
 * @returns {number} - the index number (counting from zero), or -1 when the archive heading is the first line
 */
export function findEndOfActivePartOfNote(note: CoreNoteFields, doneHeadingNames?: Array<string> = ['Done']): number {
  try {
    const paras = note.paragraphs
    let lineCount = paras.length

    // If no lines, return 0
    if (lineCount === 0) {
      return 0
    } else {
      // If last line is empty, ignore it.
      if (paras[paras.length - 1].type === 'empty') {
        // logDebug('paragraph/findEndOfActivePartOfNote', `last para is empty so ignoring it`)
        lineCount--
      }

      // -1 means "not found". Line 0 is a real paragraph, so it cannot be the not-found value.
      const NOT_FOUND = -1

      // Find first example of any configured "Done" archive heading
      // (defaults to exact match on 'Done', but also allows a trailing ' ...' / ' …')
      const doneHeaderLines = paras.filter(
        (p) =>
          doneHeadingNames.some((name) => isParaAMatchForHeading(p, name, 2)),
      ) ?? []
      let doneHeaderLine = doneHeaderLines.length > 0 ? doneHeaderLines[0].lineIndex : NOT_FOUND
      // Now check to see if previous line was a separator; if so use that line instead
      if (doneHeaderLine > 0 && paras[doneHeaderLine - 1].type === 'separator') {
        doneHeaderLine -= 1
      }
      // Find first example of ## Cancelled
      const cancelledHeaderLines = paras.filter((p) => p.headingLevel === 2 && p.content.startsWith('Cancelled')) ?? []
      let cancelledHeaderLine = cancelledHeaderLines.length > 0 ? cancelledHeaderLines[0].lineIndex : NOT_FOUND
      // Now check to see if previous line was a separator; if so use that line instead
      if (cancelledHeaderLine > 0 && paras[cancelledHeaderLine - 1].type === 'separator') {
        cancelledHeaderLine -= 1
      }

      // Done wins when both exist. A heading on line 0 means there is no active line before it.
      const archiveLine = doneHeaderLine >= 0 ? doneHeaderLine : cancelledHeaderLine
      const endOfActive = archiveLine >= 0 ? archiveLine - 1 : lineCount > 1 ? lineCount - 1 : 0
      // logDebug('paragraph/findEndOfActivePartOfNote', `doneHeaderLine = ${doneHeaderLine}, cancelledHeaderLine = ${cancelledHeaderLine} endOfActive = ${endOfActive}`)
      return endOfActive
    }
  } catch (err) {
    logError('paragraph/findEndOfActivePartOfNote', err.message)
    return NaN // for completeness
  }
}

/**
 * Get the paragraph from the passed content (using exact match)
 * @author @jgclark
 *
 * @param {CoreNoteFields} note
 * @param {string} contentToFind
 * @return {TParagraph | void} pargraph object with that content, or null if not found
 */
export function getParaFromContent(note: CoreNoteFields, contentToFind: string): TParagraph | void {
  const { paragraphs } = note
  for (const p of paragraphs) {
    if (p.content === contentToFind) {
      return p
    }
  }
  logWarn('helper/getParaFromContent', `warning couldn't find '${contentToFind}`)
  return
}

/**
 * Find a note's heading/title that matches the string given (first both are trimmed to remove leading/trailing whitespace). If 'includesString' is true, it matches any heading/title that just _includes_ the string (i.e. is a substring).
 * It returns the first matching heading/title paragraph, irrespective of heading level, or null if not found.
 * Note: There's a copy in helpers/NPParagaph.js to avoid a circular dependency
 * @author @dwertheimer
 *
 * @param {CoreNoteFields} note
 * @param {string} headingToFind to find (exact match if includesString is set to false)
 * @param {boolean} includesString - search for a paragraph which simply includes the string vs. exact match (default: false - require strict match)
 * @returns {TParagraph | null} - returns the actual paragraph or null if not found
 * @tests in jest file
 */
export function findHeading(note: CoreNoteFields, headingToFind: string, includesString: boolean = false): TParagraph | null {
  if (headingToFind && headingToFind !== '') {
    const paragraphs = note.paragraphs
    const searchTerm = stripFoldedHeadingEllipsis(headingToFind)
    const para = paragraphs.find((paragraph) => {
      if (paragraph.type !== 'title') return false
      if (includesString) {
        return stripFoldedHeadingEllipsis(paragraph.content).includes(searchTerm)
      }
      // Fold-aware exact match (either side may carry a NotePlan fold ellipsis)
      return isParaAMatchForHeading(paragraph, searchTerm, paragraph.headingLevel ?? 0)
    })

    if (para) return para
  }
  return null
}

/**
 * Find a note's heading/title whose start matches the given string (ignoring case).
 * Example: given 'JOURNAL' matches heading 'Journal for 3.4.22' or the other way around
 * @author @jgclark
 *
 * @param {CoreNoteFields} note
 * @param {string} headingToFind
 * @returns {string} - returns the matching (probably shorter) title/heading or empty if not found
 * @tests in jest file
 */
export function findHeadingStartsWith(note: CoreNoteFields, headingToFind: string): string {
  if (headingToFind) {
    const headingToFindLC = headingToFind.toLowerCase()
    const paragraphs = note.paragraphs
    const para = paragraphs.find(
      (paragraph) =>
        paragraph.type === 'title' &&
        paragraph.content.trim() !== '' && // otherwise a blank heading matches everything
        (paragraph.content.toLowerCase().startsWith(headingToFindLC) ||
          headingToFindLC === paragraph.content.toLowerCase() ||
          headingToFindLC.startsWith(paragraph.content.toLowerCase())),
    )

    if (para) return para.content
  }
  return ''
}

/**
 * Remove duplicate synced lines (same content, same blockID, different files), and return only one copy of each
 * @param {Array<TParagraph>} paras
 * @returns {Array<TParagraph>} unduplicated paragraphs
 * @author @dwertheimer
 */
export function removeDuplicateSyncedLines(paras: $ReadOnlyArray<TParagraph>): $ReadOnlyArray<TParagraph> {
  const notSyncedArr = []
  const syncedMap: Map<string, TParagraph> = new Map()
  paras.forEach(function (p) {
    if (p.blockId) {
      syncedMap.set(p.blockId, p)
    } else {
      notSyncedArr.push(p)
    }
  })
  return [...syncedMap.values(), ...notSyncedArr]
}

/**
 * Return numeric Priority of a task from a marker at the start of the main content (`!`, `!!`, `!!!`, `>>`).
 * Whitespace has to follow the marker. Indent and a task marker before that are ignored.
 * `>>` is priority 4. No priority is 0.
 * Same reading as sorting's getNumericPriority for these markers (see getLeadingPriorityMarkerLevel).
 * @param {string} content
 * @returns {number} 0 (none) to 4.
 */
export function getTaskPriority(content: string): number {
  return getLeadingPriorityMarkerLevel(content)
}

/**
 * Remove task Priority Indicators (!, !!, !!!, >>) from start of content (was: any where in line except starting an image tag, or at start/end of a word).
 * @param {string} content
 * @returns {string} content minus any priority indicators
 */
export function removeTaskPriorityIndicators(content: string): string {
  // let output = content.replace(/\B\!+\B(?!\[)/g, '') // not in middle of word, or starting an image tag
  return stripLeadingPriorityMarker(content)
}

// Leading marker only, and only with whitespace after it. `!` / `>>` anywhere else
// (a due date, "Wow!", an image, `>>Urgent`) stays. Indent and a task marker in front stay too.

// NotePlan's priority markers, indexed by level (0 = none)
const PRIORITY_LEVELS = ['', '!', '!!', '!!!', '>>']

/**
 * Change the priority in a task to '!', '!!', '!!!', '>>' (or remove priority)
 * @author @dwertheimer updated by @jgclark
 * @param {TParagraph} input - the task/pagraph to be processed
 * @param {string} priorityString - the new priority ('!', '!!', '!!!', '>>', or '' for none). Anything else (e.g. '!!!!', which NotePlan doesn't recognise) removes the priority.
 * @param {boolean} - commit the change after the change is made (default false)
 * @returns {string} the resulting updated paragraph's content
 * Note: If the third param is missing or false, THE CHANGE HAS NOT BEEN COMMITTED YET. You should use note.updateParagraph(s) to commit the change you receive back.
 * Note: Ideally lives in NPParagraph.js, but putting it here avoids a circular dependency
 */
export function changePriority(inputPara: TParagraph, prioStr: string, commitChange?: boolean = false): string {
  const outputPara = inputPara
  let marker = prioStr
  if (!PRIORITY_LEVELS.includes(marker)) {
    logWarn('changePriority', `'${prioStr}' is not a NotePlan priority marker, so removing the priority instead`)
    marker = ''
  }
  outputPara.content = setLeadingPriorityMarker(outputPara.content, marker)
  commitChange && outputPara.note ? outputPara.note.updateParagraph(outputPara) : null
  return outputPara.content
}

/**
 * Level to cycle from. Uses the same reading as sorting in the Dashboard (getNumericPriority). 
 * Empty content is -1 there; treat that as "no priority" (0).
 * More than four leading '!' (the `>>` level) cycles as 4.
 * @param {TParagraph} input
 * @returns {number} 0..4
 */
function priorityLevelForCycle(input: TParagraph): number {
  const level = getNumericPriorityFromPara(input)
  if (level < 0) return 0
  if (level > 4) return 4
  return level
}

/**
 * Cycle the priority level of a task up: none -> ! -> !! -> !!! -> >> -> none
 * Written originally to suit a single UI window in the Dashboard.
 * @author @jgclark
 * @param {TParagraph} input - the task/pagraph to be processed
 * @returns {string} the resulting updated paragraph's content
 */
export function cyclePriorityStateUp(input: TParagraph): string {
  const currentPriorityLevel = priorityLevelForCycle(input)
  const newPriorityLevel = (currentPriorityLevel + 1) % 5
  return changePriority(input, PRIORITY_LEVELS[newPriorityLevel], true)
}

/**
 * Cycle the priority level of a task down: none -> >> -> !!! -> !! -> ! -> none
 * Written for the Dashboard.
 * @author @jgclark
 * @param {TParagraph} input - the task/pagraph to be processed
 * @returns {string} the resulting updated paragraph's content
 */
export function cyclePriorityStateDown(input: TParagraph): string {
  const currentPriorityLevel = priorityLevelForCycle(input)
  // (level - 1) % 5 is -1 in JS when level is 0, and PRIORITY_LEVELS[-1] is undefined.
  const newPriorityLevel = (currentPriorityLevel + 4) % 5
  return changePriority(input, PRIORITY_LEVELS[newPriorityLevel], true)
}

export type TagsList = { hashtags: Array<string>, mentions: Array<string> } //include the @ and # characters

// These Regexes are different from the ones in taskHelpers because they include the # or @
export const HASHTAGS: RegExp = /\B(#[a-zA-Z0-9\/]+\b)/g
export const MENTIONS: RegExp = /\B(@[a-zA-Z0-9\/]+\b)/g

/**
 * Takes in a string and returns an object with arrays of #hashtags and @mentions (including the @ and # characters)
 * @param {string} content : ;
 * @param {boolean} includeSymbol : if true, includes the @ and # characters in the returned values, if false, it does not [default: true];
 * @returns {TagsList} {hashtags: [], mentions: []}
 */

export function getTagsFromString(content: string, includeSymbol: boolean = true): TagsList {
  const hashtags = getElementsFromTask(content, HASHTAGS).map((tag) => (includeSymbol ? tag : tag.slice(1)))
  const mentions = getElementsFromTask(content, MENTIONS).map((tag) => (includeSymbol ? tag : tag.slice(1)))
  return { hashtags, mentions }
}

/**
 * Take a line and simplify by removing blockIDs, start-of-line markers, and trim start/end.
 * Note: different from simplifyParaContent() which doesn't do as much.
 * @author @jgclark
 * @param {string} rawContentIn
 * @returns {string} simplified output
 */
export function simplifyRawContent(rawContentIn: string): string {
  try {
    // Remove start-of-line markers
    let output = rawContentIn.slice(getLineMainContentPos(rawContentIn))
    // Remove blockIDs (which otherwise can mess up the other sync'd copies)
    output = output.replace(/\^[A-z0-9]{6}([^A-z0-9]|$)/g, '')
    // Trim whitespace at start/end
    output = output.trim()
    return output
  } catch (error) {
    logError('simplifyRawContent', error.message)
    return '<error>' // for completeness
  }
}

/**
 * Take a line and simplify by removing start-of-line markers, and trim start.
 * Note: different from simplifyRawContent().
 * @author @jgclark
 * @param {string} rawContentIn
 * @returns {string}
 */
export function convertRawContentToContent(rawContentIn: string): string {
  try {
    // Remove start-of-line markers
    let output = rawContentIn.slice(getLineMainContentPos(rawContentIn))
    // Trim whitespace at start/end
    output = output.trim()
    return output
  } catch (error) {
    logError('convertRawContentToContent', error.message)
    return '<error>' // for completeness
  }
}

/**
 * Calculate indent level for a line from its raw content.
 * Counts leading tab characters as one indent each, and leading spaces as one indent per two spaces.
 * Intended to work around cases where the NotePlan API's .indents value is unreliable.
 * @author @Cursor guided by @jgclark
 *
 * @param {string} rawContentIn
 * @returns {number} calculated indent level (0 for no indent)
 */
export function getIndentLevelFromRawContent(rawContentIn: string): number {
  try {
    if (!rawContentIn || rawContentIn === '') {
      return 0
    }
    let indentLevel = 0
    let i = 0
    const len = rawContentIn.length

    while (i < len) {
      const ch = rawContentIn[i]
      if (ch === '\t') {
        indentLevel += 1
        i += 1
      } else if (ch === ' ') {
        let spaceCount = 0
        while (i < len && rawContentIn[i] === ' ') {
          spaceCount += 1
          i += 1
        }
        indentLevel += Math.floor(spaceCount / 2)
      } else {
        break
      }
    }

    return indentLevel
  } catch (error) {
    logError('getIndentLevelFromRawContent', error.message)
    return 0
  }
}

/**
 * Function to write paragraphs either to top of note, bottom of note, or after a heading.
 * Note: there is no API function to insert multiple paragraphs in one go, so we have to insert a raw text string version of the paragraphs that includes multiple lines.
 * Note: now can't simply use note.addParagraphBelowHeadingTitle() as we have more options than it supports.
 * @author @jgclark
 *
 * @param {TNote} destinationNote
 * @param {Array<TParagraph>} paragraphs
 * @param {string} headingToFind if empty, means 'end of note'. Can also be the special string '<<top of note>>' or '<<bottom of note>>'
 * @param {string} whereToAddInSection to add after a heading: 'start' or 'end'
 * @param {boolean} allowNotePreambleBeforeHeading?
 * @param {string?} firstParaSuffix optional text appended to the first inserted line only (e.g. a date backlink). Does not mutate `paragraphs`.
 * @param {((rawFirstLine: string) => string)?} firstParaRawRewrite optional rewrite of the first inserted raw line only (e.g. strip a [[note link]]). Does not mutate `paragraphs`.
 * @param {((text: string) => string)?} insertedTextRewrite optional rewrite of the full inserted text (e.g. retarget embedded images). Does not mutate `paragraphs`.
 */
export function addParagraphsToNote(
  destinationNote: TNote,
  paragraphs: Array<TParagraph>,
  headingToFind: string,
  whereToAddInSection: string,
  allowNotePreambleBeforeHeading: boolean,
  firstParaSuffix: string = '',
  firstParaRawRewrite: ?((rawFirstLine: string) => string) = null,
  insertedTextRewrite: ?((text: string) => string) = null,
): void {
  try {
    if (paragraphs.length === 0) {
      throw new Error('No paragraphs to add!')
    }
    logDebug('paragraph/addParagraphsToNote', `-> adding ${paragraphs.length} paragraphs to note '${displayTitle(destinationNote)}' under heading '${headingToFind}'. whereToAddInSection=${whereToAddInSection}`)
    // Turn the paragraphs into a (multi-line) text string.
    // Optional first-line rewrite/suffix are applied without mutating source paragraphs
    // (mutating TParagraph.content before removeParagraphs breaks NotePlan's delete matching).
    let selectedParasAsText = parasToText(paragraphs)
    if (selectedParasAsText !== '' && (firstParaRawRewrite != null || firstParaSuffix !== '')) {
      const lines = selectedParasAsText.split('\n')
      if (firstParaRawRewrite != null) {
        lines[0] = firstParaRawRewrite(lines[0])
      }
      if (firstParaSuffix !== '') {
        lines[0] = `${lines[0]}${firstParaSuffix}`
      }
      selectedParasAsText = lines.join('\n')
    }
    if (insertedTextRewrite != null && selectedParasAsText !== '') {
      selectedParasAsText = insertedTextRewrite(selectedParasAsText)
    }

    const destinationNoteParas = destinationNote.paragraphs
    let insertionIndex: number
    // Now add the text to the destination note
    if (headingToFind === destinationNote.title || headingToFind === '<<top of note>>' || (headingToFind === '' && whereToAddInSection === 'start')) {
    // insert at the first line in calendar note, or first active line in regular note
      insertionIndex = allowNotePreambleBeforeHeading ? endOfPreambleSection(destinationNote) : findStartOfActivePartOfNote(destinationNote)
      logDebug('paragraph/addParagraphsToNote', `-> top of note, line ${insertionIndex}`)
      destinationNote.insertParagraph(selectedParasAsText, insertionIndex, 'text')

    } else if (headingToFind === '<<bottom of note>>' || (headingToFind === '' && whereToAddInSection === 'end')) {
      // blank return from chooseHeading has special meaning of 'end of note'
      insertionIndex = destinationNoteParas.length + 1 || 0
      logDebug('paragraph/addParagraphsToNote', `-> bottom of note, line ${insertionIndex}`)
      destinationNote.insertParagraph(selectedParasAsText, insertionIndex, 'text')

    } else if (whereToAddInSection === 'start') {
      logDebug('paragraph/addParagraphsToNote', `-> Inserting at start of section '${headingToFind}'`)
      destinationNote.addParagraphBelowHeadingTitle(selectedParasAsText, 'text', headingToFind, false, false)

    } else if (whereToAddInSection === 'end') {
      logDebug('paragraph/addParagraphsToNote', `-> Inserting at end of section '${headingToFind}'`)
      destinationNote.addParagraphBelowHeadingTitle(selectedParasAsText, 'text', headingToFind, true, false)

    } else {
      // Shouldn't get here
      throw new Error(`Can't find heading '${headingToFind}'. Stopping.`)
    }
  } catch (err) {
    logError('paragraph/addParagraphsToNote', err.message)
  }
}

/**
 * Set any complete or cancelled task/checklist paragraph to not complete. Will leave other paragraph types unchanged.
 * @author @jgclark
 * @param {TParagraph} paragraph to set to incomplete
 */
export function setParagraphToIncomplete(p: TParagraph): void {
  if (p.type === 'done') {
    logDebug('setParagraphToIncomplete', `>> changed done -> open`)
    p.type = 'open'
  } else if (p.type === 'cancelled') {
    logDebug('setParagraphToIncomplete', `>> changed cancelled -> open`)
    p.type = 'open'
  } else if (p.type === 'checklistDone') {
    logDebug('setParagraphToIncomplete', `>> changed checklistDone -> checklist`)
    p.type = 'checklist'
  } else if (p.type === 'checklistCancelled') {
    logDebug('setParagraphToIncomplete', `>> changed checklistCancelled -> checklist`)
    p.type = 'checklist'
  }
}

/**
 * Read lines in 'note' and return the rest of the content of the lines that contain fields that start with 'fieldName' parameter before a colon with text after.
 * The matching is done case insensitively, and only in the main region of the note (i.e. _not_ in the frontmatter or 'Done' sections).
 * It ignores any lines which have the right field name, but no text after the colon.
 * Note: see also getFieldParagraphsFromNote() variation on this.
 * @param {TNote} note
 * @param {string} fieldName
 * @returns {Array<string>} the rest of the content of the lines containing fields
 */
export function getFieldsFromNote(note: TNote, fieldName: string): Array<string> {
  try {
    const paras = note.paragraphs
    const startOfActive = findStartOfActivePartOfNote(note)
    const endOfActive = findEndOfActivePartOfNote(note)
    const matchArr = []
    const RE = new RegExp(`^${fieldName}:\\s*(.+)`, 'i') // case-insensitive match at start of line
    for (const p of paras) {
      const matchRE = p.content.match(RE)
      if (matchRE && p.lineIndex >= startOfActive && p.lineIndex <= endOfActive) {
        matchArr.push(matchRE[1])
        // logDebug('getFieldsFromNote', `-> match: '${matchRE[1]}'`)
      }
    }
    // logDebug('getFieldsFromNote()', `-> Found ${matchArr.length} fields matching '${fieldName}' in note '${displayTitle(note)}'`)
    return matchArr
  } catch (error) {
    logError('getFieldsFromNote', error.message)
    return []
  }
}

/**
 * Read lines in 'note' and return any paragraphs that contain fields that start with 'fieldName' parameter before a colon with text after.
 * The matching is done case insensitively, and only in the main region of the note (i.e. _not_ in the frontmatter or 'Done' sections).
 * Note: see also getFieldsFromNote() variation on this.
 * @param {TNote} note
 * @param {string} fieldName
 * @returns {Array<string>} lines containing fields
 */
export function getFieldParagraphsFromNote(note: TNote, fieldName: string): Array<TParagraph> {
  try {
    const paras = note.paragraphs
    const startOfActive = findStartOfActivePartOfNote(note)
    const endOfActive = findEndOfActivePartOfNote(note)
    const matchArr = []
    const RE = new RegExp(`^${fieldName}:\\s*(.+)`, 'i') // case-insensitive match at start of line
    for (const p of paras) {
      const matchRE = p.content.match(RE)
      if (matchRE && p.lineIndex >= startOfActive && p.lineIndex <= endOfActive) {
        matchArr.push(p)
        // logDebug('getFieldParagraphsFromNote', `-> match: '${p.content}'`)
      }
    }
    // logDebug('getFieldParagraphsFromNote()', `Found ${matchArr.length} fields matching '${fieldName}'`)
    return matchArr
  } catch (error) {
    logError('getFieldParagraphsFromNote', error.message)
    return []
  }
}
