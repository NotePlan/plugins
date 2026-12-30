// @flow

import { clo, JSP, logDebug, logError, logInfo, logWarn } from './dev'
import { getFolderFromFilename } from './folders'
import { createOpenOrDeleteNoteCallbackUrl, displayTitle, rangeToString } from './general'
import { getOpenEditorFromFilename } from './NPEditorBasics'
import { getNoteTitleFromTemplate } from './NPFrontMatter'
import { findParaFromRawContentAndFilename, findParaFromStringAndFilename, findParagraph, getSelectedParagraphsWithCorrectLineIndex } from './NPParagraph'
import { openNoteInSplitViewIfNotOpenAlready } from './NPWindows'
import { usersVersionHas } from './NPVersions'
import { chooseFolder, chooseOption, showMessage, showMessageYesNo } from './userInput'

/** Where to open a note: 'window' = main Editor, 'split' = Split View, 'floating' = separate floating window */
export type TEditorOpenType = 'window' | 'split' | 'floating'

export { getOpenEditorFromFilename, saveEditorIfNecessary } from './NPEditorBasics'

/**
 * Check if Editor has no content or just contains "#" or "# "
 * @usage const isEmpty = editorIsEmpty()
 * @returns {boolean} true if Editor is empty or contains only "#" variations
 */
export function editorIsEmpty(_note: TNote | TEditor = Editor): boolean {
  const note: TNote = (_note: any).note || _note
  if (!note?.content || typeof note.content !== 'string') return true

  const content = note.content.trim()
  return content === '' || content === '#' || content === '# '
}

/**
 * Check if a note is freshly created (blank note, fresh note, untitled note, with no content)
 * - has no content (could have frontmatter, like "order")
 * - regular notes: filename matches the pattern of a brand new note with timestamp
 * - teamspace notes: title is "Untitled"
 * Pattern: "New Note - [numbers].[numbers].(md|txt)" after the last slash
 * @param {string} filename - The filename to check
 * @returns {boolean} true if the filename matches the brand new note pattern
 * @usage const isNew = isBrandNewFilename('folder/New Note - 55.2810.md')
 */
export function isBrandNewNote(note: TNote | TEditor): boolean {
  const contentsIsBlank = editorIsEmpty(note) // it may have frontmatter
  if (!contentsIsBlank) return false
  const filename = note?.filename
  if (!filename || typeof filename !== 'string') return false

  // Extract the filename part after the last slash
  const lastSlashIndex = filename.lastIndexOf('/')
  const filenameOnly = lastSlashIndex >= 0 ? filename.substring(lastSlashIndex + 1) : filename
  let passesPattern = false
  if (note.isTeamspaceNote) {
    passesPattern = note.title === 'Untitled'
  } else {
    // Regex pattern: "[defaultNewNoteName] - " followed by numbers, dot, numbers, and .md or .txt extension
    // Use DataStore.defaultNewNoteName to handle localized versions of "New Note"
    const newNoteName = DataStore.defaultNewNoteName ?? 'New Note'
    const escapedName = newNoteName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') // Escape special regex characters
    const brandNewPattern = new RegExp(`^${escapedName} - \\d+\\.\\d+\\.(md|txt)$`, 'i')
    passesPattern = brandNewPattern.test(filenameOnly)
  }
  logDebug(`isBrandNewNote: contentsIsBlank:${String(contentsIsBlank)} filename:${filename} title:${note?.title || ''} isABrandNewNote:${String(passesPattern)}`)
  return passesPattern
}

/**
 * Empty Note Button processing:
 * If template has a folder attribute, a new note is created using templateNew and the empty note is moved to the trash
 * If template has a newNoteTitle attribute, a new note is created using templateNew and the empty note is moved to the trash
 * If template has neither, the note is not moved to the trash and the template is rendered
 *
 * Check if the template wants the note to be created in a folder and if so, move the empty note to the trash and create a new note in the folder
 * @param {*} frontmatterAttributes
 * @returns {boolean} whether to stop execution (true) or continue (false)
 */
