/* global describe, expect, test, beforeAll */

// WHY IS THIS REFUSING TO DO ANYTHING ??

import colors from 'chalk'
import * as t from '../NPThemeToCSS'
import { Calendar, Clipboard, CommandBar, DataStore, Editor, NotePlan, Note, Paragraph } from '@mocks/index'

beforeAll(() => {
  global.Calendar = Calendar
  global.Clipboard = Clipboard
  global.CommandBar = CommandBar
  global.DataStore = DataStore
  global.Editor = Editor
  global.NotePlan = NotePlan
  DataStore.settings['_logLevel'] = 'none' //change this to DEBUG to get more logging
})

// import { clo, logDebug, logError, logWarn } from '@helpers/dev'

// To test generateCSSFromTheme() run at the moment,
// run '/test:generateCSSFromTheme' command
// TODO: write test for a standard one using generateCSSFromTheme()

const FILE = `${colors.yellow('helpers/NPThemeToCSS')}`

describe(`${FILE}`, () => {
  describe('makeCodeFenceCSS()', () => {
    test("should use NP's default code themes if the theme has no code-fence style", () => {
      expect(t.makeCodeFenceCSS({}, 'dark')[0]).toContain('background-color: #282c34') // atom-one-dark
      expect(t.makeCodeFenceCSS({}, 'light')[0]).toContain('background-color: #fff') // xcode
    })
    test('should use the named code theme and corner radius', () => {
      const res = t.makeCodeFenceCSS({ 'code-fence': { theme: 'nord', 'corner-radius': 8 } }, 'dark')
      expect(res[0]).toContain('background-color: #2E3440')
      expect(res[0]).toContain('border-radius: 8px')
      expect(res.join('\n')).toContain('.hljs-string{color:#A3BE8C}')
    })
    test("should let the body style override the code theme's colours", () => {
      const res = t.makeCodeFenceCSS({ 'code-fence': { theme: 'nord', body: { backgroundColor: '#2a2c3c', color: '#80FFFFFF' } } }, 'dark')
      expect(res[0]).toContain('background-color: #2a2c3c')
      expect(res[0]).toContain('color: #FFFFFF80')
    })
    test("should set a line height, which the theme's lineSpacing comes after and so overrides", () => {
      expect(t.makeCodeFenceCSS({}, 'dark')[0]).toContain('line-height: 1.2;')
      expect(t.makeCodeFenceCSS({ 'code-fence': { body: { lineSpacing: 1 } } }, 'dark')[0]).toMatch(/line-height: 1\.2;[\s\S]*line-height: 1\.50rem/)
    })
    test('should fall back to the default for an unknown code theme', () => {
      expect(t.makeCodeFenceCSS({ 'code-fence': { theme: 'constructor' } }, 'dark')[0]).toContain('background-color: #282c34')
    })
  })
  describe('textDecorationFromNP()', () => {
    test('should return empty from unsupported selector', () => {
      const res = t.textDecorationFromNP('unsupported', 'ignore')
      expect(res).toEqual('')
    })
    test('should return empty from unsupported value', () => {
      const res = t.textDecorationFromNP('underlineStyle', 'bob')
      expect(res).toEqual('')
    })
    test('should return OK with valid params', () => {
      const res = t.textDecorationFromNP('underlineStyle', 1)
      expect(res).toEqual('text-decoration: underline')
    })
    test('should return OK with valid params', () => {
      const res = t.textDecorationFromNP('underlineStyle', 9)
      expect(res).toEqual('text-decoration: underline double')
    })
    test('should return OK with valid params', () => {
      const res = t.textDecorationFromNP('underlineStyle', 513)
      expect(res).toEqual('text-decoration: underline dashed')
    })
    test('should return OK with valid params', () => {
      const res = t.textDecorationFromNP('strikethroughStyle', 1)
      expect(res).toEqual('text-decoration: line-through')
    })
    test('should return OK with valid params', () => {
      const res = t.textDecorationFromNP('strikethroughStyle', 9)
      expect(res).toEqual('text-decoration: line-through double')
    })
    test('should return OK with valid params', () => {
      const res = t.textDecorationFromNP('strikethroughStyle', 513)
      expect(res).toEqual('text-decoration: line-through dashed')
    })
  })

  /** fontPropertiesFromNP() */
  describe('fontPropertiesFromNP()', () => {
    const defaultAnswer = [`font-family: "sans"`, `font-weight: "regular"`, `font-style: "normal"`]
    test('should return defaults from empty selector', () => {
      const res = t.fontPropertiesFromNP('')
      expect(res).toEqual(defaultAnswer)
      expect(res).toEqual(['font-family: "sans"', 'font-weight: "regular"', 'font-style: "normal"'])
    })
    test('should return defaults from random font name', () => {
      const res = t.fontPropertiesFromNP('Zebra')
      expect(res).toEqual(['font-family: "Zebra", sans-serif', 'font-weight: 400', 'font-style: normal'])
    })
    test("input 'AvenirNext'", () => {
      const res = t.fontPropertiesFromNP('AvenirNext')
      expect(res).toEqual(['font-family: "Avenir Next", "AvenirNext", sans-serif', 'font-weight: 400', 'font-style: normal'])
    })
    test("input 'AvenirNext-Italic'", () => {
      const res = t.fontPropertiesFromNP('AvenirNext-Italic')
      expect(res).toEqual(['font-family: "Avenir Next", "AvenirNext-Italic", sans-serif', 'font-weight: 400', 'font-style: italic'])
    })
    test("input 'HelveticaNeue'", () => {
      const res = t.fontPropertiesFromNP('HelveticaNeue')
      expect(res).toEqual(['font-family: "Helvetica Neue", "HelveticaNeue", sans-serif', 'font-weight: 400', 'font-style: normal'])
    })
    test("input 'HelveticaNeue-Bold'", () => {
      const res = t.fontPropertiesFromNP('HelveticaNeue-Bold')
      expect(res).toEqual(['font-family: "Helvetica Neue", "HelveticaNeue-Bold", sans-serif', 'font-weight: 700', 'font-style: normal'])
    })
    test("input 'Candara'", () => {
      const res = t.fontPropertiesFromNP('Candara')
      expect(res).toEqual(['font-family: "Candara", sans-serif', 'font-weight: 400', 'font-style: normal'])
    })
    test("input 'Charter-Book'", () => {
      const res = t.fontPropertiesFromNP('Charter-Book')
      expect(res).toEqual(['font-family: "Charter", "Charter-Book", sans-serif', 'font-weight: 400', 'font-style: normal'])
    })
    test("input 'IBMPlexSans' keeps IBM Plex theme id (not spaced per-letter)", () => {
      const res = t.fontPropertiesFromNP('IBMPlexSans')
      expect(res).toEqual(['font-family: "IBM Plex Sans", "IBMPlexSans", sans-serif', 'font-weight: 400', 'font-style: normal'])
    })
    test("input 'IBMPlexSans-SemiBold' keeps family id; weight from suffix", () => {
      const res = t.fontPropertiesFromNP('IBMPlexSans-SemiBold')
      expect(res).toEqual(['font-family: "IBM Plex Sans", "IBMPlexSans-SemiBold", sans-serif', 'font-weight: 600', 'font-style: normal'])
    })
    test("input 'IBMPlexSerif-Medium' keeps family id; weight from suffix", () => {
      const res = t.fontPropertiesFromNP('IBMPlexSerif-Medium')
      expect(res).toEqual(['font-family: "IBM Plex Serif", "IBMPlexSerif-Medium", sans-serif', 'font-weight: 400', 'font-style: normal'])
    })
    test("input 'IBMPlexSans-Text'", () => {
      const res = t.fontPropertiesFromNP('IBMPlexSans-Text')
      expect(res).toEqual(['font-family: "IBM Plex Sans", "IBMPlexSans-Text", sans-serif', 'font-weight: 400', 'font-style: normal'])
    })
    test("input 'IBMPlexMono-BoldItalic'", () => {
      const res = t.fontPropertiesFromNP('IBMPlexMono-BoldItalic')
      expect(res).toEqual(['font-family: "IBM Plex Mono", "IBMPlexMono-BoldItalic", sans-serif', 'font-weight: 700', 'font-style: italic'])
    })
    test("input 'IBMPlexSansCond-Regular'", () => {
      const res = t.fontPropertiesFromNP('IBMPlexSansCond-Regular')
      expect(res[0]).not.toMatch(/I B M/)
      expect(res).toEqual(['font-family: "IBM Plex Sans Condensed", "IBMPlexSansCond-Regular", sans-serif', 'font-weight: 400', 'font-style: normal'])
    })
    test("input 'IBMPlexCondensed-SemiBoldItalic'", () => {
      const res = t.fontPropertiesFromNP('IBMPlexSansCond-SemiBoldItalic')
      expect(res).toEqual(['font-family: "IBM Plex Sans Condensed", "IBMPlexSansCond-SemiBoldItalic", sans-serif', 'font-weight: 600', 'font-style: italic'])
    })
    test("input 'IBMPlexSans-SmBld' is semibold", () => {
      const res = t.fontPropertiesFromNP('IBMPlexSans-SmBld')
      expect(res).toEqual(['font-family: "IBM Plex Sans", "IBMPlexSans-SmBld", sans-serif', 'font-weight: 600', 'font-style: normal'])
    })
    test("input '.AppleSystemUIFont' maps to -apple-system", () => {
      const res = t.fontPropertiesFromNP('.AppleSystemUIFont')
      expect(res[0]).toBe('font-family: -apple-system, system-ui, sans-serif')
      expect(res).toContain('font-weight: 400')
    })
    test("input 'System' (the user's Editor font preference) maps to -apple-system", () => {
      const res = t.fontPropertiesFromNP('System')
      expect(res[0]).toBe('font-family: -apple-system, system-ui, sans-serif')
    })
  })

  /** mixHexColors() */
  describe('mixHexColors()', () => {
    test('should throw error on no inputs', () => {
      expect(t.mixHexColors).toThrow('Invalid hex color format')
    })
    test('should throw error on bad inputs', () => {
      expect(() => {
        t.mixHexColors('#333', '#444')
      }).toThrow('Invalid hex color format')
    })
    test('should throw error on bad inputs', () => {
      expect(() => {
        t.mixHexColors('#333444')
      }).toThrow('Invalid hex color format')
    })
    test('should return #808080', () => {
      const res = t.mixHexColors('#000000', '#FFFFFF')
      expect(res).toEqual('#808080')
    })
    test('should return #f8f8f8', () => {
      const res = t.mixHexColors('#F0F0F0', '#FFFFFF')
      expect(res).toEqual('#f8f8f8')
    })
    test('should return #f8f8f8', () => {
      const res = t.mixHexColors('#FFFFFF', '#F0F0F0')
      expect(res).toEqual('#f8f8f8')
    })
    test('should return #f7f7f7', () => {
      const res = t.mixHexColors('#F0F0F0', '#FEFEFE')
      expect(res).toEqual('#f7f7f7')
    })
    test('should return #f7f7f7', () => {
      const res = t.mixHexColors('#F0F0F0', '#FEFEFE')
      expect(res).toEqual('#f7f7f7')
    })
  })
})
