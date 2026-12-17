import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import lifecycle from "../extensions/lifecycle.ts";
import { readLedger } from "../src/ledger.ts";
import { readState, taskDir, writeState, type TaskState } from "../src/state.ts";
import { harness, PASS, type Options } from "./support/harness.ts";

const WAIVED_LINE = "Scenario checks were waived by the user and were not run.";
const PROPOSAL = "## Why\n\nShip.\n\n## What Changes\n\n- Ships\n";
const SPEC_PATH = "openspec/changes/ship/specs/ship/spec.md";
const scenario = (name: string, check: string) =>
  `#### Scenario: ${name}\n\n- **WHEN** it runs\n- **THEN** it works\n- **Verified by:** \`${check}\`\n`;
const spec = (...scenarios: string[]) =>
  `## ADDED Requirements\n\n### Requirement: Ship\n\nThe system SHALL ship.\n\n${scenarios.join("\n")}`;

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...args], {
    cwd,
    stdio: "pipe",
    encoding: "utf8",
  }).trim();
const publish = (root: string) => {
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "work");
  git(root, "push", "-q");
};
const waive = (root: string) => {
  const state = readState(root)!;
  writeState(root, { ...state, checksWaived: { by: "user", stage: state.stage, at: Date.now() } });
};
const stateBytes = (root: string) => readFileSync(join(taskDir(root), "state.json"), "utf8");

const leadState: TaskState = { stage: "build", taskName: "Ship" };

test("a confirmed card records the waiver", async () => {
  const h = harness({ state: { ...leadState, backlogTask: "TASK-9" } });
  const before = h.state()!;
  const reply = await h.call("waive_checks", { reason: "User said wrap up" });
  assert.equal(h.asked.length, 1);
  assert.equal(h.asked[0]?.title, "Stop running tests locally for Ship?");
  assert.match(h.asked[0]?.message ?? "", /User said wrap up/);
  assert.match(h.asked[0]?.message ?? "", /GitHub CI/);
  const { checksWaived, ...rest } = readState(h.root)!;
  assert.equal(checksWaived?.by, "user");
  assert.equal(checksWaived?.stage, "build");
  assert.equal(typeof checksWaived?.at, "number");
  const { stageEnteredAt: _a, gateTries: _b, ...beforeRest } = before;
  const { stageEnteredAt: _c, gateTries: _d, ...afterRest } = rest;
  assert.deepEqual(afterRest, beforeRest);
  assert.match(reply, /waived/i);
});

test("nothing but the user's confirm records a waiver", async () => {
  const declined = harness({ state: leadState, confirm: () => false });
  const before = stateBytes(declined.root);
  await declined.call("waive_checks", { reason: "wrap up" });
  assert.equal(declined.asked.length, 1);
  assert.equal(stateBytes(declined.root), before);

  const aborting = new AbortController();
  const stopped = harness({
    state: leadState,
    confirm: () => {
      aborting.abort();
      return true;
    },
  });
  const stoppedBefore = stateBytes(stopped.root);
  await stopped.call("waive_checks", { reason: "wrap up" }, undefined, {
    signal: aborting.signal,
  });
  assert.equal(stopped.asked.length, 1);
  assert.equal(stateBytes(stopped.root), stoppedBefore);

  for (const role of ["designer", "implementer"] as const) {
    const worker = harness({ state: leadState, role });
    const workerBefore = stateBytes(worker.root);
    const reply = await worker.call("waive_checks", { reason: "wrap up" });
    assert.equal(worker.asked.length, 0, role);
    assert.match(reply, /only the (task )?lead/i, role);
    assert.equal(stateBytes(worker.root), workerBefore, role);
  }

  const headless = harness({ state: leadState });
  const headlessBefore = stateBytes(headless.root);
  await headless.call("waive_checks", { reason: "wrap up" }, false);
  assert.equal(headless.asked.length, 0);
  assert.equal(stateBytes(headless.root), headlessBefore);
});

