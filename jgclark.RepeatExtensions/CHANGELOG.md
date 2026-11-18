# What's changed in 🔁 Repeat Extensions plugin?
Please see the [Readme for this plugin](https://github.com/NotePlan/plugins/tree/main/jgclark.RepeatExtensions) for more details, including the available settings. For this plugin to work, **you need to have the 'Append Completion Date' setting turned on in Preferences > Todo**.

## [1.2.2] - 2026-11-18
- Fix: with "Delete completed item?" on, the completed repeat is removed again, including from Tidy's `/Generate @repeats in recent notes` and from `/generate repeats` on the open note. dev: The delete uses the line index from before the insert (one line lower when the new task was inserted in that same note). Removing the old paragraph object was leaving the completed line in place. A repeat written to another note still does not delete the following line.
- Fix: Tidy's `/Generate @repeats in recent notes` no longer runs Task Sorting while it is on the background thread, to avoid possible hangs. dev: That call to `Editor.save()` never returned, so the progress dialog stayed up.

## [1.2.1] - 2026-10-19
- Fix: with "Delete completed item?" on, the completed repeat is removed. A repeat written to a future calendar note, or into a synced source note, no longer deletes the following line instead. Background runs (such as Tidy) do not touch the Editor.
- Fix: several completed `@repeat` tasks in one `/generate repeats` run, or in one save with the trigger, each get a next task. The plugin walks from the bottom of the note so an insert does not skip or misplace the later lines.
- Fix: the save trigger no longer ignores a completion when the previous save was within 2 seconds. A note with no previous version is skipped instead of throwing.
- Fix: a concrete base date keeps its own calendar format. `@repeat(1w, 2026-W19)` on a project note schedules `>2026-W20`, and a different `>date` on the completed line does not override it. A `+` interval still schedules from the completion date.
- Change: "Delete completed item?" also removes a cancelled repeat when the save trigger generates the next one. A cancelled repeat on a calendar note is written to the future calendar note, the same way a completion is.
- Fix: if one changed line fails during a save, the trigger still generates the other repeats and sorts the ones that succeeded.
- Fix: `/generate repeats` command arguments follow the function: `runSilently`, then `note`, then `allowedToUseEditor`. A note passed on its own as the first argument is still accepted.
- dev: Turn down some logging

## [1.2.0] - 2026-07-30
- New: `@repeat(interval, <date>)` now supports a concrete base date, written using any of NotePlan's calendar-note date formats — day (`YYYY-MM-DD`), week (`YYYY-Wnn`), month (`YYYY-MM`), quarter (`YYYY-Qn`) or year (`YYYY`). This works the same whether the task is in a project note or a calendar note. When present, the next repeat is calculated from that fixed date rather than from the task's scheduled date or completion date. The `+` prefix (e.g. `@repeat(+1m, 2026-05-12)`) still takes precedence, in which case the concrete date is ignored for scheduling.
- After each completion or cancellation, the concrete date is advanced by the same interval and keeps its original format (e.g. `2026-W19` → `2026-W20`), including correctly across 52- and 53-week year boundaries.

## [1.1.4] - 2026-05-21
- Now runs task sorter after repeats are generated from trigger.
- When task sort cannot run because there is no `##` section heading above the repeat, logs an INFO message explaining why.
- Fixes issue when using the trigger.
- dev: `generate repeats` defers `Editor.save` until all repeats are generated (`skipEditorSave` in the loop, one save before optional task sort), same approach as the trigger fix below.
- Fix: Synced-block repeats (`^blockId`) with the note open in Editor now insert the new open task in that Editor window instead of only in the linked source note; avoids `Editor.save()` dropping the last repeat when `Editor.content` does not include the off-note insert.
- Fix: `onEditorWillSave` trigger now calls `generateRepeatForPara()` on changed lines only (with `skipEditorSave`), instead of `generateRepeats()`. A mid-flow `Editor.save()` was persisting the shortened `@done(...)` but dropping the new repeat line during save.
- dev: Trigger path defers task sorting via hidden `sort repeats after save` (`invokePluginCommandByName`) command.
- dev: Deferred `sortRepeatsAfterSave` focuses the target note’s Editor and sorts via global `Editor` on the main thread (Task Sorting was updating a non-active editor reference).

## [1.1.3] - 2026-05-02 (unreleased)
- Dev: Moved extended `@repeat` implementation into `/helpers/extendedRepeat.js` (plus `NPEditorBasics.js` for editor save / open-window helpers only). Plugin `repeatHelpers.js` / `repeatPara.js` re-export from `@helpers/NPExtendedRepeat`. This removes Rollup circular dependency warnings when bundling plugins that use `NPParagraph` (e.g. **Filer**) without changing command behavior.

## [1.1.2] - 2026-04-28
- under the hood changes [dev: update to fix a possible crash Tidy's **Generate @repeats in recent notes** command, caused by Editor/onAsyncThread. Also code quality improvements.]

## [1.1.1] - 2026-04-22
- Fix crash in `generateRepeats()` when processing notes whose paragraphs array contains null/undefined entries (e.g. via Tidy's **Generate @repeats in recent notes** command).
- dev: `generateRepeatForPara()` no longer takes a `noteIsOpenInEditor` flag; it uses `Editor` APIs when `Editor.filename` matches the target note, so @done time-stripping and related edits stay in sync with the open editor (e.g. when completing from the Dashboard).

## [1.1.0] - 2026-03-18
- This can nan now generate repeats on cancelled tasks -- in notes with the 
special repeat trigger in the frontmatter. To turn this on, set new option 
"Allow repeats in cancelled paragraphs?" to true. (Note: Because of API 
limitations, this will only work in notes with the repeat trigger set.)
- Fix to possible bug identified by @Cursor.

## [1.0.1] - 2025-09-17
### Changed
- Adds future ability for plugin to auto-update itself.

## [1.0.0] - 2025-09-06
New feature: can now sort the section after a repeat has been generated in it. There are 2 new settings:
1.  "Run Task Sorter after changes?". If set, it will sort the lines in the section after a repeat has been generated in it. The ordering is controlled by the next setting.
2. "Order for Task Sorting". This is a comma-separated list of fields to sort the section by, after generating repeats. The choices are any combination of 'content', 'due' (date), 'priority', 'mentions', 'hashtags'. Each field can be preceded by a minus sign to sort in reverse order. This is most useful for '-priority' which will sort from highest to lowest.
Note: This requires @dwertheimer's 'Task Sorting & Tools' Plugin to be installed.

## [0.9.1] - 2025-08-29
### Changed
- to avoid issues, any sync marker (the blue asterisk) on the completed task is not included on the new version of the task. (Thanks, @LauraH + @i_mush. Addresses [#672](https://github.com/NotePlan/plugins/issues/672).)
- Further, when a task lives in a regular/project note, and the sync copy is in a Calendar note, then marking it as complete in the Calendar note will make the new repeated task appear in the regular note.  (For @LauraH. Addresses [#672](https://github.com/NotePlan/plugins/issues/672).)

## [0.9.0] - 2025-05-26
### Changed
- new setting "Don't look for repeats in Done or Archive note sections?", which defaults to false. (Closes #586 for @dbcoyer and @ouhakheme)
### Fixed
- new repeats are now indented to the same level as the original line
- not working on notes with just 1 line

## [0.8.2] - 2024-11-02
- turn off warning on deleting `@repeat()`s -- useful if you have Delete Completed Repeats setting turned on. Note: requires NotePlan v3.15 beta from 2024-11-02 or later.

## [0.8.1] - 2024-06-14
- fixed bug and improved logging

## [0.8.0] - 2024-06-09
- added setting 'Delete completed item?', which when set deletes rather than keeps the completed repeated item.
- fix detailed logging error in dateTime::cODS

## [0.7.1] - 2024-06-07
- can now be run from an x-callback or function, passing in the note to process. This was needed for the new Tidy plugin command, which generate any needed repeats in all recently-changed notes.

## [0.7.0] - 2024-03-08
- adjust new date calculation: when there is no task due date, use the note date if it exists, otherwise default to (current behavior) of task completion date. (PR by @ameritrash)
- fix to @repeat(1m) repeats in a monthly note not being written into a monthly note (etc.)

<!--
## [0.6.1] - 2023-09-29
- fixed repeats from daily calendar notes (reported by @lnrdgmt)
- fixed double dates appearing (reported by @lbednarski)

## [0.6.0] - 2023-07-07
- support for repeats on dates specified as `>YYYY-MM` (month), `>YYYY-Qq` (quarter) and `YYYY` (year) as well as day and week. For example `* do something monthly @repeat(1m) >2023-07`.  These can be used in project or calendar notes.
- support for repeats in monthly/quarterly/yearly calendar notes, as well as daily and weekly ones. The next repeat can be written into any of those, depending on the offset interval specified. e.g. `@repeat(1q)` will write the next repeat into the appropriate quarterly note (if it didn't come from a project note).
- new **/Repeats: update plugin settings** command for iOS users

## [0.5.2] - 2023-03-15
### Changed
- Now will write the new repeat date as a week-style date (e.g. `>2023-W11`) where either the task is in a weekly note, or the scheduling of the repeat is for a weekly date.
### Fixed
- Fixed error when running from calendar notes (thanks to @DHERRADOR and @dbcoyer for the report)
### Dev
- Now internally running from Editor only

## [0.5.1] - 2023-01-17
### Changed
- the @repeat(...) intervals can now use uppercase B,D,W,M,Q,Y characters. (for advanced Templating work by @DocJulien and @dwertheimer)

## [0.5.0] - 2022-12-22
### Added
- new repeats using this extended syntax can now be generated automatically after you complete an existing one. This requires NotePlan v3.7.2, and adding this line to frontmatter at the start of every note you wish to automate in this way:
``` yaml
---
triggers: onEditorWillSave => jgclark.RepeatExtensions.onEditorWillSave
---
```

## [0.4.0] - 2022-11-08
### Added
- will now find and process repeats in Weekly notes as well as other notes
- added logging options

## [0.3.1] - 2022-02-20
### Changed
- can now be called by the command `/generate repeats`, (alias `/rpt`)
- code refactoring

## [0.3.0] - 2021-10-24
### Added
- now tells user if no suitable repeats were found to process, to make it clear that it did run

### Fixed
- the new repeats now don't show as 'scheduled' (i.e. starting `* [>]`) but just as ordinary open tasks (`* [ ] `), which then makes them visible in the references area, as intended (thanks to @orionp for pointing this out)

## [0.2.1..0.2.4] - 2021-06-29
### Added
- new: where the repeat is in a daily note, now 'throw' the new repeat of the task into the future date. (Note this is currently waiting on a fix to the API to be implemented fully.)
### Changed
- updated: now compiled for macOS versions back to 10.13.0.
- improve: quality of month interval calculations
- update: following API fix, future repeats are created OK in daily notes

## Fixed
- fix: allow for other date localisations (that make `@done()` include versions of AM/PM string as well)

## [0.2.0] - 2021-05-27
### Added
- first released version for plugin, ported to JavaScript plugin framework from my [npTools Ruby script](https://github.com/jgclark/NotePlan-tools/).
-->