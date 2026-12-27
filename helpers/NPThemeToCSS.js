// @flow
// ---------------------------------------------------------
// HTML helper functions to create CSS from NP Themes
// by @jgclark
// Last updated 2026-12-27 by @jgclark with Claude
// ---------------------------------------------------------

import { CODE_FENCE_THEMES } from '@helpers/codeFenceThemes'
import { clo, logDebug, logError, logInfo, logWarn, JSP } from '@helpers/dev'

// ---------------------------------------------------------
// Constants and Types

let userFSPref: number // updated later
let themeBodyFS: number // updated later
let baseFontSize: number // updated later: the body font size in px, which is 1rem
let fontDelta: number = 0 // updated later: the user's change from the default font size, which NP adds to every theme font size
let userFontOverridesTheme: boolean = true // updated later, from the theme's editor.shouldOverwriteFont

// ---------------------------------------------------------

/**
 * Load theme data from the given theme name, or fall back to current theme, or dark theme.
 * @author @jgclark
 * @param {string?} themeNameIn (optional)
 * @returns {Object} { themeName, themeJSON, currentThemeMode }
 */
function loadThemeData(themeNameIn: string = ''): { themeName: string, themeJSON: Object, currentThemeMode: string } {
  let themeName = ''
  let themeJSON: Object = {}
  const availableThemeNames = Editor.availableThemes.map((m) => (m.name.endsWith('.json') ? m.name.slice(0, -5) : m.name))
  let matchingThemeObjs: Array<any> = [] // Eduard hasn't typed the Theme objects
  let currentThemeMode = 'light' // default; overridden later

  // If we havee a supplied themeName, then attempt to use it
  if (themeNameIn) {
    // get list of available themes
    logDebug('loadThemeData', String(availableThemeNames))
    matchingThemeObjs = Editor.availableThemes.filter((f) => f.name === themeNameIn)
    if (matchingThemeObjs.length > 0) {
      themeName = themeNameIn
      logDebug('loadThemeData', `Reading theme '${themeName}'`)
      themeJSON = matchingThemeObjs[0].values
      currentThemeMode = themeJSON?.mode ?? 'light'
      logDebug('loadThemeData', `-> mode '${currentThemeMode}'`)
    } else {
      logWarn('loadThemeData', `Theme '${themeNameIn}' is not in list of available themes. Will try to use current theme instead.`)
    }
  }

  // If that hasn't worked, then currentTheme, which we get from NotePlan.currentTheme (v3.21.3+) or Editor.currentTheme
  if (!themeName) {
    themeName = NotePlan.currentTheme?.name || Editor.currentTheme?.name || ''
    themeName = themeName.endsWith('.json') ? themeName.slice(0, -5) : themeName
    logDebug('loadThemeData', `Translating your current theme '${themeName}'`)
    if (themeName !== '') {
      themeJSON = NotePlan.currentTheme?.values || Editor.currentTheme?.values || {}
      currentThemeMode = NotePlan.currentTheme?.mode || Editor.currentTheme?.mode || 'light'
      logDebug('loadThemeData', `-> mode '${currentThemeMode}'`)
    } else {
      logWarn('loadThemeData', `Cannot get settings for your current theme '${themeName}'`)
    }
  }

  // If that hasn't worked, try dark theme
  if (!themeName) {
    themeName = String(DataStore.preference('themeDark'))
    themeName = themeName.endsWith('.json') ? themeName.slice(0, -5) : themeName
    matchingThemeObjs = Editor.availableThemes.filter((f) => f.name === themeName)
    if (matchingThemeObjs.length > 0) {
      logDebug('loadThemeData', `Reading your dark theme '${themeName}'`)
      themeJSON = matchingThemeObjs[0].values
      currentThemeMode = 'dark'
      logDebug('loadThemeData', `-> mode '${currentThemeMode}'`)
    } else {
      logWarn('loadThemeData', `Cannot get settings for your dark theme '${themeName}'`)
    }
  }

  return { themeName, themeJSON, currentThemeMode }
}

/**
 * Generate CSS as an equivalent to the given theme (or current one if not given, or 'dark' theme if that isn't available) to use as an embedded style sheet.
 * TODO: ideally consult theme to see if Editor's "shouldOverwriteFont" is false before changing font size and family?
 *
 * @author @jgclark
 * @param {string?} themeNameIn (optional)
 * @returns {string} outputCSS
 */
