// @flow
//--------------------------------------------------------------------------
// Where in some formatted text the user clicked, as a character offset. Used by the task dialog's
// editors to put the caret in the raw text where the user clicked the formatted version.
//--------------------------------------------------------------------------

/**
 * Character offset within container's text of the point clicked, or null if the browser can't say.
 * (caretRangeFromPoint is WebKit's, which NotePlan uses; caretPositionFromPoint is the standard one.)
 */
export function getTextOffsetAtPoint(container: HTMLElement, x: number, y: number): ?number {
  const doc: any = document
  let node: ?Node = null
  let offset = 0
  if (typeof doc.caretRangeFromPoint === 'function') {
    const range = doc.caretRangeFromPoint(x, y)
    if (range) {
      node = range.startContainer
      offset = range.startOffset
    }
  } else if (typeof doc.caretPositionFromPoint === 'function') {
    const position = doc.caretPositionFromPoint(x, y)
    if (position) {
      node = position.offsetNode
      offset = position.offset
    }
  }
  if (!node || !container.contains(node)) return null
  const before: any = (document: any).createRange() // flow-typed's Range here lacks setStart/setEnd
  before.setStart(container, 0)
  before.setEnd(node, offset)
  return before.toString().length
}
