import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { ensureSwiftTools } from "../apps/ios/scripts/swift-tools.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cargoBin = path.join(homedir(), ".cargo", "bin");
const baseEnv = {
  ...process.env,
  PATH: `${cargoBin}${path.delimiter}${process.env.PATH ?? ""}`,
  CARGO_TARGET_DIR: path.join(repoRoot, "target", "git-hooks-test"),
};

function run(command, args, options = {}) {
  return spawnSync(command, args, { encoding: "utf8", env: baseEnv, ...options });
}

function git(cwd, args, options = {}) {
  const result = run("git", args, { cwd, ...options });
  if (!options.allowFailure)
    assert.equal(result.status, 0, `git ${args.join(" ")}: ${result.stderr}`);
  return result;
}

function write(root, relative, text) {
  const file = path.join(root, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

function read(root, relative) {
  return fs.readFileSync(path.join(root, relative), "utf8");
}

function copy(root, relative) {
  fs.cpSync(path.join(repoRoot, relative), path.join(root, relative), { recursive: true });
}

function section(text, name) {
  return text.split(`[${name}]`)[1]?.split(/^\[/m)[0] ?? "";
}

const swiftProbe = (firstBody, secondValue = "2") =>
  `enum Probe {\n    static func first() -> Int {\n${firstBody}\n    }\n\n    static func second() -> Int {\n        ${secondValue}\n    }\n}\n`;

const rustProbe = (firstBody, secondValue = "2") =>
  `//! Probe crate.\n\n/// Returns the first number.\n#[must_use]\npub fn first() -> u8 {\n${firstBody}\n}\n\n/// Returns the second number.\n#[must_use]\npub fn second() -> u8 {\n    ${secondValue}\n}\n`;

// A throwaway repository with the hook scripts, the lint configs and a small Cargo workspace.
function makeRepo({ withHookScripts = true } = {}) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), "git-hooks-test-")));
  const root = path.join(base, "repo");
  fs.mkdirSync(root);
  git(root, ["init", "-q", "-b", "main"]);
  git(root, ["config", "user.name", "Test"]);
  git(root, ["config", "user.email", "test@example.com"]);
  write(root, "README.md", "probe\n");
  git(root, ["add", "-A"]);
  git(root, ["commit", "-q", "--no-verify", "-m", "initial"]);
  if (withHookScripts) {
    for (const file of [
      "scripts/git-hooks.mjs",
      "scripts/install-git-hooks.mjs",
      "scripts/check-rust.mjs",
      "apps/ios/scripts/swift-tools.mjs",
      "apps/ios/.swiftlint.yml",
      "apps/ios/.swift-format",
      "apps/ios/tools/pi-ios-tools/Package.swift",
      "apps/ios/tools/pi-ios-tools/Package.resolved",
      "rust-toolchain.toml",
    ]) {
      copy(root, file);
    }
    const rootManifest = read(repoRoot, "Cargo.toml");
    write(
      root,
      "Cargo.toml",
      `[workspace]\nresolver = "3"\nmembers = ["crates/probe"]\n\n[workspace.package]\n${section(rootManifest, "workspace.package").trim()}\n\n[workspace.lints.rust]\n${section(rootManifest, "workspace.lints.rust").trim()}\n\n[workspace.lints.clippy]\n${section(rootManifest, "workspace.lints.clippy").trim()}\n`,
    );
    write(
      root,
      "crates/probe/Cargo.toml",
      '[package]\nname = "probe"\nversion = "0.1.0"\nedition.workspace = true\n\n[lints]\nworkspace = true\n',
    );
    write(root, "crates/probe/src/lib.rs", rustProbe("    1", "2"));
    write(root, "apps/ios/Pi/Probe.swift", swiftProbe("        1"));
    const lock = run("cargo", ["generate-lockfile"], { cwd: root });
    assert.equal(lock.status, 0, lock.stderr);
    git(root, ["add", "-A"]);
    git(root, ["commit", "-q", "--no-verify", "-m", "hook scripts"]);
  }
  return { base, root };
}

function install(cwd) {
  return run("node", [path.join(cwd, "scripts", "install-git-hooks.mjs")], { cwd });
}

