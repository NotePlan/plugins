# Dashboard plugin
<img alt="Example of Dashboard window" src="dashboard-medium-2.4.0.png"/>

This plugin provides a **dashboard window** for your NotePlan data that in one place can show a compact list of any or all of:
- open tasks and checklists from today's note
- scheduled open tasks and checklists from other notes to today
- similarly for yesterday's note, tomorrow's note, this week's and last week's notes, and monthly and quarterly notes too (if used)
- open Apple Reminders
- any Time Blocks you've set for today
- open tasks and checklists that contain a particular  `#tags` or `@mention`s of your choosing -- for example things tagged with the name of a family member of colleague. This can give "deferred date" functionality (see below).
- overdue tasks
- open items with an added priority
- (from v2.4) **Wins** -- your top-priority "big rock" tasks from enabled calendar sections (optional)
- the next Project notes ready to review (if you have the "Projects and Reviews" plugin installed)
- (from v2.8) the contents of a note of your choice (optional)
- plus a Search panel to show all open items that match a search.

This avoids you having to keep _copying_ tasks into your Today note to see them, but instead you can _see_ them all in one place in the Dashboard window.  From there you can quickly edit, complete, cancel or move any of these items to be due on different days/week/months, with the pop-up Edit Dialog:
<img src="task-dialog-2.7.0.png" width="600px" margin="8px" alt="dialog showing task + checklist action buttons" />

