import {
  SHELL_LANGUAGES,
  type BlockDirectives,
  type CodeBlock,
  type ShellLanguage,
} from "../types.js";
import {
  applyDirectiveLines,
  emptyDirectives,
  isDirectiveComment,
} from "./directives.js";
import { toExecutableScript } from "./prompts.js";

const FENCE_OPEN_RE = /^( {0,3})(`{3,}|~{3,})([^`]*)$/;

export interface ParseMarkdownResult {
  blocks: CodeBlock[];
  warnings: string[];
}

export function isShellLanguage(value: string): value is ShellLanguage {
  return (SHELL_LANGUAGES as readonly string[]).includes(value);
}

export function parseMarkdown(file: string, source: string): ParseMarkdownResult {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const blocks: CodeBlock[] = [];
  const warnings: string[] = [];

  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? "";
    const open = FENCE_OPEN_RE.exec(line);
    if (!open) {
      i += 1;
      continue;
    }

    const fence = open[2]!;
    const fenceChar = fence[0]!;
    const fenceLen = fence.length;
    const info = (open[3] ?? "").trim();
    const languageToken = (info.split(/\s+/)[0] ?? "").replace(/^\./, "");
    const language = languageToken.toLowerCase();

    const contentStart = i + 1;
    let closeIndex = -1;
    for (let j = contentStart; j < lines.length; j += 1) {
      const candidate = lines[j] ?? "";
      const close = /^( {0,3})(`{3,}|~{3,})\s*$/.exec(candidate);
      if (
        close &&
        close[2]![0] === fenceChar &&
        close[2]!.length >= fenceLen
      ) {
        closeIndex = j;
        break;
      }
    }

    const contentEnd = closeIndex === -1 ? lines.length : closeIndex;
    const raw = lines.slice(contentStart, contentEnd).join("\n");
    const openingLine = i + 1;
    const contentLine = contentStart < contentEnd ? contentStart + 1 : openingLine;
    const endLine = closeIndex === -1 ? Math.max(contentEnd, openingLine) : closeIndex + 1;

    if (isShellLanguage(language)) {
      const directiveLines = collectDirectiveLines(lines, i);
      const parsed = applyDirectiveLines(directiveLines);
      for (const warning of parsed.warnings) {
        warnings.push(`${file}:${openingLine}: ${warning}`);
      }

      const directives: BlockDirectives = parsed.directives;
      blocks.push({
        file,
        language,
        line: openingLine,
        contentLine,
        endLine,
        raw,
        script: toExecutableScript(raw, language),
        directives: directiveLines.length > 0 ? directives : emptyDirectives(),
      });
    }

    i = closeIndex === -1 ? lines.length : closeIndex + 1;
  }

  return { blocks, warnings };
}

function collectDirectiveLines(lines: string[], fenceIndex: number): string[] {
  const collected: string[] = [];
  let i = fenceIndex - 1;

  while (i >= 0 && (lines[i] ?? "").trim() === "") {
    i -= 1;
  }

  while (i >= 0) {
    const line = lines[i] ?? "";
    if (line.trim() === "") {
      i -= 1;
      continue;
    }
    if (!isDirectiveComment(line)) {
      break;
    }
    collected.push(line);
    i -= 1;
  }

  return collected.reverse();
}
