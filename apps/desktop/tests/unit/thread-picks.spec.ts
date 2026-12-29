import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import { sessionKey } from "@pi-gui/session-driver";
import { picksOf, withPick, type PickerKind } from "../../contracts/extension-flags";
import { createConversationOwner } from "../../electron/conversation/app-store-composer";
import { readPersistedUiState } from "../../electron/persistence/app-store-persistence";

function pickHost(driver: Record<string, unknown> = {}) {
  const flags = new Map<string, Record<string, boolean | string>>();
  const host = {
    initialize: async () => undefined,
    conversationState: {
      transcriptCache: new Map<string, unknown[]>(),
      activeAssistantMessageBySession: new Map<string, string>(),
      sessionConfigBySession: new Map<string, unknown>(),
      sessionErrorsBySession: new Map<string, string>(),
      composerDraftsBySession: new Map<string, string>(),
      composerAttachmentsBySession: new Map<string, readonly unknown[]>(),
      endedComposerEditsBySession: new Map<string, unknown>(),
      loadedTranscriptKeys: new Set<string>(),
      sessionCommandsBySession: new Map<string, readonly unknown[]>(),
    },
    driver: {
      setSessionModel: async () => undefined,
      setSessionThinkingLevel: async () => undefined,
      ...driver,
    },
    picksOf: (ref: SessionRef) => picksOf(flags.get(sessionKey(ref))),
    threadDefault: () => ({
      models: [{ provider: "anthropic", modelId: "claude-default" }],
      thinkingLevel: "high",
    }),
    recordPick: (ref: SessionRef, picker: PickerKind, value: boolean | string | undefined) => {
      flags.set(sessionKey(ref), withPick(flags.get(sessionKey(ref)), picker, value));
    },
    ensureSessionReady: async () => undefined,
    runtimeForWorkspace: () => undefined,
    runtimeAcceptsCommands: () => true,
    sessionFromState: () => ({
      updatedAt: "2026-09-21T00:00:00.000Z",
      title: "Target",
      status: "idle",
    }),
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
    publishSelectedTranscriptFor: () => undefined,
    publishComposerAttachments: () => undefined,
    setComposerDraftForSession: () => undefined,
    applyLocalSessionUpdate: () => undefined,
    schedulePersistUiState: () => undefined,
    clearConversationError: () => undefined,
    refreshState: async () => ({}) as never,
    withErrorHandling: (fn: () => Promise<unknown>) => fn(),
    withSessionError: async (_ref: SessionRef, error: unknown) => {
      throw error;
    },
    withError: async (error: unknown) => {
      throw error;
    },
    emit: () => ({}) as never,
  };
  const picks = (ref: SessionRef) => picksOf(flags.get(sessionKey(ref)));
  return { owner: createConversationOwner(host as never), picks };
}

const thread = (sessionId: string): SessionRef => ({ workspaceId: "ws", sessionId });

test("each way to pick is recorded", async () => {
  const { owner, picks } = pickHost();
  const picker = thread("picker-model");
  await owner.setSessionModel(picker, "anthropic", "claude-x");
  const phone = thread("phone-model");
  await owner.setSessionModelFromPhone(phone, "anthropic", "claude-x");
  const typed = thread("typed-model");
  await owner.submitComposer(typed, "/model anthropic claude-x");
  for (const ref of [picker, phone, typed]) {
    expect(picks(ref), ref.sessionId).toEqual({ model: true });
  }

  const effortPicker = thread("picker-effort");
  await owner.setSessionThinkingLevel(effortPicker, "low");
  const effortPhone = thread("phone-effort");
  await owner.setSessionThinkingLevelFromPhone(effortPhone, "low");
  const effortTyped = thread("typed-effort");
  await owner.submitComposer(effortTyped, "/thinking low");
  for (const ref of [effortPicker, effortPhone, effortTyped]) {
    expect(picks(ref), ref.sessionId).toEqual({ model: false, effort: "low" });
  }
});

const OLD_STATE = `{
  "version": 19,
  "composerDraft": "",
  "extensionFlagsBySession": {
    "ws:plain": { "some-flag": true },
    "ws:picked": { "pi-gui-model-picked": true, "pi-gui-effort-picked": "low" }
  }
}`;

test("a thread from before this change keeps only the picks its start flags recorded", async () => {
  const dir = await mkdtemp(join(tmpdir(), "thread-picks-"));
  try {
    const file = join(dir, "ui-state.json");
    await writeFile(file, OLD_STATE);
    const flags = (await readPersistedUiState(file)).extensionFlagsBySession ?? {};
    expect(picksOf(flags["ws:plain"])).toEqual({ model: false });
    expect(picksOf(flags["ws:picked"])).toEqual({ model: true, effort: "low" });
    expect(picksOf(flags["ws:absent"])).toEqual({ model: false });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a model change keeps a picked effort", async () => {
  let effort = "";
  const { owner, picks } = pickHost({
    // Like the real driver after a model without thinking levels: the effort is the settings one.
    setSessionModel: async () => {
      effort = "medium";
    },
    setSessionThinkingLevel: async (_ref: SessionRef, level: string) => {
      effort = level;
    },
  });
  const ref = thread("kept-effort");
  await owner.setSessionThinkingLevel(ref, "low");

  await owner.setSessionDefault(ref, "model");
  expect(effort).toBe("low");
  expect(picks(ref)).toEqual({ model: false, effort: "low" });
  await owner.setSessionModel(ref, "anthropic", "claude-x");
  expect(effort).toBe("low");
  expect(picks(ref)).toEqual({ model: true, effort: "low" });

  await owner.setSessionModel(thread("no-effort"), "anthropic", "claude-x");
  expect(effort).toBe("medium");
});
