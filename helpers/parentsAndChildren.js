// @flow
// -----------------------------------------------------------------
// Helpers for working with children/parent paragraphs in a note.
// TODO: finish moving getParaAndAllChildren, isAChildPara from blocks in here.
// Last updated 2026-12-29 by @jgclark with Claude
// -----------------------------------------------------------------

import { TASK_TYPES } from './sorting'
import { clo, JSP, logDebug, logError, logInfo, logWarn, logTimer, timer } from '@helpers/dev'

export type ParentParagraphs = {
  parent: TParagraph,
  children: Array<TParagraph>,
}

/** Minimal shape of a paragraph that these helpers need (TParagraph and TParagraphForDashboard both fit). */
export interface TChildLineSource {
  +type: string;
  +rawContent: string;
  +indents?: number;
  +lineIndex: number;
}

/**
 * Note: not currently used.
 * By definition, a paragraph's .children() method API returns an array of TParagraphs indented underneath it.
 * a grandparent will have its children and grandchildren listed in its .children() method and the child will have the grandchildren also.
 * This function returns only the children of the paragraph, not any descendants, eliminating duplicates.
 * Every paragraph sent into this function will be listed as a parent in the resulting array of ParentParagraphs.
 * Use removeParentsWhoAreChildren() afterwards to remove any children from the array of ParentParagraphs if you only want a paragraph to be listed in one place in the resulting array of ParentParagraphs.
 * @tests in jest file
 * @param {Array<TParagraph>} paragraphs - array of paragraphs
 * @returns {Array<ParentParagraphs>} - array of parent paragraphs with their children
 */
export function getParagraphParentsOnly(paragraphs: Array<TParagraph>): Array<ParentParagraphs> {
  const parentsOnly = []
  for (let i = 0; i < paragraphs.length; i++) {
    const para = paragraphs[i]
    logDebug('getParagraphParentsOnly', `para: "${para.content}"`)
    const childParas = getChildParas(para, paragraphs)
    parentsOnly.push({ parent: para, children: childParas })
  }
  return parentsOnly
}

/**
 * Note: not currently used.
 * Remove any children from being listed as parents in the array of ParentParagraphs
 * This function should be called after getParagraphParentsOnly()
 * If a paragraph is listed as a child, it will not be listed as a parent
 * The paragraphs need to be in lineIndex order for this to work
 * @tests in jest file
 * @param {Array<ParentParagraphs>} everyParaIsAParent - array of parent paragraphs with their children
 * @returns {Array<ParentParagraphs>} - array of parent paragraphs with their children
 */
export function removeParentsWhoAreChildren(everyParaIsAParent: Array<ParentParagraphs>): Array<ParentParagraphs> {
  const childrenSeen: Array<TParagraph> = []
  const parentsOnlyAtTop: Array<ParentParagraphs> = []
  for (let i = 0; i < everyParaIsAParent.length; i++) {
    const p = everyParaIsAParent[i]
    if (childrenSeen.includes(p.parent)) {
      if (p.children.length) {
        childrenSeen.push(...p.children)
      }
      continue // do not list this as a parent, because another para has it as a child
    }
    // concat all p.children to the childrenSeen array (we know they are unique, so no need to check)
    if (p.children.length) {
      childrenSeen.push(...p.children)
    }
    parentsOnlyAtTop.push(p)
  }
  return parentsOnlyAtTop
}

/**
 * Get the direct children paragraphs of a given paragraph (ignore [great]grandchildren)
 * NOTE: the passed "paragraphs" array can be mutated if removeChildrenFromTopLevel is true
 * @tests in jest file
 * @param {TParagraph} para - the parent paragraph
 * @param {Array<TParagraph>} paragraphs - array of all paragraphs
 * @returns {Array<TParagraph>} - array of children paragraphs (NOTE: the passed "paragraphs" array can be mutated if removeChildrenFromTopLevel is true)
 */
