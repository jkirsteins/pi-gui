import assert from "node:assert/strict";
import { cpSync, readFileSync, rmSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { designTabs } from "../src/ask.ts";
import { planPath, taskDir, writeState, type TaskState } from "../src/state.ts";
import { goodPlan, harness } from "./support/harness.ts";

const fixtureChange = fileURLToPath(new URL("./fixtures/approval-change", import.meta.url));
const stateBytes = (root: string) => readFileSync(join(taskDir(root), "state.json"), "utf8");
const planRel = (root: string) => relative(root, planPath(root));

const specState: TaskState = {
  stage: "design",
  taskName: "Greeting",
  backlogTask: "TASK-9",
  change: "greeting",
  approvedSpec: "abc",
};
const planState: TaskState = {
  stage: "design",
  taskName: "Speed",
  backlogTask: "TASK-9",
  kind: "plan",
};

test("a confirmed switch to Plan makes the task a Plan and keeps its designer", async () => {
  const h = harness({ state: specState, designer: true });
  const reply = await h.call("switch_task_kind", { kind: "plan", reason: "Only test fixes" });
  assert.equal(h.asked.length, 1);
  assert.equal(h.asked[0]?.title, "Switch this task to a Plan?");
  assert.match(h.asked[0]?.message ?? "", /Only test fixes/);
  assert.match(h.asked[0]?.message ?? "", /openspec\/changes\/greeting\//);
  assert.ok(h.asked[0]?.options.signal instanceof AbortSignal);
  assert.deepEqual(h.state(), {
    stage: "design",
    taskName: "Greeting",
    backlogTask: "TASK-9",
    kind: "plan",
  });
  assert.ok(reply.includes("designer-session"));
  assert.ok(reply.includes(planPath(h.root)));
});

test("a confirmed switch to Spec makes the task a Spec, keeps its designer and leaves the plan file", async () => {
  const h = harness({
    state: { ...planState, approvedPlan: "abc" },
    designer: true,
    plan: goodPlan(),
  });
  const before = readFileSync(planPath(h.root), "utf8");
  const reply = await h.call("switch_task_kind", {
    kind: "spec",
    reason: "It changes the sidebar",
  });
  assert.equal(h.asked.length, 1);
  assert.equal(h.asked[0]?.title, "Switch this task to a Spec?");
  assert.match(h.asked[0]?.message ?? "", /It changes the sidebar/);
  assert.ok(h.asked[0]?.options.signal instanceof AbortSignal);
  assert.deepEqual(h.state(), { stage: "design", taskName: "Speed", backlogTask: "TASK-9" });
  assert.equal(readFileSync(planPath(h.root), "utf8"), before);
  assert.ok(reply.includes("designer-session"));
  assert.match(reply, /set_stage/);
  assert.match(reply, /change/);
});

test("a declined switch to Plan leaves the task a working Spec", async () => {
  const h = harness({ state: specState, designer: true, confirm: () => false });
  const before = stateBytes(h.root);
  const reply = await h.call("switch_task_kind", { kind: "plan", reason: "Only test fixes" });
  assert.equal(stateBytes(h.root), before);
  assert.match(reply, /stays a Spec/);
  assert.match(reply, /not ask again/i);
  assert.match(await h.call("check_gate", { stage: "build" }), /greeting/);
});

test("a declined switch to Spec leaves the task a working Plan", async () => {
  const h = harness({ state: planState, plan: goodPlan(), confirm: () => false });
  const before = stateBytes(h.root);
  const reply = await h.call("switch_task_kind", {
    kind: "spec",
    reason: "It changes the sidebar",
  });
  assert.equal(stateBytes(h.root), before);
  assert.match(reply, /stays a Plan/);
  assert.match(reply, /not ask again/i);
  assert.match(await h.call("check_gate", { stage: "build" }), /passed/);
  assert.equal(h.openspecCalls(), "");
});

test("switches past design, by a worker, without a UI, to the current kind or to an unknown kind are refused without a card", async () => {
  const cases: {
    name: string;
    options: Parameters<typeof harness>[0];
    params: { kind: string };
    hasUI?: boolean;
    reply: RegExp;
  }[] = [
    {
      name: "spec in build",
      options: { state: { ...specState, stage: "build" } },
      params: { kind: "plan" },
      reply: /design is already approved/,
    },
    {
      name: "plan in build",
      options: { state: { ...planState, stage: "build" }, plan: goodPlan() },
      params: { kind: "spec" },
      reply: /design is already approved/,
    },
    {
      name: "designer",
      options: { state: specState, role: "designer" },
      params: { kind: "plan" },
      reply: /only the (task )?lead/i,
    },
    {
      name: "no UI",
      options: { state: specState },
      params: { kind: "plan" },
      hasUI: false,
      reply: /needs the user's confirmation in the app/,
    },
    {
      name: "already a plan",
      options: { state: planState },
      params: { kind: "plan" },
      reply: /already a Plan/,
    },
    {
      name: "already a spec",
      options: { state: specState },
      params: { kind: "spec" },
      reply: /already a Spec/,
    },
    {
      name: "banana",
      options: { state: specState },
      params: { kind: "banana" },
      reply: /must be `spec` or `plan`/,
    },
  ];
  for (const c of cases) {
    const h = harness(c.options);
    const before = stateBytes(h.root);
    const reply = await h.call("switch_task_kind", { ...c.params, reason: "why" }, c.hasUI);
    assert.equal(h.asked.length, 0, c.name);
    assert.equal(stateBytes(h.root), before, c.name);
    assert.match(reply, c.reply, c.name);
  }
});

test("set_stage ignores a kind parameter", async () => {
  const spec = harness({ state: { stage: "discuss" } });
  await spec.call("set_stage", { stage: "design", task_name: "Greeting", kind: "plan" });
  assert.equal(spec.state()?.stage, "design");
  assert.equal(spec.state()?.kind, undefined);
  const plan = harness({ state: { stage: "discuss", kind: "plan" } });
  await plan.call("set_stage", { stage: "design", task_name: "Speed", kind: "spec" });
  assert.equal(plan.state()?.stage, "design");
  assert.equal(plan.state()?.kind, "plan");
});

test("a design-stage Spec task with a draft change switches to Plan and reaches build", async () => {
  const h = harness({ state: specState, designer: true, files: {} });
  cpSync(fixtureChange, join(h.root, "openspec", "changes", "greeting"), { recursive: true });
  await h.call("switch_task_kind", { kind: "plan", reason: "Only test fixes" });
  assert.equal(h.state()?.kind, "plan");

  const before = stateBytes(h.root);
  const refused = await h.call("set_stage", { stage: "build", change: "greeting" });
  assert.match(refused, /Plan task has no OpenSpec change/);
  assert.equal(stateBytes(h.root), before);

  rmSync(join(h.root, "openspec", "changes", "greeting"), { recursive: true });
  h.write(planRel(h.root), goodPlan());
  await h.call("set_stage", { stage: "build" });
  assert.equal(h.state()?.stage, "build");
  assert.equal(h.state()?.kind, "plan");
  assert.ok(h.state()?.approvedPlan);
  assert.equal(h.state()?.change, undefined);
});

test("a design-stage Plan task with a plan written switches to Spec and reaches build with a change", async () => {
  const h = harness({ state: planState, designer: true, plan: goodPlan() });
  await h.call("switch_task_kind", { kind: "spec", reason: "It changes the sidebar" });
  assert.equal(h.state()?.kind, undefined);

  const first = await h.call("set_stage", { stage: "build" });
  assert.match(first, /No OpenSpec change is set/);
  assert.equal(h.state()?.stage, "design");

  await h.call("set_stage", { stage: "design", change: "greeting" });
  assert.equal(h.state()?.change, "greeting");

  const dir = join(h.root, "openspec", "changes", "greeting");
  cpSync(fixtureChange, dir, { recursive: true });
  const asked = h.asked.length;
  await h.call("set_stage", { stage: "build" });
  const state = h.state();
  assert.equal(state?.stage, "build");
  assert.equal(state?.kind, undefined);
  assert.equal(state?.change, "greeting");
  assert.ok(state?.approvedSpec);
  const card = h.asked[asked];
  assert.equal(card?.title, "Approve design: Speed");
  assert.deepEqual(card?.options.tabs, designTabs(dir));
  const plan = "Parallelise the slow files.";
  assert.ok(!(card?.message ?? "").includes(plan));
  assert.ok(h.prompts.every((prompt) => !prompt.includes(plan)));
});

test("a designer that started before a switch to Plan follows the Plan on its next run", async () => {
  const h = harness({ state: specState, role: "designer" });
  const spec = await h.beforeAgentStart();
  assert.match(spec.systemPrompt ?? "", /^- Kind: Spec$/m);
  assert.equal((await h.guard(planRel(h.root)))?.block, true);

  writeState(h.root, { stage: "design", taskName: "Greeting", kind: "plan" });
  const plan = await h.beforeAgentStart();
  assert.match(plan.systemPrompt ?? "", /^- Kind: Plan$/m);
  assert.ok((plan.systemPrompt ?? "").includes(planPath(h.root)));
  assert.equal(await h.guard(planRel(h.root)), undefined);
});

test("a designer that started before a switch to Spec follows the Spec on its next run", async () => {
  const h = harness({ state: planState, role: "designer", plan: goodPlan() });
  const plan = await h.beforeAgentStart();
  assert.match(plan.systemPrompt ?? "", /^- Kind: Plan$/m);
  assert.equal(await h.guard(planRel(h.root)), undefined);

  writeState(h.root, { stage: "design", taskName: "Speed", change: "greeting" });
  const spec = (await h.beforeAgentStart()).systemPrompt ?? "";
  assert.match(spec, /^- Kind: Spec$/m);
  assert.match(spec, /^- OpenSpec change: openspec\/changes\/greeting\/$/m);
  assert.doesNotMatch(spec.slice(spec.indexOf("# Task state")), /Plan file/);
  assert.equal((await h.guard(planRel(h.root)))?.block, true);
  assert.equal(await h.guard("openspec/changes/greeting/proposal.md"), undefined);
});
