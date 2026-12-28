import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  chmodSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import * as prettier from "prettier";
import { nodeExec, type Exec } from "../src/exec.ts";
import { LIFECYCLE_SECTION, setUpLifecycle } from "../src/setup.ts";

/** What `openspec init --tools none` 2.3.0 creates in an empty git repository. */
const OPENSPEC_FILES = [
  "openspec/changes/archive/.gitkeep",
  "openspec/config.yaml",
  "openspec/specs/.gitkeep",
];

interface Stand {
  missing?: boolean;
  failInit?: boolean;
  calls: string[];
}

/** Passes git through and answers `openspec` with a stand-in, because CI has no OpenSpec CLI. */
function standIn(stand: Stand): Exec {
  return async (cmd, args, options) => {
    if (cmd !== "openspec") return nodeExec(cmd, args, options);
    stand.calls.push(["openspec", ...args].join(" "));
    if (stand.missing) return { code: 127, stdout: "", stderr: "openspec: command not found" };
    if (args[0] === "--version") return { code: 0, stdout: "2.3.0\n", stderr: "" };
    if (args[0] !== "init") return { code: 1, stdout: "", stderr: "unexpected openspec call" };
    if (stand.failInit) {
      mkdirSync(join(options.cwd, "openspec", "specs"), { recursive: true });
      writeFileSync(join(options.cwd, "openspec", "config.yaml"), "schema: half");
      writeFileSync(join(options.cwd, "openspec", "specs", ".gitkeep"), "");
      return { code: 1, stdout: "", stderr: "init exploded halfway" };
    }
    for (const file of OPENSPEC_FILES) {
      mkdirSync(dirname(join(options.cwd, file)), { recursive: true });
      writeFileSync(join(options.cwd, file), file.endsWith(".yaml") ? "schema: spec-driven\n" : "");
    }
    return { code: 0, stdout: "OpenSpec initialised\n", stderr: "" };
  };
}

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", args, { cwd, encoding: "utf8", stdio: "pipe" });

function write(dir: string, path: string, content: string): void {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), content);
}

/** A git repository with one commit holding `files`. */
function repo(files: Record<string, string> = {}, links: Record<string, string> = {}): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-setup-")));
  git(dir, "init", "-q", "-b", "main");
  git(dir, "config", "user.name", "t");
  git(dir, "config", "user.email", "t@example.invalid");
  git(dir, "config", "commit.gpgsign", "false");
  write(dir, "README.md", "# Project\n");
  for (const [path, content] of Object.entries(files)) write(dir, path, content);
  for (const [path, target] of Object.entries(links)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    symlinkSync(target, join(dir, path));
  }
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "start");
  return dir;
}

const head = (dir: string) => git(dir, "rev-parse", "HEAD").trim();
const commits = (dir: string) => Number(git(dir, "rev-list", "--count", "HEAD").trim());
const status = (dir: string) => git(dir, "status", "--porcelain", "--untracked-files=all");
const committedFiles = (dir: string) =>
  git(dir, "show", "--name-only", "--format=", "HEAD").trim().split("\n").sort();
const read = (dir: string, path: string) => readFileSync(join(dir, path), "utf8");

function assertLinkedToAgents(dir: string, folder: string): void {
  const path = join(dir, folder, "CLAUDE.md");
  assert.ok(lstatSync(path).isSymbolicLink(), `${folder || "root"} CLAUDE.md is a symlink`);
  assert.equal(readlinkSync(path), "AGENTS.md");
  const tracked = git(dir, "ls-files", "-s", "--", join(folder, "CLAUDE.md"));
  assert.match(tracked, /^120000 /, `${folder || "root"} CLAUDE.md is committed as a symlink`);
}

const countOf = (text: string, part: string) => text.split(part).length - 1;