export function generateCSSFromTheme(themeNameIn: string = ''): string {
  try {
    const { themeName, themeJSON, currentThemeMode } = loadThemeData(themeNameIn)

    // Check we can proceed
    if (themeJSON == null || themeJSON.length === 0) {
      logError('generateCSSFromTheme', `themeJSON is empty. Stopping.`)
      return ''
    }

    //-----------------------------------------------------
    // Calculate the CSS properties for various selectors
    const output: Array<string> = []
    let tempSel = []
    const rootSel = [] // for special :root selector which sets variables picked up in several places below
    let styleObj: Object
    // const isLightTheme = themeJSON.style === 'Light' // used to be used

    // Set 'html':
    // - main font size (as global variable), which 1rem then is. As NP does it:
    //   - the user's Editor font size preference, unless the theme sets editor.shouldOverwriteFont to false (it is true by default)
    //   - otherwise the theme's body size, increased by the user's fontDelta (their change from the default font size)
    //   - or default to 14
    // Other theme font sizes are increased by fontDelta in the same way (see themeFontSizeToRem()).
    userFontOverridesTheme = themeJSON?.editor?.shouldOverwriteFont !== false
    userFSPref = Number(DataStore.preference('fontSize'))
    fontDelta = Number(DataStore.preference('fontDelta'))
    if (isNaN(fontDelta)) fontDelta = 0
    themeBodyFS = Number(themeJSON?.styles?.body?.size)
    baseFontSize = userFontOverridesTheme || isNaN(themeBodyFS) ? userFSPref : themeBodyFS + fontDelta
    if (isNaN(baseFontSize) || baseFontSize <= 0) baseFontSize = 14
    logDebug('generateCSSFromTheme', `baseFontSize -> ${String(baseFontSize)} (fontDelta ${String(fontDelta)})`)
    const bgMainColor = themeJSON?.editor?.backgroundColor ?? '#1D1E1F'
    tempSel.push(`background: var(--bg-main-color)`)
    tempSel.push(`font-size: ${baseFontSize}px`)
    output.push(makeCSSSelector('html', tempSel))
    rootSel.push(`--bg-main-color: ${bgMainColor}`)

    // Set the NP fixed colours for sidebar, divider, etc.
    rootSel.push(`--teamspace-color: #269F54`)
    if (currentThemeMode === 'light') {
      rootSel.push(`--fg-sidebar-color: #242E32`)
      rootSel.push(`--bg-sidebar-color: #ECECEC`) // moving from #F6F6F6 to #DADADA in 3 steps
      rootSel.push(`--divider-color: #CDCFD0`)
      rootSel.push(`--block-id-color: #79A0B5`)
      // Native controls (number steppers) follow color-scheme, not the text color.
      rootSel.push(`--np-color-scheme: light`)
    } else {
      rootSel.push(`--fg-sidebar-color: #EBEBEB`)
      rootSel.push(`--bg-sidebar-color: #383838`)
      rootSel.push(`--divider-color: #52535B`)
      rootSel.push(`--block-id-color: #71b3c0`)
      // Native controls (number steppers) follow color-scheme, not the text color.
      rootSel.push(`--np-color-scheme: dark`)
    }

    // Literal color-scheme for number fields. Stepper glyphs ignore `color`.
    // Repeated here (not only via var(--np-color-scheme)) so the used scheme is a keyword even if a stylesheet variable is ignored.
    const npColorScheme = currentThemeMode === 'light' ? 'light' : 'dark'
    output.push(makeCSSSelector('.settings-dialog input[type="number"], .settings-dialog .input-box-wrapper > input[type="text"], .dynamic-dialog .input-box-input-number, .generic-date-picker-input', [`color-scheme: ${npColorScheme}`]))

    // Set body:
    // - main font = the user's Editor font preference, unless the theme sets editor.shouldOverwriteFont to false (it is true by default), in which case styles.body.font. See https://help.noteplan.co/article/44-customize-themes
    const userFontPref = String(DataStore.preference('fontFamily') ?? '')
    const tempBodyFont = (userFontOverridesTheme ? userFontPref : themeJSON.styles.body.font) || '.AppleSystemUIFont'
    const bodyFontCssProps = fontPropertiesFromNP(tempBodyFont)
    const bodyFontFamilyDecl = bodyFontCssProps.find((p) => p.startsWith('font-family:')) ?? 'font-family: -apple-system'
    logDebug('generateCSSFromTheme', `bodyFont: ${tempBodyFont} -> ${bodyFontFamilyDecl}`)
    rootSel.push(`--font-family: ${bodyFontFamilyDecl.replace(/^font-family:\s*/, '')}`)
    // - main foreground colour (styles.body.color)
    // - main background colour (editor.backgroundColor)
    tempSel = []
    styleObj = themeJSON.styles.body
    if (styleObj) {
      const thisColor = RGBColourConvert(themeJSON?.editor?.textColor ?? '#CC6666')
      tempSel.push(`color: var(--fg-main-color)`)
      tempSel = tempSel.concat(convertStyleObjectBlock({ ...styleObj, font: tempBodyFont }))
      tempSel.push(`font-size: ${baseFontSize}px`)
      output.push(makeCSSSelector('body, .body', tempSel))
      rootSel.push(`--fg-main-color: ${thisColor}`)
      rootSel.push(`--fg-alt-color: ${thisColor}`) // per @jgclark 2026-01-03 these should be the same; maybe remove this one later if it looks fine

      if (styleObj?.lineSpacing) {
        // borrowed from convertStyleObjectBlock()
        const lineSpacingRem = (Number(styleObj?.lineSpacing) * 1.25).toPrecision(3) // some fudge factor seems to be needed
        rootSel.push(`--body-line-height: ${String(lineSpacingRem)}rem`)
      }

      // TEST: Add some other colors based from main fg/bg colors
      rootSel.push(`--fg-placeholder-color: rgba(from var(--fg-main-color) r g b / 0.6)`)
      rootSel.push(`--fg-info-color: color-mix(in oklch, var(--fg-main-color), blue 20%)`)
      rootSel.push(`--fg-warn-color: color-mix(in oklch, var(--fg-main-color), orange 20%)`)
      rootSel.push(`--fg-error-color: color-mix(in oklch, var(--fg-main-color), red 20%)`)
      rootSel.push(`--fg-ok-color: color-mix(in oklch, var(--fg-main-color), green 30%)`)
      rootSel.push(`--bg-info-color: color-mix(in oklch, var(--bg-main-color), blue 10%)`)
      rootSel.push(`--bg-warn-color: color-mix(in oklch, var(--bg-main-color), orange 20%)`)
      rootSel.push(`--bg-error-color: color-mix(in oklch, var(--bg-main-color), red 15%)`)
      rootSel.push(`--bg-ok-color: color-mix(in oklch, var(--bg-main-color), green 15%)`)
      rootSel.push(`--bg-disabled-color: color-mix(in oklch, var(--bg-main-color), gray 20%)`)
      rootSel.push(`--fg-disabled-color: color-mix(in oklch, var(--fg-main-color), gray 20%)`)
    }

    // Set H1 from styles.title1
    tempSel = []
    styleObj = themeJSON.styles.title1
    if (styleObj) {
      const thisColor = RGBColourConvert(themeJSON.styles.title1.color ?? '#CC6666')
      tempSel.push(`color: ${thisColor}`)
      const thisBackgroundColor = RGBColourConvert(themeJSON.styles.title1.backgroundColor ?? bgMainColor)
      tempSel.push(`background-color: ${thisBackgroundColor}`)
      tempSel = tempSel.concat(convertStyleObjectBlock(withoutOverriddenFont(styleObj)))
      output.push(makeCSSSelector('h1, .h1', tempSel)) // allow this same style to be used as a class too
      rootSel.push(`--h1-color: ${thisColor}`)
    }
    // Set H2 similarly
    tempSel = []
    styleObj = themeJSON.styles.title2
    if (styleObj) {
      const thisColor = RGBColourConvert(themeJSON.styles.title2.color ?? '#E9C062')
      tempSel.push(`color: ${thisColor}`)
      const thisBackgroundColor = RGBColourConvert(themeJSON.styles.title2.backgroundColor ?? bgMainColor)
      tempSel.push(`background-color: ${thisBackgroundColor}`)
      tempSel = tempSel.concat(convertStyleObjectBlock(withoutOverriddenFont(styleObj)))
      output.push(makeCSSSelector('h2, .h2', tempSel))
      rootSel.push(`--h2-color: ${thisColor}`)
    }
    // Set H3 similarly
    tempSel = []
    styleObj = themeJSON.styles.title3
    if (styleObj) {
      const thisColor = RGBColourConvert(themeJSON.styles.title3.color ?? '#E9C062')
      tempSel.push(`color: ${thisColor}`)
      const thisBackgroundColor = RGBColourConvert(themeJSON.styles.title3.backgroundColor ?? bgMainColor)
      tempSel.push(`background-color: ${thisBackgroundColor}`)
      tempSel = tempSel.concat(convertStyleObjectBlock(withoutOverriddenFont(styleObj)))
      output.push(makeCSSSelector('h3, .h3', tempSel))
      rootSel.push(`--h3-color: ${thisColor}`)
    }
    // Set H4 similarly
    tempSel = []
    styleObj = themeJSON.styles.title4
    if (styleObj) {
      tempSel.push(`color: ${RGBColourConvert(themeJSON.styles.title4.color ?? '#E9C062')}`)
      const thisBackgroundColor = RGBColourConvert(themeJSON.styles.title4.backgroundColor ?? bgMainColor)
      tempSel.push(`background-color: ${thisBackgroundColor}`)
      tempSel = tempSel.concat(convertStyleObjectBlock(styleObj))
      output.push(makeCSSSelector('h4, .h4', tempSel))
    }
    // NP doesn't support H5 styling

    // Set core colour features from theme
    const altColor = RGBColourConvert(themeJSON.editor?.altBackgroundColor) ?? '#2E2F30'
    rootSel.push(`--bg-alt-color: ${altColor}`)
    const tintColor = RGBColourConvert(themeJSON.editor?.tintColor) ?? '#E9C0A2'
    rootSel.push(`--tint-color: ${tintColor}`)
    // Following added to mimic what the NP settings screen main background is
    rootSel.push(`--bg-mid-color: ${mixHexColors(bgMainColor, altColor)}`)

    // Set font for native controls (otherwise will go to Apple default)
    output.push(makeCSSSelector('button, input', bodyFontCssProps.filter((p) => p.startsWith('font-family:') || p.startsWith('font-weight:') || p.startsWith('font-style:'))))

    // Set a few styles here that require specfic light and dark settings, borrowing directly from macOS
    // Note: These days probably could do this just in CSS, but for clarity doing so here.
    if (currentThemeMode === 'light') {
      rootSel.push(`--bg-apple-input-color: #fbfbfb`)
      rootSel.push(`--bg-apple-switch-color: #dadada`)
      rootSel.push(`--fg-apple-switch-color: #ffffff`)
      rootSel.push(`--bg-apple-button-color: #fcfcfc`)
    } else {
      // dark theme
      rootSel.push(`--bg-apple-input-color: #1f1d21`)
      rootSel.push(`--bg-apple-switch-color: #414141`)
      rootSel.push(`--fg-apple-switch-color: #cacaca`)
      rootSel.push(`--bg-apple-button-color: #5c5c5f`)
    }

    // Set italic text if present
    tempSel = []
    styleObj = themeJSON.styles.italic
    if (styleObj) {
      // Without a colour in the theme, NP keeps the text colour
      if (styleObj.color) tempSel.push(`color: ${RGBColourConvert(styleObj.color)}`)
      tempSel = tempSel.concat(convertStyleObjectBlock(styleObj))
      output.push(makeCSSSelector('p emph', tempSel)) // not 'i' as otherwise it can mess up the fontawesome icons
    }
    // Set bold text if present
    tempSel = []
    styleObj = themeJSON.styles.bold
    if (styleObj) {
      // Without a colour in the theme, NP keeps the text colour
      if (styleObj.color) tempSel.push(`color: ${RGBColourConvert(styleObj.color)}`)
      tempSel = tempSel.concat(convertStyleObjectBlock(styleObj))
      output.push(makeCSSSelector('b, strong', tempSel))
    }

    // Can't easily set bold-italic in CSS ...

    // Set class for open tasks ('todo') if present
    tempSel = []
    styleObj = themeJSON.styles.todo
    if (styleObj) {
      const todoColor = RGBColourConvert(styleObj.color) ?? 'var(--tint-color)'
      rootSel.push(`--item-icon-color: ${todoColor}`)
      tempSel.push(`color: var(--item-icon-color)`)
      tempSel = tempSel.concat(convertStyleObjectBlock(styleObj, false))
      // hack: easier to add second definition than to undo the last one
      tempSel.push('line-height: var(--body-line-height)')
      output.push(makeCSSSelector('.todo', tempSel))
      // An open task's icon keeps the 'todo' colour, even where its text has another colour: the main text colour (as np.Preview sets it), or a priority colour
      output.push(makeCSSSelector('li.task-list-item.todo > i', ['color: var(--item-icon-color)']))
    }

    // Lists, as NP draws them:
    // - first-level bullet just in from the left edge, rather than the browser's 40px indent
    // - the same bullet at every level, in the theme's 'todo' colour
    output.push(makeCSSSelector('ul:not(li ul), ol:not(li ol)', ['margin-inline-start: 0.1rem', 'padding-inline-start: 1em']))
    output.push(makeCSSSelector('ul:not(.task-list)', ['list-style-type: disc']))
    output.push(makeCSSSelector('ul:not(.task-list) > li::marker', ['color: var(--item-icon-color)']))

    // Set class for completed tasks ('checked') if present
    tempSel = []
    styleObj = themeJSON.styles.checked
    if (styleObj) {
      const checkedColor = RGBColourConvert(styleObj.color ?? '#098308A0')
      rootSel.push(`--fg-done-color:${checkedColor}`)
      tempSel.push(`color: ${checkedColor}`)
      tempSel = tempSel.concat(convertStyleObjectBlock(styleObj, false))
      tempSel.push('line-height: var(--body-line-height)')
      output.push(makeCSSSelector('.checked', tempSel))
    }

    // Set class for cancelled tasks ('checked-canceled') if present
    // following is workaround in object handling as 'checked-canceled' JSON property has a dash in it
    tempSel = []
    styleObj = themeJSON.styles['checked-canceled']
    if (styleObj) {
      const canceledColor = RGBColourConvert(styleObj.color ?? '#E04F57A0')
      rootSel.push(`--fg-canceled-color:${canceledColor}`)
      tempSel.push(`color: ${canceledColor}`)
      tempSel = tempSel.concat(convertStyleObjectBlock(styleObj, false))
      tempSel.push('line-height: var(--body-line-height)')
      output.push(makeCSSSelector('.cancelled', tempSel))
    }

    // Set class for scheduled tasks ('checked-scheduled') if present
    // following is workaround in object handling as 'checked-canceled' JSON property has a dash in it
    tempSel = []
    styleObj = themeJSON.styles['checked-scheduled']
    if (styleObj) {
      const scheduledColor = RGBColourConvert(styleObj.color ?? '#7B7C86A0')
      rootSel.push(`--fg-scheduled-color:${scheduledColor}`)
      tempSel.push(`color: ${scheduledColor}`)
      tempSel = tempSel.concat(convertStyleObjectBlock(styleObj, false))
      tempSel.push('line-height: var(--body-line-height)')
      output.push(makeCSSSelector('.task-scheduled', tempSel))
    }

    // Set class for hashtags ('hashtag') if present
    tempSel = []
    styleObj = themeJSON.styles.hashtag
    if (styleObj) {
      const hashtagColor = RGBColourConvert(styleObj.color ?? 'inherit')
      rootSel.push(`--hashtag-color: ${hashtagColor}`)
      tempSel.push(`color: ${hashtagColor}`)
      tempSel.push(`background-color: ${RGBColourConvert(styleObj.backgroundColor ?? 'inherit')}`)
      tempSel.push('border-radius: 5px')
      tempSel.push('padding-inline: 3px')
      tempSel = tempSel.concat(convertStyleObjectBlock(styleObj))
      output.push(makeCSSSelector('.hashtag', tempSel))
    }

    // Set class for mentions ('attag') if present
    tempSel = []
    styleObj = themeJSON.styles.attag
    if (styleObj) {
      const attagColor = RGBColourConvert(styleObj.color ?? 'inherit')
      rootSel.push(`--attag-color: ${attagColor}`)
      tempSel.push(`color: ${attagColor}`)
      tempSel.push(`background-color: ${RGBColourConvert(styleObj.backgroundColor ?? 'inherit')}`)
      tempSel.push('border-radius: 5px')
      tempSel.push('padding-inline: 3px')
      tempSel = tempSel.concat(convertStyleObjectBlock(styleObj))
      output.push(makeCSSSelector('.attag', tempSel))
    }

    // Links to URLs, in the theme's 'link' colour if it has one, otherwise its tint colour (rather than the browser's default blue).
    // As in NP's Editor, not underlined unless the theme's 'URL-link' style asks for it. (NP ignores 'underlineStyle' on 'link'.)
    const themeLinkColor = themeJSON.styles.link?.color
    rootSel.push(`--link-color: ${themeLinkColor ? RGBColourConvert(themeLinkColor) : 'var(--tint-color)'}`)
    const { underlineStyle, underlineColor } = themeJSON.styles['URL-link'] ?? {}
    tempSel = ['color: var(--link-color)', 'cursor: pointer', 'text-decoration: none']
    // Any underline comes after the 'none', so overrides it
    if (underlineStyle) tempSel = tempSel.concat(convertStyleObjectBlock({ underlineStyle, underlineColor }))
    output.push(makeCSSSelector('.externalLink', tempSel))
    // The globe icon before them (EXTERNAL_LINK_ICON_HTML)
    output.push(makeCSSSelector('.externalLinkIcon', ['color: var(--fg-placeholder-color)']))

    // Calendar event links, as NP draws them: icon in the same colour as bullets, then the title in a box, starting with a dot in the calendar's colour.
    // The HTML, including --event-color, comes from simplifyNPEventLinksForHTML().
    output.push(makeCSSSelector('.event-link-icon', ['color: var(--item-icon-color, var(--tint-color))']))
    output.push(makeCSSSelector('.event-link', ['font-weight: 500', 'border: 1px solid var(--divider-color)', 'border-radius: 5px', 'padding: 0px 5px']))
    output.push(makeCSSSelector('.event-link::before', ["content: '\\2022'", 'color: var(--event-color, inherit)', 'margin-inline-end: 0.3em']))
    // NP doesn't style tags and mentions in event titles
    output.push(makeCSSSelector('.event-link .hashtag, .event-link .attag', ['color: inherit', 'background-color: inherit', 'font: inherit', 'padding-inline: 0']))

    // Set class for `pre-formatted text` ('code') if present
    tempSel = []
    styleObj = themeJSON.styles.code
    if (styleObj) {
      const codeColor = RGBColourConvert(styleObj.color ?? 'inherit')
      rootSel.push(`--code-color: ${codeColor}`)
      tempSel.push(`color: ${codeColor}`)
      tempSel.push(`background-color: ${RGBColourConvert(styleObj.backgroundColor ?? 'inherit')}`)
      tempSel.push('border-radius: 5px')
      tempSel.push('padding-inline: 3px')
      // Size is reduced by 10%, as otherwise it looks larger than NP's
      tempSel = tempSel.concat(convertStyleObjectBlock({ ...styleObj, size: undefined }))
      if (styleObj.size) tempSel.push(`font-size: ${themeFontSizeToRem(Number(styleObj.size), 0.9)}`)
      output.push(makeCSSSelector('code, .code', tempSel))
    }

    // Set classes for fenced code blocks (from the 'code-fence' style if present)
    output.push(...makeCodeFenceCSS(themeJSON.styles, currentThemeMode))

    // Set class for ==highlights== ('highlighted') if present
    tempSel = []
    styleObj = themeJSON.styles.highlighted
    if (styleObj) {
      const highlightedColor = RGBColourConvert(styleObj.color ?? 'inherit')
      rootSel.push(`--highlighted-color: ${highlightedColor}`)
      tempSel.push(`color: ${highlightedColor}`)
      tempSel.push(`background-color: ${RGBColourConvert(styleObj.backgroundColor ?? 'inherit')}`)
      tempSel.push('border-radius: 5px')
      tempSel.push('padding-inline: 3px')
      tempSel = tempSel.concat(convertStyleObjectBlock(styleObj))
      output.push(makeCSSSelector('.highlighted', tempSel))
    }

    // Set class for ~underlined~ ('underline') if present
    tempSel = []
    styleObj = themeJSON.styles.underline
    if (styleObj) {
      tempSel = tempSel.concat(convertStyleObjectBlock(styleObj, true))
      output.push(makeCSSSelector('.underlined', tempSel))
    }
    // Set class for ~~strikethrough~~ ('strikethrough') if present
    tempSel = []
    styleObj = themeJSON.styles.strikethrough
    if (styleObj) {
      tempSel = tempSel.concat(convertStyleObjectBlock(styleObj, true))
      output.push(makeCSSSelector('.strikethrough', tempSel))
    }

    // Set class for 'flagged-1' (priority 1) if present
    tempSel = []
    styleObj = themeJSON.styles['flagged-1']
    if (styleObj) {
      tempSel.push(`color: ${RGBColourConvert(styleObj.color) ?? 'inherit'}`)
      tempSel.push(`background-color: ${RGBColourConvert(styleObj.backgroundColor ?? '#FFE5E5')}`)
      tempSel.push('border-radius: 5px')
      tempSel.push('padding-inline: 3px')
      tempSel = tempSel.concat(convertStyleObjectBlock(styleObj))
      output.push(makeCSSSelector('.priority1', tempSel))
    }

    // Set class for 'flagged-2' (priority 2) if present
    tempSel = []
    styleObj = themeJSON.styles['flagged-2']
    if (styleObj) {
      tempSel.push(`color: ${RGBColourConvert(styleObj.color) ?? 'inherit'}`)
      tempSel.push(`background-color: ${RGBColourConvert(styleObj.backgroundColor ?? '#FFC5C5')}`)
      tempSel.push('border-radius: 5px')
      tempSel.push('padding-inline: 3px')
      tempSel = tempSel.concat(convertStyleObjectBlock(styleObj))
      output.push(makeCSSSelector('.priority2', tempSel))
    }

    // Set class for 'flagged-3' (priority 3) if present
    tempSel = []
    styleObj = themeJSON.styles['flagged-3']
    if (styleObj) {
      tempSel.push(`color: ${RGBColourConvert(styleObj.color) ?? 'inherit'}`)
      tempSel.push(`background-color: ${RGBColourConvert(styleObj.backgroundColor ?? '#FFA5A5')}`)
      tempSel.push('border-radius: 5px')
      tempSel.push('padding-inline: 3px')
      tempSel = tempSel.concat(convertStyleObjectBlock(styleObj))
      output.push(makeCSSSelector('.priority3', tempSel))
    }

    // Set class for 'working-on' if present
    tempSel = []
    styleObj = themeJSON.styles['working-on']
    if (styleObj) {
      tempSel.push(`color: ${RGBColourConvert(styleObj.color) ?? 'inherit'}`)
      tempSel.push(`background-color: ${RGBColourConvert(styleObj.backgroundColor ?? '#FFA5A5')}`)
      tempSel.push('border-radius: 5px')
      tempSel.push('padding-inline: 3px')
      tempSel = tempSel.concat(convertStyleObjectBlock(styleObj))
      output.push(makeCSSSelector('.priority4', tempSel))
    }

    // Set classes for Time Blocks if present
    // Lozenge: fill with timeBlockColor, text uses main background (FG/BG swapped vs former plain colored text)
    rootSel.push(`--fg-timeBlock: ${RGBColourConvert(themeJSON.editor.timeBlockColor) ?? '#73B3C0'}`)
    tempSel = []
    tempSel.push(`color: var(--fg-timeBlock)`)
    output.push(makeCSSSelector('.timeBlockColor', tempSel))
    tempSel = []
    tempSel.push(`font-size: 84%`)
    tempSel.push(`color: var(--bg-main-color)`)
    tempSel.push(`background-color: rgb(from var(--fg-timeBlock) r g b / 0.6)`)
    tempSel.push('border-radius: 5px')
    tempSel.push('padding-inline: 3px')
    output.push(makeCSSSelector('.timeBlock', tempSel))

    // Scheduled >date lozenge: tint fill, main background text (same shape as .timeBlock)
    tempSel = []
    tempSel.push(`font-size: 84%`)
    tempSel.push(`color: var(--fg-placeholder-color)`)
    tempSel.push(`background-color: rgb(from var(--fg-placeholder-color) r g b / 0.1)`)
    tempSel.push('border-radius: 5px')
    tempSel.push('padding-inline: 3px')
    output.push(makeCSSSelector('.scheduledDate', tempSel))

    // Blockquotes: a bar to the left, as NP draws for '> ' lines, from the theme's 'quote-mark' and 'quote-content' styles.
    // - quote-mark.color -> bar colour. As in NP, there is no bar if the theme doesn't give this colour (e.g. 'Tokyo Midnight Avenir').
    // - quote-mark.headIndent / quote-content.headIndent -> where the text starts, measured from the quote's left edge
    // - quote-content -> text colour, size, font, line and paragraph spacing
    // Themes don't give a width for the bar, so it is fixed. I have measured it by eye.
    // As in NP, the bar is set in from the left edge by 10% of the indent (and the text doesn't move, so the gap between them shrinks by the same amount).
    const quoteMarkStyle = themeJSON.styles['quote-mark'] ?? {}
    const quoteContentStyle = themeJSON.styles['quote-content'] ?? {}
    const showQuoteBar = Boolean(quoteMarkStyle.color)
    const quoteBarWidthPx = 5
    const quoteBarEndRadiusPx = 2 // slight rounding of the bar's ends, as in NP
    const themeQuoteHeadIndent = Number(quoteContentStyle.headIndent ?? quoteMarkStyle.headIndent ?? NaN)
    // If the theme doesn't give an indent, use one that leaves a 12px gap after any bar
    const quoteHeadIndentPx = themeQuoteHeadIndent > 0 ? themeQuoteHeadIndent : (showQuoteBar ? quoteBarWidthPx : 0) + 12
    const quoteBarOffsetPx = showQuoteBar ? indentOffsetPxFromHeadIndent(quoteHeadIndentPx) : 0 // to match NP's rendering, where the bar is drawn a little in from the left edge of the quote line
    tempSel = []
    if (showQuoteBar) tempSel.push('position: relative') // for the bar, drawn by ::before below
    tempSel.push('margin-block: 0.5rem')
    tempSel.push('margin-inline-end: 0')
    tempSel.push(`margin-inline-start: 0.2rem`)
    // Any bar sits inside the padding
    tempSel.push(`padding-inline-start: calc(${quoteHeadIndentPx}px - 0.2rem)`) // to match NP's rendering, where the bar is drawn a little in from the left edge of the quote line
    if (quoteContentStyle.color) {
      tempSel.push(`color: ${RGBColourConvert(quoteContentStyle.color)}`)
    }
    // Size, font and line spacing (paragraph spacing goes on the paragraphs inside, below)
    const { paragraphSpacing, paragraphSpacingBefore, ...quoteTextStyle } = quoteContentStyle
    tempSel = tempSel.concat(convertStyleObjectBlock(quoteTextStyle))
    output.push(makeCSSSelector('blockquote', tempSel))
    // The bar itself: a pseudo-element rather than a border, so that both sides of its ends can be rounded
    if (showQuoteBar) {
      tempSel = []
      tempSel.push("content: ''")
      tempSel.push('position: absolute')
      tempSel.push('inset-block: 0')
      tempSel.push('inset-inline-start: 0')
      tempSel.push(`width: ${quoteBarWidthPx}px`)
      tempSel.push(`background-color: ${RGBColourConvert(quoteMarkStyle.color)}`)
      tempSel.push(`border-radius: ${quoteBarEndRadiusPx}px`)
      output.push(makeCSSSelector('blockquote::before', tempSel))
    }
    tempSel = []
    if (paragraphSpacingBefore != null) tempSel.push(`margin-top: ${pxToRem(Number(paragraphSpacingBefore), baseFontSize)}`)
    if (paragraphSpacing != null) tempSel.push(`margin-bottom: ${pxToRem(Number(paragraphSpacing), baseFontSize)}`)
    if (tempSel.length > 0) output.push(makeCSSSelector('blockquote p', tempSel))

    // Reminder due-time chip colours (measured from NP 3.20.2+ native reminder time lozenge).
    // Layout for .reminderMarker lives in ReminderItem.css (Dashboard).
    if (currentThemeMode === 'light') {
      rootSel.push(`--fg-reminderMarker: #26709e`)
      rootSel.push(`--bg-reminderMarker: #d7ebf8`)
    } else {
      rootSel.push(`--fg-reminderMarker: #75b6e1`)
      rootSel.push(`--bg-reminderMarker: #1d3a4c`)
    }

    // Now put the important info and rootSel at the start of the output
    output.unshift(makeCSSSelector(':root', rootSel))
    output.unshift(`/* Generated from theme '${themeName}' by @jgclark's generateCSSFromTheme */`)

    // Finally, just a note requested by @dwertheimer, and others who might have non-standard names in their themes
    const themeKeysToCheck: Array<string> = ['flagged-1', 'flagged-2', 'flagged-3', 'working-on']
    themeKeysToCheck.forEach(
      (key) =>
        !themeJSON.styles[key] &&
        logWarn(
          'generateCSSFromTheme',
          `Your theme does not have the key "${key}" which Dashboard uses. This may be ok if you don't want that style, but if you do, you need to rename your theme style for this type of line`,
        ),
    )

    // logDebug('generateCSSFromTheme', `Generated CSS:\n${output.join('\n')}`)
    return output.join('\n')
  } catch (error) {
    logError('generateCSSFromTheme', error.message)
    return '<error>'
  }
}

