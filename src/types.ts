export const SHELL_LANGUAGES = ["bash", "sh", "shell", "zsh", "console"] as const;

export type ShellLanguage = (typeof SHELL_LANGUAGES)[number];

export const DEFAULT_DOC_FILES = [
  "README.md",
  "CONTRIBUTING.md",
  "AGENTS.md",
  "CLAUDE.md",
] as const;

export const DEFAULT_TIMEOUT_MS = 120_000;

export type StepStatus =
  | "passed"
  | "failed"
  | "skipped"
  | "expected-fail"
  | "timed-out";

export interface BlockDirectives {
  skip: boolean;
  expectFail: boolean;
  timeoutMs?: number;
  cwd?: string;
  env: Record<string, string>;
  name?: string;
}

export interface CodeBlock {
  file: string;
  language: ShellLanguage;
  /** 1-based line of the opening fence. */
  line: number;
  /** 1-based line of the first content line, or the fence if empty. */
  contentLine: number;
  /** 1-based line of the closing fence, or last content line if unclosed. */
  endLine: number;
  raw: string;
  script: string;
  directives: BlockDirectives;
}

export interface DiscoveredFile {
  /** Path as provided or discovered, used in diagnostics. */
  displayPath: string;
  /** Absolute path on disk. */
  absolutePath: string;
}

export interface StepResult {
  file: string;
  line: number;
  endLine: number;
  language: ShellLanguage;
  name: string;
  status: StepStatus;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  durationMs: number;
  script: string;
  error?: string;
}

export interface FileResult {
  file: string;
  results: StepResult[];
}

export interface RunSummary {
  passed: number;
  failed: number;
  skipped: number;
  expectedFail: number;
  timedOut: number;
  total: number;
}

export interface RunReport {
  ok: boolean;
  durationMs: number;
  workspace: string;
  isolated: boolean;
  dockerImage?: string;
  summary: RunSummary;
  files: FileResult[];
}

export interface ListEntry {
  file: string;
  line: number;
  endLine: number;
  language: ShellLanguage;
  name: string;
  script: string;
  directives: BlockDirectives;
}

export interface ListReport {
  files: Array<{
    file: string;
    blocks: ListEntry[];
  }>;
}
