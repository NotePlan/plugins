# Tidy Up Changelog

See Plugin [README](https://noteplan.co/plugins/np.Tidy) for full details on the available commands and use from callbacks and templates.

## [1.23.0] - 2026-11-30 @jgclark

- new **/List duplicate headings** command: creates/updates a note listing notes that repeat a heading inside the same section. (Two identical H2s under the same parent count. Two identical H3s count only when they sit under the same H2. The same heading under two different parents does not count, including when those parents share a name. Blank headings are skipped. Headings after `## Done` or `## Cancelled` are ignored.) For each duplicate pseudo-buttons are given to **Open** or **Combine here.** Master command "/Tidy Up" can run it when "Run '/List duplicate headings' command?" is turned on.
- fix: **/Move top-level tasks to heading** now also moves any empty bullets indented under a task, rather than leaving them behind. dev: now uses new helper `getAllChildrenOfPara()`, rather than `Paragraph.children()`.

## [1.22.1] - 2026-11-18 @jgclark

- fix: regression in `/Generate @repeats in recent notes` where Repeat Extensions was not honouring "Delete completed item?" when on.
- fix: `/Generate @repeats in recent notes` now always closes its progress dialog. dev: It stayed on screen because Task Sorting called `Editor.save()` on the background thread and never returned.

## [1.22.0] - 2026-11-04 @jgclark

- new **/List embedded media problems** command: lists local embedded image or file links whose file is missing, and `{note}_attachments` folders that exist but have no working link. The results note explains what the plugin API cannot see (it cannot list files inside a folder, so an empty folder and a folder of unlinked files are the same row; deleted notes' leftover folders and Teamspace notes are skipped). Each row has **Open note**. Missing links have **Remove link**, and the section has **Remove all links**. **Remove folder** moves the whole folder to the trash, including a Calendar attachment folder (`moveNote` with type `Calendar`). On macOS, rows whose folder exists also have **Show in Finder**, when the scan can learn the storage path from an absolute attachment link.

## [1.21.1] - 2026-10-25 @jgclark

- fix: Several list/scan commands could appear hung at a progress update, because each update switched to the main thread and never returned to the background thread.
- fix: Several list/scan commands ignored `runSilently` for the loading dialog (so a template/x-callback with `runSilently:true` still showed a spinner), and some long scans had no useful progress. Conflict/duplicate/title/stub/doubled scans use a single pass with progress updates where needed.

## [1.21.0] - 2026-10-17 @jgclark

- new **/List title problems** command: creates/updates a note listing notes whose title is `---` (often from invalid frontmatter) and notes whose frontmatter `title:` does not match the H1 on the first line of the body. An H1 that contains a template tag (for example `<%- prompt(...) %>`) is not reported. Notes whose title contains `|` are listed separately, with **Open note** and **Fix** buttons, plus a **Fix all** button under the explanation. Fix replaces each `|` with `-`, including when the first H1 is not the first line of the body. **/Tidy Up** can run it when "Run '/List title problems' command?" is turned on. 
- change: Longer clean-ups keep the app more responsive on NotePlan 3.21.3+. dev: Heavy scans run on a background thread. Earlier versions keep the previous background behavior.
- change: '/Remove empty elements' removes a blank line between frontmatter and the H1.
- fix: '/Clean up note filenames' could not be called, because `cleanUpNoteFilenames` was not exported from the plugin entry point.

## [1.20.4] - 2026-10-16 @jgclark

- fix: "List conflicted notes" command failing to honour the setting for the name of the note.
- fix: '/Tidy Up' ran '/List conflicted notes' and '/List duplicate notes' under each other's switches.
- fix: '/Remove empty elements from recent notes' skipped regular notes after the 'Also cover recent Regular notes?' setting was removed.
- fix: '/Remove @done() markers' and '/Remove time parts from @done() dates' treated a recent-interval of 0 as "changed today", and their confirmations counted notes rather than markers.
- fix: '/Remove section from all notes' ignored the Exact / Starts with / Contains match setting.
- fix: '/List duplicated content' checked calendar notes shorter than 20 bytes.

## [1.20.3] - 2026-10-06 @jgclark

### Changes

- **Remove empty elements from recent notes** now processes recently changed regular notes, plus calendar notes only when the whole period is already in the past. Today, this week, and the current month, quarter, and year are therefore skipped.

## [1.20.2] - 2026-08-11 @jgclark

### Changes

- **Remove empty elements from recent notes** command now only processes current and past calendar notes. Future-dated calendar notes are always skipped (today's note is still included). Regular notes (if enabled) are unchanged.

## [1.20.1] - 2026-08-03 @jgclark

- **generate @repeats...** command now picks up new "concrete dates" feature in extended `@repeat()`s (from Repeat Extensions plugin)
- fix to '/Remove orphaned blockIDs' not honouring 'run silently?' setting

## [1.20.0] - 2026-07-30 @jgclark

### New

- new **/Cancel incomplete tasks in a folder** command: for a chosen folder and its subfolders, counts incomplete tasks and checklists in regular notes, shows a strong warning, and then (if confirmed) bulk-cancels them. Optional `folderToStart` parameter for template/callback. Teamspace notes are skipped. Useful after importing notes. (Addresses core ask in #746 for @darrengillman.)

### Fixed

- dev: removed a misplaced `openCalendarNoteInSplit` command object from `plugin.settings` that caused `plugin.settings[13] has no valid key; skipping` on every settings update. The command remains correctly registered in `plugin.commands`. (Closes #765; thanks @dwertheimer)

## [1.19.4] - 2026-07-20 @jgclark

- fix **/Move top-level tasks in Editor to heading** when called from the CommandBar when the heading argument was empty (incorrectly treated as a template invocation). Now uses the settings heading, or prompts with chooseHeading if that is also blank. (Closes #747; thanks to Ian Soper.)

## [1.19.3] - 2026-04-28 @jgclark

- fix to '/Generate @repeats in recent notes' command, which could cause crashes (Editor and onAsyncThread incompatibility)

## [1.19.2] - 2026-04-22 @jgclark

- fix to '/Generate @repeats in recent notes' command, which was failing on invalid lines from the API.

## [1.19.1] - 2026-04-14 @jgclark

- fix to '/Remove empty lines' command (thanks, @grdn)

## [1.19.0] - 2026-03-26 @jgclark

### New

- new **/Cancel incomplete tasks in a past year** command that, for a year of your choice, counts and logs incomplete tasks and checklists in past calendar notes (daily, weekly, monthly, quarterly and yearly), shows per-note-type and per-Teamspace counts with a strong warning, and then (if confirmed) bulk-cancels those items.

## [1.18.1] - 2026-03-20 @jgclark

- small tweaks to **/find duplicated content** command

## [1.18.0] - 2026-03-14 @jgclark

### New

- new **/Clean up note filenames** command: cleans encoded characters (e.g. `'` `—`) and invalid path characters (e.g. `\\` `/` `:`) from note filenames in a chosen folder and its subfolders. Optional `folderToStart` parameter for template/callback; if omitted, prompts for folder. Teamspace notes are skipped.

## [1.17.0] - 2025-11-22 @jgclark

### New

- new **/Remove empty lines** command, that removes *all* empty lines from the open note. This is useful when trying to tidy up content copied into NP from other sources.

### Changes

- **/Remove empty elements** will now work again on a regular (non-calendar) note.
- **/Remove section from all notes** now uses the 'Ignore future calendar notes?' setting, and now logs the notes that will be changed before running.

## [1.16.0] - 2025-11-17 @jgclark

### New

- new **/Remove empty elements from recent notes** command, that uses the same settings as the existing '/Remove empty elements' command, but applies over all recent Calendar notes. (Optionally you can include regular notes as well, if you turn on the new setting.) (For @dwertheimer)

### Changes

- The name of the existing  **/Remove empty blocks** command has been changed to  **/Remove empty elements** to better reflect what it does. 
- This now also removes empty tasks and checklists.

## [1.15.2] - 2025-11-01 @jgclark

- updates **/List duplicated content** command to refer to the related (but simpler) new feature added to NotePlan in v3.19.2.
- to align with that, the name of the command here is changed to **/List duplicated content**. (Note: this remains different to /List duplicate notes.)
- the command is now less sensitive, and includes a note if the content duplication is >80% (was 90% before).
- add note icons for notes generated by the **/List conflicted notes**, **/List duplicated content** and **/List duplicate notes** commands.

## [1.15.1] - 2025-10-14 @jgclark

- update **/File root notes** to improve menu display, particularly for Teamspace folders
- remove '/Remove section from recent notes' command from being available in the general "/Tidy Up" command, as it requires user input, and so can't run silently.

## [1.15.0] - 2025-10-12 @jgclark + @dwertheimer

- rather arbitrarily promoting this to v1.x, after 2.5 years :-)
- New command **/Remove empty blocks** which in the open note removes empty list items, quotations and headings, and reduces multiple empty lines to a single empty line.
- New command **/List missing daily notes** in last year
- new setting 'Ignore future calendar notes?' for **/Remove section from all notes** command
- improvements to **/List Doubled Notes** command

## [0.14.12] - 2025-10-12 @jgclark (unreleased)

- '/List duplicates' command now has better display of Teamspace notes, and checks against the special Archive and Template folders.
- '/List stubs' now doesn't check the special Archive and Template folders.

## [0.14.11] - 2025-09-09 @jgclark

- '/List stubs' command now has better display of Teamspace notes.

## [0.14.10] - 2025-09-03 @jgclark

- fix regression in '/Generate @repeats from recent notes' command.

## [0.14.9] - 2025-08-30 @jgclark

- rebuild to use updated code from Repeat Extensions plugin in **/Generate @repeats in recent notes** command
- update **/Remove blank notes** to gracefully handle Teamspace notes, which can't be removed (at this time).

## [0.14.8] - 2025-06-24 @jgclark

- updated **/Remove section from all notes** command to show how many sections it will remove, and also to use the 'Type of match for section headings' (`Exact`, `Starts with`, or `Contains`) and 'Folders to exclude' settings
- code refactoring

## [0.14.7] - 2025-02-18 @jgclark

- Stop lots of popups appearing when running **/Generate @repeats in recent notes** command (thanks, @kanera).
- The **/List stubs** command now understands line links (and so ignores the part of the link after the `^` character) (thanks, @ChrisMetcalf).
- Improved descriptions of some settings.

## [0.14.6] - 2025-02-16 @dwertheimer

- Minor fix to calling **/Move top-level tasks to heading** from a template

## [0.14.5] - 2025-02-15 @dwertheimer

- tweak **/Move top-level tasks to heading** to be able to be run from an xcallback

## [0.14.4] - 2024-12-18 @jgclark

- fix to allow blank Calendar notes to be removed by '/remove blank notes'.

## [0.14.3] - 2024-11-17 @jgclark

- Stop lots of popups appearing when running **/Generate @repeats in recent notes** command.

## [0.14.2] - 2024-09-25 @jgclark

- **/File root notes** command can now create a new folder as one of the possible options (for @dwertheimer)

## [0.14.1] - 2024-06-14 @jgclark

- Re-build following updates to Repeat Extensions, which this uses.

## [0.14.0] - 2024-06-07 @jgclark

- New **/Generate @repeats in recent notes** command generates any needed new @repeat() lines in all recently-changed notes. This is great for people using the extended @repeat() syntax of the separate [Repeat Extensions plugin](https://github.com/NotePlan/plugins/blob/main/jgclark.RepeatExtensions/README.md), who don't need to use triggers on notes, if they can run this instead every day or two.

## [0.13.0] - 2024-06-01 @jgclark

- **/List conflicted notes** offers side-by-side viewing of conflicted note versions (for regular notes) on macOS and iPadOS
- **/List conflicted notes** now clears out all copies of conflicted notes (and subfolders) from earlier runs of the command
- bug fixes when 'How many days count as recent?' setting is left blank

## [0.12.1] - 2024-04-09 @jgclark

- **/List conflicted notes** now covers Calendar notes as well (thanks, @dwertheimer)

## [0.12.0] - 2024-04-06 @jgclark

- **/List conflicted notes** can now write copy of the prior conflicted version of notes to special '@Conflicted Copies' folder, if new setting 'Save a copy of previous version as a separate note?' is turned on.

## [0.11.0] - 2024-01-02 @jgclark

- new **/List doubled notes** command that creates/updates a note that lists notes that potentially have doubled content (i.e. internal duplication).

## [0.10.0] - 2023-12-21 @dwertheimer

- modify topLevelTasks to include indented tasks
- fix bug in moving top level tasks

## [0.9.2] - 2023-12-15 @jgclark

- Updates the list of command aliases to suit changes in NotePlan 3.9.9.
- **/List conflicted notes** now includes the machine name in the note title it creates (available from NotePlan 3.9.9).

## [0.9.1] - 2023-09-15 @jgclark

- /List stubs now ignores its own output note when finding stubs.

## [0.9.0] - 2023-08-27 @jgclark

- new **/List stubs** command that creates/updates a note that lists all your notes that have note links (wikilinks) that lead nowhere.
- new optional setting "Folders to exclude for /List ... commands" that instructs the "/List stubs", "/List conflicted notes" and "/List duplicate notes" commands to ignore specific folders.

## [0.8.1] - 2023-08-26 @jgclark

- fixed bug that stopped **/File root-level notes** working for notes without a title

## [0.8.0] - 2023-07-18 @dwertheimer

- new command: Move top-level tasks in Editor to heading]
- fixed moving of files to proper folder name in Trash

## [0.7.0] - 2023-07-04 @dwertheimer

- new **/Remove >today tags from completed todos** command that removes the ">today" tag still attached to completed/cancelled tasks that means they keep showing up in Today's references every day forever. Does not touch open tasks.

## [0.6.0] - 2023-06-24 @jgclark

- new **/List conflicted notes** command that creates a new NP note that lists all your notes on your current device with file-level conflicts, along with summary details about them
- new **/Remove blank notes** command will delete any completely blank notes, or just with a starting '#' character
- improve display of duplicate notes that are empty
- improved/fixed display of progress dialogs

## [0.5.0] - 2023-06-12 @jgclark

- new **/List duplicate notes** command that creates a new NP note that lists all your notes with identical titles, along with summary details about those potential duplicates

## [0.4.0] - 2023-05-26 @jgclark

### New

- new **Remove triggers from recent calendar notes** command which removes one or more triggers from recent (but past) calendar notes. (This could be used as part of a daily or weekly Template.)
- new option "➡️ Ignore this note from now on" in the **File root-level notes** command, which populates the 'Root notes to ignore' setting for you. (For @dwertheimer.) Note: this only works from NP 3.9.2 build 1036 onwards.
- new **update plugin settings** command that can be run on iOS devices
- new setting "Run commands silently?". When running commands silently, they will run entirely in the background and not pop up dialogs to check or report success. Only turn this on when you're comfortable that the commands are doing what you expect. If you run in this mode, then details will be written to the Plugin Console at level 'INFO' instead.

## [0.3.0] - 2023-01-22 @jgclark

### New

- new **Tidy Up** command which runs as many of the the commands in this plugin as you wish, all in one go. (This could be used as part of a daily or weekly Template.)
- new **Remove orphaned blockIDs** command which removes blockIDs throughout your notes that no longer have sync'd copies. (Requested by @dwertheimer)

## [0.2.0] - 2023-01-19 (unreleased) @jgclark

### New

- new **File root-level notes** command which asks which folder you'd like each note at the root level moved to. (Thanks to ideas from @dwertheimer)

## [0.1.0] - 2023-01-04 (unreleased) @jgclark

First release, implementing these commands:

- **Remove section from recent notes** (alias "rsfrn"): Remove a given section (both the heading and its content) from recently-changed notes. (Can be used with parameters from Template or x-callback.)
- **Remove section from all notes** (alias "rsan"). Remove a given section (both the heading and its content) from all notes. (Can be used with parameters from Template or x-callback.)  _Dangerous!_
- **Remove time parts from @done() dates** (alias "rtp"): Remove time parts of @done(date time) from recently-updated notes. Can be used with parameters from Template or Callback.
- **Remove @done() markers** (alias "rdm"): Remove @done() markers from recently-updated notes.

Most can be used with parameters from a Template, or via an x-callback call.
-->