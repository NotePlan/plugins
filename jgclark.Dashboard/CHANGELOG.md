# What's changed in Dashboard plugin?
For more details see the [plugin's documentation](https://noteplan.co/plugins/jgclark.Dashboard/).

## [2.9.0] 2026-12-30
- New: **Single-key shortcuts**, so you can use the Dashboard without the mouse. Select an item with the arrow keys (or `j` / `k`), then for example press `Space` to complete it, `x` to cancel it, `e` to edit it, or `t` / `m` to move it to today / tomorrow. There are also keys for the header controls, such as `r` to refresh and `/` or `s` to search. Press `?` to see them all, or see the [README](https://noteplan.co/plugins/jgclark.Dashboard/). dev: new `useKeyboardShortcuts()` hook.
- Changed: The existing `^⌥a` and `^⌥,` shortcuts are removed. Use `a` and `,` instead.
- Changed: `Tab` and `⇧Tab` now move only between buttons, switches and input fields, in the main window and in dialogs. They skip links, and icons without a border. The control that has the focus is also now easier to see. dev: new `useTabBetweenControls()` hook.
- Fixed: If you `^`-clicked a task to delete it but then answered 'No', the task could stay hidden. It now stays in view until it has been deleted. And answering 'No' no longer shows a "Couldn't delete item" warning.
- Fixed: In weeks around some new years, items with a start or due week (such as `!2026-W53`) could be treated as belonging to the wrong week. dev: when NotePlan's Calendar API isn't available, `getNPWeekData()` now falls back to ISO weeks, rather than US ones.

## [2.8.1] 2026-12-24 (unreleased)
- Fixed: ⌘-clicking a note title now opens the note in a floating window, as its tooltip says. This also works when ⌘-clicking the text of a task or checklist. If the note is already in a floating window, that one is used. dev: helpers in `NPEditor.js` now take a 'floating' open type.
- Fixed: In the released build, sections could fail to update after a refresh or settings change. The Dashboard then stayed "busy", so later actions such as adding a task failed with "Request timeout: addTaskToNote". dev: minifying renamed `mergeSectionsForRefresh()`, whose source is sent to the WebView and was called there by its original name. A failed merge now also clears the `refreshing` flag.
- Fixed: Adding a task, checklist or reminder while the Dashboard was refreshing could report that it had failed, but then add it anyway. It now waits for the refresh to finish. If that takes over a minute it reports a failure, and does not add it later. dev: `usePluginRequest()` now starts its timeout when the WebView sends the request, rather than when it is queued. `AddToAnyNote` now uses this hook, instead of its own copy.
- Fixed: "Move all" buttons (and moving or scheduling single items to another calendar note) could add the same heading again for each item moved (thanks for the report, @grdn). This happened when a heading was blank, or with `<<carry forward>>` when headings differed only in upper/lower case.
- Fixed: With `<<carry forward>>`, an item under a sub-heading that appears in more than one section now goes to the right section. And setting 'Heading level for new Headings' to 0 now works with it: existing headings are used, but no new ones are added. A new sub-heading is now added after any items directly under its parent heading, rather than before them, which put those items under the wrong heading.
- Fixed: An item could be lost when moving it to another calendar note, if its heading was folded in one of the notes. The original is now only removed once the item has been added to the new note. dev: changes are in helpers `moveItemBetweenCalendarNotes()`, `scheduleItem()`, `smartCreateSectionsAndPara()` and `findHeadingStartsWith()`, with new tests in `NPMoveItems.test.js`
- Improved: The marker that shows a task has child items is now more reliable after other lines in its note change. dev: `hasChild` now comes from `getChildBlock()`, rather than `Paragraph.children()`, which can be out of date (see Issue #800). This replaces the helper `childrenExcludingStalePhantoms()`.
- Fixed: Moving an item to another calendar note now also moves any empty bullets indented under it, rather than leaving them behind. dev: `getChildBlock()` has moved to helpers file `parentsAndChildren.js`, and `getParaAndAllChildren()` now uses it through the new `getAllChildrenOfPara()`, rather than `Paragraph.children()`.
- Improved rendering of markdown in Notes and What's New sections, picking up where possible from your current Theme file: 
  - supports NP's event links
  - URLs that open outside NotePlan now have a globe icon before their title, as in Dashboard.
  - code blocks now colorizedtheme's `code-fence` style using the same third-party library as NP.
  - a list, task, heading, table or code block straight after a quote or list was shown as part of the quote or list
- Improved: Clearing the "Note to show" setting now removes the Notes section straight away, without waiting for a refresh.
- Improved: The What's New section no longer comes back after a bug-fix release if you have already dismissed it. dev: new `plugin.whatsNewVersion` in `plugin.json`: the version the What's New notes were written for. Only change it when the notes change.

## [2.8.0] 2026-12-24
### New
- A much richer Search panel replaces the simple search bar when you click on the search icon. Its switches control whether to include regular notes, calendar notes and future items, whether to apply Perspective filtering, and whether to match case or full words only. It remembers how you left them, and its "?" icon shows help on the search syntax.
- A Notes section, which shows the contents of a note of your choice, with its formatting. Choose it in the new "Note to show" setting, which can be different for each Perspective. This also turns on "Show Notes" in the Filter menu.
- The Notes section can also show a template, which is rendered (by the Templating plugin) each time the section refreshes. Templates can use the new `widgets.countdown()`, `widgets.progress()` and `widgets.workdaysLeft()`. The **/Create Dashboard Notes Template Sample** command makes a starter template for the Notes section, which uses these widgets, the weather and a random Bible verse.

### Improved
- All tooltips now have the same style, and are no longer cut off at the top or sides of the window.
- Dashboard searches now work without the Search Extensions plugin being installed. If it is installed, they still use some of its settings.
- The What's New section now has better typography for punctuation, and quotes better match the NotePlan style (as in the new Notes section).
- If you have saved your own section order, a section added in a later release now appears in its default position, rather than always at the end.
- Icon-only buttons now have names for VoiceOver to read out.

### Changed
- Dashboard searches now use the search code from v3 of the Search Extensions plugin. From NotePlan v3.18.1 this always uses NotePlan's own search syntax, including operators such as `source:` and `date:`. So, the syntax for 'or' terms is now `(termA OR termB)`.

### Fixed
- Perspective filtering in searches now matches part-names of folders, as in the rest of the Dashboard, and respects `/` in "Folders to Exclude".
- Changing some settings (e.g. "Number of days to look back for Overdue tasks") could appear to have no effect until the next refresh.
- Adding a tag or mention to a named Perspective's "#tag/@mention(s) to show" setting now adds it to the tag cache straight away, so its section is quicker to refresh.

<!--
## [2.8.0.b10] 2026-12-24
- New: The Notes section can now show a template. If the note you choose is in the `@Templates` folder, it is rendered by the Templating plugin each time the section refreshes. Templates that ask for input are not recommended, as they would ask on every refresh.
  - dev: calls the `renderFrontmatter` and `render` commands in `np.Templating`.
- New: Templates shown in the Notes section can use `widgets.countdown()`, `widgets.progress()` and `widgets.workdaysLeft()`. The new **/Create Dashboard Notes Template Sample** command makes a starter template that uses them, along with the weather and a random Bible verse.
  - dev: the code for these is added to the start of the template before it is rendered. This is temporary, until they are part of `np.Templating` (issue #809).
- Improved: Quotes in the Notes and What's New sections now better match the NP style, with a vertical bar to their left.

## [2.8.0.b9] 2026-12-22
- Improved: The Notes and What's New sections now improves typography for punctuation (curly quotes, en- and em-dashes).  dev: new opt-in `smartTypography` option in `getNoteContentAsHTML()` and `renderMarkdownContentToHTML()`, which uses the new `smartypants` package as a showdown extension.

## [2.8.0.b8] 2026-12-22
- Improved: The setting for which note to show in the Notes section is now a searchable note picker, rather than having to type its filename. It is now called "Note to show". (The "Edit All Perspectives" table still uses the filename.)
- Improved: Choosing a note for the Notes section in the settings now also turns on "Show Notes" in the Filter menu.
  - dev: new `NotePickerSetting` component, used by the new `note-chooser` type in Dashboard's settings. The saved `notesSectionFilename` value is unchanged.
- Changed: In the Filter menu, "Show Notes" now comes before "Show Wins". In the settings window, "Notes Section" now comes before the settings for the other sections.

## [2.8.0.b7] 2026-12-21
- Fix: Adding a tag or mention to the "#tag/@mention(s) to show" setting in a named Perspective now adds it to the tag cache straight away, rather than only when the Perspective is saved. Before, changing any other setting without saving the Perspective dropped the new tag from the cache again, which made its section slower to refresh.
  - dev: `wantedTagMentionsList.json` now gets the union of all saved perspectives' `tagsToShow` and the live `dashboardSettings.tagsToShow`.

## [2.8.0.b6] 2026-12-21
- Improved: All tooltips in the Dashboard and its dialogs now have the same style, instead of a mixture of our own and the standard macOS ones. And finally they don't clip at the top or sides of the window. 
  - dev: One new `TooltipLayer` component now shows all of these tooltips, from `data-tooltip` and `data-tooltip-meta/shift/ctrl/alt` attributes. It uses CSS Anchor Positioning where available (Safari 26+), with a JS fallback. It also converts any native `title` tooltips from the shared `helpers/react` components. It replaces the `TooltipOnKeyPress` wrapper, which added 3 window listeners for every row, and re-rendered on every mouse move. 
  - Also removed the unused `AddButtons` component.
- Improved: Icon-only buttons now have names for VoiceOver to read out.

## [2.8.0.b5] 2026-12-21
- Removed: The "Use Priority Cache" feature flag, as the Priority section now always uses its cache. If you had turned the flag off, the cache is now used again. A full scan of your notes is still made when there is no valid cache yet (e.g. after first install). dev: `FFlag_UsePriorityCache` is added to `RETIRED_DASHBOARD_SETTING_KEYS`, so that stored copies are removed.

## [2.8.0.b4] 2026-12-21
- Removed: The "Show Debug Panel" and "Show Testing Pane" feature flags, and the Debug Panel they controlled. dev: also removed its in-window test suite, the `evaluateString` bridge action that ran JS sent by those tests, and the shared components in `helpers/react` and `helpers/testing` that nothing else used. `FFlag_DebugPanel` and `FFlag_ShowTestingPanel` are added to `RETIRED_DASHBOARD_SETTING_KEYS`, so that stored copies are removed.

## [2.8.0.b3] 2026-12-21
- New: A Notes section, which shows the contents of a note of your choice, with its Markdown formatting. Set which note in the new "Filename of note to show" setting, which can be different for each Perspective. Then turn on "Show Notes" in the Filter menu. Both are off/blank by default. Only the body of the note is shown, not its title or any frontmatter. The note's title is shown under the section heading: click on it to open the note. By default it comes near the top, after any Search section; you can change this in "Reorder Sections".
  - dev: The `NOTES` section replaces the unused `INFO` test section. New settings are `notesSectionFilename` and `showNotesSection`; `showInfoSection` is now in `RETIRED_DASHBOARD_SETTING_KEYS`.
- Improved: If you have saved your own section order, then a section added in a later release now appears in its default position, rather than always at the end.
- Fix: Changing some settings (e.g. "Number of days to look back for Overdue tasks") could appear to have no effect until the next refresh. The sections affected now update straight away.

## [2.8.0.b2] 2026-12-19
- New: The Search panel now replaces the simple search bar for everyone, when you click on the search icon in the header. dev: The "Show Search Panel" feature flag is now removed, as the panel is now always available. Searches started by x-callback are unchanged. dev: also removed the `SearchBar` component, and added `FFlag_ShowSearchPanel` to `RETIRED_DASHBOARD_SETTING_KEYS`, so that stored copies are removed.

## [2.8.0.b1] 2026-12-19
The "Show Search Panel" feature flag option is now completed ready for testing. The switches in the Search panel now control the search: whether to include regular notes, calendar notes and future items, whether to apply Perspective filtering, and whether to match case or full words only. The panel remembers how you left the switches; they are set independent of Perspectives. dev: the choices are sent as `searchPanelOptions` with `startSearch`, and kept on the SEARCH section so that a refresh re-runs the same search. They are saved with each search in the local preference `jgclark.Dashboard.searchPanelOptions`.
- The "?" icon in the Search panel now shows help on the search syntax, when you hover over or tap it. It has moved to the right of the search box.
- Improved: When a search of just Calendar notes or just Regular notes finds nothing, the "No results found" message now says which was searched.
- Improved: The rest of the Dashboard window is now darkened while the Search panel is open, as it is for the edit dialogs. Clicking there just closes the panel.
- Improved: The Search panel now slides down 30% faster, and slides back up when it closes, rather than just disappearing.
- Improved: While a search from the Search panel is running, the panel now stays open with its button showing "Searching ...", instead of NotePlan's pop-up progress dialog appearing. It closes when the results arrive. dev: uses new `hideProgress` search option in Search Extensions.
- New: Setting "Folders to exclude from searches", in a new "Search Section" of the Dashboard Settings dialog. These folders and their sub-folders are left out of all Dashboard searches. By default they are `@Archive`, `@Meta`, `@Searches`, `@Templates` and `@Trash`; previously it was always just `@Archive` and `@Templates`. It applies to all Perspectives. dev: setting key is `foldersToExcludeFromSearch`.
- Fix: Searches using an operator such as `date:this-week` now find items in calendar notes, only find items in regular notes that are scheduled in that period, and no longer leave out items that contain a URL.
- Fix: Perspective filtering in searches now matches part-names of folders, as it does in the rest of the Dashboard. For example, if "Folders to Include" was just `Home`, then a search found nothing in folders such as `Home Areas`. It also now respects `/` in "Folders to Exclude".
- Improved: Dashboard searches now work without the Search Extensions plugin being installed. If it is installed, they still use some of its settings.
- Changed: Dashboard searches now use the search code from v3 of the Search Extensions plugin. From NotePlan v3.18.1 this always uses NotePlan's own search syntax, including operators such as `source:` and `date:`. Note: this means `term` must now be found; use `(termA OR termB)` to find either.
- Removed: The "Search settings" section of the Dashboard Settings dialog, and its 2 settings ("Apply current filtering to Search?" and "Don't return future items?"), as the Search panel now has switches for these. The simple search bar and x-callback searches always use what were the defaults: Perspective filtering on, and no future items. dev: stored copies of the 2 settings are removed from `dashboardSettings` and all Perspectives when settings are next saved (including on plugin update), using the new `RETIRED_DASHBOARD_SETTING_KEYS` list.
-->

## [2.7.1] 2026-12-21
### Fixed
- After switching Perspective, a "no items to show" banner could appear before the new sections had been generated.

## [2.7.0] 2026-12-19
### New
- Redesigned Edit / Interactive Processing dialogs for Tasks, Projects and Reminders, with clearer button labels and a layout that works better on smaller devices. (Thanks for the code, @dwertheimer.)
- The indented lines under a task can now be shown, added to and edited in the Task dialog.
- The Task dialog shows the item's text formatted as on the Dashboard (links, tags and priorities). Click on it to edit the raw text.
- On iPhone/iPad, swipe left in Interactive Processing to skip to the next item.
- A What's New section is shown after upgrades, until you dismiss it.

### Improved
- The Task dialog offers a more useful set of "Move to" intervals, depending which calendar period the task lives in. Later dates are in a "Later" menu.
- The Task dialog shows when the item is due, or how overdue it is.
- The 'Add item' button in the Task and Reminder dialogs now opens the Dashboard's own Add dialog, with the right type already selected.
- Interactive Processing now animates between items.
- Actions clicked while the Dashboard is busy now wait their turn. If one still can't be sent, the dialog stays on that item and tells you.
- Switching Perspective no longer makes the Projects & Reviews plugin rebuild its whole Projects List so often. (Update both plugins together.)

### Changed
- Priority markers now match the main NotePlan app: only `!`, `!!`, `!!!` and `>>` are recognised, so four or more `!`s no longer count as a priority.
- 'Move to Note' now asks for the note and heading in the Dashboard window, rather than in the Command Bar.

### Fixed
- #tag and Search sections no longer include tasks from the `@Templates` folder. (Thanks, @dwertheimer; closes #802.)
- Sections were not always updated after moving tasks, including with "Move all" buttons.
- Actions could be lost when processing several items in a row, or when clicked just after the Dashboard opened.
- After switching Perspective, sections could show items using the previous Perspective's filters until the next refresh.
- A newly-added task could be missing from its section until a full refresh.
- A macOS light/dark switch is now picked up when no Dashboard Theme is set.
- Other smaller fixes and improvements.

<!--
## [2.7.0.b13] 2026-12-19
- Improved: In the Project dialog, picking a specific next review date is now part of the 'Skip' group of buttons, and is labelled 'Pick date' to match the Task dialog.
- Improved: The 'New Interval' button in the Project dialog has a clearer icon.
- Improved: Clearer tooltips on the '•••' markers that show an item has indented children, or is itself a child.
- Dev: Removed the unused code for the 'Add text note' button, which the 'Children' textarea replaced.

## [2.7.0.b12] 2026-12-18
- Improved: The task edit dialog now offers a more useful set of "Move to" intervals, depending which Calendar period the task lives in.
- Improved: On phones, the task dialog's "Move to" row now wraps onto a second line when needed, instead of squashing its buttons.
- Fix: Second-level and deeper bullets in the What's New section now show as nested, not all at the first level.
- Improved: The Filter and Feature Flags buttons in the header now have tooltips.

## [2.7.0.b11] 2026-12-16
- Fix: Switching Perspective with the Projects List open no longer makes Projects rebuild its whole list each time. dev: the switch now takes the render-only path, because the bundled `getReviewSettings()` treats a missing `FFlag_UseCacheOfAllPerspectives` as on (its plugin.json default), and migrates a stored `false` to on once. See Projects 2.4.0.b4.
- Fix: Switching Perspective (or any other refresh of the Project sections) no longer triggers a full rebuild of the Projects plugin's "Projects List" as frequently. dev: rebuilt to pick up the new `allProjectsList.json` format in Projects 2.4.0.b4. Update both plugins together.
- Fix: An action clicked in the first few seconds after the Dashboard opens could stall the plugin, so the action never completed. dev: 2s after opening, the window refreshes its relative-week cache through the Calendar bridge, which runs on the plugin's JSContext, outside the WebView's command gate. A command sent during that traffic could deadlock with it. The refresh now runs through a new `runExclusiveBridgeWork()` (WebView, via AppContext): it waits until no plugin command is in flight, queued, or generating, and while it runs every outgoing command is queued (not dropped), then flushed when it finishes.

## [2.7.0.b10] 2026-12-16
- Fix: Clicking "Dismiss for this version" on the What's New section could leave it on screen. The dismissal was saved, but the plugin then stalled before closing the section. dev:
  - The window now removes the section as soon as Dismiss is clicked, without waiting for the plugin.
  - The plugin closes it with an in-window update (new `removeSectionsInWebView()`), instead of reading the whole window back with `getGlobalSharedData`.
  - Saving the dismissal no longer triggers NotePlan's `onSettingsUpdated` hook, which started a second plugin invocation mid-command.

## [2.7.0.b9] 2026-12-16
- Fix: Straight after switching Perspective, sections could show items using the *previous* Perspective's filters (e.g. a yesterday task under a heading allowed only by the old 'includedCalendarSections'), until the next refresh. "Explain selected item filters" disagreed with what was shown. dev: the regeneration used the WebView's pre-switch `_dashContext.dashboardSettings`; it now uses the new Perspective's settings.
- Improved: Layout tweaks to WHATSNEW section.
- Fix: With no Dashboard Theme set, a macOS light/dark switch is now picked up on the next action. dev: `processActionOnReturn` compared the WebView's theme only against `dashboardTheme`, so an empty setting never counted as a change; it now falls back to NotePlan's current theme.
- Dev: `loadPerspectiveDefsFromPluginSettings()` has a new `readOnly` parameter. When true it never writes Dashboard's settings.json (no load-time repair or saving defaults). For other plugins (e.g. Reviews) whose bundled copy of this code may be older than Dashboard's.

## [2.7.0.b8] 2026-12-15
- Fix: In Interactive Processing, rescheduling or moving several items in a row lost some of them. Some were never written to the note, and some were written but stayed in the section. (Thanks for #805, @dwertheimer.) dev:
  - The task dialog no longer reads an item's indented lines until you open that row. Reading them at every step reached the plugin while the previous item's action was still running, and that action then never finished.
  - Lookups wait while an action is running, not only during a refresh.
  - The plugin now tells the Dashboard when it has finished an action, so the next one is sent straight away instead of up to 30s later.
  - Every action in the task, reminder and project dialogs now waits its turn instead of being dropped.
  - If an action still can't be sent, the dialog stays on that item and shows "Dashboard is still busy". It no longer moves on as if the action had worked.
  - Resizing the Dashboard window no longer stops the next click from working for 30s.
- Dev: Refactor CSS to "compact display" density: it applies to the header and the section list. Now Edit dialogs are outside that class, so they no longer carry a second set of rules that undo it.
- Dev: Dashboard stylesheets no longer use !important. The same sizes and positions are kept by more specific selectors, or by not writing an inline position on a phone-width edit dialog.

## [2.7.0.b7] 2026-12-10
- Fix: Move to Note on a task (for example in This Week) opened no dialog. The note list was a Command Bar prompt, and that prompt does not appear while the Dashboard window is in front. The note and heading chooser now opens in the Dashboard window.
- Fix: A failed calendar move showed a "Dashboard: Move Item" warning and the section still did not refresh. That warning was a dialog opened without waiting. It stayed up while the refresh started, and the refresh never finished. The dialog is gone. The section refresh and the toast are the message.
- Fix: A failed move in This Year showed "I will refresh this section" and left This Year unchanged. The plugin waited on the toast, and that wait still never finished after the WebView script returned 'ok'. The section refresh now runs before the toast. The move was also refreshing no section: it used an empty `thisSectionCode` instead of the sections the dialog sent (This Year, and the destination).
- Fix: A missing line showed "I will refresh that section" and then left that section unchanged (Last Week). The toast was posted, and the plugin waited on that WebView call. The script returned nothing, so the wait never finished and the refresh never started. `HTMLView.runJavaScript` must return a short string (`'ok'` / `'err'`). `sendToHTMLWindow` now does. Section merge, row removal, and theme-name reads already did. `updateGlobalSharedData` no longer returns the object it wrote (or nothing, when creating the variable). Rich Project List banner and refresh-spin scripts now return `'ok'` as well. Reading the whole window back is still the other hang: return a string, not `globalSharedData`.
- Fix: Refresh accepted the click and then did not rebuild sections. The button stayed in its ready state because that rebuild stalled before it could mark itself busy. Section refresh now writes the new rows into the open window directly.
- Fix: Moving tasks from Last Week to this week updated the note and left those tasks in Last Week. The move now drops them from the open Dashboard and rebuilds Last Week and This Week. A second move is kept if the first is still finishing.
- Change: Task Edit on a week-dated task shows today beside a week group (next week, +2w, +3w). Last Week adds this week to that group. The other Later dates stay in the Later menu.
- Change: Unschedule sits at the end of the Move row. It is still hidden on calendar notes.
- New: **What's New** Section after upgrades (when `plugin.showWhatsNew` is set). Shows Markdown release notes first until Dismiss; replaces the old CommandBar update dialog pattern. INFO section can render the same rich Markdown (links, images, Mermaid).
- Shared Markdown helpers extracted for use by Dashboard and np.Preview.
- Fix: What's New and Info use the theme's code, heading, and bold styles. Theme CSS covers `code` and `.code`, and `b` and `strong`, so the Markdown tags stay. Their stylesheet only sets layout the theme does not (spacing, images, fenced blocks).
- Change: Hard Refresh spins its icon the same way Refresh does, and Refresh is unavailable while that restart is in progress.
- Fix: Hard Refresh no longer leaves its icon spinning. The restart starts a fresh Show Dashboard command. Calling that from inside the click handler had stalled during the dependency check, so the window never reloaded.
- Fix: After some "Move all" operations the source Section didn't update. dev: Turn on the START_DELAYED_REFRESH_TIMER again.

## [2.7.0.b6] 2026-12-10
- Fix: A full refresh could hang after Priority section work finished. Hard Refresh and later Refresh clicks then did nothing. Dev: (nested WebView lookups re-entered the plugin mid-await and deadlocked the JSContext). Then dropped refresh/hard-refresh clicks because the WebView gate kept dropping them while `refreshing` stayed true. Lookups are now queued until generation finishes; Hard Refresh bypasses the gate and, when already busy, restarts Dashboard via x-callback. Show Dashboard also clears a stuck generation lock left by a hung refresh.

## [2.7.0.b5] 2026-12-09
- Update language to "Indented lines" not "Child lines".
- Refactored button styling and CSS to bring top bar and dialogs to be the same. Other small layout tweaks.

## [2.7.0.b4] 2026-12-08
- New 'Children' textarea can be shown/hidden for adding/editing any child lines. Replaces the earlier 'Add text note' option. (Thanks for #805, @dwertheimer.)

## [2.7.0.b3] 2026-12-06
- Moved around some buttons in the Task edit dialog

## [2.7.0.b2] 2026-12-04
### Changes
- Fix: #tag and Search sections no longer include tasks from the `@Templates` folder. This aligns with all other sections. (thanks, @dwertheimer; closes #802)
- Change: More updates to Edit / Interactive Processing dialog for Tasks:
  - The reminder dialog has an 'Add item' button on its own 'Add' row. It opens the same Add dialog as the top bar, with Reminder already selected, then returns to this reminder. That Add dialog stays where the reminder dialog was, shifted up only far enough that the whole form stays on screen.
- Fix: A task added from Dashboard's Add dialog now shows in Today (or the other section that was refreshed) without waiting for a full refresh. The refresh was reading the note before the new line's heading was reliable, so a perspective that only shows one calendar heading (such as Home) left the task out.
- Change: To match Priority markers in the main app, more than three leading `!`s are no longer are treated as a priority indicator. For NotePlan only recognises `!`, `!!`, `!!!` and `>>`.

## [2.7.0.b1] 2026-12-04
- Change: Redesigned Edit / Interactive Processing dialog for Tasks, Reminders and Projects items. It should be more responsive on smaller devices, and provides clearer button labels. (Thanks for the code, @dwertheimer.) Changes include:
  - The item text shows more formatting, as on Dashboard rows (links, tags and priorities styled). Click the text to edit the raw text, with the cursor where you clicked (or use the pencil in its footer); the eye button, Revert or Update go back to the formatted view.
  - Some move/reschedule-to dates are now in a "Later" sub-menu.
  - On iPhone/iPad the dialog no longer opens with the keyboard showing.
  - The 'Type' and 'Later' menus open upward when there isn't room below.
  - The editor footer shows when the item is due or how overdue it is, using the due date (`!date`) when there is one.
  - New: 'Add text note' asks for text, then inserts it under the item (after any children it already has), indented one level deeper. (for @Doug)
  - 'Complete' is now the primary button, and 'Complete then' instead shows the date it was scheduled to (e.g. 'Done Jul 15') if available.
  - On iPhone/iPad, swipe the Interactive Processing dialog left to skip to the next item.
  - Interactive Processing now animates between items, not just into the first item.
  - Opening the date picker keeps the top of the dialog where it is and only extends it downward.
  - 'New Task' now opens the Dashboard's own Add dialog instead of the Quick Capture command sheet. The button is labelled 'Add item', and on a checklist it opens with Checklist selected. 'Add item' and 'Add text note' sit on their own 'Add' row.
-->

## [2.6.2] 2026-12-03
- Fix: Automatic refresh could stop working if the Time Block section was on after waking the device from sleep or changing to being the foreground window. dev: A second Time Block refresh was allowed to start while the first was still running, and both then stuck the plugin thread. The idle timer also skipped a refresh when its check ran late (sleep, or the window in the background) and started the wait over.
- Fix: A task that starts with a due date (e.g. `!>date`) is no longer treated as priority 1.
- Fix: If a task was edited in a dialog, and was shortened by just 1 character, then it could wrongly show the parent task marker. dev: Shortening the line by 1 character triggered a bug in `children()` on the paragraph just written reporting an empty child on the next line.
- Fixes/Changes to task priorities:
  - Fix: Changing a task's priority (the priority buttons in the task dialog, including Interactive Processing) no longer deletes `!` characters elsewhere in the line. (Thanks, @dwertheimer.)
  - Change: Priority markers now count only at the start of the main content, with whitespace after it. Indent and a task marker may come before it. So `>>Urgent` or `!Pay` with no space is not a priority.
  - Changing Priority down from "no priority" now goes to `>>`. 

## [2.6.1] 2026-12-02
- Fix: In Compact display, project-name rows no longer overlap the lines around them. Later project names have a gap above them; the first project row keeps the same top inset as the first task row. The progress circle lines up with the name, and a progress comment stays indented under the name.
- Fix: The Refresh icon spins again while Dashboard is refreshing or still generating. dev: Font Awesome's `fa-spin` class was not rotating this arrow, so the icon now sits in its own spinning wrapper. Extra clicks are ignored while that refresh is running.
- Fix: A due date written `!YYYY-MM-DD` or `!YYYY-Wnn` in a calendar note now follows the same rules as `!>`. Today (or This Week) includes the open task from its start date through the due date. With no start date, it is included on the due day (or during the due week). While that due date is still ahead it stays out of Overdue, and after that it is overdue. A plain `!` in a regular note is not searched. (This is because there's no cache for the plugin to use to find !dates, and it would take too long to check all the regular notes.)

Improvements to handling of **indented sub-tasks**:
- are indented now only when their parent row is shown directly above them. If that parent is not in the section, the sub-task stays at the left with a new 'child' marker.
- Interactive Processing and "Move/Schedule All ->" actions ensure a parent is kept with all its children, in note order.
- better "3-dots" marker, indicating a parent/child.

## [2.6.0] 2026-11-07
### New: Due dates
- Tasks can carry a **due date / deadline** as `!>YYYY-MM-DD` or `!YYYY-MM-DD` (and week forms `!>YYYY-Wnn` / `!YYYY-Wnn`), as well as or instead of a scheduled date (`>YYYY-MM-DD` / `>YYYY-Wnn`), which acts as a **start date** when both are present.
- Open tasks appear in Today (or This Week) from start through due. While the due date is still ahead they stay out of Overdue; after that they are overdue.
- Tasks due within a set number of days show a flag chip (red when due today or overdue). New Display setting: "When to start showing due dates?" (default 5). Week due chips count days when within 6 days, otherwise whole weeks.

### New: Add Task / Checklist / Reminder
- The topbar add button opens one dialog for Task, Checklist, or Reminder (switchable either way). Calendar section add icons use the same dialog on Task for that period; the Reminders heading **+** opens it on Reminder. The old Quick Capture fallback and Dynamic Add To Anywhere flag are gone.

### Changes
- 'Reminder Lists to Use' also sets the order those lists appear in the add-reminder dialog. Adding a reminder shows a toast.
- After adding a Reminder, only the section(s) that should show it regenerate (undated -> REM only), instead of a blanket refresh that also rebuilt Overdue.
- Small UI tweaks to the refresh button and spinner.

### Fixes
- Perspective switch and Dashboard open no longer hang or leave the Refresh / "Generating" spinner stuck.
- Do not generate TAG sections when every one of its Show Section toggles is off (perspectives can keep a tag in `tagsToShow` while hiding it).
- Tag/Mention and Priority sections no longer miss some note changes between full cache rebuilds (np.Shared tagMentionCache update).
- "Hide lower-priority items" recalculates after the last shown high-priority items are cancelled as well as completed.
- Completing or deleting a Reminder now matches Task/Checklist UX.
- Clicking a task (or note title) while a search or refresh is still running opens the note when that work finishes (clicks were previously dropped).
- Moving or rescheduling a task in the note open in the Editor no longer skips the Dashboard refresh.
- SEARCH: after a failed open/highlight, refresh picks up live Editor text and shows an immediate message; completing a SEARCH row elsewhere no longer leaves that section's spinner spinning forever.
- "Explain selected item filters" command distinguishes GENERATE vs DISPLAY when `filterPriorityItems` is on, and warns that React may hide lower-priority rows.
- Calendar note terms no longer match inside the URL of a labeled markdown link, or inside `[[note links]]` (the link label is still matched).

<!--
## [2.6.0.b10] 2026-11-05
- Fix: Clicking a task row (or its note title) while a search or refresh is still running now opens the note when that work finishes. The click used to be dropped, so nothing opened.
- Fix: Rebuild against tagMentionCache from np.Shared v1.3.3 which fixes a full regeneration happening far too infrequently.
- Fix: Moving or rescheduling a task in the note open in the Editor no longer skips the dashboard refresh. dev: `updateCache` is given `Editor.note` (or the note looked up by filename), and a failure there is logged and ignored.

## [2.6.0.b9] 2026-11-04
- Fix: "Explain selected item filters" no longer implies a generated item will be visible when `filterPriorityItems` is on. Summary now says GENERATE vs DISPLAY, and warns that React may hide lower-priority rows behind "lower-priority items currently hidden".

## [2.6.0.b8] 2026-11-04
- Change: small UI changes to refresh button and spinner. dev: Also, consolidating the CSS and renaming to BorderlessButton(s).
- Fix: After a failed open/highlight (e.g. task edited in Editor), SEARCH refresh now picks up the live Editor text -- save dirty Editor + updateCache before refresh, and resolve search hit paragraphs from Editor when that note is open. The notice is an immediate 10s toast (not a banner deferred until search finishes).
- Fix: Clicking a SEARCH row that was already completed elsewhere no longer leaves the Search section spinner spinning forever. dev: `getSomeSectionsData` now re-runs ad-hoc SEARCH when given the open section's `searchTerms` (previously SEARCH was only started via `startSearch`, so a SEARCH-only refresh set the spinner and merged nothing). `refreshSomeSections` also always clears a spinner it turned on.
- Fix: to Tag/Mention and Priority sections could miss some note changes. dev: the tagMention Cache and Priority Note index both could ignore notes changed since the previous run could be skipped until a full rebuild. (Thanks, @dwertheimer.)

## [2.6.0.b7] 2026-11-01
- Change: After adding a Reminder, only regenerate the section(s) that should show it (undated -> REM only). dev: The previous blanket refresh always rebuilt OVERDUE too, which rescans overdue tasks and felt slow. Removed the unused `REMINDER_ADD_REFRESH_SECTIONS` constant.
- Fix: After cancelling or completing the last shown high-priority items, "Hide lower-priority items" now recalculates the highest remaining priority and reveals the next tier, instead of leaving every section stuck on "There are also N lower-priority items currently hidden".
- Fix: UX for completing/deleting a Reminder now behaves the same as for Tasks/Checklists. dev: Completing a Reminder also verifies Calendar.update stuck, with a CalendarItem mutation fallback.

## [2.6.0.b6] 2026-10-30
- Change: The 'Reminder Lists to Use' setting now sets the order those lists are offered by the add-reminder dialog. (Thanks, @dwertheimer.)
- Adding a new reminder is now confirmed with a toast message.
- dev: Updated dependency on np.Shared to v1.3.2.

## [2.6.0.b5] 2026-10-30
- The topbar add button now offers Task, Checklist, or Reminder in one dialog. You can switch among them in either direction. Task and Checklist use the note fields. Reminder uses list, date, and time in that same dialog. The topbar no longer falls back to the Quick Capture prompt, and the Dynamic Add To Anywhere flag is gone.
- Calendar section add icons no longer include a separate checklist button. The remaining add icon (and the next-period arrow) opens that same dialog on Task, with that period's note selected. The Reminders heading **+** opens it on Reminder.

## [2.6.0.b4] 2026-10-29
### New
- The topbar add button now offers adding Reminders and Checklists, as well as Tasks. (Reminder opens the same dialog as the Reminders section button.)

## [2.6.0.b3] 2026-10-29
- dev: Rebuild with changes to np.Shared v1.3.1 to pick up improvements to tagMentionCache

## [2.6.0.b2] 2026-10-29
### Changes
- Extend due dates to support week dates (`!>YYYY-Wnn`) as well:
  - This Week includes an open task on each week from its start week (`>YYYY-Wnn`) through a due week written `!>YYYY-Wnn`, through the last day of that due week. Those tasks are left out of Overdue while that week is still current. After the due week, `!YYYY-Wnn` and `!>YYYY-Wnn` are overdue. The chip counts days when the due day is within 6 days, and whole weeks otherwise.
### Fixes
- Fix: Do not generate TAG sections when every `showTagSection_*` toggle is off. Perspectives can keep a tag in `tagsToShow` while hiding it (e.g. NotePlan with `@home` hidden).
- Fix: Perspective switch could hang at "sending revised perspectiveSettings" (never regenerate sections) or stall mid-refresh with the Refresh spinner stuck. Cause: `setPluginData` / `getGlobalSharedData` re-serialized the whole WebView state and could deadlock after a large paint. `setPluginData` now merges `pluginData` inside the WebView (no read-back). Perspective switch seeds the incremental refresh so it also skips that get. Scheduled Priority/tag caches run via x-callback. Perspective switch skips done-count recount and clears "Generating" after the first section.
- Fix: After opening Dashboard, a perspective change could do nothing (log stopped at "Sending command onMessageFromHTMLView"). Opening no longer awaits `openReactWindow` (that wait never resumed). Sections load before open. Mount-time WebView plugin calls are held until after the first paint. The WebView also sends only one plugin command at a time (a Time Block timer refresh racing a perspective switch left both hung on `getGlobalSharedData`).

## [2.6.0.b1] 2026-10-11
### Main feature: "due dates"
- These **due dates or deadlines** are written in tasks as `!>YYYY-MM-DD`, or `!YYYY-MM-DD`, as well or instead of scheduled date (`>2026-10-01`) which if present act as **start dates**.
- Tasks due within a set number of days show a flag chip at the end of the task text. The due date is left out of the task line when that chip is shown. The color of the chip changes to red when it is due today, or overdue.
- New settings, under Display settings: "When to start showing due dates?" (default 5).
- Today includes an open task on each day from its start date (`>YYYY-MM-DD`) through a due date written `!>YYYY-MM-DD`. Tasks in other notes are found by searching for `!>`, because the overdue list leaves them out while that due date is still ahead. A task written in today's note stays there too, instead of being hidden for not being scheduled to today. The lookup time is logged, and shown beside the section time when Show Section Timings is on.
- dev: Today logs at debug, for each `!>` line, whether that start-to-due window includes it and why.
- dev: The plan file is overdue_bang_dates_b09303f1.plan.md, at /Users/jonathan/.cursor/plans/overdue_bang_dates_b09303f1.plan.md.
### Changes
- Fix: Calendar note terms no longer match inside the URL of a labeled markdown link, or inside `[[note links]]`. The link label is still matched.
-->

## [2.5.2] 2026-10-15
- New: Added Interactive Processing (`>> N` button) for the Timed Reminders / Timed Items / Time Blocks Section, to enable walking through reminder rows and open task or checklist timeblocks. (For @dwertheimer.)
- Change: The task dialog "Change to" button is now a "Change type" menu. It can switch an item between task, checklist, list, quote, and plain text (for @dwertheimer).
- Fix: Overdue look-back of 0 (show every overdue task) stays 0 across a plugin update, and the settings field shows 0. The same update path keeps other real zeroes: idle refresh off, and heading level 0. (Thanks for the tip-off, @dwertheimer.)
- Fix: Display of the Theme field in Dashboard Settings, which wasn't showing correctly in dark mode, or with a long name.
- Fix: `perspectiveScopeUnion` partial folder scan now treats a folder as uncovered when a changed perspective allows an extra Space id on a path another perspective already listed as private-only (so Projects can pick up Space notes for perspectives like NotePlan).

## [2.5.1] 2026-10-03
### Changes
- The layout of the Settings dialog now more closely matches the design of Apple setting dialogs.
- dev: Toggle switches use the shared `apple-switch.css` from np.Shared (the DynamicDialog look).

### Performance improvements
- Changing settings no longer regenerate every enabled section when they only affect display, or only a few sections (for example Overdue lookback, one tag section, or Hide duplicates). Folder and teamspace scope changes still refresh everything.
- If Dashboard needs to get the Projects plugin to fully recalculate its list of projects (i.e. if the cache is too old when "Projects to Review" or "Active Projects" section is turned on), then it now shows a progress dialog and no longer freezes NotePlan while it works.
- dev: Rename all main plugin constants as ALL_CAPS in the code.
- dev: Writes `perspectiveScopeUnion.json`. It is rewritten when a perspective's folder or teamspace definition changes. On switch to a different perspective, only the destination perspective is re-resolved, and that scope is updated only when its included/excluded folder list changed. When Projects `FFlag_UseCacheOfAllPerspectives` is on, a switch that did not change those folders re-renders the Rich project list instead of asking Projects to rebuild. The default `-` perspective is left out, because it usually includes every folder. (Requires v2.3.0 of P+R Plugin.)
- The "Settings Backup" dialog is shown only when you run **/backupSettings**. Install, update, repair, and other automatic backups still write the file and stay quiet.

### Fixed
- This Week and Last Week section captions follow the same progress setting as Today, Yesterday, and This Month.
- "Move to Note" from a calendar note to a regular note now updates that row in the Dashboard window (note link and the added >date), instead of leaving the old calendar line on screen.

## [2.5.0] 2026-09-30
### New
- Interactive Processing on Active Projects and Projects to Review. >> N walks the project rows.
- The Priority section now keeps a note-index cache (on by default) to improve performance after the first run each day.
- Add task and checklist dialogs (Today, Week, and so on) pre-select 'Under Heading' from a near-match to the active Perspective name,
- otherwise the first real heading.
- Display Density setting: Normal or Compact. Compact tightens the vertical spacing and truncates item text at 70 characters instead of 140.
- Changes
- @repeat(...) on tasks and checklists shows a repeat icon and the repeat text
- Compact density keeps each task, checklist, and reminder on one row. The task text and the note or list link share the width and ellipsis as needed. The right-hand link shows the title only. Parent ellipsis markers and the edit control stay after the task text.
- Smaller UX improvements.
### Fixes
- If a task cannot be completed because it is no longer in the note, the toast includes the first 20 characters of that task.
- If a task cannot be opened or highlighted, that section refreshes and the toast says so. The refresh finishes before the toast.
- Fix to section footer messages if filtering and limits are both active.
- "Generating" no longer stays on after open when Force Initial Load is on.

<!--
## [2.5.0.b8] 2026-09-30
- Change: `@repeat(...)` on tasks and checklists shows a repeat icon and the `(...)` text, in the same colour as tags and mentions. The marker sits at the end of the task, after any priority highlight.

## [2.5.0.b7] 2026-09-30
- Fix: When a task cannot be completed because it is no longer in the note, the info toast includes the first 20 characters of that task.
- Fix: A section footer no longer offers to show hidden items, or says all items are showing, when those items are hidden by the section display limit. When a click will reveal lower-priority items, the line says "(click to show lower priorities)". The display limit still applies.
- Dev: Priority section vault scan uses `runOnAsyncThread` on NotePlan ≥ 3.21.3 (via `runSyncWorkOnAsyncThread`); earlier versions keep `onAsyncThread` / `onMainThread`.

## [2.5.0.b6] 2026-09-17
- Change: Visual improvements to 'Compact' Display Density.
- Change: 'Compact' keeps each task/checklist/reminder on one row: task text and note/list link share the width and ellipsis as needed; the RHS note link shows title only (folder and teamspace names are hidden). Parent ellipsis markers and the edit control stay after the task text (not at the far right).
- dev: Clicking a task to open/highlight no longer fails with `Can't find variable: Editor` / `HTMLView` when those NotePlan globals are missing mid-callback; falls back to openNote x-callback, and theme/shared-data helpers skip cleanly instead of throwing.

## [2.5.0.b5] 2026-09-16
- Dev: Merge main through Dashboard 2.4.6 (Overdue "move all to today" fix, auto-install dependsOn Shared Resources; prior 2.4.5 Shared tag/mention cache work).

## [2.5.0.b4] 2026-09-10
- New: Add task / checklist dialogs (Today, Week, etc.) pre-select Under Heading by near-match to the active Perspective name, otherwise the first real heading (not top-of-note / insert-new pseudo options).
- New: Display Density setting (Normal / Compact). Compact tightens vertical spacing between items and truncates item text at half the Normal length (70 vs 140 characters).
- Change: Top-bar Refresh, Hard Refresh, and Perspective dropdown share the same control height, with text/icons set 1px higher.
- Change: Refresh icon spins during first generation ("Generating") as well as during refresh.
- Fix: Perspective dropdown menu no longer shows a needless horizontal scrollbar (width:100% options plus horizontal margin/padding overflow).
- Change: Horizontal overscroll bounce disabled. Vertical bounce applies only to Sections (header stays fixed).
- Change: Main window and Perspective dropdown scrollbar thumbs use `--bg-alt-color`.
- Fix: Generating no longer sticks after open when ForceInitialLoad is on - defer relative-dates Calendar bridge until after `firstRun` clears, and clear `firstRun` before done-count recount on that path.

## [2.5.0.b3] 2026-09-08
- Fix: If a task cannot be opened/highlighted from Dashboard, refresh that section and say so in the toast. The refresh now runs before the toast, so the banner cannot interrupt it.
- Fix: WebView week lookups keep Calendar.weekNumber when startOfWeek/endOfWeek return empty objects (HTML bridge Date serialization), reconstruct week boundaries from firstDayOfWeek, and no longer warn on every relative-week offset.
- Fix: Space and Note pickers in Add a new task no longer flash open then closed when you click blank dialog area above the fields, and no longer reopen when dismissing the list.
- Change: SearchableChooser dropdown max height is 220px (`CHOOSER_DROPDOWN_HEIGHT`).
- Fix: Note chooser calendar popup stays on-screen (auto-aligns to the left of the button when it would clip the right edge).
- Change: Note chooser calendar date cells use the same rounded-square day style and spacing as the task-edit calendar picker.

## [2.5.0.b2] 2026-08-28
- New: Priority note-index cache so the Priority section can avoid a full scan on warm refreshes. On by default (`FFlag_UsePriorityCache`); falls back to full scan and schedules a background rebuild when the cache is missing. Commands: `generatePriorityNoteIndexCache` / `updatePriorityNoteIndexCache`.
- dev: WebView week relative dates now use async `getNPWeekDataBridged()` (awaits Calendar Thenables) instead of moment fallback at startup. Lazy `relativeDatesISO` cache refreshes after Dashboard mount.
- dev: Fix potential duplicate WINS section rows when stale pluginData persists synthetic section.
Strip SYNTHETIC_SECTION_CODES before injectSyntheticWinsSection builds Wins from calendar sections.

## [2.5.0.b1] 2026-08-27
- New: Interactive Processing on Active Projects and Projects to Review (`>> N` walks project rows; PROJACT allows back-navigate, PROJREVIEW forward-only; Start Reviews unchanged).
- Dev: Consolidate shared section-row CSS (`.sectionItemRow`, `.sectionItemContent`, `.itemIcon`) into `ItemRow.css`; remove duplicate `TaskItem.css` / `TasksFiltered.css`.
- Dev: Bring Reminder edit / Convert to Task / `ITEM_ORIG_SECTION` refresh and related 2.4.2–2.4.3 work from main onto the 2.5.0 branch.
-->
## [2.4.6] 2026-09-16
- Fix: "Move all to today" on the Overdue section not working with setting ''. (Thanks @TiffSunbacon101 for helping track this one down.)
- Change: Now automatically downloads the required 'Shared Resources' plugin version if it can, before warning user.


## [2.4.5] 2026-09-16
- Dashboard is now responsive while the tag/mention cache is being rebuilt (on Mac).  Dev: Through the cache (in np.Shared) now using `runOnAsyncThread` method.
- Dev: Declared `plugin.dependsOn` for Shared Resources plugin (>= 1.2.0). It will now verify this and stop with a message if missing.

## [2.4.4] 2026-09-15
- Dev: Tag/mention cache now lives in **Shared Resources** plugin, with per-plugin registration. Saving a Perspective updates only Dashboard's slot (union of all perspectives' `tagsToShow`) and no longer wipes items other plugins have registered.
- Fix: Improved performance of Refresh if there are 2 or more Tag/Mention sections enabled. dev: No longer regenerates every Tag/Mention section once per visible tag (N^2 operation). Duplicate `TAG` codes are collapsed because one `TAG` already means all wanted tags.
- Dev: Removed feature flags `FFlag_UseTagCache` and `FFlag_UseTagCacheAPIComparison`. Tag/mention cache is always used when available; API fallback remains only when the cache does not yet cover that tag.
- Fix: Adding a new tag/mention no longer rebuilds the tag cache twice (register now schedules; Dashboard runs generate once after refresh).

## [2.4.3] 2026-08-28
- New: Reminder edit dialog Actions row has "Convert to Task" (second control) to convert a reminder into an open task prepended to today's daily note, then delete the Apple Reminder. Carries notes (in parentheses), location as `@mention`, `>date`, `at HH:MM`, and priority markers when set.
- Dev: Task and Reminder dialogs can now use a logical `ITEM_ORIG_SECTION` in `sectionCodesToRefresh` (resolved from the open item's section at click time) instead of always prepending the source section. This reduce unnecessary refresh work.
- Fix: Remove a few places where `.md` is hard-coded, and use user's file extension instead.

## [2.4.2] 2026-08-24
- Change: Reminder edit dialog now supports editing the reminder text, notes, and due time inline (Update / Enter), plus day-scale reschedule shortcuts, calendar picker, and Unsched. Setting a time on an undated reminder schedules it for today. Dialog width is fixed per viewport (wider than before). Bell icon in the dialog title uses the reminder list colour.
- Change: Switching Perspective no longer shows the "Switching perspectives" spinner, and uses an incremental paint, rather than waiting until all sections are ready to display. dev: It sets `firstRun` so the header Refresh control shows "Generating" (same as initial load). It wow uses an incremental merge (`incrementallyRefreshSomeSections`) not `batchReplaceSections`. But alter `PERSPECTIVE_SWITCH_USES_REPLACE_METHOD` to change this back.
- Change: Add support for more sorts of non-standard fonts from user-specific themes
- Fix: Renaming a Perspective now persists the updated `perspectiveSettings` array to settings.json (same immutable save path as Save/Switch Perspective).
- Fix: Saving Dashboard Settings no longer coerces off (`false`) switches to empty string, which had forced a full section refresh when changing unrelated options (e.g. Interactive Processing transitions).
- Dev: Cleared remaining Flow errors under `jgclark.Dashboard/src` (reminder update params, perspective scope compare, IP item types, settings value helper, bridge locals).

## [2.4.1] 2026-08-21
- New: Edit icon on reminder rows opens a new dialog that supports complete, delete, and open in Reminders.
- New: Interactive Processing now supports Apple Reminders (mixed into calendar/Overdue sections), and a new IP button on the Reminders section. (#779 raised by @dwertheimer)
- Fix: Interactive Processing / task dialog no longer shows an error banner when Update or Enter is used without changing content. Other actions (complete, reschedule, etc.) now keep their intended action and apply an edited content change first when needed. (closes #778 raised by @dwertheimer)
- Fix: Inline calendar events now render properly in tasks

## [2.4.0] 2026-08-20
Just the Headlines:

### New sections
- Active Projects - open projects from Projects & Reviews, with next actions; existing Projects section renamed to Projects to Review
- Wins - optional section for top-priority tasks (default >>) drawn from enabled Calendar sections
- Apple Reminders - open reminders across relevant sections; complete / delete / add; click to open in Reminders; priorities supported; de-dupes reminders that are imported as tasks.

### Projects & Reviews integration
- Progress comments and next actions on project rows
- Complete / cancel next actions in project sections (Active Projects round-trips for an updated next action)
- Start review button and latest progress in the Project dialog
- Stronger two-way sync with the Projects & Reviews plugin

### Calendar / time
- Timed Items - timeblocks and timed reminders in one section (title adapts)
- Headings can appear in the current time-block / timed-items area
- Neater time and scheduled-date chips (clock / calendar lozenges)

### Task & note workflow
- Add Task to note from Today / Week section headings
- Search works with Search Extensions v2 or v3
- Per-note display priority via frontmatter note-priority-delta

### Spaces & windowing
- (Team)Spaces awareness - include Private and/or Spaces per Perspective; clearer Space display in note links
- Open Dashboard in the main window or a split view (as well as a separate window)
- Better iOS / iPad support (main window where available, sidebar plugin preference)

### Display polish
- Note links as tinted lozenges (folder de-emphasised; frontmatter icon / color)
- Mid-task note links use shorter labels and frontmatter icons
- Tag/mention cache used by default (faster TAG sections)

+ Some significant performance improvements, particularly if you use the Projects & Reviews plugin as well.  And lots of bug fixes.

## [2.3.3] 2025-12-04
- new 'Year' section available
- change order of display of tag sections to the order they are defined in the settings, not alphabetical.
- dev: removed `sectionNumStr` throughout, now using `sectionCode` instead
- remove + icon on the "Showing all N items..." message line

## [2.3.2] 2025-12-02
- fix display when there are no priority items shown.

## [2.3.1] 2025-12-01
- fix for possible loss of settings error seen by @Jim when upgrading
- dev: updated default handling for dashboardSettings and perspectiveSettings

## [2.3.0] 2025-11-30
### New
- support for (Team)Space notes in all Dashboard operations
- new % complete pie charts in Section areas for Calendar notes
- you can now change the displayed order of Sections, using a new panel in the Settings window. This is set per Perspective (if used). It can be reset to the default sort order.
- new setting "Do 'Move all items' buttons only move shown items when filtering?"
- new setting 'Include #tag/@mention(s) scheduled to future dates?' (default: false)
- new setting 'How to show progress in Calendar sections?'. If set to 'number closed', then the number of tasks completed in that note will be shown in the section heading area. If set to 'number open', then the number of tasks still open will be shown instead. Or can be set to 'none'. (Default: 'number closed'.)
- new **/backupSettings** command
- added little circles for task completion in section headings, and tweaked the text after it

### Changes
- big speed up of #tag and @mention sections (at least after the first call; it creates a cache in the background for new tags and mentions)
- when the "filter out lower-priority items" is on, this now calculated across all sections, not just each one independently. 
- show Tag/Mention sections that have no items
- hide Referenced calendar sections (e.g. ">Today") that have no items to show
- the label that says there are hidden items now includes "(click to show all)" text to make it clearer how to turn off the filter for that section.
- the Overdue section now shows the number of overdue beyond the 'lookback N days' setting limit, if that's applied (requested by @tastapod)
- a backup of Dashboard settings is created whenever installing a new version
- when using "Move to Note" task action, if the note starts in a Calendar note, and is moved to a Regular note, then that >date is added.
- completing, cancelling or updating an item will also now immediately update the same item if it is shown in a different section (e.g. Yesterday and Overdue).
- change de-duplication of sync'd lines to now favour showing the one in the Regular, not Calendar, note
- the Priority and Overdue sections now apply the 'Apply to sections under Calendar note headings' sub-setting of 'Ignore items in notes with phrase(s)' where set
- lots of visual polish

### Fixed
- fix incorrect display after Unscheduling a task
- fix to Refresh button continually showing 'Generating' long after it should.
- fix to display of hashtags and mentions with included hyphens or underscores
- several fixes to display of URLs
- lots of other small fixes


## [2.2.1] 2025-04-16
### Changed
- You can now order results in Tag and Overdue sections by due date, as well as by the existing options (for @LauraH)
- Tweak layout of text & stop overscrolling behaviour under an open dialog

## [2.2.0] 2025-04-11
### New
- Search section. Click on the new icon in the header and a small search bar opens up, where you can type a term to search for open tasks and checklists in regular or calendar notes. This uses the extended syntax from my separate [Search Extensions plugin](https://noteplan.co/plugins/jgclark.SearchExtensions/) to allow more complex searches than NotePlan natively allows.  The Search Section stays until either you manually refresh the dashboard, or you click the close `[x]` button. This means you can edit the items like any other section contents, and also use Interactive Processing.
- new `externallyStartSearch` x-callback for this, with arguments: 
  - search terms string
  - search over 'calendar', 'project', or 'both' (optional, default is 'both')
  - ISO start date for calendar notes (optional, default is empty)
  - ISO end date for calendar notes (optional, default is empty)
- add easier x-callback 'showDashboard' command alias
- allow CalendarPicker to be opened when ⌘-clicking the task edit or project edit icon
- add ⌘-click option to 'All -> Tomorrow' and similar buttons which temporarily toggles between what is your normal set mode ('move' or 'schedule').
### Changed
- the 'add task to any date' button in the Today section area has moved to the Header bar and is now an 'add task to any (calendar or regular) note'.
- many small improvements to display, layout and tooltips
- removed '<<carry forward>>' as a possible heading from the 'add a new task/checklist' dialog
### Fixed
- when using 'All -> Tomorrow' and similar buttons, stop trying to move child tasks, which raises errors, as they've already been moved with their parents
- workaround for child tasks not behaving correctly on iOS
- Made workaround for `undefined` value of NP timeblockTextMustContainString preference.

<!-- Removed 2.2.0 alpha and beta details -->

## [2.1.10] 2025-02-16
### New
- When you move/schedule an item from one note to another, there are two additional workflows:
  1. if you want the current hierarchy of headings to be maintained in the new note (if they aren't already present), you can now use special setting `<<carry forward>>` in 'Section heading to add/move new tasks under'.  For example, if the item to move is in section `### Project VENONA` which in turn is under heading `## Work`, then `## Work` and `### Project VENONA` will be inserted first, if they aren't already present. (For @jgclark)
- 2. now if you set the 'Heading level for new Headings' setting to `0`, that tells the Dashboard to only create the wanted heading if it isn't already present in the destination note. (For @dwertheimer)
### Changed
- Whole Dashboard a little quicker to generate, particularly in the case of notes with many parent/child items.
- The Tag section(s) are now about twice as quick to generate, and if there are multiple ones to show, they start appearing more quickly.
- The Tag section(s) now show "first X of Y items", not "X items".
- Moved the Tag/Mention section settings higher up the list of settings, to come straight after the 'What to Include and Exclude' section. Also improved the description.
### Fixed
- Fix '>Yesterday' section not appearing (thanks, @MC-1848)
- Fix the referenced sections not being removed when 'Show referenced items in separate section' is turned off
- Fix (re)scheduling items when the Heading setting was set to '<<top of note>>' (thanks, @dwertheimer)
### Dev notes
- Speeded up `isAChildPara()` by using `children()` once instead of calling it multiple times. This is called by `makeDashboardParas()` which is used in all generation.
- Restructured makeDashboardParas() and found it could be a lot quicker as a result. I don't understand this, but it's a bonus.

## [2.1.9] 2025-02-08
### Changed
- Larger tap targets for buttons on iOS/iPadOS
- on iOS: Added 'Move all' and 'Interactive Processing' buttons to the Section heading, but removed the 'New Task' button from the edit  dialog (as it can't work there).
- Updated '/generate diagnostics' command to write to a note in the root folder
### Fixed
- Added workaround for slow API response with particularly large notes

## [2.1.8] 2025-02-05
### New
- Added a '+ New Task' button to the end of the Task edit dialog. This effectively runs the '/quick add task under heading' command (from Quick Capture) which allows you to add a new task in any note under any heading without having to leave the Dashboard.
- When you switch to a new Perspective, Dashboard now tells Projects & Reviews plugin (if it is already open) to update.
- New '/generate diagnostics' command to make it easier in future to diagnose problems, as there are so flipping many settings to understand.
### Changed
- When clicking on a Section Title or a note link (which opens the relevant note in the Editor), the Editor is now brought to the front.
- Some colour changes to bring more in line with NP's app sidebar.
- If you have enabled the Timeblock section on, it will now show/hide relevant new timeblocks much more quickly.
- The Edit All Perspectives table now has subtly shaded alternate rows
- The window starts up saying 'Generating' not 'Refreshing'
- Improved text in Projects section heading
- Updated passing of data from Projects & Reviews plugin (v1.1) to Dashboard.
### Fixed
- Issue with 'Last Week' section taking a long time to appear (big thanks to @jpr1972 for tracking it down)
- Issue with 'Last Week' section not working if 'Show referenced items in separate section' was turned on
- Regression with task counts not reducing when completing items
- Issue affecting @MC-1848 with timeblocks (thanks for patiently helping us track it down)
- The 'Add a task' dialog box dropdown menu for Heading was clipped

## [2.1.7] 2025-01-30
### Changed
- Perspectives: if you have 'Apply to sections under headings in Calendar notes?' turned on, this now applies to all the preceding headings up the H5->H1 hierarchy for that line.
- task and project edit dialogs now can be closed by clicking outside the window
- setting 'Automatic Update frequency' renamed to 'Automatic Update interval'
### Fixed
- issue after project edit dialog opened

## [2.1.6] 2025-01-27
### New
- if a task is marked complete, and it has a `@repeat(date)` (using the Repeat Extensions plugin) then it will now automatically generate the new repeat. (This works around a limitation in the API where the usual trigger doesn't fire.)
### Changed
- when you click on a task/checklist line in the Dashboard window, it will highlight that line in the open NP Editor, and now bring the NP window to the front.
- allow all current timeblocks to be shown, not just the first
- styling improvements in Edit All Perspectives... window and various dialogs
### Fixed
- an extra item could stop being displayed when the item before it was marked as complete
- timeblocks in list items ignored if also filtering out checklists

## [2.1.5] 2025-01-21
### New
- when moving an item to a different note, and the item contains a scheduled date, it now offers to remove the date (suggested by @drb)
### Fixes
- fixed regression when (re)scheduling an item (thanks, @SneakAttack)
- fixed timeblock still appearing on completed items (thanks, @MC-1848)
### Dev notes
- changed doMoveToNote to finish with REMOVE_LINE_FROM_JSON not UPDATE_LINE_IN_JSON
- refactored REMOVE_LINE_FROM_JSON to happen in `processActionOnReturn()` not `updateReactWindowFromLineChange()`. This simplifies things a bit. @DBW please review to make sure I'm not doing something silly here.
 
## [2.1.4] 2025-01-19
### Changes
- the 'Edit All Perspectives' dialog now shows a modified Perspective as well as the unmodified version of that Perspective, plus options to 'Save' or 'Revert' those changes.  (Feedback welcome on this.)
### Fixes
- fixed Interactive Processing dialog failing
### Dev notes
- Remove vestiges of showModal() using <Modal> component instead
- Changed some <div>s to be <header>, <main> and <section> instead -- should provide better accessibility, and recommended by ARIA
- Fixed Feature Flags not being saved.

## [2.1.3] 2025-01-16
### New
- the task dialog box is now a bit smarter: it won't display 'this month' when the item is from the monthly note, but will give 'next month' option instead. Similarly for items in 'This week' and 'This Quarter' sections.
### Changes
- made the message to user more useful on (valid) occasions where Dashboard can't update something because its recently changed in the underlying note
### Fixes
- fixed regression that stopped 'hide checklists' from being honoured in some parts of the display
- the 'current timeblock' could stop being displayed too soon
- fixed settings from the Filter dropdown menu getting out of sync
- fixed special '<<top of note>>' option in setting 'Section heading to add/move new tasks under' not being handled properly (thanks, @dwertheimer)
### Dev notes
- I realised that some of the logic for what to display and not is spread out in several places, making it difficult to reason with and test. So I've moved a checklist filter out of ItemGrid up to Section level (through its useSection... effect) which has much more logic about how to filter and display this.

## [2.1.2] 2025-01-13
### New
- Spinner after final section to indicate when a Perspective is still changing
### Fixes
- Today section not showing up before a settings change
- fix perspectives where some tags were being shown even though they were not included in the tagsToShow setting for the current perspective
- settings description for max items to show
- fix ESC key on PerspectiveSelector non-perspective options
- hide Interactive Processing button in Projects section (will be introduced later) (thanks, @Wook5000)
- fix 'Last Week' section not refreshing after clicking 'All->This Week' button
- spacing after folder names in referenced links

## [2.1.1] 2025-01-06
### New
- time blocks are now found in regular notes that reference to today (e.g. `>2025-01-04 at 11:00`) as well as calendar notes
- new 'show Today' toggle, as you can now choose to hide the Today section. [This is in preparation for future changes.]
- new '/test Perspective filter' command in case we still need more logging
### Changed
- eliminated some background refreshes -- feedback wanted on whether any sections are not fully up-to-date straight after an automatic or requested refresh
- removed "Add new Perspective", "Delete Perspective" and "Update current Perspective" commands, as they're now more easily used in the Perspective dropdown menu.
### Fixed
- some open tasks were being included in a Perspective when they shouldn't have been excluded by folder (thanks @ormler, @dwertheimer)
- fixed the Tomorrow Section sometimes not showing
- fixed the (re)schedule actions (e.g. "+1d", "+1w") in the task dialog box not firing in regular notes that are referenced to >today
### Dev note
- cut down logging
- commented out `updateReactWindowData()`
- removed unused version of `getInitialDataForReactWindow` and renamed what we are using to this same name
- testing deactivation of `START_DELAYED_REFRESH_TIMER`

## [2.1.0] 2024-12-31
A major effort by @jgclark and @dwertheimer over the last 5 months. There are lots of new things, particularly **Perspectives, that allow you to switch very quickly between different complete sets of settings**.
### New
- new settings to control what items/folders/sections are shown and what is ignored in a Perspective.
- new Perspectives dropdown menu that allow you to switch very quickly between different complete sets of settings
- this menu also has commands to 'Save As...', 'Delete...', 'Rename...', 'Copy to...' and 'Edit all...' Perspectives
- new "/Add new Perspective", "/Delete Perspective" and "/Update current Perspective" commands
- new `setPerspective` x-callback to use from outside NP
- new 'Current Time Block' section at the top of the window, that only shows if the current time is within a time block defined in your daily note.  (Note: This honours the 'Text must contain' setting in the main NP Todo settings pane.)
- new 'Last Week' section and related 'All -> This Week' button
- new 'Add a new task to future note' button on Today Section, which allows you to pick any date for the future task
- added support for 'child' items of tasks:
  - child items are now indented like in the NP Editor
  - an item with children is now shown with a new 'ellipsis' indicator at the end of the item
  - when moving/scheduling items, any child items are moved/scheduled as well.
  - the 'All -> Today' and 'All -> Tomorrow' buttons now don't try to move child items on their own, but only as part of the block with their parent.
- child tasks are now ordered following their parents, when sorted by priority
- now there is a 'Show completed task count?' setting which can be turned off.
- now uses the user's 'Editor Font Size' setting to determine the base font size for the Dashboard -- and so can be changed up and down quite easily -- rather than only using what the Theme defines.

### Changed
- speeded up data generation significantly in some places (particularly refreshes), and everything else should feel snappier
- parent items now show a '・・・' indicator, like NP does
- child items are now indented like in the NP Editor
- in the item dialog, there's now a note if an item has children
- Turn off 'Referenced' Calendar sections if they have no items to display.
- the "Ignore items in calendar sections with these term(s)" are now checked case-insensitively
- the completed task count is now smarter and quicker at operating, and covers tasks completed in notes not shown in the current Dashboard sections.
- turned off underlining on the 'take a break' message lines, and added colouring of it from your theme's completed task colour
- Week/Month/Quarter sections now show a compact line so that their respective add buttons will show, even when there are no open task/children items to show.
- improved details in title of project dialogs
- changed order of skip buttons in Interactive Processing dialog
- new type of dialog to replace the command bar for adding new tasks/checklists, and some other operations
- the layout has been polished up in lots of places
- removed setting "Add dashboard auto-update trigger when dashboard opened?" ('autoAddTrigger')
- changed callbacks to be showDashboard, showSections and showPerspective. E.g.:
  - `noteplan://x-callback-url/runPlugin?pluginID=jgclark.Dashboard&command=showDashboard`
  - `noteplan://x-callback-url/runPlugin?pluginID=jgclark.Dashboard&command=showPerspective&arg0=Work`
  - `noteplan://x-callback-url/runPlugin?pluginID=jgclark.Dashboard&command=showSections&arg0=DT,DO,@home`

### Fixed
- worked around an API limitation so that you can add tasks/checklists to future calendar notes that don't exist yet.
- fixed some items not being found when referenced to weekly notes
- add time to @done(...) when "completing then"
- fixed spinner icon not spinning
- projects that are paused are now not shown in the projects section
- changed Interactive Processing icon to not imply 'refresh'
- fixed various things related to truncated display of long tasks, particularly those with bare or Markdown-style URLs
- improved ordering and descriptions of some of the settings
- removed warning if Project & Reviews plugin is not installed

<!-- Removed 2.1.0 beta details -->

## [2.0.7] 2024-10-23
### New
- new 'All -> Next Week' button in Week section. 
- clicking on 'there are X items hidden' message lines now turns off filtering in all sections<!-- from 2.1.0.a9-->
- added version number to end of Settings dialog<!-- from 2.1.0.a12-->

### Changed
- under-the-hood changes to match Project + Reviews Plugin v1.0 release.
- stop check dialogs on "Move all ..." operations on iOS/iPadOS, as they stopped them working<!-- from 2.1.0.a11-->
- changed Interactive Processing icon to not imply 'refresh'<!-- from 2.1.0.a11-->
- add time to @done(...) when "completing then"<!-- from 2.1.0.a12 -->

### Fixed
- fixed edge case when filtering lower priority items from the display
- fixed typos in "Move all to today" dialog<!-- from 2.1.0.a11-->
<!-- fixed spinner icon not spinning<!-- from 2.1.0.a11, but not working for some reason here -->

## [2.0.6] 2024-09-06
### Changes
- new setting "When (re)scheduling an item, also show it as a scheduled item in main Editor?". If set on then it uses the `[>]` marker in the underlying Markdown which is shown with 🕓 in the main Editor. By default this is on, to match the standard behaviour of NotePlan's UI. (requested by @tophee in issue 589)

### Fixed
- Fixed full generation sometimes having Project rather than Priority section<!-- from 2.1.0.a8 -->
- Removed double generation of Tag sections in getSomeSectionData()<!-- from 2.1.0.a8 -->
- tighten up removal of priority indicators, to only happen at the start of a line's content<!-- from 2.1.0.a5 -->
- now won't display buttons in the Section header if there are no items to work on. (However, the 'add' buttons in the calendar sections are still shown.)<!-- from 2.1.0.a5 -->
- Fixed project progress 'pie charts'  layout issues, and added them in to the project dialog header.<!-- from 2.1.0.a9 -->
- multi-part hashtags now display properly (thanks for tip, @lbednarski)

## [2.0.5] 2024-07-30
- some layout tweaks in the main Settings dialog
- fix to 'All -> Today' button action in Overdue section (thanks, @Oldielajolla)

## [2.0.4] 2024-07-23 unreleased
- new 'Priority' section for all items with a priority marker (>>, !!!, !! or !) (for @lbednarski). Note: this will be slow to generate, as it can't use any of NotePlan's internal caches.
<!-- Note: I'm not sure that deduping between sections is working as it should -->
- fixed setting 'Add folder name in note link' not working
- updated some of the icons in the section descriptions

## [2.0.3] 2024-07-19
- fixed filter dropdown menu placement issue
- fixed Today section description when there are no open tasks left
- added greyed-out 'save & close' button when opening settings dialog
- added some constraints to number fields in the settings dialog
- fixed tooltips hidden by window header
- tidied up other z-index-ing

## [2.0.2] 2024-07-16
- fixed 'All Overdue -> Today' button not working (thanks for the report, @Oldielajolla)
- fix to auto-refresh
- fix to stop 5s refresh in DEV mode
- improve wording around number of open items in section descriptions
- small layout tweaks when on a narrow screen
- reverted the Filters dropdown menu to be single column while we work out why 1 user is having trouble with 2-col layout.

Note: I intend to remove the "Add dashboard auto-update trigger when dashboard opened?" setting and functionality in a future release. It is much less needed now Dashboard can auto-refresh after a given number of minutes.

## [2.0.1] 2024-07-15
### Added
- new x-callback **setSetting** command to change a single Dashboard setting.
- new x-callback **setSettings** command (plural) to change multiple Dashboard settings in one call.
- new **/Make Callback from Current Settings** command that copies the current setting as a URL or a markdown link to the Clipboard.
- dbw: remove "tooltip" prop for featureFlags
- dbw: remove DEV limitation on 5s refresh
- dbw: fix edge case bug on ReactSettings and saving/reading from plugin.settings
- fix issues with logSettings not saving/reading properly and not showing DEV FFlag menu

### Changed/Improved
- made the Filters dropdown menu a two-column display (except on narrow screens)
- removed most settings from old setting system
- removed "edit settings (for iOS)" command, as not needed
- improved spacing and ordering of heading, and made tapping heading elements easier on iOS
- other UI tweaks
- improved communication between Projects and Dashboard plugins
- (under-the-hood) add quite a lot of logTimer() calls, and added a new setting for it to both old and new setting systems
- (under the hood) complete refactoring of settings data structures under the hood

### Fixed
- fix task completion timestamps using GMT not local time (thanks, @mjd9ball).
- updating the Project List (in Projects & Reviews plugin) now refreshes the Project section in the Dashboard again.
- fixed Project item display when project in root folder
- a newly-added Project progress line will now be shown in the main window

## What's improved in v2.0?
### New
- The different sections are now generated or refreshed progressively, so the first sections appear more quickly. When refreshing the display, the dashboard is smarter and will only update the necessary sections, displaying indicators next to the section items as it does so.
- Auto-refresh: by default the Dashboard will now automatically pick up new/changed tasks in NotePlan after it has been idle for 15 minutes (configurable). This means that you probably no longer need to add a trigger to the notes with tasks you're completing/changing frequently.
- New Processing button that opens up the Task Edit dialog showing the first item in the section. When you click on an action button it then updates to show you the next item, and so on. In this mode there's an extra 'forward' button that lets you leave that item where it is.
- Can now show multiple tags/mentions, by specifying them in the setting separated by commas
- New Filter dropdown that allows you to quickly toggle on or off all the main display settings, including which sections to show -- moved from the Preferences Pane
- New Settings button which opens a window that has the rest of the more detailed settings for the plugin -- moved from the Preferences Pane
- In the task dialog box, added a couple of new controls, including the 🗓️ control which opens up a date picker to allow picking any date to move a task to
- In the project dialog box, added:
  - a new 🗓️ control which opens up a date picker to allow picking any date to schedule the next project to
  - new "Complete Project", "Cancel Project", "Pause Project" buttons, that each mimic the same command from the Project & Reviews plugin
  - now shows the latest 'Progress' comment for a project, and a button to add a new comment.
- When the NotePlan Theme is changed (manually or automatically), the Dashboard window will automatically pick this up on the next refresh.
- ^-click (ctrl-click) on an item's status icon now deletes the item entirely (after a check with the user).
- Added an x-callback to allow specifying which sections you want to see. For details see README.
- Note: some of the buttons are hidden when running on iOS or iPadOS because of limitations in the environment the Dashboard runs in. We are hopeful these will be removed in time.

### Changed
- Should now work better on iPhones and iPads
- Removed the separate limit on number of Project items shown; it will now use the main limit setting (if set).
- The 'Update Overdue section when triggered?' setting has been removed, as it is no longer needed with the smarter data generation
- Removed the keyboard shortcuts to toggle sections, as there is the new Filter quick menu.
- The count of tasks done today now includes those completed in project notes, not just from the calendar sections shown. Note: this requires having the NotePlan setting 'Todo > Append Completion Date' setting turned on, as otherwise we can't tell when a task is finished. (As @done(...) dates don't get appended to completed checklists, it's not possible to count completed checklists.) To save space, this is not shown on iOS devices.

### Fixed
- a task in today's note "* a task >today" doesn't show up on today's dashboard
- tasks in future notes showing up in #tag section
- synced copies dated for today were duplicated
- "Dashboard: update plugin settings" command not working (reported by @todd9252 on v1.2)
- other bug fixes
