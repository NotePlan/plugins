// @flow
//--------------------------------------------------------------
// NOTES section: show the body of one note, chosen per Perspective.
// A note under @Templates is rendered by the Templating plugin first.
// Last updated 2026-12-24 for v2.8.0.b10 by @jgclark with Claude
//--------------------------------------------------------------

import pluginJson from '../plugin.json'
import { getLinkedNoteIconInfoFromNote } from './dashboardHelpers'
import { addWidgetsToTemplateBody, removeHiddenWidgets } from './notesSectionWidgets'
import type { TDashboardSettings, TSection } from './types'
import { logDebug, logError, logWarn } from '@helpers/dev'
import { renderMarkdownContentToHTML } from '@helpers/markdownContentToHTML'
import { pluginIsInstalled } from '@helpers/NPConfiguration'
import { endOfFrontmatterLineIndex } from '@helpers/NPFrontMatter'
import { getNoteFromFilename } from '@helpers/NPnote'
import { parseTeamspaceFilename } from '@helpers/teamspace'

const NOTES_SECTION_CODE = 'NOTES'
const TEMPLATING_PLUGIN_ID = 'np.Templating'

/**
 * Is this note under the top-level @Templates folder, in Private notes or a Teamspace?
 * @param {string} filename
 * @returns {boolean}
 */
export function isTemplateFilename(filename: string): boolean {
  return parseTeamspaceFilename(filename).filename.startsWith('@Templates/')
}

/**
 * Get the rendered Markdown body of a template, using the installed Templating plugin.
 * This makes the same two steps as Templating's 'renderTemplate' command. That command isn't used, as it looks the
 * template up by name, which shows an error prompt for Teamspace templates (whose filenames are just a UUID).
 * Note: a template that asks for input will do so every time this section is generated.
 * @param {CoreNoteFields} note
 * @returns {Promise<string>} rendered body, or a message to show in its place
 */
