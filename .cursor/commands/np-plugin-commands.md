# np-plugin-commands

Common NotePlan plugin build commands (programmer runs these; agents should not `npm run build`).

See also `AGENTS.md` and `agents/docs/programming.md`.

- React plugins (performRollup + plugin:dev): `npc build:react <plugin-id>`  
  (defaults to `-nc`; watch: `-wcn`; optional `--open <command>`)
- Or by hand: `node ./<plugin-id>/src/react/support/performRollup.node.js` then  
  `npc plugin:dev <plugin-id> -nc`
- Dashboard: `./jgclark.Dashboard/scripts/buildDashboard.sh`

- Typecheck: `npx flow`
- Test one file: `npx jest path/to/file.test.js --no-watch`