test("install writes path-free hooks into the shared hooks folder", () => {
  const { base, root } = makeRepo();
  try {
    const hooks = path.join(root, ".git", "hooks");
    fs.mkdirSync(hooks, { recursive: true });
    const foreign = "#!/bin/sh\necho foreign\n";
    fs.writeFileSync(path.join(hooks, "pre-push"), foreign, { mode: 0o755 });
    git(root, ["worktree", "add", "-q", "-b", "feature", path.join(base, "linked")]);
    const linked = path.join(base, "linked");

    const first = install(linked);
    assert.equal(first.status, 0, first.stderr);
    assert.match(first.stdout, /left the existing pre-push hook/);
    const shimPath = path.join(hooks, "pre-commit");
    const shim = fs.readFileSync(shimPath, "utf8");
    assert.ok(fs.statSync(shimPath).mode & 0o100, "the shim is executable");
    for (const forbidden of [base, "/Users/", "/private/"]) {
      assert.ok(!shim.includes(forbidden), `the shim holds ${forbidden}`);
    }
    assert.equal(fs.readFileSync(path.join(hooks, "pre-push"), "utf8"), foreign);

    fs.utimesSync(shimPath, 1000, 1000);
    const firstIno = fs.statSync(shimPath).ino;
    const second = install(linked);
    assert.equal(second.status, 0, second.stderr);
    assert.equal(fs.readFileSync(shimPath, "utf8"), shim);
    assert.equal(fs.statSync(shimPath).ino, firstIno);
    assert.equal(fs.statSync(shimPath).mtimeMs, 1000000);

    fs.writeFileSync(shimPath, "#!/bin/sh\n# pi-gui git hook. Old version.\nexit 0\n");
    const staleIno = fs.statSync(shimPath).ino;
    const third = install(linked);
    assert.equal(third.status, 0, third.stderr);
    assert.equal(fs.readFileSync(shimPath, "utf8"), shim);
    assert.notEqual(fs.statSync(shimPath).ino, staleIno);
    assert.equal(fs.statSync(shimPath).mode & 0o777, 0o755);
    assert.ok(!fs.readdirSync(hooks).some((name) => name.endsWith(".tmp")));

    git(root, ["worktree", "add", "-q", "--detach", path.join(base, "old"), "HEAD~1"]);
    const old = path.join(base, "old");
    assert.ok(!fs.existsSync(path.join(old, "scripts", "git-hooks.mjs")));
    write(old, "note.txt", "note\n");
    git(old, ["add", "note.txt"]);
    const commit = git(old, ["commit", "-q", "-m", "note"]);
    assert.equal(commit.status, 0, commit.stderr);

    const rootPackage = JSON.parse(read(repoRoot, "package.json"));
    assert.match(rootPackage.scripts.postinstall, /node scripts\/install-git-hooks\.mjs$/);
    const outside = fs.mkdtempSync(path.join(tmpdir(), "not-a-repo-"));
    try {
      const result = run("node", [path.join(repoRoot, "scripts", "install-git-hooks.mjs")], {
        cwd: outside,
      });
      assert.equal(result.status, 0, result.stderr);
    } finally {
      fs.rmSync(outside, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test("a commit without Swift or Rust files runs no tool", () => {
  const { base, root } = makeRepo();
  try {
    assert.equal(install(root).status, 0);
    const fakes = path.join(base, "fakes");
    fs.mkdirSync(fakes);
    const marker = path.join(base, "marker");
    for (const name of [
      "cargo",
      "rustup",
      "rustfmt",
      "swift",
      "swiftlint",
      "swift-format",
      "xcrun",
      "curl",
    ]) {
      fs.writeFileSync(path.join(fakes, name), `#!/bin/sh\necho ${name} >> "${marker}"\nexit 1\n`, {
        mode: 0o755,
      });
    }
    const home = path.join(base, "home");
    fs.mkdirSync(home);
    const env = {
      ...baseEnv,
      HOME: home,
      PATH: `${fakes}${path.delimiter}${process.env.PATH ?? ""}`,
      PI_GUI_TOOLS_DIR: path.join(base, "empty-tools"),
    };
    write(root, "a.ts", "export const a = 1;\n");
    write(root, "b.ts", "export const b = 1;\n");
    git(root, ["add", "a.ts", "b.ts"]);
    git(root, ["commit", "-q", "--no-verify", "-m", "ts files"]);
    write(root, "a.ts", "export const a = 2;\n");
    write(root, "b.ts", "export const b = 2;\n");
    git(root, ["add", "a.ts"]);
    const rustEdit = rustProbe("    1", "3");
    write(root, "crates/probe/src/lib.rs", rustEdit);

    const started = process.hrtime.bigint();
    const commit = git(root, ["commit", "-q", "-m", "only ts"], { env });
    const seconds = Number(process.hrtime.bigint() - started) / 1e9;
    assert.equal(commit.status, 0, commit.stderr);
    assert.ok(seconds < 1, `the commit took ${seconds} s`);
    assert.equal(fs.existsSync(marker), false, "a tool was called");
    assert.equal(read(root, "b.ts"), "export const b = 2;\n");
    assert.equal(read(root, "crates/probe/src/lib.rs"), rustEdit);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test("pre-commit formats and re-stages only the staged part of Swift and Rust files", async () => {
  const { base, root } = makeRepo();
  try {
    assert.equal(install(root).status, 0);
    git(root, ["worktree", "add", "-q", "-b", "feature", path.join(base, "linked")]);
    const linked = path.join(base, "linked");
    const swiftFile = "apps/ios/Pi/Probe.swift";
    const rustFile = "crates/probe/src/lib.rs";

    const stagedSwift = swiftProbe("          10");
    const stagedRust = rustProbe("          10");
    write(linked, swiftFile, stagedSwift);
    write(linked, rustFile, stagedRust);
    git(linked, ["add", swiftFile, rustFile]);
    write(linked, swiftFile, swiftProbe("          10", "20"));
    write(linked, rustFile, rustProbe("          10", "20"));
    const stashBefore = git(linked, ["stash", "list"]).stdout;

    const { swiftFormat } = await ensureSwiftTools();
    const expectedSwift = run(
      swiftFormat,
      [
        "format",
        "--configuration",
        path.join(root, "apps/ios/.swift-format"),
        "--assume-filename",
        swiftFile,
        "-",
      ],
      { cwd: linked, input: stagedSwift },
    ).stdout;
    const expectedRust = run("rustfmt", ["--edition", "2024", "--emit", "stdout"], {
      cwd: linked,
      input: stagedRust,
    }).stdout;
    assert.match(expectedSwift, /\n {8}10\n/);
    assert.match(expectedRust, /\n {4}10\n/);

    const commit = git(linked, ["commit", "-q", "-m", "format"]);
    assert.equal(commit.status, 0, `${commit.stdout}\n${commit.stderr}`);
    assert.equal(git(linked, ["show", `HEAD:${swiftFile}`]).stdout, expectedSwift);
    assert.equal(git(linked, ["show", `HEAD:${rustFile}`]).stdout, expectedRust);
    assert.ok(!expectedSwift.includes("20") && !expectedRust.includes("20"));
    assert.match(read(linked, swiftFile), /\n {8}20\n/);
    assert.match(read(linked, rustFile), /\n {4}20\n/);
    const status = git(linked, ["status", "--porcelain"]).stdout.split("\n").filter(Boolean).sort();
    assert.deepEqual(status, [` M ${swiftFile}`, ` M ${rustFile}`].sort());
    assert.equal(git(linked, ["stash", "list"]).stdout, stashBefore);

    const stagedLink = rustProbe("          30");
    write(linked, rustFile, stagedLink);
    git(linked, ["add", rustFile]);
    const outside = path.join(linked, "important.txt");
    fs.writeFileSync(outside, stagedLink);
    fs.rmSync(path.join(linked, rustFile));
    fs.symlinkSync(outside, path.join(linked, rustFile));
    const expectedLink = run("rustfmt", ["--edition", "2024", "--emit", "stdout"], {
      cwd: linked,
      input: stagedLink,
    }).stdout;
    const linkCommit = git(linked, ["commit", "-q", "-m", "symlink"]);
    assert.equal(linkCommit.status, 0, `${linkCommit.stdout}\n${linkCommit.stderr}`);
    assert.equal(git(linked, ["show", `HEAD:${rustFile}`]).stdout, expectedLink);
    assert.ok(fs.lstatSync(path.join(linked, rustFile)).isSymbolicLink());
    assert.equal(fs.readFileSync(outside, "utf8"), stagedLink);

    fs.rmSync(path.join(linked, rustFile));
    const stagedFolder = rustProbe("          40");
    write(linked, rustFile, stagedFolder);
    git(linked, ["add", rustFile]);
    const srcDir = path.join(linked, "crates", "probe", "src");
    const moved = path.join(linked, "moved-src");
    fs.renameSync(srcDir, moved);
    fs.symlinkSync(moved, srcDir);
    const expectedFolder = run("rustfmt", ["--edition", "2024", "--emit", "stdout"], {
      cwd: linked,
      input: stagedFolder,
    }).stdout;
    const folderCommit = git(linked, ["commit", "-q", "-m", "symlinked folder"]);
    assert.equal(folderCommit.status, 0, `${folderCommit.stdout}\n${folderCommit.stderr}`);
    assert.equal(git(linked, ["show", `HEAD:${rustFile}`]).stdout, expectedFolder);
    assert.ok(fs.lstatSync(srcDir).isSymbolicLink());
    assert.equal(fs.readFileSync(path.join(moved, "lib.rs"), "utf8"), stagedFolder);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test("pre-commit blocks a commit on a SwiftLint or clippy finding", () => {
  const { base, root } = makeRepo();
  try {
    assert.equal(install(root).status, 0);
    const head = () => git(root, ["rev-parse", "HEAD"]).stdout.trim();
    const before = head();

    write(root, "apps/ios/Pi/Probe.swift", swiftProbe("        //comment\n        1"));
    git(root, ["add", "apps/ios/Pi/Probe.swift"]);
    const swiftCommit = git(root, ["commit", "-q", "-m", "swift finding"], { allowFailure: true });
    assert.notEqual(swiftCommit.status, 0);
    assert.match(`${swiftCommit.stdout}\n${swiftCommit.stderr}`, /comment_spacing/);
    assert.equal(head(), before);
    git(root, ["reset", "-q", "--hard"]);

    write(
      root,
      "crates/probe/src/lib.rs",
      `${rustProbe("    1")}\n/// Truncates the value.\n#[must_use]\npub fn truncate(value: u64) -> u8 {\n    value as u8\n}\n`,
    );
    git(root, ["add", "crates/probe/src/lib.rs"]);
    const rustCommit = git(root, ["commit", "-q", "-m", "rust finding"], { allowFailure: true });
    assert.notEqual(rustCommit.status, 0);
    assert.match(`${rustCommit.stdout}\n${rustCommit.stderr}`, /cast_possible_truncation/);
    assert.equal(head(), before);

    git(root, ["reset", "-q", "--hard"]);
    write(root, "crates/probe/src/lib.rs", rustProbe("          1"));
    git(root, ["add", "crates/probe/src/lib.rs"]);
    const stagedBefore = git(root, ["show", ":crates/probe/src/lib.rs"]).stdout;
    const lock = path.resolve(
      root,
      git(root, ["rev-parse", "--git-path", "index.lock"]).stdout.trim(),
    );
    fs.writeFileSync(lock, "");
    try {
      const hook = git(root, ["hook", "run", "pre-commit"], { allowFailure: true });
      assert.notEqual(hook.status, 0);
      assert.doesNotMatch(`${hook.stdout}${hook.stderr}`, /formatted/);
      assert.equal(git(root, ["show", ":crates/probe/src/lib.rs"]).stdout, stagedBefore);
      assert.equal(read(root, "crates/probe/src/lib.rs"), rustProbe("          1"));
    } finally {
      fs.rmSync(lock, { force: true });
    }
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

function prePushRepo() {
  const { base, root } = makeRepo({ withHookScripts: false });
  const stub = (name) =>
    `import fs from "node:fs";\nimport { fileURLToPath } from "node:url";\nexport const clippyFlags = [];\nif (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {\n  fs.appendFileSync(process.env.STUB_MARKER, "${name}\\n");\n  process.exit(process.env.STUB_FAIL === "${name}" ? 1 : 0);\n}\n`;
  copy(root, "scripts/git-hooks.mjs");
  copy(root, "scripts/install-git-hooks.mjs");
  copy(root, "apps/ios/scripts/swift-tools.mjs");
  copy(root, "apps/ios/tools/pi-ios-tools/Package.swift");
  copy(root, "apps/ios/tools/pi-ios-tools/Package.resolved");
  write(root, "scripts/check-rust.mjs", stub("rust"));
  write(root, "apps/ios/scripts/ios.mjs", stub("ios"));
  write(root, "scripts/check-client-core-owner.mjs", stub("ratchet"));
  write(
    root,
    "node_modules/prettier/bin/prettier.cjs",
    `const fs = require("node:fs");\nfs.appendFileSync(process.env.STUB_MARKER, "prettier\\n");\nif (process.env.STUB_ARGS) fs.writeFileSync(process.env.STUB_ARGS, JSON.stringify(process.argv.includes("--") ? process.argv.slice(process.argv.indexOf("--") + 1) : []));\nprocess.exit(process.env.STUB_FAIL === "prettier" ? 1 : 0);\n`,
  );
  write(root, ".gitignore", "node_modules\n");
  git(root, ["add", "-A"]);
  git(root, ["commit", "-q", "--no-verify", "-m", "scripts"]);
  assert.equal(install(root).status, 0);
  const remote = path.join(base, "remote.git");
  git(base, ["init", "-q", "--bare", remote]);
  git(root, ["remote", "add", "origin", remote]);
  git(root, ["push", "-q", "--no-verify", "origin", "main"]);
  const marker = path.join(base, "marker");
  const env = { ...baseEnv, STUB_MARKER: marker };
  const ran = () => {
    const text = fs.existsSync(marker) ? fs.readFileSync(marker, "utf8") : "";
    fs.rmSync(marker, { force: true });
    return text.split("\n").filter(Boolean);
  };
  const commit = (file, text) => {
    write(root, file, text);
    git(root, ["add", "--", file]);
    git(root, ["commit", "-q", "--no-verify", "-m", `change ${file}`]);
  };
  const push = (branch, extra = {}) =>
    git(root, ["push", "-q", "origin", branch], {
      env: { ...env, ...extra },
      allowFailure: true,
    });
  const remoteHead = (branch) =>
    git(base, ["--git-dir", remote, "rev-parse", branch]).stdout.trim();
  return { base, root, ran, commit, push, remoteHead };
}

test("pre-push runs only the checks for the languages the pushed commits touch", () => {
  const { base, root, ran, commit, push, remoteHead } = prePushRepo();
  try {
    git(root, ["checkout", "-q", "-b", "ts-only"]);
    commit("a.ts", "export const a = 1;\n");
    assert.equal(push("ts-only").status, 0);
    assert.deepEqual(ran(), ["prettier"]);

    git(root, ["checkout", "-q", "-b", "ios"]);
    commit("apps/ios/Pi/A.swift", "enum A {}\n");
    commit("b.ts", "export const b = 1;\n");
    assert.equal(push("ios").status, 0);
    assert.deepEqual(ran(), ["prettier", "ios"]);

    const unicode = "apps/ios/Pi/\u00c4.swift";
    commit(unicode, "enum B {}\n");
    assert.equal(push("ios").status, 0);
    assert.deepEqual(ran(), ["prettier", "ios"]);
    git(root, ["mv", unicode, "nonSwift.txt"]);
    git(root, ["commit", "-q", "--no-verify", "-m", "rename"]);
    assert.equal(push("ios").status, 0);
    assert.deepEqual(ran(), ["prettier", "ios"]);

    git(root, ["checkout", "-q", "-b", "rust"]);
    commit("crates/x/src/lib.rs", "//! x\n");
    assert.equal(push("rust").status, 0);
    assert.deepEqual(ran(), ["prettier", "rust"]);

    const pushed = remoteHead("rust");
    commit("crates/x/src/other.rs", "//! y\n");
    const failed = push("rust", { STUB_FAIL: "rust" });
    assert.notEqual(failed.status, 0);
    assert.deepEqual(ran(), ["prettier", "rust"]);
    assert.equal(remoteHead("rust"), pushed);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test("pre-push blocks a push that breaks Prettier or the client-core ratchet", () => {
  const { base, root, ran, commit, push, remoteHead } = prePushRepo();
  try {
    git(root, ["checkout", "-q", "-b", "desktop"]);
    commit("apps/desktop/src/x.tsx", "export const x = 1;\n");
    assert.equal(push("desktop").status, 0);
    assert.deepEqual(ran(), ["prettier", "ratchet"]);

    const pushed = remoteHead("desktop");
    commit("apps/desktop/src/y.tsx", "export const y = 1;\n");
    for (const failing of ["prettier", "ratchet"]) {
      const failed = push("desktop", { STUB_FAIL: failing });
      assert.notEqual(failed.status, 0);
      assert.equal(remoteHead("desktop"), pushed);
      ran();
    }

    git(root, ["rm", "-q", "apps/desktop/src/y.tsx"]);
    git(root, ["commit", "-q", "--no-verify", "-m", "delete y"]);
    git(root, ["reset", "-q", "--hard", pushed]);
    git(root, ["rm", "-q", "apps/desktop/src/x.tsx"]);
    git(root, ["commit", "-q", "--no-verify", "-m", "delete x"]);
    ran();
    assert.equal(push("desktop").status, 0);
    assert.ok(!ran().includes("prettier"));

    const args = path.join(base, "prettier-args");
    commit("-draft.js", "const  a=1\n");
    assert.equal(push("desktop", { STUB_ARGS: args }).status, 0);
    assert.deepEqual(JSON.parse(fs.readFileSync(args, "utf8")), ["-draft.js"]);
    ran();
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});