test("setup in a fresh git project commits OpenSpec, AGENTS.md and a CLAUDE.md symlink and nothing else", async () => {
  const dir = repo();
  const stand: Stand = { calls: [] };
  const before = commits(dir);
  const result = await setUpLifecycle({ dir }, standIn(stand));
  assert.equal(result.ok, true, result.report);
  assert.equal(commits(dir), before + 1);
  assert.deepEqual(committedFiles(dir), ["AGENTS.md", "CLAUDE.md", ...OPENSPEC_FILES].sort());
  assert.deepEqual(
    [...result.committed].sort(),
    ["AGENTS.md", "CLAUDE.md", ...OPENSPEC_FILES].sort(),
  );
  assert.deepEqual(stand.calls, [
    "openspec --version",
    "openspec init --tools none --no-animation .",
  ]);
  assert.ok(read(dir, "AGENTS.md").includes(LIFECYCLE_SECTION));
  assertLinkedToAgents(dir, "");
  assert.equal(status(dir), "");
});

test("unrelated modified, staged and untracked files are left exactly as they were", async () => {
  const dir = repo({ "src/app.txt": "app v1\n" });
  write(dir, "README.md", "# Project, edited\n");
  write(dir, "staged.txt", "staged\n");
  git(dir, "add", "staged.txt");
  write(dir, "notes.txt", "untracked notes\n");
  const statusBefore = status(dir);
  assert.equal(statusBefore.split("\n").filter(Boolean).length, 3);

  const result = await setUpLifecycle({ dir }, standIn({ calls: [] }));
  assert.equal(result.ok, true, result.report);
  assert.equal(status(dir), statusBefore);
  assert.equal(read(dir, "README.md"), "# Project, edited\n");
  assert.equal(read(dir, "staged.txt"), "staged\n");
  assert.equal(read(dir, "notes.txt"), "untracked notes\n");
  const files = committedFiles(dir);
  for (const unrelated of ["README.md", "staged.txt", "notes.txt"])
    assert.ok(!files.includes(unrelated), `${unrelated} is not in the setup commit`);
});

test("running the setup again changes nothing and makes no commit", async () => {
  const dir = repo({ "docs/AGENTS.md": "# Docs\n" });
  const first = await setUpLifecycle({ dir }, standIn({ calls: [] }));
  assert.equal(first.ok, true, first.report);
  const sha = head(dir);
  const agents = read(dir, "AGENTS.md");
  const mtime = lstatSync(join(dir, "AGENTS.md")).mtimeMs;
  const stand: Stand = { calls: [] };

  const second = await setUpLifecycle({ dir }, standIn(stand));
  assert.equal(second.ok, true, second.report);
  assert.deepEqual(second.committed, []);
  assert.match(second.report, /nothing to do/i);
  assert.equal(head(dir), sha);
  assert.equal(status(dir), "");
  assert.equal(read(dir, "AGENTS.md"), agents);
  assert.equal(lstatSync(join(dir, "AGENTS.md")).mtimeMs, mtime);
  assert.deepEqual(stand.calls, []);
});

test("a project with OpenSpec gets only the missing instruction files", async () => {
  const config = "schema: spec-driven\ncontext: our own\n";
  const dir = repo({ "openspec/config.yaml": config, "AGENTS.md": "# Rules\n\nBe kind.\n" });
  const stand: Stand = { calls: [] };
  const result = await setUpLifecycle({ dir }, standIn(stand));
  assert.equal(result.ok, true, result.report);
  assert.deepEqual(stand.calls, []);
  assert.equal(read(dir, "openspec/config.yaml"), config);
  assert.deepEqual(committedFiles(dir), ["AGENTS.md", "CLAUDE.md"]);
  assert.ok(read(dir, "AGENTS.md").includes(LIFECYCLE_SECTION));
  assertLinkedToAgents(dir, "");
});

