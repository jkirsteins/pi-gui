import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const env = {
  ...process.env,
  PATH: `${path.join(homedir(), ".cargo", "bin")}${path.delimiter}${process.env.PATH ?? ""}`,
};

function run(command, args, cwd = repoRoot) {
  return spawnSync(command, args, { cwd, env, encoding: "utf8" });
}

function parseList(text, key) {
  const match = text.match(new RegExp(`^${key}\\s*=\\s*\\[([^\\]]*)\\]`, "m"));
  assert.ok(match, `rust-toolchain.toml has no ${key}`);
  return [...match[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
}

test("the Rust toolchain is pinned to the workspace rust-version", () => {
  const toolchain = readFileSync(path.join(repoRoot, "rust-toolchain.toml"), "utf8");
  const root = readFileSync(path.join(repoRoot, "Cargo.toml"), "utf8");
  const channel = toolchain.match(/^channel\s*=\s*"([^"]+)"/m)?.[1];
  assert.equal(channel, "1.95.0");
  assert.match(toolchain, /^profile\s*=\s*"minimal"/m);
  const components = parseList(toolchain, "components");
  const targets = parseList(toolchain, "targets");
  assert.deepEqual([...components].sort(), ["clippy", "rustfmt"]);
  assert.deepEqual(
    [...targets].sort(),
    ["aarch64-apple-darwin", "aarch64-apple-ios", "aarch64-apple-ios-sim", "x86_64-apple-darwin"],
  );
  assert.equal(root.match(/^rust-version\s*=\s*"([^"]+)"/m)?.[1], channel);

  const version = run("rustc", ["--version"]);
  assert.equal(version.status, 0, version.stderr);
  assert.match(version.stdout, /^rustc 1\.95\.0 /);
  const active = run("rustup", ["show", "active-toolchain"]);
  assert.equal(active.status, 0, active.stderr);
  assert.match(active.stdout, /^1\.95\.0-\S+ \(overridden by '.*rust-toolchain\.toml'\)/);
  const installedComponents = run("rustup", ["component", "list", "--installed"]).stdout;
  for (const component of components) {
    assert.match(installedComponents, new RegExp(`^${component}-`, "m"));
  }
  const installedTargets = run("rustup", ["target", "list", "--installed"]).stdout.split("\n");
  for (const target of targets) assert.ok(installedTargets.includes(target), target);
});
