import assert from "node:assert/strict";
import { test } from "node:test";
import { planSummary, planTabs } from "../src/ask.ts";
import { planFingerprint } from "../src/plan.ts";
import { readState } from "../src/state.ts";
import { goodPlan, harness } from "./support/harness.ts";

const planState = { stage: "design" as const, taskName: "Speed", kind: "plan" as const };

test("set_stage asks to approve the plan and moves to build only when confirmed", async () => {
  const answers = [false, true];
  const h = harness({
    state: planState,
    plan: goodPlan(),
    confirm: () => answers.shift() ?? false,
  });
  const declined = await h.call("set_stage", { stage: "build" });
  assert.match(declined, /did not approve/);
  assert.equal(h.state()?.stage, "design");
  assert.equal(h.state()?.approvedPlan, undefined);
  await h.call("set_stage", { stage: "build" });

  assert.equal(h.asked.length, 2);
  for (const card of h.asked) {
    assert.equal(card.title, "Approve plan: Speed");
    assert.equal(card.message, planSummary(h.root));
    assert.deepEqual(card.options.tabs, planTabs(h.root));
    assert.ok(card.options.signal instanceof AbortSignal);
  }
  assert.equal(h.prompts.length, 2);
  assert.ok(h.prompts.every((prompt) => prompt.includes("Parallelise the slow files.")));
  assert.equal(h.state()?.stage, "build");
  assert.equal(h.state()?.approvedPlan, planFingerprint(h.root));
});

test("going back to design drops the plan approval", async () => {
  const h = harness({
    state: { stage: "build", taskName: "Speed", kind: "plan", approvedPlan: "abc" },
    plan: goodPlan(),
  });
  await h.call("set_stage", { stage: "design" });
  const state = h.state();
  assert.equal(state?.stage, "design");
  assert.equal(state?.kind, "plan");
  assert.equal(state?.approvedPlan, undefined);
});

test("the pr gate of a Plan task checks the diff against the plan", async () => {
  const plan = goodPlan().replace("pnpm test:unit", "true").replace("pnpm lint", "true");
  const h = harness({ state: { ...planState, stage: "build" }, plan, pushed: true });
  const reply = await h.call("set_stage", { stage: "pr" });
  assert.equal(h.state()?.stage, "pr", reply);
  assert.equal(h.prompts.length, 1);
  assert.ok(h.prompts[0]?.includes("Parallelise the slow files."));
  assert.ok(h.prompts[0]?.includes("src/a.ts"));
  assert.ok(!h.prompts[0]?.includes("proposal.md"));
  assert.equal(readState(h.root)?.kind, "plan");
});
