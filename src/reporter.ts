import { formatDuration } from "./timeout.js";
import type { ListReport, RunReport, StepResult } from "./types.js";

const RESET = "\x1b[0m";
const RED = "\x1b[31m";
const GREEN = "\x1b[32m";
const YELLOW = "\x1b[33m";
const CYAN = "\x1b[36m";
const DIM = "\x1b[2m";
const BOLD = "\x1b[1m";

export interface ReportOptions {
  json: boolean;
  githubAnnotations: boolean;
  color: boolean;
}

function paint(enabled: boolean, color: string, text: string): string {
  return enabled ? `${color}${text}${RESET}` : text;
}

function statusLabel(status: StepResult["status"], color: boolean): string {
  switch (status) {
    case "passed":
      return paint(color, GREEN, "PASS");
    case "failed":
      return paint(color, RED, "FAIL");
    case "skipped":
      return paint(color, YELLOW, "SKIP");
    case "expected-fail":
      return paint(color, GREEN, "XFAIL");
    case "timed-out":
      return paint(color, RED, "TIME");
  }
}

function directiveSummary(entry: ListReport["files"][number]["blocks"][number]): string {
  const parts: string[] = [];
  if (entry.directives.skip) parts.push("skip");
  if (entry.directives.expectFail) parts.push("expect-fail");
  if (entry.directives.timeoutMs !== undefined) {
    parts.push(`timeout=${formatDuration(entry.directives.timeoutMs)}`);
  }
  if (entry.directives.cwd) parts.push(`cwd=${entry.directives.cwd}`);
  for (const [key, value] of Object.entries(entry.directives.env)) {
    parts.push(`env ${key}=${value}`);
  }
  if (entry.directives.name) parts.push(`name=${JSON.stringify(entry.directives.name)}`);
  return parts.length > 0 ? `  [${parts.join(", ")}]` : "";
}

export function formatList(report: ListReport, color: boolean): string {
  const lines: string[] = [];
  for (const file of report.files) {
    lines.push(paint(color, BOLD, file.file));
    if (file.blocks.length === 0) {
      lines.push(paint(color, DIM, "  (no shell blocks)"));
      continue;
    }
    for (const block of file.blocks) {
      const loc = `L${block.line}`.padEnd(6);
      const lang = block.language.padEnd(8);
      lines.push(
        `  ${paint(color, CYAN, loc)} ${lang} ${block.name}${directiveSummary(block)}`,
      );
    }
  }
  return `${lines.join("\n")}\n`;
}

function annotationEscape(value: string): string {
  return value
    .replace(/%/g, "%25")
    .replace(/\r/g, "%0D")
    .replace(/\n/g, "%0A");
}

export function githubAnnotation(result: StepResult): string | null {
  if (result.status !== "failed" && result.status !== "timed-out") {
    return null;
  }
  const detail =
    result.error ??
    (result.stderr.trim() || result.stdout.trim() || `exit ${result.exitCode ?? "unknown"}`);
  const firstLine = detail.split("\n").find((line) => line.trim()) ?? detail;
  const message = annotationEscape(
    `${result.file}:${result.line} ${result.name}: ${firstLine}`,
  );
  return `::error file=${result.file},line=${result.line}::${message}`;
}

export function formatRun(report: RunReport, options: ReportOptions): string {
  if (options.json) {
    return `${JSON.stringify(report, null, 2)}\n`;
  }

  const lines: string[] = [];
  const color = options.color;

  for (const file of report.files) {
    lines.push(paint(color, BOLD, file.file));
    if (file.results.length === 0) {
      lines.push(paint(color, DIM, "  (no shell blocks)"));
      continue;
    }
    for (const result of file.results) {
      const loc = `${result.file}:${result.line}`;
      lines.push(
        `  ${statusLabel(result.status, color)}  ${paint(color, DIM, loc)}  ${result.name}  ${paint(color, DIM, formatDuration(result.durationMs))}`,
      );
      if (result.status === "failed" || result.status === "timed-out") {
        if (result.error) {
          lines.push(`         ${paint(color, RED, result.error)}`);
        }
        const output = [result.stdout, result.stderr]
          .map((chunk) => chunk.trimEnd())
          .filter(Boolean)
          .join("\n");
        if (output) {
          for (const outLine of output.split("\n")) {
            lines.push(`         ${paint(color, DIM, outLine)}`);
          }
        }
        lines.push(
          paint(
            color,
            DIM,
            `         script:\n${result.script
              .trimEnd()
              .split("\n")
              .map((scriptLine) => `           ${scriptLine}`)
              .join("\n")}`,
          ),
        );
      }
    }
  }

  const { summary } = report;
  lines.push("");
  lines.push(
    `${summary.passed} passed, ${summary.failed + summary.timedOut} failed, ${summary.expectedFail} expected fail, ${summary.skipped} skipped  ${paint(color, DIM, formatDuration(report.durationMs))}`,
  );

  if (options.githubAnnotations) {
    for (const file of report.files) {
      for (const result of file.results) {
        const annotation = githubAnnotation(result);
        if (annotation) {
          lines.push(annotation);
        }
      }
    }
  }

  return `${lines.join("\n")}\n`;
}

export function shouldUseGithubAnnotations(flag: boolean | undefined): boolean {
  if (flag === true) {
    return true;
  }
  if (flag === false) {
    return false;
  }
  return process.env.GITHUB_ACTIONS === "true";
}

export function shouldUseColor(json: boolean): boolean {
  if (json) {
    return false;
  }
  if (process.env.NO_COLOR) {
    return false;
  }
  return Boolean(process.stdout.isTTY);
}
