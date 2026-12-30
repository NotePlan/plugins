# Agent instructions (NotePlan plugins)

Hub for AI agents working in this repository. Read this first; follow links for
depth. Do not duplicate these rules into chat replies.

## Layout

| Path | Role |
| --- | --- |
| [`agents/skills/`](agents/skills/) | On-demand workflows (read the matching `SKILL.md` when relevant) |
| [`agents/docs/`](agents/docs/) | Canonical conventions and reference |
| [`.cursor/rules/`](.cursor/rules/) | Cursor always-on short rules (point here for full text) |
| [`.cursor/agents/`](.cursor/agents/) | Cursor specialized subagents |
| [`scripts/nplog/`](scripts/nplog/) | Log tool: [`README.md`](scripts/nplog/README.md) (usage), [`AGENTS.md`](scripts/nplog/AGENTS.md) (maintainer / parser) |

Root [`docs/`](docs/) is generated helper API HTML -- not agent instructions.

## Skills (use when relevant)

- **[nplog](agents/skills/nplog/SKILL.md)** -- read NotePlan plugin logs via
  `nplog --json`. Never grep the raw log. After an x-callback, use
  `--follow --wait-idle 5`.
- **[debugging-freezes](agents/skills/debugging-freezes/SKILL.md)** -- freezes,
  hangs, infinite loops, JSContext stalls.
- **[changelog-release-summary](agents/skills/changelog-release-summary/SKILL.md)** --
  summarize a plugin's beta changelog entries into its full release entry.
- **[new-plugin-version](agents/skills/new-plugin-version/SKILL.md)** -- set up the NotePlan notes for a plugin's next version, and migrate left-over items from earlier ones.

Cursor also loads these from `.cursor/skills/` (`SKILL.md` file symlinks into
`agents/skills/`). Claude Code: same under `.claude/skills/`. Specialized Dashboard
debugging: [`.cursor/agents/dashboard-log-debugger.md`](.cursor/agents/dashboard-log-debugger.md).

## Docs (canonical conventions)

- **[programming.md](agents/docs/programming.md)** -- imports, domain facts,
  style, helpers, testing, settings path, changelog
- **[react-html.md](agents/docs/react-html.md)** -- React memoization, Promise
  polyfills, DynamicDialog, theme CSS variables
- **[writing-style.md](agents/docs/writing-style.md)** -- plain ASCII punctuation,
  Markdown lists, raw markdown for deliverables

## Non-negotiables (always)

1. Static `import` only -- no `require`, no dynamic imports (Rollup).
2. Do not `npm run build` plugins; leave builds to the programmer. React/
   WebView plugins: `npc build:react <plugin-id>` (performRollup then
   `plugin:dev`; `npc plugin:dev` alone does not refresh `requiredFiles/`
   bundles) -- see `agents/docs/programming.md`.

3. Do not commit or push unless the user explicitly asks.
4. Never grep the raw NotePlan log -- use the nplog skill.
5. Prefer `npx flow` for typecheck. Save `flow check` as indented JSON at `/tmp/flow-check-now.json`. Always pass `--no-watch` to jest. Jest/`__tests__` keep `// @flow`; after editing those files, run Flow (`focus-check` or full check) -- jest alone misses `missing-local-annot` and similar.
6. Wrap React context/child callbacks in `useCallback`; memoize AppContext with
   `useMemo` (see react-html doc).
7. Never credit an AI agent as the only author. In file header comments (and any
   other author credit), name the developer you are working for first, by GitHub
   handle, then the agent: `by @dwertheimer with Claude`. Never put an `@` before an
   agent's name (Claude, Codex, Cursor, etc.), as that can tag a real GitHub
   account. If you don't know the developer's handle, work it out from
   `git config user.name` and `git log`, or ask.

## Tooling pointers

- Plugin APIs: `@flow-typed/Noteplan.js` (prefer over the public website)
- React communication patterns:
  `dwertheimer.ReactSkeleton/REACT_COMMUNICATION_PATTERNS.md`
- DynamicDialog field types:
  `helpers/react/DynamicDialog/CREATING_NEW_DYNAMICDIALOG_FIELD_TYPES.md`
- Human contrib / Flow primers: `GithubFlow.md`, `Flow_Guide.md` (not agent rules)
