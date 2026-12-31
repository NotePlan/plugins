/**
 * @jest-environment jsdom
 */
/* globals beforeEach, describe, expect, jest, test */
//-----------------------------------------------------------------------------
// Tests for updating the Rich project list window without reloading its page
// Last updated 2026-12-31 for v2.4.0.b6 by @jgclark with Claude
//-----------------------------------------------------------------------------

import fs from 'fs'
import path from 'path'
import { buildProjectListTopBarHtml } from '../projectsHTMLGenerator'
import { displayFiltersDropdownScript, tagTogglesVisibilityScript } from '../projectsHTMLTemplates'
import { makePageSignature, updateProjectListWindowInPlace } from '../reviewsList'

const readFile = (name) => fs.readFileSync(path.join(__dirname, '../../requiredFiles', name), 'utf8')
const stripTags = (script) => script.replace(/<\/?script>/g, '')

const makeBody = (names, config = {}) => {
  const rows = names.map((n) => `<div class="projectRow" data-wanted-tags="#${n}" data-encoded-filename="${n}"><span class="dialogTrigger"></span></div>`)
  return `${buildProjectListTopBarHtml({ usePerspectives: false, projectTypeTags: ['#a', '#b', '#c'], ...config })}<div id="project-list-scroll">${rows.join('')}</div>`
}
const press = (key) => (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
const selected = () => document.querySelector('[aria-current="true"]')?.dataset.encodedFilename
const isDropdownOpen = () => document.getElementById('displayFiltersDropdown').classList.contains('is-open')
const update = (bodyHTML, pageSignature = 'sig') => window.updateProjectListInPlace({ bodyHTML, pageSignature, startTime: '2' })

beforeEach(() => {
  global.DataStore = { preference: () => 'reviewed', loadData: () => 'file', settings: { _logLevel: 'none' } }
  global.sendMessageToPlugin = jest.fn()
  Element.prototype.scrollIntoView = jest.fn()
  sessionStorage.clear()
  document.head.innerHTML = '<meta name="startTime" content="1"><meta name="pageSignature" content="sig">'
  document.body.innerHTML = makeBody(['a', 'b', 'c'])
  const scripts = [displayFiltersDropdownScript, tagTogglesVisibilityScript].map(stripTags)
  new Function(`${scripts.join('\n')}\n${readFile('projectListEvents.js')}\nwindow.updateProjectListInPlace = updateProjectListInPlace\n${readFile('projectListShortcuts.js')}`)()
})

describe('updateProjectListInPlace', () => {
  test('replaces rows, count and time, keeping the selection, and keys still work', () => {
    press('ArrowDown')
    press('ArrowDown')
    expect(update(makeBody(['c', 'b']))).toBe('ok')
    expect(document.querySelectorAll('.projectRow').length).toBe(2)
    expect(document.getElementById('richProjectListVisibleCount').textContent).toBe('2 projects')
    expect(document.querySelector('meta[name="startTime"]').content).toBe('2')
    expect(selected()).toBe('b')
    press('ArrowUp')
    expect(selected()).toBe('c')
  })

  test('new top bar buttons send their command once, and keep the focus', () => {
    const getButton = () => document.querySelector('.topbar [data-command="start reviews"]')
    getButton().focus()
    update(makeBody(['a']))
    update(makeBody(['a']))
    expect(document.activeElement).toBe(getButton())
    getButton().click()
    expect(global.sendMessageToPlugin).toHaveBeenCalledTimes(1)
  })

  test('new Filter + Order menu opens, filters and saves once', () => {
    update(makeBody(['a', 'b']))
    press('v')
    expect(isDropdownOpen()).toBe(true)
    document.querySelector('input[data-tag-toggle="#a"]').click()
    expect(document.querySelector('[data-encoded-filename="a"]').style.display).toBe('none')
    press('Enter')
    expect(isDropdownOpen()).toBe(false)
    const sent = global.sendMessageToPlugin.mock.calls.map((c) => c[0])
    expect(sent).toEqual(['saveHiddenProjectTypeTags', 'saveDisplayFilters'])
  })

  test('asks for a reload, changing nothing, if the page itself has changed or the new body is wrong', () => {
    expect(update(makeBody(['a']), 'other')).toBe('reload')
    expect(update('<p>oops</p>')).toBe('reload')
    expect(document.querySelectorAll('.projectRow').length).toBe(3)
  })
})

describe('updateProjectListWindowInPlace', () => {
  const data = { bodyHTML: '<b>"it\'s"</b>\n', pageSignature: 'sig', startTime: '2' }
  const setWindow = (isVisible, result) => {
    const win = { customId: 'jgclark.Reviews.rich-review-list', id: '1', isVisible }
    global.NotePlan = { environment: { platform: 'macOS', buildVersion: 1560 }, htmlWindows: [win], editors: [] }
    global.HTMLView = { runJavaScript: jest.fn(() => Promise.resolve(result)) }
  }

  test('only when the window is showing and accepts it', async () => {
    setWindow(true, 'ok')
    expect(await updateProjectListWindowInPlace(data)).toBe(true)
    setWindow(true, 'reload')
    expect(await updateProjectListWindowInPlace(data)).toBe(false)
    setWindow(false, 'ok')
    expect(await updateProjectListWindowInPlace(data)).toBe(false)
    expect(global.HTMLView.runJavaScript).not.toHaveBeenCalled()
  })

  test('sends code that passes on the data unchanged, and copes with an older page', async () => {
    setWindow(true, 'ok')
    await updateProjectListWindowInPlace(data)
    const code = global.HTMLView.runJavaScript.mock.calls[0][0]
    const received = jest.fn(() => 'ok')
    expect(new Function('updateProjectListInPlace', `return ${code}`)(received)).toBe('ok')
    expect(received).toHaveBeenCalledWith(data)
    expect(new Function('updateProjectListInPlace', `return ${code}`)(undefined)).toBe('reload')
  })

  test('signature changes with the styles or linked files', () => {
    const first = makePageSignature(['css'])
    expect(makePageSignature(['css'])).toBe(first)
    expect(makePageSignature(['csx'])).not.toBe(first)
    global.DataStore.loadData = () => 'fil2'
    expect(makePageSignature(['css'])).not.toBe(first)
  })
})
