import { expect, test } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import type { RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import {
  createEmptyDesktopAppState,
  type DesktopAppState,
  type StartThreadInput,
  type WorkspaceRecord,
} from "../../contracts/desktop-state";
import { TASK_KIND_FLAG } from "../../contracts/extension-flags";
import { newThreadStartInput } from "../../contracts/new-thread";
import { handlePhoneStart, type PhoneStartHost } from "../../electron/remote/phone-start";
import { startThreadFromPhone } from "../../electron/workspace/app-store-worktree";

function workspace(id: string, extra: Partial<WorkspaceRecord> = {}): WorkspaceRecord {
  return {
    id,
    name: id,
    path: `/tmp/${id}`,
    lastOpenedAt: "2026-01-01T00:00:00.000Z",
    kind: "primary",
    isGitRepository: true,
    usesOpenSpec: false,
    sessions: [],
    ...extra,
  };
}

const lifecycle = {
  path: "/lifecycle.ts",
  displayName: "lifecycle",
  enabled: true,
  flags: [TASK_KIND_FLAG],
  flagDetails: [{ name: TASK_KIND_FLAG, type: "string" }],
};

function stateOf(): DesktopAppState {
  const runtime = {
    extensions: [lifecycle],
    models: [{ available: true, scope: "on", providerId: "anthropic", modelId: "claude-x" }],
    settings: {
      defaultProvider: "anthropic",
      defaultModelId: "claude-x",
      defaultThinkingLevel: "high",
      enabledModelPatterns: [],
    },
  } as unknown as RuntimeSnapshot;
  return {
    ...createEmptyDesktopAppState(),
    workspaces: [
      workspace("P1", { usesOpenSpec: true }),
      workspace("P2"),
      workspace("P3", { isGitRepository: false }),
    ],
    workspaceOrder: ["P1", "P2", "P3"],
    modelSettingsScopeMode: "per-repo",
    runtimeByWorkspace: { P1: runtime, P2: runtime },
    extensionFlagsByWorkspace: { P1: { "some-flag": true } },
  } as DesktopAppState;
}

function fakeStart(reject?: Error) {
  const starts: StartThreadInput[] = [];
  const host: PhoneStartHost = {
    snapshot: stateOf,
    startThread: async (input) => {
      starts.push(input);
      if (reject) throw reject;
      return { workspaceId: "P1", sessionId: "s9" } satisfies SessionRef;
    },
  };
  return { host, starts };
}

const start = (id: string, extra: Record<string, unknown>) => ({
  id,
  project: "P1",
  environment: "worktree",
  kind: "spec",
  text: "Hi",
  ...extra,
});

async function answer(raw: unknown, host: PhoneStartHost) {
  return await handlePhoneStart(raw, host);
}

test("a valid phone start builds the new thread input and answers with the thread id", async () => {
  const { host, starts } = fakeStart();
  const first = await answer(
    start("a", { environment: "worktree", kind: "plan", text: "Build it" }),
    host,
  );
  const second = await answer(start("b", { environment: "local", kind: "spec", text: "Hi" }), host);
  for (const [result, id] of [
    [first, "a"],
    [second, "b"],
  ] as const) {
    expect(result).toEqual({
      type: "command_result",
      content: { id, ok: true, thread: "P1:s9" },
    });
  }
  const common = {
    rootWorkspaceId: "P1",
    attachments: [],
    provider: "anthropic",
    modelId: "claude-x",
    thinkingLevel: "high",
  };
  expect(starts).toEqual([
    {
      ...common,
      environment: "worktree",
      prompt: "Build it",
      extensionFlags: { "some-flag": true, [TASK_KIND_FLAG]: "plan" },
    },
    { ...common, environment: "local", prompt: "Hi", extensionFlags: { "some-flag": true } },
  ]);
  expect(starts[0]).toEqual(
    newThreadStartInput({
      ...common,
      environment: "worktree",
      prompt: "Build it",
      flags: { "some-flag": true },
      plan: true,
    }),
  );
});

test("a refused phone start answers with the desktop's error and starts nothing", async () => {
  const { host, starts } = fakeStart();
  const cases: [Record<string, unknown>, string | undefined][] = [
    [{ project: "nope" }, "Unknown project"],
    [{ text: "" }, "The message is empty"],
    [{ text: "  " }, "The message is empty"],
    [{ text: "/compact" }, "Commands cannot be sent from the phone"],
    [{ text: "!ls" }, "Commands cannot be sent from the phone"],
    [
      { project: "P3", environment: "worktree" },
      "This project is not a git repository, so it has no worktree",
    ],
    [
      { environment: "local", kind: "plan" },
      "Plan is offered only for a worktree thread of an OpenSpec project with the lifecycle on",
    ],
    [
      { project: "P2", environment: "worktree", kind: "plan" },
      "Plan is offered only for a worktree thread of an OpenSpec project with the lifecycle on",
    ],
    [{ environment: "cloud" }, undefined],
    [{ text: 7 }, undefined],
    [{ project: undefined }, undefined],
  ];
  for (const [extra, error] of cases) {
    const result = await answer(start("x", extra), host);
    const content = (result as { content: Record<string, unknown> }).content;
    expect(content.ok, JSON.stringify(extra)).toBe(false);
    expect(content).not.toHaveProperty("thread");
    expect(String(content.error).length).toBeGreaterThan(0);
    if (error) expect(content.error).toBe(error);
  }
  expect(await answer(start("x".repeat(129), {}), host)).toBeUndefined();
  expect(starts).toEqual([]);

  const failing = fakeStart(new Error("git worktree add failed"));
  expect(await answer(start("f", {}), failing.host)).toEqual({
    type: "command_result",
    content: { id: "f", ok: false, error: "git worktree add failed" },
  });
});

test("a phone start keeps the window where it is and a failed start removes its worktree", async () => {
  const calls: string[] = [];
  const refreshes: Record<string, unknown>[] = [];
  const messages: { ref: SessionRef; text: string }[] = [];
  const root = workspace("P1");
  const ref: SessionRef = { workspaceId: "P1", sessionId: "s1" };
  const makeStore = (failSession: boolean, failRefresh = false) =>
    ({
      initialize: async () => {
        calls.push("initialize");
      },
      workspaceRefFromState: (id: string) =>
        id === "P1" ? { workspaceId: "P1", path: root.path } : undefined,
      resolveExtensionFlags: async () => ({}),
      worktreeRoot: "/tmp/worktrees",
      worktreeManager: {
        createWorktree: async () => {
          calls.push("createWorktree");
          return { path: "/tmp/wt", displayName: "wt" };
        },
        destroyWorktree: async () => {
          calls.push("destroyWorktree");
        },
      },
      driver: {
        syncWorkspace: async () => ({ workspace: { workspaceId: "wt1", path: "/tmp/wt" } }),
        createSession: async () => {
          calls.push("createSession");
          if (failSession) throw new Error("session failed");
          return { ref, title: "New thread", status: "idle" };
        },
        generateThreadTitle: async () => undefined,
      },
      buildCreateSessionOptions: async () => ({}),
      seedSession: async () => undefined,
      ensureSessionReady: async () => undefined,
      recordExtensionFlags: async () => undefined,
      refreshState: async (options: Record<string, unknown>) => {
        refreshes.push(options);
        if (failRefresh) throw new Error("list failed");
        return stateOf();
      },
      setActiveSession: async () => {
        calls.push("setActiveSession");
      },
      sendMessageToSession: async (sessionRef: SessionRef, text: string) => {
        messages.push({ ref: sessionRef, text });
      },
      setPendingAutoTitle: () => undefined,
      getPendingAutoTitle: () => undefined,
      clearPendingAutoTitle: () => undefined,
      sessionFromState: () => undefined,
      withError: async () => stateOf(),
    }) as never;

  const input: StartThreadInput = {
    rootWorkspaceId: "P1",
    environment: "local",
    prompt: "Hi",
    attachments: [],
  };
  const started = await startThreadFromPhone(makeStore(false), input);
  expect(started).toEqual(ref);
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(calls.filter((call) => call === "createSession")).toHaveLength(1);
  expect(messages).toEqual([{ ref, text: "Hi" }]);
  expect(calls).not.toContain("setActiveSession");
  for (const refresh of refreshes) {
    for (const key of ["selectedWorkspaceId", "selectedSessionId", "activeView", "composerDraft"]) {
      expect(refresh).not.toHaveProperty(key);
    }
  }

  messages.length = 0;
  const again = await startThreadFromPhone(makeStore(false, true), { ...input, prompt: "Again" });
  expect(again).toEqual(ref);
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(messages).toEqual([{ ref, text: "Again" }]);

  calls.length = 0;
  messages.length = 0;
  await expect(
    startThreadFromPhone(makeStore(true), { ...input, environment: "worktree" }),
  ).rejects.toThrow("session failed");
  expect(calls.filter((call) => call === "destroyWorktree")).toHaveLength(1);
  expect(messages).toEqual([]);
});
