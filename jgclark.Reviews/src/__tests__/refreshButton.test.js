/**
 * @jest-environment jsdom
 */
/* globals beforeEach, describe, expect, jest, test */
//-----------------------------------------------------------------------------
// Tests for the Refresh button's busy state and status banner in the Rich project list window
// Last updated 2026-12-31 for v2.4.0.b6 by @jgclark with Claude
//-----------------------------------------------------------------------------

import fs from 'fs'
import path from 'path'

const switchboardCode = fs.readFileSync(path.join(__dirname, '../../requiredFiles/HTMLWinCommsSwitchboard.js'), 'utf8')

/**
 * Run the window script (which is not a module), and return its Refresh functions.
 * @param {Function} sendMessageToPlugin
 */
function loadRefreshFunctions(sendMessageToPlugin) {
  return new Function('sendMessageToPlugin', `${switchboardCode}\nreturn { requestProjectListRefresh, startRefreshButtonSpin, stopRefreshButtonSpin, showProjectListStatusBanner }`)(sendMessageToPlugin)
}

describe('Refresh button', () => {
  let button
  beforeEach(() => {
    document.body.innerHTML = '<div id="refresh"><button class="PCButton"><span class="refresh-icon"><i></i></span></button></div>'
    button = document.querySelector('button')
  })

  test('spins without being disabled, and ignores a second click while busy', () => {
    const send = jest.fn()
    const { requestProjectListRefresh } = loadRefreshFunctions(send)
    requestProjectListRefresh()
    requestProjectListRefresh()
    expect(button.classList.contains('refresh-button--busy')).toBe(true)
    expect(button.disabled).toBe(false)
    expect(button.getAttribute('aria-disabled')).toBe('true')
    expect(send).toHaveBeenCalledTimes(1)
  })

  test('stops spinning and can be used again after an error', () => {
    const send = jest.fn()
    const { requestProjectListRefresh, stopRefreshButtonSpin } = loadRefreshFunctions(send)
    requestProjectListRefresh()
    stopRefreshButtonSpin()
    expect(button.classList.contains('refresh-button--busy')).toBe(false)
    expect(button.hasAttribute('aria-disabled')).toBe(false)
    requestProjectListRefresh()
    expect(send).toHaveBeenCalledTimes(2)
  })
})

describe('Status banner', () => {
  test('shows its message with a spinner that does not rely on fa-spin', () => {
    document.body.innerHTML = '<div class="topbar"></div>'
    loadRefreshFunctions(jest.fn()).showProjectListStatusBanner({ msg: 'Checking all projects' })
    const banner = document.getElementById('projectListStatusBanner')
    expect(banner.textContent).toContain('Checking all projects')
    expect(banner.querySelector('.project-list-status-banner-spinner i.fa-spinner')).not.toBeNull()
    expect(banner.querySelector('.fa-spin')).toBeNull()
  })
})
