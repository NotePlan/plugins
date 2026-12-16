// @flow
//--------------------------------------------------------------------------
// Dashboard React component: render pre-converted Markdown HTML (INFO / WHATSNEW).
// Optionally runs Mermaid after paint when the HTML includes .mermaid blocks.
// Shows images at their 1x (Retina) width at most.
// Last updated 2026-12-15 for v2.7.0.b8 by @jgclark + @Claude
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

// Images in these bodies are release-note screenshots taken on Retina Macs (144 dpi), so their pixel width is
// twice their real on-screen size. WebKit ignores the PNG's dpi, so cap each at pixel width / this factor.
const IMAGE_PIXEL_DENSITY = 2

/**
 * Cap an image at its 1x ('Retina') width once its pixel size is known; CSS max-width: 100% still fits it to the column.
 * @param {HTMLImageElement} img
 */
function capImageAtNaturalWidth(img: HTMLImageElement): void {
  if (!img.naturalWidth) return
  img.style.maxWidth = `min(100%, ${String(Math.round(img.naturalWidth / IMAGE_PIXEL_DENSITY))}px)`
}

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

  // Show screenshots at their real size, not twice as large (see IMAGE_PIXEL_DENSITY).
  useEffect(() => {
    const root = containerRef.current
    if (!root) return
    const images: Array<HTMLImageElement> = Array.from(root.querySelectorAll('img'))
    const onLoad = (event: Event) => {
      if (event.target instanceof HTMLImageElement) capImageAtNaturalWidth(event.target)
    }
    images.forEach((img) => {
      if (img.complete) capImageAtNaturalWidth(img)
      else img.addEventListener('load', onLoad)
    })
    return () => {
      images.forEach((img) => img.removeEventListener('load', onLoad))
    }
  }, [html])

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
      <div className="sectionItemContent sectionItem richMarkdownItemContent">
        <div className={className} ref={containerRef} dangerouslySetInnerHTML={{ __html: html }} />
      </div>
    </div>
  )
}

export default RichMarkdownItem
