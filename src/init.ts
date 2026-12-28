import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathExists } from "./isolate.js";

export const WORKFLOW_PATH = ".github/workflows/docrun.yml";

export const WORKFLOW_YAML = `name: Documentation

on:
  push:
  pull_request:

jobs:
  docrun:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: Geoluke4538/docrun@v1
`;

export async function writeWorkflow(
  cwd: string,
  force: boolean,
): Promise<{ path: string; created: boolean }> {
  const target = path.join(cwd, WORKFLOW_PATH);
  if ((await pathExists(target)) && !force) {
    throw new Error(
      `${WORKFLOW_PATH} already exists. Re-run with --force to overwrite.`,
    );
  }
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, WORKFLOW_YAML, "utf8");
  return { path: WORKFLOW_PATH, created: true };
}
