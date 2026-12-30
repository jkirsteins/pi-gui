import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { nodeExec } from "../src/exec.ts";
import { recordRun } from "../src/ledger.ts";
import {
  formatDuration,
  loopText,
  progressLine,
  progressShort,
  readProgressFacts,
  type ProgressFacts,
} from "../src/progress.ts";
import type { TaskState } from "../src/state.ts";
import { splitChecks } from "./support/scenario-checks.ts";

const MIN = 60000;
const NOW = 1_800_000_000_000;

function git(cwd: string, env: Record<string, string>, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...args], {
    cwd,
    encoding: "utf8",
    stdio: "pipe",
    env: { ...process.env, ...env },
  }).trim();
}

function repo(scenarios: string[]) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-progress-")));
  git(root, {}, "init", "-q", "-b", "main");
  const body = scenarios
    .map((name) => `#### Scenario: ${name}\n- **Verified by:** \`check-${name}\`\n`)
    .join("\n");
  const spec = `## ADDED Requirements\n\n### Requirement: R\n\n${body}`;
  const write = (rel: string, text: string) => {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  };
  const split = splitChecks({ x: spec });
  write("openspec/changes/c/specs/x/spec.md", split.specs.x!);
  write("openspec/changes/c/tasks.md", split.tasks);
  let n = 0;
  const commit = (rel: string, secondsAgo = 0) => {
    n += 1;
    write(rel, `${n}\n`);
    const date = `${NOW / 1000 - secondsAgo} +0000`;
    git(root, { GIT_COMMITTER_DATE: date, GIT_AUTHOR_DATE: date }, "add", ".");
    git(root, { GIT_COMMITTER_DATE: date, GIT_AUTHOR_DATE: date }, "commit", "-q", "-m", `c${n}`);
    return git(root, {}, "rev-parse", "HEAD^{tree}");
  };
  const state = (extra: Partial<TaskState> = {}): TaskState => ({
    stage: "build",
    taskName: "t",
    change: "c",
    ...extra,
  });
  return { root, commit, write, state };
}

const line = async (root: string, state: TaskState) =>
  progressLine(state, await readProgressFacts(root, state, nodeExec), NOW);

test("the progress line shows time in stage, scenarios, last commit, gate tries and quiet time", async () => {
  const r = repo(["A", "B", "C", "D"]);
  const tree = r.commit("src/a.ts", 40 * 60);
  recordRun(r.root, { command: "check-A", exitCode: 0, tree, at: NOW - 20 * MIN });
  recordRun(r.root, { command: "check-B", exitCode: 0, tree, at: NOW - 12 * MIN });
  recordRun(r.root, { command: "check-C", exitCode: 1, tree, at: NOW - 15 * MIN });
  const state = r.state({
    stageEnteredAt: NOW - (2 * 60 + 5) * MIN,
    gateTries: [NOW - 50 * MIN, NOW - 30 * MIN],
  });
  assert.equal(
    await line(r.root, state),
    "Stage: Build 2h 05m | Scenarios 2/4 pass, 1 not checked (12m ago) | Last commit 40m ago | Gate tries 2 | Quiet 12m",
  );
  const design = await line(r.root, { ...state, stage: "design" });
  assert.ok(design.startsWith("Stage: Design 2h 05m"));
  assert.ok(!design.split(" | ").some((part) => part.startsWith("Scenarios")));
  assert.equal(formatDuration(59000), "0m");
  assert.equal(formatDuration(61 * MIN), "1h 01m");
  assert.equal(formatDuration(26 * 60 * MIN), "1d 2h");
});

test("a task without recorded times shows what is known", async () => {
  const r = repo(["A", "B"]);
  const tree = r.commit("src/a.ts", 10 * 60);
  recordRun(r.root, { command: "check-A", exitCode: 0, tree });
  const text = await line(r.root, r.state());
  assert.ok(text.startsWith("Stage: Build | "), text);
  const parts = text.split(" | ");
  assert.equal(parts[1], "Scenarios 1/2 pass, 1 not checked (age not known)");
  assert.ok(parts.includes("Gate tries 0"));
  assert.ok(parts.includes("Last commit 10m ago"));
  assert.equal(parts.at(-1), "Quiet 10m");
});

test("runs on other code do not count", async () => {
  const r = repo(["A", "B"]);
  const t1 = r.commit("src/a.ts");
  const t2 = r.commit("src/a.ts");
  recordRun(r.root, { command: "check-A", exitCode: 0, tree: t1, at: NOW });
  recordRun(r.root, { command: "check-B", exitCode: 0, tree: t1, at: NOW });
  const state = r.state();
  assert.ok((await line(r.root, state)).includes(" | Scenarios not known yet | "));
  recordRun(r.root, { command: "check-A", exitCode: 1, tree: t2, at: NOW - 60000 });
  const t3 = r.commit("openspec/notes.md");
  recordRun(r.root, { command: "check-A", exitCode: 0, tree: t3, at: NOW });
  r.commit("openspec/more.md");
  r.write("src/a.ts", "uncommitted\n");
  const text = await line(r.root, state);
  assert.ok(text.split(" | ")[1]!.startsWith("Scenarios 1/2 pass"), text);
});

