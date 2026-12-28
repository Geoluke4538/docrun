# docrun

**Test documentation like code.**

`docrun` extracts shell commands from `README.md`, `CONTRIBUTING.md`, `AGENTS.md`, and `CLAUDE.md`, runs them in order, and fails CI with file and line diagnostics when the documented setup or usage path breaks.

Humans copy those commands. AI coding agents follow the same files. If a snippet drifts from reality, both get stuck. `docrun` makes the docs executable.

<!-- docrun:skip -->
```bash
npx docrun run
```

## Why it matters

Project docs are the public API for getting started:

- A new contributor trusts `CONTRIBUTING.md`.
- An AI agent trusts `AGENTS.md` and `CLAUDE.md`.
- CI already tests the code. `docrun` tests the instructions.

When a command fails, GitHub Actions annotations land on the Markdown diff, so the broken line is obvious in the pull request.

## Quickstart

From a clone of this repository:

```bash
npm ci
npm run build
node dist/cli.js list README.md
node dist/cli.js --help
```

After the package is published:

<!-- docrun:skip -->
```bash
npx docrun list
npx docrun run
```

`docrun run` auto-discovers existing `README.md`, `CONTRIBUTING.md`, `AGENTS.md`, and `CLAUDE.md` files. Pass paths to test something else:

<!-- docrun:skip -->
```bash
npx docrun run docs/setup.md
```

By default, commands run in an isolated temporary copy of the repository, so a local run does not dirty the working tree. Use `--in-place` to run in the current checkout.

## GitHub Action

```yaml
name: Documentation

on:
  push:
  pull_request:

jobs:
  docrun:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: Geoluke4538/docrun@v1
```

Or generate that workflow:

<!-- docrun:skip -->
```bash
npx docrun init
```

Action inputs:

| Input | Default | Description |
| --- | --- | --- |
| `files` | _(auto-discover)_ | Space- or comma-separated Markdown files |
| `in-place` | `false` | Run in the checked-out tree |
| `timeout` | `120s` | Default per-step timeout |
| `fail-fast` | `false` | Stop at the first failing block |
| `working-directory` | `.` | Directory to run from |

When `GITHUB_ACTIONS=true`, `docrun` emits annotations automatically:

```
::error file=README.md,line=42::README.md:42 npm test: exit 1
```

## Directives

Place HTML comments directly above a fenced block:

````markdown
<!-- docrun:name="Install dependencies" -->
<!-- docrun:timeout=60s -->
<!-- docrun:cwd=packages/app -->
<!-- docrun:env NODE_ENV=test -->
```bash
npm ci
npm test
```
````

| Directive | Meaning |
| --- | --- |
| `<!-- docrun:skip -->` | Leave the block unexecuted |
| `<!-- docrun:expect-fail -->` | Pass only when the block exits non-zero |
| `<!-- docrun:timeout=60s -->` | Per-step timeout (`ms`, `s`, or `m`) |
| `<!-- docrun:cwd=path/to/dir -->` | Run the block in this directory |
| `<!-- docrun:env KEY=VALUE -->` | Set an environment variable (repeatable) |
| `<!-- docrun:name="Step name" -->` | Label the step in reports |

Supported fences: `bash`, `sh`, `shell`, `zsh`, and `console`.

`console` blocks keep lines that start with `$ ` and drop command output. Leading `$ ` prompts are stripped in other shell blocks too. Multi-line commands ending in `\` and heredocs are preserved.

## CLI

```
docrun run [files...]
docrun list [files...]
docrun init
```

| Option | Description |
| --- | --- |
| `--in-place` | Run in the current working tree |
| `--docker <image>` | Run each block in a Docker image |
| `--timeout <duration>` | Default per-step timeout |
| `--json` | Machine-readable report |
| `--github-annotations` | Emit `::error file=...,line=...::` annotations |
| `--fail-fast` / `--no-fail-fast` | Stop or continue after the first failure |
| `--cwd <dir>` | Workspace directory |

`docrun list` is a dry run: it prints every discovered block, its line number, and its directives.

## What gets executed

1. Discover Markdown files.
2. Extract fenced shell blocks and nearby directives.
3. Copy the repository to a temp workspace, skipping `.git`, `node_modules`, and `.gitignore` matches.
4. Run blocks in order, carrying working directory and directive environment forward within each file.
5. Exit `0` on success, `1` when a documented command fails, and `2` on usage errors.

Each block runs with `set -e`, so the first failing command fails the step. Stdout and stderr are captured and printed with the source location.

## Library

```ts
import { parseMarkdown, runDocs } from "docrun";

const { blocks } = parseMarkdown("README.md", source);
const { report } = await runDocs({
  cwd: process.cwd(),
  files: ["README.md"],
  inPlace: false,
  timeoutMs: 120_000,
  failFast: false,
});
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Bug reports and ideas belong in [GitHub Issues](https://github.com/Geoluke4538/docrun/issues).

## License

[MIT](LICENSE)
