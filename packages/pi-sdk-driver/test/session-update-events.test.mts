import assert from "node:assert/strict";
import test from "node:test";
import type { SessionDriverEvent } from "@pi-gui/session-driver";
import { SessionSupervisor } from "../dist/index.js";

const THINKING_TEXT = 'I should greet the user first.\nThen run {"cmd":1}.';
const TOOL_ARGUMENTS = { command: "echo hello world" };
const TOOL_ARGUMENTS_JSON = JSON.stringify(TOOL_ARGUMENTS);

await test("the last session update before runCompleted carries the latest state", () => {
  assert.equal(THINKING_TEXT.length, 50);
  assert.equal(TOOL_ARGUMENTS_JSON.length, 30);
  const record = {
    ref: { workspaceId: "workspace", sessionId: "session" },
    workspace: { workspaceId: "workspace", path: "/synthetic/workspace" },
    title: "Streaming run",
    status: "running",
    updatedAt: new Date().toISOString(),
    runningRunId: "run",
    queuedMessages: [],
    taken: [],
  };
  const supervisor = new SessionSupervisor() as unknown as {
    mapAgentEvent(input: typeof record, event: unknown): SessionDriverEvent[];
  };
  const map = (event: unknown) => supervisor.mapAgentEvent(record, event);
  const update = (content: unknown[], assistantMessageEvent: unknown) =>
    map({ type: "message_update", message: { role: "assistant", content }, assistantMessageEvent });
  const text = (value: string) => ({ type: "text", text: value });
  const thinking = (value: string) => ({ type: "thinking", thinking: value });
  const toolCall = (args: Record<string, unknown>) => ({
    type: "toolCall",
    id: "c1",
    name: "bash",
    arguments: args,
  });
  const events: SessionDriverEvent[] = [];
  events.push(...map({ type: "message_start", message: { role: "assistant", content: [] } }));
  events.push(...update([text("Hello")], { type: "text_delta", contentIndex: 0, delta: "Hello" }));
  const deltaEvents: SessionDriverEvent[] = [];
  for (let i = 0; i < THINKING_TEXT.length; i++)
    deltaEvents.push(
      ...update([text("Hello"), thinking(THINKING_TEXT.slice(0, i + 1))], {
        type: "thinking_delta",
        contentIndex: 1,
        delta: THINKING_TEXT[i],
      }),
    );
  events.push(...deltaEvents);
  events.push(
    ...update([text("Hello world"), thinking(THINKING_TEXT)], {
      type: "text_delta",
      contentIndex: 0,
      delta: " world",
    }),
  );
  for (let i = 0; i < TOOL_ARGUMENTS_JSON.length; i++) {
    const done = i === TOOL_ARGUMENTS_JSON.length - 1;
    const evts = update(
      [text("Hello world"), thinking(THINKING_TEXT), toolCall(done ? TOOL_ARGUMENTS : {})],
      {
        type: "toolcall_delta",
        contentIndex: 2,
        delta: TOOL_ARGUMENTS_JSON[i],
      },
    );
    deltaEvents.push(...evts);
    events.push(...evts);
  }
  const final = {
    role: "assistant",
    stopReason: "stop",
    content: [text("Hello world"), thinking(THINKING_TEXT), toolCall(TOOL_ARGUMENTS)],
  };
  events.push(...map({ type: "message_end", message: final }));
  events.push(...map({ type: "turn_end", message: final }));
  events.push(...map({ type: "agent_end", messages: [final] }));
  events.push(...map({ type: "agent_settled" }));
  assert.deepEqual(
    deltaEvents.map((e) => e.type),
    [],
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
