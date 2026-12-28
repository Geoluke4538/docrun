import { parseDuration } from "../timeout.js";
import type { BlockDirectives } from "../types.js";

const DIRECTIVE_RE =
  /^\s*<!--\s*docrun:([a-zA-Z0-9_-]+)(?:\s*=\s*|\s+)?(.*?)\s*-->\s*$/;

export interface ParsedDirectiveLine {
  raw: string;
  key: string;
  value: string;
}

export function isDirectiveComment(line: string): boolean {
  return DIRECTIVE_RE.test(line);
}

export function parseDirectiveLine(line: string): ParsedDirectiveLine | null {
  const match = DIRECTIVE_RE.exec(line);
  if (!match) {
    return null;
  }
  return {
    raw: line,
    key: match[1]!.toLowerCase(),
    value: (match[2] ?? "").trim(),
  };
}

export function emptyDirectives(): BlockDirectives {
  return {
    skip: false,
    expectFail: false,
    env: {},
  };
}

export interface DirectiveParseResult {
  directives: BlockDirectives;
  warnings: string[];
}

export function applyDirectiveLines(lines: string[]): DirectiveParseResult {
  const directives = emptyDirectives();
  const warnings: string[] = [];

  for (const line of lines) {
    const parsed = parseDirectiveLine(line);
    if (!parsed) {
      continue;
    }

    switch (parsed.key) {
      case "skip":
        directives.skip = true;
        break;
      case "expect-fail":
        directives.expectFail = true;
        break;
      case "timeout": {
        const raw = parsed.value.replace(/^=/, "").trim();
        if (!raw) {
          warnings.push(`docrun:timeout is missing a duration`);
          break;
        }
        try {
          directives.timeoutMs = parseDuration(raw);
        } catch (error) {
          warnings.push(error instanceof Error ? error.message : String(error));
        }
        break;
      }
      case "cwd": {
        const raw = unquote(parsed.value.replace(/^=/, "").trim());
        if (!raw) {
          warnings.push(`docrun:cwd is missing a path`);
          break;
        }
        directives.cwd = raw;
        break;
      }
      case "env": {
        const assignment = parsed.value.replace(/^=/, "").trim();
        const eq = assignment.indexOf("=");
        if (eq <= 0) {
          warnings.push(
            `docrun:env expects KEY=VALUE, received "${parsed.value}"`,
          );
          break;
        }
        const key = assignment.slice(0, eq).trim();
        const value = unquote(assignment.slice(eq + 1));
        if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
          warnings.push(`docrun:env has invalid key "${key}"`);
          break;
        }
        directives.env[key] = value;
        break;
      }
      case "name": {
        const raw = unquote(parsed.value.replace(/^=/, "").trim());
        if (!raw) {
          warnings.push(`docrun:name is missing a value`);
          break;
        }
        directives.name = raw;
        break;
      }
      default:
        warnings.push(`Unknown docrun directive "${parsed.key}"`);
    }
  }

  return { directives, warnings };
}

function unquote(value: string): string {
  if (
    (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
    (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
  ) {
    return value.slice(1, -1);
  }
  return value;
}