export async function checkAndProcessFolderAndNewNoteTitle(templateNote: TNote, frontmatterAttributes: Object): Promise<boolean> {
  logDebug(
    `checkAndProcessFolderAndNewNoteTitle Checks for and deals with using the insert button on an empty template when the template has a folder or new note title and the file should be renamed or moved`,
  )
  logDebug(`checkAndProcessFolderAndNewNoteTitle starting: templateNote:"${templateNote?.title || ''}", frontmatterAttributes:${JSON.stringify(frontmatterAttributes)}`)
  // Check if the template wants the note to be created in a folder and if so, move the empty note to the trash and create a new note in the folder
  const isEditorEmpty = editorIsEmpty()
  let theFolder = frontmatterAttributes?.folder?.trim() || ''

  // Use the rendered frontmatter attributes first, then fall back to template analysis
  const renderedNewNoteTitle = frontmatterAttributes?.newNoteTitle?.trim()
  logDebug(
    `checkAndProcessFolderAndNewNoteTitle; Editor.filename:"${Editor.filename}" Editor.title:"${Editor.title || ''}" isEditorEmpty:${String(
      isEditorEmpty,
    )} folder in template fm:"${theFolder}"; rendered frontmatterAttributes.newNoteTitle: "${renderedNewNoteTitle}"`,
  )

  // For inline title detection, we need to use the original template data
  // But we'll only use this for determining if we should create a new note
  // The actual title extraction will happen in templateNew after rendering
  const templateNoteTitle = getNoteTitleFromTemplate(templateNote?.content || '')
  logDebug(`checkAndProcessFolderAndNewNoteTitle: templateNoteTitle from getNoteTitleFromTemplate: "${templateNoteTitle}"`)

  // We need to determine if there's a title, but we won't pass the unrendered title to templateNew
  const hasTitle = renderedNewNoteTitle || templateNoteTitle

  logDebug(`checkAndProcessFolderAndNewNoteTitle: folder:"${theFolder}" hasTitle:${hasTitle} isBrandNewNote:${String(isBrandNewNote(Editor))}`)
  if (!isBrandNewNote(Editor)) {
    logDebug(`checkAndProcessFolderAndNewNoteTitle: hasTitle:${hasTitle} isBrandNewNote:${String(isBrandNewNote(Editor))} so continuing on with standard template rendering`)
    return false
  }
  // FIXME: I am here. This or may be incorrect - need to test
  if (theFolder.length > 0 || hasTitle) {
    if (isEditorEmpty) {
      logDebug(
        `checkAndProcessFolderAndNewNoteTitle: template has folder:"${theFolder}", hasTitle:${hasTitle}, so moving empty note to trash and creating a new note in the folder`,
      )
      // invoke the template with the folder attribute
      const emptyNoteFilename = Editor.filename
      const templateTitle = templateNote?.title
      const folderToUse = theFolder.length > 0 ? theFolder : getFolderFromFilename(Editor.filename)
      // Don't pass the unrendered title - let templateNew extract it from rendered content
      const argsArray = [templateTitle, folderToUse === '/' ? '' : folderToUse, '', frontmatterAttributes]
      logDebug(`checkAndProcessFolderAndNewNoteTitle: invoking templateNew because theFolder:"${theFolder}" hasTitle:${hasTitle} with argsArray:${JSON.stringify(argsArray)}`)
      const templateNewResult = await DataStore.invokePluginCommandByName('templateNew', 'np.Templating', argsArray)
      if (templateNewResult == null || (typeof templateNewResult === 'string' && templateNewResult.length === 0)) {
        logDebug(
          `checkAndProcessFolderAndNewNoteTitle: templateNew returned no filename (user likely cancelled a prompt); not trashing empty note "${emptyNoteFilename}"`,
        )
        return true
      }
      // move the empty note to the trash
      // await DataStore.moveNote(emptyNoteFilename, '@Trash')
      await DataStore.trashNote(emptyNoteFilename)
      return true
    } else if (theFolder.length > 0) {
      if (!Editor.filename.startsWith(theFolder)) {
        const isChooseFolder = /<select|<choose/i.test(theFolder)
        let res = 'Yes'
        if (!isChooseFolder) {
          res = await showMessageYesNo(
            `The template has a folder property (folder: "${theFolder}"). Should we move the current note to the folder "${theFolder}"?`,
            ['Yes', 'No'],
            'Move this Note?',
          )
        }
        logDebug(`checkAndProcessFolderAndNewNoteTitle: move folder?:${res} isChooseFolder:${String(isChooseFolder)}`)
        if (res === 'Yes') {
          if (isChooseFolder) {
            // TODO: deal with startFolder inside the <choose> tag
            const folder = await chooseFolder()
            if (folder) {
              theFolder = folder
            }
          }
          const newFilename = DataStore.moveNote(Editor.filename, theFolder)
          if (newFilename) {
            // This message is actually necessary to kill time while the move happens because the move is not async
            // And we can't actually open the note until after 1s-ish
            await showMessage(`Note moved to folder "${theFolder}"`)
            await Editor.openNoteByFilename(newFilename)
            logDebug(`checkAndProcessFolderAndNewNoteTitle: note moved to folder "${theFolder}"`)
          } else {
            logDebug(`checkAndProcessFolderAndNewNoteTitle: note ${Editor.filename} failed to move to folder "${theFolder}"`)
            await showMessage(`Was unable to move note ${Editor.filename} to folder "${theFolder}"`)
          }
        }
      }
    }
  }
  logDebug(`checkAndProcessFolderAndNewNoteTitle: no folder or new note title, so continuing on with standard template rendering`)
  return false
}

