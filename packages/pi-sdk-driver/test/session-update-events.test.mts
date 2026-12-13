import assert from "node:assert/strict";
import test from "node:test";
import type { SessionDriverEvent } from "@pi-gui/session-driver";
import { SessionSupervisor } from "../dist/index.js";

await test("the last session update before runCompleted carries the latest state", () => {
  const record = {
    ref: { workspaceId: "workspace", sessionId: "session" },
    workspace: { workspaceId: "workspace", path: "/synthetic/workspace" },
    title: "Streaming run",
    status: "running",
    updatedAt: new Date().toISOString(),
    runningRunId: "run",
    queuedMessages: [],
  };
  const supervisor = new SessionSupervisor() as unknown as {
    mapAgentEvent(input: typeof record, event: unknown): SessionDriverEvent[];
  };
  const map = (event: unknown) => supervisor.mapAgentEvent(record, event);
  const thinking = { type: "thinking", thinking: "" };
  const toolCall = { type: "toolCall", id: "c1", name: "bash", arguments: {} };
  const events: SessionDriverEvent[] = [];
  events.push(...map({ type: "message_start", message: { role: "assistant", content: [] } }));
  events.push(
    ...map({
      type: "message_update",
      message: { role: "assistant", content: [{ type: "text", text: "Hello" }] },
      assistantMessageEvent: { type: "text_delta", delta: "Hello" },
    }),
  );
  const deltaEvents: SessionDriverEvent[] = [];
  for (let i = 0; i < 50; i++)
    deltaEvents.push(
      ...map({
        type: "message_update",
        message: { role: "assistant", content: [{ type: "text", text: "Hello" }, thinking] },
        assistantMessageEvent: { type: "thinking_delta", delta: "x" },
      }),
    );
  events.push(...deltaEvents);
  events.push(
    ...map({
      type: "message_update",
      message: { role: "assistant", content: [{ type: "text", text: "Hello world" }, thinking] },
      assistantMessageEvent: { type: "text_delta", delta: " world" },
    }),
  );
  const toolEvents: SessionDriverEvent[] = [];
  for (let i = 0; i < 30; i++)
    toolEvents.push(
      ...map({
        type: "message_update",
        message: {
          role: "assistant",
          content: [{ type: "text", text: "Hello world" }, thinking, toolCall],
        },
        assistantMessageEvent: { type: "toolcall_delta", delta: "x" },
      }),
    );
  events.push(...toolEvents);
  const final = {
    role: "assistant",
    stopReason: "stop",
    content: [{ type: "text", text: "Hello world" }, thinking, toolCall],
  };
  events.push(...map({ type: "message_end", message: final }));
  events.push(...map({ type: "turn_end", message: final }));
  events.push(...map({ type: "agent_end", messages: [final] }));
  events.push(...map({ type: "agent_settled" }));
  assert.equal(
    [...deltaEvents, ...toolEvents].filter((e) => e.type === "sessionUpdated").length,
    0,
  );
  const completedAt = events.findIndex((e) => e.type === "runCompleted");
  assert.ok(completedAt > 0);
  const lastUpdate = events
    .slice(0, completedAt)
    .filter((e) => e.type === "sessionUpdated")
    .at(-1) as Extract<SessionDriverEvent, { type: "sessionUpdated" }>;
  assert.equal(lastUpdate.snapshot.preview, "Hello world");
  assert.equal(lastUpdate.snapshot.status, "running");
  assert.equal(
    (events[completedAt] as Extract<SessionDriverEvent, { type: "runCompleted" }>).snapshot.preview,
    "Hello world",
  );
});
