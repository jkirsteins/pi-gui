import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { expect, test } from "@playwright/test";
import {
  createOrchestrationRuntimeExtension,
  type OrchestrationRuntimeBridge,
} from "../../electron/orchestration/orchestration-runtime";

const OWN_SESSION = "own-session";

function threadContext(sessionId: string): ExtensionContext {
  return { sessionManager: { getSessionId: () => sessionId } } as unknown as ExtensionContext;
}

// One thread's extension host: the built-in orchestration extension loaded the way pi loads it,
// with a shared event bus that any other extension in the same thread can emit on.
async function threadWithOrchestration() {
  const archived: ExtensionContext[] = [];
  const bridge = {
    archiveTask: async (ctx: ExtensionContext) => {
      archived.push(ctx);
    },
  } as unknown as OrchestrationRuntimeBridge;
  const handlers = new Map<string, ((data: unknown) => void)[]>();
  let sessionStart: ((event: unknown, ctx: ExtensionContext) => void) | undefined;
  const pi = {
    registerTool: () => undefined,
    on: (name: string, handler: typeof sessionStart) => {
      if (name === "session_start") sessionStart = handler;
    },
    events: {
      on: (channel: string, handler: (data: unknown) => void) => {
        handlers.set(channel, [...(handlers.get(channel) ?? []), handler]);
      },
      emit: (channel: string, data: unknown) => {
        for (const handler of handlers.get(channel) ?? []) handler(data);
      },
    },
  } as unknown as ExtensionAPI;
  await createOrchestrationRuntimeExtension(bridge)(pi);
  const ctx = threadContext(OWN_SESSION);
  sessionStart?.({ type: "session_start" }, ctx);
  return { pi, ctx, archived };
}

test("an archive request archives only the thread that sent it", async () => {
  const { pi, ctx, archived } = await threadWithOrchestration();

  pi.events.emit("pi-gui:archive-task", { sessionId: "another-session" });
  pi.events.emit("pi-gui:archive-task", {});
  pi.events.emit("pi-gui:archive-task", undefined);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(archived).toEqual([]);

  pi.events.emit("pi-gui:archive-task", { sessionId: OWN_SESSION });
  await expect.poll(() => archived.length).toBe(1);
  expect(archived[0]).toBe(ctx);
});