/**
 * Get the selected paragraphs, handling version differences and frontmatter issues.
 * @returns {Array<TParagraph>} Selected paragraphs with correct line indices
 */
export function getSelectedParagraphsToUse(): Array<TParagraph> {
  try {
    // First check Editor is active
    const { note, content, selectedParagraphs, selection } = Editor
    if (content == null || selectedParagraphs == null || note == null) {
      // No note open, or no selectedParagraph selection (perhaps empty note), so don't do anything.
      logWarn('getSelectedParagraphsToUse', 'No note open, so stopping.')
      return []
    }
    // Get current selection, and its range
    if (selection == null) {
      // Really a belt-and-braces check that the editor is active
      logError('getSelectedParagraphsToUse', 'No selection found, so stopping.')
      return []
    }

    if (usersVersionHas('settableLineIndex')) {
      // v3: use getSelectedParagraphsWithCorrectLineIndex() instead, which is settable from v3.19.2 (build 1440 onwards), to help deal with the issue mentioned above.
      return getSelectedParagraphsWithCorrectLineIndex()
    } else {
    // v2: use Editor.selectedParagraphs instead
      if (!Editor.selectedParagraphs) return []
      return Editor.selectedParagraphs.map((p) => Editor.paragraphs[p.lineIndex]).filter(Boolean)
    }
  } catch (error) {
    logError('getSelectedParagraphsToUse', error.message)
    return []
  }
}

/**
 * Clear any highlighting in the editor.
 */
export function clearHighlighting(): void {
  // Get current selection, and its range
  const { selection } = Editor
  if (selection == null) {
    const emptyRange = Range.create(0, 0)
    Editor.highlightByRange(emptyRange)
  } else {
    const currentStart = selection.start
    const thisRange = Range.create(currentStart, currentStart)
    Editor.highlightByRange(thisRange)
  }
}

/**
 * Deprecated: use isNoteOpenInEditor() instead.
 * Tests whether the provided filename is open in an Editor window/split.
 * @author @jgclark
 * @param {string} filename
 * @returns {boolean}
 */
export function noteOpenInEditor(filename: string): boolean {
  const allEditorWindows = NotePlan.editors
  for (const thisEditorWindow of allEditorWindows) {
    if (thisEditorWindow.filename === filename) {
      return true
    }
  }
  return false
}

/**
 * Tests whether the provided filename is open in an Editor window/split.
 * Note: this is a newer name for the function noteOpenInEditor(), which is now deprecated.
 * @author @jgclark
 * @param {string} filename
 * @returns {boolean}
 */
export function isNoteOpenInEditor(filename: string): boolean {
  const allEditorWindows = NotePlan.editors
  for (const thisEditorWindow of allEditorWindows) {
    if (thisEditorWindow.filename === filename) {
      return true
    }
  }
  return false
}

/**
 * Return note from a single editor pane (`Editor.note`, or the editor itself for calendar notes when `.note` is unset).
 * Returns null if no note is found (e.g. if a folder view is open).
 * @author @CursorAI
 * @param {any} editorWindow
 * @returns {?CoreNoteFields}
 */
export function getNoteFromEditorWindow(editorWindow: any): ?CoreNoteFields {
  if (editorWindow?.note != null) {
    return editorWindow.note
  }
  if (editorWindow?.type === 'Calendar' && String(editorWindow.filename ?? '').trim() !== '') {
    return editorWindow
  }
  return null
}

/**
 * Return note best matching the current editor context, searching all open editor panes when needed.
 * Uses global `Editor` when it matches; otherwise scans `NotePlan.editors` (split views, etc.).
 * Returns null if no note is found (e.g. if a folder view is open).
 * Note: Sidebar actions can move focus to a different pane before a plugin runs; optional filters recover the intended note.
 * @author @CursorAI
 * @param {Object} [options]
 * - {NoteType?} [options.noteType] restrict to 'Calendar' or 'Notes'
 * - {(note?: CoreNoteFields) => boolean} [options.noteToMatch] additional predicate
 * - {boolean?} [options.preferSelection=true] when scanning panes, prefer one with an active text selection
 * @returns {?CoreNoteFields}
 */