You start it with the **/show dashboard** command (aliases 'db' or 'sdb'). It automatically picks up the Theme from NotePlan and mimics it as far as possible (you're welcome).  There's an extensive set of **[keyboard shortcuts](#keyboard-shortcuts)** available: type <kbd>?</kbd> to see a list.

Here's an [old but good video from user George Crump](https://youtu.be/_lj8osSOvQc) that shows v2.0 in action, and how he lives in the Dashboard throughout his day:

[<img width="600px" alt="thumbnail" src="./dashboard-v2-GC-video-title.jpeg">](https://youtu.be/_lj8osSOvQc)

My suggestion is to think ahead. You may want to see overdue from yesterday now, but as your use grows you probably want to see more things from more places. E.g. I have a tag of things that I need to discuss with my Administrator, but these are spread across 30 different projects/areas. So I have a Section to show me them from whichever note they live in.
That's why Dashboard is as it is: don't keep *copying* things into Today, but *see* them all in one place in the Dashboard window.  Yes, it means keeping it open most of the time, but that's much easier than continually navigating around different notes.

[<img width="200px" alt="Buy Me A Coffee" src="https://www.buymeacoffee.com/assets/img/guidelines/download-assets-sm-2.svg">](https://www.buymeacoffee.com/revjgc)

## Header bar Controls
<img src="header-bar-2.2.0.png" width="500px" border="1pt solid" margin="8px" alt="Top right buttons"/>

From left to right these are:
- the **Perspective menu**, showing the currently-active [Perspective](#perspectives) (see below for more details).
- the **Refresh** button, which re-generates the whole display. If you [configure the setting](#configuration-settings) "Automatic Update interval" to any number > 0 minutes, then this should rarely be needed.
- a **Search** button that opens the Search panel. See [Search section](#search-section) below for more details.
- an **Add** button, which opens a dialog where you can add a new **Task**, **Checklist**, or **Reminder** to any relevant date/note/space. (Shortcut key: <kbd>a</kbd>)
- a **Filter menu** that allows quick access to what sections are shown, and some other display toggles:
    
    <img width="300px" src="filter-menu-2.7.0.png" border="1pt solid" margin="8px" alt="Filter menu"/>

- a **Settings menu** where you configure what subsets of tasks and checklists you want to see, and how they're displayed. See [Settings](#settings) below for more details. (Shortcut key: <kbd>,</kbd>)

<!-- _This Plugin requires the separate 'Shared Resources' plugin to be installed. It will offer to install it for you if necessary._ -->

## Perspectives
A **Perspective** is a named set of all your Dashboard settings, including which folders to include/ignore, and which sections to show. Each 'Perspective' has a name, and can be updated and deleted. 

To change between the various Perspectives click on this dropdown menu:

<img src="perspectives-selector-2.1.0.png" width="240px" border="1px" margin="8px" alt="perspectives selector" />

Use the Settings dialog to change your settings for the current perspective. When it notices you've changed something, it adds a `*` to the end of the perspective name. To update the definition of this perspective, select 'Save Perspective' from the dropdown menu.

The '-' Perspective is a default, which doesn't do any filtering. This can't be deleted.

## Updating and editing items from the Dashboard
All tasks and checklists shown in the Dashboard view can be marked as **complete** by clicking in its usual open circle or square.  The item is then completed in the NotePlan note, and removed from view in this list. You can also **cancel** the item by pressing **⌘ (command)** button when clicking on the open circle or square.

<img  src="complete+cancel-2.1.0.gif" width="440px" border="1pt solid" margin="8px" alt="example of completing or cancelling a task"/>

You can make many more changes by clicking on the **pencil** icon after each task. An **Edit Dialog** box pops up with many possible actions:

<img src="task-dialog-2.7.0.png" width="600px" margin="8px" alt="dialog showing task + checklist action buttons" />

- `+1d` moves to the next day's note
- `+1b` moves to the next business day's note (which ignores weekends)
- `this week` moves to this week's note, and `+1w` to next week's note. Tasks in the This Week section show just `next week` instead.
- `+2w` and `+3w` (shown for tasks dated to a week) move to the note 2 or 3 weeks ahead
- `today` moves to today's note (if it isn't already)
- `Later` dropdown offers other date intervals to move to
- `Pick date` moves to any date you choose, via a date picker
- `Unsched` on tasks in regular notes unschedules it -- i.e. removes its `>date`.
- `Complete` completes a task. The `Done <date>` completes an overdue task, but marks it `@done(...)` on the _original_ (earlier) task date, not today.
- `Cancel` cancels the task/checklist
- `Move to` opens the command bar asking which note + heading you want to move this item to
- `Priority ↑ ↓` increases/decreases the priority of the current item (i.e. the start of the underlying item goes from none -> `!` -> `!!` -> `!!!` -> `>>` or the other way)
- `Line type` dropdown switches an item between task, completed task, list, checklist, completed checklist, and plain text
- `Add item` lets you add a completely new task in any note under any heading without having to leave the Dashboard, or even the Interactive Processing flow. (This is the same as running the '/quick add task under heading' command from the Quick Capture plugin.)
- `Indented lines` shows the lines indented under the item. **Add Indented lines** opens an empty set ready to type. **View/Edit Indented lines** shows existing lines formatted; click them (or the pencil) to edit the raw text. **Save** writes them under the item, and **Close** hides them.

You can also update the text of the item itself, which is saved whenever you press the `Update` button (or any of the other action buttons). You can press `ESC` key to close the dialog, or click on the `X` button.

### Moving/Scheduling items
A very common action is to move items from calendar note to another, or to a regular note, using the Edit Dialog (shown above). The Dashboard supports many different possible workflows, which will hopefully suit all users.  The main choice is whether to:
- **move items** from one note to the other -- which deletes from the origin note; or
- **(re)schedule items** -- which makes a *copy* in the destination note and appends a `<date` indicating the date it was copied from.

You make this choice in the '(Re)schedule items in place, rather than move them?' setting. There's also a sub-setting if you want to (re)schedule:
  - Use simplified (re)scheduling method?: By default this is off, but if selected then the item simply has its `>date` updated in the note it is in. It does not show with the special 🕓 task icon, and a copy isn't added into the date its being scheduled to. (This is my much preferred way of operating, and avoids duplicating unfinished tasks in calendar notes.)

There are also options about whether to make the same **heading (or hierarchy of headings) appear** in the destination note. The settings that control the options are in the section 'Moving/Scheduling Items':

- Section heading to add/move new tasks under: When moving an item to a different calendar note, or adding a new item, this sets the Section heading to add it under. (Don't include leading #s.) If you leave this field blank, it will prompt you each time which heading to use. If you want new tasks to always appear at the top of the note, use `<<top of note>>`. Likewise for `<<bottom of note>>` if you want them to appear at the bottom. Or if you want the current hierarchy of headings to be maintained in the new note, use `<<carry forward>>`.
- Heading level for new Headings: level 1-5 to use when adding new headings in notes. This can also be set to `0`, which tells the Dashboard to only create the wanted heading if it isn't already present in the destination note.

There are several detailed options:

- Move sub-items with the item? If set, then indented sub-items of an item will be moved if the item is moved to a different note.
- Use '>today' to schedule tasks for today?: You can have tasks scheduled for today to use `>today` or the current date. If you use `>today`, the task will automatically move to tomorrow if not completed. If you use the current date, the task will not automatically move and will show as an overdue task. 

### Interactive Processing Dialog
<img src="task-dialog-IP-mode-2.1.8.png" margin="8px" width="600px" alt="interactive processing mode" />

In sections with more than 1 item, a `>> N` button is available (where `N` is the number of items). This brings up the **edit dialog**, but in 'interactive processing' mode, with extra buttons in the header to move forward (or backward) between the items. This allows you to more quickly go through a set of items, and take different actions for each one.

Note:
- you can break out from the sequence at any time by closing the dialog.
- by default this only processes tasks that are currently shown -- so it won't process any ones of lower priority that you have hidden. If you turn off the setting 'Do "Move all items" buttons only move shown items when filtering?', then `>> N` and Interactive Processing include those hidden lower-priority items as well.
- for **Active Projects** and **Projects to Review**, `>> N` walks project rows only (not the next-action tasks under them). Active Projects allows skip back; Projects to Review is forward-only. **Start Reviews** is unchanged.
- there are 3 settings that control aspects of this in the Dashboard Settings dialog.

### Add items on a calendar section
<img src="add-buttons-2.7.0.png" border="1px" margin="8px" width="200px" alt="add buttons" align="right"/>
On the Today, Tomorrow, Week, Month, Quarter, and Year sections there is an add icon for that period's note. Where a next period exists, an arrow icon adds to that next note. Each opens the header **Add dialog** on Task, with that note already selected (and the usual default heading). You can switch to Checklist or Reminder in the same dialog.

### Move 'All -> ...' buttons
Some sections have <kbd>All ->  ...</kbd> buttons. They move or schedule all the items in that section to the destination e.g. from Today to Tomorrow's daily note. This includes any hidden as lower-priority items, unless you have the 'Do "Move all items" buttons only move shown items when filtering?' setting turned on.

The 'Move not (re)schedule?' setting controls whether it will move or (re)schedule the items. However if you want to use the other action on a particular set of items, you can ⌘-click the button, and it will for this time only use the other action.

On macOS, if there are more than 20 items to move, then it will first check whether you want to proceed.

Note: _Please be careful_: NotePlan doesn't provide a proper Undo/Redo mechanism for plugins, so these Move operations can't easily be undone. If you do need to do so, then you'll need to use the 'Versions' feature on all the notes the tasks were moved from and to. You probably want to be using NotePlan's 'Create a full copy Backup' feature, or a system-wide Backup tool, such as Apple's own TimeMachine.

## Keyboard shortcuts
From v2.9 you can work through your items without using the mouse. (<kbd>⌘</kbd> is Command, <kbd>⌥</kbd> is Option, <kbd>^</kbd> is Control, and <kbd>⇧</kbd> is Shift.) Press <kbd>?</kbd> in the Dashboard to see a list of these shortcuts.

These work when the Dashboard window has the focus, but not while you are typing, or when a dialog or menu is open. If they don't seem to work, click on an empty part of the Dashboard first.

To select an item (nothing is selected until you press one of these keys):

| Keys | What it does |
| --- | --- |
| <kbd>↓</kbd> or <kbd>j</kbd> | Next item |
| <kbd>↑</kbd> or <kbd>k</kbd> | Previous item |
| <kbd>⇧↓</kbd> / <kbd>⇧↑</kbd> | Next / previous section |
| <kbd>Esc</kbd> | Clear the selection |

To act on the selected item:

| Keys | What it does |
| --- | --- |
| <kbd>Space</kbd> | Complete it |
| <kbd>x</kbd> | Cancel it (tasks and checklists only) |
| <kbd>⌫</kbd> | Delete it, after checking with you |
| <kbd>e</kbd> | Open its edit dialog |
| <kbd>c</kbd> | Open its edit dialog with the calendar already showing |
| <kbd>o</kbd> | Open its note. (Reminders open in the Reminders app.) |
| <kbd>⌥o</kbd> | Open its note in Split View |
| <kbd>t</kbd> | Move or (re)schedule it to today |
| <kbd>m</kbd> | Move or (re)schedule it to tomorrow |

The selected item has a coloured background and outline, in the accent colour of your theme. When an item is completed, cancelled, deleted or moved, the next one is selected. For projects, only <kbd>e</kbd>, <kbd>c</kbd>, <kbd>o</kbd> and <kbd>⌥o</kbd> apply.

For the controls in the header bar:

| Keys | What it does |
| --- | --- |
| <kbd>r</kbd> | Refresh |
| <kbd>/</kbd> or <kbd>s</kbd> | Open the **Search** panel |
| <kbd>a</kbd> | Open the **Add** dialog |
| <kbd>f</kbd> | Open the **Filter** menu |
| <kbd>p</kbd> | Open the **Perspective** menu. Use <kbd>↓</kbd> and <kbd>↑</kbd> then <kbd>Enter</kbd> to choose one. |
| <kbd>,</kbd> | Open the **Settings** window |

To move between controls, in the main window and in dialogs:

| Keys | What it does |
| --- | --- |
| <kbd>Tab</kbd> / <kbd>⇧Tab</kbd> | Next / previous button, switch or input field. This skips links, and icons without a border. |
| <kbd>Space</kbd> | Press the button, or change the switch |

In dialogs, menus and panels:

| Keys | Where | What it does |
| --- | --- | --- |
| <kbd>Esc</kbd> | Any dialog, menu or Search panel | Close it |
| <kbd>Esc</kbd> | Settings window | Clear the filter, if there is one. Otherwise close the window without saving. |
| <kbd>Esc</kbd> | Child lines editor, with unsaved changes | Discard the changes. (Press again to close the dialog.) |
| <kbd>Tab</kbd> / <kbd>⇧Tab</kbd> | Child lines editor | Indent / outdent the selected lines |

You can also hold down modifier keys while clicking:

| Click | Where | What it does |
| --- | --- | --- |
| <kbd>⌘</kbd>-click | A task or checklist's open circle or square | Cancel the item |
| <kbd>^</kbd>-click | A task or checklist's open circle or square | Delete the item |
| <kbd>⌘</kbd>-click or <kbd>^</kbd>-click | A reminder's circle | Delete the reminder |
| <kbd>⌘</kbd>-click | An item's edit icon | Open its edit dialog with the calendar already showing |
| <kbd>⌘</kbd>-click | A [Move 'All -> ...' button](#move-all----buttons) | Move rather than (re)schedule the items, or vice versa |
| <kbd>⌥</kbd>-click | A task, checklist or note title | Open the note in Split View |
| <kbd>⌘</kbd>-click | A task, checklist or note title | Open the note in a floating window |

## Due dates and start dates
Dashboard extends the NotePlan syntax for tasks, to optionally allow both **start and due dates** on a task/checklist. A **due date** is specified as `!YYYY-MM-DD` or `!>YYYY-MM-DD`, and a week due as `!YYYY-Wnn` or `!>YYYY-Wnn`. A scheduled date on the same line (`>YYYY-MM-DD` or `>YYYY-Wnn`) is then treated as the **start date**.

- From the start date through the due date, the open task appears in **Today** (day dates) or **This Week** (week dates). With no start date, it appears on the due day, or during the due week.
- While the due date is still today or ahead, the task stays out of **Overdue**. After that day (or after the last day of the due week) it is overdue.
- A blue flag chip shows when the due date is within the number of days in the setting "When to start showing due dates?" (default 5), including today and overdue. The (start) date is left off the task line while that chip is shown. A later due date stays on the line as its own chip. A week due counts days when it is within 6 days, and whole weeks otherwise.
<img src="task-nearly-at-due-date.png" border="1px" margin="8px" width="600px" alt="A task flagged as being nearly at the due date"/>
- A red flag chip shows when the task is past its due date:
<img src="task-past-due-date.png" border="1px" margin="8px" width="600px" alt="A task flagged as being past due date"/>

The `!>date` syntax is found in calendar notes and regular notes. A plain `!date` is only found in calendar notes. (This is because of a technical limitation in the API.)

## Other notes about the Dashboard display
The Dashboard uses a flexible HTML-based display, that's entirely different technology from NotePlan's editors. Behind the scenes it cleverly translates your current NotePlan theme into its CSS equivalent. (You're welcome.)

The display is **responsive**: change the width of the window, and it will change from narrow to normal to multi-column layout. Note: some of the buttons are hidden when running on iOS or iPadOS because of limitations in the environment the Dashboard runs in. We are hopeful these will be removed in time.

The items are shown **sorted** first by increasing time (where there is a time block), then by decreasing priority. And it **de-duplicates** items that would appear twice in a list where the lines are sync'd together.

There's a UI toggle "**Hide lower-priority items?**". If this is on, then it works out the highest priority shown tasks from all sections, and then hides all the other items at lower priorities in all shown sections. (You mark priority on items in the usual way for NotePlan, by adding a `>>`, `!!!`, `!!` or `!` at the beginning of the item.)

The top bar has a **count of tasks done today** (when there is enough space). This includes all those completed in project notes, not just from the calendar sections shown -- and it is **not** filtered by the current Perspective (folders to include/exclude, Spaces, ignore terms, etc.). Note: this requires having the NotePlan setting 'Todo > Append Completion Date' setting turned on, as otherwise we can't tell when a task is finished. (As @done(...) dates don't get appended to completed checklists, it's not possible to count completed checklists.) When you complete a task in a project note, it will be included the next time the Dashboard is refreshed, automatically on manually.

Calendar sections (Today, Yesterday, Week, Month, etc.) can optionally show a **progress count** and circle under the section title (setting: "How to show progress in Calendar sections?"). Those counts are **not** filtered by the current Perspective. **Today** section progress counts tasks completed today that belong to today (scheduled for today, or sitting in today's daily note). The header "done today" total still counts **all** tasks completed today in any note you have edited today (including project notes). Other calendar sections count completions in that section's calendar note whose `@done` date falls inside that period (e.g. Yesterday uses `@done(yesterday)`; This Week uses `@done` dates within the current week).

The display will **automatically refresh** in the background if you set the "Automatic Update interval" to any number > 0. This number is the number of minutes after the window is idle when it will refresh the sections you want to display. You can also press the 'Refresh' button at any point, and/or you can set a trigger (see below).

<img src="teamspace-title-2.3.0.png" width="300px" margin="8px" border="1px solid grey" alt="example of (Team)Space title" align="right"/>The Dashboard will show notes held in any **(Team)Spaces** you are part of. It shows with the title of the (Team)Space in green with the (Team)Space icon, before the note title.

You can specify which (Team)Spaces and/or the Private notes you wish to include in the current Perspective.

### 'Wins' section
See this [Video Walkthrough of the 'Wins' section](https://www.youtube.com/watch?v=hdJZhR9v6fQ)

(From v2.4) **Wins** is an optional section for your highest-priority open tasks -- the ones you treat as "big rocks" or must-do wins for the period. It gathers matching items from the current calendar notes, and shows them together at the top of the Dashboard.

Turn it on in Settings with "Show chosen 'Wins' priority marker as a separate section?". That also turns the Wins section visibility on or off. Choose which marker counts as a Win with '"Wins" priority marker': `>>` (default; NotePlan's top priority), `!!!`, `!!`.

Mark a task in the usual NotePlan way (e.g. start the line with `>> `). Only open items with that exact marker from the enabled calendar sections above are included. Yesterday, Tomorrow, Last Week, Overdue, Tags, Priority, and Reminders are not sources for Wins.

When Wins is enabled:

- Matching win items are **removed from** those calendar sections in the display, so they appear in Wins rather than twice.
- With "Hide duplicates?" on, Wins keeps the item ahead of other sections (see [Hide Duplicates](#hide-duplicates)).
- Wins use a slightly different background so they stand out.
- The setting "Hide lower-priority items?" still works as usual for `!` / `!!` / `!!!`, but the Wins marker is **excluded** from that calculation. A Win is never treated as "just another high priority" that forces everything else to hide -- Wins stay in their own section, and lower-priority filtering uses the highest among the remaining `!` / `!!` / `!!!` items only.

Note: The **Periodic Reviews** plugin helps you write and review these "big rocks" tasks each day/week.

### Time Block / Timed Items / Timed Reminders section
[Time blocks in NotePlan](https://help.noteplan.co/article/121-time-blocking) are a helpful way to help you plan your days. NP shows them in its calendar sidebar. When the **Time Block** section is enabled, the Dashboard shows today's time blocks from your daily note at the top of the window. For example:

<img src="timeblock-section-2.1.0.png" width="740px" margin="8px" border="1px solid grey" alt="current timeblock section" /><!-- TODO: -->

It shows the time first, minus any 'Text must contain' string that you have set in NP's 'Todo' settings pane. Where a time block is defined on a heading or list item, then the calendar+clock icon is shown in place of the task/checklist icon.

When **Show Reminders** is on (Filters), this section additionally shows today's Apple Reminders that have a due time. By default (**Hide timed reminders until their due time?** in Settings) they appear only once that due time has been reached; turn that setting off to show them in Timed Items immediately. The section refreshes about once a minute while the Dashboard window is visible. The section appears if **either** Time Block or Show Reminders is enabled (or both). With Show Reminders on and Time Block off, only those timed reminders appear (title **Timed Reminders**). With both sources present the title is **Timed Items**; with Show Reminders off it stays **Time Blocks**.

### Reminders section
<img src="reminders-section-2.7.0.png" width="740px" margin="8px" border="1px solid grey" alt="reminders section" />

Incomplete items from your **Apple Reminders** lists can appear across several Dashboard sections. 

See this [Video Walkthrough of the 'Reminders' integration and section]( https://www.youtube.com/watch?v=tdECGIwSDHU) (from v2.4).

The Filters menu has a single "Show Reminders?" toggle: when off, reminders appear nowhere.  Finer controls live in Dashboard Settings:

- "Reminder Lists to Use" -- comma-separated list of Apple Reminders lists to use in this Perspective. Leave blank to use the lists enabled in NotePlan's Preferences > Calendars > Reminders. Lists named here are included even when NotePlan usually excludes them.
- "Hide timed reminders until their due time?" -- when on (default), timed reminders due later today stay hidden until that time; when off, they appear in Timed Items immediately.
- "Show Undated/Overdue Reminders?" -- undated reminders in the dedicated Reminders section, and past-dated reminders in Overdue (Overdue section must also be enabled).

Reminder rows show the list name, location and notes, and use the list's Apple Reminders color as an accent. (The 'flagged' status is not available outside Apple Reminders.)

Open reminders are split across the Dashboard rather than shown in a single list:

| Reminder | Where it appears |
| -------- | ---------------- |
| Due today **with a time**, and that time has been reached (or hide-until-due is off) | **Timed Reminders** / **Timed Items** (with any active time blocks) |
| Due today **with a time**, but still in the future (and hide-until-due is on) | hidden until that time |
| Due today **without** a time | **Today** |
| Due yesterday | **Yesterday** (or **Overdue** if Yesterday is off) |
| Due tomorrow | **Tomorrow** (ignored if Tomorrow is off) |
| Older than yesterday | **Overdue** |
| Undated | **Reminders** section |
| Dated after tomorrow | not shown |

The same Yesterday → Overdue spill applies to open tasks in yesterday's daily note (and items scheduled to yesterday): when the Yesterday section is hidden, those tasks appear in Overdue alongside dated overdue tasks and any spilled yesterday reminders.

Priority from Apple Reminders (none / low / medium / high) is mapped to Dashboard levels matching task `!` / `!!` / `!!!` styling. They also participate in "Hide lower-priority items?" Filtering, and reminder lists sort by time, then priority, then date.

On Reminder items, you can take the following actions, all of which are reflected in Apple Reminders too:
- Click the **circle** icon to complete the reminder;
- **Ctrl-click** the circle to delete the reminder;
- Click the reminder **content** to open it in the Apple Reminders app (requires NotePlan v3.21.2 or later).
- Use the **+** button on the Reminders section heading to open the header **Add** dialog on Reminder: enter the text, choose the list, and optionally a date and time. You can switch that dialog to Task or Checklist. (Note: requires NP 3.21.2.)
- Click the **pencil** icon to open the Reminder edit dialog:

  <img src="reminders-edit-dialog-2.7.0.png" width="600px" margin="8px" alt="reminder edit dialog" />

### Search section
<img src="search-panel-2.8.0.png" width="726px" margin="8px" border="1px solid grey" alt="Search panel" />

Click on the search icon in the Header to open the **Search panel** (from v2.8). Here you can search for open tasks and checklists across your regular and calendar notes. Type your search terms, and press <kbd>Enter</kbd> or click `Search`. The button shows "Searching ..." while the search runs, and then the panel closes and the results appear in a Search section.

To close the panel without searching, click `Cancel` or the `X` icon, press <kbd>Esc</kbd>, or click outside the panel.

The switches control what is searched:
- **Include Regular notes** and **Include Calendar notes**: at least one of these needs to be on.
- **Apply Perspective filtering?**: if on, the results are filtered by the current Perspective's "Folders to Include", "Folders to Exclude" and "Exclude items containing term(s)" settings. ("Spaces to Include" and "Calendar note terms to include" aren't used in searches.) If off, the search ignores all of these.
- **Include future items?**: if off, the search leaves out items dated in the future, and those from future calendar notes.
- **Case sensitive searching?**: if on, search term `Budget` won't match `budget`.
- **Match full words only?**: if on, search term `plan` won't match `planning`.

These setting switches are remembered between searches, and aren't saved into Perspective settings.

Hover over (or tap) the `?` icon to see the **search syntax** you can use. From NotePlan v3.18.1 this is [NotePlan's own advanced search syntax](https://help.noteplan.co/article/269-advanced-search). (Earlier versions of NotePlan use a simpler syntax, without the operators such as `date:`.) For example:
- `budget travel` finds items with both words
- `(budget OR travel)` finds items with either word
- `budget -travel` finds items with `budget` but not `travel`
- `date:this-week budget` finds items in this week's calendar notes, and items in regular notes that are scheduled for this week.

As the Dashboard only shows open tasks and checklists, operators such as `is:done` won't find anything here.

Some folders are left out of all searches, whichever switches you use. You can change which ones in the "Folders to exclude from searches" setting (see [Search Section settings](#search-section-settings)).

<!-- You don't need to have the Search Extensions plugin installed to search in the Dashboard. But if you do, these searches also use its settings for the maximum number of results, and for the sort order that decides which results are kept if there are more than the Dashboard's "Max number of items to show in a section". -->

The Search section stays until either you manually refresh the dashboard, or you click the close `[x]` button. This means you can edit the items like any other section contents, and also use Interactive Processing.

### #tag/@mention sections
The "#tag/@mention Section" will show all open tasks/checklists that include the #tag or @mention of interest. This is a good way of showing all `#next` actions, for example, or all which involve `@007`.

v2.3 introduces '**noteTags**'. These allow you to treat all the open items in a whole note as having a particular tag or mention applied to it. To use this, simply add a `note-tag` field in the frontmatter for the note, with the tag(s)/mention(s) in a list. 
For example in this note:
```md
---
title: Bring down the SPECTRE organisation
note-tag: #ProjectSPECTRE, @007
---
* High speed chase to find the SPECTRE HQ
* Listen in on the SPECTRE Head briefing his operatives
* Use @Q's latest device to put most of the operatives out of action
```
all three tasks will be included in a `#ProjectSPECTRE` Section.

You can use the '#Tags' section to create a "deferred date" function. To do this tag something as (for example) `#next` and then schedule it with a day in the future.On that future date, it will show up in this `#next` section. (Thanks to @george65 for spotting this use case.)

### Project section
If you use the **[Projects & Reviews Plugin](https://github.com/NotePlan/plugins/tree/main/jgclark.Reviews)**, the Dashboard will show up the projects ready for review. It reads this from a hidden list that's updated every time its **/project lists** command is run, or you **/finish project review** on a project note.  **Note**: It uses that Plugin's definition of which folders to look in for Project notes, rather than the Perspective's definition, so that the display in both plugins stay aligned.

<img src="project-dialog-2.7.0.png" width="600px" margin="8px" alt="project action buttons" />

The actions available in the Project Edit dialogs are:
- `Start`: does the same as the button of the same name in the Project & Reviews plugin, and is the equivalent of its **/start reviews** command. See the documentation for how that works, and which commands to follow it with once you've done reviewed the note.
- `Finish Review` does the equivalent of the "/finish review" command, marking that project as @reviewed today.
- the various `Skip ...` buttons do the equivalent of the "/skip project review" command, that override (or skips) the normal review interval by the duration given. This adds a `@nextReview(...)` to the note's metadata. See [Project + Reviews documentation](../jgclark.Reviews/README.md) for more details.
- `Skip to Date` skips  to any date you choose, via a date picker
- `Toggle Pause`, `Complete` and `Cancel` and `New Interval` buttons, that each mimic the same command from the Project & Reviews plugin
- shows the latest 'Progress' comment for a project (if set), and an `Add` button to add a new progress comment.

Both Project sections also support **Interactive Processing** (the `>> N` button) when there is more than one project row: same project edit dialog, walked one project at a time. See [Interactive Processing Dialog](#interactive-processing-dialog) above.

### Overdue section
This finds open items with a schedule date (e.g. `>2025-01-22`) in the past. This can generate a lot of tasks, and take a while, so there's a setting "Number of days to look back for Overdue tasks", which if set to any number > 0, will filter by the `>date` (if present) or on date of a calendar note.

If the **Yesterday** section is turned off, Overdue also includes open tasks from yesterday's note and items scheduled to yesterday (the same spill pattern used for yesterday reminders).

You can set the "Sort order for Tag/Mention and Overdue items": 'priority' shows the higher priority (from `>>`, `!!!`, `!!` and `!` markers), 'earliest' by earliest modified date of the note, or 'most recent' changed note.

### Priority section
This finds all **unscheduled** open items with a priority set (with `>>`, `!!!`, `!!` and `!` markers). Items that already have a `>date` (or `>today`) are left out on purpose: they belong in the Calendar period sections and/or **Overdue**, not here. Priority is the undated raised-priority backlog. Note: _a full vault scan is slow because NotePlan has no Priority API like `listOverdueTasks`_. From **2.5.0.b1** Dashboard keeps a local **Priority note-index cache** (similar to the Tag cache) so warm refreshes only open candidate notes; the first run after install may still do a full scan and then build the cache in the background.

David's advice is: "Priority tasks float to the tops of their individual sections already. And I go through all overdue tasks and handle them so that section stays small after you bite the bullet and do it once."

### Notes section
<img src="Notes-section-example-2.8.0.png" width="650px" margin="8px" border="1px solid grey" alt="Notes section, showing a Template note />

(From v2.8) This optional section shows the contents of one note, with its Markdown formatting. For example, you could use it to show a 'Verse of the Day' note, or some Countdowns (as above), or to keep your current goals in view. Each Perspective can show a different note.

To use it:
1. choose the "Note to show" in the Dashboard's settings (see [Notes Section settings](#notes-section-settings))
2. save the settings. This also turns on "Show Notes" in the Filter menu, which is otherwise off by default. You can turn it off there at any time to hide the section.

Only the **body** of the note is shown, not its title or any frontmatter. The section is for reading only: to change the note, click on its title under the section heading to open it. Changes to the note are shown the next time the Dashboard refreshes.

By default it comes near the top of the Dashboard, after any Search section. You can move it using "Reorder Sections" in the settings.

If the note you choose is in the **Templates folder** (or one of its sub-folders), then the [Templating plugin](https://noteplan.co/plugins/np.Templating) renders it, and the section shows the result. The template is run again every time the section refreshes, including automatic refreshes, so:
- avoid templates that ask for input, as they would ask you again on each refresh
- avoid templates that change notes, as they would make those changes on each refresh
- avoid templates that are slow to run (for example, that fetch from the web), as the Dashboard waits for them.

#### Widgets for templates
The **/Create Dashboard Notes Template Sample** command makes a starter template with countdowns, progress bars, the weather and a random Bible verse. Edit it as you wish, then choose it as the "Note to show". If you run the command again, it asks before overwriting your version.

It uses these functions, which for now only work in templates shown in the Dashboard's Notes section:

| Function | What it shows |
|---|---|
| `widgets.countdown(label, date, days)` | Days until that date. It only appears when the date is no more than `days` away (default: 60), and disappears once it has passed. Put each one on its own line. |
| `widgets.progress(period)` | A bar for how much of the `'week'`, `'month'`, `'quarter'` or `'year'` has gone |
| `widgets.workdaysLeft(period)` | The number of weekdays left in that period, including today. It doesn't know about public holidays. |

A countdown's date can be:
- a date that happens once, e.g. `'2027-06-01'`
- a date that happens every year, e.g. `'12-25'` (`YY-DD`)
- `'chanukah'`, `'passover'`, `'easter'` or `'thanksgiving'` (US), which are worked out for each year. Chanukah and Passover are counted to the evening they begin.

For example:
```
<%- widgets.countdown('🎄 Christmas', '12-25', 60) %>
<%- widgets.countdown('🕎 Chanukah', 'chanukah', 60) %>
<%- widgets.countdown('✈️ Holiday', '2027-06-01', 90) %>
<%- widgets.progress('year') %>
```

If you use the [Habits & Summaries plugin](https://noteplan.co/plugins/jgclark.Summaries), you can also show today's totals for your #tags and @mentions:
```
<%- todayProgressFromTemplate({ todayProgressItems: '@exercise,@water', todayProgressHeading: '' }) %>
```
Keep the empty `todayProgressHeading`, as otherwise it adds a 'Refresh' link that writes to your daily note.

Or, to show a summary of a longer period, such as the last 7 days (this needs v1.3.1 or later of that plugin):
```
<%- progressUpdate({ period: 'last7d', progressDestination: 'return', progressHeading: '' }) %>
```
Keep both `progressDestination: 'return'` and the empty `progressHeading`. Without the first (or with an earlier version of that plugin) it writes to a note on every refresh, rather than showing the text here. Without the second it adds a 'Refresh' link that writes to the open note.

### Hide Duplicates
When **Hide duplicates?** is on (Filter menu), the same open item is shown in only one section. Matching is by note filename + task content (or sync block ID / reminder id when present). Which section keeps the item is controlled by a fixed priority order (not necessarily the on-screen section order):

1. **Wins**
2. **Time Block / Timed Items** and **Reminders** (timed copies win over later sections)
3. **Tag/Mention** sections
4. Calendar periods (**Today**, Yesterday, Tomorrow, Last Week, This Week, Month, Quarter, Year)
5. **Priority**, then **Overdue**

So by default a task that appears in both Today and a TAG section is kept in TAG and stripped from Today. Project and Search sections are never part of this dedupe.

But note that when 'Calendar note terms to include' is set (e.g. a Perspective focused on `Home` or `#acme`), Hide Duplicates temporarily prefers calendar periods, and Overdue over Tags, so matching items stay in Today/Overdue (and Wins) rather than only in the TAG section.

## Configuration Settings
Dashboard provides a quick access Settings window, accessed from the cog wheel at the top right of the dashboard window -- or you can press <kbd>,</kbd>. (This replaces the normal method of going to the NotePlan Preference Pane, and finding the right Plugin.)

<img width="550px" src="settings-dialog-2.1.0.png" alt="Settings dialog"/>

### Opening the Dashboard
- **Default Dashboard Window Type**: On NotePlan 3.20.1 and later, choose how **/show dashboard** opens the Dashboard: 
- `Main Window` (take over the main editor area; default)
- `New Window` (separate floating window)
- `Split View` (split in the main window).
This is a Dashboard-wide setting (the same for all Perspectives), not stored per Perspective.

### What to Include and Exclude
The settings in "What to Include and Exclude" control what Spaces, folders and items are included and excluded in Dashboard's many sections. It includes the folders from the first setting, and then removes any specified from the next setting. Reminder list selection lives under **Reminders Section** (below). Finally, individual lines in notes can be ignored by adding terms:

- **Folders to Include**: Comma-separated list of folder(s) to include when searching for open or closed tasks/checklists. The matches ared partial, so 'Home' will include 'Home' and 'The Home Areas' etc. If left blank, all folders are included. Note: Calendar notes are always included, where relevant.
- **Folders to Exclude**: Comma-separated list of folder(s) to ignore when searching for open or closed tasks/checklists. The matches are partial, so 'Work' will exclude 'Work' and 'Work/CompanyA' etc.  Where there is a conflict, exclusions will take precedence over inclusions.  To ignore notes at the top-level (not in a folder), include '/' in the list. (@Trash and @Templates are always ignored. Other special folders need to be specified where a section can show them, e.g. @Archive in a #tag section.)
- **Calendar note terms to include**: Comma-separated list of terms for calendar notes only. A task is included if any heading above it starts with one of these values (case-insensitive prefix; e.g. `Wins` matches `Wins for 2026 Q2`), or if the task text itself contains the term (e.g. `#acme`, `@acme`, or `acme`). The destination of a labeled markdown link `[label](url)` is ignored (the label is still matched), and the contents of `[[note links]]` are ignored. If left blank, all calendar items are included. Short terms can over-match. When this is set and Hide Duplicates is on, matching items stay in calendar / Overdue sections rather than only in a TAG section. Useful for Perspective focus (e.g. an ACME perspective with `acme` or `#acme`).
- **Ignore items in notes with these term(s)**: If set, open tasks/checklists with this word or tag will be ignored, and not counted as open or closed. (This check is not case sensitive.) This is useful for situations where completing the item is outside your control.
  - Apply to sections under headings in Calendar notes? If turned on, then all content in Calendar notes under headings that contains any of those phrases will be ignored. This applies to the preceding headings all the way up the H5->H1 hierarchy of section headings for that line. For example in the following note:
  ```markdown
  ## Work Tasks
  ### Project VENONA
  * Break Russia KGB cipher system >today
  * Find the identity of the moles
  ```
  If this setting contains `Work`, then the two tasks in the H3 section will also be ignored because it is under the H2 `Work Tasks` section.

### Moving/Scheduling Items
_The settings in the 'Moving/Scheduling Items' section are covered above_.

### Display settings
- Reorder Sections...: Clicking on the reveal triangle opens up a panel where you can drag'n'drop to change the displayed order of Sections. There's a button to reset to the plugin's default sort order.
- Max number of items to show in a section?: The Dashboard isn't designed to show very large numbers of tasks. This gives the maximum number of items that will be shown at one time in the Overdue and Tag sections. (Default: 30)
- Hide sections with nothing left to do?: When on, enabled sections with no open items are hidden after a refresh (or on first load). Completing the last item in a section still shows the usual "all done" message until the next refresh. If nothing is left to display (including after completing the last item), an info toast explains that your current settings and filters mean there are no items to show. (Default: off)
- Automatic Update interval: If set to any number > 0, the Dashboard will automatically refresh your data when the window is idle for a certain number of minutes.
- Theme to use for Dashboard: If this is set to a valid Theme name from among those you have installed, this Theme will be used instead of your current Theme. Leave blank to use your current Theme.
- Show referenced items in separate section? Whether to show Today's open tasks and checklists in two separate sections: first from the daily note itself, and second referenced from project notes. The same also goes for Weekly/Monthly/Quarterly notes.
- Show completed task count?: Show the number of tasks completed today at the top of the Dashboard. This total is not filtered by the current Perspective (see [Other notes about the Dashboard display](#other-notes-about-the-dashboard-display)). Note: For this to work, you need to have enabled "Append Completion Date" in the NotePlan Preferences/Todo section.
- How to show progress in Calendar sections?: If set to 'number closed', shows how many tasks were completed in the section heading (with a progress circle). If set to 'number open', shows how many tasks are still open instead. These counts are not filtered by the current Perspective. Today’s progress is tasks for today completed today; other calendar periods use `@done` dates inside that period in that calendar note. The header total remains all tasks completed today anywhere. Set to 'none' to hide.
- Hide priority markers? Hide the `>>`, `!!!`, `!!`, and `!` priority markers (if your theme uses priorities markers).
- Show note link for tasks? Whether to show the note link for an open task or checklist.
- Show folder name in note link? Whether to include the folder name when showing a note link
- Show scheduled date for tasks? Whether to display scheduled >dates for tasks in dashboard view.
- Show parent markers on items? If set adds an ellipsis icon on items that have indented lines, whether they are also shown or not.
- Indented sub-tasks are indented in the Dashboard only when their parent task is shown just above them in that section. If the parent is not in the list (filtered out, completed, in another section, or past the section limit), the sub-task is shown at the left with a small marker. A deeper sub-task stays indented under its own parent when that parent row is shown. For example:
<img width="350px" src="parent+child-markers@2x.png" alt="Examples of Parent and Child markers"/>

### Notes Section settings
- **Note to show**: The note to show in the [Notes section](#notes-section) for this Perspective. Click to choose a note, or type part of its title or folder to search for it. Use the 'x' button to clear it. (In the "Edit All Perspectives" table, instead give its full filename, including any folders and the file extension, e.g. `Work/Current focus.md`.) Only the body of the note is shown, not its title or any frontmatter. Notes in the `@Templates` folder are rendered as templates. If left blank (the default), there is no note to show, and so no Notes section.

### Tag/Mention settings
- #tag/@mention(s) to show: If this is set as a #hashtag or @mention, then all open tasks that contain it are shown in a separate section. This is a good way to show all `#next` actions, for example. Further, this can be used to turn this into a 'deferred' section, by setting the tag to show here the same tag that is also set to be ignored in the calendar sections above. May also be more than one, separated by a comma. NOTE: These tasks will only show up in their separate section, unless you have the 'Hide Duplicates' option turned OFF.
- Include #tag/@mention(s) scheduled to future dates? If set, then #tag/@mention(s) scheduled to future dates will be included in the Tag/Mention section. This is useful if you want to see all the #next actions, or items to discuss with `@Bob` for example.

### Search Section settings
- **Folders to exclude from searches**: Comma-separated list of folder(s) to leave out of all Dashboard searches. This includes their sub-folders, but not other folders with similar names. (Default: `@Archive, @Meta, @Searches, @Templates, @Trash`.) This is a Dashboard-wide setting (the same for all Perspectives), not stored per Perspective. If a search has "Apply Perspective filtering?" turned on, then that Perspective's "Folders to Exclude" are left out as well.

### Overdue Tasks settings
- Number of days to look back for Overdue tasks: If set to any number > 0, will restrict Overdue tasks to just this last number of days.
- Sort order for Overdue tasks: The order to show the Overdue tasks: 'priority' shows the higher priority (from `>>`, `!!!`, `!!` and `!` markers), 'earliest' by earliest modified date of the note, or 'most recent' changed note.

### Reminders Section
- **Reminder Lists to Use**: Comma-separated Apple Reminders list names for this Perspective, in the order they are shown in the Dashboard. The add-reminder dialog lists them in that order and selects the first one. Names must match exactly (after trimming). Leave blank to use the lists enabled in NotePlan's Preferences > Calendars > Reminders, in NotePlan's order. You can name lists that are disabled in NotePlan if this Perspective should include them.
- **Hide timed reminders until their due time?**: When on (default), timed reminders due later today are hidden until that time. When off, they appear in Timed Items immediately.
- **Show Undated/Overdue Reminders?**: Show undated reminders in the Reminders section, and past-dated reminders in Overdue (and related fallbacks). Requires Filters **Show Reminders** to be on.

### Interactive Processing settings
- Enable interactive processing for each section? If enabled, the Dashboard will display a button that will loop through all the open items in a given section and prompt you to act on them.
- Open note and highlight task when processing? If enabled, the Dashboard will open the note in the Editor and highlight the task in the note when it is processed. If this is turned, off, you can always open the note by clicking the task title in the dialog window
- Show interactive processing transitions? By default, interactive processing animates each change of item: the dialog grows in when it opens, and each new item slides in from the side. You can turn these off if you prefer. On iPhone/iPad you can also swipe the dialog left to skip to the next item.

### Filter Menu
The Filter menu includes the following toggles:
- Include context for tasks? Whether to show the note link for an open task or checklist
- Exclude tasks that include time blocks?: Whether to stop display of open tasks that contain a time block. (This setting does _not_ apply to the Time Block / Timed Items section.)
- Exclude checklists that include time blocks?: Whether to stop display of open checklists that contain a time block. (This setting does _not_ apply to the Time Block / Timed Items section.)

Note: if you have more than 1 device running NotePlan, then all the settings are shared across your devices.

### Backing up your settings
There are a lot of settings here, particularly when Perspectives are used. So I've added a "/backupSettings" command to take a Backup of your Dashboard settings.  This writes a copy of the `settings.json` file to dated version e.g. `settings_backup_20250524090402.json` in the same `<NotePlan root>/Plugins/data/jgclark.Dashboard/` folder. The `<NotePlan root>` varies depending on your sync settings. To find it, in any note go to the `...` menu and click on "Show in Finder", and then navigate up until you see a folder with `Notes` and `Plugins` sub-folders.

This can be triggered by a callback (documented below), so it can be automated in a Shortcut or other third-party tool.

Note: There's also the built-in NotePlan backup mechanism (Settings > Files > "Create a full copy") which includes all plugin settings. This cannot currently be automated.

### Updating the Dashboard automatically with a trigger
(Generally it is better to use the newer 'Automatic update' feature, but this older mechanism is retained for now.)

The dashboard window can automatically update when a change is made in the relevant calendar note(s) if you have [added a trigger to the frontmatter](https://help.noteplan.co/article/173-plugin-note-triggers) of the relevant daily/weekly/monthly/quarterly note(s). To get this added automatically to the daily note, turn on setting 'Add dashboard auto-update trigger when dashboard opened?' (details below).

Or you can use the **/add trigger to note** command from my [Note Helpers plugin](https://github.com/NotePlan/plugins/tree/main/jgclark.NoteHelpers/) which adds this:
```yaml
---
triggers: onEditorWillSave => jgclark.Dashboard.onEditorWillSave
---
```

Note: If you use the 'Overdue Tasks' section, this can add some delay before the dashboard window is updated if you have hundreds of overdue tasks 🥺. So this section is deliberately not updated when a trigger has fired. In practice this shouldn't matter, as editing your daily note won't change any overdue tasks.

## Miscellaneous Features
### Note Priority Delta
v2.4 adds the ability to change the displayed priority of all open items in a note by specifying a `note-priority-delta: N` attribute in the note's frontmatter. This adds `N` (or subtracts `-N`) to the priority of every item in that note. This is useful if you have a note where everything in it is important, for example a note about filing and paying taxes. This saves having to clutter the note with priority markers on every task.  Note: _This doesn't actually change the items, but just how they're displayed in the Dashboard_.

See this [Video Walkthrough of the Note Priority Delta feature](https://www.youtube.com/watch?v=yORM7BCHQLU)

## Controlling from Shortcuts, Streamdeck etc.
There are number of 'callback's you can use to control the dashboard from shortcuts, command line, Streamdeck etc.  As these can be fiddly to set up, I recommend using the **/Make Callback from Current Settings** command to generate the appropriately encoded callback URL. This is copied to the clipboard ready to paste elsewhere.

The simplest **opens (or refreshes) the Dashboard**, using the `showDashboard` call:
```
noteplan://x-callback-url/runPlugin?pluginID=jgclark.Dashboard&command=showDashboard
```

To open using a **specific named Perspective** use the `showPerspective` call. For example to start it in the 'Work' Perspective:
```
noteplan://x-callback-url/runPlugin?pluginID=jgclark.Dashboard&command=showPerspective&arg0=Work
```
This can also be used when it is already open to _switch_ Perspective.

You can also **give a list of sections you want to see** use the `showSections` call. For example, to show the today, tomorrow + @home mentions:
```
noteplan://x-callback-url/runPlugin?pluginID=jgclark.Dashboard&command=showSections&arg0=DT,DO,@home
```
Use `arg0=` followed by a comma-separated list of one or more of the following section codes:

| Section | Code | Section | Code |
| -------- | -------- | -------- | -------- |
| Time Block / Timed Items | `TB` | Today | `DT` |
| Yesterday | `DY` | Tomorrow | `DO` |
| This Week | `W` | Last Week | `LW` |
| Month | `M` | Quarter | `Q` |
| Projects | `PROJ` | Overdue | `OVERDUE` |
| Items with Priority | `PRIORITY` | Reminders | `REM` |
| tags / mentions from your settings | `#tag` / `@mention` | Notes | `NOTES` |

You can also **set a particular setting** using `setSetting` command:
```
noteplan://x-callback-url/runPlugin?pluginID=jgclark.Dashboard&command=setSetting&arg0=<settingName>&arg1=<value>
```

Or you can **set multiple settings in one call**:
```
noteplan://x-callback-url/runPlugin?pluginID=jgclark.Dashboard&command=setSetting&arg0=<settingName=value pairs separated by semicolons>
```

For the `setSetting` callbacks, the names of the possible settings (described above), and their types, are:

| Name | Type |
| -------- | -------- |
| separateSectionForReferencedNotes | true / false |
| filterPriorityItems | true / false |
| dashboardTheme | string |
| hideDuplicates | true / false |
| ignoreItemsWithTerms | string |
| ignoreChecklistItems | true / false |
| includedFolders | comma-separated values |
| excludedFolders | comma-separated values |
| foldersToExcludeFromSearch | comma-separated values |
| includedReminderLists | comma-separated values |
| showRemindersSection | true / false |
| showUndatedOverdueReminders | true / false |
| hideTimedRemindersUntilDue | true / false |
| showFolderName | true / false |
| includeTaskContext | true / false |
| rescheduleNotMove | true / false |
| useLiteScheduleMethod | true / false |
| newTaskSectionHeading | string |
| newTaskSectionHeadingLevel | 1-5 |
| excludeChecklistsWithTimeblocks | true / false |
| excludeTasksWithTimeblocks | true / false |
| showYesterdaySection | true / false |
| showTomorrowSection | true / false |
| showWeekSection | true / false |
| showMonthSection | true / false |
| showQuarterSection | true / false |
| showOverdueSection | true / false |
| showPrioritySection | true / false |
| showProjectActiveSection | true / false |
| showProjectReviewSection | true / false |
| showNotesSection | true / false |
| notesSectionFilename | string |
| maxItemsToShowInSection | number |
| hideEmptySections | true / false |
| overdueSortOrder | string |
| tagsToShow | string |
| useTodayDate | true / false |
| moveSubItems | true / false |
| enableInteractiveProcessing | true / false |
| interactiveProcessingHighlightTask | true / false |
| enableInteractiveProcessingTransitions | true / false |

Finally, you can **backup your Dashboard settings**:
```
noteplan://x-callback-url/runPlugin?pluginID=jgclark.Dashboard&command=backupSettings
```

## Team
I'm just a hobby coder, and not part of the NotePlan team, but I have spent at least 2 working months on this particular plugin. So if you would like to support my late-night work extending NotePlan through writing these plugins, you can through:

[<img width="200px" alt="Buy Me A Coffee" src="https://www.buymeacoffee.com/assets/img/guidelines/download-assets-sm-2.svg">](https://www.buymeacoffee.com/revjgc)

Since v2.0, **David Wertheimer** has become co-author, and did a huge amount of work to build a new framework for plugins to use React.  And of course, thanks to Eduard for continually improving NotePlan itself, and the APIs I've used to build my various Plugins.

Thanks, team!

## Support
The Dashboard requires the **Shared Resources** plugin to be installed as well, to work and display properly. The Dashboard should automatically offer to install it if it isn't already.

Do join the excellent Discord community around NotePlan, where the plugins and much more, is discussed and ideas shared. If you find an issue with this plugin, or would like to suggest new features for it, as well as commenting there you can raise an ['Issue' of a Bug or Feature Request on GitHub](https://github.com/NotePlan/plugins/issues). Please always re-start NotePlan before raising issues, as that clears things more often than it should.

I may ask you to run the special **/Generate Diagnostics file** command, and be ready to privately send me the note it produces. (This doesn't have any note data, but does have your folder structure, and all your Dashboard settings.)

iOS/iPadOS users: if you need support, and we ask for more logs, you can change the logging level by running the "/Change Logging levels" command. For technical reasons, this is not available through the main Settings menu inside the Dashboard.

## History
Please see the [CHANGELOG](https://github.com/NotePlan/plugins/blob/main/jgclark.Dashboard/CHANGELOG.md).
