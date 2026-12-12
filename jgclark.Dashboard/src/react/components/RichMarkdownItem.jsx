// @flow
//--------------------------------------------------------------------------
// Dashboard React component: render pre-converted Markdown HTML (INFO / WHATSNEW).
// Optionally runs Mermaid after paint when the HTML includes .mermaid blocks.
// Last updated 2026-12-11 for v2.7.0.b7 by @jgclark + @CursorAI
//--------------------------------------------------------------------------

import React, { useEffect, useRef, type Node } from 'react'
import { logDebug, logWarn } from '@helpers/dev'
import './RichMarkdownItem.css'

type Props = {
  html: string,
  includesMermaid?: boolean,
  contentClassName?: string,
}

// Keep in sync with helpers/markdownContentToHTML.js MERMAID_OFFLINE_FILENAME (avoid importing that helper into the React bundle -- it pulls showdown).
const MERMAID_LOCAL = '../np.Preview/mermaid@11.16.1.min.js'

let mermaidLoadPromise: ?Promise<any> = null

/**
 * Load Mermaid once via Preview's shipped UMD (script tag -- no Rollup dynamic import).
 * @returns {Promise<any>}
 */
function loadMermaidLibrary(): Promise<any> {
  if (window.mermaid) return Promise.resolve(window.mermaid)
  if (mermaidLoadPromise) return mermaidLoadPromise

  mermaidLoadPromise = new Promise((resolve, reject) => {
    const head = document.head
    if (!head) {
      reject(new Error('document.head missing; cannot load Mermaid'))
      return
    }
    const s = document.createElement('script')
    s.src = MERMAID_LOCAL
    s.onload = () => {
      if (!window.mermaid) {
        reject(new Error('Mermaid UMD loaded but window.mermaid missing'))
        return
      }
      resolve(window.mermaid)
    }
    s.onerror = () => reject(new Error(`Failed to load Mermaid from ${MERMAID_LOCAL}`))
    head.appendChild(s)
  })

  return mermaidLoadPromise
}

/**
 * Rich HTML body for INFO / What's New rows.
 */
const RichMarkdownItem = ({ html, includesMermaid = false, contentClassName = '' }: Props): Node => {
  const containerRef = useRef<?HTMLDivElement>(null)
  const className = `richMarkdownContent ${contentClassName}`.trim()

  useEffect(() => {
    const root = containerRef.current
    if (!root || !includesMermaid) return
    const nodes = root.querySelectorAll('pre.mermaid')
    if (!nodes.length) return

    let cancelled = false
    ;(async () => {
      try {
        const mermaid = await loadMermaidLibrary()
        if (cancelled) return
        const isDark = document.documentElement?.classList?.contains('dark') || false
        mermaid.initialize({ startOnLoad: false, theme: isDark ? 'dark' : 'default' })
        await mermaid.run({ nodes: Array.from(nodes) })
        logDebug('RichMarkdownItem', `Ran Mermaid on ${String(nodes.length)} node(s)`)
      } catch (error) {
        logWarn('RichMarkdownItem', `Mermaid failed: ${error.message}`)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [html, includesMermaid])

  return (
    <div className="sectionItemRow richMarkdownItemRow">
      <div className="sectionItemContent sectionItem">
        <div className={className} ref={containerRef} dangerouslySetInnerHTML={{ __html: html }} />
      </div>
    </div>
  )
}

export default RichMarkdownItem
