import { expect, test } from "@playwright/test";
import type { SessionModelSelection, SessionRef } from "@pi-gui/session-driver";
import type { RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import { createConversationOwner } from "../../electron/conversation/app-store-composer";
import { threadDefault, type ThreadDefault } from "../../electron/orchestration/thread-default";

const runtime = {
  providers: [{ id: "anthropic", hasAuth: true, billing: { plan: true, api: true } }],
  models: [
    {
      available: true,
      scope: "on",
      providerId: "anthropic",
      modelId: "claude-haiku-4-5",
      label: "Haiku",
    },
  ],
  settings: {
    defaultProvider: "anthropic",
    defaultModelId: "claude-haiku-4-5",
    defaultThinkingLevel: "low",
  },
} as unknown as RuntimeSnapshot;

const worktree = { kind: "worktree", usesOpenSpec: true } as const;
const base = {
  workspace: worktree,
  lifecycleEnabled: true,
  childGoal: undefined,
  runsWorkflow: false,
  runtime,
};
const REVIEWER = "Role: reviewer | Effort: medium | Task: x";

const names = (value: ThreadDefault) =>
  value.models.map((model) => `${model.provider}/${model.modelId}`);

/** A conversation owner whose driver refuses `refused`, for one thread with a model pick. */
function ownerWith(
  value: ThreadDefault,
  refused: readonly string[],
  held: Promise<void> = Promise.resolve(),
) {
  const asked: string[] = [];
  let set: string | undefined;
  let picked = true;
  // Like the real driver, which runs a thread's calls in the order it got them.
  let queue: Promise<unknown> = Promise.resolve();
  const inCallOrder = (run: () => Promise<void>) => {
    const result = queue.then(run);
    queue = result.catch(() => undefined);
    return result;
  };
  const host = {
    initialize: async () => undefined,
    conversationState: {
      transcriptCache: new Map<string, unknown[]>(),
      activeAssistantMessageBySession: new Map<string, string>(),
      sessionConfigBySession: new Map<string, unknown>(),
      sessionErrorsBySession: new Map<string, string>(),
      composerDraftsBySession: new Map<string, string>(),
      composerAttachmentsBySession: new Map<string, readonly unknown[]>(),
      sessionCommandsBySession: new Map<string, readonly unknown[]>(),
      endedComposerEditsBySession: new Map<string, unknown>(),
      loadedTranscriptKeys: new Set<string>(),
    },
    driver: {
      setSessionModel: (_ref: SessionRef, model: SessionModelSelection) =>
        inCallOrder(async () => {
          const name = `${model.provider}/${model.modelId}`;
          asked.push(name);
          if (refused.includes(name)) {
            await held;
            throw new Error(`No sign-in for ${name}`);
          }
          set = name;
        }),
      sendUserMessage: (_ref: SessionRef, message: { text: string }) =>
        inCallOrder(async () => {
          asked.push(message.text);
        }),
    },
    ensureSessionReady: async () => undefined,
    runtimeAcceptsCommands: () => true,
    hasPendingQuestion: () => false,
    getQueuedComposerMessages: () => [],
    getQueuedComposerEditState: () => undefined,
    setQueuedComposerEditState: () => undefined,
    persistComposerAttachments: async () => undefined,
    closePendingQuestions: async () => undefined,
    passTurnGate: () => Promise.resolve(),
    waitForStartingPrompt: () => Promise.resolve(),
    isThreadPaused: () => false,
    diskLevel: () => "normal" as const,
    releaseTurn: () => undefined,
    consumeInterruptedRun: () => false,
    recordUserMessageRecency: () => true,
    publishComposerAttachments: () => undefined,
    setComposerDraftForSession: () => undefined,
    clearConversationError: () => undefined,
    refreshState: async () => ({}) as never,
    threadDefault: () => value,
    picksOf: () => ({ model: picked }),
    recordPick: (_ref: SessionRef, picker: string, next: unknown) => {
      if (picker === "model") picked = next !== undefined;
    },
    runtimeForWorkspace: () => undefined,
    sessionFromState: () => ({ updatedAt: "2026-09-21T00:00:00.000Z", title: "T", status: "idle" }),
    publishSelectedTranscriptFor: () => undefined,
    applyLocalSessionUpdate: () => undefined,
    schedulePersistUiState: () => undefined,
    withErrorHandling: (fn: () => Promise<unknown>) => fn(),
    emit: () => ({}) as never,
  };
  const owner = createConversationOwner(host as never);
  return {
    owner,
    choose: () => owner.setSessionDefault({ workspaceId: "ws", sessionId: "s" }, "model"),
    asked,
    set: () => set,
    picked: () => picked,
  };
}

test("each kind of thread has its own default", async () => {
  const lead = threadDefault(base);
  expect(names(lead)).toEqual(["claude-bridge/claude-opus-5-6"]);
  expect(lead.thinkingLevel).toBe("medium");
  const workflowLead = threadDefault({ ...base, runsWorkflow: true });
  expect(names(workflowLead)).toEqual(["claude-bridge/claude-opus-5-6"]);
  expect(workflowLead.thinkingLevel).toBe("high");

  const reviewer = threadDefault({ ...base, childGoal: REVIEWER });
  expect(names(reviewer)).toEqual(["openai-codex/gpt-6.2-sol", "claude-bridge/claude-opus-5-6"]);
  expect(reviewer.thinkingLevel).toBe("medium");
  const implementer = threadDefault({ ...base, childGoal: "Role: implementer | Task: x" });
  expect(names(implementer)).toEqual(["claude-bridge/claude-sonnet-5-6"]);
  expect(implementer.thinkingLevel).toBe("medium");

  const others = {
    helper: { childGoal: "Look into the flaky test" },
    freeform: { workspace: { ...worktree, freeform: true } },
    primary: { workspace: { kind: "primary", usesOpenSpec: true } as const },
    "lifecycle off": { lifecycleEnabled: false },
  };
  for (const [name, facts] of Object.entries(others)) {
    expect(threadDefault({ ...base, ...facts }), name).toEqual({
      models: [{ provider: "anthropic", modelId: "claude-haiku-4-5", billing: "plan" }],
      thinkingLevel: "low",
    });
  }

  const fallback = ownerWith(reviewer, ["openai-codex/gpt-6.2-sol"]);
  await fallback.choose();
  expect(fallback.asked).toEqual(["openai-codex/gpt-6.2-sol", "claude-bridge/claude-opus-5-6"]);
  expect(fallback.set()).toBe("claude-bridge/claude-opus-5-6");
  expect(fallback.picked()).toBe(false);

  const refused = ownerWith(reviewer, names(reviewer));
  await expect(refused.choose()).rejects.toThrow("No sign-in for claude-bridge/claude-opus-5-6");
  expect(refused.picked()).toBe(true);
});

test("a later model pick and a message wait for Default to finish", async () => {
  let release = () => undefined as void;
  const held = new Promise<void>((done) => {
    release = done;
  });
  const owned = ownerWith(
    threadDefault({ ...base, childGoal: REVIEWER }),
    ["openai-codex/gpt-6.2-sol"],
    held,
  );
  const ref = { workspaceId: "ws", sessionId: "s" };
  const changes = [
    owned.choose(),
    owned.owner.setSessionModel(ref, "anthropic", "claude-haiku-4-5"),
    owned.owner.submitComposerToSession(ref, "hi", []),
  ];
  await new Promise((done) => setTimeout(done, 20));
  release();
  await Promise.all(changes);
  expect(owned.asked).toEqual([
    "openai-codex/gpt-6.2-sol",
    "claude-bridge/claude-opus-5-6",
    "anthropic/claude-haiku-4-5",
    "hi",
  ]);
  expect(owned.picked()).toBe(true);
});

test("with no default effort set, Default gives a helper medium", () => {
  const settings = { ...runtime.settings, defaultThinkingLevel: undefined };
  const value = threadDefault({
    ...base,
    childGoal: "Look into x",
    runtime: { ...runtime, settings },
  });
  expect(value.thinkingLevel).toBe("medium");
});
