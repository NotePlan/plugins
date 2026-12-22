// @flow
//--------------------------------------------------------------------------
// Helpers for TooltipLayer: which text to show, and where to put it
// Last updated 2026-12-21 for v2.8.0.b6 by @Claude
//--------------------------------------------------------------------------

import type { ModifierType } from '@helpers/react/reactMouseKeyboard.js'

/** Any element with one of these attributes can show a tooltip */
export const TOOLTIP_TRIGGER_SELECTOR = '[data-tooltip], [data-tooltip-meta], [data-tooltip-shift], [data-tooltip-ctrl], [data-tooltip-alt]'

/** Attributes to spread onto anything that opens a note when clicked */
export const OPEN_NOTE_TOOLTIPS = {
  'data-tooltip-alt': 'Open in Split View',
  'data-tooltip-meta': 'Open in Floating Window',
}

/**
 * Get attributes to spread onto an icon-only control. As it has no text of its own, the tooltip is also its name for VoiceOver.
 * @param {?string} text
 * @returns {{ 'data-tooltip': ?string, 'aria-label': ?string }}
 */
export function labelledTooltip(text: ?string): { 'data-tooltip': ?string, 'aria-label': ?string } {
  return { 'data-tooltip': text, 'aria-label': text }
}

/**
 * Change any native tooltips on this element or its ancestors to our own.
 * Dashboard's own components should use 'data-tooltip' directly. This is for the components shared with other plugins
 * (e.g. DynamicDialog in helpers/react), which have to keep using 'title' as those plugins don't have TooltipLayer.
 * It covers the ancestors too, as otherwise their native tooltip could show as well as ours.
 * @param {Element} target
 */
export function convertNativeTooltips(target: Element): void {
  let element = target.closest('[title]')
  while (element) {
    const text = element.getAttribute('title') ?? ''
    element.setAttribute('data-tooltip', text)
    element.removeAttribute('title')
    // 'title' is also the name for VoiceOver of controls that have no text
    if (text !== '' && !element.hasAttribute('aria-label') && element.textContent.trim() === '') element.setAttribute('aria-label', text)
    element = element.closest('[title]')
  }
}

/** Space above and below the tooltip. Keep the same as the margin in Tooltip.css */
export const TOOLTIP_GAP_PX = 4
/** How far the cursor reaches below its hot spot */
const CURSOR_HEIGHT_PX = 16
/** Start the tooltip a little to the left of the cursor's hot spot */
const CURSOR_OFFSET_PX = 10

type Pointer = { x: number, y: number }
type Box = interface { +left: number, +right: number, +top: number, +bottom: number }
type Size = interface { +width: number, +height: number }

/**
 * Get the tooltip text for a trigger, given the modifier keys now held down.
 * Text for a held modifier key wins over the plain hover text.
 * @param {Element} trigger
 * @param {ModifierType} modifiers
 * @param {boolean} showHoverTooltips - whether to use the plain 'data-tooltip' text
 * @returns {?string} null if there is nothing to show
 */
export function getTooltipText(trigger: Element, modifiers: ModifierType, showHoverTooltips: boolean): ?string {
  const { metaKey, shiftKey, ctrlKey, altKey } = modifiers
  return (
    (metaKey && trigger.getAttribute('data-tooltip-meta')) ||
    (shiftKey && trigger.getAttribute('data-tooltip-shift')) ||
    (ctrlKey && trigger.getAttribute('data-tooltip-ctrl')) ||
    (altKey && trigger.getAttribute('data-tooltip-alt')) ||
    (showHoverTooltips && trigger.getAttribute('data-tooltip')) ||
    null
  )
}

/**
 * Whether this WebView can place the tooltip using CSS Anchor Positioning (Safari 26+).
 * Keep the same as the @supports test in Tooltip.css.
 * @returns {boolean}
 */
export function supportsAnchorPositioning(): boolean {
  const css = window.CSS
  return Boolean(css?.supports?.('anchor-name', '--a') && css.supports('position-area', 'top'))
}

/**
 * Get the box that the tooltip is placed against: a vertical line at the cursor, as tall as the trigger.
 * It reaches at least to the bottom of the cursor, so the cursor doesn't cover the tooltip.
 * @param {Box} trigger - from getBoundingClientRect()
 * @param {Pointer} pointer - position of the cursor's hot spot
 * @returns {Box}
 */
export function getTooltipAnchorBox(trigger: Box, pointer: Pointer): Box {
  const left = pointer.x - CURSOR_OFFSET_PX
  return { left, right: left, top: trigger.top, bottom: Math.max(trigger.bottom, pointer.y + CURSOR_HEIGHT_PX) }
}

/**
 * Fallback for WebViews without CSS Anchor Positioning. Gives the same result as the CSS:
 * below the anchor and starting at it; flips above, or to end at it, if there isn't room.
 * TODO: remove when we no longer support macOS versions limited to Safari < 26.
 * @param {Box} anchor - from getTooltipAnchorBox()
 * @param {Size} tooltip
 * @param {Size} viewport
 * @returns {{ left: number, top: number }} in px, for position: fixed
 */
export function calcTooltipPosition(anchor: Box, tooltip: Size, viewport: Size): { left: number, top: number } {
  const topIfAbove = anchor.top - tooltip.height - TOOLTIP_GAP_PX
  const topIfBelow = anchor.bottom + TOOLTIP_GAP_PX
  const fitsBelow = topIfBelow + tooltip.height + TOOLTIP_GAP_PX <= viewport.height
  const top = !fitsBelow && topIfAbove >= 0 ? topIfAbove : Math.min(topIfBelow, viewport.height - tooltip.height)

  const fitsFromStart = anchor.left + tooltip.width <= viewport.width
  const left = fitsFromStart ? anchor.left : Math.min(anchor.right, viewport.width) - tooltip.width

  return { left: Math.max(0, left), top: Math.max(0, top) }
}
