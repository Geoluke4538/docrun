import {
  chmod,
  copyFile,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  readlink,
  rm,
  stat,
  symlink,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import ignore, { type Ignore } from "ignore";

const ALWAYS_SKIP = new Set([".git", "node_modules", ".docrun-tmp"]);

export interface IsolatedWorkspace {
  root: string;
  cleanup: () => Promise<void>;
}

interface IgnoreLayer {
  base: string;
  matcher: Ignore;
}

function toPosix(relativePath: string): string {
  return relativePath.split(path.sep).join("/");
}

async function readGitignore(dir: string): Promise<string | null> {
  try {
    return await readFile(path.join(dir, ".gitignore"), "utf8");
  } catch {
    return null;
  }
}

function isIgnored(
  layers: IgnoreLayer[],
  absolutePath: string,
  isDirectory: boolean,
): boolean {
  for (const layer of layers) {
    const relative = path.relative(layer.base, absolutePath);
    if (!relative || relative.startsWith("..")) {
      continue;
    }
    const posix = toPosix(relative);
    if (layer.matcher.ignores(posix)) {
      return true;
    }
    if (isDirectory && layer.matcher.ignores(`${posix}/`)) {
      return true;
    }
  }
  return false;
}

async function copyTree(
  sourceRoot: string,
  destRoot: string,
  current: string,
  layers: IgnoreLayer[],
): Promise<void> {
  const sourceDir = current ? path.join(sourceRoot, current) : sourceRoot;
  const destDir = current ? path.join(destRoot, current) : destRoot;
  await mkdir(destDir, { recursive: true });

  const gitignore = await readGitignore(sourceDir);
  const nextLayers = [...layers];
  if (gitignore) {
    const matcher = ignore();
    matcher.add(gitignore);
    nextLayers.push({ base: sourceDir, matcher });
  }

  const entries = await readdir(sourceDir, { withFileTypes: true });
  for (const entry of entries) {
    if (ALWAYS_SKIP.has(entry.name)) {
      continue;
    }

    const rel = current ? path.join(current, entry.name) : entry.name;
    const from = path.join(sourceRoot, rel);
    const to = path.join(destRoot, rel);

    if (isIgnored(nextLayers, from, entry.isDirectory())) {
      continue;
    }

    if (entry.isDirectory()) {
      await copyTree(sourceRoot, destRoot, rel, nextLayers);
      continue;
    }

    if (entry.isSymbolicLink()) {
      const target = await readlink(from);
      await symlink(target, to);
      continue;
    }

    if (entry.isFile()) {
      await copyFile(from, to);
      const info = await stat(from);
      await chmod(to, info.mode);
    }
  }
}

export async function isolateWorkspace(
  sourceRoot: string,
): Promise<IsolatedWorkspace> {
  const root = await mkdtemp(path.join(os.tmpdir(), "docrun-"));
  const rootMatcher = ignore();
  rootMatcher.add([".git", "node_modules", ".docrun-tmp"]);
  await copyTree(sourceRoot, root, "", [{ base: sourceRoot, matcher: rootMatcher }]);

  return {
    root,
    cleanup: async () => {
      await rm(root, { recursive: true, force: true });
    },
  };
}

export async function pathExists(target: string): Promise<boolean> {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}