/** A pushed Spec task approved through set_stage into build. */
async function approved(scenarios: string[], options: Options = {}) {
  const h = harness({
    pushed: true,
    ...options,
    state: { stage: "design", taskName: "Ship", change: "ship" },
    files: {
      "openspec/changes/ship/proposal.md": PROPOSAL,
      [SPEC_PATH]: spec(...scenarios),
      ...options.files,
    },
    gate: () => PASS,
  });
  assert.match(await h.call("set_stage", { stage: "build" }), /Stage is now build/);
  return h;
}

test("a waived task runs no scenario check and the other gate parts still block", async () => {
  const marks = realpathSync(mkdtempSync(join(tmpdir(), "waive-marks-")));
  const marker = join(marks, "ran");
  const failing = `touch ${JSON.stringify(marker)}; exit 1`;
  const h = await approved([scenario("First", failing), scenario("Second", `${failing}; true`)], {
    ready: true,
    files: { "scratch.txt": "x\n" },
  });
  await h.call("waive_checks", { reason: "wrap up" });
  assert.ok(readState(h.root)?.checksWaived);

  const blocked = await h.call("set_stage", { stage: "pr" });
  assert.match(blocked, /scratch\.txt/);
  assert.match(blocked, /Stage stays build/);
  assert.equal(h.state()?.stage, "build");

  publish(h.root);
  const checked = await h.call("check_gate", { stage: "pr" });
  assert.match(checked, /passed/);
  assert.ok(checked.includes(WAIVED_LINE), checked);
  const moved = await h.call("set_stage", { stage: "pr" });
  assert.match(moved, /Stage is now pr/);
  assert.ok(moved.includes(WAIVED_LINE), moved);

  writeState(h.root, { ...readState(h.root)!, stage: "review" });
  writeFileSync(join(taskDir(h.root), "review-log.md"), "- [x] BLOCKING: done\n");
  h.write(
    SPEC_PATH,
    spec(
      scenario("First", failing),
      scenario("Second", `${failing}; true`),
      scenario("Third", `${failing}; exit 2`),
    ),
  );
  const amended = await h.call("amend_contract", { reason: "Added a scenario" });
  assert.match(amended, /The user approved the contract change/);
  assert.ok(amended.includes(WAIVED_LINE), amended);

  publish(h.root);
  const done = await h.call("set_stage", { stage: "monitor", summary: "Ships it." });
  assert.match(done, /Stage is now monitor/);
  assert.ok(done.includes(WAIVED_LINE), done);
  assert.equal(existsSync(marker), false);
  assert.ok(readState(h.root)?.checksWaived);
});

const running = (marker: string) =>
  spawnSync("pgrep", ["-f", `sleep ${marker}`], { encoding: "utf8" }).stdout.trim() !== "";
const until = async (ok: () => boolean) => {
  const end = Date.now() + 15_000;
  while (!ok()) {
    if (Date.now() > end) throw new Error("timed out waiting");
    await new Promise((r) => setTimeout(r, 50));
  }
};

test("a waiver recorded during a check kills it and the gate goes on", async () => {
  const marker = `63.${process.pid}`;
  const command = `sleep ${marker} & sleep ${marker}`;
  const h = await approved([scenario("Slow", command)]);
  publish(h.root);
  try {
    const reply = h.call("set_stage", { stage: "pr" });
    await until(() => running(marker));
    await new Promise((r) => setTimeout(r, 1000));
    const at = Date.now();
    waive(h.root);
    const waived = readState(h.root)!.checksWaived;
    const text = await reply;
    assert.ok(Date.now() - at < 5000, `took ${Date.now() - at} ms`);
    assert.match(text, /Stage is now pr/);
    assert.ok(text.includes(WAIVED_LINE), text);
    assert.deepEqual(readState(h.root)?.checksWaived, waived);
    assert.equal(h.state()?.stage, "pr");
    assert.equal(readLedger(h.root).filter((run) => run.command === command).length, 0);
    assert.equal(running(marker), false, "check left a process");
  } finally {
    spawnSync("pkill", ["-9", "-f", `sleep 63\\.${process.pid}`]);
  }
});
