// @flow

//--------------------------------------------------------------
// Main rendering function for Preview
// by Jonathan Clark, last updated 2026-12-26 for v0.6.2 by @jgclark with Claude
//--------------------------------------------------------------


// import open, { openApp, apps } from 'open'
import pluginJson from '../plugin.json'
import { logDebug, logError, logWarn } from '@helpers/dev'
import { addTrigger } from '@helpers/NPFrontMatter'
import { displayTitle } from '@helpers/general'
import { getNoteFromFilename, getNoteFromIdentifier } from '@helpers/NPnote'

import {
  type HtmlWindowOptions,
  showHTMLV2
} from '@helpers/HTMLView'
import {
  getMathJaxScriptTag,
  getMermaidBootScript,
  MERMAID_OFFLINE_FILENAME,
  renderMarkdownContentToHTML,
} from '@helpers/markdownContentToHTML'
import { showMessageYesNo } from '@helpers/userInput'

/**
 * Resolved note + markdown content for preview.
 * Prefer Editor content when the target file is open (includes unsaved edits).
 */
type PreviewNoteAndContent = {
  note: TNote,
  content: string,
}

/**
 * Resolve which note and content to preview.
 * - Empty/null noteSpec => Editor.note + Editor.content
 * - TNote => that note
 * - string => filename (teamspace-aware) then identifier (title / relative date / calendar)
 * If Editor is open on the same filename, use Editor.content for unsaved text.
 * @param {string | TNote | null | void} noteSpec
 * @returns {PreviewNoteAndContent}
 * @throws {Error} if no note or content can be resolved
 */
function resolveNoteAndContent(noteSpec?: string | TNote | null): PreviewNoteAndContent {
  let note: ?TNote = null

  if (noteSpec == null || noteSpec === '') {
    note = Editor.note
    if (!note) {
      throw new Error('No note or content found in Editor. Stopping.')
    }
  } else if (typeof noteSpec === 'object' && noteSpec.filename) {
    note = noteSpec
  } else if (typeof noteSpec === 'string') {
    note = getNoteFromFilename(noteSpec) ?? getNoteFromIdentifier(noteSpec)
    if (!note) {
      throw new Error(`Cannot find note for '${noteSpec}'. Stopping.`)
    }
  } else {
    throw new Error('Invalid note specifier for preview. Stopping.')
  }

  // Prefer open Editor buffer when it is the same file (unsaved edits)
  const editorNote = Editor.note
  if (editorNote && editorNote.filename === note.filename && Editor.content != null) {
    return { note: editorNote, content: Editor.content }
  }

  const content = note.content
  if (content == null) {
    throw new Error(`No content found for note '${displayTitle(note)}'. Stopping.`)
  }
  return { note, content }
}

//--------------------------------------------------------------

// Constants
const savedFilename = '../../np.Preview/preview.html'

// is current NP theme dark or light?
const isDarkTheme = (Editor.currentTheme.mode === 'dark')

const initMathJaxScripts = getMathJaxScriptTag('tex-chtml.js')

const extraCSS = `
.stickyButton { position: sticky; float: right; top: 6px; right: 8px; }
Button a { text-decoration: none; font-size: 0.9rem; }
.frontmatter { border-radius: 8px;
  border: 1px solid var(--tint-color);
  padding: 0.35rem 0.6rem;
  background-color: var(--bg-alt-color);
  }
/* Frontmatter can be opened and hidden; it starts hidden */
details.frontmatter-toggle > summary {
  cursor: pointer;
  list-style: none;
  font-size: 0.75rem;
  letter-spacing: 0.05em;
  color: #808080;
  user-select: none;
}
details.frontmatter-toggle > summary::-webkit-details-marker {
  display: none;
}
details.frontmatter-toggle > summary::before {
  content: '>';
  display: inline-block;
  margin-right: 0.4em;
  transition: transform 0.15s;
}
details.frontmatter-toggle[open] > summary::before {
  transform: rotate(90deg);
}
details.frontmatter-toggle[open] > summary {
  margin-bottom: 0.3rem;
}
.frontmatter table.frontmatter-fields {
  border: none;
  border-collapse: collapse;
  margin: 0;
}
.frontmatter table.frontmatter-fields td {
  border: none;
  background: transparent;
  font-weight: normal;
  padding: 0.12rem 0;
  text-align: left;
  vertical-align: top;
}
ul.task-list {
  list-style: none;
  margin-left: 0;
  padding-left: 0;
}
li.task-list-item {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  column-gap: 0.85em;
  align-items: baseline;
  list-style: none;
  margin-left: 0;
  padding-left: 0;
}
i.task-icon-square-clock {
  width: 1.25em;
  line-height: 1;
  text-align: center;
}
i.task-icon-square-clock svg {
  width: 1.05em;
  height: 1.05em;
  display: block;
  margin: 0.1em auto 0;
}
li.task-list-item > ul,
li.task-list-item > ol {
  grid-column: 1 / -1;
}
li.task-list-item.todo:not(.priority1):not(.priority2):not(.priority3):not(.priority4) {
  color: var(--fg-main-color);
}
.frontmatter table.frontmatter-fields td.frontmatter-key {
  color: #808080;
  font-weight: 600;
  padding-right: 1.25rem;
  white-space: nowrap;
}
table {
  border-collapse: collapse;
  border: 1px solid grey;
}
th, td {
  border: 1px solid grey;
  text-align: left;
  vertical-align: top;
  padding: 0.2rem 0.4rem;
  font-weight: normal;
}
table thead th,
table thead td,
table tfoot th,
table tfoot td {
  font-weight: bold;
}
@media print {
  .nonPrinting {
    display: none;
  }
}
`

