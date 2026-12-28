const PROMPT_RE = /^\s*\$(?:\s+(.*)|)$/;

export function hasShellPrompt(line: string): boolean {
  return PROMPT_RE.test(line);
}

export function stripShellPrompt(line: string): string {
  const match = PROMPT_RE.exec(line);
  if (!match) {
    return line;
  }
  return match[1] ?? "";
}

function stripPromptIfPresent(line: string): string {
  if (hasShellPrompt(line)) {
    return stripShellPrompt(line);
  }
  return line;
}

function trailingBackslashContinues(line: string): boolean {
  const trimmed = line.replace(/\s+$/, "");
  let count = 0;
  for (let i = trimmed.length - 1; i >= 0 && trimmed[i] === "\\"; i -= 1) {
    count += 1;
  }
  return count % 2 === 1;
}

interface HeredocSpec {
  delimiter: string;
  stripTabs: boolean;
}

function findHeredocs(line: string): HeredocSpec[] {
  const specs: HeredocSpec[] = [];
  const re =
    /<<(-)?(?!<)\s*(?:'([^']+)'|"([^"]+)"|\\([A-Za-z0-9_]+)|([A-Za-z0-9_]+))/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(line)) !== null) {
    const delimiter = match[2] ?? match[3] ?? match[4] ?? match[5];
    if (!delimiter) {
      continue;
    }
    specs.push({
      delimiter,
      stripTabs: Boolean(match[1]),
    });
  }
  return specs;
}

function isHeredocTerminator(line: string, spec: HeredocSpec): boolean {
  const candidate = spec.stripTabs ? line.replace(/^\t+/, "") : line;
  return candidate === spec.delimiter;
}

/**
 * Convert a fenced shell/console block into an executable script.
 *
 * - `console` blocks keep only prompted commands (and heredoc bodies / continuations).
 * - Other shell blocks keep every line, stripping `$ ` prompts when present.
 * - Multi-line `\` continuations and heredocs are preserved.
 */
export function toExecutableScript(
  raw: string,
  language: string,
): string {
  const lines = raw.replace(/\n$/, "").split("\n");
  const consoleMode = language === "console";
  const extracted = extractCommands(lines, consoleMode);

  const chosen =
    consoleMode && extracted.every((line) => line.trim() === "")
      ? extractCommands(lines, false)
      : extracted;

  const script = chosen.join("\n");
  return script.length === 0 ? "" : `${script}\n`;
}

function extractCommands(lines: string[], consoleMode: boolean): string[] {
  const output: string[] = [];
  const heredocs: HeredocSpec[] = [];
  let continuation = false;

  for (const original of lines) {
    if (heredocs.length > 0) {
      output.push(original);
      const current = heredocs[0]!;
      if (isHeredocTerminator(original, current)) {
        heredocs.shift();
      }
      continue;
    }

    if (continuation) {
      const next = stripPromptIfPresent(original);
      output.push(next);
      continuation = trailingBackslashContinues(next);
      if (!continuation) {
        heredocs.push(...findHeredocs(next));
      }
      continue;
    }

    if (consoleMode) {
      if (!hasShellPrompt(original)) {
        continue;
      }
      const command = stripPromptIfPresent(original);
      output.push(command);
      continuation = trailingBackslashContinues(command);
      if (!continuation) {
        heredocs.push(...findHeredocs(command));
      }
      continue;
    }

    const command = stripPromptIfPresent(original);
    output.push(command);
    continuation = trailingBackslashContinues(command);
    if (!continuation) {
      heredocs.push(...findHeredocs(command));
    }
  }

  return output;
}
