# Contributing

Bug reports and pull requests are welcome. For a new feature, open an issue first: what belongs in
the table, and what belongs in the application around it, is easier to settle before the code exists.

## Set up

Node 24 and pnpm 11.

```bash
pnpm install
pnpm dev        # the playground and the docs, against an in-memory server of 100 000 rows
```

## Before you open a pull request

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build && pnpm check:package
```

CI runs the same on React 18 and React 19.

- **A bug fix brings the test that failed before it.** Tests describe behaviour ("keeps the second
  of two quick edits"), not markup.
- **Every export has a JSDoc block**, and a comment says why, not what.
- **No runtime dependencies** beyond the peers, and no colour outside the `--dt-*` tokens.
- **Every word on screen comes from `labels`**, in English, Russian and Uzbek.
- Say what changed for the people who use the library in `CHANGELOG.md`.

## Where things are

| | |
|---|---|
| `src/useDataTable.ts` | The hook: state, and every action |
| `src/core/` | What it is made of: the query, filters, layout, selection, editing, virtual rows. No components |
| `src/components/` | The shell and its parts, drawn from the hook's instance |
| `src/styles.css`, `src/themes/` | The tokens and the rules, and presets for shadcn/ui and Material UI |
| `src/demo/`, `src/docs/` | The playground and the docs site. Never published to npm |

## Releasing

Set the version in `package.json`, head its entry in `CHANGELOG.md`, merge to `main`, and push a tag
of the same version (`v0.21.0`). The release workflow checks that the two agree and publishes to npm
with provenance; there is no token to hold.