/**
 * How far in from the left edge NP draws the blockquote bar, given the quote's headIndent from the theme.
 * Measured by eye as 10% of the headIndent.
 * @param {number} headIndentPx
 * @returns {number} px, to 1 decimal place
 */
function indentOffsetPxFromHeadIndent(headIndentPx: number): number {
  return Math.round(headIndentPx * 0.1 * 10) / 10
}

/**
 * Get the tint color from the current theme.
 * @author @jgclark
 * @returns {string} tint color, as #RRGGBB[AA]
 */
export function getTintColor(): string {
  const { themeJSON } = loadThemeData()
  if (themeJSON == null || Object.keys(themeJSON).length === 0) {
    logWarn('getTintColor', 'themeJSON is empty. Returning default tint color.')
    return '#E9C0A2'
  }
  const tintColor = RGBColourConvert(themeJSON.editor?.tintColor) ?? '#E9C0A2'
  return tintColor
}

/**
 * Convert NotePlan Theme style information to CSS equivalent(s)
 * Covers attributes within a theme item: size (of font), paragraphSpacingBefore, paragraphSpacing, lineSpacing, font, strikethroughStyle, underlineStyle, underlineColor.
 * @author @jgclark
 * @param {Object} style object from JSON theme
 * @param {boolean} includeFontDetails? (default: false)
 * @returns {Array} CSS elements
 */
