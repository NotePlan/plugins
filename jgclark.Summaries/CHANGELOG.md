# What's Changed in ⏱ Habits and Summaries plugin?
(And see the full [README](https://github.com/NotePlan/plugins/tree/main/jgclark.Summaries).)

## [1.3.1] - 2026-12-28
- new: `progressUpdate(...)` can now return its text to a template, rather than write it to a note, by adding the param `progressDestination: 'return'`. This means it can be used in a template shown in the Dashboard's Notes section. Existing templates work as before. (Thanks to @dwertheimer for the suggestion.)
  - It always returns text, so if an image is chosen in 'How to render summaries?', it uses "Text with bar charts" instead.
  - If `progressHeading` is empty, the heading and its 'Refresh' link are left out.
  - dev: this doesn't show the progress dialog, through a new `showProgress` param on `gatherOccurrencesAsync()`.

## [1.3.0] - 2026-12-15
- new: **/progress update** can now write a chart image instead of its text output, with a small sparkline chart or bar graph for each item, plus its counts/totals/averages. (To make it, a small window briefly opens and closes. If the image can't be made, the text output is used.)
  - New 'How to render summaries?' setting to select the type of output: "Image (with 'sparkline' graphs)" (the default), "Image (with bar charts)", "Text with bar charts" (the previous output) or "Text with no charts". In templates and callbacks, the `progressRenderMode` param sets it; the older `showSparklines: false` still gives text with no charts.
  - In the image, numeric items are drawn as smoothed line sparklines with a small dot on each day that has a value, or as bar charts, with a gradient fill.
  - Yes/No items are shown as a row of day cells (as in the Yes/No Habits section of Habit & Summary Charts), with the % of days done.
  - New 'Chart image theme' setting: draw the image in your 'current mode' theme (the default), or always in the 'dark mode' or 'light mode' theme you've chosen in NotePlan's Themes preferences. The image has that theme's background colour, and uses its tint colour for Yes/No cells and its body font.
  - New 'Chart image width' setting (default 600px): the width the image aims for. Text keeps its natural size, and the charts take the rest of the width, up to 1rem per day and 20rem in all.
- fix: **/progress update** ignored the 'Heading level' setting when a section was refreshed, because the level passed in when the section was first made was saved in its Refresh link. Refresh links no longer include it, so the heading level comes from the callback's JSON if it gives `headingLevel`, otherwise from the setting. (An existing Refresh link still has the old level the first time it's used; after that it follows the setting.)
- fix: a mention with an empty or invalid value, e.g. `@distance()`, was counted as a value of 1 in graphs and statistics. It's now treated as no data for that day.

## [1.2.2] - 2026-12-14
- fix: the 'Non-zero Y-axis tags' setting was ignored in Habit & Summary Charts when any day in the period had no value for that tag. The Y-axis now always uses the given `min` and `max`.
- The 'Non-zero Y-axis tags' setting now tolerates smart quotes and numbers given as strings, and logs a warning if its JSON is invalid, rather than silently ignoring it.
- Clarified that the 'Chart height' setting applies to each numeric-tag chart in the '/chart progress summary' window.
- dev: removed the old disabled 'Yes/No chart height' setting and its commented-out code.
- dev: more logging when the Habit & Summary Charts window is hidden and shown again, to show when it refreshes itself.

## [1.2.1] - 2026-10-07
- fix: Habit & Summary Charts x-axis labels (and yes/no heatmap titles) were one day early in timezones west of UTC. (Thanks for tip-off @IAmTheTuna)

## [1.2.0] - 2026-09-25
- On NotePlan 3.21.3+, long note scans (`/chart progress summary`, `/progress update`, `/period stats`, `/today progress`, heatmaps, and weekly stats) run on a background thread so the app stays responsive. A progress dialog updates while notes are scanned.
- Numeric output is now internationalized and shown to at most 4 significant figures. E.g. "1234.567" is now shown as "1,234" (UK/US) or "1.234" (DE), and "23.456" as "23.5" (UK/US) or "23,5" (DE).
- The Plugin name is now **Habits & Summaries** (and the stopwatch emoji is replaced by the chart icon).
- The Habit & Summary Charts window now reloads when it is shown again after being hidden (with NP v3.21+). dev: uses onWillAppear trigger.

## [1.1.0] - 2026-08-07
After a very long period in beta, I'm now releasing new command **Chart Summary Stats**.  This shows your configured items as lovely **Habit & Summary Charts**: bar charts, heatmaps and summary statistics in a window (also available from the NotePlan sidebar). It was first prototyped by @grdn and then re-impemented here.

It uses the same tag lists and the same "What time period should the Progress update cover?" setting as earlier command '/progress summary'. The period selector is shown at the top of the window; changing it updates that setting so Reload keeps your choice. There is also a "Custom range…" option at the top of the period list for an ad-hoc from/to date range.

Other Changes:
- Re-ordered settings
- Renamed older commands **/period stats** (/periodStats) and **/progress update** (was: /appendProgressUpdate).
- **Time durations** of `H:MM` are now supported, as well as decimal numbers. This is useful for tracking sleep: e.g. `@sleep(7:42)` as well as `@sleep(7.7)`.

<!--
## [1.1.0.b12] - 2026-07-25
- fix: changing the Period dropdown in Habit & Summary Charts now saves that choice to the "What time period should the Progress update cover?" setting, so Reload keeps the selected period.

## [1.1.0.b11] - 2026-03-20
- add a new period selector option "Custom range ..." at the top of the "Habit & Summary Charts" window.

## [1.1.0.b10] - 2026-03-18
- change charts display to use the existing "What time period should the Progress update cover?" setting, and to show it at the top of the display.
- add "quarter to date" and "last 3 months" options to the available ones for the "What time period should the Progress update cover?" setting
- further layout tweaks to suit longer data periods
- switch to using window and sidebar title "Habit & Summary Charts"

## [1.1.0.b9] - 2026-03-07
- add demo mode for JGC, controlled by hidden 'useDemoData' boolean setting, and when true _picking up from `demoData.json` file in the same folder as `settings.json`_.
- dev: shared the AnyChart heatmap HTML/JS pattern with the Reviews plugin for its weekly Area/Project progress heatmaps.

## [1.1.0.b8] - 2026-03-07
- fix: totals for time-based tags
- dev: hidden setting **useDemoData** for chart summary. When true, chart data is read from `demoData.json` (serialised occurrences) instead of live `gatherOccurrences`. When useDemoData is false and Log Level is DEBUG, running the chart summary writes the current live data to `demoData.json` for later use as demo data.

## [1.1.0.b7] - 2026-03-06 (unreleased)
- the TOTALS section now slides under AVERAGES when window isn't wide enough
- heatmap grid now adjusts width responsively.

## [1.1.0.b6] - 2026-02-13 (unreleased)
- change: **/period stats** now excludes future dates when the chosen period (week/month/quarter/year) extends beyond today.
- dev: refactored `chartStats.js` to use the same data-gathering path as Period Stats and Progress Update (`gatherOccurrences` + `gatherOccurrencesHelpers` + `TMOccurrences`).
- dev: refactored `chartStatsScript.js` to move stats generation code into `chartStats.js`, to improve testability and maintainability
- dev: fix showHTMLV2() to always write out to savedFilename if set, even if window fails to open
- fix: @mention totals and averages – normalise mention matching so config entries with or without leading `@` or `#` both match note text (e.g. `sleep` and `@sleep`).

## [1.1.0.b5] - 2026-02-12 (unreleased)
- suppress display of 'total' or 'average' stats and 'average line' on items that aren't listed in the total or average settings.
- add display of a 'days:' stat for the items which are defined as 'count'
- fix calculations to count items without a numeric value as `1`
- fix calculations to total items of type `#hashtag/4`
- tweak display spacing

## [1.1.0.b4] - 2026-02-04 (private beta)
- removed setting "Yes/No chart height (px)" as it wasn't being used
- used user's locale rather than 'en-US' in formatting chart labels
- disabled the many checkboxes at the top of the window
- also show the averages and totals (where relevant) in the header of the bar charts
- weekly average bars now always go Monday-Sunday
- where a week has no data, prevent the weekly average bar from showing
- revert grid and background colours in charts to what prototype had
- update tooltips to show localised short date, including day name (e.g. "Sun, 8 Feb 2026")
- further style tweaks

## [1.1.0.b3] - 2026-02-03 (private beta)
- **Chart Summary Stats**: new setting **Chart average line** with options: no average, 7-day moving average, or average of each successive weekly period.
- fix to grid and text colors in charts
- fix (I hope) to window floating off on refresh. Can now add back the Reload button.

## [1.1.0.b2] - 2026-02-03 (unreleased)
- Added back missing settings for **/Heatmap...** commands
- Fixed Heatmaps not showing dates in tooltips
- The existing functions now support durations in `H:MM` format not just decimal (e.g. `@sleep(7:42)` as well as `@sleep(7.7)`).

## [1.1.0.b1] - 2026-02-02 (private beta)
- Added **/Chart Summary Stats** command. This shows your **progress update** as beautifully-presented charts and statistics in a window. (It was prototyped by @grdn and then integrated, updated and made maintainable by @jgclark.)
- Renamed two commands:
  - **/period stats** (was /periodStats)
  - **/progress update** (was /appendProgressUpdate)

### Significant changes since @grdn's prototype
- Added to NP sidebar
- Moved all configuration from code to settings system
- Simplified specifying colors for charts, and added Tailwind color support
- Removed 'timeline' option
- Now styled by the helper-provided Theme translation, and therefore removed unncessary dark/light toggle
- Chart stats now track which tags include any time-based values and display their sums and averages in HH:MM format (not decimal) in the summary and tooltips.  This can be overriden by the "Tags to display using time format" setting.
-  yes/no habits can be specified in a calendar note as either:
  - the habit as a completed task or checklist item;
  - For #hashtag or @mention: does it appear anywhere in the note?
-->

## [1.0.3] - 2026-01-30 (unreleased)
- worked around a new bug in the API for getting hashtags and mentions that meant some were being ignored, affecting the accuracy of the plugin's output.

## [1.0.2] - 2026-01-29 (unreleased)
- under-the-hood code quality improvements, hopefully fixing some subtle bugs <!-- thanks to Cursor -->

## [1.0.1] - 2025-10-11
### Dev
- Fixed formation of 'Refresh' x-callbacks for /appendProgressUpdate (only noticeable to devs)
### Fixed
- running the `progressUpdate(...)` template tag wouldn't write to anything other than the current note.

## [1.0.0] - 2025-10-08
_Rather arbitrarily promoting this to v1.0. But I think it deserves it after 4 years!_
### New
- Adds support for 'all' time period in /periodStats command, including x-callback (for @grdn)
- Allow override of settings for /periodStats command when called from x-callbacks (for @grdn).  This is achieved through a new 4th callback argument where any relevant settings can be over-ridden. (See examples in README!) Note: will work for newly-created 'Refresh' buttons, but existing progress sections may need re-generating from scratch for this to work.
### Changed
- In the progress update output, if an item is asked for both in "average" and "total", then the output will show them combined, rather than as separate lines (for @joshdoyle, closes #614).
- If you 'Refresh' an existing progress summary in an older note, it should now use the date interval when it was created, rather than the current date interval (for @vorg, closes #450). Note: will work for newly-created 'Refresh' buttons, but existing progress sections may need re-generating from scratch for this to work.
- Uses richer menu in /periodStats command (available from NP 3.18.0)
- Add note icon to periodStats output notes.
### Fixed
- stop periodStats opening its output note in a new split window when it was already open
<!--
## [1.0.0.b3] - 2025-10-07 (unreleased)
### Changed
- If you 'Refresh' an existing progress summary in an older note, it should now use the date interval when it was created, rather than the current date interval (for @vorg, closes #450)
- In the progress update output, if an item is asked for both in "average" and "total", then the output will show them combined, rather than as separate lines (for @joshdoyle, closes #614).
- Add note icon to periodStats output notes.
### Fixed
- stop periodStats opening its output note in a new split window when it was already open
### Dev
- Refactored most of progress.js

## [1.0.0.b2] - 2025-10-07 (only released to @grdn)
### New
- Allow override of settings for periodStats when called from x-callbacks (for @grdn). This is achieved through a new 4th callback argument where any relevant settings can be over-ridden by specifying as a URLEncoded JSON object. (See examples in README!)

## [1.0.0.b1] - 2025-10-01 (only released to @grdn)
### New
- Adds support for 'all' time period in /periodStats command, including x-callback (for @grdn)
### Changed
- Uses richer menu in /periodStats command (available from NP 3.18.0)
### Dev
- Fixed spurious "Skipping ill-formed mention" logs
- Refactored most of stats.js
-->
## [0.22.1] - 2024-09-13
- fix empty lines appearing in output of some `progressUpdate(...)` template calls (reported by Madscientist and Kc)

## [0.22.0] - 2024-06-04 by @aaronpoweruser
- Add new "checklist progress" option to **appendProgressUpdate** command (by @AaronG). See README for details.
<!-- - some code tidy up as well -->

## [0.21.0] - 2024-03-03
- new "Weekly Stats for Mermaid" command. See README for details.
- added a 'Refresh' button to periodStats outputs (except where the interval cannot be back-computed)
- fix to 'sparkline' output of 'Yes/No Items' (thanks to report by @thor)

## [0.20.4] - 2024-02-16
- fix to "Weekly Stats as CSV" command output

## [0.20.3] - 2024-01-30
- fixed problem when using `periodStats()` tag from a template (thanks to report by @bhan.me). Requires updating Templating plugin to v1.10.2 as well.

## [0.20.2] - 2023-12-30
- added x-callback options for /periodStats command. See documentation for details.

## [0.20.1] - 2023-11-10
- fix Refresh button not working after '/append progress update' command
- turns down logging against an API error

## [0.20.0] - 2023-10-12
### Added
- new **today progress** command that summarises tags or mentions _within today's note_. This could be useful for summarising `@calories(...)` noted from different meals, for example. This can also be invoked by an x-callback call, and through template calls. (For @seanokana)
- new **heatmap for tag** command that displays a 'heatmap' chart of a chosen tag's values for each day (e.g. all `@work(...)` values from daily notes)
- new **Habits+Summaries:update plugin settings** command, that allows settings to be changed on iOS/iPadOS.

## [0.19.4] - 2023-09-26 unreleased
### Added
- Refresh button to output of **periodStats** command, where the time period is "<period> to date"

## [0.19.3] - 2023-08-06
### Fixed
- date logic on 'weeklyStatsToCSV' command output

## [0.19.2] - 2023-07-28
### Fixed
- date logic when selecting 'other month' for stats (thanks to tip by @chrismalek)

## [0.19.1] - 2023-05-15
### Added
- new settings '#hashtags to average' and '#hashtags to total' alongside existing '#hashtags to count' setting for **periodStats** command
- new setting 'Include sparkline graphs?' that now applies separately to the 'periodStats' command
### Changed
- the 'periodStats' command will attempt not to open another copy of the output note in another split view, if that output note is already open
### Fixed
- regression in last release with /periodStats

## [0.19.0] - 2023-05-14
### Added
- new settings '#hashtags to average' and '#hashtags to total' alongside existing '#hashtags to count' setting for **appendProgressUpdate** command.
### Changed
- increased the number of significant figures shown in Progress Summary 'average' outputs (for @chrismalek, #443)
- code tidy up

## [0.18.0] - 2023-03-21
### New
- Added new '@mentions to average' and '@mentions to total' alongside existing '@mentions to count' setting for **periodStats** command. These tailor the output to focus on just the average or total, rather than all the currently-presented statistics (count, total and average). (These now match what is already possible with /insertProgressUpdate.)
### Changed
- changed name of user command **insertProgressUpdate** to **appendProgressUpdate** to better reflect how it works. (The earlier name still works, and it also doesn't require changing any existing templates or x-callback calls.)

### Fixed
- 'Exclude today?' setting being ignored
- Other fixes to date display for some periodStats

## [0.17.3] - 2023-01-19
### Fixed
- fix edge case of malformed @mentions in "insertProgressUpdate" calls

## [0.17.2] - 2023-01-03
### Fixed
- end-of-year bug in dates for "periodStats" for "last month" option.

## [0.17.1] - 2022-11-27
### Fixed
- worked around newly-discovered API bug when processing repeats like @repeats(1/7) in Summaries commands.

## [0.17.0] - 2022-11-25
### Added
- will write **periodStats** summaries to the new monthly/quarterly/yearly notes (available from NP v3.7.2) as well as the existing folder you can set in the settings.

## [0.16.1] - 2022-11-17
### Fixed
- error in template `progressUpdate(...)` when using `heading` field with new `{{OPTION}}`, and `period` field with a YYYY-MM-DD date. (Spotted by @dwertheimer)

## [0.16.0] - 2022-11-16
### Added
- Allow to be used by **x-callback calls** -- see README for details
- Greater flexibility for using **insert progress update** from templates, all of which can override what is in the various settings:
    - 'period' setting: pass a specific YYY-MM-DD date to run the summary report from (thanks to @dwertheimer)
    - 'excludeToday' setting which if true excludes today's date from the output. (thanks to @dwertheimer)
    - allow arbitrary hashtags to be used (for @dwertheimer)
    - added a Refresh 'button'
- Also greater flexibility when used as a command with following new settings:
  - 'excludeToday' setting which if true excludes today's date from the output. (thanks to @dwertheimer)
  - the way `progressHeading` can be used is noq more flexible, as you can now insert `{{PERIOD}}` anywhere in the string, which will be replaced by the actual period you've asked to summarise (for @dwertheimer)

## [0.15.1] - 2022-11-12
### Added
- Adds new '@mentions to average' and '@mentions to total' alongside existing '@mentions to count' setting. These tailor the output to focus on just the average or total, rather than all the currently-presented statistics (count, total and average). You might want to migrate some in the existing setting to the two new alternatives.
### Changed
- The niche **/weeklyStatsToCSV** command has been speeded up significantly, tweaked to write to a hidden file, and made more generic. It now has a separate 'Items to Chart' setting to list the @mentions or #hashtags to include.

## [0.15.0] - 2022-11-04
### Added
- Adds new '@mentions to average' and '@mentions to total' alongside existing '@mentions to count' setting. These tailor the output to focus on average or total, not all the currently-presented statistics. (You might want to migrate some in the existing setting to the two new alternatives.)
### Changed
- Improved display of results of average and totals in the various stats updates
### Fixed
- Fixed an issue with display order in sparklines
## [0.14.1] - 2022-10-15
## Changed
- the date in the title is now formatted according to your locale

## [0.14.0] - 2022-10-04
### Added
- new **/heatmap for complete tasks** command displays a 'heatmap' chart of how many tasks you've completed on each day (see example above). This checks in all daily, weekly and project notes over the number of weeks you specify to look back (via the 'Chart Duration (in weeks)' setting). If you don't set it, the plugin will generate a sensible period up to 12 months. Note: requires NotePlan v3.7.
### Changed
- stop sparklines appearing in  the '**/periodStats**' command for periods of more than a month.

## [0.13.1] - 2022-09-03
### Fixed
- the new '**Did/Didn't Do**' items can now include track simple **@mention**s (i.e. without something in brackets after them) as well as #hashtags.

## [0.13.0] - 2022-09-02
### Name changes
- The Summaries Plugin is renamed to **⏱ Habits and Summaries** Plugin, to better reflect what it now does.
- the /countsInPeriod command is now renamed **/periodStats**, though you can still use the original as an alias to it.
- the /insertProgressUpdate command is now aliased to **/habitTracker**, which gives more of a hint about it can be used
### Added
- Added simpler '**Did/Didn't Do**' items your can track (for example for `#closedrings`), which can get displayed in the graphs with its own pair of characters or emojis that you choose (for example '✅❌' or '✓·').
- the **/insertProgressUpdate** command, and its template equivalent, now also supports 'last7d', 'last2w', 'last4w' as options for the 'period' parameter (for @george65)
- the **/periodStats** command now includes sparklines for periods up to a month, if you request them.
### Changed
- in the /periodStats command the '@mentions to exclude' and '#hashtags to exclude' settings have now been removed, as I don't think they're useful any more, and make the code much harder to extend. If you're affected by this please get in touch -- the details at the end of the README.

## [0.12.0] - 2022-08-14
### Added
- now little 'sparkline' charts can be shown in the **/insertProgressUpdate** command. They're done using ASCII art, and are just a bit of fun really, until such a time we can have proper graphs or charts.
- they are also available in the equivalent template command, such as `<%- progressUpdate({interval: 'wtd', heading: 'Habits', showSparklines: true}) %>`.
### Changed
- the stats summary for each line is now a little smarter about what it shows.

## [0.11.1] - 2022-07-24
### Changed
- tweaked **/insertProgressUpdate** output to use ISO day-of-week numbering when run as the command (Monday = 1)
- upgraded the logging framework (thanks, @dwertheimer)

## [0.11.0] - 2022-07-02
### Changed
- moved the **/saveSearchResults** and **/saveSearchResultsInPeriod** commands to a separate **SearchHelpers** plugin.
## [0.10.0] - 2022-06-26
### Changed
- the **/countsInPeriod** command now offers to write to the new weekly notes (available from in v3.6) if the selected period is 'this week'
- the **/insertProgressUpdate** command now can write to the 'current' note, or today's 'daily' or 'weekly' note. This is controlled by the new setting 'Where to write the progress update?'
- started to use the auto-update mechanism for plugins (I think!)

## [0.9.0] - 2022-06-22
### Changed
- now that NP doesn't force all #hashtags and @mentions to be lower-case, the searching now by default doesn't match case ("case insensitive"). The new setting 'Match case when searching?' allows you to change this if you wish.
- search terms are now matched on whole words, not parts of words
- **/insertProgressUpdate** command now calculates the week according to the user's 'Start of Week' setting (in NotePlan preferences)
- the titles of week-based summary notes has been changed from e.g. 'W25 2022' to '2022-W25' to match NotePlan's new weekly notes' filenames (coming in v3.6).
- now ignores matches in paths of [markdown links](path), as well as in file:/... and https://... URLs.

## [0.8.0] - 2022-06-09
### Added
- ability to use these commands from x-callback-url calls. For example, calling the following (e.g. from the  Shortcuts app, or even within NP itself) will do the equivalent of running the command `/saveSearchResults` and supplying with input 'search,terms': `noteplan://x-callback-url/runPlugin?pluginID=jgclark.Summaries&command=saveSearchResults&arg0=search,terms`
- now allows the include & exclude fields for mention and hashtag counts to both be empty (thanks to the suggestion by @atlgc)

### Fixed
- fix for negative numbers in @mention trackers breaking the summary statistics (thanks for the report by @atlgc)

## [0.7.1..0.7.0] - 2022-04-26
### Added
- added 'Prefix for search results' setting to configure what marker to put before search results, not just `- ` (though that remains the default).
### Changed
- code clean up
- now only uses the built-in configuration system, which has been provided since v3.4 through the Plugins preference pane

## [0.6.1..0.6.0] - 2022-03-14
### Changed
- switched to newer logging framework
- uses the new Configuration interface available from NotePlan v3.4. There is an automatic one-off migration of settings from your _configuration note.
- use newer style of dialog boxes (available from NotePlan v3.3.1)

### Fixed
- fix to /weeklyStats when run over a year boundary

## [0.5.0] - 2022-01-18
### Added
- added hashtags to the **/insertProgressUpdate** command (requested by @dwertheimer)
- the list of hashtags and mentions to include in Progress Updates are now specified separately, using the `progressHashtags` and `progressMentions` settings.
- and the ability for `{{insertProgressUpdate(...)}}` to take a second `heading` parameter to let you use this multiple times in the same template (requested by @dwertheimer)
- under-the-hood changes to get ready for ConfigV2

### Changed
- renamed /occurrencesInPeriod as **/saveSearchResultsInPeriod**.
- search terms are now not highlighted if the match is in a `http[s]://...` URL or `file:...` filepath

## [0.4.0] - 2022-01-14
### Added
- added **/insertProgressUpdate** command. This writes out a summary of mentions of interest so far this week or month, showing the count/sum/average so far in that time period, to the current note. This is particularly designed to be used from a daily template by `{{insertProgressUpdate()}}`. See [README](https://github.com/NotePlan/plugins/tree/main/jgclark.Summaries/) for more details.

## [0.3.0] - 2022-01-01
### Added
- added **/weeklyStats** command. This very niche command writes out a summary of stats for each hashtag and mention of interest, summed/averaged per week, to the note 'Summaries/weekly_stats'. This is designed for plotting using the third-party gnuplot tool.

### Changed
- worked around a bug in NotePlan API that mis-reports heirarchical @mentions and #hashtags (e.g. @read/book/four)
- re-wrote the settings framework for this plugin

### Fixed
- found a bug that only manifests for week-based statistics on today's date (2022-01-01). It's the time when week number = 52 but month = 1!

## [0.2.2..0.2.0] - 2021-11-08
### Added
- missing spaces before date references
- added last week / this week / other week as possible date intervals
- new `/saveSearchResult` command that asks user for a search term, and then saves a copy of all matching lines in a note of your choosing. This search is simple and non-fuzzy matching.
- new setting `addDates` that controls whether dates are added in `/occurrencesInPeriod`, and if so as date links.
- new setting `foldersToIgnore` that allows you to ignore notes from one or more folders from these commands.

### Changed
- setting `addDates` changed to `dateStyle` to be a little clearer. It now also applies to any dates returned in `/saveSearchResults`
- code refactoring

### Fixed
- a timezone problem leading to wrong dates on some output

## [0.1.0] - 2021-10-10
### Added
- moved Statistics Plugin's `/stp` command into this new plugin as **`/countsInPeriod`**
- new **`/occurrencesInPeriod`** command. See README for details.
