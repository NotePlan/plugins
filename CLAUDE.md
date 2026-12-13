# Claude Code entry point

This file exists because Claude Code auto-loads `CLAUDE.md`. The shared hub for
all AI agents in this repo is imported below.

@AGENTS.md

## Claude Code wiring

Everything under `.claude/` is a symlink to the Cursor / shared source, so edit
the original, not the link:

- Skills: `.claude/skills/*/SKILL.md` -> `agents/skills/`
- Always-on rules: `.claude/rules/*.md` -> `.cursor/rules/*.mdc`
- Command: `.claude/commands/np-plugin-commands.md` -> `.cursor/commands/`
- Subagent: `.claude/agents/dashboard-log-debugger.md` -> `.cursor/agents/`
- SessionStart hook (warms the Flow server): `.claude/settings.json` runs
  `.cursor/hooks/flow-session-start.sh --claude`