export function getOpenEditorNote(options?: {|
  noteType?: NoteType,
  noteToMatch?: (note: CoreNoteFields) => boolean,
  preferSelection?: boolean,
|}): ?CoreNoteFields {
  const noteType = options?.noteType
  const noteToMatch = options?.noteToMatch
  const preferSelection = options?.preferSelection !== false

  const matchesFilters = (note: ?CoreNoteFields): boolean => {
    if (note == null) {
      return false
    }
    if (noteType != null && note.type !== noteType) {
      return false
    }
    if (noteToMatch != null && !noteToMatch(note)) {
      return false
    }
    return true
  }

  const globalNote = getNoteFromEditorWindow(Editor)
  if (matchesFilters(globalNote)) {
    return globalNote
  }

  const editors = NotePlan.editors ?? []
  if (editors.length === 0) {
    return matchesFilters(globalNote) ? globalNote : null
  }

  type Candidate = {| note: CoreNoteFields, hasSelection: boolean, index: number |}
  const candidates: Array<Candidate> = []
  for (let index = 0; index < editors.length; index++) {
    const editorWindow = editors[index]
    const note = getNoteFromEditorWindow(editorWindow)
    if (!matchesFilters(note)) {
      continue
    }
    const selStart = editorWindow.selection?.start
    const hasSelection = typeof selStart === 'number' && selStart >= 0
    candidates.push({ note: (note: any), hasSelection, index })
  }

  if (candidates.length === 0) {
    return null
  }

  if (preferSelection) {
    const withSelection = candidates.filter((c) => c.hasSelection)
    if (withSelection.length > 0) {
      return withSelection[withSelection.length - 1].note
    }
  }

  return candidates[candidates.length - 1].note
}

/**
 * Find a regular (non-Calendar) note that is open in an Editor window/split.
 * Prefers the globally focused `Editor` when its note is already type 'Notes'. Otherwise collects
 * regular notes from `NotePlan.editors` (so a focused calendar pane can still resolve a project note).
 * If several distinct Regular Notes are open, asks the user to choose via the Command Bar.
 * @author @jgclark
 * @returns {Promise<?TNote>} the note, or null if none / user cancels
 */
export async function getFirstRegularNoteAmongOpenEditors(): Promise<?TNote> {
  try {
    if (Editor && Editor.type === 'Notes' && Editor.filename && Editor.note) {
      return Editor.note
    }
    const focusedNote = Editor?.note
    if (focusedNote && focusedNote.type === 'Notes') {
      return focusedNote
    }

    // Focused pane is not a Regular Note - gather distinct Notes-type panes (dedupe by filename)
    const notesByFilename: Map<string, TNote> = new Map()
    const allEditorWindows = NotePlan.editors ?? []
    for (const thisEditorWindow of allEditorWindows) {
      const candidate = thisEditorWindow?.note
      if (candidate && candidate.type === 'Notes' && candidate.filename) {
        if (!notesByFilename.has(candidate.filename)) {
          notesByFilename.set(candidate.filename, candidate)
        }
      }
    }
    const regularNotes: Array<TNote> = Array.from(notesByFilename.values())

    if (regularNotes.length === 0) {
      logDebug('getFirstRegularNoteAmongOpenEditors', `No open Editor pane contains a regular (Notes) note`)
      return null
    }
    if (regularNotes.length === 1) {
      const only = regularNotes[0]
      logDebug('getFirstRegularNoteAmongOpenEditors', `Using open editor pane for '${only.filename || only.title || '?'}' (focused pane was not a regular note)`)
      return only
    }

    logDebug('getFirstRegularNoteAmongOpenEditors', `Focused pane was not a regular note; ${String(regularNotes.length)} Regular Notes open - asking user to choose`)
    const options = regularNotes.map((note) => ({
      label: displayTitle(note),
      value: note,
    }))
    const chosen: ?TNote = await chooseOption('Which Regular Note shall I work on?', options, null)
    if (!chosen) {
      logDebug('getFirstRegularNoteAmongOpenEditors', `User cancelled Regular Note choice`)
      return null
    }
    logDebug('getFirstRegularNoteAmongOpenEditors', `User chose Regular Note '${chosen.filename || chosen.title || '?'}'`)
    return chosen
  } catch (error) {
    logError('getFirstRegularNoteAmongOpenEditors', error.message)
    return null
  }
}

