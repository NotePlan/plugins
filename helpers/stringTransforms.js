// @flow
//-----------------------------------------------------------------------------
// String Manipulation functions
// by @jgclark, @dwertheimer
// Last updated 2026-12-27 by @jgclark with Claude
//-----------------------------------------------------------------------------

import { trimString } from '@helpers/dataManipulation'
import {
  getNPWeekStr,
  RE_ISO_DATE,
  RE_NP_WEEK_SPEC,
  RE_NP_MONTH_SPEC,
  RE_NP_QUARTER_SPEC,
  RE_NP_YEAR_SPEC,
  todaysDateISOString,
  DAILY_NOTE_LINK,
  WEEK_NOTE_LINK,
  MONTH_NOTE_LINK,
  QUARTER_NOTE_LINK,
  YEAR_NOTE_LINK,
} from '@helpers/dateTime'
import { clo, JSP, logDebug, logError, logInfo } from '@helpers/dev'
import {
  RE_HASHTAG_G,
  RE_MARKDOWN_LINKS_CAPTURE_G,
  RE_BARE_URI_MATCH_G,
  RE_SYNC_MARKER,
} from '@helpers/regex'

/** Icon shown before the title of links that open outside NotePlan. Its colour comes from generateCSSFromTheme(). */
export const EXTERNAL_LINK_ICON_HTML = '<i class="fa-regular fa-globe externalLinkIcon"></i>'

/**
 * Collapse repeated spaces to a single space and remove trailing whitespace.
 * Leading spaces and tabs are left unchanged.
 * @param {string} input
 * @returns {string}
 */
export function collapseRepeatedSpaces(input: string): string {
  const indentMatch = input.match(/^[ \t]*/)
  const indent = indentMatch ? indentMatch[0] : ''
  const rest = input.slice(indent.length).replace(/[ \t]+$/g, '').replace(/ {2,}/g, ' ')
  return indent + rest
}

/**
 * Truncate visible part of HTML string, without removing any HTML tags, or markdown links.
 * @author @jgclark
 * @tests in jest file
 * @param {string} htmlIn
 * @param {number} maxLength of output (no change if maxLength is 0)
 * @param {boolean} dots - add ellipsis to end?
 * @returns {string} truncated HTML
 */
export function truncateHTML(htmlIn: string, maxLength: number, dots: boolean = true): string {
  if (maxLength === 0) return htmlIn

  let inHTMLTag = false
  let inMDLink = false
  let truncatedHTML = ''
  let lengthLeft = maxLength
  let showDots = dots

  // Walk through the htmlIn string a character at a time.
  // Continue to the end of the string, even if we've run out of length, in order to pick up closing HTML tags.
  for (let index = 0; index < htmlIn.length; index++) {
    // if we've started an HTML tag (i.e. has a > later) stop counting
    if (htmlIn[index] === '<' && htmlIn.slice(index).includes('>')) {
      // logDebug('truncateHTML', `started HTML tag at ${String(index)}`)
      inHTMLTag = true
    }
    // if we've started a MD link tag stop counting
    if (htmlIn[index] === '[' && htmlIn.slice(index).match(/\]\(.*\)/)) {
      // logDebug('truncateHTML', `started MD link at ${String(index)}`)
      inMDLink = true
    }
    // if we're not in a tag or MD link, decrement 'lengthLeft' counter
    if (!inHTMLTag && !inMDLink) {
      lengthLeft--
    }
    // Includes this character if its a tag or we still have length left
    if (lengthLeft >= 0 || inHTMLTag || inMDLink) {
      truncatedHTML += htmlIn[index]
    }
    // Add ellipsis if we've just run out of length and we want to show dots
    if (lengthLeft === 0 && showDots) {
      truncatedHTML += '…'
      // Now need to set showDots to false, so we don't add more dots in certain edge cases
      showDots = false
    }
    if (htmlIn[index] === '>' && inHTMLTag) {
      // Have we closed a tag?
      // logDebug('truncateHTML', `stopped HTML tag at ${String(index)}`)
      inHTMLTag = false
    }
    if (htmlIn[index] === ')' && inMDLink) {
      // Have we closed an MD link?
      // logDebug('truncateHTML', `stopped MD link at ${String(index)}`)
      inMDLink = false
    }
  }
  // logDebug('truncateHTML', `{${htmlIn}} -> {${truncatedHTML}}`)
  return truncatedHTML
}