export function getChildParas(para: TParagraph, paragraphs: Array<TParagraph>): Array<TParagraph> {
  const childParas = []
  const allChildren = para.children()
  const indentedChildren = getIndentedNonTaskLinesUnderPara(para, paragraphs)
  // concatenate the two arrays, but remove any duplicates that have the same lineIndex
  const allChildrenWithDupes = allChildren ? allChildren.concat(indentedChildren) : indentedChildren
  const allChildrenNoDupes = allChildrenWithDupes.filter((p, index) => allChildrenWithDupes.findIndex((p2) => p2.lineIndex === p.lineIndex) === index)

  if (!allChildrenNoDupes.length) {
    return []
  }

  // someone could accidentally indent twice
  const minIndentLevel = Math.min(...allChildrenNoDupes.map((p) => p.indents))

  for (const child of allChildrenNoDupes) {
    const childIndentLevel = child.indents

    if (childIndentLevel === minIndentLevel) {
      childParas.push(child)
    }
  }

  clo(childParas, `getChildParas of para:"${para.content}", children.length=${allChildrenNoDupes.length}. reduced to:${childParas.length}`)

  return childParas
}

/**
 * Get the parent paragraph for a given paragraph.
 * Note: not tested or used yet.
 * 
 * @param {number} thisParaLineIndex - The paragraph index for which to find the parent.
 * @param {Array<TParagraph>} paragraphs - The array of all paragraphs.
 * @returns {TParagraph | null} - The parent paragraph or null if no parent is found.
 */
export function getParentPara(thisParaLineIndex: number, paragraphs: Array<TParagraph>): TParagraph | null {
  const thisPara = paragraphs[thisParaLineIndex]
  const paraIndentLevel = thisPara.indents

  // Iterate backwards from the current paragraph to find the parent
  for (let i = thisParaLineIndex - 1; i >= 0; i--) {
    const potentialParent = paragraphs[i]
    if (potentialParent.indents < paraIndentLevel) {
      return potentialParent // Found the parent
    }
  }
  return null // No parent found
}

/**
 * Get any indented text paragraphs underneath a given paragraph, excluding tasks
 * Doing this to pick up any text para types that may have been missed by the .children() method, which only gets task paras
 * @tests in jest file
 * @param {TParagraph} para - The parent paragraph
 * @param {Array<TParagraph>} paragraphs - Array of all paragraphs
 * @returns {Array<TParagraph>} - Array of indented paragraphs underneath the given paragraph
 */
export function getIndentedNonTaskLinesUnderPara(para: TParagraph, paragraphs: Array<TParagraph>): Array<TParagraph> {
  const indentedParas = []

  const thisIndentLevel = para.indents
  let lastLineUsed = para.lineIndex

  for (const p of paragraphs) {
    // only get indented lines that are not tasks
    if (p.lineIndex > para.lineIndex && p.indents > thisIndentLevel && lastLineUsed === p.lineIndex - 1) {
      if (TASK_TYPES.includes(p.type)) break // stop looking if we hit a task
      indentedParas.push(p)
      lastLineUsed = p.lineIndex
    }
  }

  return indentedParas
}

/**
 * The nearest task above this paragraph that NotePlan would treat as its parent.
 * Same walk as the old isAChildPara check: stop at a title, blank line, or separator,
 * and accept the first task/checklist of any open/done/cancelled type with a smaller indent.
 * @param {TParagraph} thisPara
 * @param {TNote} thisNote
 * @param {$ReadOnlyArray<TParagraph>?} noteParas - thisNote.paragraphs, if already read. (Reading it is slow on long notes.)
 * @returns {?TParagraph}
 */
export function getParentTaskPara(thisPara: TParagraph, thisNote: TNote, noteParas?: $ReadOnlyArray<TParagraph>): ?TParagraph {
  try {
    const thisLineIndex = thisPara.lineIndex
    const allParas = noteParas ?? thisNote.paragraphs ?? []
    if (allParas.length === 0) {
      logWarn('getParentTaskPara', `-> no note paras found for '${thisNote.filename}'. Ignore this if running in demo mode.`)
      return null
    }

    // Walk backwards from here to the start of the note. Indents, not children(),
    // because children() is too slow when this runs for every open task.
    for (let i = thisLineIndex - 1; i >= 0; i--) {
      const para = allParas[i]
      if (['title', 'empty', 'separator'].includes(para.type)) {
        return null
      }
      if (para.indents < thisPara.indents && ['open', 'scheduled', 'checklist', 'checklistScheduled', 'done', 'doneChecklist', 'cancelled', 'cancelledChecklist'].includes(para.type)) {
        return para
      }
    }
    return null
  } catch (error) {
    logError('blocks/getParentTaskPara', `getParentTaskPara(): ${error.message}`)
    clo(thisPara, "ERROR para:")
    return null
  }
}

