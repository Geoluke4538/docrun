import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { listBlocks, runDocs } from "../src/engine.js";
import { isolateWorkspace } from "../src/isolate.js";
import { fixturePath, withFixtureCopy } from "./helpers.js";

async function exists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

describe("runDocs fixtures", () => {
  it("runs a passing fixture in isolation without dirtying the source tree", async () => {
    await withFixtureCopy("passing", async (dir) => {
      const { report } = await runDocs({
        cwd: dir,
        files: ["README.md"],
        inPlace: false,
        timeoutMs: 10_000,
        failFast: false,
      });

      expect(report.ok).toBe(true);
      expect(report.isolated).toBe(true);
      expect(report.summary.passed).toBe(2);
      expect(await exists(path.join(dir, "greeting.txt"))).toBe(false);
    });
  });

  it("fails with file and line diagnostics", async () => {
    const { report } = await runDocs({
      cwd: fixturePath("failing"),
      files: ["README.md"],
      inPlace: true,
      timeoutMs: 10_000,
      failFast: false,
    });

    expect(report.ok).toBe(false);
    expect(report.files[0]?.results[0]).toMatchObject({
      file: "README.md",
      line: 5,
      status: "failed",
      exitCode: 7,
    });
    expect(report.files[0]?.results[0]?.stdout).toContain("about to fail");
  });

  it("skips blocks marked docrun:skip", async () => {
    await withFixtureCopy("skip", async (dir) => {
      const { report } = await runDocs({
        cwd: dir,
        files: ["README.md"],
        inPlace: true,
        timeoutMs: 10_000,
        failFast: false,
      });

      expect(report.ok).toBe(true);
      expect(report.summary.skipped).toBe(1);
      expect(report.summary.passed).toBe(1);
      expect(await exists(path.join(dir, "skipped.txt"))).toBe(false);
      expect(await readFile(path.join(dir, "ran.txt"), "utf8")).toBe("ran\n");
    });
  });

  it("treats expect-fail blocks as success when they fail", async () => {
    await withFixtureCopy("expect-fail", async (dir) => {
      const { report } = await runDocs({
        cwd: dir,
        files: ["README.md"],
        inPlace: true,
        timeoutMs: 10_000,
        failFast: false,
      });

      expect(report.ok).toBe(true);
      expect(report.files[0]?.results[0]?.status).toBe("expected-fail");
      expect(report.files[0]?.results[0]?.name).toBe("Reject invalid input");
    });
  });

  it("honors cwd and env directives", async () => {
    await withFixtureCopy("cwd", async (dir) => {
      const { report } = await runDocs({
        cwd: dir,
        files: ["README.md"],
        inPlace: true,
        timeoutMs: 10_000,
        failFast: false,
      });
      expect(report.ok).toBe(true);
      expect(await exists(path.join(dir, "pkg", "marker.txt"))).toBe(true);
    });

    await withFixtureCopy("env", async (dir) => {
      const { report } = await runDocs({
        cwd: dir,
        files: ["README.md"],
        inPlace: true,
        timeoutMs: 10_000,
        failFast: false,
      });
      expect(report.ok).toBe(true);
      expect(await readFile(path.join(dir, "env.txt"), "utf8")).toBe("hello world\n");
    });
  });

  it("strips prompts and runs console heredocs", async () => {
    await withFixtureCopy("prompts", async (dir) => {
      const { report } = await runDocs({
        cwd: dir,
        files: ["README.md"],
        inPlace: true,
        timeoutMs: 10_000,
        failFast: false,
      });
      expect(report.ok).toBe(true);
      expect(await readFile(path.join(dir, "prompts.txt"), "utf8")).toBe(
        "first\nsecond\nheredoc-line\nprompted-bash\n",
      );
    });
  });

  it("carries working directory across blocks in a file", async () => {
    await withFixtureCopy("carry-cwd", async (dir) => {
      const { report } = await runDocs({
        cwd: dir,
        files: ["README.md"],
        inPlace: true,
        timeoutMs: 10_000,
        failFast: false,
      });
      expect(report.ok).toBe(true);
      expect(await exists(path.join(dir, "nested", "marker.txt"))).toBe(true);
    });
  });

  it("times out slow blocks", async () => {
    const { report } = await runDocs({
      cwd: fixturePath("timeout"),
      files: ["README.md"],
      inPlace: true,
      timeoutMs: 10_000,
      failFast: false,
    });
    expect(report.ok).toBe(false);
    expect(report.files[0]?.results[0]?.status).toBe("timed-out");
  });
});

describe("listBlocks", () => {
  it("previews discovered blocks and directives", async () => {
    const { report } = await listBlocks(fixturePath("skip"), []);
    expect(report.files[0]?.file).toBe("README.md");
    expect(report.files[0]?.blocks).toHaveLength(2);
    expect(report.files[0]?.blocks[0]?.directives.skip).toBe(true);
  });
});

describe("isolateWorkspace", () => {
  it("skips node_modules, .git, and gitignored files", async () => {
    await withFixtureCopy("passing", async (dir) => {
      const { mkdir, writeFile } = await import("node:fs/promises");
      await mkdir(path.join(dir, "node_modules", "left-pad"), { recursive: true });
      await writeFile(path.join(dir, "node_modules", "left-pad", "index.js"), "skip");
      await mkdir(path.join(dir, ".git"));
      await writeFile(path.join(dir, ".git", "HEAD"), "ref: refs/heads/main\n");
      await writeFile(path.join(dir, ".gitignore"), "secret.txt\n");
      await writeFile(path.join(dir, "secret.txt"), "nope\n");
      await writeFile(path.join(dir, "keep.txt"), "yes\n");

      const isolated = await isolateWorkspace(dir);
      try {
        expect(await exists(path.join(isolated.root, "keep.txt"))).toBe(true);
        expect(await exists(path.join(isolated.root, "secret.txt"))).toBe(false);
        expect(await exists(path.join(isolated.root, "node_modules"))).toBe(false);
        expect(await exists(path.join(isolated.root, ".git"))).toBe(false);
      } finally {
        await isolated.cleanup();
      }
    });
  });
});
