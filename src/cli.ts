#!/usr/bin/env node
import { Command, Option } from "commander";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DiscoverError } from "./discover.js";
import { listBlocks, runDocs } from "./engine.js";
import { writeWorkflow } from "./init.js";
import {
  formatList,
  formatRun,
  shouldUseColor,
  shouldUseGithubAnnotations,
} from "./reporter.js";
import { parseDuration } from "./timeout.js";
import { DEFAULT_TIMEOUT_MS } from "./types.js";

function packageVersion(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.join(here, "..", "package.json"),
    path.join(here, "..", "..", "package.json"),
  ];
  for (const candidate of candidates) {
    try {
      const pkg = JSON.parse(readFileSync(candidate, "utf8")) as {
        version?: string;
      };
      if (pkg.version) {
        return pkg.version;
      }
    } catch {
      // Try the next candidate.
    }
  }
  return "1.0.0";
}

function collectFiles(files: string[] | undefined): string[] {
  return files ?? [];
}

async function main(argv: string[]): Promise<number> {
  const program = new Command();
  program
    .name("docrun")
    .description(
      "Test documentation like code. Run shell blocks from README, CONTRIBUTING, AGENTS.md, and CLAUDE.md.",
    )
    .version(packageVersion());

  program
    .command("run")
    .description("Extract and execute documented shell commands")
    .argument("[files...]", "Markdown files to test")
    .option("--in-place", "Run in the current working tree instead of an isolated copy")
    .option("--docker <image>", "Run each block in the given Docker image")
    .option("--timeout <duration>", "Default per-step timeout (e.g. 60s, 2m, 500ms)")
    .option("--json", "Print a JSON report")
    .option("--github-annotations", "Emit GitHub Actions error annotations")
    .option("--fail-fast", "Stop at the first failing block")
    .option("--no-fail-fast", "Continue after failures and report every broken command")
    .option("--cwd <dir>", "Workspace directory", process.cwd())
    .action(async (files: string[], opts: {
      inPlace?: boolean;
      docker?: string;
      timeout?: string;
      json?: boolean;
      githubAnnotations?: boolean;
      failFast?: boolean;
      cwd: string;
    }) => {
      const cwd = path.resolve(opts.cwd);
      const timeoutMs = opts.timeout
        ? parseDuration(opts.timeout)
        : DEFAULT_TIMEOUT_MS;
      const failFast = opts.failFast ?? false;
      const json = Boolean(opts.json);
      const githubAnnotations = shouldUseGithubAnnotations(
        opts.githubAnnotations,
      );

      const { report, warnings } = await runDocs({
        cwd,
        files: collectFiles(files),
        inPlace: Boolean(opts.inPlace),
        timeoutMs,
        failFast,
        ...(opts.docker ? { dockerImage: opts.docker } : {}),
      });

      if (!json) {
        for (const warning of warnings) {
          process.stderr.write(`warning: ${warning}\n`);
        }
      }

      process.stdout.write(
        formatRun(report, {
          json,
          githubAnnotations: json ? false : githubAnnotations,
          color: shouldUseColor(json),
        }),
      );

      if (json && githubAnnotations) {
        for (const file of report.files) {
          for (const result of file.results) {
            if (result.status === "failed" || result.status === "timed-out") {
              process.stderr.write(
                `::error file=${result.file},line=${result.line}::${result.file}:${result.line} ${result.name}\n`,
              );
            }
          }
        }
      }

      process.exitCode = report.ok ? 0 : 1;
    });

  program
    .command("list")
    .description("Preview discovered shell blocks without running them")
    .argument("[files...]", "Markdown files to inspect")
    .option("--json", "Print a JSON report")
    .option("--cwd <dir>", "Workspace directory", process.cwd())
    .action(async (files: string[], opts: { json?: boolean; cwd: string }) => {
      const cwd = path.resolve(opts.cwd);
      const { report, warnings } = await listBlocks(cwd, collectFiles(files));
      if (!opts.json) {
        for (const warning of warnings) {
          process.stderr.write(`warning: ${warning}\n`);
        }
        process.stdout.write(formatList(report, shouldUseColor(false)));
      } else {
        process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
      }
    });

  program
    .command("init")
    .description("Generate a GitHub Actions workflow that runs docrun")
    .option("--force", "Overwrite an existing workflow file")
    .option("--cwd <dir>", "Workspace directory", process.cwd())
    .action(async (opts: { force?: boolean; cwd: string }) => {
      const result = await writeWorkflow(path.resolve(opts.cwd), Boolean(opts.force));
      process.stdout.write(`Wrote ${result.path}\n`);
    });

  program.addOption(new Option("--no-color", "Disable ANSI colors").hideHelp());

  try {
    await program.parseAsync(argv);
    return typeof process.exitCode === "number" ? process.exitCode : 0;
  } catch (error) {
    if (error instanceof DiscoverError) {
      process.stderr.write(`${error.message}\n`);
      return 2;
    }
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`${message}\n`);
    return 2;
  }
}

const exitCode = await main(process.argv);
process.exit(exitCode);
