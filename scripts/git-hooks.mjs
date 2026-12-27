#!/usr/bin/env node
// The repository's git hooks. Usage: git-hooks.mjs pre-commit | pre-push <remote name> <remote url>.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { ensureSwiftTools } from "../apps/ios/scripts/swift-tools.mjs";
import { clippyFlags } from "./check-rust.mjs";

const env = {
  ...process.env,
  PATH: `${path.join(homedir(), ".cargo", "bin")}${path.delimiter}${process.env.PATH ?? ""}`,
};
const isSwift = (file) => /^apps\/ios\/(Pi|PiUITests)\/.+\.swift$/.test(file);
const isRust = (file) => file.endsWith(".rs");
const swiftConfigs = ["apps/ios/.swiftlint.yml", "apps/ios/.swift-format"];
const cargoFiles = ["Cargo.toml", "Cargo.lock"];
const isRatchetInput = (file) =>
  /^apps\/desktop\/src\/.+\.tsx?$/.test(file) ||
  [
    "apps/desktop/contracts/client-core.ts",
    "scripts/client-core-ratchet.json",
    "scripts/check-client-core-owner.mjs",
  ].includes(file);
const prettierBin = "node_modules/prettier/bin/prettier.cjs";

class HookError extends Error {}

function git(args, input) {
  const result = spawnSync("git", args, { env, input, maxBuffer: 256 * 1024 * 1024 });
  if (result.status !== 0) {
    throw new HookError(`git ${args[0]} failed: ${result.stderr.toString("utf8").trim()}`);
  }
  return result.stdout;
}

const gitText = (args) => git(args).toString("utf8");

function formatBytes(file, bytes, tools) {
  const [command, args] = isSwift(file)
    ? [
        tools.swiftFormat,
        ["format", "--configuration", "apps/ios/.swift-format", "--assume-filename", file, "-"],
      ]
    : ["rustfmt", ["--edition", "2024", "--emit", "stdout"]];
  const result = spawnSync(command, args, { env, input: bytes });
  if (result.status !== 0) {
    process.stderr.write(`pre-commit: could not format ${file}:\n${result.stderr}`);
    return null;
  }
  return result.stdout;
}

// "plain" when every parent of `file` (relative to the worktree root) is a real folder and `file` is a regular file.
function workingCopyKind(file) {
  const parts = file.split("/");
  for (let i = 1; i <= parts.length; i += 1) {
    const stat = fs.lstatSync(parts.slice(0, i).join("/"), { throwIfNoEntry: false });
    if (!stat) return "missing";
    if (i === parts.length ? !stat.isFile() : !stat.isDirectory()) return "other";
  }
  return "plain";
}

