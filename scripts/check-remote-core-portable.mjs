#!/usr/bin/env node
// Proves the phone core builds for a non-Apple target and that its Swift shell types generate.
import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import path from "node:path";

const env = {
  ...process.env,
  PATH: `${path.join(homedir(), ".cargo", "bin")}${path.delimiter}${process.env.PATH ?? ""}`,
};
const target = "x86_64-unknown-linux-gnu";

function run(command, args, expectOutput) {
  const result = spawnSync(command, args, { cwd: process.cwd(), env, encoding: "utf8" });
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  if (result.status !== 0 || (expectOutput && !output.includes(expectOutput))) {
    process.stderr.write(output);
    process.stderr.write(`FAILED: ${command} ${args.join(" ")}\n`);
    process.exit(1);
  }
}

run("rustup", ["target", "add", target]);
run("cargo", ["check", "--locked", "-p", "pi-remote-core", "--lib", "--target", target]);
run(
  "cargo",
  [
    "test",
    "--locked",
    "-p",
    "pi-remote-core",
    "--features",
    "facet_typegen",
    "--test",
    "typegen",
    "--",
    "--exact",
    "shell_types_generate_swift",
  ],
  "test result: ok. 1 passed;",
);
process.stdout.write("ok: the core builds for non-Apple targets and its Swift types generate\n");
