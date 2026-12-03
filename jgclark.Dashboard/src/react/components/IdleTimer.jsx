// IdleTimer.jsx
//------------------------------------------------------------------------------
// Dashboard React component to keep track of user idle time and perform an
// action when the window has not been used in the last 'idleTime' milliseconds.
// Also triggers a refresh at midnight every day (if Dashboard is open!)
//
// Note: this only sees 'idle' in the Dashboard windows, not in the main
// NotePlan windows.
//------------------------------------------------------------------------------

// @flow
import { useEffect, useState, useRef } from 'react'
import moment from 'moment/min/moment-with-locales'
import { logDebug, logInfo } from '@helpers/dev'
import { getTimeAgoString } from '@helpers/dateTime.js'
import { dt } from '@helpers/dev'

// How often to check for things
const TICK_INTERVAL = 15000 // 15 seconds

// A tick later than the idle interval still means the dashboard is due for a refresh
// (sleep, a hidden window, or a stalled timer). Fire once per idle period. The ref
// below swallows a burst of ticks that can flush together after wake.

/**
 * Props type for IdleTimer component.
 * @typedef {Object} IdleTimerProps
 * @property {number} idleTime - The time in milliseconds to consider the user as idle.
 * @property {() => void} onIdleTimeout - The function to execute when the user is idle.
 * @property {boolean} [userIsInteracting] - When true, pause the timer: do not fire onIdleTimeout (idle or midnight) and do not reset lastActivity.
 */
type IdleTimerProps = {|
  idleTime: number,
  onIdleTimeout: () => void,
  userIsInteracting: boolean,
|};

const msToMinutes = (ms: number): number => Math.round(ms / 1000 / 60)

/**
 * True when the idle window has elapsed, including when the tick is late.
 * A late tick used to be treated as "the computer was asleep" and skipped, so a
 * refresh was lost and the clock restarted.
 * @param {number} elapsedMs
 * @param {number} idleTime
 * @returns {boolean}
 */
export function shouldRunIdleRefresh(elapsedMs: number, idleTime: number): boolean {
  return elapsedMs >= idleTime
}

//------------------------------------------------------------------------------

/**
 * IdleTimer component to keep track of user idle time and perform an action when the user is idle.
 * @param {IdleTimerProps} props - Component props.
 * @returns {React.Node} The IdleTimer component.
 */
function IdleTimer({ idleTime, onIdleTimeout, userIsInteracting = false }: IdleTimerProps): React.Node {
  const [lastActivity, setLastActivity] = useState(Date.now())
  const lastMidnightRefreshDateRef = useRef <? string > (null)
  const firedForThisIdleRef = useRef(false)
  
  // Only reset idle on meaningful interaction. 
  // Do NOT use 'mousemove' - it fires constantly while the cursor is over the window
  // and prevents the idle timer from ever firing when the user is viewing the Dashboard.
  // Similarly 'scroll' is not meaningful interaction.

  useEffect(() => {
    firedForThisIdleRef.current = false
    // Run a 'tick' every 15 seconds to check for midnight refresh and idle timeout
    const interval = setInterval(() => {
      // When dialogs are open, pause: do not fire onIdleTimeout and do not reset lastActivity
      if (userIsInteracting) {
        logDebug('IdleTimer', `${dt().padEnd(19)} User is interacting, ignoring IdleTimer at the moment`)
        return
      }

      // Check for midnight refresh (works as it runs every 15 seconds)
      const now = moment()
      const currentDate = now.format('YYYY-MM-DD')
      const isMidnight = now.hours() === 0 && now.minutes() === 0
      if (isMidnight && lastMidnightRefreshDateRef.current !== currentDate) {
        lastMidnightRefreshDateRef.current = currentDate
        onIdleTimeout()
        logInfo('IdleTimer', `Midnight detected, triggering refresh`)
      }

      // Check for idle timeout
      const elapsedMs = Date.now() - lastActivity
      if (shouldRunIdleRefresh(elapsedMs, idleTime)) {
        if (!firedForThisIdleRef.current) {
          firedForThisIdleRef.current = true
          onIdleTimeout()
          logDebug('IdleTimer', `${dt().padEnd(19)} Over the ${msToMinutes(idleTime)}m limit (it's been ${getTimeAgoString(new Date(lastActivity))}), calling onIdleTimeout`)
        }
        setLastActivity(Date.now()) // Reset the timer after calling onIdleTimeout
      } else {
        // logDebug('IdleTimer', `${dt().padEnd(19)} Still under the ${msToMinutes(idleTime)}m limit; It has been ${msToSeconds(Date.now() - lastActivity)}s since last activity`)
      }
    }, TICK_INTERVAL)

    // ? Clean up the interval when the component unmounts
    return () => {
      clearInterval(interval)
    }
  }, [lastActivity, idleTime, onIdleTimeout, userIsInteracting])

  return null
}

export default IdleTimer
