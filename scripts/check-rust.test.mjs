import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const script = path.join(repoRoot, "scripts", "check-rust.mjs");
const env = {
  ...process.env,
  PATH: `${path.join(homedir(), ".cargo", "bin")}${path.delimiter}${process.env.PATH ?? ""}`,
};

function run(command, args, cwd) {
  return spawnSync(command, args, { cwd, env, encoding: "utf8" });
}

function probeWorkspace(libRs) {
  const dir = mkdtempSync(path.join(tmpdir(), "check-rust-probe-"));
  writeFileSync(
    path.join(dir, "Cargo.toml"),
    '[package]\nname = "probe"\nversion = "0.1.0"\nedition = "2024"\n',
  );
  mkdirSync(path.join(dir, "src"));
  writeFileSync(path.join(dir, "src", "lib.rs"), libRs);
  const lock = run("cargo", ["generate-lockfile"], dir);
  assert.equal(lock.status, 0, lock.stderr);
  return dir;
}

test("check:rust passes on the repository workspace and fails on a format, clippy or test failure", () => {
  const rootPackage = JSON.parse(readFileSync(path.join(repoRoot, "package.json"), "utf8"));
  assert.equal(rootPackage.scripts["check:rust"], "node scripts/check-rust.mjs");
  const ok = run("pnpm", ["check:rust"], repoRoot);
  assert.equal(ok.status, 0, `${ok.stdout}\n${ok.stderr}`);

  const meta = run(
    "cargo",
    ["metadata", "--format-version", "1", "--no-deps", "--locked"],
    repoRoot,
  );
  assert.equal(meta.status, 0, meta.stderr);
  const parsed = JSON.parse(meta.stdout);
  const members = parsed.packages.map((pkg) => pkg.name);
  assert.ok(members.includes("pi-remote-protocol"), `members: ${members.join(", ")}`);

  const broken = {
    format: "pub fn f()->u8{1}\n",
    clippy: "pub fn f() -> u8 {\n    return 1;\n}\n",
    test: "#[cfg(test)]\nmod tests {\n    #[test]\n    fn fails() {\n        assert_eq!(1, 2);\n    }\n}\n",
  };
  for (const [kind, body] of Object.entries(broken)) {
    const dir = probeWorkspace(body);
    try {
      const result = run("node", [script], dir);
      assert.notEqual(result.status, 0, `${kind} failure must fail the command`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});