/**
 * Convert any type of URL in the strimg -- [md](url) or https://bareurl to HTML links
 * @param {string} original
 * @returns {string} the string with any URLs converted to HTML links
 */
export function convertAllLinksToHTMLLinks(original: string): string {
  let output = original
  output = changeBareLinksToHTMLLink(output)
  output = changeMarkdownLinksToHTMLLink(output)
  return output
}

/**
 * Convert bare URLs to display as HTML links. Truncate beyond N characters if 'truncateLength' given.
 * The link display text is the domain name, not the full URI. E.g. https://example.com/path/to/file.html -> example.com
 * Note: this doesn't handle every possible case, e.g. trailing punctuation in the URI can land up in the URI
 * @author @jgclark
 * @tests in jest file
 * @param {string} original string
 * @param {boolean?} addWebIcon before the link? (default: true)
 * @param {number?} truncateLength - truncate the link display text to this length
 */
export function changeBareLinksToHTMLLink(original: string, addWebIcon: boolean = true, truncateLength: number = 0): string {
  let output = original

  const captures = Array.from(original.matchAll(RE_BARE_URI_MATCH_G) ?? [])
  if (captures.length > 0) {
    logDebug('changeBareLinksToHTMLLink', `Found URI in '${original}' with truncateLength ${String(truncateLength)}${addWebIcon ? ' and addWebIcon' : ''}`)
    clo(captures, `${String(captures.length)} results from bare URL matches:`)
    for (const capture of captures) {
      const linkURL = capture[1]
      const URLForDisplay = getLinkDisplayTextFromBareURL(linkURL)
      if (addWebIcon) {
        // not displaying icon
        output = output.replace(linkURL, `<a class="externalLink" href="${linkURL}">${EXTERNAL_LINK_ICON_HTML}${URLForDisplay}</a>`)
      } else {
        output = output.replace(linkURL, `<a class="externalLink" href="${linkURL}">${URLForDisplay}</a>`)
      }
    }
    logDebug('changeBareLinksToHTMLLink', `=> ${output}`)
  } else {
    // logDebug('', `found NO URI in ${original}`)
  }
  return output
}

/**
 * Return a useful short display text for a bare URI.
 * - if there's a domain name use: E.g. https://example.com/path/to/file.html -> example.com
 * - if there's a mailto: URI use the full URI
 * - if there's a tel: URI use the full URI
 * - if there's a different protocol, just use protocol://...
 * @param {string} linkURL
 * @returns {string}
 */
export function getLinkDisplayTextFromBareURL(linkURL: string): string {
  // If there's text between :// and / use that as the display text
  const parts = linkURL.split('://')
  if (parts.length > 1 && parts[1].includes('/')) {
    return parts[1].split('/')[0]
  }
  // If there's no protocol, just return the URL up to any first /
  if (!linkURL.includes('://')) {
    return linkURL.split('/')[0]
  }
  // Return the full URI for mailto: and tel:
  if (linkURL.startsWith('mailto:')) {
    return linkURL
  } else if (linkURL.startsWith('tel:')) {
    return linkURL
  }
  // Otherwise return the protocol...
  return linkURL.split('://')[0] + '://…'
}

/**
 * Change [title](URI) markdown links to <a href="URI">title</a> HTML style
 * @author @jgclark
 * @tests in jest file
 * @param {string} original string
 * @param {boolean?} addWebIcon before the link? (default: true)
 */