/**
 * Show an existing note in an Editor window, identified by its filename.
 * Uses {@link getOrOpenEditorFromFilename} for main-window opens; for split, focuses if already open else triggers reuseSplitView x-callback (cannot await the pane).
 * Returns true if successful, false otherwise.
 * Note: only designed for macOS, but may work in a limited way on other platforms.
 * Note: Prefer the showLine... variant of this (below) where possible.
 * @param {string} filename - the filename of the note to open
 * @param {string} newWindowType - where to open the note ('window' = main Editor, 'split' or 'floating') if not already open (for 'floating': not already in a floating window)
 * @returns {boolean} success?
 */
export async function smartOpenNoteInEditorFromFilename(filename: string, newWindowType: TEditorOpenType = 'window'): Promise<boolean> {
  try {
    if (!filename) throw 'No filename: stopping.'

    if (newWindowType === 'split') {
      const existing = resolveOpenEditorForFilename(filename)
      if (existing) {
        existing.focus()
        logDebug('smartOpenNoteInEditorFromFilename', `Focused existing Editor '${existing.id}' for filename '${filename}'`)
        return true
      }
      // Fire-and-forget x-callback; NotePlan JSContext cannot reliably await the new pane (Promise constructor broken).
      openNoteInSplitViewIfNotOpenAlready(filename, 'smartOpenNoteInEditorFromFilename')
      logDebug('smartOpenNoteInEditorFromFilename', `Triggered split open for filename '${filename}'`)
      return true
    }

    const thisEditor = await getOrOpenEditorFromFilename(filename, newWindowType)
    if (thisEditor) {
      thisEditor.focus()
      logDebug('smartOpenNoteInEditorFromFilename', `Focused Editor window '${thisEditor.id}' for filename '${filename}'`)
      return true
    }
    return false
  } catch (error) {
    logError('smartOpenNoteInEditorFromFilename', error.message)
    return false
  }
}

/**
 * Handle a show line call by opening the note in an Editor, and then finding and moving the cursor to the start of that line.
 * It applies 'content' first trying to match it against the note's rawContent, then content.
 * Note: Handles Teamspace notes from b1375 (v3.17.0).
 * @param {string} filename - the filename of the note to open
 * @param {string} content - the content of the note to open
 * @param {string} newWindowType - where to open the note ('window' = main Editor, 'split' or 'floating') if not already open (for 'floating': not already in a floating window)
 * @returns {boolean} success?
 */
export async function smartShowLineInEditorFromFilename(filename: string, content: string, newWindowType: TEditorOpenType = 'window'): Promise<boolean> {
  try {
    if (!filename) throw new Error('No filename: stopping.')
    if (!content) throw new Error('No content: stopping.')

    const res = await highlightParagraphInEditorByContent(filename, content, true, true, newWindowType)
    if (!res) {
      logInfo('smartShowLineInEditorFromFilename', `Failed to highlight paragraph in note '${filename}'`)
    }
    return res
  } catch (error) {
    logError('smartShowLineInEditorFromFilename', `Error "${error.message}" for note '${filename}' and content {${content || '?'}}.`)
    return false
  }
}

/**
 * Find an open Editor pane for a note filename (editor.filename or editor.note.filename).
 * Prefers the last matching pane (most recently opened).
 * If a floating window is wanted, only floating windows match, so that a note open in the main window can still be opened in its own window.
 * @param {string} filename
 * @param {TEditorOpenType} wantedType
 * @returns {TEditor | false}
 */
function resolveOpenEditorForFilename(filename: string, wantedType: TEditorOpenType = 'window'): TEditor | false {
  if (wantedType === 'floating') {
    const floatingEditors = (NotePlan.editors ?? []).filter((ed) => ed.windowType === 'floating' && (ed.filename === filename || ed.note?.filename === filename))
    return floatingEditors.length > 0 ? floatingEditors[floatingEditors.length - 1] : false
  }
  const fromBasics = getOpenEditorFromFilename(filename, true)
  if (fromBasics) {
    return fromBasics
  }
  const allEditors = NotePlan.editors ?? []
  for (let i = allEditors.length - 1; i >= 0; i--) {
    const ed = allEditors[i]
    if (ed.filename === filename || (ed.note != null && ed.note.filename === filename)) {
      return ed
    }
  }
  return false
}

