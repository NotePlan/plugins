// @flow
//--------------------------------------------------------------------------
// Dialog listing the keyboard shortcuts. Opened by pressing '?'.
// Last updated 2026-12-30 for v2.9.0 by @jgclark with Claude
//--------------------------------------------------------------------------

import React, { useEffect } from 'react'
import { SHORTCUT_HELP } from './keyboardShortcuts.js'
import Modal from './Modal'
import '../css/KeyboardShortcutsDialog.css'

type Props = {
  onClose: () => void,
}

function KeyboardShortcutsDialog({ onClose }: Props): React.Node {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  return (
    <Modal onClose={onClose}>
      <dialog open className="keyboardShortcutsDialog" aria-label="Keyboard shortcuts">
        <div className="dialogTitle keyboardShortcutsTitle">
          <b>Keyboard shortcuts</b>
          <span></span>
          <div className="keyboardShortcutsClose">
            <button className="closeButton" onClick={onClose} aria-label="Close">
              <i className="fa-solid fa-square-xmark"></i>
            </button>
          </div>
        </div>
        <div className="keyboardShortcutsGroups">
          {SHORTCUT_HELP.map((group) => (
            <table key={group.title} className="keyboardShortcutsGroup">
              <caption>{group.title}</caption>
              <tbody>
                {group.shortcuts.map(({ keys, description }) => (
                  <tr key={description}>
                    <td>
                      {keys.map((key) => (
                        <kbd key={key}>{key}</kbd>
                      ))}
                    </td>
                    <td>{description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
        </div>
      </dialog>
    </Modal>
  )
}

export default KeyboardShortcutsDialog