export function changeMarkdownLinksToHTMLLink(original: string, addWebIcon: boolean = true): string {
  let output = original
  const captures = Array.from(original.matchAll(RE_MARKDOWN_LINKS_CAPTURE_G) ?? [])
  if (captures.length > 0) {
    // clo(captures, `${String(captures.length)} results from markdown link matches:`)
    // Matches come in pairs, so process a pair at a time
    for (const capture of captures) {
      const linkTitle = capture[1]
      const linkURL = capture[2]
      if (addWebIcon) {
        // not displaying icon
        output = output.replace(`[${linkTitle}](${linkURL})`, `<a class="externalLink" href="${linkURL}">${EXTERNAL_LINK_ICON_HTML}${linkTitle}</a>`)
      } else {
        output = output.replace(`[${linkTitle}](${linkURL})`, `<a class="externalLink" href="${linkURL}">${linkTitle}</a>`)
      }
    }
  }
  return output
}

/**
 * Strip URLs from a string (leaves the [text] of the link intact by default)
 * @author @dwertheimer
 * @tests in jest file
 * @param {string} original
 * @param {boolean} leaveLinkText - if true, leaves the [text] of a wiki link intact
 * @returns {string} the string without any URLs
 */
export function stripLinksFromString(original: string, leaveLinkText: boolean = true): string {
  let output = original
  const captures = Array.from(original.matchAll(/(\[([^\]]+)\]\(([^\)]+)\))|(\w+:\/\/[\w\.\/\?\#\&\d\-\=%*,]+)/g) ?? [])
  if (captures.length > 0) {
    // clo(captures, `${String(captures.length)} results from markdown link matches:`)
    // Matches come in pairs, so process a pair at a time
    for (const capture of captures) {
      if (capture[2]) output = output.replace(capture[1], leaveLinkText ? `[${capture[2]}]` : '') // [text](url)
      else output = output.replace(capture[0], '') // bare url
      output = output.replace(/\s{2,}/, ' ').trimRight()
    }
  }
  return output
}

/**
 * Strip ALL date references from a string
 * @author @jgclark & @dwertheimer
 * @tests in jest file
 * @param {string} original
 * @returns {string} altered string
 */
export function stripDateRefsFromString(original: string): string {
  let output = original
  const REGEX = new RegExp(`(>|<)(${RE_ISO_DATE}|today|${RE_NP_WEEK_SPEC}|${RE_NP_MONTH_SPEC}|${RE_NP_QUARTER_SPEC}|${RE_NP_YEAR_SPEC})`, 'g')
  const captures = output.match(REGEX) ?? []
  if (captures.length > 0) {
    // clo(captures, `results from >(${todaysDateISOString}|today) match:`)
    for (const capture of captures) {
      output = output
        .replace(capture, '')
        .replace(/\s{2,}/, ' ')
        .trimRight()
    }
  }
  return output
}

/**
 * Strip `>today` and scheduled dates of form `>YYYY-MM-DD` that point to today from the input string
 * @author @jgclark
 * @tests in jest file
 * @param {string} original
 * @returns {string} altered string
 */
export function stripTodaysDateRefsFromString(original: string): string {
  let output = original
  const REGEX = new RegExp(`>(${todaysDateISOString}|today)`, 'g')
  const captures = output.match(REGEX) ?? []
  if (captures.length > 0) {
    // clo(captures, `results from >(${todaysDateISOString}|today) match:`)
    for (const capture of captures) {
      output = output
        .replace(capture, '')
        .replace(/\s{2,}/, ' ')
        .trimRight()
    }
  }
  return output
}

/**
 * Strip refs to this week (of form `>YYYY-Www`) from the input string
 * @author @jgclark
 * @tests in jest file
 * @param {string} original
 * @returns {string} altered string
 */
export function stripThisWeeksDateRefsFromString(original: string): string {
  let output = original
  const thisWeekStr = getNPWeekStr(new Date())
  const REGEX = new RegExp(`>${thisWeekStr}`, 'g')
  const captures = output.match(REGEX) ?? []
  if (captures.length > 0) {
    // clo(captures, `results from >${thisWeekStr} match:`)
    for (const capture of captures) {
      output = output
        .replace(capture, '')
        .replace(/\s{2,}/, ' ')
        .trimRight()
    }
  }
  return output
}

/**
 * Strip all `<YYYY-MM-DD` dates from the input string
 * @author @jgclark
 * @tests in jest file
 * @param {string} original
 * @returns {string} altered string
 */
export function stripBackwardsDateRefsFromString(original: string): string {
  let output = original
  const REGEX = new RegExp(`<${RE_ISO_DATE}`, 'g')
  const captures = Array.from(output.matchAll(REGEX) ?? [])
  if (captures.length > 0) {
    // clo(captures, `results from <YYYY-MM-DD match:`)
    for (const capture of captures) {
      output = output
        .replace(capture[0], '')
        .replace(/\s{2,}/, ' ')
        .trimRight()
    }
  }
  return output
}

/**
 * Strip wiki link [[...]] markers from string, leaving the note title
 * @author @jgclark
 * @tests in jest file
 * @param {string} original
 * @returns {string} altered string
 */
export function stripWikiLinksFromString(original: string): string {
  let output = original
  const captures = Array.from(original.matchAll(/\[\[(.*?)\]\]/g) ?? [])
  if (captures.length > 0) {
    // clo(captures, 'results from [[notelinks]] match:')
    for (const capture of captures) {
      output = output.replace(capture[0], capture[1])
    }
  }
  return output
}

/**
 * Strip all #hashtags from string
 * @tests in jest file
 * @author @jgclark
 * @param {string} original
 * @returns {string} changed line
 */
export function stripHashtagsFromString(original: string): string {
  let output = original
  // TODO: matchAll?
  const captures = output.match(RE_HASHTAG_G)
  if (captures) {
    // clo(captures, 'results from hashtag matches:')
    for (const capture of captures) {
      // Extract the full hashtag including #, handling both cases where capture starts with prefix or just the hashtag
      const hashtagMatch = capture.match(/#[A-Za-z][\w/_-]*/)
      if (hashtagMatch) {
        const fullHashtag = hashtagMatch[0]
        // Check if the hashtag is at the start of the string (after removing any prefix from capture)
        const wasAtStart = capture.startsWith('#') || (capture.length > 0 && output.indexOf(capture) === 0)
        output = output.replace(fullHashtag, '')
        output = output.replace(/\s{2,}/, ' ')
        if (wasAtStart) {
          output = output.trimLeft()
        }
        output = output.trimRight()
      }
    }
  }
  return output
}

/**
 * Get all #hashtags from string
 * @tests in jest file
 * @author @jgclark
 * @param {string} original
 * @returns {Array<string>} array of hashtags
 */
export function getHashtagsFromString(original: string): Array<string> {
  const captures = original.matchAll(RE_HASHTAG_G)
  const hashtags: Array<string> = []
  for (const c of captures) {
    hashtags.push(c[1])
  }
  return hashtags
}

/**
 * Strip all @mentions from string,
 * @tests in jest file
 * @author @jgclark
 * @param {string} original
 * @returns {string} changed line
 */
export function stripMentionsFromString(original: string): string {
  let output = original
  // Note: the regex from @EduardMe's file is /(\s|^|\"|\'|\(|\[|\{)(?!@[\d[:punct:]]+(\s|$))(@([^[:punct:]\s]|[\-_\/])+?\(.*?\)|@([^[:punct:]\s]|[\-_\/])+)/ but :punct: doesn't work in JS, so here's my simplified version
  // Match mentions with parenthesized content first (like @mention(123)) - these include the closing paren
  output = output.replace(/(?:\s|^|\"|\(|\)|\')(@[A-Za-z][\w\d\.\-\(\/]*\([^)]*\))/g, (match) => {
    const mentionOnly = match.match(/@[A-Za-z][\w\d\.\-\(\/]*\([^)]*\)/)
    if (mentionOnly) {
      const wasAtStart = match.startsWith('@')
      let result = match.replace(mentionOnly[0], '')
      result = result.replace(/\s{2,}/, ' ')
      if (wasAtStart) {
        result = result.trimLeft()
      }
      result = result.trimRight()
      return result
    }
    return match
  })
  // Then match simple mentions (without parenthesized content) - these don't include closing parens
  const captures = output.match(/(?:\s|^|\"|\(|\)|\')(@[A-Za-z][\w\d\.\-\(\/]*)/g)
  if (captures) {
    // clo(captures, 'results from mention matches:')
    for (const capture of captures) {
      // Extract the full mention including @
      const mentionMatch = capture.match(/@[A-Za-z][\w\d\.\-\(\/]*/)
      if (mentionMatch) {
        const fullMention = mentionMatch[0]
        // Check if the mention is at the start of the string
        const wasAtStart = capture.startsWith('@') || (capture.length > 0 && output.indexOf(capture) === 0)
        output = output.replace(fullMention, '')
        output = output.replace(/\s{2,}/, ' ')
        if (wasAtStart) {
          output = output.trimLeft()
        }
        output = output.trimRight()
      }
    }
  }
  return output
}

/**
 * Strip `^abcdef` blockIDs from string
 * @author @jgclark
 * @tests in jest file
 * @param {string} original
 * @returns {string} changed line
 */
export function stripBlockIDsFromString(original: string): string {
  let output = original
  const REGEX = new RegExp(RE_SYNC_MARKER, 'g')
  const captures = Array.from(output.matchAll(REGEX) ?? [])
  if (captures.length > 0) {
    for (const capture of captures) {
      // logDebug('stripBlockIDsFromString', `- found '${capture[0]}'`)
      output = output.replace(capture[0], '')
    }
    output = collapseRepeatedSpaces(output)
  }
  return output
}

/**
 * Convenience function to strip all mentions and hashtags from a string
 * @param {string} original
 * @returns
 */
export function stripAllTagssFromString(original: string): string {
  /* cleanse clean the string */
  let output = original
  output = stripHashtagsFromString(output)
  output = stripMentionsFromString(output)
  return output
}

/**
 * Strip all internal references (date, blockID) from a string. Optionally also strip hashtags and mentions, and links.
 * TODO: (@jgclark says) ideally remove this, as ...
 * Note: copy available below as stripAllInternalReferencesFromString()
 * @param {string} original
 * @param {boolean} stripTags - also strip hashtags and mentions
 * @param {boolean} stripLinks - also strip links
 * @returns {string}
 */
export function stripAllMarkersFromString(original: string, stripTags: false, stripLinks: false): string {
  /* cleanse clean the string */
  let output = original
  output = stripBlockIDsFromString(output)
  output = stripDateRefsFromString(output)
  // $FlowFixMe[constant-condition]
  if (stripTags) output = stripAllTagssFromString(output)
  // $FlowFixMe[constant-condition]
  if (stripLinks) output = stripLinksFromString(output)
  return output
}

/**
 * Strip all internal references (date, blockID) from a string. Optionally also strip hashtags and mentions, and links.
 * Note: copy with a better name of  stripAllMarkersFromString() above
 * @param {string} original
 * @param {boolean} stripTags - also strip hashtags and mentions
 * @param {boolean} stripLinks - also strip links
 * @returns {string}
 */
export function stripAllInternalReferencesFromString(original: string, stripTags: false, stripLinks: false): string {
  /* cleanse clean the string */
  let output = original
  output = stripBlockIDsFromString(output)
  output = stripDateRefsFromString(output)
  // $FlowFixMe[constant-condition]
  if (stripTags) output = stripAllTagssFromString(output)
  // $FlowFixMe[constant-condition]
  if (stripLinks) output = stripLinksFromString(output)
  return output
}

/**
 * Strip all task markers from the start of a string. (e.g. remove '* [ ]' or '* [x]' or '* [>]' or '* [-]' or '- [ ]' or '- [x]' or '- [-]' and indented versions).
 * @author @jgclark
 * @tests in jest file
 * @param {string} original
 * @returns {string}
 */
export function stripTaskMarkersFromString(original: string): string {
  let output = original
  output = output
  .replace(/^\s*\*\s\[[\s\>x\-]\]\s/, '')
  .replace(/^\s*\-\s\[[\s\>x\-]\]\s/, '')
  .replace(/^\s*\d+\.\s\[[\s\>x\-]\]\s/, '')
  .replace(/^\s*\*\s/, '')
  .replace(/^\s*\-\s/, '')
  .replace(/^\s*\d+\.\s/, '')
  return output
}

/**
 * Strip mailto links from the start of email addresses
 * @param {string} email
 * @returns {string}
 */
export function stripMailtoLinks(email: string): string {
  return email.replace(/^mailto:/, '')
}

/**
 * Convert markdown links to HTML links in 'text' string
 * @param {string} text
 * @returns {string}
 */
export function convertMarkdownLinks(text: string): string {
  return text.replace(/\[([^\]]+)\]\(([^\)]+)\)/g, '<a href="$1">$2</a>')
}

/**
 * Version of URL encode that extends encodeURIComponent()
 * (which does everything except A-Z a-z 0-9 - _ . ! ~ * ' ( ))
 * plus ! ' ( ) [ ] * required by RFC3986, and needed when passing text to JS in some settings
 * Taken from https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/encodeURI#encoding_for_rfc3986
 * @tests in jest file
 * @param {string} input
 * @returns {string} URL-encoded string
 */
export function encodeRFC3986URIComponent(input: string): string {
  // special case that appears in innerHTML
  const dealWithSpecialCase = input
    .replace(/&amp;/g, '&')
    .replace(/&amp%3B/g, '&')
    .replace(/%26amp;/g, '&')
    .replace(/%26amp%3B/g, '&')
  return encodeURIComponent(dealWithSpecialCase)
    .replace(/\[/g, '%5B')
    .replace(/\]/g, '%5D')
    .replace(/!/g, '%21')
    .replace(/'/g, '%27')
    .replace(/\(/g, '%28')
    .replace(/\)/g, '%29')
    .replace(/\*/g, '%2A')
  // .replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
}

/**
 * Reverse of encodeRFC3986URIComponent
 * @author @jgclark
 * @tests in jest file
 * @param {string} input
 * @returns {string}
 */
export function decodeRFC3986URIComponent(input: string): string {
  const decodedSpecials = input.replace(/%5B/g, '[').replace(/%5D/g, ']').replace(/%21/g, '!').replace(/%27/g, "'").replace(/%28/g, '(').replace(/%29/g, ')').replace(/%2A/g, '*')
  return decodeURIComponent(decodedSpecials)
}

/**
 * Remove `>YYYY-MM-DD` and `<YYYY-MM-DD` from a string, except for the ones that are in the format `>YYYY-MM-DD<` which are kept.
 * Note: See removeDateTagsAndToday() for a version that removes other calendar period strings and also '>today'.
 * @author @nmn & @jgclark
 * @tests in jest file
 * @param {string} input
 * @returns {string} output
 */
export function removeDateTags(content: string): string {
  return content
    .replace(new RegExp(DAILY_NOTE_LINK, 'g'), '')
    .replace(/\s{2,}/g, ' ')
    .trimEnd()
}

/**
 * Remove all >YYYY-MM-DD -related things from a line (and optionally week, month, quarter etc. ones also)
 * @author @dwertheimer
 * @tests in jest file
 * @param {string} tag - the incoming text
 * @param {boolean} removeAllSpecialNoteLinks - if true remove >week, >month, >quarter, >year references too
 * @returns
 */
export function removeDateTagsAndToday(tag: string, removeAllCalendarPeriodNoteLinks: boolean = false): string {
  let newString = tag,
    lastPass = tag
  do {
    lastPass = newString
    newString = removeDateTags(tag)
      .replace(removeAllCalendarPeriodNoteLinks ? new RegExp(WEEK_NOTE_LINK, 'g') : '', '')
      .replace(removeAllCalendarPeriodNoteLinks ? new RegExp(MONTH_NOTE_LINK, 'g') : '', '')
      .replace(removeAllCalendarPeriodNoteLinks ? new RegExp(QUARTER_NOTE_LINK, 'g') : '', '')
      .replace(removeAllCalendarPeriodNoteLinks ? new RegExp(YEAR_NOTE_LINK, 'g') : '', '')
      .replace(/>today/, '')
      .replace(/\s{2,}/g, ' ')
      .trimEnd()
  } while (newString !== lastPass)
  return newString
}

/**
 * Remove repeats from a string (e.g. @repeat(1/3) or @repeat(2/3) or @repeat(3/3) or @repeat(1/1) or @repeat(2/2) etc.)
 * because NP complains when you try to rewrite them (delete them).
 * Note: you might want to know about the API introduced in NP 3.15 build 1284/1230: Editor.skipNextRepeatDeletionCheck = true
 * @author @dwertheimer
 * @param {string} content
 * @returns {string} content with repeats removed
 */
export function removeRepeats(content: string): string {
  return content
    .replace(/\@repeat\(\d{1,}\/\d{1,}\)/g, '')
    .replace(/ {2,}/g, ' ')
    .trim()
}

/**
 * Safely evaluates a string representation of an array or object.
 * It assumes the input string is a JavaScript-like array or object structure.
 * We use this to read the form data from the template and turn it into an object.
 * @param {string} str - The string to evaluate.
 * @returns {Array<Object> | Object} - The evaluated array or object.
 * @throws {Error} - Throws an error if the string cannot be evaluated.
 */
export function parseObjectString(str: string): Array<Object> | Object {
  try {
    // Ensure the string is wrapped properly and evaluated in a safe context.
    const result = new Function(`return ${str}`)()

    // Verify that the result is an array or object
    if (!Array.isArray(result) && typeof result !== 'object') {
      throw new Error('The evaluated result is neither an array nor an object.')
    }

    return result
  } catch (error) {
    logError('Failed to evaluate the string:', error.message)
    throw error
  }
}

/**
 * Removes surrounding double quotes from a string if present.
 * Only removes quotes if they wrap the entire string (one at the beginning and one at the end).
 * Whitespace is trimmed before checking for quotes.
 * @param {string} text - The string that may have surrounding double quotes
 * @returns {string} The string with surrounding double quotes removed (if present)
 */
export function stripDoubleQuotes(text: string): string {
  if (!text || typeof text !== 'string') {
    return text
  }
  // Trim whitespace before checking for quotes
  const trimmed = text.trim()
  // Remove double quotes only if they wrap the entire trimmed string
  if (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) {
    return trimmed.slice(1, -1)
  }
  return text
}

/**
 * Validates a string representation of an array or object.
 * It attempts to parse the string and identifies any errors.
 * @param {string} str - The string to validate.
 * @returns {Array<string>} - An array of error messages, if any.
 */
export function validateObjectString(str: string): Array<string> {
  const errors: Array<string> = []
  const lines = str.split('\n')

  // Check for basic syntax errors line by line
  lines.forEach((line, index) => {
    try {
      // Attempt to parse each line individually
      new Function(`return ${line.trim()}`)()
    } catch (error) {
      errors.push(`Error on line ${index + 1}: ${error.message}`)
    }
  })

  // Check for overall structure errors
  try {
    const parsedData = parseObjectString(str)

    // Ensure parsedData is an array or object
    if (Array.isArray(parsedData)) {
      // Additional validation for JSON data types
      parsedData.forEach((item: any, index: number) => {
        if (item.type === 'json') {
          ;['default', 'value'].forEach((field) => {
            if (typeof item[field] === 'string') {
              try {
                JSON.parse(item[field])
              } catch (jsonError) {
                errors.push(`Invalid JSON in '${field}' field at item index ${index}: ${jsonError.message}`)
              }
            }
          })
        }
      })
    } else if (typeof parsedData === 'object') {
      // Handle object case if needed
      // Add specific validation logic for objects if applicable
    } else {
      throw new Error('Parsed data is neither an array nor an object.')
    }
  } catch (error) {
    errors.push(`Overall structure error: ${error.message}`)
  }

  return errors
}

/**
 * Prepares and truncates long Markdown links to just the [title] part, stripping the url.
 * Note: calls trimString() to truncate the string.
 * @author @jgclark
 * @tests in jest file
 * @param {string} markdownIn - The Markdown input string.
 * @param {number} maxLength - The maximum length of the output string.
 * @returns {string}
 */
export function prepAndTruncateMarkdownForDisplay(markdownIn: string, maxLength: number): string {
  // Replace [title](url) with just the [title] part, stripping the url
  const simplifiedLinks = markdownIn.replace(/\[([^\]]+)\]\(([^\)]+)\)/g, '[$1]')
  const textOut = trimString(simplifiedLinks, maxLength)
  return textOut
}
