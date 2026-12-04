// @flow
// -----------------------------------------------------------------
// Helpers for working with children/parent paragraphs in a note.
// TODO: finish moving getParaAndAllChildren, isAChildPara from blocks in here.
// -----------------------------------------------------------------

import { TASK_TYPES } from './sorting'
import { clo, JSP, logDebug, logError, logInfo, logWarn, logTimer, timer } from '@helpers/dev'

export type ParentParagraphs = {
  parent: TParagraph,
  children: Array<TParagraph>,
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
 * Drop the phantom child that Paragraph.children() reports after note.updateParagraph()
 * when the new line is shorter than the old one (e.g. when changing priority from `!!` -> `!`, `!` -> none, `>>` -> none).
 * contentRange on that same object is not recalculated, so children() returns one empty
 * zero-width paragraph at the next line.
 * A fresh paragraph from the note does not.
 * A real child has text. An empty content and rawContent entry does not.
 * See the Paragraph.children() note in flow-typed/Noteplan.js.
 * @param {Array<TParagraph>} children
 * @returns {Array<TParagraph>}
 */
export function childrenExcludingStalePhantoms(children: Array<TParagraph>): Array<TParagraph> {
  const real = []
  for (let i = 0; i < children.length; i++) {
    const child = children[i]
    if (!child) continue
    const content = child.content ?? ''
    const raw = child.rawContent ?? ''
    if (content === '' && raw === '') continue
    real.push(child)
  }
  return real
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
 * @returns {?TParagraph}
 */
export function getParentTaskPara(thisPara: TParagraph, thisNote: TNote): ?TParagraph {
  try {
    const thisLineIndex = thisPara.lineIndex
    const allParas = thisNote.paragraphs ?? []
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
 * Get the child (indented) paragraphs of a given 'parent' paragraph (including [great]grandchildren).
 * (JGC doesn't know enough to make jest tests for this.)
 * Note: Copy from blocks.js
 * @author @jgclark
 * @param {TParagraph} para - the 'parent' paragraph
 * @returns {Array<TParagraph>} - array of child paragraphs
 */
export function getParaAndAllChildren(parentPara: TParagraph): Array<TParagraph> {
  clo(parentPara, 'getParaAndAllChildren() starting with parentPara=')
  const allChildren = parentPara.children()
  if (!allChildren || allChildren.length === 0) {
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
 * Children will adhere to the NotePlan API definition of children()
 * Only tasks can have children, but any paragraph indented underneath a task
 * can be a child of the task. This includes bullets, tasks, quotes, text.
 * Children are counted until a blank line, HR, title, or another item at the
 * same level as the parent task. So for items to be counted as children, they
 * need to be contiguous vertically.
 * @param {Array<TParagraph>} paragraphs - The initial array of paragraphs.
 * @return {Array<TParagraph>} - The new array containing all unique "open" paragraphs and their children in lineIndex order.
 */
export const getOpenTasksAndChildren = (paragraphs: Array<TParagraph>): Array<TParagraph> => [
  ...new Map(
    paragraphs
      .filter((p) => p.type === 'open') // Filter paragraphs with type "open"
      .flatMap((p) => [p, ...(p.children() ?? [])]) // Flatten the array of paragraphs and their children
      .map((p) => [p.lineIndex, p]), // Map each paragraph to a [lineIndex, paragraph] pair
  ).values(),
] // Extract the values (unique paragraphs) from the Map and spread into an array