function convertStyleObjectBlock(styleObject: any, includeFontDetails: boolean = true): Array<string> {
  let cssStyleLinesOutput: Array<string> = []
  if (styleObject?.size) {
    cssStyleLinesOutput.push(`font-size: ${themeFontSizeToRem(Number(styleObject.size))}`)
  }
  if (includeFontDetails) {
    if (styleObject?.font) {
      cssStyleLinesOutput = cssStyleLinesOutput.concat(fontPropertiesFromNP(styleObject?.font))
    }
    cssStyleLinesOutput = cssStyleLinesOutput.concat(fontTypePropertiesFromNP(styleObject?.type))
  }
  if (styleObject?.paragraphSpacingBefore) {
    cssStyleLinesOutput.push(`margin-top: ${pxToRem(styleObject?.paragraphSpacingBefore, baseFontSize)}`)
  }
  if (styleObject?.paragraphSpacing) {
    cssStyleLinesOutput.push(`margin-bottom: ${pxToRem(styleObject?.paragraphSpacing, baseFontSize)}`)
  }
  if (styleObject?.lineSpacing) {
    const lineSpacingRem = (Number(styleObject?.lineSpacing) * 1.5).toPrecision(3) // this fudge factor seems to be required
    cssStyleLinesOutput.push(`line-height: ${String(lineSpacingRem)}rem`)
  }
  if (styleObject?.strikethroughStyle) {
    const themeStyleNumber = Number(styleObject?.strikethroughStyle)
    /**
     * Values from 1-8 increase the thickness.
     * The next bit values that have an effect are: 1...
     * + 8: double (= 9)
     * + 256: patternDot (= 257)
     * + 512: patternDash (= 513)
     * + 1024: patternDashDotDot (= 1025)
     * + 8192: over line (= 8193)
     * +32768: by Word (= 32769)
     */
    if (themeStyleNumber > 0 && themeStyleNumber <= 8) {
      cssStyleLinesOutput.push('text-decoration: line-through')
      cssStyleLinesOutput.push(`text-decoration-style: solid`)
      cssStyleLinesOutput.push(`text-decoration-thickness: ${String(themeStyleNumber)}px`)
    }
    if (themeStyleNumber > 8 && themeStyleNumber <= 16) {
      cssStyleLinesOutput.push('text-decoration: line-through')
      cssStyleLinesOutput.push(`text-decoration-style: double`)
      cssStyleLinesOutput.push(`text-decoration-thickness: ${String(themeStyleNumber - 8)}px`)
    }
    if (themeStyleNumber > 256 && themeStyleNumber <= 264) {
      cssStyleLinesOutput.push('text-decoration: line-through')
      cssStyleLinesOutput.push(`text-decoration-style: dotted`)
      cssStyleLinesOutput.push(`text-decoration-thickness: ${String(themeStyleNumber - 256)}px`)
    }
    if (themeStyleNumber > 512 && themeStyleNumber <= 520) {
      cssStyleLinesOutput.push('text-decoration: line-through')
      cssStyleLinesOutput.push(`text-decoration-style: dashed`)
      cssStyleLinesOutput.push(`text-decoration-thickness: ${String(themeStyleNumber - 512)}px`)
    }
    if (themeStyleNumber > 8192 && themeStyleNumber <= 8200) {
      cssStyleLinesOutput.push(`text-decoration-style: overline`)
      cssStyleLinesOutput.push(`text-decoration-thickness: ${String(themeStyleNumber - 8192)}px`)
    }
    // cssStyleLinesOutput.push(textDecorationFromNP('strikethroughStyle', Number(styleObject?.strikethroughStyle)))
  }
  if (styleObject?.strikethroughColor) {
    cssStyleLinesOutput.push(`text-decoration-color: ${RGBColourConvert(styleObject.strikethroughColor ?? 'var(--fg-main-color)')}`)
  }
  if (styleObject?.underlineStyle) {
    const themeStyleNumber = Number(styleObject?.underlineStyle)
    /**
     * Values from 1-8 increase the thickness.
     * The next bit values that have an effect are: 1...
     * + 8: double (= 9)
     * + 256: patternDot (= 257)
     * + 512: patternDash (= 513)
     * + 1024: patternDashDotDot (= 1025)
     * + 8192: over line (= 8193)
     * +32768: by Word (= 32769)
     */
    if (themeStyleNumber > 0 && themeStyleNumber <= 8) {
      cssStyleLinesOutput.push('text-decoration: underline')
      cssStyleLinesOutput.push(`text-decoration-style: solid`)
      cssStyleLinesOutput.push(`text-decoration-thickness: ${String(themeStyleNumber)}px`)
    }
    if (themeStyleNumber > 8 && themeStyleNumber <= 16) {
      cssStyleLinesOutput.push('text-decoration: underline')
      cssStyleLinesOutput.push(`text-decoration-style: double`)
      cssStyleLinesOutput.push(`text-decoration-thickness: ${String(themeStyleNumber - 8)}px`)
    }
    if (themeStyleNumber > 256 && themeStyleNumber <= 264) {
      cssStyleLinesOutput.push('text-decoration: underline')
      cssStyleLinesOutput.push(`text-decoration-style: dotted`)
      cssStyleLinesOutput.push(`text-decoration-thickness: ${String(themeStyleNumber - 256)}px`)
    }
    if (themeStyleNumber > 512 && themeStyleNumber <= 520) {
      cssStyleLinesOutput.push('text-decoration: underline')
      cssStyleLinesOutput.push(`text-decoration-style: dashed`)
      cssStyleLinesOutput.push(`text-decoration-thickness: ${String(themeStyleNumber - 512)}px`)
    }
    if (themeStyleNumber > 8192 && themeStyleNumber <= 8200) {
      cssStyleLinesOutput.push(`text-decoration-style: overline`)
      cssStyleLinesOutput.push(`text-decoration-thickness: ${String(themeStyleNumber - 8192)}px`)
    }
  }
  if (cssStyleLinesOutput.includes('text-decoration: underline')) {
    // NP leaves about twice the browser's default gap between text and underline
    cssStyleLinesOutput.push('text-underline-offset: 0.2em')
  }
  if (styleObject?.underlineColor) {
    cssStyleLinesOutput.push(`text-decoration-color: ${RGBColourConvert(styleObject.underlineColor ?? 'var(--fg-main-color)')}`)
  }
  return cssStyleLinesOutput
}

