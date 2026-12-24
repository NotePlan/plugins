// @flow
//--------------------------------------------------------------------------
// Lets a REQUEST's caller (usePluginRequest) know when the WebView really sends it, and withdraw it before then.
// WebView.jsx queues REQUESTs while the plugin is busy, so "asked for" and "sent" can be far apart.
// Last updated 2026-12-24 for v2.8.1 by @jgclark with Claude
//--------------------------------------------------------------------------

const sentListeners: Map<string, () => void> = new Map()
const withdrawnIds: Set<string> = new Set()

/**
 * Call `onSent` once, when the WebView sends this request to the plugin.
 * @param {string} correlationId
 * @param {() => void} onSent
 */
export function listenForRequestSent(correlationId: string, onSent: () => void): void {
  sentListeners.set(correlationId, onSent)
}

/**
 * Stop listening, but leave the request to be sent (e.g. the caller unmounted straight after saving).
 * @param {string} correlationId
 */
export function stopListeningForRequestSent(correlationId: string): void {
  sentListeners.delete(correlationId)
}

/**
 * Withdraw a request that has not been sent yet, so that it can be reported as failed without it happening later.
 * @param {string} correlationId
 */
export function withdrawUnsentRequest(correlationId: string): void {
  sentListeners.delete(correlationId)
  withdrawnIds.add(correlationId)
}

/**
 * For the WebView, immediately before it sends a request. Tells the caller it is being sent.
 * @param {string} correlationId
 * @returns {boolean} false if the request was withdrawn, and so must not be sent
 */
export function claimRequestForSending(correlationId: string): boolean {
  if (withdrawnIds.delete(correlationId)) return false
  const onSent = sentListeners.get(correlationId)
  sentListeners.delete(correlationId)
  if (onSent) onSent()
  return true
}