/**
 * Resolve a paragraph from DataStore by content or rawContent (for highlight coords before opening).
 * @param {string} filename
 * @param {string} paraContentToTest
 * @returns {TParagraph | false}
 */
function resolveParagraphForHighlight(filename: string, paraContentToTest: string): TParagraph | false {
  const byContent = findParaFromStringAndFilename(filename, paraContentToTest)
  if (byContent) return byContent
  return findParaFromRawContentAndFilename(filename, paraContentToTest)
}

/**
 * Open a note in the main Editor (or a floating window) via openNote x-callback (no bare `Editor` API).
 * Used when `Editor` is missing from the JSContext, and as a fire-and-forget open with optional highlight.
 * @param {string} filename
 * @param {number | null} highlightStart
 * @param {number | null} highlightLength
 * @param {string} callingFunctionName
 * @param {TEditorOpenType} newWindowType - 'floating' for a floating window, otherwise the main Editor
 * @returns {boolean} true if NotePlan.openURL was invoked
 */
function openNoteViaCallback(
  filename: string,
  highlightStart: number | null,
  highlightLength: number | null,
  callingFunctionName: string,
  newWindowType: TEditorOpenType,
): boolean {
  try {
    if (typeof NotePlan === 'undefined' || typeof NotePlan.openURL !== 'function') {
      logWarn(callingFunctionName, `NotePlan.openURL unavailable; cannot open '${filename}'`)
      return false
    }
    const callbackUrl = createOpenOrDeleteNoteCallbackUrl(
      filename,
      'filename',
      null,
      newWindowType === 'floating' ? 'subWindow' : null, // null = main editor
      false,
      '',
      null,
      highlightStart,
      highlightLength,
    )
    logDebug(callingFunctionName, `Opening (${newWindowType}) via x-callback (highlightStart=${String(highlightStart)}): ${callbackUrl}`)
    NotePlan.openURL(callbackUrl)
    return true
  } catch (error) {
    logError(callingFunctionName, error.message)
    return false
  }
}

/**
 * True when the bare `Editor` global and openNoteByFilename are usable in this JSContext.
 * @returns {boolean}
 */
function isEditorOpenNoteApiAvailable(): boolean {
  // Testing for an API method trips [method-unbinding]; a function-typed property in flow-typed/Noteplan.js would avoid it.
  // $FlowFixMe[method-unbinding]
  return typeof Editor !== 'undefined' && typeof Editor.openNoteByFilename === 'function'
}

/**
 * Get the open Editor that matches a given filename.  [Related: getOpenEditorFromFilename(), getLastOpenedOpenEditorFromFilename()]
 * If the original Editor is still open, then return it, otherwise open the note and return the new Editor.
 * - `split`: uses {@link openNoteInSplitViewIfNotOpenAlready}. Cannot await the new pane (NotePlan JSContext Promise constructor is broken), so returns false after triggering a new split open — use {@link highlightParagraphInEditorByContent} / {@link smartOpenNoteInEditorFromFilename} instead when highlight or open-success matters.
 * - `window`: uses `Editor.openNoteByFilename` in the main editor when available; otherwise openNote x-callback.
 * - `floating`: as `window`, but in a new floating window, unless the note is already open in a floating window.
 * On failure, return false.
 * @param {string} filename - the filename of the note to find
 * @param {string} newWindowType - where to open the note ('window' = main Editor, 'split' or 'floating')
 * @returns {TEditor | false} the open Editor window that matches the filename, or false if not found
 */
