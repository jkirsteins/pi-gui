#!/usr/bin/env node
// Checks the Cargo workspace in the working directory: format, clippy with warnings denied, tests.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const clippyFlags = ["--all-targets", "--all-features", "--locked", "--", "-D", "warnings"];

function main() {
  const env = {
    ...process.env,
    PATH: `${path.join(homedir(), ".cargo", "bin")}${path.delimiter}${process.env.PATH ?? ""}`,
  };
  const steps = [
    ["fmt", "--all", "--check"],
    ["clippy", "--workspace", ...clippyFlags],
    ["test", "--workspace", "--locked"],
  ];
  for (const args of steps) {
    const result = spawnSync("cargo", args, { cwd: process.cwd(), env, stdio: "inherit" });
    if (result.status !== 0) {
      process.stderr.write(`check:rust failed: cargo ${args[0]}\n`);
      process.exit(result.status ?? 1);
    }
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
