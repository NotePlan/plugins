// @flow
//--------------------------------------------------------------------------
// Promise-based REQUEST -> RESPONSE to the plugin (routeRequestsFromReact.js).
// Same protocol as AddToAnyNote's requestFromPlugin, as a hook any component can use.
// Created 2026-12-06 by @dwertheimer & Claude (POC)
//--------------------------------------------------------------------------

import { useCallback, useEffect, useRef } from 'react'
import { useAppContext } from './AppContext.jsx'
import { pluginEnvelopeFromResponsePayload, type PluginRequestEnvelope } from '@helpers/react/pluginRequestEnvelope'

type Pending = { resolve: (value: any) => void, reject: (error: Error) => void, timeoutId: TimeoutID }

/**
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
      pendingRef.current.forEach((pending) => {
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
        const timeoutId = setTimeout(() => {
          if (pendingRef.current.delete(correlationId)) reject(new Error(`Request timeout: ${command}`))
        }, timeoutMs)
        pendingRef.current.set(correlationId, { resolve, reject, timeoutId })
        // REQUESTs must not update the Dashboard's global data before the response returns
        sendActionToPluginRef.current(command, { ...data, __correlationId: correlationId, __requestType: 'REQUEST' }, `usePluginRequest: ${command}`, false)
      }),
    [],
  )
}