export async function getRenderedTemplateMarkdown(note: CoreNoteFields): Promise<string> {
  if (!pluginIsInstalled(TEMPLATING_PLUGIN_ID)) {
    logWarn('getRenderedTemplateMarkdown', `${TEMPLATING_PLUGIN_ID} is not installed`)
    return 'This note is a template, so the **Templating** plugin needs to be installed to show it.'
  }
  const notRenderedMessage = 'This template was not rendered. Either it was cancelled when it asked for input, or there was an error in the Templating plugin.'
  try {
    const frontmatterResult = await DataStore.invokePluginCommandByName('renderFrontmatter', TEMPLATING_PLUGIN_ID, [note.content ?? ''])
    const frontmatterBody = frontmatterResult?.frontmatterBody
    if (typeof frontmatterBody !== 'string') return notRenderedMessage

    const attributes = frontmatterResult.frontmatterAttributes ?? {}
    const rendered = await DataStore.invokePluginCommandByName('render', TEMPLATING_PLUGIN_ID, [addWidgetsToTemplateBody(frontmatterBody), { ...attributes, frontmatter: { ...attributes } }])
    if (typeof rendered !== 'string') return notRenderedMessage

    // An H1 that repeats the note's title isn't wanted, as the section already shows the title
    const body = removeHiddenWidgets(rendered).replace(/^(\s*\n)+/, '')
    const h1Match = body.match(/^#\s+(.+)(\n|$)/)
    const repeatsTitle = h1Match != null && h1Match[1].trim() === (note.title ?? '').trim()
    return (repeatsTitle && h1Match ? body.slice(h1Match[0].length) : body).replace(/^(\s*\n)+/, '').trimEnd()
  } catch (error) {
    logError('getRenderedTemplateMarkdown', error.message)
    return notRenderedMessage
  }
}

/**
 * Get the Markdown body of a note: everything except its frontmatter and title.
 * - Without a frontmatter title, a regular note's title is its first line (after any frontmatter).
 * - With a frontmatter title, an H1 that opens the body is only removed if it repeats that title.
 * - Calendar notes have no title line.
 * @param {CoreNoteFields} note
 * @returns {string} body, without leading or trailing blank lines
 */
export function getNoteBodyMarkdown(note: CoreNoteFields): string {
  const lines = (note.content ?? '').split('\n')
  const endOfFMIndex = endOfFrontmatterLineIndex(note) || 0 // 0 or NaN if no frontmatter
  const frontmatterLines = endOfFMIndex > 0 ? lines.slice(1, endOfFMIndex) : []
  const bodyLines = endOfFMIndex > 0 ? lines.slice(endOfFMIndex + 1) : lines

  if (note.type !== 'Calendar') {
    const firstTextIndex = bodyLines.findIndex((line) => line.trim() !== '')
    if (firstTextIndex >= 0) {
      const hasFrontmatterTitle = frontmatterLines.some((line) => /^title:\s*\S/.test(line))
      const h1Match = bodyLines[firstTextIndex].match(/^#\s+(.+)$/)
      const repeatsTitle = h1Match != null && h1Match[1].trim() === (note.title ?? '').trim()
      if (!hasFrontmatterTitle || repeatsTitle) {
        bodyLines.splice(0, firstTextIndex + 1)
      }
    }
  }
  return bodyLines.join('\n').replace(/^(\s*\n)+/, '').trimEnd()
}

/**
 * Get data for the NOTES section: the body of the note named in the 'notesSectionFilename' setting.
 * If that note is a template, it is rendered first.
 * If that is blank (or in demo mode) the section has no items, so it isn't displayed. It is still returned, so that
 * it replaces any earlier version of the section still in the window.
 * @param {TDashboardSettings} config
 * @param {boolean} useDemoData?
 * @param {boolean} useEditorWherePossible? use the Editor's copy of the note, if it is open there
 * @returns {Promise<Array<TSection>>}
 */
export async function getNotesSectionData(config: TDashboardSettings, useDemoData: boolean = false, useEditorWherePossible: boolean = false): Promise<Array<TSection>> {
  const section: TSection = {
    ID: NOTES_SECTION_CODE,
    name: 'Notes',
    showSettingName: 'showNotesSection',
    sectionCode: NOTES_SECTION_CODE,
    description: '',
    FAIconClass: 'fa-regular fa-file-lines',
    sectionTitleColorPart: 'DefaultSectionColor',
    sectionItems: [],
    isReferenced: false,
    generatedDate: new Date(),
  }
  try {
    const filename = String(config.notesSectionFilename ?? '').trim()
    if (filename === '' || useDemoData) {
      logDebug('getNotesSectionData', `No note to show${useDemoData ? ' in demo mode' : ''}`)
      return [section]
    }

    const note = getNoteFromFilename(filename)
    let markdown = ''
    if (note) {
      const noteToRead: CoreNoteFields = useEditorWherePossible && Editor?.note?.filename === note.filename ? Editor : note
      section.note = { ...getLinkedNoteIconInfoFromNote(note), filename: note.filename, title: note.title ?? note.filename }
      section.sectionFilename = note.filename // makes the section title open the note
      const isTemplate = isTemplateFilename(note.filename)
      markdown = isTemplate ? await getRenderedTemplateMarkdown(noteToRead) : getNoteBodyMarkdown(noteToRead)
      if (markdown === '') markdown = isTemplate ? '_This template has no output._' : '_This note has nothing in it below its title._'
      // A blank first line stops a body that starts with a '---' line from being taken as frontmatter
      if (markdown.startsWith('---')) markdown = `\n${markdown}`
    } else {
      logWarn('getNotesSectionData', `Can't find note '${filename}'`)
      markdown = `Can't find note \`${filename}\`. Please check the "Note to show" setting.`
    }

    const { html, includesMermaid } = await renderMarkdownContentToHTML(markdown, note, {
      pluginId: pluginJson['plugin.id'],
      mermaid: true,
      includeImgStyle: false,
      smartTypography: true,
    })
    section.sectionItems = [
      {
        ID: `${NOTES_SECTION_CODE}-body`,
        sectionCode: NOTES_SECTION_CODE,
        itemType: 'richMarkdown',
        html,
        includesMermaid,
      },
    ]
    logDebug('getNotesSectionData', `Built section from '${filename}' (${String(markdown.length)} chars; mermaid=${String(includesMermaid)})`)
  } catch (error) {
    logError('getNotesSectionData', error.message)
  }
  return [section]
}
