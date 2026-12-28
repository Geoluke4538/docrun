import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { dockerAvailable, dockerRunArgs } from "./docker.js";
import { pathExists } from "./isolate.js";
import type { CodeBlock, StepResult } from "./types.js";

export interface SessionState {
  cwd: string;
  env: NodeJS.ProcessEnv;
}

export interface ExecuteOptions {
  workspace: string;
  timeoutMs: number;
  dockerImage?: string;
}

interface SpawnResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  durationMs: number;
}

function shellFor(language: CodeBlock["language"]): string {
  if (language === "sh") {
    return "sh";
  }
  if (language === "zsh") {
    return "zsh";
  }
  return "bash";
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function wrapScript(
  script: string,
  language: CodeBlock["language"],
  cwdDumpPath: string,
): string {
  const shell = shellFor(language);
  const shebang =
    shell === "sh" ? "#!/bin/sh" : `#!/usr/bin/env ${shell}`;
  const body =
    script.endsWith("\n") || script.length === 0 ? script : `${script}\n`;
  return `${shebang}
set -e
docrun_cwd_file=${shellQuote(cwdDumpPath)}
trap 'pwd > "$docrun_cwd_file"' EXIT
${body}`;
}

async function runProcess(
  command: string,
  args: string[],
  options: {
    cwd: string;
    env: NodeJS.ProcessEnv;
    timeoutMs: number;
  },
): Promise<SpawnResult> {
  const started = Date.now();
  return await new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env,
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let settled = false;

    const timer = setTimeout(() => {
      timedOut = true;
      if (child.pid) {
        try {
          process.kill(-child.pid, "SIGKILL");
        } catch {
          child.kill("SIGKILL");
        }
      }
    }, options.timeoutMs);

    child.stdout?.on("data", (chunk: Buffer | string) => {
      stdout += chunk.toString();
    });
    child.stderr?.on("data", (chunk: Buffer | string) => {
      stderr += chunk.toString();
    });

    const finish = (exitCode: number | null) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      resolve({
        exitCode,
        stdout,
        stderr,
        timedOut,
        durationMs: Date.now() - started,
      });
    };

    child.on("error", (error) => {
      stderr += `${error.message}\n`;
      finish(127);
    });
    child.on("close", (code) => {
      finish(code);
    });
  });
}

function stepName(block: CodeBlock): string {
  if (block.directives.name) {
    return block.directives.name;
  }
  const first = block.script
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.length > 0 && !line.startsWith("#"));
  return first ?? `${block.language} block`;
}

function mapDockerCwd(workspace: string, dumped: string): string {
  if (dumped === "/workspace") {
    return workspace;
  }
  if (dumped.startsWith("/workspace/")) {
    return path.join(workspace, dumped.slice("/workspace/".length));
  }
  return dumped;
}

export async function executeBlock(
  block: CodeBlock,
  session: SessionState,
  options: ExecuteOptions,
): Promise<{ result: StepResult; session: SessionState }> {
  const name = stepName(block);

  if (block.directives.skip) {
    return {
      result: {
        file: block.file,
        line: block.line,
        endLine: block.endLine,
        language: block.language,
        name,
        status: "skipped",
        exitCode: null,
        stdout: "",
        stderr: "",
        durationMs: 0,
        script: block.script,
      },
      session,
    };
  }

  if (!block.script.trim()) {
    return {
      result: {
        file: block.file,
        line: block.line,
        endLine: block.endLine,
        language: block.language,
        name,
        status: "passed",
        exitCode: 0,
        stdout: "",
        stderr: "",
        durationMs: 0,
        script: block.script,
      },
      session,
    };
  }

  let cwd = session.cwd;
  if (block.directives.cwd) {
    cwd = path.resolve(options.workspace, block.directives.cwd);
    if (!(await pathExists(cwd))) {
      return {
        result: {
          file: block.file,
          line: block.line,
          endLine: block.endLine,
          language: block.language,
          name,
          status: "failed",
          exitCode: 1,
          stdout: "",
          stderr: "",
          durationMs: 0,
          script: block.script,
          error: `Working directory does not exist: ${block.directives.cwd}`,
        },
        session,
      };
    }
  }

  const env: NodeJS.ProcessEnv = {
    ...session.env,
    ...block.directives.env,
    DOCRUN: "1",
  };

  const timeoutMs = block.directives.timeoutMs ?? options.timeoutMs;
  const stateDir = await mkdtemp(path.join(os.tmpdir(), "docrun-state-"));
  const scriptPath = path.join(stateDir, "step.sh");
  const cwdDumpPath = path.join(stateDir, "cwd");

  try {
    let spawnResult: SpawnResult;

    if (options.dockerImage) {
      if (!(await dockerAvailable())) {
        return {
          result: {
            file: block.file,
            line: block.line,
            endLine: block.endLine,
            language: block.language,
            name,
            status: "failed",
            exitCode: 1,
            stdout: "",
            stderr: "",
            durationMs: 0,
            script: block.script,
            error: "Docker is not available. Install Docker or omit --docker.",
          },
          session,
        };
      }

      await writeFile(
        scriptPath,
        wrapScript(block.script, block.language, "/docrun-state/cwd"),
        { encoding: "utf8", mode: 0o755 },
      );

      spawnResult = await runProcess(
        "docker",
        dockerRunArgs({
          image: options.dockerImage,
          workspace: options.workspace,
          workdir: cwd,
          env,
          scriptHostPath: scriptPath,
          stateHostPath: stateDir,
        }),
        {
          cwd: options.workspace,
          env: process.env,
          timeoutMs: timeoutMs + 5_000,
        },
      );
    } else {
      await writeFile(
        scriptPath,
        wrapScript(block.script, block.language, cwdDumpPath),
        { encoding: "utf8", mode: 0o755 },
      );
      spawnResult = await runProcess(shellFor(block.language), [scriptPath], {
        cwd,
        env,
        timeoutMs,
      });
    }

    let nextCwd = cwd;
    try {
      const dumpedCwd = (await readFile(cwdDumpPath, "utf8")).trim();
      if (dumpedCwd) {
        nextCwd = options.dockerImage
          ? mapDockerCwd(options.workspace, dumpedCwd)
          : dumpedCwd;
      }
    } catch {
      // Keep the working directory used to start the step.
    }

    const failed = spawnResult.timedOut || spawnResult.exitCode !== 0;
    let status: StepResult["status"];
    if (block.directives.expectFail) {
      status = failed ? "expected-fail" : "failed";
    } else if (spawnResult.timedOut) {
      status = "timed-out";
    } else if (failed) {
      status = "failed";
    } else {
      status = "passed";
    }

    const error =
      status === "failed" && block.directives.expectFail
        ? "Expected this block to fail, but it succeeded."
        : status === "timed-out"
          ? `Timed out after ${timeoutMs}ms.`
          : undefined;

    return {
      result: {
        file: block.file,
        line: block.line,
        endLine: block.endLine,
        language: block.language,
        name,
        status,
        exitCode: spawnResult.exitCode,
        stdout: spawnResult.stdout,
        stderr: spawnResult.stderr,
        durationMs: spawnResult.durationMs,
        script: block.script,
        ...(error ? { error } : {}),
      },
      session: {
        cwd: nextCwd,
        env: {
          ...session.env,
          ...block.directives.env,
        },
      },
    };
  } finally {
    await rm(stateDir, { recursive: true, force: true });
  }
}
