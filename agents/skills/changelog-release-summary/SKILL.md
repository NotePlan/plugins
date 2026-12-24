---
name: changelog-release-summary
description: >-
  Summarize a NotePlan plugin's beta changelog entries into its full release
  entry. Use when the user asks to write, draft or fill in the release section
  of a plugin's CHANGELOG.md (e.g. "[2.8.0]") from its betas (b1, b2 ...), or to
  summarize or roll up all the beta releases for a version.
---

# Summarizing betas into a release changelog entry

Turns the `[X.Y.Z.bN]` entries in a plugin's `CHANGELOG.md` into one short
`[X.Y.Z]` entry for users. The 2.8.0 and 2.7.0 entries in
`jgclark.Dashboard/CHANGELOG.md` are good examples.

## Gather

1. Find the headings with `grep -n '^## ' <plugin>/CHANGELOG.md`.
2. Read every beta entry for this version in full, plus the previous full
   release's entry, to match that plugin's format.
3. Check `git status` and `git diff` for that plugin: the user may have
   uncommitted edits to keep. `plugin.whatsNewMarkdown` in `plugin.json`, if
   present, shows what they see as the highlights.

## Select and write

Write for users of the plugin, who have not seen the betas.

- Describe only the final state, compared with the last full release. If a later
  beta renames, changes or removes something from an earlier one, merge them. Use
  the final names for settings and commands.
- Leave out fixes to problems that only existed in the betas.
- Leave out `dev:` notes, setting keys, refactoring and retired feature flags.
- Be selective. Leave out small UI details such as menu order, animation speed
  and message wording. Fold the details of a headline feature into its bullet.
- Keep one bullet per feature, so a feature and its related command or options
  go together.
- Do keep changes to how existing things work that users need to act on, such as
  new search syntax, or needing to update two plugins together.
- Keep credits to contributors and issue numbers (`Thanks, @name; closes #802`).
- If a beta entry is unclear, check the README or code. If it is still unclear,
  say so in your reply, quoting the line, rather than guessing silently.

Group the bullets under these headings, in this order, leaving out empty ones:
`### New`, `### Improved`, `### Changed`, `### Removed`, `### Fixed`. Use
`### Removed` only if users will miss something. Put the most important items
first. Under a heading, don't repeat its word as a prefix (no `New: ` or `Fix: `).

Follow `agents/docs/writing-style.md` (plain ASCII punctuation, `- ` lists).

## Update the file

- Fill in the existing `## [X.Y.Z] YYYY-MM-DD` heading, or add one above the
  newest beta if there isn't one.
- Keep the beta entries' text unchanged, but wrap them all in one HTML comment
  below the summary, ending before the previous release. First check that they
  contain no `-->`, which would end the comment early.

```markdown
## [X.Y.Z] YYYY-MM-DD
### New
- ...

### Fixed
- ...

<!--
## [X.Y.Z.b2] YYYY-MM-DD
...

## [X.Y.Z.b1] YYYY-MM-DD
...
-->

## [previous release] YYYY-MM-DD
```

- Some plugins keep their betas visible or delete them. If the previous full
  release in that file does so, follow it instead.
- Only change `CHANGELOG.md`. Do not change `plugin.json`, build, or commit
  unless asked.

## Check and report

Go through the betas once more: each entry should be in the summary or left out
on purpose. Check the diff shows no lost beta text. In your reply, briefly list
what you left out and any line whose meaning you had to interpret, so the user
can correct it.