function stageFormatted(file, staged, formatted) {
  const entry = gitText(["ls-files", "-s", "-z", "--", file]).split("\0")[0];
  const [mode] = entry.split(" ");
  const oid = git(["hash-object", "-w", "--stdin"], formatted).toString("utf8").trim();
  git(["update-index", "--cacheinfo", `${mode},${oid},${file}`]);
  process.stdout.write(`pre-commit: formatted ${file}\n`);

  const kind = workingCopyKind(file);
  if (kind === "missing") return;
  if (kind === "other") {
    process.stdout.write(
      `pre-commit: ${file} is formatted in the commit; its working tree copy is not a regular file in real folders, so it is unchanged.\n`,
    );
    return;
  }
  // Known limit: the path check above and the write below are not atomic, so a folder replaced by a symlink during the merge can redirect the write (TASK-410).
  const working = fs.readFileSync(file);
  if (working.equals(staged)) {
    fs.writeFileSync(file, formatted);
    return;
  }
  const temp = fs.mkdtempSync(path.join(tmpdir(), "pi-gui-hook-"));
  try {
    fs.writeFileSync(path.join(temp, "staged"), staged);
    fs.writeFileSync(path.join(temp, "formatted"), formatted);
    const merged = spawnSync("git", [
      "merge-file",
      "-p",
      file,
      path.join(temp, "staged"),
      path.join(temp, "formatted"),
    ]);
    if (merged.status === 0) fs.writeFileSync(file, merged.stdout);
    else {
      process.stdout.write(
        `pre-commit: ${file} is formatted in the commit; its unstaged edits overlap the formatting, so the working tree copy is unchanged.\n`,
      );
    }
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

async function preCommit() {
  const names = gitText(["diff", "--cached", "--name-only", "-z", "--diff-filter=ACMR"])
    .split("\0")
    .filter(Boolean);
  const swift = names.filter(isSwift);
  const rust = names.filter(isRust);
  if (swift.length + rust.length === 0) return 0;
  const tools = swift.length > 0 ? await ensureSwiftTools() : null;

  let formatFailed = false;
  for (const file of [...swift, ...rust]) {
    const entry = gitText(["ls-files", "-s", "-z", "--", file]).split("\0")[0];
    const oid = entry.split(/\s/)[1];
    const staged = git(["cat-file", "blob", oid]);
    const formatted = formatBytes(file, staged, tools);
    if (formatted === null) formatFailed = true;
    else if (!formatted.equals(staged)) stageFormatted(file, staged, formatted);
  }
  if (formatFailed) {
    process.stderr.write("pre-commit: blocked because a file could not be formatted.\n");
    return 1;
  }

  let lintFailed = false;
  const existingSwift = swift.filter((file) => fs.existsSync(file));
  if (existingSwift.length > 0) {
    const lint = spawnSync(
      tools.swiftlint,
      [
        "lint",
        "--strict",
        "--quiet",
        "--no-cache",
        "--config",
        "apps/ios/.swiftlint.yml",
        ...existingSwift,
      ],
      { env, stdio: "inherit" },
    );
    if (lint.status !== 0) lintFailed = true;
  }
  if (rust.length > 0) {
    const meta = JSON.parse(cargoMetadata());
    const crates = new Set();
    for (const file of rust) {
      const full = path.resolve(file);
      let best = null;
      for (const pkg of meta.packages) {
        const dir = path.dirname(pkg.manifest_path);
        if (full.startsWith(dir + path.sep) && (!best || dir.length > best.dir.length))
          best = { dir, name: pkg.name };
      }
      if (best) crates.add(best.name);
    }
    if (crates.size > 0) {
      const packages = [...crates].flatMap((name) => ["-p", name]);
      const clippy = spawnSync("cargo", ["clippy", ...packages, ...clippyFlags], {
        env,
        stdio: "inherit",
      });
      if (clippy.status !== 0) lintFailed = true;
    }
  }
  if (lintFailed) {
    process.stderr.write(
      "pre-commit: blocked by the findings above. The formatting stays staged.\n",
    );
    return 1;
  }
  return 0;
}

function cargoMetadata() {
  const result = spawnSync(
    "cargo",
    ["metadata", "--no-deps", "--format-version", "1", "--locked"],
    {
      env,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    },
  );
  if (result.status !== 0) throw new Error(`cargo metadata failed: ${result.stderr}`);
  return result.stdout;
}

function prePush(remoteName) {
  const input = fs.readFileSync(0, "utf8");
  let ios = false;
  let rust = false;
  let ratchet = false;
  const pushed = new Set();
  for (const line of input.split("\n")) {
    const [, localOid] = line.trim().split(/\s+/);
    if (!localOid || /^0+$/.test(localOid)) continue;
    const files = gitText([
      "log",
      "-z",
      "--format=",
      "--name-only",
      "--no-renames",
      "--diff-merges=first-parent",
      localOid,
      "--not",
      `--remotes=${remoteName}`,
    ])
      .split("\0")
      .filter(Boolean);
    for (const file of files) {
      pushed.add(file);
      if (isRatchetInput(file)) ratchet = true;
      if (isSwift(file) || swiftConfigs.includes(file)) ios = true;
      if (
        isRust(file) ||
        cargoFiles.includes(path.basename(file)) ||
        file === "rust-toolchain.toml"
      )
        rust = true;
    }
  }
  const prettierFiles = [...pushed].filter((file) => fs.existsSync(file));
  const checks = [];
  if (prettierFiles.length > 0) {
    if (!fs.existsSync(prettierBin)) {
      process.stderr.write(
        "pre-push: blocked because Prettier is not installed; run pnpm install.\n",
      );
      return 1;
    }
    checks.push([
      "Prettier (pnpm format:check)",
      [
        prettierBin,
        "--check",
        "--ignore-unknown",
        "--no-error-on-unmatched-pattern",
        "--",
        ...prettierFiles,
      ],
    ]);
  }
  if (ratchet)
    checks.push([
      "the client-core ratchet",
      ["scripts/check-client-core-owner.mjs", "--area", "ratchet"],
    ]);
  if (ios) checks.push(["pnpm check:ios", ["apps/ios/scripts/ios.mjs", "lint"]]);
  if (rust) checks.push(["pnpm check:rust", ["scripts/check-rust.mjs"]]);
  for (const [label, args] of checks) {
    const result = spawnSync("node", args, { env, stdio: "inherit" });
    if (result.status !== 0) {
      process.stderr.write(`pre-push: blocked because ${label} failed.\n`);
      return 1;
    }
  }
  return 0;
}

const [hook, ...args] = process.argv.slice(2);
try {
  process.chdir(gitText(["rev-parse", "--show-toplevel"]).trim());
  if (hook === "pre-commit") process.exit(await preCommit());
  else if (hook === "pre-push") process.exit(prePush(args[0] ?? "origin"));
  else process.exit(0);
} catch (error) {
  if (!(error instanceof HookError)) throw error;
  process.stderr.write(`${hook}: blocked because ${error.message}\n`);
  process.exit(1);
}