test("uncommitted changes to files the setup would touch stop it before anything changes", async () => {
  const cases: [string, (dir: string) => void, string][] = [
    ["modified AGENTS.md", (dir) => write(dir, "AGENTS.md", "# Rules, edited\n"), "AGENTS.md"],
    ["untracked CLAUDE.md", (dir) => write(dir, "pkg/CLAUDE.md", "# Pkg\n"), "pkg/CLAUDE.md"],
    [
      "untracked OpenSpec file",
      (dir) => write(dir, "openspec/notes.md", "x\n"),
      "openspec/notes.md",
    ],
  ];
  for (const [name, dirty, file] of cases) {
    const dir = repo({ "AGENTS.md": "# Rules\n" });
    dirty(dir);
    const sha = head(dir);
    const statusBefore = status(dir);
    const stand: Stand = { calls: [] };
    const result = await setUpLifecycle({ dir }, standIn(stand));
    assert.equal(result.ok, false, name);
    assert.ok(result.report.includes(file), `${name}: the report names ${file}`);
    assert.equal(head(dir), sha, name);
    assert.equal(status(dir), statusBefore, name);
    assert.deepEqual(stand.calls, [], name);
    assert.ok(!existsSync(join(dir, "CLAUDE.md")), name);
  }
});

test("a missing or failing openspec command stops the setup with nothing left behind", async () => {
  const missing = repo();
  const sha = head(missing);
  const r1 = await setUpLifecycle({ dir: missing }, standIn({ missing: true, calls: [] }));
  assert.equal(r1.ok, false);
  assert.match(r1.report, /npm install -g @fission-ai\/openspec/);
  assert.equal(head(missing), sha);
  assert.equal(status(missing), "");
  assert.ok(!existsSync(join(missing, "openspec")));
  assert.ok(!existsSync(join(missing, "AGENTS.md")));

  const failing = repo();
  const sha2 = head(failing);
  const r2 = await setUpLifecycle({ dir: failing }, standIn({ failInit: true, calls: [] }));
  assert.equal(r2.ok, false);
  assert.match(r2.report, /init exploded halfway/);
  assert.equal(head(failing), sha2);
  assert.equal(status(failing), "");
  assert.ok(!existsSync(join(failing, "openspec")));
  assert.ok(!existsSync(join(failing, "AGENTS.md")));

  // An older OpenSpec layout: the folder exists, but without config.yaml.
  const legacy = repo({ "openspec/project.md": "# Project context\n" });
  const sha3 = head(legacy);
  const r3 = await setUpLifecycle({ dir: legacy }, standIn({ failInit: true, calls: [] }));
  assert.equal(r3.ok, false);
  assert.match(r3.report, /init exploded halfway/);
  assert.equal(head(legacy), sha3);
  assert.equal(status(legacy), "");
  assert.deepEqual(readdirSync(join(legacy, "openspec")), ["project.md"]);
  assert.equal(read(legacy, "openspec/project.md"), "# Project context\n");
  assert.ok(!existsSync(join(legacy, "AGENTS.md")));
});

