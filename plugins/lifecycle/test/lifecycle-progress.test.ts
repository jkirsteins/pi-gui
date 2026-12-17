import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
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
