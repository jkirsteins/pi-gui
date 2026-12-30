import assert from "node:assert/strict";
import { test } from "node:test";
import { readState, writeState } from "../src/state.ts";
import { writeWorkers } from "../src/workers.ts";
import { harness } from "./support/harness.ts";

test("a stage change or a new worker keeps the system prompt and sends the new Task state", async () => {
  const h = harness({ state: { stage: "discuss", taskName: "Speed" } });
  const first = (await h.beforeAgentStart()).systemPrompt ?? "";
  writeState(h.root, { ...readState(h.root)!, stage: "design" });
  const second = (await h.beforeAgentStart()).systemPrompt ?? "";
  writeWorkers(h.root, {
    designer: {
      sessionId: "designer-session",
      threadId: "t1",
      createdAt: "2026-01-01T00:00:00Z",
    },
  });
  const third = (await h.beforeAgentStart()).systemPrompt ?? "";

  assert.equal(second, first);
  assert.equal(third, first);
  assert.doesNotMatch(first, /# Task state/);
  assert.ok(first.includes("Task state reaches this thread as messages"));
  assert.ok(first.includes("The newest Task state message is in force"));

  assert.equal(h.taskStates.length, 3);
  for (const sent of h.taskStates) {
    assert.equal(sent.display, false);
    assert.equal(sent.deliverAs, "nextTurn");
  }
  assert.ok(h.taskStates[0]!.content.includes("- Stage: discuss"));
  assert.ok(h.taskStates[1]!.content.includes("- Stage: design"));
  assert.notEqual(h.taskStates[2]!.content, h.taskStates[1]!.content);
  assert.match(h.taskStates[2]!.content, /designer: session id designer-session/);
});

test("Task state is sent again only when the conversation does not hold the current one", async () => {
  const h = harness({ state: { stage: "discuss", taskName: "Speed" } });
  await h.beforeAgentStart();
  assert.equal(h.taskStates.length, 1);

  writeState(h.root, { ...readState(h.root)!, stage: "design" });
  await h.beforeAgentStart();
  assert.equal(h.taskStates.length, 2);
  const first = h.taskState();

  await h.beforeAgentStart();
  assert.equal(h.taskStates.length, 2);

  h.restart();
  await h.beforeAgentStart();
  assert.equal(h.taskStates.length, 2);

  h.sessionMessages.splice(0, h.sessionMessages.length, {
    role: "compactionSummary",
    summary: "s",
  });
  await h.beforeAgentStart();
  assert.equal(h.taskStates.length, 3);
  assert.equal(h.taskState(), first);
});
