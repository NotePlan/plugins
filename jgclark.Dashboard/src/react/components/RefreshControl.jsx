// @flow
//----------------------------------------------------------------------
// RefreshControl.jsx
// renders a refresh button or a refreshing spinner depending on refreshing state
// Last updated 2026-12-02 for v2.6.1 by @jgclark + @CursorAI
//----------------------------------------------------------------------

import React from 'react'
import Button from './Button.jsx'
import { logDebug, logInfo } from '@helpers/dev'

type Props = {
  refreshing: boolean,
  firstRun?: boolean,
  handleRefreshClick: () => void,
}

/**
 * Conditional rendering based on the `refreshing` state.
 * Displays a spinner icon when data is being refreshed.
 * Otherwise, displays a refresh button.
 *
 * @param {Props} props - The props object containing plugin data and event handlers.
 * @returns {React.Node} - The spinner or button component based on the refreshing state.
 */
const RefreshControl = (props: Props): React.Node => {
  const { refreshing, firstRun, handleRefreshClick } = props
  const busy = Boolean(refreshing || firstRun)
  const refreshTitle = refreshing ? 'Refreshing…' : firstRun ? 'Generating dashboard…' : 'Refresh (rebuild data for all enabled sections)'
  // Ignore clicks while busy. Do not set the disabled attribute: the web view will not
  // animate inside a disabled button. Do not use Font Awesome's fa-spin either: that
  // class is turned off under reduced motion, and it does not rotate this icon here.
  const onClick = () => {
    if (busy) return
    handleRefreshClick()
  }
  return (
    <Button
      text={
        <>
          <span className="refreshButtonIcon">
            <i className="fa-regular fa-arrow-rotate-right"></i>
          </span>
          {/* <span className="pad-left">{refreshing ? 'Refreshing' : 'Refresh'}</span> */}
          <span className={busy ? 'pad-left greyedText' : 'pad-left'}>{firstRun ? 'Generating' : 'Refresh'}</span>
        </>
      }
      clickHandler={onClick}
      disabled={false}
      ariaDisabled={busy}
      className={busy ? 'HAButton refreshButton refreshButton--busy' : 'HAButton refreshButton'}
      title={refreshTitle}
    />
  )
}

// Following suggested by Cursor to fix the Flow warning
const MemoizedRefreshControl: React.ComponentType<Props> = React.memo(RefreshControl)
export default MemoizedRefreshControl
