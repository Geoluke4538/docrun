const DURATION_RE = /^(\d+(?:\.\d+)?)(ms|s|m)?$/i;

/**
 * Parse a duration such as `500ms`, `60s`, `2m`, or a bare number (seconds).
 */
export function parseDuration(input: string): number {
  const trimmed = input.trim();
  const match = DURATION_RE.exec(trimmed);
  if (!match) {
    throw new Error(
      `Invalid duration "${input}". Use values like 500ms, 60s, or 2m.`,
    );
  }

  const value = Number(match[1]);
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`Invalid duration "${input}".`);
  }

  const unit = (match[2] ?? "s").toLowerCase();
  switch (unit) {
    case "ms":
      return Math.round(value);
    case "s":
      return Math.round(value * 1000);
    case "m":
      return Math.round(value * 60_000);
    default:
      throw new Error(`Invalid duration unit in "${input}".`);
  }
}

export function formatDuration(ms: number): string {
  if (ms < 1000) {
    return `${ms}ms`;
  }
  if (ms % 60_000 === 0) {
    return `${ms / 60_000}m`;
  }
  if (ms % 1000 === 0) {
    return `${ms / 1000}s`;
  }
  return `${ms}ms`;
}
