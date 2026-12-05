# What's changed in Filer plugin?

Please see the [Readme for this plugin](https://noteplan.co/plugins/jgclark.Filer) for more details, including the available settings.

## [1.8.0] - 2026-12-???
### New
New **/smart duplicate note** command (alias **/sdn**) designed to help me create new **Areas of responsibility** for the next year, rather than have one ever-growing note. When run there are some options presented before it creates a new note:
- the new note's title (updated to the next period)
- whether to keep only open items or reopen completed ones
- how to sort each section (if wanted)
- whether to preserve the structure of headings (off by default, so an empty heading is removed)
- whether to link the notes with `Previous:` and `Next:` lines (the new note points back at the source, and the source points on to the new note).
- whether to archive the source or open the new note in a split to the right of the source.

This is 'smart' because the new note will be different. It:
- doesn't carry over completed tasks or checklists;
- doesn't carry over the previous `## Done` and/or `## Cancelled` sections;
- strips block IDs;
- adds a line under the H1 linking back to the source note (the wording depends on whether open items were kept or completed items were reopened);
- re-opens closed tasks (if wanted);
- scheduled dates on copied tasks move forward by the same quarter or year;
- wraps dates in a section heading under the H1 is wrapped as `[? ... ?]`. The H1 itself is left plain;
- runs Tidy Up's "Remove empty elements". With "Preserve structure of headings?" off, a heading with no remaining content is removed. With it on, every heading stays. Whether every blank line is removed still follows that plugin's setting;
- updates any Project metadata too: `reviewed` is set to today, and existing `start` and `due` dates move forward by the same quarter or year.

Note: There is an existing "/duplicate note" command in Note Helpers plugin which doesn't have the smart features.

### Improved
- **/move paragraph or selection**, **/move paragraph block**, **/add sync'd copy to note**, and the quick-move commands can now write to a future calendar note that doesn't exist yet.
- **/add sync'd copy to note** keeps the cursor on the synced line after the brief highlight.

## [1.7.0] - 2026-11-12

- New quick move commands for the current and next monthly notes, and the current and next quarterly notes. Aliases: **/qmmo**, **/qmnm**, **/qmq**, **/qmnq**.
- **/move paragraph block** (and a quick move that is moving a block) checks with user before moving the note's title line.
- All commands can now be run via x-callback (or a template) -- see README for full details, but in summary:
  - can pass a destination note and heading to **/move paragraph or selection**, **/move paragraph block**, and **/add sync'd copy to note**. 
  - **/archive note keeping folder structure** takes the note and an archive folder; **/unarchive note keeping folder structure** takes the note. 
  - **/copy note links** and **/move note links** take the note to file from as `arg0` (empty means the open note) and optional JSON settings as `arg1`. **/move completed items to done section** uses the same shape. If "when to move" is still "ask each time", that x-callback stops instead of asking.
  - **/copy note links (recently changed)**, **/move note links (recently changed)**, and the quick-move commands take optional JSON settings as `arg0`. An empty `arg0` uses plugin settings and does not show a dialog. Quick moves also accept `withBlockContext` in that JSON.
- Note: x-callback calls now skip the usual dialogs and writes the result to the plugin log. Running the command from the command bar, with no arguments, still asks as before.

## [1.6.4] - 2026-11-12

- Fixes to **/move note links** and **/copy note links** (and the recently-changed variants):
  - a block is the link line plus more-indented lines under it, or, when the link line is a heading, the following lines until a blank line, a separator, or a heading of the same level or higher. A later link inside that block is filed with the block, not again on its own.
  - a missing destination note is skipped, and the rest of the note is still filed. The result dialog says how many were skipped.
  - the recently-changed commands report how many note links were filed, not how many calendar notes were visited.
  - "only completed task/checklist items" no longer files headings. Cancelled tasks and checklists still count as completed.
  - the `ignore tag` is matched as the tag you typed, not as a regular expression.
- **/archive note keeping folder structure** leaves a note that is already in the archive where it is, instead of nesting `@Archive` inside itself. 
- A failed **/unarchive note keeping folder structure** tells you the move did not happen.
- dev: **/move paragraph**, the quick-move commands, **/move note links**, **/copy note links**, and **/move completed items to done section** use the open calendar note when `Editor.note` is unset.
- update some out-of-date documentation
- consolidate overlapping command aliases. dev: Aliases: **/move paragraph or selection** is **/mp**, **/fp**, and **/file**. The note-link commands keep **cnl**, **cnlrc**, **mnl**, and **mnlrc**. **/day** and **/daily** belong to today's quick move. **/week** and **/qmw** belong to the current weekly quick move (**/qmtw** still works).
- Remove the now-obsolete **/Filer: update plugin settings** command.

## [1.6.3] - 2026-11-02

- now **/move paragraph...** and **/move block** commands move any embedded image/media files as well.  dev: an embedded image or file (`![image](...)` / `![file](...)`) is copied into the destination note's attachment folder and the link is updated. Previously the file stayed next to the source note, so the image broke after the move. If the source note is a regular note and nothing left in it still links the file, the original is moved to the trash. (Thanks, @Valnar.)

## [1.6.2] - 2026-10-26

- fix **/move paragraph...** (and calendar move variants): when "Add date reference?" is on, the source line is deleted again. Previously mutating the paragraph before `removeParagraphs` caused NotePlan to remove 0 lines, leaving a duplicate in the calendar note.
- fix **/move completed items to done section** creating a new heading if the existing sub-heading was folded (e.g. `### Section …`), and when the *source* section heading was folded.
- fix **/move note links** (and recent variant): stripping the `[[note link]]` could fail after the copy. Also resolves folded destination headings and skips delete if the insert failed.

## [1.6.1] - 2026-06-26

- fixes and improvements to **/move completed items to done section**:
  - recreated/moved section headings are now nested one level deeper inside the Done section (e.g. an active `## Section` becomes `### Section` under `## Done`), so they sit inside Done rather than as a sibling of it. This also lets completed items correctly merge into matching existing sub-headings in the Done section.
  - no longer introduces stray blank lines when merging a completed section into an existing Done sub-section.
  - in "move when any are complete" mode: when a whole section ends up being moved, its now-empty section heading is removed from the active part, and completed items correctly re-use an existing matching sub-heading in the Done section (previously a new, wrongly-deeper heading could be created).
  - no longer creates a duplicate `## Done` heading if the existing one was folded.
  - when a whole section has been completed, remove its heading as well as the tasks lines, from the active section.
  - if a section has no task/checklist paragraphs at all, then don't move it to the archive.
  - moved tasks, bullets and quotes no longer get duplicated markers (e.g. `* [x] * [x]` , `- -` , `> >` ) when written to the Done/Completed section.

## [1.6.0] - 2026-05-01

- new **/unarchive note keeping folder structure** command that reverses **/archive note keeping folder structure** by moving a note from `@Archive` back to its original folder path.

## [1.5.3] - 2025-03-16

- fix: improvements to the **/move completed items to done section** command
- dev: added tests for its helper functions
- change: for the **/move completed items to done section** command, replaced the boolean setting "Only move completed items when whole section is complete?" with a new string setting "When to move completed items to Done". This offers three options: *ask each time* (default), *move when whole section complete*, and *move when any are complete*.

## [1.5.2] - 2025-02-18

- Improvements to the **/move completed items to done section** command:
  - allow customising the "Done" section heading name. This defaults to `Done` but can be set to something else (for example `Completed`). (for @Jose)
  - add option to skip done subtasks that are indented under open parent tasks, so that these subtasks remain visually grouped with their parent until the parent is complete. (for @Jose)
  - if there are no lines/blocks to move, then a message is shown to the user, confirming what settings it has used.
- Reorganised the plugin's settings screen.

## [1.5.1] - 2025-02-18

- fix "Add date reference?" option so that when moving from a non-today daily (calendar) note the added date now correctly points to the source note's date, not always to today. (Thanks for the report, @vlow)
- added `link` as an option for the "Date reference style" setting.

## [1.5.0] - 2025-12-26

- new **/move completed items to done section** command that extends NP's built-in 'Move Completed to Bottom' menu action. This is a more powerful version of NotePlan's built-in 'Move Completed to Bottom' menu action.  It has two settings, which reveal its additional powers:
- Recreate existing section structure in Done section? (default: true)
- Only move completed items when whole section is complete? (default: false)

## [1.4.1] - 2025-12-15

- fix **/move paragraph...** commands when moving to a heading with trailing spaces (thanks, @Stacey)

## [1.4.0] - 2025-11-25

### New

- **/add sync'd copy to note** now can work on a block of lines. They will go to consecutive lines in the same destination note and section.

### Fixed

- trying a different way to fix recent NP API change when using "/move..." and "/add sync..." commands on notes with frontmatter. (Addresses #704)
- "/quick move to today's note" not honouring "Where to add in the note" setting as 'start' (thanks, @anom)

## [1.3.3] - 2025-11-07

- fix duplication in /move block (thanks for the tip, @bido_1977)
- improved the heading picker used in some of these commands

## [1.3.2] - 2025-09-06

- suppress notes in the special Archive and Template folders from the note chooser in **/add sync'd copy to note** and **/move ...** commands (for @chrismetcalf)
- fix for **/archive note keeping folder structure** command
- fix for **/add sync'd copy to note** command

## [1.3.1] - 2025-08-23

- further fix when trying to work around NP bug when using /move paragraph block on notes with frontmatter.

## [1.3.0] - 2025-08-15

### Added

- can now access notes from Teamspaces
- improved display of note picker (when running NP 3.18+)
- note picker now includes '+ new note' option for /move paragraphs (for @oldielajolla)
- improved display of heading picker (when running NP 3.18+)

### Fixed

- worked around NP bug when using **/move paragraph block** on notes with frontmatter. (Thanks for report by @Bono2007.)



## [1.2.0] - 2025-01-07

- the **/add sync'd copy to note** command will now work on multiple lines. (for @chrismetcalf, closes #610). And fixed a regression with it. You still choose the destination heading each time. A default heading setting was described here, but it was not added.
- New **/quick move ...** commands for monthly and quarterly notes, not just daily and weekly notes.

## [1.1.6] - 2024-12-31

- the **new note from clipboard** and **new note from selection** commands have moved to the NoteHelpers plugin.
- workaround for **move ...** commands not working properly, which stem from trailing whitespace on Headings in the destination notes. (Thanks to @trmax + @magicnemo for help diagnosing the problem and suggesting a workaround.)

## [1.1.5] - 2023-10-20

### Changed

- hopefully a fix for "/move paras" sometimes not removing the lines from the original note

## [1.1.4] - 2023-09-01

### Changed

- hopefully a fix for "/add sync'd copy to note" sometimes failing to add the sync in one of the two notes, because of a race condition.  Please give feedback if you still find this happens.

## [1.1.3] - 2023-08-29

- fix bug that prevented moving/filing items to a note in the root folder

## [1.1.2] - 2023-08-15

### Changed

- improved the Heading selector to allow to add at the top of the note (under the title but before the first heading)
- under-the-hood changes to use newer library versions

## [1.1.1] - 2023-06-10

### Added

- now **/new note from clipboard** and **/new note from selection** commands offer option to create a new folder when selecting a folder (suggested by @dwertheimer)

## [1.1.0-beta5] - 2023-04-18

### Added

- new **/archive note keeping folder structure** command (suggested by @antony-sklyar)

## [1.1.0-beta4] - 2023-04-10

### Added

- can now run the copy/move recent notelink commands via x-callback or as template functions

### Changed

- turned off feedback dialogs for each note, instead having a single feedback dialog at the end

## [1.1.0-beta3] - 2023-04-09

### Added

- command to edit settings, even on iOS
- setting "Allow preamble before first heading?" If set, some 'preamble' lines are allowed directly after the title. When filing/moving/inserting items with these commands, this preamble will be left in place, up to and including the first blank line, heading or separator. Otherwise the first heading will be directly after the note's title line (or frontmatter if used).

## [1.1.0-beta2] - 2023-03-19

### Added

- new setting "Types of lines to file" for the **/...note link...** commands to choose what sorts of lines to move/copy:
  - all lines
  - all but incomplete task/checklist items
  - only completed task/checklist items
  - only non-task/checklist items
- new setting "Where to add in the note" for the **/...note link...** commands. If the [[note link]] doesn't include a heading, then this controls whether filed lines get inserted at the start or end of the note.

## [1.1.0-beta1] - 2023-03-19

### Added

- 4 new related commands that move or copy lines in calendar notes that include a `[[note link]]` to the project note with that title:
  - **/move note links**
  - **/move note links (recently changed)**
  - **/copy note links**
  - **/copy note links (recently changed)**
- There are a number of settings to make it useful for a variety of ways of organising your notes -- please see the README.
- new **/filer:update plugin settings** command, that allows settings to be changed on iOS/iPadOS (thanks to @dwertheimer for this feature).

## [1.0.0-beta3] - 2022-11-28

### Changed

- polished the heading picker, particularly for Calendar notes

## [1.0.0-beta2] - 2022-10-28

### Fixed

- fix where trailing spaces on headings could cause data loss when using /move commands

## [1.0.0-beta1] - 2022-08-18

### Changed

- existing command **/move paragraphs** renamed to **/move paragraph or selection**. This moves this paragraph (or selected paragraphs) to a different note
- added command **/move paragraph block** moves all paragraphs in the current block to a different note. Use the settings to determine how far before and after the current paragraph the block will extend.
- retired the command alias **/file paragraphs**, as **/move paragraphs** is clearer



## [0.9.2] - 2022-08-16

### Fixed

- was failing to offer the last heading in a note to move/copy lines to

## [0.9.1] - 2022-08-15

### Added

- where the command is working out which lines to include in the block, it will now show them highlighted while it's asking which note to move them to. This provides a useful way of checking it's going to do what you intend. (Though it's unlikely to be very visible on small screen devices.) (_This won't work on versions of NotePlan before v3.6.2._)
- more logging available when needed

## [0.9.0] - 2022-08-05

### Changed

- Split a setting into two: 'Include lines from start of Section in the Block?' and 'Use a tighter definition of when a Block finishes?'  This gives more control over the number of lines that are automatically selected to move. _You can still manually select a specific range of lines to move._
- Updated logging framework

## [0.8.1] - 2022-06-27

### Added

- new **/new note from clipboard** command (alias **nnc**) added back in from 0.7.0 beta
- now formats date links using your system's default date formatter

## [0.8.0] - 2022-06-25

### Added

- 4 new commands, particularly to help keyboard warriors quickly move items to the most frequently-used Daily and Weekly notes. Each moves lines to the current weekly note, using the same selection strategy as /mp. The move happens in the background, leaving you in the flow in your current note.
  - **/quick move to Today's note** (alias **/qmtd**) -- Note: this is different from the existing 'Move Task To Today ⌘0' shortcut, which actually _schedules_ not moves.
  - **/quick move to Tomorrow's note** (alias **/qmtm**) -- Note: this is different from the existing 'Move Task To Tomorrow ⌘1' shortcut, which actually _schedules_ not moves.
  - **/quick move to Weekly note** (alias **/qmw**) -- Note: weekly notes available from NotePlan v3.6
  - **/quick move to Next Weekly note** (alias **/qmnw**) -- Note: weekly notes available from NotePlan v3.6
- They could be mapped to shortcut keys to make using them even faster.

### Changed

- **/nns** is now an alias to the longer name **/new note from selection**

## [0.7.0] - 2022-06-24

### Added

- new **/add sync'd copy to note** command (alias **/asc**) that adds a 'line ID' to current line and copy it to a section in the specified other note. (Note: this requires the new "Synced Lines" Lab feature in v3.5.2 to be turned on.)
- new command **/move blocks**. This uses the new 'Extended Block` definition (from 0.6.0) to move a contiguous 'block' of lines. The existing **/move paragraphs** command remains, but now doesn't use the extended definition. (I've split them out this way, to make it possible to use both without needing to change the settings.)
- add ability to default moving lines to the _end_ of a heading's section, not just the _start_ of it. See setting 'Where to add in section'.
- following a NotePlan improvement, **/move paragraphs** now creates the destination daily note if it doesn't already exist.

### Changed

- switch to newer logging system under-the-hood

## [0.6.0] - 2022-02-12

### Added

- new alias **/move paragraphs** for the main **/mp** command.
- **/mp** now creates the destination daily note if it doesn't already exist
- new setting 'whereToAddInSection'. This allows moving lines to the 'end' of a heading's section, not just the 'start' of it.
- new setting 'useExtendedBlockDefinition'. This controls whether all the lines in the current heading's section are included in the block to move (true) or whether only the following ones that are more deeply indented are included (false; this is the default). In both cases a block is closed by a blank line or a separator (horizontal line).

### Changed

- will now use the Settings window available from the Plugin Preferences pane (from NotePlan v3.4), in preference to the fiddly _configuration note.

## [0.5.1..0.5.0] - 2021-10-03

### Added

- new setting 'addDateBacklink' can now be specified. The default for this is still 'true'.
- **/nns** (new note from selection) command moved from NoteHelpers plugin.

### Changed

- minor improvement to the heading selection dialog

### Fixed

- moving to the special '(bottom of note)' pseudo-heading

## [0.4.0..0.4.3] - 2021-07-29

### Changed

- will prepend at a smarter point (i.e. after any frontmatter or metadata lines)
- minor improvement to folder list display
- update README

### Fixed

- fixes to /nns (not working with subfolders)

## [0.3.0..0.3.3] - 2021-06-11

### Added

- add **/mp** (move) as an alias to **/fp** (file)
- removed restriction to move to just project notes
- can now move any indented paragraphs after the selected line
- creates a `>date` backlink when moving from a calendar note (requested by @Dimitry). Can be turned off by the 'addDateBacklink' setting (see above).

### Changed

- update code to work with today's API fixes
- bug fixes and additions to README

## [0.2.0..0.2.2] - 2021-05-26

### Added

- add ability to move paragraphs to top or bottom of note. (Top of note comes after title if there is one.)
- now works when moving to notes with _no title or headings at all_ [Issue 10 by @dwertheimer ]
- first release
-->