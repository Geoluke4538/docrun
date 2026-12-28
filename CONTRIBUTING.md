# Contributing to docrun

Thanks for helping keep documentation honest.

## Development

You need Node.js 20 or newer.

```bash
npm ci
npm run typecheck
npm run build
```

<!-- docrun:skip -->
```bash
npm test
```

Useful loops while you work:

<!-- docrun:skip -->
```bash
npm run test:watch
node dist/cli.js list README.md
node dist/cli.js run README.md --in-place
```

`npm test` builds `dist/` first, then runs unit and integration tests, including fixture repositories for passing docs, failing docs, `skip`, `expect-fail`, `cwd`, `env`, prompt stripping, JSON output, and GitHub annotations.

## Project layout

- `src/parser/` — Markdown fences, directives, and prompt stripping
- `src/engine.ts` — discovery, isolation, and ordered execution
- `src/cli.ts` — `docrun run`, `docrun list`, and `docrun init`
- `action.yml` — reusable GitHub Action
- `test/fixtures/` — miniature repositories used by integration tests

## Pull requests

1. Fork the repository and create a branch.
2. Add or update tests for the behavior you change.
3. Run `npm run typecheck && npm test`.
4. Keep README examples accurate. CI runs `docrun` against this repository's own `README.md`.
5. Open a pull request that explains the user-visible change.

## Directives and fixtures

If you add a directive or execution flag, include:

- a parser or unit test
- a fixture under `test/fixtures/` when the behavior is end-to-end
- a README table or CLI option update

## Reporting bugs

Use the issue templates. A failing Markdown snippet, the `docrun` command, and the diagnostic output are usually enough to reproduce a parser or runner bug.