export function isAChildPara(thisPara: TParagraph, thisNote: TNote): boolean {
  return getParentTaskPara(thisPara, thisNote) != null
}

/**
 * Indent level of a line, taking the larger of the API's .indents and the leading tabs/spaces in rawContent.
 * (The API sometimes reports 0 for an indented line. See makeDashboardParas.)
 * Note: also used in React WebViews, so no NotePlan API calls in here.
 * @param {TChildLineSource} p
 * @returns {number}
 */
export function effectiveIndentOf(p: TChildLineSource): number {
  const fromApi = typeof p.indents === 'number' ? p.indents : 0
  return Math.max(fromApi, indentLevelOfText(p.rawContent ?? ''))
}

/**
 * Indent level from leading whitespace: a tab is one level, and so are 2 spaces (same rule as getIndentLevelFromRawContent).
 * Note: also used in React WebViews, so no NotePlan API calls in here.
 * @param {string} text
 * @returns {number}
 */
export function indentLevelOfText(text: string): number {
  let level = 0
  let i = 0
  while (i < text.length) {
    if (text[i] === '\t') {
      level++
      i++
    } else if (text[i] === ' ') {
      let spaces = 0
      while (i < text.length && text[i] === ' ') {
        spaces++
        i++
      }
      level += Math.floor(spaces / 2)
    } else {
      break
    }
  }
  return level
}

/**
 * The contiguous block of lines under a parent line: every following line indented deeper than the parent,
 * stopping at the first line that is not, or at a blank line.
 * A blank line that has its own indent (only tabs) also stops it, unless includeIndentedBlanks is set. Paragraph.children()
 * carries on past those, so set it for callers that move or copy a whole block.
 * Indent decides, not type: NotePlan parses an indented `# Heading` as type 'title' (and could an indented `---`
 * as 'separator'), and those are still children. An unindented heading or separator ends the block by its indent.
 * Includes grandchildren, in note order.
 * Unlike Paragraph.children(), this doesn't depend on contentRange, so isn't wrong after other edits to the note (Issue #800).
 * Note: no NotePlan API calls in here, so it can be used in React WebViews.
 * Originally in jgclark.Dashboard/src/taskChildrenText.js, by @dwertheimer & Claude.
 * @tests in jest file
 * @param {TChildLineSource} parent
 * @param {Array<TChildLineSource>} allParas - ALL paragraphs of the note, in lineIndex order (not a filtered list, as lines are found by lineIndex)
 * @param {boolean} includeIndentedBlanks - treat a blank line indented deeper than the parent as part of the block (default: false)
 * @returns {Array<TChildLineSource>}
 */
export function getChildBlock<T: TChildLineSource>(parent: TChildLineSource, allParas: $ReadOnlyArray<T>, includeIndentedBlanks: boolean = false): Array<T> {
  const parentIndent = effectiveIndentOf(parent)
  const block: Array<T> = []
  for (let i = parent.lineIndex + 1; i < allParas.length; i++) {
    const p = allParas[i]
    if (!p || effectiveIndentOf(p) <= parentIndent) break
    if (!includeIndentedBlanks && (p.type === 'empty' || (p.rawContent ?? '').trim() === '')) break
    block.push(p)
  }
  return block
}

/**
 * Get all the lines indented under a paragraph (including [great]grandchildren), in note order.
 * Works from the indents of the note's current lines, as Paragraph.children() can miss lines, or return the wrong ones,
 * after other edits to the note (see Issue #800). It also includes empty bullets, which children() leaves out.
 * If the paragraph isn't found at its lineIndex in those lines, falls back to Paragraph.children().
 * @tests in jest file
 * @param {TParagraph} para
 * @param {$ReadOnlyArray<TParagraph>?} noteParas - ALL paragraphs of its note, if already read. (Reading them is slow on long notes.) Default: para.note.paragraphs
 * @returns {Array<TParagraph>}
 */