/**
 * Preview a note to HTML window, covering:
 * - Mermaid diagrams
 * - MathJax fragments or lines
 * - other standard Markdown conversion (supplied by 'showdown' library)
 * - some non-standard Markdown conversion (e.g. tables) (also supplied by 'showdown' library)
 * - smart punctuation: curly quotes, en and em dashes (supplied by 'smartypants' library)
 * Command Bar with no args previews the open Editor note.
 * From x-callback / other plugins, pass a filename, title, relative date, or TNote as arg0.
 * @author @jgclark
 * @param {string | TNote | null | void} noteSpec - optional filename/identifier or TNote; omit for Editor
 * @param {string?} mermaidTheme - optional Mermaid theme override (otherwise default/dark from NP theme)
 */
export async function previewNote(noteSpec?: string | TNote | null, mermaidTheme?: string): Promise<void> {
  try {
    const { note, content } = resolveNoteAndContent(noteSpec)
    logDebug(pluginJson, `previewNote: '${displayTitle(note)}' (${note.filename})`)
    const lines = content.split('\n').filter(l => l !== 'triggers: onEditorWillSave => np.Preview.updatePreview')
    const mermaidThemeToUse = mermaidTheme
      ? mermaidTheme
      : isDarkTheme
        ? 'dark'
        : 'default'
    const { html, includesMermaid } = await renderMarkdownContentToHTML(lines.join('\n'), note, { mermaid: true, smartTypography: true })
    // Let the frontmatter box be opened and hidden, starting hidden
    let body = html.replace(/<div class="frontmatter">[\s\S]*?<\/div>/, (frontmatterHtml) => `<details class="frontmatter-toggle"><summary>PROPERTIES</summary>${frontmatterHtml}</details>`)

    // Add mermaid script if needed (CDN then offline UMD next to preview.html)
    if (includesMermaid) {
      body = getMermaidBootScript(mermaidThemeToUse, `./${MERMAID_OFFLINE_FILENAME}`) + body
    }
    // Add sticky button at top right offering to print
    // (But printing doesn't work on i(Pad)OS ...)
    if (NotePlan.environment.platform === 'macOS') {
      body = `<div class="stickyButton"><button class="nonPrinting" type="printButton"><a href="preview.html" onclick="window.open(this.href).print(); return false;">Print (opens in<br />system browser)</a></button></div>\n${body}` // Note: seems to need the .print() even though it doesn't activate in the browser.
    }

    const headerTags = `<meta name="generator" content="np.Preview plugin by @jgclark v${pluginJson['plugin.version'] ?? '?'}">
<meta name="date" content="${new Date().toISOString()}">
<link href="../np.Shared/fontawesome.css" rel="stylesheet">
<link href="../np.Shared/regular.min.flat4NP.css" rel="stylesheet">`

    const windowOpts: HtmlWindowOptions = {
      windowTitle: `${displayTitle(note)} Preview`,
      headerTags: headerTags,
      generalCSSIn: '', // get general CSS set automatically
      bodyOptions: '',
      specificCSS: extraCSS,
      makeModal: false, // = not modal window
      preBodyScript: initMathJaxScripts, // for MathJax libraries
      postBodyScript: '', // none
      savedFilename: savedFilename,
      reuseUsersWindowRect: true, // do try to use user's position for this window, otherwise use following defaults ...
      customId: 'preview',
      shouldFocus: false, // shouuld not focus, if Window already exists
      // not setting defaults for x, y, width, height
    }
    showHTMLV2(body, windowOpts)
    // logDebug('preview', `written results to HTML`)
  }
  catch (error) {
    logError(pluginJson, `preview: ${error.message}`)
  }
}

/**
 * Open preview in browser, mostly useful to get it to print
 * TODO: needs help to get this approach to work.
 */
export async function openPreviewNoteInBrowser(): Promise<void> {
  try {
    // Editor note with 'default' Mermaid theme (best for printing)
    await previewNote(undefined, 'default')
    logDebug(pluginJson, `openPreviewNoteInBrowser: preview created; now will try to open in browser`)
    // FIXME: the following doesn't work -- something to do with imports and builtins
    // await open(savedFilename)
  } catch (error) {
    logError(pluginJson, `openPreviewNoteInBrowser: ${error.message}`)
  }
}

export async function addTriggerAndStartPreview(): Promise<void> {
  try {
    // Check to stop it running on iOS
    if (NotePlan.environment.platform !== 'macOS') {
      logDebug(pluginJson, `Designed only to run on macOS. Stopping.`)
      return
    }
    // Add trigger to frontmatter
    const res = addTrigger(Editor, 'onEditorWillSave', 'np.Preview', 'updatePreview')
    if (res) {
      logDebug(pluginJson, 'Preview trigger added.')
    } else {
      logWarn(pluginJson, 'Preview trigger could not be added for some reason.')
      const res2 = await showMessageYesNo(`Warning: Couldn't add trigger for previewing note. Do you wish to continue with preview?`, ['Yes', 'No'], 'Preview warning', false)
      if (res2 === 'No') {
        return // = stop
      }
    }

    // Start the preview
    await previewNote()
  }
  catch (error) {
    logError(pluginJson, `${error.name}: ${error.message}`)
  }
}
