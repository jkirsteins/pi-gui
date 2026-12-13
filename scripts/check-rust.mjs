#!/usr/bin/env node
// Checks the Cargo workspace in the working directory: format, clippy with warnings denied, tests.
import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import path from "node:path";

const env = {
  ...process.env,
  PATH: `${path.join(homedir(), ".cargo", "bin")}${path.delimiter}${process.env.PATH ?? ""}`,
};

const steps = [
  ["fmt", "--all", "--check"],
  ["clippy", "--workspace", "--all-targets", "--locked", "--", "-D", "warnings"],
  ["test", "--workspace", "--locked"],
];

for (const args of steps) {
  const result = spawnSync("cargo", args, { cwd: process.cwd(), env, stdio: "inherit" });
  if (result.status !== 0) {
    process.stderr.write(`check:rust failed: cargo ${args[0]}\n`);
    process.exit(result.status ?? 1);
  }
}
