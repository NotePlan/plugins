---
name: new-plugin-version
description: >-
  Set up the NotePlan project notes for the next version of one of @jgclark's plugins (particularly Dashboard) in the "Plugins" Space: make the version's folder and its "Bugs and smaller improvements" note, migrate left-over items from earlier versions, then offer to move unfinished notes across. Use when the user asks to start, set up or create the notes or folder for a new plugin version, e.g. "set up Dashboard v2.10".
---

# Setting up notes for a new plugin version

Works on notes in NotePlan's "Plugins" Space, not on files in this repo. Other members see changes there, so copy first, check, and only then remove.

## Access

Use NotePlan's own MCP tools (`noteplan_notes`, `noteplan_manage_note`, `noteplan_edit`, `noteplan_folders`) if connected. Otherwise call the same tools from its command line (the app may be called `NotePlan.app`):

```bash
N="/Applications/NotePlan Beta.app/Contents/MacOS/NotePlan Beta"
"$N" cli call noteplan_folders '{"action":"list","space":"Plugins"}' --json
"$N" cli call noteplan_notes '{"action":"list_actions"}' --json   # parameters
```

- Never write to `teamspace.db`: it is NotePlan's sync cache.
- Use the full `%%NotePlanCloud%%/...` filenames that `list` returns.
- `get` returns at most 20000 characters unless `length` is larger.
- Calls on different notes can run in parallel. Edits to one note cannot.

## 1. Work out the version

Folders are named `<Plugin> v<major>.<minor>`, e.g. `Dashboard v2.9`. Use the version the user gives. Otherwise compare the newest such folder with `plugin.version` in the plugin's `plugin.json`: if the plugin is ahead, use its version, else the next minor version. Say which you chose.

If the folder or note already exists, don't make a second one: read what is there, and only add what is missing.

## 2. Collect the left-over items

Read the notes in all the plugin's earlier version folders whose titles start with "Bug" or "Smaller" (e.g. "Bugs for Dashboard 2.5", "Smaller items for Dashboard 2.8"). Save a copy of each one you will change in the scratchpad.

- Open items are lines starting `* ` (task) or `+ ` (checklist), at any indent, without `[x]`, `[-]` or `[>]`. A plain `- ` line is a note, not an item.
- Take each item with everything indented under it, including finished sub-items, word for word. Keep tags, mentions, `>dates` and links.
- If only a sub-item is open under a finished parent, take the sub-item, and add the parent's text if it makes no sense alone.
- Items are often repeated across versions. Keep one, the fullest and newest.
- If a later note has the same item as done or cancelled, don't migrate it. Report it, and then change the old line to be a bullet instead, and append to the line ` (resolved in v<X.Y>)`, giving the version of that later note.
- Do mark tasks done because the changelog suggests it is, as long as it makes sense. Append to the line ` [marked complete by Claude from changelog mention at v<X.Y.Z> date YYYY-MM-DD]`.

## 3. Create the folder and note

Create the folder with `noteplan_folders create` (`space`: `Plugins`), then the note in it with `noteplan_manage_note create`:

- title: `Bugs and smaller improvements (v<X.Y>)`
- properties: `project: #project`, `status: #started`, `start: <today, YYYY-MM-DD>`, `review: 1w`, `icon: bug`. Leave out `reviewed` and `completed`.
- content, leaving out empty sub-sections except "Issues from recent work":

```markdown
Also Performance Improvements

## Bugs/Issues
### Issues from recent work
...
### from Earlier reports
* <bugs from earlier versions>

## Visual/Design improvements
* <single improvements>

## Smaller improvements
* <single improvements>

### <topic heading from the old note, with any issue number>
* <items that were under it>
```

`create` can return a filename without the folder in it. Use `list` on the new folder to check the note is there, and `get` to check all the text is.

## 4. Remove the migrated lines from the old notes

Only after that check:

1. Read each old note again. If it has changed since you copied it, stop and work out its items afresh.
2. Delete the migrated lines, and repeats of them, with `noteplan_edit delete_lines`, from the bottom up so that line numbers stay right.
3. Leave a heading if everything under it was migrated, but insert line after it `Note: all items migrated to later versions.` Leave finished items, the frontmatter and the rest alone.
4. Read it back, and compare it with what you expected.

## 5. Offer the other unfinished notes

List every other note in the plugin's earlier version folders whose `status` is `#notstarted` or `#started`: leave out the "Bug"/"Smaller" notes dealt with above. Also leave out notes with "script" in the title (in any case), such as "Video Demo Script: ...": these stay in the folder of the version they were written for, even if the user answers "all". Number them, and give each one's folder, status and number of open items. Point out any with no open items, which may just need completing.

Ask which to carry over: numbers, "all" or "none". Show the whole list in your message, as the question tool has too few options for it. Then stop: move nothing until the user answers.

Move the chosen notes whole, with `noteplan_manage_note move` and the new folder's full path. Don't change their titles, text or status. Check with `list` that they arrived.

## Report

Say what was created, how many items came from which notes, any repeats merged, and any items not migrated or that look finished already. Don't build, commit or change the plugin's code.
