import { expect, test } from "@playwright/test";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
  createOrchestrationRuntimeExtension,
  type OrchestrationRuntimeBridge,
} from "../../electron/orchestration/orchestration-runtime";

type Execute = (...args: unknown[]) => Promise<unknown>;

test("the app refuses settings that nobody approved", async () => {
  const created: unknown[] = [];
  const bridge = {
    createChildThread: async (_ctx: unknown, input: unknown) => {
      created.push(input);
      return { content: [], details: {} };
    },
  } as unknown as OrchestrationRuntimeBridge;
  let execute: Execute | undefined;
  const pi = {
    registerTool: (tool: { name: string; execute: Execute }) => {
      if (tool.name === "create_child_thread") execute = tool.execute;
    },
    on: () => undefined,
    events: { on: () => undefined, emit: () => undefined },
  } as unknown as ExtensionAPI;
  await createOrchestrationRuntimeExtension(bridge)(pi);
  const ctx = { sessionManager: { getSessionId: () => "s" } } as unknown as ExtensionContext;
  const run = (id: string, params: object) => execute!(id, params, undefined, undefined, ctx);

  for (const [id, settings] of [
    ["a", { effort: "high" }],
    ["b", { model: "claude-bridge/claude-opus-5-5" }],
  ] as const) {
    await expect(run(id, { prompt: "look", ...settings })).rejects.toThrow(
      /Only a task lead .* helper in a task worktree/,
    );
  }
  expect(created).toEqual([]);

  await run("c", { prompt: "look" });
  expect(created).toEqual([{ prompt: "look", toolCallId: "c" }]);
});

test("an approval does not outlive its tool call", async () => {
  const created: unknown[] = [];
  const bridge = {
    createChildThread: async (_ctx: unknown, input: unknown) => {
      created.push(input);
      return { content: [], details: {} };
    },
    pullRequests: async () => undefined,
  } as unknown as OrchestrationRuntimeBridge;
  let execute: Execute | undefined;
  const handlers = new Map<string, (event: unknown, ctx: unknown) => unknown>();
  const listeners = new Map<string, (data: unknown) => void>();
  const pi = {
    registerTool: (tool: { name: string; execute: Execute }) => {
      if (tool.name === "create_child_thread") execute = tool.execute;
    },
    on: (name: string, handler: (event: unknown, ctx: unknown) => unknown) =>
      handlers.set(name, handler),
    events: {
      on: (name: string, listener: (data: unknown) => void) => listeners.set(name, listener),
      emit: () => undefined,
    },
  } as unknown as ExtensionAPI;
  await createOrchestrationRuntimeExtension(bridge)(pi);
  const ctx = { sessionManager: { getSessionId: () => "s" } } as unknown as ExtensionContext;
  await handlers.get("session_start")!({}, ctx);

  const approve = () =>
    listeners.get("pi-gui:helper-settings")!({
      sessionId: "s",
      toolCallId: "a",
      settings: { effort: "high" },
    });
  const run = (params: object) => execute!("a", params, undefined, undefined, ctx);
  approve();
  await run({ prompt: "look", effort: "high" });
  approve();
  await handlers.get("tool_execution_end")?.({ toolCallId: "a" }, ctx);
  await run({ prompt: "look" });
  expect(created).toEqual([
    { prompt: "look", toolCallId: "a", settings: { effort: "high" } },
    { prompt: "look", toolCallId: "a" },
  ]);
});
