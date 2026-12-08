import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { planPath } from "../src/state.ts";
import { goodPlan, harness } from "./support/harness.ts";

const planState = { stage: "design" as const, taskName: "Fix flaky tests", kind: "plan" as const };

test("set_stage shows the whole plan for approval and moves to build only when confirmed", async () => {
  const answers = [false, true];
  const h = harness({
    state: planState,
    plan: goodPlan(),
    confirm: () => answers.shift() ?? false,
  });
  assert.match(await h.call("set_stage", { stage: "build" }), /did not approve/);
  assert.equal(h.state()?.stage, "design");
  await h.call("set_stage", { stage: "build" });

  assert.equal(h.asked.length, 2);
  for (const card of h.asked) {
    assert.equal(card.title, "Execute this plan: Fix flaky tests?");
    assert.equal(card.message, goodPlan());
    assert.ok(card.options.signal instanceof AbortSignal);
  }
  assert.equal(h.prompts.length, 0);
  assert.equal(h.state()?.stage, "build");
  assert.equal(h.state()?.kind, "plan");
});

test("a Plan task enters pr with pushed work and an open pull request, without checks", async () => {
  const h = harness({ state: { ...planState, stage: "build" }, plan: goodPlan(), pushed: true });
  writeFileSync(join(h.root, "src", "dirty.ts"), "export const x = 1;\n");
  const refused = await h.call("set_stage", { stage: "pr" });
  assert.match(refused, /uncommitted/i);
  assert.equal(h.state()?.stage, "build");

  const git = (...args: string[]) => execFileSync("git", args, { cwd: h.root, stdio: "pipe" });
  git("add", ".");
  git("-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-qm", "dirty");
  git("push", "-q");
  const reply = await h.call("set_stage", { stage: "pr" });
  assert.equal(h.state()?.stage, "pr", reply);
  assert.equal(h.prompts.length, 0);
  assert.ok(planPath(h.root));
});
