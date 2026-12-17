import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setDockWarning } from "../src/dock.ts";
import { readLedger } from "../src/ledger.ts";
import { readState } from "../src/state.ts";
import { harness, PASS } from "./support/harness.ts";

const SPEC = `## ADDED Requirements

### Requirement: Greeting

The system SHALL greet.

#### Scenario: Known user

- **WHEN** Ann opens the app
- **THEN** it says hello
- **Verified by:** \`true\`
`;

const FILES = {
  "openspec/changes/x/proposal.md": "## Why\n\nGreeting.\n\n## What Changes\n\n- Greets.\n",
  "openspec/changes/x/design.md": "## Review bar\n\nLogic only.\n",
  "openspec/changes/x/specs/a/spec.md": SPEC,
};

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...args], {
    cwd,
    encoding: "utf8",
    stdio: "pipe",
  }).trim();

function commitAll(root: string, message = "work") {
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", message);
}

function pushBranch(h: { root: string; main: string }) {
  const remote = `${h.main}-origin`;
  git(h.main, "init", "-q", "--bare", remote);
  git(h.main, "remote", "add", "origin", remote);
  git(h.main, "push", "-q", "origin", "main");
  git(h.root, "push", "-q", "-u", "origin", "pi/kind");
}

test("gate tries are counted in the stage and reset when the stage changes", async () => {
  const started = Date.now();
  const h = harness({ files: FILES, gate: () => PASS, confirm: () => true, role: "none" });
  await h.input("Please add a greeting");
  const fresh = readState(h.root)!;
  assert.equal(fresh.stage, "discuss");
  assert.ok(fresh.stageEnteredAt !== undefined && Math.abs(fresh.stageEnteredAt - started) < 5000);

  await h.call("set_stage", { stage: "design", task_name: "Greet", understanding: "Greets." });
  commitAll(h.root);
  const toBuild = await h.call("set_stage", { stage: "build", change: "x" });
  assert.equal(readState(h.root)!.stage, "build", toBuild);
  assert.equal(readState(h.root)!.gateTries, undefined);
  assert.ok(readState(h.root)!.stageEnteredAt! >= started);

  const first = await h.call("set_stage", { stage: "pr" });
  assert.match(first, /Stage stays build/);
  const second = await h.call("set_stage", { stage: "pr" });
  assert.match(second, /Stage stays build/);
  const enteredBuild = readState(h.root)!.stageEnteredAt;
  assert.equal(readState(h.root)!.gateTries?.length, 2);

  await h.call("check_gate", { stage: "pr" });
  assert.equal(readState(h.root)!.gateTries?.length, 2);
  assert.equal(readState(h.root)!.stageEnteredAt, enteredBuild);

  h.write("src/b.ts", "export const b = 2;\n");
  commitAll(h.root, "more");
  pushBranch(h);
  const before = Date.now();
  const passed = await h.call("set_stage", { stage: "pr" });
  assert.match(passed, /Stage is now pr/);
  const state = readState(h.root)!;
  assert.equal(state.stage, "pr");
  assert.equal(state.gateTries, undefined);
  assert.ok(state.stageEnteredAt! >= before);
  const runs = readLedger(h.root);
  const recorded = runs.filter((run) => run.at !== undefined && run.at >= before);
  assert.ok(recorded.length > 0);
  for (const run of runs) assert.ok(run.at !== undefined);
});

const OLD = "2020-01-01T00:00:00Z";

function commitAt(root: string, date: string, message: string) {
  execFileSync(
    "git",
    ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", message],
    {
      cwd: root,
      stdio: "pipe",
      env: { ...process.env, GIT_COMMITTER_DATE: date, GIT_AUTHOR_DATE: date },
    },
  );
}

const until = async (ok: () => boolean) => {
  const end = Date.now() + 5000;
  while (!ok()) {
    if (Date.now() > end) throw new Error("timed out waiting");
    await new Promise((r) => setTimeout(r, 20));
  }
};

const buildTask = (command: string) =>
  harness({
    state: { stage: "build", taskName: "Greet", change: "x" },
    files: {
      ...FILES,
      "openspec/changes/x/specs/a/spec.md": SPEC.replace("`true`", `\`${command}\``),
    },
    gate: () => PASS,
  });

test("the status line refreshes each minute and after a gate, and stops at shutdown", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const h = buildTask("true");
  git(h.root, "add", "-A");
  commitAt(h.root, OLD, "old work");
  await h.beforeAgentStart();
  await until(() => h.statuses.some((s) => s?.includes("Last commit")));
  assert.ok(h.statuses[0]!.startsWith("Stage: Build"), h.statuses[0]);
  assert.ok(h.statuses.at(-1)!.includes("Scenarios not known yet"), h.statuses.at(-1));
  assert.ok(!h.statuses.at(-1)!.includes("Last commit 0m ago"), h.statuses.at(-1));

  h.write("src/new.ts", "export const n = 1;\n");
  git(h.root, "add", "-A");
  commitAt(h.root, new Date().toISOString(), "new work");
  t.mock.timers.tick(60000);
  await until(() => h.statuses.at(-1)!.includes("Last commit 0m ago"));

  await h.call("check_gate", { stage: "pr" });
  await until(() => !h.statuses.at(-1)!.includes("Scenarios not known yet"));

  setDockWarning("s", "WARNING: extra usage");
  const reply = await h.call("set_stage", { stage: "pr" });
  assert.match(reply, /Stage stays build/);
  await until(() => h.statuses.at(-1)!.includes("Gate tries 1"));
  assert.ok(
    h.statuses.at(-1)!.startsWith("WARNING: extra usage | Stage: Build"),
    h.statuses.at(-1),
  );
  setDockWarning("s", undefined);

  const run = await h.beforeAgentStart();
  assert.ok(!(run.systemPrompt ?? "").includes("Gate tries"));
  assert.ok(!h.taskState().includes("Gate tries"));
  for (const entry of h.taskStates) assert.ok(!entry.content.includes("Gate tries"));

  await h.shutdown();
  await new Promise((r) => setTimeout(r, 100));
  const count = h.statuses.length;
  h.write("src/later.ts", "export const l = 1;\n");
  git(h.root, "add", "-A");
  commitAt(h.root, new Date().toISOString(), "later work");
  t.mock.timers.tick(60000);
  t.mock.timers.tick(60000);
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(h.statuses.length, count);
});

test("showing progress runs no check, calls no model and sends no message", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const marker = join(mkdtempSync(join(tmpdir(), "progress-marker-")), "ran");
  const h = buildTask(`touch ${JSON.stringify(marker)}; false`);
  git(h.root, "add", "-A");
  commitAt(h.root, OLD, "work");
  await h.beforeAgentStart();
  await until(() => h.statuses.some((s) => s?.includes("Last commit")));
  const sent = h.messages.length;
  for (let i = 0; i < 5; i += 1) {
    const before = h.statuses.length;
    t.mock.timers.tick(60000);
    await until(() => h.statuses.length > before);
  }
  assert.equal(existsSync(marker), false);
  assert.equal(h.prompts.length, 0);
  assert.equal(h.messages.length, sent);
  await h.shutdown();
});