test("a check that failed on three code versions is named, one that passed since is not", async () => {
  const r = repo(["A", "B", "C"]);
  const t = [1, 2, 3, 4, 5].map(() => r.commit("src/a.ts"));
  const run = (c: string, exitCode: number, i: number) =>
    recordRun(r.root, { command: `check-${c}`, exitCode, tree: t[i]!, at: NOW });
  for (const i of [0, 1, 2]) run("A", 1, i);
  run("B", 1, 0);
  run("B", 1, 1);
  run("B", 0, 2);
  run("B", 1, 3);
  run("B", 1, 4);
  run("C", 1, 0);
  run("C", 1, 1);
  const state = r.state();
  assert.ok((await line(r.root, state)).endsWith(" | Failed on 3 code versions, no pass since: A"));
  run("A", 0, 3);
  const after = await line(r.root, state);
  assert.ok(!after.split(" | ").some((part) => part.startsWith("Failed on")), after);
});

test("the short forms and the loop text agree with the full line", () => {
  const facts: ProgressFacts = {
    stageEnteredAt: NOW - (2 * 60 + 5) * MIN,
    gateTries: [NOW - 50 * MIN, NOW - 30 * MIN],
    lastCommitAt: NOW - 40 * MIN,
    scenarios: { passing: 2, total: 4, unchecked: 1, newestAt: NOW - 12 * MIN, known: true },
    repeatFailures: [],
    newestRunAt: NOW - 12 * MIN,
  };
  const state: TaskState = { stage: "build", taskName: "t", change: "c" };
  assert.equal(
    progressLine(state, facts, NOW),
    "Stage: Build 2h 05m | Scenarios 2/4 pass, 1 not checked (12m ago) | Last commit 40m ago | Gate tries 2 | Quiet 12m",
  );
  assert.equal(
    progressShort(state, facts, NOW, false),
    "2h 05m - 2/4 pass - commit 40m ago - quiet 12m",
  );
  assert.equal(
    progressShort(state, facts, NOW, true),
    "Build 2h 05m - 2/4 pass - commit 40m ago - quiet 12m",
  );
  assert.equal(loopText(facts), undefined);

  const unknown = { ...facts, scenarios: { ...facts.scenarios!, known: false } };
  assert.equal(
    progressShort(state, unknown, NOW, true),
    "Build 2h 05m - not checked yet - commit 40m ago - quiet 12m",
  );
  assert.equal(
    progressShort(state, unknown, NOW, false),
    "2h 05m - not checked yet - commit 40m ago - quiet 12m",
  );

  const design: ProgressFacts = {
    stageEnteredAt: NOW - 3 * MIN,
    gateTries: [],
    lastCommitAt: NOW - 40 * MIN,
    repeatFailures: [],
  };
  assert.equal(
    progressShort({ ...state, stage: "design" }, design, NOW, true),
    "Design 3m - commit 40m ago - quiet 3m",
  );

  const noEntered = { ...facts, stageEnteredAt: undefined };
  delete noEntered.stageEnteredAt;
  assert.ok(progressShort(state, noEntered, NOW, true).startsWith("Build - "));
  assert.ok(progressShort(state, noEntered, NOW, false).startsWith("2/4 pass - "));

  const loop: ProgressFacts = {
    ...facts,
    repeatFailures: [
      { name: "One", trees: 3 },
      { name: "Two", trees: 3 },
    ],
  };
  const last = progressLine(state, loop, NOW).split(" | ").at(-1);
  assert.equal(loopText(loop), last);
  assert.ok(last!.startsWith("Failed on 3 code versions, no pass since: "));
  assert.ok(last!.endsWith(" (+1 more)"));
  assert.ok(!progressShort(state, loop, NOW, true).includes("Failed"));
  assert.ok(!progressShort(state, loop, NOW, false).includes("Failed"));
});

test("a ledger tree that is not an object id runs no git and does not count", async () => {
  const r = repo(["A", "B"]);
  r.commit("src/a.ts", 40 * 60);
  const marker = join(mkdtempSync(join(tmpdir(), "lifecycle-marker-")), "marker");
  recordRun(r.root, { command: "check-A", exitCode: 0, tree: `--output=${marker}`, at: NOW });
  const text = await line(r.root, r.state({ stageEnteredAt: NOW - 5 * MIN }));
  assert.equal(existsSync(marker), false);
  assert.ok(text.includes("Scenarios not known yet"));
});