/**
 * Return the style without its 'font', if the user's Editor font preference overrides the theme's fonts (see editor.shouldOverwriteFont). NP does this for body and title1-3.
 * @param {Object} styleObject from JSON theme
 * @returns {Object}
 */
function withoutOverriddenFont(styleObject: Object): Object {
  if (!userFontOverridesTheme) return styleObject
  const { font: _font, ...rest } = styleObject
  return rest
}

/**
 * Convert a theme style's 'type' ('italic', 'bold' or 'bolditalic') to CSS.
 * NP applies it to the user's Editor font preference, so it is ignored when the theme sets its own fonts (editor.shouldOverwriteFont false).
 * Other 'type' values (e.g. 'link', 'noteLink') are not about fonts, and give nothing.
 * @param {?string} typeIn from a theme style
 * @returns {Array<string>} CSS properties
 */
function fontTypePropertiesFromNP(typeIn: ?string): Array<string> {
  if (!userFontOverridesTheme) return []
  switch (String(typeIn ?? '').toLowerCase()) {
    case 'italic':
      return ['font-style: italic']
    case 'bold':
      return ['font-weight: 700']
    case 'bolditalic':
      return ['font-weight: 700', 'font-style: italic']
    default:
      return []
  }
}

/**
 * Convert NP strikethrough/underline styling to CSS setting (or empty string if none)
 * Full details at https://help.noteplan.co/article/48-strikethrough-underline-styles
 * @author @jgclark
 * @param {string} selector to use from NP
 * @param {number} value to use from NP
 * @returns {string} CSS setting to return
 */
