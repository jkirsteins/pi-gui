import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Tools } from "../../../plugins/lifecycle/src/exec";

export type BundledTools = Tools;

/** The pinned `openspec` and `backlog`, as programs to run by absolute path; undefined when either file is missing. */
export function resolveBundledTools(options: {
  readonly isPackaged: boolean;
  readonly resourcesPath: string;
  readonly appPath: string;
  readonly execPath: string;
  readonly platform: NodeJS.Platform;
  readonly arch: string;
}): BundledTools | undefined {
  const folder = options.isPackaged
    ? path.join(options.resourcesPath, "tools", "node_modules")
    : path.join(options.appPath, "bundled-tools", "node_modules");
  const os = options.platform === "win32" ? "windows" : options.platform;
  const openspecScript = path.join(folder, "@fission-ai", "openspec", "bin", "openspec.js");
  const backlogBinary = path.join(
    folder,
    `backlog.md-${os}-${options.arch}`,
    options.platform === "win32" ? "backlog.exe" : "backlog",
  );
  if (!existsSync(openspecScript) || !existsSync(backlogBinary)) return undefined;
  return {
    openspec: {
      command: options.execPath,
      args: [openspecScript],
      env: { ELECTRON_RUN_AS_NODE: "1", OPENSPEC_NO_UPDATE_CHECK: "1" },
    },
    backlog: { command: backlogBinary, args: [], env: {} },
  };
}

const quote = (value: string) => `'${value.replace(/'/g, "'\\''")}'`;

/** Writes `openspec` and `backlog` launcher scripts into `dir`, replacing older ones. */
export function writeToolLaunchers(
  dir: string,
  tools: BundledTools,
  platform: NodeJS.Platform,
): void {
  const shellPath = (value: string) => (platform === "win32" ? value.replace(/\\/g, "/") : value);
  const scripts: Record<string, string> = {
    openspec: `ELECTRON_RUN_AS_NODE=1 OPENSPEC_NO_UPDATE_CHECK=1 exec ${[
      tools.openspec.command,
      ...tools.openspec.args,
    ]
      .map((part) => quote(shellPath(part)))
      .join(" ")} "$@"`,
    backlog: `exec ${quote(shellPath(tools.backlog.command))} "$@"`,
  };
  mkdirSync(dir, { recursive: true });
  for (const [name, command] of Object.entries(scripts)) {
    const target = path.join(dir, name);
    const temporary = `${target}.${process.pid}.tmp`;
    writeFileSync(temporary, `#!/bin/sh\n${command}\n`, { mode: 0o755 });
    renameSync(temporary, target);
  }
}
