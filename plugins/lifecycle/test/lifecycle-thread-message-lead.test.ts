import assert from "node:assert/strict";
import { test } from "node:test";
import { harness } from "./support/harness.ts";

test("a thread started by a thread message becomes the lead", async () => {
  const h = harness({ role: "none" });
  const brief = "Work on backlog task TASK-9.1: Parser. It is a subtask of TASK-9.";
  const { systemPrompt = "" } = await h.beforeAgentStart(brief, {
    messageType: "custom",
    prompt: undefined,
    message: {
      role: "custom",
      customType: "pi-gui.thread-message",
      content: brief,
      display: true,
    },
  });
  assert.ok(systemPrompt.includes("# Your role: task lead"), "the thread leads its task");
  assert.equal(h.state()?.stage, "discuss");
});
