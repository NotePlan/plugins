# What's Changed in 🖥️ Previews plugin?
See [website README for more details](https://github.com/NotePlan/plugins/tree/main/np.Preview), and how to configure it.

## [0.7.1] - 2026-12-27
- links that open outside NotePlan now have a globe icon before their title, as in Dashboard. Links to NotePlan itself, links within the note, and linked images don't. dev: the icon's HTML is now shared as `EXTERNAL_LINK_ICON_HTML` in `helpers/stringTransforms.js`, and its colour comes from `generateCSSFromTheme()`.

## [0.7.0] - 2026-12-27
### New
- The frontmatter box can now be opened and hidden. It starts hidden, showing just '> PROPERTIES'.
### Improved
- Size/Position of Print button
- Lots of improvements to the Markdown rendering, including more things picked up from your currently-active theme:
  - quotes (`> ...` lines) now have a bar to their left if the theme has one, as in the Editor, rather than only being indented. dev: The bar colour, indent, and the quote text's colour, size, font and spacing come from the theme's `quote-mark` and `quote-content` styles. The `blockquote` rule now comes from `generateCSSFromTheme()`, so it is shared with Dashboard and other HTML windows.
  - standalone links. dev: now use the theme's `link` colour if it sets one, otherwise its tint colour, rather than the browser's default blue, and are no longer underlined, as in the Editor, unless the theme's `URL-link` style sets `underlineStyle`. The `.externalLink` rule now comes from `generateCSSFromTheme()`, so it is shared with Dashboard and other HTML windows.
  - calendar event links now show as in the Editor: a calendar icon, then the event's title in a box, with a dot in the calendar's colour.
  - code blocks (between ` ``` ` lines) are now shown in a box with syntax highlighting, as in the Editor, rather than as inline code. dev: The colours, font, size and corner radius come from the theme's `code-fence` style, including its `theme` setting (see [the list of code themes](https://help.noteplan.co/article/85-code-fencing-themes)). Code is only highlighted if a language is given after the opening ` ``` `. New `helpers/codeFences.js`, which uses the highlight.js library, as NotePlan does.
### Fixed
- code blocks inside list items are now shown as code blocks, and `#` and `@` words in code are no longer shown as tags and mentions.
- a line of text straight after a list is no longer indented as part of the last list item.
- a list, task, heading, table or code block straight after a quote is no longer shown as part of the quote. (This now follows CommonMark standard.)

## [0.6.1] - 2026-12-22
- improved typography for punctuation (curly quotes, en- and em-dashes). Code, Mermaid diagrams, MathJax, URLs and frontmatter fields are left as they are. dev: uses the new `smartTypography` option in `renderMarkdownContentToHTML()`.

## [0.6.0] - 2026-10-10
- tasks and checklists use the theme colours for open, done, cancelled, and scheduled, with a Font Awesome icon for each state instead of a checkbox.
- scheduled items use a clock at about 4 o'clock; open task text uses the main foreground colour.
- task and checklist rows sit flush left; wrapped lines line up with the text, not the icon.
- a scheduled checklist uses a square clock; a scheduled task keeps the round one.
- priority markers (`!`, `!!`, `!!!`, and `>>`) use the theme priority foreground and background.
- frontmatter fields render as a borderless table so values line up; key names are mid-grey at weight 600.
- fix: a `---` line after the frontmatter renders as a horizontal rule, not a setext heading. (Addresses issue #629.)

## [0.5.0] - 2026-08-04
- plugin icon: sky-blue eye (`fa-eye`)
- tables: 1px solid grey borders; left- and top-aligned cells; bold thead and tfoot only (not tbody)
- fix: do not show the title twice when frontmatter `title:` matches the first body H1
- Preview can be called for a specified note (filename, title, relative date, or calendar identifier) via x-callback / other plugins; Command Bar still previews the open Editor note
- Mermaid theme auto-selects light/dark from the NotePlan theme unless overridden as arg1

## [0.4.6] - 2026-08-04
- Mermaid loads latest 11.x from CDN when online; falls back to shipped offline UMD snapshot (11.16.1)

## [0.4.5] - 2025-03-14
- upgraded to use Mermaid v11.x

## [0.4.4] - 2025-02-20, @Whit
- added embed images to preview, fixed some bugs

## [0.4.3] - 2023-11-10
- stops the Preview window stealing focus in live preview mode

## [0.4.2] - 2023-08-21
- fixed regression stopping Mermaid charts rendering.

## [0.4.1] - 2023-08-12
- added styling for tags, mentions, highlights, underlining to match the current theme
- removed the brackets round `[[notelink]]`s, and underlined instead, to indicate it's some sort of wikilink
- removed sync block markers

## [0.4.0] - 2023-07-10
- new command **/start live preview** that adds a trigger to the note (if it doesn't already exist) to enable near-live update to the note preview, and then opens the preview window
- fix to preview display of title and frontmatter for some notes
- make all open task and checklist types (according to user's Markdown settings) now render as open tasks (using basic GFM rendering)

## [0.3.1] - 2023-06-29
- clarify instructions around Printing the preview, including disabling it on iOS, where it doesn't work.
- preview output now hides sync line markers
- added a hack to avoid displaying hashtags at the start of lines as headings [problem is in the third party library]

## [0.3.0] - 2023-06-26
- Added automatic setting of Mermaid charts to use their 'default' or 'dark' theme according to type of current NotePlan theme. See README for how to override this.
- Will use latest Mermaid library -- now loads from internet to make sure its on the most recent version. But this means offline preview is likely to fail.
- Adds a trigger capability, so the preview can be automatically refreshed when the note is updated. The trigger line is `triggers: onEditorWillSave => np.Preview.updatePreview`.
- Added a 'Print me' button at top right of the preview, which opens the preview in your default browser, to allow you to then print it. (I currently can't make this all happen in a single step.)

## [0.2.0] - 2023-05-19
- First release for private testing. **/preview note** command previews standard Markdown, plus strikethrough text, basic tables, Mermaid diagrams and MathJax fragments or lines.

## [0.1.0] - 2022-09-24
- Initial work to test supporting Mermaid charts and MathJax display.
