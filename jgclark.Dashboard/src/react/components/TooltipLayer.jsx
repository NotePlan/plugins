// @flow
//--------------------------------------------------------------------------
// Dashboard React component that shows all the fancy tooltips.
// Rendered once, by Dashboard. Other components don't use it directly: they just add attributes to an element:
// - data-tooltip="..."       shown on hover (macOS only)
// - data-tooltip-meta="..."  shown on hover while Cmd is held. Also -shift, -ctrl, -alt.
// Native 'title' tooltips, which are only used by components shared with other plugins, are converted to data-tooltip.
// The tooltip is a popover, so it is above everything else, and is not clipped by scrolling areas.
// It is placed by CSS Anchor Positioning (see Tooltip.css), or by calcTooltipPosition() where that's not available.
// Last updated 2026-12-21 for v2.8.0.b6 by @Claude
//--------------------------------------------------------------------------
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { calcTooltipPosition, convertNativeTooltips, getTooltipAnchorBox, getTooltipText, supportsAnchorPositioning, TOOLTIP_TRIGGER_SELECTOR } from './tooltipHelpers.js'
import { extractModifierKeys } from '@helpers/react/reactMouseKeyboard.js'
import '../css/Tooltip.css'

type Props = {
  showHoverTooltips: boolean, // if false, only show the tooltips for modifier keys
}

type TooltipState = { trigger: HTMLElement, text: string, anchor: ReturnType<typeof getTooltipAnchorBox> }

/** How long to hover before the tooltip shows */
const SHOW_DELAY_MS = 500

const TooltipLayer = ({ showHoverTooltips }: Props): React.Node => {
  const [tooltip, setTooltip] = useState<?TooltipState>(null)
  const tooltipRef = useRef<?HTMLDivElement>(null)

  // One set of listeners for the whole window
  useEffect(() => {
    let hoveredTrigger: ?HTMLElement = null
    const pointer = { x: 0, y: 0 }

    let current: ?{ trigger: HTMLElement, text: string } = null // what is showing, or waiting to show
    let showTimer: ?TimeoutID = null

    const hide = () => {
      if (showTimer) clearTimeout(showTimer)
      showTimer = null
      current = null
      setTooltip(null)
    }

    const update = (event: MouseEvent | KeyboardEvent) => {
      const trigger = hoveredTrigger
      const text = trigger?.isConnected ? getTooltipText(trigger, extractModifierKeys(event), showHoverTooltips) : null
      if (current && current.trigger === trigger && current.text === text) return // so moving within a trigger doesn't restart the delay

      hide()
      if (!trigger || !text) return
      current = { trigger, text }
      showTimer = setTimeout(() => {
        showTimer = null
        if (!trigger.isConnected) return
        // Placed where the cursor is now, not where it was when the delay started
        setTooltip({ trigger, text, anchor: getTooltipAnchorBox(trigger.getBoundingClientRect(), pointer) })
      }, SHOW_DELAY_MS)
    }

    // Just note where the cursor is, for when a modifier key is pressed
    const handlePointerMove = (event: MouseEvent) => {
      pointer.x = event.clientX
      pointer.y = event.clientY
    }

    const handlePointerOver = (event: MouseEvent) => {
      handlePointerMove(event)
      const target: any = event.target
      if (showHoverTooltips && target instanceof Element) convertNativeTooltips(target)
      hoveredTrigger = target?.closest?.(TOOLTIP_TRIGGER_SELECTOR)
      update(event)
    }

    // The pointer may now be over something different, so wait for the next pointerover
    const hideAndForgetTrigger = () => {
      hoveredTrigger = null
      hide()
    }

    const root: any = document.documentElement
    document.addEventListener('pointerover', (handlePointerOver: any))
    document.addEventListener('pointermove', (handlePointerMove: any))
    document.addEventListener('keydown', update)
    document.addEventListener('keyup', update)
    document.addEventListener('pointerdown', hideAndForgetTrigger, true)
    document.addEventListener('scroll', hideAndForgetTrigger, true) // scroll doesn't bubble, so needs capture
    root.addEventListener('pointerleave', hideAndForgetTrigger)
    window.addEventListener('blur', hide) // e.g. Cmd-Tab, where we never get the keyup

    return () => {
      hide()
      document.removeEventListener('pointerover', (handlePointerOver: any))
      document.removeEventListener('pointermove', (handlePointerMove: any))
      document.removeEventListener('keydown', update)
      document.removeEventListener('keyup', update)
      document.removeEventListener('pointerdown', hideAndForgetTrigger, true)
      document.removeEventListener('scroll', hideAndForgetTrigger, true)
      root.removeEventListener('pointerleave', hideAndForgetTrigger)
      window.removeEventListener('blur', hide)
    }
  }, [showHoverTooltips])

  // Show and place the tooltip before it is painted
  useLayoutEffect(() => {
    const element: any = tooltipRef.current
    if (!tooltip || !element) return
    const { trigger, anchor } = tooltip

    // Before Safari 17 there are no popovers, and Tooltip.css's z-index is used instead
    const isPopover = typeof element.showPopover === 'function'
    if (isPopover) element.showPopover()

    if (!supportsAnchorPositioning()) {
      const { left, top } = calcTooltipPosition(anchor, element.getBoundingClientRect(), {
        width: window.innerWidth,
        height: window.innerHeight,
      })
      element.style.left = `${left}px`
      element.style.top = `${top}px`
    }

    // Hide if a refresh removes the trigger
    const observer = new MutationObserver(() => {
      if (!trigger.isConnected) setTooltip(null)
    })
    observer.observe((document.body: any), { childList: true, subtree: true })

    return () => {
      observer.disconnect()
      if (isPopover && element.isConnected) element.hidePopover()
    }
  }, [tooltip])

  if (!tooltip) return null
  const { anchor } = tooltip
  return (
    <>
      <div className="tooltipAnchor" style={{ left: anchor.left, top: anchor.top, height: anchor.bottom - anchor.top }}></div>
      {/* The key makes a new element for each position. Otherwise WebKit remembers if it last flipped, and tries that first. */}
      <div key={`${anchor.left},${anchor.top},${tooltip.text}`} ref={tooltipRef} className="tooltipMain" role="tooltip" popover="manual">
        {tooltip.text}
      </div>
    </>
  )
}

export default TooltipLayer
