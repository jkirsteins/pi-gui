import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { clippyFlags } from "./check-rust.mjs";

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
  assert.deepEqual([...targets].sort(), [
    "aarch64-apple-darwin",
    "aarch64-apple-ios",
    "aarch64-apple-ios-sim",
    "wasm32-unknown-unknown",
    "x86_64-apple-darwin",
  ]);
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

test("every workspace crate inherits the shared lints", () => {
  const probeDir = mkdtempSync(path.join(tmpdir(), "rust-all-features-"));
  try {
    copyFileSync(
      path.join(repoRoot, "rust-toolchain.toml"),
      path.join(probeDir, "rust-toolchain.toml"),
    );
    writeFileSync(
      path.join(probeDir, "Cargo.toml"),
      '[package]\nname = "probe"\nversion = "0.1.0"\nedition = "2024"\n\n[features]\nextra = []\n',
    );
    mkdirSync(path.join(probeDir, "src"));
    writeFileSync(
      path.join(probeDir, "src", "lib.rs"),
      '//! Probe crate.\n\n/// Returns one.\n#[cfg(feature = "extra")]\n#[must_use]\npub fn extra() -> u8 {\n    return 1;\n}\n',
    );
    const lock = run("cargo", ["generate-lockfile"], probeDir);
    assert.equal(lock.status, 0, lock.stderr);
    const checked = run("node", [path.join(repoRoot, "scripts", "check-rust.mjs")], probeDir);
    assert.notEqual(checked.status, 0, "check:rust must lint feature-gated code");
    assert.match(`${checked.stdout}${checked.stderr}`, /needless_return/);
  } finally {
    rmSync(probeDir, { recursive: true, force: true });
  }
  const meta = run("cargo", ["metadata", "--no-deps", "--format-version", "1", "--locked"]);
  assert.equal(meta.status, 0, meta.stderr);
  const packages = JSON.parse(meta.stdout).packages;
  assert.equal(packages.length, 6);
  for (const pkg of packages) {
    const manifest = readFileSync(pkg.manifest_path, "utf8");
    assert.match(manifest, /^\[lints\]\s*\nworkspace\s*=\s*true\s*$/m, pkg.name);
  }
  const root = readFileSync(path.join(repoRoot, "Cargo.toml"), "utf8");
  const section = (name) => root.split(`[${name}]`)[1]?.split(/^\[/m)[0] ?? "";
  const rustLints = section("workspace.lints.rust");
  assert.match(rustLints, /^unsafe_code\s*=\s*"deny"/m);
  assert.match(rustLints, /^missing_docs\s*=\s*"deny"/m);
  const clippyLints = section("workspace.lints.clippy");
  assert.match(clippyLints, /^pedantic\s*=\s*\{\s*level\s*=\s*"deny",\s*priority\s*=\s*-1\s*\}/m);
  assert.match(clippyLints, /^allow_attributes_without_reason\s*=\s*"deny"/m);

  const folders = packages.map((pkg) => path.relative(repoRoot, path.dirname(pkg.manifest_path)));
  const tracked = run("git", ["ls-files", "-z", "--", ...folders])
    .stdout.split("\0")
    .filter((file) => file.endsWith(".rs"));
  const effectFile = "crates/pi-remote-core/src/effect.rs";
  const forced = spawnSync(
    "cargo",
    [
      "clippy",
      "--workspace",
      "--all-targets",
      "--all-features",
      "--locked",
      "--message-format=json",
      "--",
      "--force-warn",
      "missing_docs",
    ],
    {
      cwd: repoRoot,
      env: { ...env, CARGO_TARGET_DIR: path.join(repoRoot, "target", "rust-guardrails") },
      encoding: "utf8",
      maxBuffer: 256 * 1024 * 1024,
    },
  );
  assert.equal(forced.status, 0, forced.stderr);
  const reported = [
    ...new Set(
      forced.stdout
        .split("\n")
        .filter((line) => line.startsWith("{"))
        .map((line) => JSON.parse(line))
        .filter(
          (message) =>
            message.reason === "compiler-message" && message.message.code?.code === "missing_docs",
        )
        .map((message) => message.message.spans.find((span) => span.is_primary)?.file_name),
    ),
  ];
  assert.deepEqual(
    reported.filter((file) => !file.startsWith("spikes/") && file !== effectFile),
    [],
  );
  assert.ok(reported.includes(effectFile), "the forced missing_docs lint did not run");
  const effectText = readFileSync(path.join(repoRoot, effectFile), "utf8");
  assert.deepEqual(
    (effectText.match(/^\s*pub\b.*$/gm) ?? []).map((line) => line.trim()),
    ["pub enum Effect {"],
  );
  const reexports = tracked
    .filter((file) => file.startsWith("crates/pi-remote-core/src/"))
    .flatMap((file) => readFileSync(path.join(repoRoot, file), "utf8").split("\n"))
    .map((line) => line.trim())
    .filter((line) => /\bpub\s+use\s+(crate::)?effect::/.test(line));
  assert.deepEqual(reexports, ["pub use crate::effect::{Effect, EffectFfi};"]);
});

test("the workspace lints reject planted violations", () => {
  const meta = JSON.parse(
    run("cargo", ["metadata", "--no-deps", "--format-version", "1", "--locked"]).stdout,
  );
  const folders = meta.packages.map((pkg) =>
    path.relative(repoRoot, path.dirname(pkg.manifest_path)),
  );
  const temp = mkdtempSync(path.join(tmpdir(), "rust-guardrails-"));
  try {
    for (const name of ["Cargo.toml", "Cargo.lock", "rust-toolchain.toml"]) {
      copyFileSync(path.join(repoRoot, name), path.join(temp, name));
    }
    const files = run("git", [
      "ls-files",
      "-z",
      "--cached",
      "--others",
      "--exclude-standard",
      "--",
      ...folders,
    ])
      .stdout.split("\0")
      .filter(Boolean);
    for (const file of files) {
      mkdirSync(path.dirname(path.join(temp, file)), { recursive: true });
      copyFileSync(path.join(repoRoot, file), path.join(temp, file));
    }
    const runEnv = { ...env, CARGO_TARGET_DIR: path.join(repoRoot, "target", "rust-guardrails") };
    const clippy = (crate) => {
      const result = spawnSync(
        "cargo",
        ["clippy", "-p", crate, "--message-format=json", ...clippyFlags],
        { cwd: temp, env: runEnv, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 },
      );
      const codes = result.stdout
        .split("\n")
        .filter((line) => line.startsWith("{"))
        .map((line) => JSON.parse(line))
        .filter((message) => message.reason === "compiler-message")
        .map((message) => message.message.code?.code)
        .filter(Boolean);
      return { status: result.status, codes };
    };
    const lib = (crate) => path.join(temp, "crates", crate, "src", "lib.rs");
    const probe = (crate, source, expected) => {
      const original = readFileSync(lib(crate), "utf8");
      writeFileSync(lib(crate), original + source);
      try {
        const result = clippy(crate);
        assert.notEqual(result.status, 0, `${expected} in ${crate} must fail`);
        assert.ok(result.codes.includes(expected), `${expected} in ${crate}: ${result.codes}`);
      } finally {
        writeFileSync(lib(crate), original);
      }
    };
    const protocol = "pi-remote-protocol";
    probe(
      protocol,
      "\n/// Probe.\n#[must_use]\npub fn pedantic_probe(value: u64) -> u8 {\n    value as u8\n}\n",
      "clippy::cast_possible_truncation",
    );
    probe(
      protocol,
      "\n/// Probe.\n#[must_use]\npub fn unsafe_probe() -> u8 {\n    let value = 1u8;\n    unsafe { *(&raw const value) }\n}\n",
      "unsafe_code",
    );
    probe(
      protocol,
      "\n#[allow(dead_code)]\nfn allow_probe() {}\n",
      "clippy::allow_attributes_without_reason",
    );
    for (const crate of ["pi-remote-core", "pi-remote-node", protocol]) {
      probe(crate, "\npub fn missing_docs_probe() {}\n", "missing_docs");
    }
    const original = readFileSync(lib(protocol), "utf8");
    writeFileSync(lib(protocol), `${original}\npub fn fmt_probe( ) {}\n`);
    const fmt = spawnSync("cargo", ["fmt", "--all", "--check"], { cwd: temp, env: runEnv });
    assert.notEqual(fmt.status, 0, "cargo fmt must fail on a badly formatted function");
    writeFileSync(lib(protocol), original);
    const clean = clippy(protocol);
    assert.equal(clean.status, 0, `clean copy failed: ${clean.codes}`);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});
