import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createLifecycle } from "../extensions/lifecycle.ts";
import { nodeExec, type Exec } from "../src/exec.ts";
import { CHECK_TIMEOUT_MS, runChecks } from "../src/gates.ts";
import { readLedger, recordRun } from "../src/ledger.ts";
import { parseChange } from "../src/spec.ts";
import { readSuites, writeState } from "../src/state.ts";

const PLUGIN_ROOT = fileURLToPath(new URL("..", import.meta.url));
const REPO_ROOT = fileURLToPath(new URL("../../..", import.meta.url));

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...args], {
    cwd,
    stdio: "pipe",
  });

interface Project {
  root: string;
  counts: string;
  /** Number of times the command with this label ran. */
  ran: (label: string) => number;
  commit: (file: string, content: string) => void;
}

/** A task worktree with a change whose scenarios count their runs in files outside the repository. */
function project(
  checks: Record<string, string>,
  suites: string[] = [],
  extra: (counts: string) => Record<string, string> = () => ({}),
): Project {
  const counts = realpathSync(mkdtempSync(join(tmpdir(), "run-check-counts-")));
  const main = realpathSync(mkdtempSync(join(tmpdir(), "run-check-")));
  git(main, "init", "-q", "-b", "main");
  writeFileSync(join(main, "README.md"), "x\n");
  git(main, "add", ".");
  git(main, "commit", "-q", "-m", "i");
  const root = `${main}-wt`;
  git(main, "worktree", "add", "-q", root, "-b", "pi/task");
  mkdirSync(join(root, "openspec", "changes", "demo", "specs", "demo"), { recursive: true });
  writeFileSync(join(root, "openspec", "config.yaml"), "schema: spec-driven\n");
  writeFileSync(join(root, "openspec", "lifecycle.json"), JSON.stringify({ suites }));
  const all = { ...checks, ...extra(counts) };
  const scenarios = Object.entries(all).map(
    ([name, command]) =>
      `#### Scenario: ${name}\n\n- **WHEN** a\n- **THEN** b\n- **Verified by:** \`${command}\`\n`,
  );
  writeFileSync(
    join(root, "openspec", "changes", "demo", "specs", "demo", "spec.md"),
    `## ADDED Requirements\n\n### Requirement: R\n\nThe system SHALL.\n\n${scenarios.join("\n")}`,
  );
  git(root, "add", ".");
  git(root, "commit", "-q", "-m", "change");
  writeState(root, { stage: "build", taskName: "Demo", change: "demo" });
  return {
    root,
    counts,
    ran: (label) => {
      const file = join(counts, label);
      return existsSync(file) ? readFileSync(file, "utf8").split("\n").length - 1 : 0;
    },
    commit: (file, content) => {
      mkdirSync(join(root, file, ".."), { recursive: true });
      writeFileSync(join(root, file), content);
      git(root, "add", ".");
      git(root, "commit", "-q", "-m", `edit ${file}`);
    },
  };
}

const counted = (counts: string, label: string, tail = "") => `echo x >> ${counts}/${label}${tail}`;

async function thread(root: string, exec: Exec = nodeExec) {
  const tools = new Map<string, { execute: (...args: unknown[]) => Promise<unknown> }>();
  const pi = {
    on: (event: string, handler: (event: unknown, ctx: unknown) => unknown) => {
      if (event === "session_start") starts.push(handler);
    },
    events: { emit: () => true, on: () => {} },
    getSessionName: () => undefined,
    setSessionName: () => {},
    appendEntry: () => {},
    registerTool: (tool: { name: string; execute: (...args: unknown[]) => Promise<unknown> }) =>
      tools.set(tool.name, tool),
    registerFlag: () => {},
    getFlag: () => undefined,
    registerMcpServer: () => {},
    unregisterMcpServer: () => {},
  };
  const starts: ((event: unknown, ctx: unknown) => unknown)[] = [];
  const ctx = {
    cwd: root,
    hasUI: false,
    signal: undefined,
    sessionManager: {
      getEntries: () => [
        {
          type: "custom",
          customType: "lifecycle-role",
          data: { kind: "role", role: "implementer" },
        },
      ],
      getSessionId: () => "s",
    },
    modelRegistry: { find: () => ({ id: "gate" }), complete: async () => ({ content: [] }) },
    ui: { setStatus: () => {}, confirm: async () => true },
  };
  createLifecycle(PLUGIN_ROOT, { setupExec: exec })(pi as never);
  for (const handler of starts) await handler({}, ctx);
  return async (command: string): Promise<string> => {
    const out = (await tools
      .get("run_check")!
      .execute("call", { command }, new AbortController().signal, undefined, ctx)) as {
      content: { text: string }[];
    };
    return out.content.map((c) => c.text).join("\n");
  };
}

const scenariosOf = (root: string) =>
  parseChange(join(root, "openspec", "changes", "demo")).requirements.flatMap((r) => r.scenarios);

test("a worker's pass on clean committed code lets the gate skip the check", async () => {
  const p = project({}, [], (c) => ({ A: counted(c, "a") }));
  const runCheck = await thread(p.root);
  const command = scenariosOf(p.root)[0]!.verifiedBy!;
  await runCheck(command);
  assert.equal(p.ran("a"), 1);
  p.commit("openspec/changes/demo/notes.md", "n\n");
  const failures = await runChecks(p.root, scenariosOf(p.root), nodeExec);
  assert.deepEqual(failures, []);
  assert.equal(p.ran("a"), 1);
});

