import { access } from "node:fs/promises";
import path from "node:path";
import { DEFAULT_DOC_FILES, type DiscoveredFile } from "./types.js";

export class DiscoverError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DiscoverError";
  }
}

async function exists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

export async function discoverFiles(
  cwd: string,
  requested: string[],
): Promise<DiscoveredFile[]> {
  if (requested.length > 0) {
    const files: DiscoveredFile[] = [];
    for (const file of requested) {
      const absolutePath = path.resolve(cwd, file);
      if (!(await exists(absolutePath))) {
        throw new DiscoverError(`File not found: ${file}`);
      }
      files.push({
        displayPath: file,
        absolutePath,
      });
    }
    return files;
  }

  const files: DiscoveredFile[] = [];
  for (const name of DEFAULT_DOC_FILES) {
    const absolutePath = path.resolve(cwd, name);
    if (await exists(absolutePath)) {
      files.push({
        displayPath: name,
        absolutePath,
      });
    }
  }

  if (files.length === 0) {
    throw new DiscoverError(
      `No documentation files found. Looked for ${DEFAULT_DOC_FILES.join(", ")}.`,
    );
  }

  return files;
}
