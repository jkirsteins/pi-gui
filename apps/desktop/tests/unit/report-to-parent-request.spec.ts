import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { expect, test } from "@playwright/test";
import {
  createOrchestrationRuntimeExtension,
  type OrchestrationRuntimeBridge,
} from "../../electron/orchestration/orchestration-runtime";

const OWN_SESSION = "own-session";

async function threadWithOrchestration() {
  const reports: { ctx: ExtensionContext; message: string }[] = [];
  const bridge = {
    reportToParent: async (ctx: ExtensionContext, message: string) => {
      reports.push({ ctx, message });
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
  const ctx = {
    sessionManager: { getSessionId: () => OWN_SESSION },
  } as unknown as ExtensionContext;
  sessionStart?.({ type: "session_start" }, ctx);
  return { pi, ctx, reports };
}

test("a report request is delivered only for the thread that sent it", async () => {
  const { pi, ctx, reports } = await threadWithOrchestration();

  pi.events.emit("pi-gui:report-to-parent", { sessionId: "another-session", message: "x" });
  pi.events.emit("pi-gui:report-to-parent", { message: "x" });
  pi.events.emit("pi-gui:report-to-parent", undefined);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(reports).toEqual([]);

  pi.events.emit("pi-gui:report-to-parent", { sessionId: OWN_SESSION, message: "push failed" });
  await expect.poll(() => reports.length).toBe(1);
  expect(reports[0]).toEqual({ ctx, message: "push failed" });
});