test("uncommitted code, a changed tree or another command records nothing", async () => {
  const p = project({}, ["echo suite"], (c) => ({
    Dirty: counted(c, "dirty"),
    Commits: `echo $RANDOM >> new.txt && git add new.txt && git -c user.name=t -c user.email=t@example.invalid commit -qm n && ${counted(c, "commits")}`,
  }));
  const runCheck = await thread(p.root);
  const [dirty, commits] = scenariosOf(p.root).map((s) => s.verifiedBy!);

  writeFileSync(join(p.root, "scratch.txt"), "uncommitted\n");
  const first = await runCheck(dirty!);
  assert.equal(p.ran("dirty"), 1);
  assert.match(first, /not recorded/);
  assert.deepEqual(readLedger(p.root), []);
  execFileSync("rm", [join(p.root, "scratch.txt")]);

  await runCheck(commits!);
  assert.equal(p.ran("commits"), 1);
  assert.deepEqual(readLedger(p.root), []);

  const other = await runCheck(counted(p.counts, "other"));
  assert.equal(p.ran("other"), 0);
  assert.deepEqual(readLedger(p.root), []);
  assert.ok(other.includes(dirty!) && other.includes(commits!) && other.includes("echo suite"));

  const failures = await runChecks(p.root, scenariosOf(p.root).slice(1), nodeExec);
  assert.deepEqual(failures, []);
  assert.equal(p.ran("commits"), 2);
});

test("a failing run on the same code makes the next run and the gate run the check again", async () => {
  const flag = join(tmpdir(), `run-check-flag-${process.pid}-${Date.now()}`);
  const p = project({}, [], (c) => ({ A: `${counted(c, "a")}; test ! -e ${flag}` }));
  const runCheck = await thread(p.root);
  const command = scenariosOf(p.root)[0]!.verifiedBy!;
  await runCheck(command);
  assert.equal(p.ran("a"), 1);
  const commitA = git(p.root, "rev-parse", "HEAD").toString().trim();
  p.commit("openspec/changes/demo/notes.md", "n\n");
  writeFileSync(flag, "");
  try {
    // The scenario starts from a newer recorded failure on commit B; a run_check on B would reuse A's pass.
    const tree = git(p.root, "rev-parse", "HEAD^{tree}").toString().trim();
    recordRun(p.root, { command, exitCode: 1, tree });
    await runCheck(command);
    assert.equal(p.ran("a"), 2);
    const failures = await runChecks(p.root, scenariosOf(p.root), nodeExec);
    assert.equal(p.ran("a"), 3);
    assert.equal(failures.length, 1);
    git(p.root, "checkout", "-q", "--detach", commitA);
    await runCheck(command);
    assert.equal(p.ran("a"), 4);
  } finally {
    execFileSync("rm", ["-f", flag]);
  }
});

test("a suite or check that passed on the same code is returned without a new run", async () => {
  const p = project({}, [], (c) => ({ A: counted(c, "a") }));
  const suite = counted(p.counts, "suite");
  writeFileSync(join(p.root, "openspec", "lifecycle.json"), JSON.stringify({ suites: [suite] }));
  git(p.root, "add", ".");
  git(p.root, "commit", "-q", "-m", "suite");
  const runCheck = await thread(p.root);
  await runCheck(suite);
  const again = await runCheck(suite);
  assert.equal(p.ran("suite"), 1);
  assert.match(again, /passed on this code before/);
  assert.match(again, /did not run/);

  await runChecks(p.root, scenariosOf(p.root), nodeExec);
  const check = scenariosOf(p.root)[0]!.verifiedBy!;
  const reply = await runCheck(check);
  assert.equal(p.ran("a"), 1);
  assert.match(reply, /did not run/);
});

test("a run that hits the time limit fails and names the limit", async () => {
  const p = project({}, [], (c) => ({ A: counted(c, "a") }));
  const timeouts: (number | undefined)[] = [];
  const stub: Exec = async (cmd, args, options) => {
    if (cmd !== "bash") return nodeExec(cmd, args, options);
    timeouts.push(options.timeoutMs);
    return { code: 124, stdout: "", stderr: "", killed: "timeout" };
  };
  const runCheck = await thread(p.root, stub);
  const command = scenariosOf(p.root)[0]!.verifiedBy!;
  const reply = await runCheck(command);
  assert.deepEqual(timeouts, [CHECK_TIMEOUT_MS]);
  assert.match(reply, /failed/);
  assert.match(reply, /timed out after 30 minutes/);
  assert.equal(readLedger(p.root)[0]?.exitCode, 124);
  const failures = await runChecks(p.root, scenariosOf(p.root), nodeExec);
  assert.deepEqual(failures, []);
  assert.equal(p.ran("a"), 1);
});

test("the worker prompts name run_check and pi-gui's suites are read by the plugin", () => {
  for (const name of ["implementer", "babysitter"]) {
    const prompt = readFileSync(join(PLUGIN_ROOT, "prompts", `${name}.md`), "utf8");
    assert.ok(prompt.includes("run_check"), `${name} names run_check`);
    assert.ok(prompt.includes("openspec/lifecycle.json"), `${name} names the suites file`);
  }
  assert.deepEqual(readSuites(REPO_ROOT), ["pnpm check", "pnpm test:desktop-unit", "pnpm e2e"]);
});
