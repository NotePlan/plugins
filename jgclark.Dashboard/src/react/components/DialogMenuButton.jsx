// @flow
//--------------------------------------------------------------------------
// Small button + popup menu used inside the item dialogs (e.g. 'Later' reschedule options, 'Change type').
// CSS is in DashboardDialog.css (.dialogMenu*)
// Last updated 2026-11-19 for v2.6.x by @dwertheimer & @Claude
//--------------------------------------------------------------------------

import React, { useEffect, useRef, useState } from 'react'

export type TDialogMenuItem = {
  key: string,
  label: string,
  title?: string,
  icon?: React.Node,
  onSelect: (event: MouseEvent) => void,
}

type Props = {
  label: React.Node,
  ariaLabel: string,
  title?: string,
  items: Array<TDialogMenuItem>,
  className?: string,
  /** Which edge of the button the menu lines up with. Use 'end' for buttons near the right edge. */
  align?: 'start' | 'end',
}

const DialogMenuButton = ({ label, ariaLabel, title, items, className = '', align = 'start' }: Props): React.Node => {
  const [open, setOpen] = useState(false)
  const rootRef: React$RefObject<?HTMLDivElement> = useRef <? HTMLDivElement > (null)

  // Close on outside tap or Escape. Listener is only attached while the menu is open.
  useEffect(() => {
    if (!open) return undefined
    function handlePointerDown(event: MouseEvent) {
      const root = rootRef.current
      const target = event.target
      if (root && target instanceof Node && !root.contains(target)) setOpen(false)
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  return (
    <div className={`dialogMenuControl ${className}`} ref={rootRef}>
      <button
        type="button"
        className="PCButton dialogMenuTrigger"
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        title={title ?? ''}
        onClick={() => setOpen((wasOpen) => !wasOpen)}
      >
        {label}
      </button>
      {open ? (
        <div className={`dialogMenu dialogMenu-${align}`} role="menu" aria-label={ariaLabel}>
          {items.map((item) => (
            <button
              type="button"
              key={item.key}
              role="menuitem"
              className="dialogMenuItem"
              title={item.title ?? ''}
              onClick={(event) => {
                setOpen(false)
                item.onSelect(event)
              }}
            >
              {item.icon != null ? (
                <span className="dialogMenuIcon" aria-hidden="true">
                  {item.icon}
                </span>
              ) : null}
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}

export default DialogMenuButton
