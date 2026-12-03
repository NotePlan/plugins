// @flow
//--------------------------------------------------------------------------
// Batch move/schedule: keep a parent and all of its descendants together.
// Lines are ordered by note then lineIndex, so a parent always precedes its
// children. The returned list is the lines to act on: the parent of each
// family. Descendants are omitted because moving or rescheduling the parent
// carries the block.
//--------------------------------------------------------------------------

import { logWarn } from '@helpers/dev'
import { getNoteFromFilename } from '@helpers/NPnote'
import { getParentTaskPara } from '@helpers/parentsAndChildren'
import type { TParagraphForDashboard } from './types'

export function moveBatchKey(para: TParagraphForDashboard): string {
  return `${para.filename ?? ''}|${String(para.lineIndex ?? '')}`
}

/**
 * Load the note paragraph at filename + lineIndex as a dashboard para, including its own parent link
 * so a grandchild can walk up to the top task.
 * @param {string} filename
 * @param {number} lineIndex
 * @returns {?TParagraphForDashboard}
 */
export function lookupDashboardParent(filename: string, lineIndex: number): ?TParagraphForDashboard {
  try {
    const note = getNoteFromFilename(filename)
    const paragraphs = note?.paragraphs
    if (!note || !paragraphs) return null
    const para = paragraphs.find((p) => p.lineIndex === lineIndex)
    if (!para) return null
    const parent = getParentTaskPara(para, note)
    const dashboardPara: TParagraphForDashboard = {
      filename: para.filename || note.filename || filename,
      noteType: para.noteType || note.type || 'Notes',
      type: para.type,
      content: para.content ?? '',
      rawContent: para.rawContent ?? para.content ?? '',
      indents: para.indents ?? 0,
      lineIndex: para.lineIndex,
      priority: 0,
      hasChild: true,
      isAChild: parent != null,
    }
    if (parent) {
      dashboardPara.parentLineIndex = parent.lineIndex
      dashboardPara.parentFilename = parent.filename || note.filename || filename
    }
    return dashboardPara
  } catch (error) {
    logWarn('lookupDashboardParent', `Could not load ${filename} #${String(lineIndex)}: ${error.message}`)
    return null
  }
}

/**
 * @param {Array<TParagraphForDashboard>} paras
 * @param {function} lookupParent - used when a child is in the batch but its parent paragraph is not
 * @returns {Array<TParagraphForDashboard>} lines to move or schedule, parent before children, one row per family
 */
export function orderBatchKeepingFamilies(
  paras: Array<TParagraphForDashboard>,
  lookupParent: (filename: string, lineIndex: number) => ?TParagraphForDashboard,
): Array<TParagraphForDashboard> {
  const byKey: Map<string, TParagraphForDashboard> = new Map()
  const pending = []
  for (const para of paras) {
    const key = moveBatchKey(para)
    if (!byKey.has(key)) {
      byKey.set(key, para)
      pending.push(para)
    }
  }

  // Pull in missing ancestors so a selected child is not moved without its parent.
  let index = 0
  while (index < pending.length && pending.length < paras.length + 40) {
    const para = pending[index]
    index++
    const parentFilename = para.parentFilename
    const parentLineIndex = para.parentLineIndex
    if (typeof parentLineIndex !== 'number' || !parentFilename) continue
    const parentKey = `${parentFilename}|${String(parentLineIndex)}`
    if (byKey.has(parentKey)) continue
    const parent = lookupParent(parentFilename, parentLineIndex)
    if (!parent) continue
    const storedKey = moveBatchKey(parent)
    if (byKey.has(storedKey)) continue
    byKey.set(storedKey, parent)
    pending.push(parent)
  }

  const sorted = Array.from(byKey.values()).sort((a, b) => {
    const fileCmp = (a.filename ?? '').localeCompare(b.filename ?? '')
    if (fileCmp !== 0) return fileCmp
    return (a.lineIndex ?? 0) - (b.lineIndex ?? 0)
  })

  const keys = new Set(sorted.map((para) => moveBatchKey(para)))
  return sorted.filter((para) => !ancestorIsInBatch(para, byKey, keys))
}

function ancestorIsInBatch(para: TParagraphForDashboard, byKey: Map<string, TParagraphForDashboard>, keys: Set<string>): boolean {
  let filename = para.parentFilename
  let lineIndex = para.parentLineIndex
  const seen: Set<string> = new Set()
  while (filename && typeof lineIndex === 'number') {
    const key = `${filename}|${String(lineIndex)}`
    if (seen.has(key)) return false
    seen.add(key)
    if (keys.has(key)) return true
    const parent = byKey.get(key)
    if (!parent) return false
    filename = parent.parentFilename
    lineIndex = parent.parentLineIndex
  }
  return false
}
