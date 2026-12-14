#!/usr/bin/env node
// Runs one named cargo test and fails when no test of that name ran.
import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import path from "node:path";

const [pkg, target, name] = process.argv.slice(2);
if (!pkg || !target || !name) {
  process.stderr.write("usage: check-cargo-test.mjs <package> <test target> <test name>\n");
  process.exit(2);
}

const env = {
  ...process.env,
  PATH: `${path.join(homedir(), ".cargo", "bin")}${path.delimiter}${process.env.PATH ?? ""}`,
};
const args = ["test", "--locked", "-p", pkg, "--test", target, "--", "--exact", name];
const result = spawnSync("cargo", args, { cwd: process.cwd(), env, encoding: "utf8" });

if (result.status === 0 && result.stdout.includes("test result: ok. 1 passed;")) {
  process.stdout.write(`ok: ${name}\n`);
  process.exit(0);
}
process.stderr.write(result.stdout ?? "");
process.stderr.write(result.stderr ?? "");
if (result.status === 0) {
  process.stderr.write(`No test named "${name}" ran in ${pkg} --test ${target}.\n`);
}
process.exit(1);
