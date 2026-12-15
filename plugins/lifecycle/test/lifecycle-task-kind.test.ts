import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { planPath, taskDir } from "../src/state.ts";
import { harness } from "./support/harness.ts";
import { join } from "node:path";

const taskState = (system: string | undefined) =>
  (system ?? "").slice((system ?? "").indexOf("# Task state"));

test("the plan flag makes a new task a Plan, anything else a Spec", async () => {
  const kinds: [string | undefined, "plan" | undefined][] = [
    ["plan", "plan"],
    ["spec", undefined],
    [undefined, undefined],
  ];
  for (const [flag, kind] of kinds) {
    const h = harness({ ...(flag ? { flag } : {}), role: "none" });
    await h.input("Please speed up the tests");
    assert.deepEqual(h.state(), { stage: "discuss", ...(kind ? { kind } : {}) }, String(flag));
  }
});

test("a first message makes a thread that start_thread started the lead of a Plan or Spec task", async () => {
  for (const flag of ["plan", undefined]) {
    const h = harness({
      ...(flag ? { flag } : {}),
      role: "none",
      flags: { "pi-gui-started-by": "w:caller" },
    });
    const header =
      '[Message from project "p" in thread "a:b" titled "T"]\n\nRole: designer | Effort: high | Task: X';
    const run = await h.beforeAgentStartFromThread(header);
    assert.match(
      run.message?.content ?? "",
      new RegExp(`role Lead, kind ${flag ? "Plan" : "Spec"}`),
    );
    assert.deepEqual(h.state(), { stage: "discuss", ...(flag ? { kind: "plan" } : {}) });
  }
});

test("a thread message does not make a thread the lead unless start_thread started it", async () => {
  const h = harness({ role: "none" });
  const run = await h.beforeAgentStartFromThread(
    '[Message from project "p" in thread "a:b" titled "T"]\n\nFYI: done.',
  );
  assert.doesNotMatch(run.message?.content ?? "", /role Lead/);
  assert.equal(h.state(), undefined);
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

test("the task state and the first lifecycle message name the kind", async () => {
  const plan = harness({
    role: "none",
    state: { stage: "design", taskName: "Speed", kind: "plan" },
  });
  await plan.input();
  const first = await plan.beforeAgentStart();
  const planSection = taskState(first.systemPrompt);
  assert.match(planSection, /^- Kind: Plan$/m);
  assert.ok(planSection.split("\n").includes(`- Plan file: ${planPath(plan.root)}`));
  assert.doesNotMatch(planSection, /OpenSpec change/);
  assert.match(first.message?.content ?? "", /kind Plan/);

  const spec = harness({
    role: "none",
    state: { stage: "design", taskName: "Greeting", change: "greeting" },
  });
  await spec.input();
  const second = await spec.beforeAgentStart();
  const specSection = taskState(second.systemPrompt);
  assert.match(specSection, /^- Kind: Spec$/m);
  assert.match(specSection, /^- OpenSpec change: openspec\/changes\/greeting\/$/m);
  assert.doesNotMatch(specSection, /Plan file/);
  assert.match(second.message?.content ?? "", /kind Spec/);
});
