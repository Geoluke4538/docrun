import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { cliPath, fixturePath, repoRoot, withFixtureCopy } from "./helpers.js";

interface CliResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

async function runCli(
  args: string[],
  options: { cwd?: string; env?: NodeJS.ProcessEnv } = {},
): Promise<CliResult> {
  return await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cliPath, ...args], {
      cwd: options.cwd ?? repoRoot,
      env: { ...process.env, ...options.env, NO_COLOR: "1" },
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer | string) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk: Buffer | string) => {
      stderr += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      resolve({ code, stdout, stderr });
    });
  });
}

describe("CLI", () => {
  it("prints help and version", async () => {
    const help = await runCli(["--help"]);
    expect(help.code).toBe(0);
    expect(help.stdout).toContain("run [options] [files...]");
    expect(help.stdout).toContain("list [options] [files...]");
    expect(help.stdout).toContain("init [options]");

    const version = await runCli(["--version"]);
    expect(version.code).toBe(0);
    expect(version.stdout.trim()).toMatch(/^\d+\.\d+\.\d+/);
  });

  it("lists blocks from a fixture", async () => {
    const result = await runCli(["list", "README.md"], {
      cwd: fixturePath("passing"),
    });
    expect(result.code).toBe(0);
    expect(result.stdout).toContain("README.md");
    expect(result.stdout).toContain("bash");
    expect(result.stdout).toContain("console");
  });

  it("emits JSON and GitHub annotations for failing docs", async () => {
    const json = await runCli(
      ["run", "README.md", "--in-place", "--json", "--github-annotations"],
      { cwd: fixturePath("failing") },
    );
    expect(json.code).toBe(1);
    const report = JSON.parse(json.stdout) as {
      ok: boolean;
      files: Array<{ results: Array<{ line: number; status: string }> }>;
    };
    expect(report.ok).toBe(false);
    expect(report.files[0]?.results[0]?.status).toBe("failed");
    expect(json.stderr).toContain("::error file=README.md,line=5::");

    const annotated = await runCli(
      ["run", "README.md", "--in-place", "--github-annotations"],
      { cwd: fixturePath("failing") },
    );
    expect(annotated.code).toBe(1);
    expect(annotated.stdout).toContain("::error file=README.md,line=5::");
  });

  it("auto-enables GitHub annotations when GITHUB_ACTIONS=true", async () => {
    const result = await runCli(["run", "README.md", "--in-place"], {
      cwd: fixturePath("failing"),
      env: { GITHUB_ACTIONS: "true" },
    });
    expect(result.code).toBe(1);
    expect(result.stdout).toContain("::error file=README.md,line=5::");
  });

  it("writes a workflow with init", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "docrun-init-"));
    try {
      const result = await runCli(["init"], { cwd: dir });
      expect(result.code).toBe(0);
      const workflow = await readFile(
        path.join(dir, ".github/workflows/docrun.yml"),
        "utf8",
      );
      expect(workflow).toContain("Geoluke4538/docrun@v1");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("runs a passing fixture through the published binary entry", async () => {
    await withFixtureCopy("passing", async (dir) => {
      const result = await runCli(["run", "README.md"], { cwd: dir });
      expect(result.code).toBe(0);
      expect(result.stdout).toContain("PASS");
    });
  });
});
