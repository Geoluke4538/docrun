import { describe, expect, it } from "vitest";
import { parseMarkdown } from "../src/parser/markdown.js";
import { toExecutableScript } from "../src/parser/prompts.js";
import { parseDuration } from "../src/timeout.js";

describe("parseMarkdown", () => {
  it("extracts shell fences with 1-based line numbers", () => {
    const source = [
      "# Title",
      "",
      "```bash",
      "echo hi",
      "```",
      "",
      "```python",
      "print('nope')",
      "```",
      "",
      "```console",
      "$ echo there",
      "there",
      "```",
      "",
    ].join("\n");

    const { blocks } = parseMarkdown("README.md", source);
    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toMatchObject({
      file: "README.md",
      language: "bash",
      line: 3,
      contentLine: 4,
      endLine: 5,
    });
    expect(blocks[0]?.script).toBe("echo hi\n");
    expect(blocks[1]).toMatchObject({
      language: "console",
      line: 11,
      contentLine: 12,
    });
    expect(blocks[1]?.script).toBe("echo there\n");
  });

  it("reads stacked directives directly above a fence", () => {
    const source = [
      "<!-- docrun:name=\"Install deps\" -->",
      "<!-- docrun:timeout=60s -->",
      "<!-- docrun:cwd=packages/app -->",
      "<!-- docrun:env FOO=bar -->",
      "<!-- docrun:env BAZ=qux -->",
      "<!-- docrun:expect-fail -->",
      "",
      "```sh",
      "false",
      "```",
    ].join("\n");

    const { blocks } = parseMarkdown("CONTRIBUTING.md", source);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]?.directives).toEqual({
      skip: false,
      expectFail: true,
      timeoutMs: 60_000,
      cwd: "packages/app",
      env: { FOO: "bar", BAZ: "qux" },
      name: "Install deps",
    });
  });

  it("honors skip directives and ignores comments that are not adjacent", () => {
    const source = [
      "<!-- docrun:skip -->",
      "",
      "```bash",
      "exit 1",
      "```",
      "",
      "<!-- docrun:skip -->",
      "Not adjacent.",
      "```bash",
      "echo kept",
      "```",
    ].join("\n");

    const { blocks } = parseMarkdown("README.md", source);
    expect(blocks[0]?.directives.skip).toBe(true);
    expect(blocks[1]?.directives.skip).toBe(false);
  });

  it("supports tilde fences and language aliases", () => {
    const source = ["~~~zsh", "echo zsh", "~~~", "", "```shell", "echo shell", "```"].join(
      "\n",
    );
    const { blocks } = parseMarkdown("AGENTS.md", source);
    expect(blocks.map((block) => block.language)).toEqual(["zsh", "shell"]);
  });
});

describe("toExecutableScript", () => {
  it("strips $ prompts while preserving variables", () => {
    const script = toExecutableScript("$ echo $HOME\n$HOME/bin/tool\n", "bash");
    expect(script).toBe("echo $HOME\n$HOME/bin/tool\n");
  });

  it("extracts console commands, continuations, and heredocs", () => {
    const raw = [
      "$ echo hello \\",
      "  world",
      "hello world",
      "$ cat <<'EOF'",
      "alpha",
      "EOF",
      "alpha",
    ].join("\n");

    expect(toExecutableScript(raw, "console")).toBe(
      ["echo hello \\", "  world", "cat <<'EOF'", "alpha", "EOF", ""].join("\n"),
    );
  });

  it("falls back to the raw console block when no prompts are present", () => {
    expect(toExecutableScript("echo plain\n", "console")).toBe("echo plain\n");
  });
});

describe("parseDuration", () => {
  it("parses ms, s, m, and bare seconds", () => {
    expect(parseDuration("500ms")).toBe(500);
    expect(parseDuration("60s")).toBe(60_000);
    expect(parseDuration("2m")).toBe(120_000);
    expect(parseDuration("3")).toBe(3_000);
  });

  it("rejects invalid durations", () => {
    expect(() => parseDuration("soon")).toThrow(/Invalid duration/);
  });
});
