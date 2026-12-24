// @flow
//--------------------------------------------------------------------------
// Promise-based REQUEST -> RESPONSE to the plugin (routeRequestsFromReact.js).
// Created 2026-12-06 by @dwertheimer & Claude (POC)
// Last updated 2026-12-24 for v2.8.1 by @jgclark with Claude
//--------------------------------------------------------------------------

import { useCallback, useEffect, useRef } from 'react'
import { listenForRequestSent, stopListeningForRequestSent, withdrawUnsentRequest } from '../pluginRequestLifecycle.js'
import { useAppContext } from './AppContext.jsx'
import { pluginEnvelopeFromResponsePayload, type PluginRequestEnvelope } from '@helpers/react/pluginRequestEnvelope'

type Pending = { resolve: (value: any) => void, reject: (error: Error) => void, timeoutId: TimeoutID }

// How long a request may wait for a busy plugin before it is withdrawn and reported as failed.
export const MAX_QUEUE_WAIT_MS = 60000

/**
 * `timeoutMs` counts from when the request is sent to the plugin, not from when it is asked for: the WebView
 * queues requests while the plugin is busy. A request that is never sent is withdrawn after MAX_QUEUE_WAIT_MS.
 * @returns {(command: string, data?: any, timeoutMs?: number) => Promise<PluginRequestEnvelope<any, any>>}
 */
export function usePluginRequest(): (command: string, data?: any, timeoutMs?: number) => Promise<PluginRequestEnvelope<any, any>> {
  const { sendActionToPlugin } = useAppContext()
  const pendingRef = useRef<Map<string, Pending>>(new Map())
  // WebView rebuilds sendActionToPlugin on every render. Read it through a ref so the function returned
  // here keeps one identity: callers that list it as an effect dependency (e.g. MoveToNoteDialog's
  // loadNotes) then do not re-send their request on every Dashboard re-render (the Move to note loop).
  const sendActionToPluginRef = useRef(sendActionToPlugin)
  sendActionToPluginRef.current = sendActionToPlugin

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const eventData: any = event.data
      if (!eventData || eventData.type !== 'RESPONSE' || !eventData.payload) return
      const { correlationId } = eventData.payload
      const pending = typeof correlationId === 'string' ? pendingRef.current.get(correlationId) : null
      if (!pending) return
      pendingRef.current.delete(correlationId)
      clearTimeout(pending.timeoutId)
      pending.resolve(pluginEnvelopeFromResponsePayload(eventData.payload))
    }
    window.addEventListener('message', handleMessage)
    return () => {
      window.removeEventListener('message', handleMessage)
      pendingRef.current.forEach((pending, correlationId) => {
        stopListeningForRequestSent(correlationId) // a queued save must still be sent
        clearTimeout(pending.timeoutId)
        pending.reject(new Error('Component unmounted'))
      })
      pendingRef.current.clear()
    }
  }, [])

  return useCallback(
    (command: string, data: any = {}, timeoutMs: number = 10000): Promise<PluginRequestEnvelope<any, any>> =>
      new Promise((resolve, reject) => {
        const correlationId = `req-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`
        const failUnsent = (reason: string) => {
          const pending = pendingRef.current.get(correlationId)
          if (!pending) return
          clearTimeout(pending.timeoutId)
          pendingRef.current.delete(correlationId)
          withdrawUnsentRequest(correlationId)
          reject(new Error(`${reason} (${command})`))
        }
        const queueTimeoutId = setTimeout(() => failUnsent('The Dashboard was busy for too long, so this was not sent'), MAX_QUEUE_WAIT_MS)
        pendingRef.current.set(correlationId, { resolve, reject, timeoutId: queueTimeoutId })
        listenForRequestSent(correlationId, () => {
          clearTimeout(queueTimeoutId)
          const timeoutId = setTimeout(() => {
            if (pendingRef.current.delete(correlationId)) {
              reject(new Error(`No reply from the plugin, so please check whether it worked before trying again (${command})`))
            }
          }, timeoutMs)
          pendingRef.current.set(correlationId, { resolve, reject, timeoutId })
        })
        // REQUESTs must not update the Dashboard's global data before the response returns
        const accepted = sendActionToPluginRef.current(command, { ...data, __correlationId: correlationId, __requestType: 'REQUEST' }, `usePluginRequest: ${command}`, false)
        if (accepted === false) failUnsent('The Dashboard is not ready, so this was not sent')
      }),
    [],
  )
}