export async function getOrOpenEditorFromFilename(filename: string, newWindowType: TEditorOpenType = 'window'): Promise<TEditor | false> {
  try {
    if (!filename) throw new Error('No filename passed: stopping.')
    let thisEditor = resolveOpenEditorForFilename(filename, newWindowType)
    if (thisEditor) {
      return thisEditor
    }

    if (newWindowType === 'split') {
      const openedNewSplit = openNoteInSplitViewIfNotOpenAlready(filename, 'getOrOpenEditorFromFilename')
      if (!openedNewSplit) {
        // Note was already open in an Editor pane; openNoteInSplitViewIfNotOpenAlready focused it.
        thisEditor = resolveOpenEditorForFilename(filename)
        if (thisEditor) {
          logDebug('getOrOpenEditorFromFilename', `Using existing Editor for filename '${filename}'`)
          return thisEditor
        }
        logWarn('getOrOpenEditorFromFilename', `Split open reported note already open but no Editor matched filename '${filename}'`)
        return false
      }

      // New split opened via x-callback. Do not waitForCondition here: NotePlan Beta's Promise constructor throws
      // (JSPromiseConstructor is not a constructor), so a wait fails immediately and the editor is never resolved.
      logDebug('getOrOpenEditorFromFilename', `Triggered split open for filename '${filename}' (Editor pane not awaited)`)
      return false
    }

    logDebug('getOrOpenEditorFromFilename', `Opening filename '${filename}' (${newWindowType}) via Editor.openNoteByFilename`)
    if (!isEditorOpenNoteApiAvailable()) {
      logWarn('getOrOpenEditorFromFilename', `Editor.openNoteByFilename unavailable; falling back to openNote x-callback for '${filename}'`)
      openNoteViaCallback(filename, 0, 0, 'getOrOpenEditorFromFilename', newWindowType)
      // Pane cannot be awaited after x-callback (same as split path)
      return false
    }
    const res = await Editor.openNoteByFilename(filename, newWindowType === 'floating', 0, 0, false, false)
    if (!res) {
      logWarn('getOrOpenEditorFromFilename', `Failed to open note '${filename}' (${newWindowType})`)
      return false
    }
    thisEditor = resolveOpenEditorForFilename(filename, newWindowType)
    if (!thisEditor) {
      logWarn('getOrOpenEditorFromFilename', `Failed to get Editor window after trying to open Editor for filename '${filename}'`)
      return false
    }
    logDebug('getOrOpenEditorFromFilename', `Opened note '${filename}' (${newWindowType})`)
    return thisEditor
  } catch (error) {
    logError('getOrOpenEditorFromFilename', error.message)
    return false
  }
}

/**
 * Highlight the given paragraph in a specific Editor pane (note must already be open in that pane).
 * Editor.paragraphs lines often lack .filename; match rawContent or content only.
 * @param {TEditor} thisEditor - the Editor pane to search and highlight in
 * @param {string} paraContentToTest - the content or rawContent of the paragraph to highlight -- it will search for both
 * @param {boolean} thenStopHighlight? (default: false)
 * @param {boolean} andFocusEditor? (default: true)
 * @returns {boolean} true if the paragraph was found and highlighted
 */
export function highlightParagraphInEditorPane(
  thisEditor: TEditor,
  paraContentToTest: string,
  thenStopHighlight: boolean = false,
  andFocusEditor: boolean = true,
): boolean {
  try {
    const editorFilename = thisEditor.filename ?? thisEditor.note?.filename ?? '?'
    logDebug('highlightParagraphInEditorPane', `Looking for <${paraContentToTest}> in Editor '${editorFilename}'`)

    const paragraphs = thisEditor.paragraphs ?? []
    let resultPara: TParagraph | null = findParagraph(paragraphs, { rawContent: paraContentToTest }, ['rawContent'], true)
    if (!resultPara) {
      resultPara = findParagraph(paragraphs, { content: paraContentToTest }, ['content'], true)
    }
    if (!resultPara) {
      logWarn('highlightParagraphInEditorPane', `Couldn't find paragraph with rawContent/content <${paraContentToTest}> in Editor '${editorFilename}'`)
      return false
    }

    const lineIndex = resultPara.lineIndex
    thisEditor.highlight(resultPara)
    logDebug('highlightParagraphInEditorPane', `Found para to highlight at lineIndex ${String(lineIndex)} in Editor '${editorFilename}'`)
    const paraRange = resultPara.contentRange
    if (thenStopHighlight && paraRange) {
      logDebug('highlightParagraphInEditorPane', `Now moving cursor to highlight at charIndex ${String(paraRange.start)}`)
      thisEditor.highlightByIndex(paraRange.start, 0)
    }
    if (andFocusEditor) {
      thisEditor.focus()
    }
    return true
  } catch (error) {
    logError('highlightParagraphInEditorPane', error.message)
    return false
  }
}

/**
 * Open (or focus) the note, then highlight a paragraph matched by rawContent or content.
 * When opening a new split, highlight is requested via the openNote x-callback (highlightStart) because the Editor pane
 * cannot be awaited reliably in NotePlan's JSContext.
 * When the bare `Editor` API is missing (some HTMLView callback contexts), falls back to main-editor x-callback.
 * @author @jgclark
 * @param {string} filename - the filename of the note
 * @param {string} paraContentToTest - the content or rawContent of the paragraph to highlight -- it will search for both
 * @param {boolean} thenStopHighlight? (default: false)
 * @param {boolean} andFocusEditor? (default: true)
 * @param {string} newWindowType - 'window' (main editor), 'split' or 'floating', if not already open there
 * @returns {boolean} true if the paragraph was highlighted, or a split open with highlight was triggered
 */
