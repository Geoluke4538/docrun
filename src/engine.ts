import { readFile } from "node:fs/promises";
import { discoverFiles } from "./discover.js";
import { executeBlock, type SessionState } from "./execute.js";
import { isolateWorkspace } from "./isolate.js";
import { parseMarkdown } from "./parser/markdown.js";
import {
  DEFAULT_TIMEOUT_MS,
  type CodeBlock,
  type FileResult,
  type ListReport,
  type RunReport,
  type RunSummary,
  type StepResult,
} from "./types.js";

export interface EngineOptions {
  cwd: string;
  files: string[];
  inPlace: boolean;
  dockerImage?: string;
  timeoutMs: number;
  failFast: boolean;
}

export interface ParsedProject {
  files: Array<{
    displayPath: string;
    absolutePath: string;
    blocks: CodeBlock[];
    warnings: string[];
  }>;
}

export async function parseProject(
  cwd: string,
  files: string[],
): Promise<ParsedProject> {
  const discovered = await discoverFiles(cwd, files);
  const parsed: ParsedProject["files"] = [];

  for (const file of discovered) {
    const source = await readFile(file.absolutePath, "utf8");
    const result = parseMarkdown(file.displayPath, source);
    parsed.push({
      displayPath: file.displayPath,
      absolutePath: file.absolutePath,
      blocks: result.blocks,
      warnings: result.warnings,
    });
  }

  return { files: parsed };
}

export async function listBlocks(
  cwd: string,
  files: string[],
): Promise<{ report: ListReport; warnings: string[] }> {
  const project = await parseProject(cwd, files);
  return {
    warnings: project.files.flatMap((file) => file.warnings),
    report: {
      files: project.files.map((file) => ({
        file: file.displayPath,
        blocks: file.blocks.map((block) => ({
          file: block.file,
          line: block.line,
          endLine: block.endLine,
          language: block.language,
          name:
            block.directives.name ??
            block.script
              .split("\n")
              .map((line) => line.trim())
              .find((line) => line.length > 0) ??
            `${block.language} block`,
          script: block.script,
          directives: block.directives,
        })),
      })),
    },
  };
}

function summarize(results: StepResult[]): RunSummary {
  const summary: RunSummary = {
    passed: 0,
    failed: 0,
    skipped: 0,
    expectedFail: 0,
    timedOut: 0,
    total: results.length,
  };
  for (const result of results) {
    switch (result.status) {
      case "passed":
        summary.passed += 1;
        break;
      case "failed":
        summary.failed += 1;
        break;
      case "skipped":
        summary.skipped += 1;
        break;
      case "expected-fail":
        summary.expectedFail += 1;
        break;
      case "timed-out":
        summary.timedOut += 1;
        break;
    }
  }
  return summary;
}

function isFailure(result: StepResult): boolean {
  return result.status === "failed" || result.status === "timed-out";
}

export async function runDocs(options: EngineOptions): Promise<{
  report: RunReport;
  warnings: string[];
}> {
  const started = Date.now();
  const project = await parseProject(options.cwd, options.files);
  const warnings = project.files.flatMap((file) => file.warnings);

  const isolated = options.inPlace
    ? null
    : await isolateWorkspace(options.cwd);
  const workspace = isolated?.root ?? options.cwd;

  const files: FileResult[] = [];
  let stop = false;

  try {
    for (const file of project.files) {
      if (stop) {
        break;
      }

      const session: SessionState = {
        cwd: workspace,
        env: { ...process.env },
      };
      const results: StepResult[] = [];

      for (const block of file.blocks) {
        const executed = await executeBlock(block, session, {
          workspace,
          timeoutMs: options.timeoutMs || DEFAULT_TIMEOUT_MS,
          ...(options.dockerImage ? { dockerImage: options.dockerImage } : {}),
        });
        session.cwd = executed.session.cwd;
        session.env = executed.session.env;
        results.push(executed.result);

        if (options.failFast && isFailure(executed.result)) {
          stop = true;
          break;
        }
      }

      files.push({
        file: file.displayPath,
        results,
      });
    }
  } finally {
    if (isolated && process.env.DOCRUN_KEEP_TEMP !== "1") {
      await isolated.cleanup();
    }
  }

  const allResults = files.flatMap((file) => file.results);
  const summary = summarize(allResults);
  const report: RunReport = {
    ok: summary.failed === 0 && summary.timedOut === 0,
    durationMs: Date.now() - started,
    workspace: options.cwd,
    isolated: !options.inPlace,
    summary,
    files,
    ...(options.dockerImage ? { dockerImage: options.dockerImage } : {}),
  };

  return { report, warnings };
}
