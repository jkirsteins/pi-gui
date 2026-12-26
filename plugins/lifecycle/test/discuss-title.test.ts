import assert from "node:assert/strict";
import { test } from "node:test";
import { harness } from "./support/harness.ts";

test("a discuss lead without a task name is tagged Discuss in front of its title", async () => {
  const h = harness({ role: "lead", state: { stage: "discuss" }, sessionName: "New thread" });
  await h.beforeAgentStart();
  assert.equal(h.name(), "[Discuss] New thread");
  await h.beforeAgentStart();
  assert.equal(h.name(), "[Discuss] New thread");
  assert.equal(h.nameSets(), 1);

  h.rename("Shape the intake");
  await h.beforeAgentStart();
  assert.equal(h.name(), "[Discuss] Shape the intake");

  await h.call("set_stage", { stage: "discuss", task_name: "Fix x" });
  assert.equal(h.name(), "[Discuss] Fix x");

  const bare = harness({ role: "lead", state: { stage: "discuss" } });
  await bare.beforeAgentStart();
  assert.equal(bare.nameSets(), 0);
});
