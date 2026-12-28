import { spawn } from "node:child_process";

export async function dockerAvailable(): Promise<boolean> {
  return await new Promise((resolve) => {
    const child = spawn("docker", ["info"], {
      stdio: "ignore",
    });
    child.on("error", () => resolve(false));
    child.on("exit", (code) => resolve(code === 0));
  });
}

export interface DockerRunOptions {
  image: string;
  workspace: string;
  workdir: string;
  env: NodeJS.ProcessEnv;
  scriptHostPath: string;
  stateHostPath: string;
}

export function dockerRunArgs(options: DockerRunOptions): string[] {
  const relativeWorkdir = options.workdir.startsWith(options.workspace)
    ? options.workdir.slice(options.workspace.length).replace(/^[/\\]/, "")
    : "";
  const containerWorkdir = relativeWorkdir
    ? `/workspace/${relativeWorkdir.split("\\").join("/")}`
    : "/workspace";

  const args = [
    "run",
    "--rm",
    "--init",
    "-v",
    `${options.workspace}:/workspace`,
    "-v",
    `${options.scriptHostPath}:/docrun/step.sh:ro`,
    "-v",
    `${options.stateHostPath}:/docrun-state`,
    "-w",
    containerWorkdir,
  ];

  for (const [key, value] of Object.entries(options.env)) {
    if (value === undefined) {
      continue;
    }
    if (
      key === "PWD" ||
      key === "OLDPWD" ||
      key === "SHLVL" ||
      key === "_" ||
      key === "PATH"
    ) {
      continue;
    }
    args.push("-e", `${key}=${value}`);
  }

  args.push(options.image, "bash", "/docrun/step.sh");
  return args;
}
