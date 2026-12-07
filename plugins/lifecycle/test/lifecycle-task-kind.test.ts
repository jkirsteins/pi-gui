import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { planPath, taskDir } from "../src/state.ts";
import { harness } from "./support/harness.ts";
import { join } from "node:path";

const taskState = (system: string | undefined) =>
  (system ?? "").slice((system ?? "").indexOf("# Task state"));

test("a lead started with the plan flag creates a Plan task", async () => {
  const h = harness({ flag: "plan", role: "none" });
  await h.input("Please speed up the tests");
  assert.deepEqual(h.state(), { stage: "discuss", kind: "plan" });
});

test("a lead started without the plan flag creates a Spec task", async () => {
  for (const flag of [undefined, "spec"]) {
    const h = harness({ ...(flag ? { flag } : {}), role: "none" });
    await h.input("Add a greeting");
    assert.deepEqual(h.state(), { stage: "discuss" });
    assert.equal(h.state()?.kind, undefined);
  }
});

test("the plan flag does not change a task that already exists", async () => {
  const h = harness({
    flag: "plan",
    role: "none",
    state: { stage: "design", taskName: "Greeting" },
  });
  const before = readFileSync(join(taskDir(h.root), "state.json"), "utf8");
  await h.input("hello again");
  assert.equal(readFileSync(join(taskDir(h.root), "state.json"), "utf8"), before);
  assert.equal(h.state()?.kind, undefined);
});

test("the task state names the kind, and the plan file only for a Plan task", async () => {
  const plan = harness({ state: { stage: "design", taskName: "Speed", kind: "plan" } });
  const planSection = taskState((await plan.beforeAgentStart()).systemPrompt);
  assert.match(planSection, /^- Kind: Plan$/m);
  assert.ok(planSection.split("\n").includes(`- Plan file: ${planPath(plan.root)}`));
  assert.doesNotMatch(planSection, /OpenSpec change/);

  const spec = harness({ state: { stage: "design", taskName: "Greeting", change: "greeting" } });
  const specSection = taskState((await spec.beforeAgentStart()).systemPrompt);
  assert.match(specSection, /^- Kind: Spec$/m);
  assert.match(specSection, /^- OpenSpec change: openspec\/changes\/greeting\/$/m);
  assert.doesNotMatch(specSection, /Plan file/);
});

test("the lifecycle's first message names the task's kind", async () => {
  const plan = harness({ role: "none", state: { stage: "discuss", kind: "plan" } });
  await plan.input();
  assert.match((await plan.beforeAgentStart()).message?.content ?? "", /kind Plan/);
  const spec = harness({ role: "none", state: { stage: "discuss" } });
  await spec.input();
  assert.match((await spec.beforeAgentStart()).message?.content ?? "", /kind Spec/);
});