export function textDecorationFromNP(selector: string, value: number): string {
  // logDebug('textDecorationFromNP', `starting for ${selector} / ${value}`)
  if (selector === 'underlineStyle') {
    switch (value) {
      case 1: {
        return 'text-decoration: underline'
      }
      case 9: {
        // double
        return 'text-decoration: underline double'
      }
      case 513: {
        // dashed
        return 'text-decoration: underline dashed'
      }
      default: {
        logWarn('textDecorationFromNP', `No matching CSS found for underline style value '${value}'`)
        return ''
      }
    }
  } else if (selector === 'strikethroughStyle') {
    switch (value) {
      case 1: {
        return 'text-decoration: line-through'
      }
      case 9: {
        // double
        return 'text-decoration: line-through double'
      }
      case 513: {
        // dashed
        return 'text-decoration: line-through dashed'
      }
      default: {
        logWarn('textDecorationFromNP', `No matching CSS found for style strikethrough value '${value}'`)
        return ''
      }
    }
  } else {
    logWarn('textDecorationFromNP', `No matching CSS found for style setting "${selector}"`)
    return ''
  }
}

/**
 * Convert a font size from a theme style to rem (as a string), as NP sizes it: the theme size plus the user's fontDelta.
 * 1rem is the body font size (baseFontSize).
 * @param {number} themeFontSize in px
 * @param {number} scale (optional) to multiply the result by, to tweak how it looks next to NP's rendering
 * @returns {string} size including 'rem' units
 */
