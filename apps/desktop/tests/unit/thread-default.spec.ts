import { expect, test } from "@playwright/test";
import type { SessionModelSelection, SessionRef } from "@pi-gui/session-driver";
import type { RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import { createConversationOwner } from "../../electron/conversation/app-store-composer";
import {
  roleStartModel,
  threadDefault,
  type ThreadDefault,
} from "../../electron/orchestration/thread-default";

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
function ownerWith(value: ThreadDefault, refused: readonly string[]) {
  const asked: string[] = [];
  let set: string | undefined;
  let picked = true;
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
      // Like the real driver: tries the fallbacks and returns the config of the one it set.
      setSessionModel: async (
        _ref: SessionRef,
        model: SessionModelSelection,
        options: { fallbacks?: readonly SessionModelSelection[] },
      ) => {
        for (const candidate of [model, ...(options.fallbacks ?? [])]) {
          const name = `${candidate.provider}/${candidate.modelId}`;
          asked.push(name);
          if (!refused.includes(name)) {
            set = name;
            return candidate;
          }
        }
        throw new Error(`No sign-in for ${asked.at(-1)}`);
      },
      // Like a model whose highest level is high.
      setSessionThinkingLevel: async () => "high",
    },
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
  const ref = { workspaceId: "ws", sessionId: "s" };
  return {
    choose: (picker: "model" | "effort" = "model") => owner.setSessionDefault(ref, picker),
    config: () => host.conversationState.sessionConfigBySession.get("ws:s"),
    transcript: () => host.conversationState.transcriptCache.get("ws:s"),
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

test("with no default effort set, Default gives a helper none", () => {
  const settings = { ...runtime.settings, defaultThinkingLevel: undefined };
  const value = threadDefault({
    ...base,
    childGoal: "Look into x",
    runtime: { ...runtime, settings },
  });
  expect(value.thinkingLevel).toBeUndefined();
});

test("Default for the effort stores and shows the level the driver set", async () => {
  const owned = ownerWith({ models: [], thinkingLevel: "xhigh" }, []);
  await owned.choose("effort");
  expect(owned.config()).toMatchObject({ thinkingLevel: "high" });
  expect(JSON.stringify(owned.transcript())).toContain("Thinking set to Default (high)");
});

test("Default uses the saved billing type of the default model", () => {
  const saved = {
    ...base,
    runtime: { ...runtime, settings: { ...runtime.settings, defaultBilling: "api" as const } },
  };
  expect(threadDefault({ ...saved, workspace: undefined }).models).toEqual([
    { provider: "anthropic", modelId: "claude-haiku-4-5", billing: "api" },
  ]);
  expect(threadDefault(saved).models).toEqual(threadDefault(base).models);
});

test("a role thread starts on its role model", () => {
  const model = (providerId: string, modelId: string) => ({ available: true, providerId, modelId });
  const facts = {
    ...base,
    runtime: {
      ...runtime,
      models: [
        model("anthropic", "claude-haiku-4-5"),
        model("claude-bridge", "claude-opus-5-6"),
        { ...model("openai-codex", "gpt-6.2-sol"), available: false },
      ],
    } as unknown as RuntimeSnapshot,
  };
  const opus = { provider: "claude-bridge", modelId: "claude-opus-5-6", billing: "plan" };
  expect(roleStartModel(facts)).toEqual(opus);
  expect(roleStartModel({ ...facts, childGoal: REVIEWER })).toEqual(opus);
  expect(roleStartModel({ ...facts, childGoal: "Look something up" })).toBeUndefined();
  expect(roleStartModel({ ...facts, workspace: { ...worktree, freeform: true } })).toBeUndefined();
  // No role model is available, so the thread starts as before.
  expect(roleStartModel(base)).toBeUndefined();
});
