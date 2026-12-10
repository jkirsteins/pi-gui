import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { expect, test } from "@playwright/test";
import type { PullRequestRecord } from "../../contracts/pull-requests";
import {
  createOrchestrationRuntimeExtension,
  type OrchestrationRuntimeBridge,
} from "../../electron/orchestration/orchestration-runtime";

const RECORD: PullRequestRecord = {
  url: "https://github.com/acme/widgets/pull/21",
  repository: "acme/widgets",
  number: 21,
  state: "open",
};

type Handler = (event: unknown, ctx: ExtensionContext) => unknown;

// One thread's extension host with pi's real event bus; the test calls the extension's handlers.
async function threadWithBridge(pullRequests: (signal: AbortSignal) => Promise<unknown>) {
  const signals: unknown[] = [];
  const bridge = {
    pullRequests: (_ctx: ExtensionContext, signal: AbortSignal) => {
      signals.push(signal);
      return pullRequests(signal);
    },
  } as unknown as OrchestrationRuntimeBridge;
  const handlers = new Map<string, Handler[]>();
  // pi ships as ES modules only, so the bus is loaded the way the test helpers load pi.
  const { createEventBus } = (await import("@earendil-works/pi-coding-agent")) as {
    createEventBus: typeof import("@earendil-works/pi-coding-agent").createEventBus;
  };
  const events = createEventBus();
  const pi = {
    registerTool: () => undefined,
    on: (name: string, handler: Handler) =>
      handlers.set(name, [...(handlers.get(name) ?? []), handler]),
    events,
  } as unknown as ExtensionAPI;
  const pushes: unknown[] = [];
  events.on("pi-gui:pull-requests", (data) => pushes.push(data));
  await createOrchestrationRuntimeExtension(bridge)(pi);
  const ctx = {
    sessionManager: { getSessionId: () => "s" },
  } as unknown as ExtensionContext;
  const fire = (name: string) =>
    Promise.all((handlers.get(name) ?? []).map((handler) => handler({ type: name }, ctx)));
  return { pushes, signals, fire };
}

test("the orchestration extension pushes the thread's pull requests", async () => {
  const delayed = () => new Promise((resolve) => setTimeout(() => resolve([RECORD]), 20));
  const ok = await threadWithBridge(delayed);
  const expected = { sessionId: "s", pullRequests: [RECORD] };

  await ok.fire("session_start");
  await expect.poll(() => ok.pushes.length).toBe(1);
  expect(ok.pushes[0]).toEqual(expected);

  const agentEnd = ok.fire("agent_end");
  await agentEnd;
  expect(ok.pushes).toEqual([expected, expected]);
  expect(ok.signals).toHaveLength(2);
  for (const signal of ok.signals) expect(signal).toBeInstanceOf(AbortSignal);

  for (const answer of [
    () => Promise.resolve(undefined),
    () => Promise.reject(new Error("main is gone")),
  ]) {
    const quiet = await threadWithBridge(answer);
    await quiet.fire("session_start");
    await quiet.fire("agent_end");
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(quiet.pushes).toEqual([]);
    expect(quiet.signals).toHaveLength(2);
  }
});