test("an existing AGENTS.md keeps its content and gains the lifecycle section once", async () => {
  const original = "# Project rules\n\nUse tabs.\n\n## Build\n\n- Run make.\n- Then test.\n";
  const dir = repo({ "AGENTS.md": original });
  const result = await setUpLifecycle({ dir }, standIn({ calls: [] }));
  assert.equal(result.ok, true, result.report);
  const agents = read(dir, "AGENTS.md");
  assert.ok(agents.startsWith(original), "the original content comes first, unchanged");
  assert.equal(countOf(agents, LIFECYCLE_SECTION), 1);
  assert.equal(countOf(agents, "<!-- lifecycle:start -->"), 1);
  assert.ok(agents.indexOf(LIFECYCLE_SECTION) >= original.length);
  assert.match(LIFECYCLE_SECTION, /openspec\/changes\//);
  assert.match(LIFECYCLE_SECTION, /approved/);
  assert.match(LIFECYCLE_SECTION, /openspec\/specs\//);
});

test("an outdated lifecycle section is replaced between its markers", async () => {
  const before = "# Project\n\nBefore the section.\n\n";
  const after = "\n\n## Later\n\nAfter the section.\n";
  const old = "<!-- lifecycle:start -->\n\n## OpenSpec\n\n- An older rule.\n<!-- lifecycle:end -->";
  const dir = repo({ "AGENTS.md": `${before}${old}${after}` });
  const result = await setUpLifecycle({ dir }, standIn({ calls: [] }));
  assert.equal(result.ok, true, result.report);
  assert.equal(read(dir, "AGENTS.md"), `${before}${LIFECYCLE_SECTION}${after}`);
});

test("a folder with AGENTS.md and no CLAUDE.md gets a CLAUDE.md symlink", async () => {
  const dir = repo({ "AGENTS.md": "# Root\n", "packages/web/AGENTS.md": "# Web\n" });
  const result = await setUpLifecycle({ dir }, standIn({ calls: [] }));
  assert.equal(result.ok, true, result.report);
  assertLinkedToAgents(dir, "");
  assertLinkedToAgents(dir, "packages/web");
  assert.ok(committedFiles(dir).includes("packages/web/CLAUDE.md"));
  assert.equal(read(dir, "packages/web/AGENTS.md"), "# Web\n");
});

test("a regular CLAUDE.md has its missing paragraphs moved into AGENTS.md and becomes a symlink", async () => {
  const agents = "# Rules\n\nShared rule.\n\nOnly in AGENTS.\n";
  const claude = "# Rules\n\nClaude first.\n\nShared rule.\n\nClaude second\nover two lines.\n";
  const dir = repo({ "pkg/AGENTS.md": agents, "pkg/CLAUDE.md": claude });
  const result = await setUpLifecycle({ dir }, standIn({ calls: [] }));
  assert.equal(result.ok, true, result.report);
  const merged = read(dir, "pkg/AGENTS.md");
  assert.equal(merged, `${agents}\nClaude first.\n\nClaude second\nover two lines.\n`);
  assert.equal(countOf(merged, "Shared rule."), 1);
  assert.equal(countOf(merged, "# Rules"), 1);
  assertLinkedToAgents(dir, "pkg");
});

test("a CLAUDE.md without an AGENTS.md becomes AGENTS.md and is replaced by a symlink", async () => {
  const rootClaude = "# Claude\n\nUse tabs.\n";
  const nestedClaude = "# Nested\n\nNested rule.\n";
  const dir = repo({ "CLAUDE.md": rootClaude, "lib/CLAUDE.md": nestedClaude });
  const result = await setUpLifecycle({ dir }, standIn({ calls: [] }));
  assert.equal(result.ok, true, result.report);
  assert.equal(read(dir, "lib/AGENTS.md"), nestedClaude);
  const root = read(dir, "AGENTS.md");
  assert.ok(root.startsWith(rootClaude), "the root AGENTS.md starts with the former CLAUDE.md");
  assert.equal(countOf(root, LIFECYCLE_SECTION), 1);
  assertLinkedToAgents(dir, "");
  assertLinkedToAgents(dir, "lib");
});

test("existing CLAUDE.md symlinks are left alone and a foreign one is reported", async () => {
  const dir = repo(
    { "AGENTS.md": "# Root\n", "a/AGENTS.md": "# A\n", "b/AGENTS.md": "# B\n" },
    { "a/CLAUDE.md": "AGENTS.md", "b/CLAUDE.md": "../README.md" },
  );
  const result = await setUpLifecycle({ dir }, standIn({ calls: [] }));
  assert.equal(result.ok, true, result.report);
  assert.equal(readlinkSync(join(dir, "a", "CLAUDE.md")), "AGENTS.md");
  assert.equal(readlinkSync(join(dir, "b", "CLAUDE.md")), "../README.md");
  assert.ok(result.report.includes("b/CLAUDE.md"), "the foreign symlink is reported");
  assert.ok(!result.report.includes("a/CLAUDE.md"), "the correct symlink is not reported");
  const files = committedFiles(dir);
  assert.ok(!files.includes("a/CLAUDE.md") && !files.includes("b/CLAUDE.md"));
  assert.equal(read(dir, "b/AGENTS.md"), "# B\n");
});

test("an AGENTS.md symlink to the CLAUDE.md next to it is turned around without losing text", async () => {
  const claude = "# Rules\n\nUse tabs.\n";
  const dir = repo({ "CLAUDE.md": claude }, { "AGENTS.md": "CLAUDE.md" });
  const result = await setUpLifecycle({ dir }, standIn({ calls: [] }));
  assert.equal(result.ok, true, result.report);
  assert.ok(!lstatSync(join(dir, "AGENTS.md")).isSymbolicLink(), "AGENTS.md is a regular file");
  const agents = read(dir, "AGENTS.md");
  assert.ok(agents.startsWith(claude), "the former CLAUDE.md text is in AGENTS.md");
  assert.equal(countOf(agents, LIFECYCLE_SECTION), 1);
  assertLinkedToAgents(dir, "");
  assert.match(git(dir, "ls-files", "-s", "--", "AGENTS.md"), /^100644 /);
  const committed = git(dir, "show", "HEAD:AGENTS.md");
  assert.ok(committed.startsWith(claude) && committed.includes(LIFECYCLE_SECTION));
  assert.equal(status(dir), "");
});

test("an AGENTS.md symlink to any other file stops the setup before anything changes", async () => {
  const outside = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-shared-")));
  writeFileSync(join(outside, "shared.md"), "# Shared rules\n");
  const cases: [string, Record<string, string>, Record<string, string>, string][] = [
    ["outside the repository", {}, { "AGENTS.md": join(outside, "shared.md") }, "AGENTS.md"],
    [
      "another file in the repository",
      { "docs/AGENTS.md": "# Docs\n" },
      { "pkg/AGENTS.md": "../docs/AGENTS.md" },
      "pkg/AGENTS.md",
    ],
  ];
  for (const [name, files, links, file] of cases) {
    const dir = repo(files, links);
    const sha = head(dir);
    const stand: Stand = { calls: [] };
    const result = await setUpLifecycle({ dir }, standIn(stand));
    assert.equal(result.ok, false, name);
    assert.ok(result.report.includes(file), `${name}: the report names ${file}`);
    assert.equal(head(dir), sha, name);
    assert.equal(status(dir), "", name);
    assert.deepEqual(stand.calls, [], name);
    assert.ok(!existsSync(join(dir, "openspec")), name);
  }
  assert.equal(readFileSync(join(outside, "shared.md"), "utf8"), "# Shared rules\n");
});

test("ignored instruction files are never read, replaced or committed", async () => {
  const dir = repo({ ".gitignore": "CLAUDE.md\n" });
  write(dir, "CLAUDE.md", "private notes\n");
  const result = await setUpLifecycle({ dir }, standIn({ calls: [] }));
  assert.equal(result.ok, true, result.report);
  assert.ok(
    !lstatSync(join(dir, "CLAUDE.md")).isSymbolicLink(),
    "the ignored CLAUDE.md stays a file",
  );
  assert.equal(read(dir, "CLAUDE.md"), "private notes\n");
  assert.ok(!read(dir, "AGENTS.md").includes("private notes"));
  assert.deepEqual(committedFiles(dir), ["AGENTS.md", ...OPENSPEC_FILES].sort());
  assert.match(result.report, /CLAUDE\.md is ignored by git/);
  assert.equal(git(dir, "diff", "--cached", "--name-only"), "");
  assert.equal(status(dir), "");

  const ignoredAgents = repo({ ".gitignore": "AGENTS.md\n" });
  write(ignoredAgents, "AGENTS.md", "private agents\n");
  const sha = head(ignoredAgents);
  const stand: Stand = { calls: [] };
  const stopped = await setUpLifecycle({ dir: ignoredAgents }, standIn(stand));
  assert.equal(stopped.ok, false);
  assert.match(stopped.report, /AGENTS\.md is ignored by git/);
  assert.equal(head(ignoredAgents), sha);
  assert.equal(read(ignoredAgents, "AGENTS.md"), "private agents\n");
  assert.deepEqual(stand.calls, []);
  assert.ok(!existsSync(join(ignoredAgents, "openspec")));
  assert.ok(!existsSync(join(ignoredAgents, "CLAUDE.md")));
});

test("instruction files in folders with non-ASCII names are matched by their real paths", async () => {
  const dir = repo({ ".gitignore": "CLAUDE.md\n", "docs-\u00fc/AGENTS.md": "# Docs\n" });
  write(dir, "docs-\u00fc/CLAUDE.md", "private notes\n");
  const result = await setUpLifecycle({ dir }, standIn({ calls: [] }));
  assert.equal(result.ok, true, result.report);
  assert.ok(!lstatSync(join(dir, "docs-\u00fc", "CLAUDE.md")).isSymbolicLink());
  assert.equal(read(dir, "docs-\u00fc/CLAUDE.md"), "private notes\n");
  assert.equal(read(dir, "docs-\u00fc/AGENTS.md"), "# Docs\n");
  assert.ok(result.report.includes("docs-\u00fc/CLAUDE.md is ignored by git"), result.report);
  assert.ok(
    result.committed.every((file) => !file.startsWith('"')),
    "committed paths are unquoted",
  );
  assert.equal(git(dir, "diff", "--cached", "--name-only"), "");
  assert.equal(status(dir), "");

  const dirty = repo({ "pkg-\u00e9/AGENTS.md": "# Pkg\n" });
  write(dirty, "pkg-\u00e9/AGENTS.md", "# Pkg, edited\n");
  const stopped = await setUpLifecycle({ dir: dirty }, standIn({ calls: [] }));
  assert.equal(stopped.ok, false);
  assert.ok(stopped.report.includes("pkg-\u00e9/AGENTS.md"), stopped.report);
});

test("the generated AGENTS.md passes prettier check, new and appended", async () => {
  const clean = "# Rules\n\nSome text.\n\n- a\n- b\n";
  assert.equal(await prettier.check(clean, { parser: "markdown" }), true);
  for (const files of [{}, { "AGENTS.md": clean }]) {
    const dir = repo(files);
    const result = await setUpLifecycle({ dir }, standIn({ calls: [] }));
    assert.equal(result.ok, true, result.report);
    const text = git(dir, "show", "HEAD:AGENTS.md");
    assert.equal(await prettier.check(text, { parser: "markdown" }), true, text);
  }
});

test("a commit rejected by a hook undoes the setup so a retry works", async () => {
  const dir = repo({
    "AGENTS.md": "# Rules\n\nOwn text.\n",
    "CLAUDE.md": "# Claude\n\nOther text.\n",
    "openspec/specs/a/spec.md": "keep\n",
  });
  write(dir, "unrelated.txt", "x\n");
  git(dir, "add", "unrelated.txt");
  const hook = join(dir, ".git", "hooks", "pre-commit");
  writeFileSync(hook, '#!/bin/sh\necho "hook says no" >&2\nexit 1\n');
  chmodSync(hook, 0o755);
  const paths = ["AGENTS.md", "CLAUDE.md", "openspec/specs/a/spec.md"];
  const before = { head: head(dir), status: status(dir), texts: paths.map((p) => read(dir, p)) };
  const result = await setUpLifecycle({ dir }, standIn({ calls: [] }));
  assert.equal(result.ok, false);
  assert.equal(result.rolledBack, true);
  assert.match(result.report, /hook says no/);
  assert.equal(head(dir), before.head);
  assert.equal(status(dir), before.status);
  assert.deepEqual(
    paths.map((p) => read(dir, p)),
    before.texts,
  );
  assert.ok(lstatSync(join(dir, "CLAUDE.md")).isFile());
  assert.equal(existsSync(join(dir, "openspec", "config.yaml")), false);
  rmSync(hook);
  const retry = await setUpLifecycle({ dir }, standIn({ calls: [] }));
  assert.equal(retry.ok, true, retry.report);
  assert.notEqual(head(dir), before.head);
});

function failingHook(dir: string, extra = ""): void {
  const hook = join(dir, ".git", "hooks", "pre-commit");
  writeFileSync(hook, `#!/bin/sh\n${extra}echo "hook says no" >&2\nexit 1\n`);
  chmodSync(hook, 0o755);
}

test("the undo leaves files the setup did not write", async () => {
  const dir = repo({ "openspec/old.md": "old\n" });
  git(dir, "update-index", "--assume-unchanged", "openspec/old.md");
  write(dir, "openspec/old.md", "LOCAL EDIT\n");
  failingHook(dir, "echo local > openspec/local-notes.md\n");
  const result = await setUpLifecycle({ dir }, standIn({ calls: [] }));
  assert.equal(result.ok, false);
  assert.equal(read(dir, "openspec/old.md"), "LOCAL EDIT\n");
  assert.ok(existsSync(join(dir, "openspec", "local-notes.md")));
  for (const path of ["AGENTS.md", "CLAUDE.md", "openspec/config.yaml"])
    assert.equal(existsSync(join(dir, path)), false, path);
});

test("an exception during setup is undone and returned as a failure", async () => {
  const dir = repo({ "AGENTS.md/keep.txt": "x\n" });
  const before = { head: head(dir), status: status(dir) };
  const result = await setUpLifecycle({ dir }, standIn({ calls: [] }));
  assert.equal(result.ok, false);
  assert.equal(result.rolledBack, false);
  assert.match(result.report, /EISDIR/);
  assert.equal(existsSync(join(dir, "openspec", "config.yaml")), false);
  assert.equal(head(dir), before.head);
  assert.equal(status(dir), before.status);
});

test("a failed undo says the setup files are still staged", async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-setup-")));
  git(dir, "init", "-q", "-b", "main");
  git(dir, "config", "user.name", "t");
  git(dir, "config", "user.email", "t@example.invalid");
  git(dir, "config", "commit.gpgsign", "false");
  failingHook(dir);
  const result = await setUpLifecycle({ dir }, standIn({ calls: [] }));
  assert.equal(result.ok, false);
  assert.equal(result.rolledBack, false);
  assert.match(result.report, /could not be fully undone/);
  assert.match(result.report, /AGENTS\.md/);
  assert.match(git(dir, "diff", "--cached", "--name-only"), /AGENTS\.md/);
});

test("a user file saved into openspec during setup survives the undo", async () => {
  const dir = repo();
  failingHook(dir);
  const base = standIn({ calls: [] });
  const exec: Exec = async (cmd, args, options) => {
    if (cmd === "git" && args[0] === "add") write(dir, "openspec/local-notes.md", "user\n");
    return base(cmd, args, options);
  };
  const result = await setUpLifecycle({ dir }, exec);
  assert.equal(result.ok, false);
  assert.equal(result.rolledBack, true);
  assert.equal(read(dir, "openspec/local-notes.md"), "user\n");
  assert.equal(git(dir, "ls-files", "--stage", "openspec/local-notes.md"), "");
  for (const path of ["AGENTS.md", "CLAUDE.md", "openspec/config.yaml"])
    assert.equal(existsSync(join(dir, path)), false, path);
});

test("a git add that fails is reported, not claimed as undone", async () => {
  const dir = repo();
  const before = head(dir);
  const lock = join(dir, ".git", "index.lock");
  const base = standIn({ calls: [] });
  const exec: Exec = async (cmd, args, options) => {
    if (cmd === "git" && args[0] === "add") writeFileSync(lock, "");
    return base(cmd, args, options);
  };
  try {
    const result = await setUpLifecycle({ dir }, exec);
    assert.equal(result.ok, false);
    assert.equal(result.rolledBack, false);
    assert.match(result.report, /could not be fully undone/);
    assert.match(result.report, /AGENTS\.md/);
    assert.match(result.report, /index\.lock/);
    assert.equal(head(dir), before);
  } finally {
    rmSync(lock, { force: true });
  }
});

test("the lifecycle section binds only Lifecycle tasks", () => {
  assert.ok(
    LIFECYCLE_SECTION.split("\n").includes(
      "- These rules hold only in a pi-gui Lifecycle task. A Freeform thread changes code directly.",
    ),
  );
  for (const phrase of ["`openspec/changes/`", "approved", "`openspec/specs/`"]) {
    assert.ok(LIFECYCLE_SECTION.includes(phrase), `the section lacks ${phrase}`);
  }
  assert.ok(!LIFECYCLE_SECTION.includes("inside or outside the task lifecycle"));
});
