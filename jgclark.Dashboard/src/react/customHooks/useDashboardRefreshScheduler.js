// @flow
//------------------------------------------------------------------------------
// One clock for periodic Dashboard refreshes.
// Full refresh (auto-update interval, or a new calendar day) wins over Time Block.
// The interval is not reset when React state changes.
// Last updated 2026-12-03 for v2.6.2
//------------------------------------------------------------------------------

import { useEffect, useRef } from 'react'
import { logDebug } from '@helpers/dev'
import { useAppContext } from '../components/AppContext.jsx'

const TICK_MS = 15000
const TB_GAP_MS = 60000
const FULL_RETRY_GAP_MS = 60000

export type RefreshChoice = 'full' | 'tb' | null

export type RefreshScheduleInput = {|
  nowMs: number,
  lastFullRefreshMs: number,
  lastFullAttemptMs: number,
  lastTbAttemptMs: number,
  idleMinutes: number,
  tbEnabled: boolean,
  paused: boolean,
  todayKey: string,
  lastFullRefreshDayKey: string,
|}

/**
 * Local calendar day, so a sleep that crosses midnight still counts as a new day.
 * @param {number} ms
 * @returns {string}
 */
export function localDayKey(ms: number): string {
  const date = new Date(ms)
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/**
 * Decide the single refresh to send on this tick.
 * A full refresh that is due but still inside the retry gap sends nothing, so a
 * Time Block refresh cannot start and then block that full refresh.
 * @param {RefreshScheduleInput} input
 * @returns {RefreshChoice}
 */
export function chooseRefreshRequest(input: RefreshScheduleInput): RefreshChoice {
  if (input.paused) return null
  const idleMs = input.idleMinutes > 0 ? input.idleMinutes * 60000 : 0
  const fullOverdue = idleMs > 0 && input.nowMs - input.lastFullRefreshMs >= idleMs
  const dateChanged = input.lastFullRefreshDayKey !== '' && input.todayKey !== input.lastFullRefreshDayKey
  if (fullOverdue || dateChanged) {
    if (input.nowMs - input.lastFullAttemptMs >= FULL_RETRY_GAP_MS) return 'full'
    return null
  }
  if (input.tbEnabled && input.nowMs - input.lastTbAttemptMs >= TB_GAP_MS) return 'tb'
  return null
}

type SchedulerOptions = {|
  paused: boolean,
  idleMinutes: number,
  tbEnabled: boolean,
  lastFullRefresh: any,
|}

/**
 * Tick every 15s and send at most one generation command.
 * @param {SchedulerOptions} options
 * @returns {void}
 */
export default function useDashboardRefreshScheduler(options: SchedulerOptions): void {
  const { sendActionToPlugin } = useAppContext()
  const optionsRef = useRef(options)
  optionsRef.current = options
  const sendRef = useRef(sendActionToPlugin)
  sendRef.current = sendActionToPlugin
  const lastFullAttemptRef = useRef(0)
  const lastTbAttemptRef = useRef(Date.now())

  useEffect(() => {
    const tick = () => {
      const current = optionsRef.current
      const nowMs = Date.now()
      const lastFullRefreshMs = new Date(current.lastFullRefresh ?? 0).getTime()
      const safeLastFullMs = Number.isFinite(lastFullRefreshMs) ? lastFullRefreshMs : 0
      const choice = chooseRefreshRequest({
        nowMs,
        lastFullRefreshMs: safeLastFullMs,
        lastFullAttemptMs: lastFullAttemptRef.current,
        lastTbAttemptMs: lastTbAttemptRef.current,
        idleMinutes: current.idleMinutes,
        tbEnabled: current.tbEnabled,
        paused: current.paused,
        todayKey: localDayKey(nowMs),
        lastFullRefreshDayKey: safeLastFullMs > 0 ? localDayKey(safeLastFullMs) : '',
      })
      if (choice === 'full') {
        lastFullAttemptRef.current = nowMs
        lastTbAttemptRef.current = nowMs
        logDebug('useDashboardRefreshScheduler', 'Sending refreshEnabledSections')
        sendRef.current('refreshEnabledSections', { actionType: 'refreshEnabledSections' }, 'Scheduled full refresh', true)
        return
      }
      if (choice === 'tb') {
        lastTbAttemptRef.current = nowMs
        logDebug('useDashboardRefreshScheduler', 'Sending refreshSomeSections for TB')
        sendRef.current('refreshSomeSections', { actionType: 'refreshSomeSections', sectionCodes: ['TB'] }, 'Scheduled Time Block refresh', true)
      }
    }
    const intervalId = setInterval(tick, TICK_MS)
    return () => clearInterval(intervalId)
  }, [])
}
