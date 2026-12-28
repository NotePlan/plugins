// @flow
//-----------------------------------------------------------------------------
// Pure helper functions for MOCs plugin
// Last updated 2026-12-28 for v0.4.0 by @jgclark with Claude
//-----------------------------------------------------------------------------

import { escapeRegExp } from '@helpers/regexEscape'
import { stripLinksFromString } from '@helpers/stringTransforms'
import { getFilenameWithoutTeamspaceID } from '@helpers/teamspace'

// Letters, combining marks and numbers, in any script. Note: '_' is deliberately not included, so that '_term_' (italics) matches.
const WORD_CHARS = '\\p{L}\\p{M}\\p{N}'

/**
 * Count how many times 'term' occurs in 'content'. Not case sensitive. Any regex special characters in the term are treated literally.
 * If 'wholeWords' is true, then only count whole word matches, as defined in isWholeWordMatch().
 * Note: avoids regex lookbehind, as it isn't supported by JavaScriptCore on older macOS versions.
 * @tests in jest file
 * @param {string} term
 * @param {string} content
 * @param {boolean} wholeWords
 * @returns {number}
 */
export function countTermMatches(term: string, content: string, wholeWords: boolean): number {
  if (term === '') return 0
  const escapedTerm = escapeRegExp(term)
  if (!wholeWords) {
    return (content.match(new RegExp(escapedTerm, 'giu')) ?? []).length
  }
  const re = new RegExp(`(?:^|[^${WORD_CHARS}])${escapedTerm}(?![${WORD_CHARS}])`, 'giu')
  return ((term.includes('://') ? content : stripLinksFromString(content)).match(re) ?? []).length
}

/**
 * Does 'content' contain 'term' as whole word(s)? Not case sensitive.
 * The term can be at the start or end of the line, or next to punctuation. Any regex special characters in it are treated literally.
 * Ignores matches in URLs and the paths of markdown links, unless the term is itself a URL.
 * @tests in jest file
 * @param {string} term
 * @param {string} content
 * @returns {boolean}
 */
export function isWholeWordMatch(term: string, content: string): boolean {
  return countTermMatches(term, content, true) > 0
}

/**
 * Is this note in one of the special folders that are always left out of MOCs (or any of their sub-folders)?
 * Also works for notes in (Team)Spaces.
 * @tests in jest file
 * @param {string} filename
 * @param {string} templateFolder - normally '@Templates'
 * @returns {boolean}
 */
export function isInSpecialFolder(filename: string, templateFolder: string = '@Templates'): boolean {
  const filenameToCheck = getFilenameWithoutTeamspaceID(filename)
  return ['@Archive', '@Templates', '@Trash', templateFolder].some((folder) => filenameToCheck.startsWith(`${folder}/`))
}
