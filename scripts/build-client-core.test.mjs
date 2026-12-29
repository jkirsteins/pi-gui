import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { wasmArtifact } from "./build-client-core.mjs";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pkg = path.join(repoRoot, "crates", "pi-client-wasm", "pkg");
const files = [
  "pi_client_wasm.js",
  "pi_client_wasm.d.ts",
  "pi_client_wasm_bytes.js",
  "pi_client_wasm_bytes.d.ts",
];
const env = {
  ...process.env,
  PATH: `${path.join(homedir(), ".cargo", "bin")}${path.delimiter}${process.env.PATH ?? ""}`,
};

function run(command, args, options = {}) {
  return spawnSync(command, args, { cwd: repoRoot, env, encoding: "utf8", ...options });
}

function assertFiles(folder) {
  for (const file of files)
    assert.ok(existsSync(path.join(folder, file)), `${folder} lacks ${file}`);
}

test("the build script writes the core module, with the pinned CLI and target", () => {
  const out = mkdtempSync(path.join(tmpdir(), "client-core-"));
  try {
    const built = run(process.execPath, ["scripts/build-client-core.mjs", "--out", out]);
    assert.equal(built.status, 0, `${built.stdout}${built.stderr}`);
    assertFiles(out);
    assert.match(
      readFileSync(path.join(out, "pi_client_wasm.d.ts"), "utf8"),
      /export class ClientCore/,
    );
    const bytes = readFileSync(path.join(out, "pi_client_wasm_bytes.js"), "utf8");
    const base64 = bytes.match(/atob\("([^"]+)"\)/)?.[1];
    assert.ok(base64, "the bytes module holds base64 text");
    assert.deepEqual([...Buffer.from(base64, "base64").subarray(0, 4)], [0x00, 0x61, 0x73, 0x6d]);
    const cli = run(path.join(repoRoot, "target", "tools", "bin", "wasm-bindgen"), ["--version"]);
    assert.equal(cli.stdout.trim(), "wasm-bindgen 0.2.131");
    const toolchain = readFileSync(path.join(repoRoot, "rust-toolchain.toml"), "utf8");
    assert.match(toolchain, /targets\s*=\s*\[[^\]]*"wasm32-unknown-unknown"/);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("pnpm build:shared and the desktop build:deps each make the core module", () => {
  rmSync(pkg, { recursive: true, force: true });
  const shared = run("pnpm", ["build:shared"]);
  assert.equal(shared.status, 0, `${shared.stdout}${shared.stderr}`);
  assertFiles(pkg);
  rmSync(pkg, { recursive: true, force: true });
  const deps = run("pnpm", ["--dir", "apps/desktop", "run", "build:deps"]);
  assert.equal(deps.status, 0, `${deps.stdout}${deps.stderr}`);
  assertFiles(pkg);
  const desktop = JSON.parse(
    readFileSync(path.join(repoRoot, "apps/desktop/package.json"), "utf8"),
  );
  const build = desktop.scripts.build;
  assert.ok(build.includes("pnpm run build:deps"), build);
  assert.ok(build.indexOf("pnpm run build:deps") < build.indexOf("electron-vite build"), build);
});

test("a missing cargo gives the rustup message", () => {
  const bin = mkdtempSync(path.join(tmpdir(), "client-core-bin-"));
  const home = mkdtempSync(path.join(tmpdir(), "client-core-home-"));
  try {
    symlinkSync(process.execPath, path.join(bin, "node"));
    mkdirSync(path.join(home, ".cargo"));
    const result = spawnSync(
      process.execPath,
      [path.join(repoRoot, "scripts", "build-client-core.mjs"), "--out", path.join(home, "out")],
      { cwd: repoRoot, env: { PATH: bin, HOME: home, USERPROFILE: home }, encoding: "utf8" },
    );
    assert.notEqual(result.status, 0);
    const output = `${result.stdout}${result.stderr}`;
    assert.match(output, /cargo/);
    assert.match(output, /https:\/\/rustup\.rs/);
  } finally {
    rmSync(bin, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
  }
});

test("the build reads the module from the folder cargo built into", () => {
  const artifact = (name, filenames) =>
    JSON.stringify({ reason: "compiler-artifact", target: { name }, filenames });
  const path = "/custom/target/wasm32-unknown-unknown/release/pi_client_wasm.wasm";
  const out = [
    artifact("serde", ["/custom/target/release/libserde.rlib"]),
    "not json",
    artifact("pi_client_wasm", [path]),
  ].join("\n");
  assert.equal(wasmArtifact(out), path);
  assert.throws(() => wasmArtifact(""), /did not report/);
});

test("the build honors CARGO_TARGET_DIR", () => {
  const target = mkdtempSync(path.join(tmpdir(), "client-core-target-"));
  const out = mkdtempSync(path.join(tmpdir(), "client-core-out-"));
  try {
    const built = spawnSync(process.execPath, ["scripts/build-client-core.mjs", "--out", out], {
      cwd: repoRoot,
      env: { ...env, CARGO_TARGET_DIR: target },
      encoding: "utf8",
    });
    assert.equal(built.status, 0, `${built.stdout}${built.stderr}`);
    assertFiles(out);
    assert.ok(
      existsSync(path.join(target, "wasm32-unknown-unknown", "release", "pi_client_wasm.wasm")),
    );
  } finally {
    rmSync(target, { recursive: true, force: true });
    rmSync(out, { recursive: true, force: true });
  }
});

test("the build runs when called through a symlinked path", () => {
  const tmp = mkdtempSync(path.join(tmpdir(), "client-core-link-"));
  const target = mkdtempSync(path.join(tmpdir(), "client-core-target-"));
  const out = mkdtempSync(path.join(tmpdir(), "client-core-out-"));
  try {
    symlinkSync(realpathSync(repoRoot), path.join(tmp, "link"));
    const built = spawnSync(
      process.execPath,
      [path.join(tmp, "link", "scripts", "build-client-core.mjs"), "--out", out],
      { cwd: repoRoot, env: { ...env, CARGO_TARGET_DIR: target }, encoding: "utf8" },
    );
    assert.equal(built.status, 0, `${built.stdout}${built.stderr}`);
    assertFiles(out);
  } finally {
    for (const dir of [tmp, target, out]) rmSync(dir, { recursive: true, force: true });
  }
});