export async function highlightParagraphInEditorByContent(
  filename: string,
  paraContentToTest: string,
  thenStopHighlight: boolean = false,
  andFocusEditor: boolean = true,
  newWindowType: TEditorOpenType = 'window',
): Promise<boolean> {
  if (!filename) throw new Error('highlightParagraphInEditorByContent: No filename.')

  const existingEditor = resolveOpenEditorForFilename(filename, newWindowType)
  if (existingEditor) {
    logDebug('highlightParagraphInEditorByContent', `Using existing Editor '${existingEditor.id ?? '?'}' for filename '${filename}'`)
    return highlightParagraphInEditorPane(existingEditor, paraContentToTest, thenStopHighlight, andFocusEditor)
  }

  const paraForCoords = resolveParagraphForHighlight(filename, paraContentToTest)
  // Truthy check narrows `TParagraph | false` so Flow allows `.contentRange` (optional chaining alone does not)
  const highlightStart = paraForCoords ? paraForCoords.contentRange?.start ?? null : null

  if (newWindowType === 'split') {
    if (highlightStart == null) {
      logWarn('highlightParagraphInEditorByContent', `Opening split for '${filename}' without highlight coords (paragraph not found in DataStore)`)
      openNoteInSplitViewIfNotOpenAlready(filename, 'highlightParagraphInEditorByContent')
      return false
    }
    // Pass highlightLength 0 so NotePlan places the cursor at the line (same as highlightByIndex(start, 0)).
    logDebug('highlightParagraphInEditorByContent', `Opening split for '${filename}' with highlightStart=${String(highlightStart)}`)
    openNoteInSplitViewIfNotOpenAlready(filename, 'highlightParagraphInEditorByContent', highlightStart, 0)
    return true
  }

  logDebug('highlightParagraphInEditorByContent', `Opening (${newWindowType}) '${filename}' with highlightStart=${String(highlightStart ?? 0)}`)
  if (!isEditorOpenNoteApiAvailable()) {
    logWarn('highlightParagraphInEditorByContent', `Editor.openNoteByFilename unavailable; falling back to openNote x-callback for '${filename}'`)
    return openNoteViaCallback(filename, highlightStart ?? 0, 0, 'highlightParagraphInEditorByContent', newWindowType)
  }
  const openedNote = await Editor.openNoteByFilename(
    filename,
    newWindowType === 'floating',
    highlightStart ?? 0,
    highlightStart ?? 0,
    false,
    false,
  )
  if (!openedNote) {
    logInfo('highlightParagraphInEditorByContent', `Cannot open Editor for filename '${filename}'`)
    return false
  }
  const thisEditor = resolveOpenEditorForFilename(filename, newWindowType)
  if (!thisEditor) {
    // Native open already applied highlightStart/End when provided
    logDebug('highlightParagraphInEditorByContent', `Opened '${filename}' (${newWindowType}) (pane not resolved for secondary highlight)`)
    return highlightStart != null
  }
  logDebug('highlightParagraphInEditorByContent', `Using Editor '${thisEditor.id ?? '?'}' for filename '${filename}'`)
  return highlightParagraphInEditorPane(thisEditor, paraContentToTest, thenStopHighlight, andFocusEditor)
}

/**
 * Highlight the given Paragraph range (including just a single line) in the open editor.
 * @author @jgclark
 * @param {Array<TParagraph>} paras
 */
export function highlightSelectionInEditor(paras: Array<TParagraph>): void {
  const firstStartCharIndex = paras[0].contentRange?.start ?? NaN
  const lastEndCharIndex = paras[paras.length - 1].contentRange?.end ?? null
  if (firstStartCharIndex && lastEndCharIndex) {
    const parasCharIndexRange: TRange = Range.create(firstStartCharIndex,
      lastEndCharIndex)
    logDebug('highlightSelectionInEditor', `- will try to highlight automatic block selection range ${rangeToString(parasCharIndexRange)}`)
    Editor.highlightByRange(parasCharIndexRange)
  } else {
    logWarn('highlightSelectionInEditor', `- could not highlight automatic block selection range for ${paras.length} paragraphs. firstStartCharIndex=${String(firstStartCharIndex)}, lastEndCharIndex=${String(lastEndCharIndex)}`)
  }
}
