#!/usr/bin/env node
// Fails unless the pi-gui app in the primary checkout runs, has the phone addon and was built from the current desktop code.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

function git(args) {
  return spawnSync("git", args, { cwd: repoRoot, encoding: "utf8" });
}

const worktrees = git(["worktree", "list", "--porcelain"]).stdout;
const primary = worktrees
  .split("\n")
  .find((line) => line.startsWith("worktree "))
  ?.slice("worktree ".length);
if (!primary) fail("git worktree list shows no worktree.");
const app = path.join(primary, "apps", "desktop", "release", "mac-arm64", "pi-gui.app");
if (!fs.existsSync(app)) fail(`${app} does not exist.`);

const executable = path.join(app, "Contents", "MacOS", "pi-gui");
const processes = spawnSync("ps", ["-axo", "pid=,lstart=,command="], { encoding: "utf8" })
  .stdout.split("\n")
  .map((line) => line.trim().match(/^\d+\s+(\w{3} \w{3}\s+\d+ [\d:]+ \d{4})\s+(.*)$/))
  .filter((match) => match && match[2] === executable);
if (processes.length === 0) fail(`pi-gui is not running from ${app}.`);
const swappedAt = fs.statSync(app).ctimeMs;
if (!processes.some((match) => Date.parse(match[1]) > swappedAt))
  fail(`pi-gui was started before ${app} was put in place: quit and reopen it.`);

const read = spawnSync(
  "plutil",
  ["-extract", "PiGuiCommit", "raw", "-o", "-", path.join(app, "Contents", "Info.plist")],
  {
    encoding: "utf8",
  },
);
const commit = read.status === 0 ? read.stdout.trim() : "";
if (commit === "")
  fail(`${app} has no PiGuiCommit: build it with pnpm --filter @pi-gui/desktop package:dir.`);
if (git(["cat-file", "-e", `${commit}^{commit}`]).status !== 0)
  fail(`${app} was built from ${commit}, which is not a commit in this repository.`);
const addon = path.join(
  app,
  "Contents",
  "Resources",
  "app.asar.unpacked",
  "out",
  "native",
  "pi_remote_node.node",
);
if (!fs.existsSync(addon)) fail(`${app} has no phone addon: ${addon} is missing.`);

const paths = [
  "apps/desktop",
  "packages",
  "crates/pi-remote-node",
  "crates/pi-remote-protocol",
  "plugins/lifecycle",
];
if (git(["diff", "--quiet", commit, "HEAD", "--", ...paths]).status !== 0) {
  const changed = git(["diff", "--name-only", commit, "HEAD", "--", ...paths])
    .stdout.trim()
    .split("\n")
    .join(", ");
  fail(`${app} was built from ${commit}, which differs from HEAD in: ${changed}`);
}
process.stdout.write(`ok: ${app} runs commit ${commit} with the phone addon\n`);