function themeFontSizeToRem(themeFontSize: number, scale: number = 1): string {
  return `${String((((themeFontSize + fontDelta) / baseFontSize) * scale).toPrecision(3))}rem`
}

/**
 * Convert a font size (in px) to rem (as a string).
 * Note: assumes baseFontSize (in px) is the basis for 1.0rem.
 * Then uses the ratio between the input size and the body size.
 * e.g. if body = 16, then H1 at 24 => 24/16 = 1.5rem
 * @param {number} thisFontSize
 * @param {number} baseFontSize
 * @returns {string} size including 'rem' units
 */
export function pxToRem(thisFontSize: number, baseFontSize: number): string {
  let rem = thisFontSize / baseFontSize
  // Note: Need to apply fudge to get it closer to actual size seen in NP Editor
  rem *= 0.95
  const output = `${String(rem.toPrecision(2))}rem`
  // logDebug('pxToRem', `${thisFontSize}px / ${baseFontSize} -> ${output}`)
  return output
}

/**
 * Convert [A]RGB (used by NP) to RGB[A] (CSS)
 * @param {string} #[A]RGB
 * @returns {string} #RGB[A]
 */
export function RGBColourConvert(RGBIn: string): string {
  try {
    // default to just passing the colour through, unless
    // we have ARGB, so need to switch things round
    let output = RGBIn
    if (RGBIn != null && RGBIn.match(/#[0-9A-Fa-f]{8}/)) {
      output = `#${RGBIn.slice(3, 9)}${RGBIn.slice(1, 3)}`
    }
    return output
  } catch (error) {
    logError('RGBColourConvert', `${error.message} for RGBIn '${RGBIn}'`)
    return '#888888' // for completeness
  }
}

/**
 * Note: in future it should be possible to do this in CSS with `color-mix(in srgb, <color-A>, <color-B>)`
 * From https://stackoverflow.com/a/66402402/3238281
 */
/**
 * Mixes two hex color strings by averaging their RGB components.
 *
 * @param {string} color1 - The first hex color string (e.g., '#ff0000').
 * @param {string} color2 - The second hex color string (e.g., '#0000ff').
 * @returns {string} The resulting hex color string after mixing (e.g., '#800080').
 */
export function mixHexColors(color1: string, color2: string): string {
  const RE_RGB6 = /^#[0-9a-fA-F]{6}$/
  if (!RE_RGB6.test(color1) || !RE_RGB6.test(color2)) throw new Error('Invalid hex color format')
  // Remove the '#' and split the hex color into RGB components
  const valuesColor1 =
    color1
      .replace('#', '')
      .match(/.{2}/g)
      ?.map((value) => parseInt(value, 16)) || []
  const valuesColor2 =
    color2
      .replace('#', '')
      .match(/.{2}/g)
      ?.map((value) => parseInt(value, 16)) || []

  // Ensure both colors have valid RGB components
  if (valuesColor1.length !== 3 || valuesColor2.length !== 3) {
    throw new Error('Invalid hex color format')
  }

  // Mix the RGB components by averaging
  const mixedValues = valuesColor1.map((value, index) =>
    Math.round((value + valuesColor2[index]) / 2)
      .toString(16)
      .padStart(2, '0'),
  )

  return `#${mixedValues.join('')}`
}

/**
 * Convert a NotePlan theme font family segment (before the '-' weight/style suffix)
 * to the string used in CSS `font-family`. Splits PascalCase / TitleCase into words
 * (e.g. AvenirNext → Avenir Next) without inserting a space before every capital letter.
 * IBM Plex theme ids (e.g. IBMPlexSans) map to spaced CSS names (e.g. IBM Plex Sans).
 * IBMPlexSansCond maps to IBM Plex Sans Condensed (regex alone yields IBM Plex Sans Cond).
 * @author @jgclark
 * @param {string} namePartNoSpaces
 * @returns {string}
 */
function notePlanFamilySegmentToCssFontFamily(namePartNoSpaces: string): string {
  if (namePartNoSpaces === 'IBMPlexSansCond') {
    return 'IBM Plex Sans Condensed'
  }
  return namePartNoSpaces
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .trim()
}

/**
 * Translate from the font name, as used in the NP Theme file,
 * to the form CSS is expecting.
 * If no translation is defined, try to use the user's own default font.
 * If that fails, use fallback font 'sans'.
 * Further info at https://help.noteplan.co/article/44-customize-themes#fonts
 * @author @jgclark
 * @param {string} fontNameNP
 * @returns {Array<string>} resulting CSS font properties
 */
export function fontPropertiesFromNP(fontNameNP: string): Array<string> {
  // logDebug('fontPropertiesFromNP', `for '${fontNameNP}'`)
  const outputArr = []

  // Deal with special case of Apple's System font
  // See https://www.webkit.org/blog/3709/using-the-system-font-in-web-content/ for more info
  // ('System' is how the user's Editor font preference names it)
  if (fontNameNP.startsWith('.AppleSystemUIFont') || fontNameNP === '-apple-system' || fontNameNP === 'System') {
    outputArr.push(`font-family: -apple-system, system-ui, sans-serif`) // unquoted, as quoted names are treated as font names, not the system-font keyword
    outputArr.push(`line-height: 1.2rem`)
    if (fontNameNP.includes('Bold')) {
      outputArr.push(`font-weight: 700`)
    } else {
      outputArr.push(`font-weight: 400`)
    }
    // logDebug('fontPropertiesFromNP', `special: ${fontNameNP} ->  ${outputArr.toString()}`)
    return outputArr
  }

  // Then test to see if this is one of the other specials
  const specialFontList: Map<string, Array<string>> = new Map()
  // lookup list of special cases
  specialFontList.set('System', ['sans', 'regular', 'normal'])
  specialFontList.set('', ['sans', 'regular', 'normal'])
  specialFontList.set('noteplanstate', ['noteplanstate', 'regular', 'normal'])
  const specials = specialFontList.get(fontNameNP) // or undefined if none match
  if (specials !== undefined) {
    outputArr.push(`font-family: "${specials[0]}"`)
    outputArr.push(`font-weight: "${specials[1]}"`)
    outputArr.push(`font-style: "${specials[2]}"`)
    // logDebug('fontPropertiesFromNP', `specials: ${fontNameNP} ->  ${outputArr.toString()}`)
    return outputArr
  }

  // Not a special. Split on '-' for weight/style, then map family segment to CSS wording.
  let translatedFamily: string
  let translatedWeight: string = '400'
  let translatedStyle: string = 'normal'
  const splitParts = fontNameNP.split('-')
  const namePartNoSpaces = splitParts[0]
  const modifierLC = splitParts.length > 0 ? splitParts[1]?.toLowerCase() : ''
  translatedFamily = notePlanFamilySegmentToCssFontFamily(namePartNoSpaces)
  // logDebug('fontPropertiesFromNP', `family -> ${translatedFamily}`)

  // Using the numeric font-weight system
  // With info from https://developer.mozilla.org/en-US/docs/Web/CSS/font-weight#common_weight_name_mapping
  switch (modifierLC) {
    case 'thin': {
      translatedWeight = '100'
      break
    }
    case 'light': {
      translatedWeight = '300'
      break
    }
    // No standard here; going for most popular non-bold weight: 400
    case 'book': {
      translatedWeight = '400'
      break
    }
    // No standard here; some are 375, others 450; use 400 as closest widely-supported weight
    case 'text': {
      translatedWeight = '400'
      break
    }
    case 'medium': {
      translatedWeight = '400'
      break
    }
    case 'demi-bold': {
      translatedWeight = '600'
      break
    }
    case 'demibold': {
      translatedWeight = '600'
      break
    }
    case 'semi-bold': {
      translatedWeight = '600'
      break
    }
    case 'semibold': {
      translatedWeight = '600'
      break
    }
    case 'smbld': {
      // as in IBM Plex fonts
      translatedWeight = '600'
      break
    }
    case 'semibolditalic': {
      translatedWeight = '600'
      translatedStyle = 'italic'
      break
    }
    case 'bold': {
      translatedWeight = '700'
      break
    }
    case 'heavy': {
      translatedWeight = '900'
      break
    }
    case 'black': {
      translatedWeight = '900'
      break
    }
    case 'italic': {
      translatedStyle = 'italic'
      break
    }
    case 'bolditalic': {
      translatedWeight = '700'
      translatedStyle = 'italic'
      break
    }
    case 'slant': {
      translatedStyle = 'italic'
      break
    }
    default: {
      // including '', 'normal' and 'regular'
      translatedWeight = '400'
      translatedStyle = 'normal'
      break
    }
  }
  // logDebug('translateFontNameNPToCSS', `  - ${translatedStyle} / ${translatedWeight}`)

  // Finally if we're still working on default 'Sans', then
  // at least try to use the user's default font setting.
  if (translatedFamily === 'Sans') {
    logDebug('fontPropertiesFromNP', `For '${fontNameNP}' trying user's default font setting`)
    const userFont: string = String(DataStore.preference('fontFamily')) ?? ''
    logDebug('fontPropertiesFromNP', `- userFont = '${userFont}'`)
    translatedFamily = userFont
  }

  outputArr.push(cssFontFamilyStack(translatedFamily, fontNameNP))
  outputArr.push(`font-weight: ${translatedWeight}`)
  outputArr.push(`font-style: ${translatedStyle}`)
  // logDebug('translateFontNameNPToCSS', `${fontNameNP} ->  ${outputArr.toString()}`)
  return outputArr
}

/**
 * CSS font-family stack: humanized name, original PostScript name, generic fallback.
 * @param {string} translatedFamily
 * @param {string} originalName
 * @returns {string}
 */
function cssFontFamilyStack(translatedFamily: string, originalName: string): string {
  const families = [`"${translatedFamily}"`]
  if (originalName && originalName !== translatedFamily) {
    families.push(`"${originalName}"`)
  }
  families.push('sans-serif')
  return `font-family: ${families.join(', ')}`
}

/**
 * Make the CSS for fenced code blocks, whose HTML comes from codeBlockToHtml().
 * As NP does, use the theme's 'code-fence' style. Its 'theme' is the name of a highlight.js theme, which sets the colours, including the background.
 * If that isn't set, or isn't one that NP ships, use NP's default for light or dark themes.
 * See https://help.noteplan.co/article/44-customize-themes and https://help.noteplan.co/article/85-code-fencing-themes
 * Note: must be called after the base font size has been worked out in generateCSSFromTheme().
 * @param {Object} styles - the NP theme's 'styles'
 * @param {string} themeMode - 'light' or 'dark'
 * @returns {Array<string>} CSS rules
 */
export function makeCodeFenceCSS(styles: Object, themeMode: string): Array<string> {
  const fenceStyle = styles['code-fence'] ?? {}
  const bodyStyle = fenceStyle.body ?? {}
  const languageStyle = fenceStyle['language-specifier'] ?? {}
  const defaultThemeName = themeMode === 'dark' ? 'atom-one-dark' : 'xcode'
  const wantedThemeName = fenceStyle.theme ?? defaultThemeName
  const isKnownTheme = Object.keys(CODE_FENCE_THEMES).includes(wantedThemeName)
  if (!isKnownTheme) logWarn('makeCodeFenceCSS', `Code fence theme '${wantedThemeName}' isn't one that NotePlan ships, so will use '${defaultThemeName}'`)
  const codeTheme = CODE_FENCE_THEMES[isKnownTheme ? wantedThemeName : defaultThemeName]

  const font = bodyStyle.font ?? styles.code?.font ?? 'Menlo-Regular'
  const size = Number(bodyStyle.size ?? styles.code?.size ?? styles.body?.size ?? 14)
  const cornerRadius = Number(fenceStyle['corner-radius'] ?? 5)
  const box = [
    `color: ${bodyStyle.color ? RGBColourConvert(bodyStyle.color) : codeTheme.color}`,
    `background-color: ${bodyStyle.backgroundColor ? RGBColourConvert(bodyStyle.backgroundColor) : codeTheme.background}`,
    `border-radius: ${String(isNaN(cornerRadius) ? 5 : cornerRadius)}px`,
    'margin-block: 0.5rem',
    'padding: 0.5rem 0.65rem',
    // Relative to the code's own font size, as the inherited body line height is too loose for it. The theme's lineSpacing (next) overrides this.
    'line-height: 1.2',
    // Paragraph spacing is left out, as in NP each line of code is a paragraph
    ...convertStyleObjectBlock({ font, lineSpacing: bodyStyle.lineSpacing }),
    // Size is reduced by 10%, as for inline code
    `font-size: ${themeFontSizeToRem(isNaN(size) ? 14 : size, 0.9)}`,
  ]
  const language = [
    `color: ${languageStyle.color ? RGBColourConvert(languageStyle.color) : 'inherit'}`,
    ...convertStyleObjectBlock({ font: languageStyle.font ?? font }),
    `font-size: ${themeFontSizeToRem(Number(languageStyle.size) || size || 14, 0.9)}`,
    'margin-bottom: 0.25rem',
  ]
  if (!languageStyle.color) language.push('opacity: 0.6')

  return [
    makeCSSSelector('.code-fence', box),
    makeCSSSelector('.code-fence .code-fence-language', language),
    // Long lines wrap, as in NP
    makeCSSSelector('.code-fence pre', ['font: inherit', 'margin: 0', 'overflow-wrap: anywhere', 'tab-size: 4', 'white-space: pre-wrap']),
    // Undo the inline code style
    makeCSSSelector('.code-fence pre code', ['background: none', 'border-radius: 0', 'color: inherit', 'font: inherit', 'margin: 0', 'padding: 0']),
    `\t${codeTheme.rules}`,
  ]
}

/**
 * Make a CSS selector from an array of parameters
 * @param {string} selector
 * @param {Array<string>} settingsArray
 * @returns {string} CSS selector with its various parameters
 */
function makeCSSSelector(selector: string, settingsArray: Array<string>): string {
  const outputArray = []
  outputArray.push(`\t${selector} {`)
  outputArray.push(`\t\t${settingsArray.join(';\n\t\t')}`)
  outputArray.push(`\t}`)
  return outputArray.join('\n')
}