export function getAllChildrenOfPara(para: TParagraph, noteParas?: ?$ReadOnlyArray<TParagraph>): Array<TParagraph> {
  const allParas = noteParas ?? para.note?.paragraphs
  const paraInNote = allParas?.[para.lineIndex]
  if (allParas && paraInNote && paraInNote.lineIndex === para.lineIndex && paraInNote.rawContent === para.rawContent) {
    return getChildBlock(para, allParas, true)
  }
  return [...(para.children() ?? [])]
}

/**
 * Get the child (indented) paragraphs of a given 'parent' paragraph (including [great]grandchildren).
 * (JGC doesn't know enough to make jest tests for this.)
 * Note: Copy from blocks.js
 * @author @jgclark
 * @param {TParagraph} para - the 'parent' paragraph
 * @returns {Array<TParagraph>} - array of child paragraphs
 */
export function getParaAndAllChildren(parentPara: TParagraph): Array<TParagraph> {
  clo(parentPara, 'getParaAndAllChildren() starting with parentPara=')
  const allChildren = getAllChildrenOfPara(parentPara)
  if (allChildren.length === 0) {
    logDebug('blocks/getParaAndAllChildren', `No child paragraphs found`)
    return [parentPara]
  }

  // but if there are multiple levels of children, then there will be duplicates in this array, which we want to remove
  const allChildrenNoDupes = allChildren.filter((p, index) => allChildren.findIndex((p2) => p2.lineIndex === p.lineIndex) === index)

  if (!allChildrenNoDupes.length) {
    logDebug('blocks/getParaAndAllChildren', `No child paragraphs found`)
    return [parentPara]
  }

  const resultingParas = allChildrenNoDupes.slice()
  resultingParas.unshift(parentPara)
  // Show what we have ...
  logDebug('blocks/getParaAndAllChildren', `Returns ${resultingParas.length} paras:`)
  resultingParas.forEach((item, index, _array) => {
    logDebug('blocks/getParaAndAllChildren', `- ${index}: "${item.content}" with ${item.indents} indents`)
  })

  return resultingParas
}

/**
 * Returns an array of all "open" paragraphs and their children without duplicates.
 * Only tasks can have children, but any paragraph indented underneath a task
 * can be a child of the task. This includes bullets, tasks, quotes, text.
 * Children are counted until a blank line, or another item at the same level as the
 * parent task. So for items to be counted as children, they need to be contiguous vertically.
 * Children with no content (e.g. empty bullets) are left out.
 * @tests in jest file
 * @param {Array<TParagraph>} paragraphs - The initial array of paragraphs. Can be a filtered list.
 * @return {Array<TParagraph>} - The new array containing all unique "open" paragraphs and their children in lineIndex order.
 */
export const getOpenTasksAndChildren = (paragraphs: Array<TParagraph>): Array<TParagraph> => {
  // Read each note's lines only once, as it is slow on long notes
  const parasByFilename: Map<string, ?$ReadOnlyArray<TParagraph>> = new Map()
  const getNoteParas = (p: TParagraph): ?$ReadOnlyArray<TParagraph> => {
    const filename = p.filename ?? ''
    if (filename === '') return p.note?.paragraphs
    if (!parasByFilename.has(filename)) parasByFilename.set(filename, p.note?.paragraphs)
    return parasByFilename.get(filename)
  }
  return [
    ...new Map(
      paragraphs
        .filter((p) => p.type === 'open') // Filter paragraphs with type "open"
        .flatMap((p) => [p, ...getAllChildrenOfPara(p, getNoteParas(p)).filter((c) => c.content.trim() !== '')]) // Flatten the array of paragraphs and their children
        .map((p) => [p.lineIndex, p]), // Map each paragraph to a [lineIndex, paragraph] pair
    ).values(),
  ] // Extract the values (unique paragraphs) from the Map and spread into an array
}
