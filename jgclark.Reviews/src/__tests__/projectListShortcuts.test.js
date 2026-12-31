/**
 * @jest-environment jsdom
 */
/* globals beforeEach, describe, expect, jest, test */
//-----------------------------------------------------------------------------
// Tests for the keyboard shortcuts in the Rich project list window
// Last updated 2026-12-31 for v2.4.0.b6 by @jgclark with Claude
//-----------------------------------------------------------------------------

import fs from 'fs'
import path from 'path'
import { displayFiltersDropdownScript } from '../projectsHTMLTemplates'
import { buildProjectListTopBarHtml, buildShortcutsDialogHtml } from '../projectsHTMLGenerator'

const shortcutsCode = fs.readFileSync(path.join(__dirname, '../../requiredFiles/projectListShortcuts.js'), 'utf8')
const runScript = (code) => new Function(code)()

const rowHtml = (name) => `<div class="projectRow" data-encoded-filename="${name}"><a class="noteTitle" href="#"></a><span class="dialogTrigger"></span></div>`
const press = (key, options = {}) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options })
  ;(document.activeElement ?? document.body).dispatchEvent(event)
  return event
}
const selected = () => document.querySelector('[aria-current="true"]')?.dataset.encodedFilename
const row = (name) => document.querySelector(`[data-encoded-filename="${name}"]`)
const isDropdownOpen = () => document.getElementById('displayFiltersDropdown').classList.contains('is-open')

function loadPage(names = ['a', 'b', 'c']) {
  document.body.innerHTML = `${buildProjectListTopBarHtml({ usePerspectives: false })}${names.map(rowHtml).join('')}${buildShortcutsDialogHtml()}`
  runScript(displayFiltersDropdownScript.replace(/<\/?script>/g, ''))
  runScript(shortcutsCode)
}

beforeEach(() => {
  global.DataStore = { preference: () => 'reviewed' }
  global.sendMessageToPlugin = jest.fn()
  // jsdom does no layout, and has no scrollIntoView() or showModal()
  Element.prototype.scrollIntoView = jest.fn()
  Element.prototype.getClientRects = function () {
    return this.closest('.display-filters-dropdown:not(.is-open), dialog:not([open])') ? [] : [{}]
  }
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '')
  }
  sessionStorage.clear()
  loadPage()
})

describe('selecting projects', () => {
  test('arrows move through the rows, wrapping round at the ends and skipping hidden rows', () => {
    press('ArrowDown')
    expect(selected()).toBe('a')
    row('b').style.display = 'none'
    press('ArrowDown')
    expect(selected()).toBe('c')
    press('ArrowDown')
    expect(selected()).toBe('a')
    press('ArrowUp')
    expect(selected()).toBe('c')
    press('ArrowUp')
    expect(selected()).toBe('a')
    press('Escape')
    expect(selected()).toBeUndefined()
  })

  test('e clicks the edit icon of the selected project only', () => {
    const onClick = jest.fn()
    row('b').querySelector('.dialogTrigger').addEventListener('click', onClick)
    press('e')
    press('ArrowDown')
    press('e')
    expect(onClick).not.toHaveBeenCalled()
    press('ArrowDown')
    press('e')
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  test('o clicks the note title of the selected project only', () => {
    const onClick = jest.fn((event) => event.preventDefault())
    row('a').querySelector('a.noteTitle').addEventListener('click', onClick)
    press('o')
    press('ArrowDown')
    press('Enter')
    expect(onClick).not.toHaveBeenCalled()
    press('o')
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  test('f finishes the review of the selected project only', () => {
    global.onClickProjectListItem = jest.fn()
    press('f')
    expect(global.onClickProjectListItem).not.toHaveBeenCalled()
    press('ArrowDown')
    press('f')
    press('f', { repeat: true })
    expect(global.onClickProjectListItem).toHaveBeenCalledTimes(1)
    expect(global.onClickProjectListItem).toHaveBeenCalledWith(expect.objectContaining({ type: 'reviewFinished', encodedFilename: 'a' }))
  })

  test('after finishing a review, selection stays in position when that project moves down the list', () => {
    global.onClickProjectListItem = jest.fn()
    press('ArrowDown')
    press('ArrowDown')
    press('f')
    loadPage(['a', 'c', 'b'])
    expect(selected()).toBe('c')
    // and then follows that project as usual
    loadPage(['c', 'a', 'b'])
    expect(selected()).toBe('c')
  })

  test('keeping position only applies to the selected project, and ignores hidden rows', () => {
    press('ArrowDown')
    window.__reviewsKeepSelectionPosition('b')
    loadPage(['b', 'a', 'c'])
    expect(selected()).toBe('a')
    row('b').style.display = 'none'
    press('ArrowDown')
    window.__reviewsKeepSelectionPosition('c') // now 2nd of the rows shown
    loadPage(['b', 'a', 'c'])
    expect(selected()).toBe('a')
  })

  test('selection survives a refresh, and moves to the next project if it has gone', () => {
    press('ArrowDown')
    press('ArrowDown')
    loadPage(['c', 'b', 'a'])
    expect(selected()).toBe('b')
    loadPage(['c', 'a'])
    expect(selected()).toBe('a')
  })
})

describe('header bar', () => {
  test.each([['r', 'project lists'], [',', 'Projects: update plugin settings']])('%s clicks its button, but not with Cmd', (key, command) => {
    const onClick = jest.fn()
    document.querySelector(`[data-command="${command}"]`).addEventListener('click', onClick)
    press(key, { metaKey: true })
    expect(onClick).not.toHaveBeenCalled()
    press(key)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  test('v opens the dropdown on its first control, and other shortcuts wait until it closes', () => {
    const button = document.getElementById('displayFiltersButton')
    press('v')
    expect(isDropdownOpen()).toBe(true)
    expect(document.activeElement.name).toBe('displayOnlyDue')
    press('ArrowDown')
    expect(selected()).toBeUndefined()
    press('Tab', { shiftKey: true })
    expect(document.activeElement.id).toBe('displayOrderSelect') // wraps round inside the dropdown
    press('Escape')
    expect(isDropdownOpen()).toBe(false)
    expect(document.activeElement).toBe(button)
  })

  test('Enter in the open dropdown closes it, without also pressing the focused button', () => {
    document.getElementById('displayFiltersButton').focus()
    document.getElementById('displayFiltersButton').click()
    expect(press('Enter').defaultPrevented).toBe(true)
    expect(isDropdownOpen()).toBe(false)
  })

  test('Tab and Shift-Tab go through every button and wrap round, and Enter is left to press them', () => {
    const buttons = Array.from(document.querySelectorAll('.topbar button'))
    expect(buttons.length).toBe(7)
    for (const button of [...buttons, buttons[0]]) {
      press('Tab')
      expect(document.activeElement).toBe(button)
      expect(press('Enter').defaultPrevented).toBe(false)
    }
    press('Tab', { shiftKey: true })
    expect(document.activeElement).toBe(buttons[6])
    press('ArrowDown')
    expect(document.activeElement).toBe(document.body)
  })
})

test('? opens the help dialog', () => {
  press('?', { shiftKey: true })
  expect(document.getElementById('shortcutsDialog').hasAttribute('open')).toBe(true)
})
