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
