# Filer plugin
This plugin provides extra commands to help move, copy or sync things in NotePlan. It handles individual lines, or the currently selected text, or a 'block' of text (any indented text, including sub-tasks). Most allow you to do the filing/moving _without having to lose your flow by switching to the other note_.

It has some settings, which you review and change by clicking on the '⚙️ Settings' button on the card for the plugin in the Plugin Preferences panel.

[<img width="200px" alt="Buy Me A Coffee" src="https://www.buymeacoffee.com/assets/img/guidelines/download-assets-sm-2.svg" />](https://www.buymeacoffee.com/revjgc)

## /archive note keeping folder structure
This command moves the current project note into NotePlan's special `@Archive` folder while keeping the same folder path under `@Archive`.

For example, `Projects/ClientA/Plan.md` becomes `@Archive/Projects/ClientA/Plan.md`.

## /unarchive note keeping folder structure
This command is the inverse of the above. For example the filename changes from `@Archive/Projects/ClientA/Plan.md` to `Projects/ClientA/Plan.md`.

## /smart duplicate note
This command (alias **/sdn**) makes the next quarter or year copy of the regular note open in the editor. It does not run on a calendar note. It starts by asking the user for:
- the title of the new note. If the current title already contains a quarter (`2025-Q4`) or a year (`2025`), the suggested title is the next period. Otherwise you also pick the period this note covered, and the source note is renamed to include that period.
- what to copy: only open items, or completed items marked open again. Completed items in a `## Done`, `## Completed`, or `## Cancelled` section are left behind either way. A completed item with no block ID is kept when an open task is indented under it. Quotes and bullets under a completed item are dropped unless they sit under that open task. Block IDs are removed from every copied line. Reopened tasks also lose their `@done(...)` date. A scheduled date on a copied task moves forward by the same quarter or year.
- how to sort tasks inside each section: priority, due date, or no sorting. The pre-selected choice is the setting "Default sort for the new note".
- whether to preserve the structure of headings. This is off by default, so a heading with nothing left under it is removed. Turn it on to keep every heading.
- whether to link the notes with `Previous:` and `Next:` lines. The new note prepends `[[source title]]` to its `Previous:` list, and the source note prepends `[[new title]]` to its `Next:` list. A line that is not already there is added directly under the H1.
- whether to archive the source note, and whether to open the new note in a split to the right of the source.

The new note is created in the same folder. Under the H1 it adds a line linking back to the source note, saying whether open items were carried over or completed items were reopened. A date in a heading under the H1 (`@2026-05-05`, `@2026-05`, `2026-Q4`, `2026-W50`, or `@2026`) is wrapped as `[? ... ?]`. The H1 and the frontmatter title stay plain. Tidy Up's "Remove empty elements" then runs. With "Preserve structure of headings?" off, a heading that has no remaining content is removed. With it on, every heading stays. Whether it removes every blank line still follows the Tidy Up setting. A project-metadata line in the body is moved into frontmatter. `reviewed` is set to today. `start` and `due` are moved to the new period only when those fields already exist. A `completed` field is removed. If the source note has a `triggers` field, that value is written onto the new note last, and the source keeps its own trigger.

## /move paragraph or selection
The **/move paragraph** command (aliased to **/mp** and **/fp**) quickly **files** (moves) lines to different notes in NotePlan, without having to lose your flow by switching to the other note. It works on any sort of lines, not just tasks.

It pops up the command bar to choose the note you want to move it to, followed by the heading within that note to move it after. Where possible it will visually highlight the lines it will be moving (on NotePlan v3.6.2+). You can press Escape (on Mac) at any time to cancel.  The move happens in the background, leaving you in the current note.

It will move either the currently selected region (you don't need to select the whole of the first or last lines; the plugin will grab the whole lines), or just the current line the cursor is in. Indented children are included by **/move paragraph block**. Any embedded media files are also moved.

Note: due to limitations in the API it's not yet possible to move items to a Calendar note that doesn't already exist. I intend to improve this when the API supports it.

If the "Add date reference?" setting is turned on, then when you move from a calendar (daily/weekly/etc.) note the plugin will add a date reference for the _source_ calendar note (the note you are moving from), so the backlink accurately reflects where the item came from. The reference is added to the first moved line. The "Date reference style" setting lets you choose the style of the added date: 'link' (`[[date]]`), 'scheduled' (`>date`) or 'at' (`@date`) or 'date' (a formatted date string).

## /move paragraph block
This extends the first command, by also moving the contents of the current paragraph 'block'. If the 'Include lines from start of Section in the Block?' setting is true, it takes the most recent heading and its following section, up to the next heading of the same level or higher, or the next horizontal line, or the start of the `## Done` or `## Cancelled` section. This means you don't have to move the cursor to the start of the section before you run it.

You can turn on 'Use a tighter definition of when a Block finishes?' in the settings, which will stop the section at the next blank line, as well as next heading of the same level or higher, or the next horizontal line, or the start of the note's `## Done` or `## Cancelled` section (if present).

If the cursor is on the note's title line, the command asks before moving. With the usual block definition it warns that the move will empty the note. With the tighter definition it warns that the move runs until the next blank line or H1 and will change the note title as well. Choose No to leave the note as it is.

## /move completed items to done section
This is a more powerful version of NotePlan's built-in 'Move Completed to Bottom' menu action.  It has the following settings, which reveal its additional powers:
- Heading name for Done section: Defaults to NotePlan's standard 'Done', but can be set to something else (for example `Completed`, `Hecho`, `Abgemacht` etc.)
- Recreate existing section structure in Done section? (default: true)
- When to move completed items to Done: ask each time (default), only when the whole section is complete, or whenever any completed item is found.
- Skip done subtasks indented under open tasks?: If set, completed subtasks that are indented under an open parent task will NOT be moved to the Done section until their parent task is also completed. This keeps the visual progress of the parent task together.

When a section heading is recreated or moved into the Done section, it is nested **one level deeper** than the original, so that it sits *inside* the `## Done` section rather than as a sibling of it. For example, an active `## Project Alpha` section becomes a `### Project Alpha` sub-heading under the `## Done` heading. (Items are also merged into a matching existing sub-heading in the Done section when one is already present.)

## /quick move to <...> note
These commands move lines using the same selection strategy as /mp (see above). The move happens in the background, leaving you in the flow in your current note. (Weekly notes from NotePlan v3.6. Monthly and quarterly notes from later NotePlan versions.)

- **/quick move to Today's note** (alias **/qmtd**) -- Note: this is different from the existing 'Move Task To Today ⌘0' shortcut, which actually _schedules_ not moves.
- **/quick move to Tomorrow's note** (alias **/qmtm**) -- Note: this is different from the existing 'Move Task To Tomorrow ⌘1' shortcut, which actually _schedules_ not moves.
- **/quick move to Weekly note** (alias **/qmw**)
- **/quick move to Next Weekly note** (alias **/qmnw**)
- **/quick move to Monthly note** (alias **/qmmo**)
- **/quick move to Next Monthly note** (alias **/qmnm**)
- **/quick move to Quarterly note** (alias **/qmq**)
- **/quick move to Next Quarterly note** (alias **/qmnq**)

They could be mapped to shortcut keys to make using them even faster.

## /add sync'd copy to note
This command (alias **/asc**) adds a sync'd copy of the current line or selected block of lines to a section in another note.  Here's a demo with two notes side by side, only to make it clearer:

![add sync demo](add-link-line-demo-T2.gif)

If multiple lines are selected, each line is sync'd separately, but always to successive new lines in the chosen note's section.

## various /... note link ... commands
There are 4 related commands that move or copy lines in calendar notes that include a `[[note link]]` to regular notes with that title:
- **/move note links**
- **/move note links (recently changed)**
- **/copy note links**
- **/copy note links (recently changed)**

For example, if you collect tasks and notes on 3 different main areas in your daily note, you might want to copy or move those to different 'progress log' notes at the end of each day:

![project log overview](project-log-jordon-view.jpg)
_(Thanks to @jord8on for the graphic which inspired this set of commands.)_

In practice running /copy note links command on a daily note can implement:
![note link demo using /copy note links command](note-link-example.gif)

### Settings for Note Link commands
There are a number of settings to make it useful for a variety of ways of organising your notes:

- Types of lines to file: for these commands to choose what sorts of lines to move/copy:
  - all lines
  - all but incomplete task/checklist items
  - only completed task/checklist items (cancelled tasks and checklists count as completed; headings do not)
  - only non-task/checklist items
- File the wider block the note link is in? If set, this command will include the rest of the following block this line is in: any more-indented lines, or (if this line is a heading) all lines following until a blank line, a separator, or a heading of the same level or higher. Default is not to use blocks, which only files this line.
- Where to add in the note: If the [[note link]] doesn't include a heading, then this controls whether filed lines get inserted at the start or end of the note.
- Allow preamble before first heading? If set, some 'preamble' lines are allowed directly after the title. When filing/moving/inserting items with these commands, this preamble will be left in place, up to and including the first blank line, heading or separator. Otherwise the first heading will be directly after the note's title line (or frontmatter if used).
- Tag that indicates a [[note link]] should be ignored: If this tag (e.g. "#ignore") is included in a line with a [[note link]] then it (and where relevant the rest of its block) will not be moved or copied.

In the demo above, the daily note includes the date ("Tues 21/3") as part of the (sub)heading. As this is copied into the project log, it serves as an automatic index in that note. To add today's date in whatever style you wish is relatively simple using the [date commands in the Templating plugin](https://noteplan.co/templates/docsdocs/templating-examples/date-time).

The **/... (recently changed)** versions of these commands operate on recently-changed calendar notes, not just the currently open one. To control this there's an additional setting:
- How many days to include in 'recent' changes to calendar notes? This sets how many days' worth of changes to calendar notes to include? To include all days, set to 0.

For example, this can be used to copy at the end of each day from the daily note a section with any completed tasks, and any notes that it contains, to a 'progress log' note. This can be run on demand, or could be automated through the following method ...

### Running '/... note links ...' through a Template
When you've set the settings as you wish, then you can run either of the "/... (recently changed)" commands from a Template using command "/np:execute" (or "/np:invoke" etc.):
```
<% await DataStore.invokePluginCommandByName("copy note links (recently changed)","jgclark.Filer",['{}']) %>
```
or, for the 'move' variant:
```
<% await DataStore.invokePluginCommandByName("move note links (recently changed)","jgclark.Filer",['{}']) %>
```

You can then have this run as part of your Daily Template processing. I suggest you set the 'recent days' setting to 3 or more, to cover periods where you don't or can't run the Template.

You can override your usual settings by passing extra parameters in the `[...]` above. Please see this plugin's `plugin.json` file to know what the settings are called.

X-callback calls for every command are listed under [Automating commands](#automating-commands).

## Automating commands
Any Filer command can be started with an x-callback URL. NotePlan passes `arg0` and `arg1` into the command. Encode spaces and punctuation (`%20` for a space, `%2F` for `/`, `%3C` and `%3E` for `<` and `>`).

```
noteplan://x-callback-url/runPlugin?pluginID=jgclark.Filer&command=COMMAND&arg0=ARG0&arg1=ARG1
```

The same arguments work from a template:

```
<% await DataStore.invokePluginCommandByName("COMMAND","jgclark.Filer",['arg0','arg1']) %>
```

For the commands that accept a note and a heading or folder, passing `arg0` (even when it is empty) means "this is an x-callback": the command does not open a dialog. It writes what it did to the Plugin Console. Running that command from the command bar, with no arguments, still asks you to pick the note and heading.

A note argument is a filename with its extension (`Projects/Plan.md`), a project-note title (`Plan`), or a date phrase such as `today`. If more than one note has that title, the first match is used. An empty note argument means the note open in the editor. The move and sync commands still take the lines from the open editor, so a note has to be open.

Archive the open note into `@Archive`:

```
noteplan://x-callback-url/runPlugin?pluginID=jgclark.Filer&command=archive%20note%20keeping%20folder%20structure&arg0=&arg1=
```

Archive `Projects/Plan.md` under a folder named `Completed` (the path inside that folder is kept, same as `@Archive`):

```
noteplan://x-callback-url/runPlugin?pluginID=jgclark.Filer&command=archive%20note%20keeping%20folder%20structure&arg0=Projects%2FPlan.md&arg1=Completed
```

Unarchive the open note:

```
noteplan://x-callback-url/runPlugin?pluginID=jgclark.Filer&command=unarchive%20note%20keeping%20folder%20structure&arg0=
```

Move the current line or selection under the `Tasks` heading of `Projects/Plan.md`:

```
noteplan://x-callback-url/runPlugin?pluginID=jgclark.Filer&command=move%20paragraph%20or%20selection&arg0=Projects%2FPlan.md&arg1=Tasks
```

Move the current block to the top of the note titled `Plan`:

```
noteplan://x-callback-url/runPlugin?pluginID=jgclark.Filer&command=move%20paragraph%20block&arg0=Plan&arg1=%3C%3Ctop%20of%20note%3E%3E
```

Sync the current line or selection to the `Log` heading of `Plan`:

```
noteplan://x-callback-url/runPlugin?pluginID=jgclark.Filer&command=add%20sync%27d%20copy%20to%20note&arg0=Plan&arg1=Log
```

`<<bottom of note>>` works the same way as `<<top of note>>` for the move and sync commands.

Some commands take the note they act on as `arg0`, and any setting changes as JSON in `arg1`. Leave `arg1` out to keep the plugin settings. `{}` does the same. Copy completed note links from the open note:

```
<% await DataStore.invokePluginCommandByName("copy note links","jgclark.Filer",['', '{"typesToFile":"only completed task/checklist items"}']) %>
```

```
noteplan://x-callback-url/runPlugin?pluginID=jgclark.Filer&command=copy%20note%20links&arg0=&arg1=%7B%22typesToFile%22%3A%22only%20completed%20task%2Fchecklist%20items%22%7D
```

Move completed items in the open note. If the "when to move" setting is still "ask each time", pass that choice in the JSON or the command stops instead of asking:

```
noteplan://x-callback-url/runPlugin?pluginID=jgclark.Filer&command=move%20completed%20items%20to%20done%20section&arg0=&arg1=%7B%22whenToMoveCompletedToDone%22%3A%22move%20when%20any%20are%20complete%22%7D
```

The recently-changed note-link commands and the quick-move commands have no single note to name. Their JSON is `arg0`. An empty `arg0` uses plugin settings and does not show a dialog. Quick move the current line to today's note:

```
noteplan://x-callback-url/runPlugin?pluginID=jgclark.Filer&command=quick%20move%20to%20Today%27s%20note&arg0=
```

Limit a recent move to three days, and file blocks:

```
<% await DataStore.invokePluginCommandByName("move note links (recently changed)","jgclark.Filer",['{"recentDays":3,"useBlocks":true}']) %>
```

The setting names are the keys in this plugin's `plugin.json`. For the quick moves, `withBlockContext` is also accepted (it is not a stored setting). `true` moves the surrounding block instead of only the current line.

| Command | arg0 | arg1 |
| --- | --- | --- |
| add sync'd copy to note | Destination note: filename, title, or date phrase | Heading, `<<top of note>>`, or `<<bottom of note>>` |
| move paragraph or selection; move paragraph block | Destination note: filename, title, or date phrase | Heading, `<<top of note>>`, or `<<bottom of note>>` |
| archive note keeping folder structure | Note to archive. Empty uses the open note. | Archive root folder. Empty uses `@Archive`. |
| unarchive note keeping folder structure | Note to unarchive. Empty uses the open note. | Ignored |
| copy note links; move note links | Note to file from. Empty uses the open note. | Optional JSON settings override |
| copy note links (recently changed); move note links (recently changed) | JSON settings override. Empty uses plugin settings. | Ignored |
| move completed items to done section | Note. Empty uses the open note. | Optional JSON settings override. Stops if "when to move" is still "ask each time". |
| quick move to Today's, Tomorrow's, Weekly, Next Weekly, Monthly, Next Monthly, Quarterly, or Next Quarterly note | JSON settings override. Empty uses plugin settings. | Ignored |

## Support
If you find an issue with this plugin, or would like to suggest new features for it, please raise a [Bug or Feature 'Issue' in GitHub](https://github.com/NotePlan/plugins/issues).

If you would like to support my late-night work extending NotePlan through writing these plugins, you can through:

[<img width="200px" alt="Buy Me A Coffee" src="https://www.buymeacoffee.com/assets/img/guidelines/download-assets-sm-2.svg" />](https://www.buymeacoffee.com/revjgc)

Thanks!

## History
Please see the [CHANGELOG](https://github.com/NotePlan/plugins/blob/main/jgclark.Filer/CHANGELOG.md).
