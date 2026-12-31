import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import { sessionKey } from "@pi-gui/session-driver";
import { picksOf, withPick, type PickerKind } from "../../contracts/extension-flags";
import { createConversationOwner } from "../../electron/conversation/app-store-composer";
import { readPersistedUiState } from "../../electron/persistence/app-store-persistence";

function pickHost(driver: Record<string, unknown> = {}, defaults: object = {}) {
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
      setSessionModel: async (_ref: SessionRef, selection: object) => selection,
      setSessionThinkingLevel: async (_ref: SessionRef, level: string | undefined) => level,
      ...driver,
    },
    picksOf: (ref: SessionRef) => picksOf(flags.get(sessionKey(ref))),
    threadDefault: () => ({
      models: [{ provider: "anthropic", modelId: "claude-default" }],
      thinkingLevel: "high",
      ...defaults,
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
    isStoppedForBilling: () => false,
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
    // Like the real driver after a model without thinking levels: without one, the settings effort.
    setSessionModel: async (
      _ref: SessionRef,
      selection: object,
      options: { thinkingLevel?: string },
    ) => {
      effort = options.thinkingLevel ?? "medium";
      return selection;
    },
    setSessionThinkingLevel: async (_ref: SessionRef, level: string) => {
      effort = level;
      return level;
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

/** A driver that holds its first effort call and lists every call it gets. */
function heldEffort() {
  const calls: unknown[] = [];
  let release = (_refusal?: Error) => undefined as void;
  const held = new Promise<void>((done, fail) => {
    release = (refusal) => (refusal ? fail(refusal) : done());
  });
  let first = true;
  const host = pickHost({
    setSessionModel: async (_ref: SessionRef, selection: object, options: object) => {
      calls.push(options);
      return selection;
    },
    setSessionThinkingLevel: async (_ref: SessionRef, level: string | undefined) => {
      calls.push(level);
      if (first) {
        first = false;
        await held;
      }
      return level;
    },
  });
  return { ...host, calls, release: (refusal?: Error) => release(refusal) };
}

const sent = () => new Promise((done) => setTimeout(done, 20));
const ref = thread("held");
const pickModel = (owner: ReturnType<typeof pickHost>["owner"]) =>
  owner.setSessionModel(ref, "anthropic", "claude-x");

test("a model change sends the effort picked just before it", async () => {
  const { owner, calls, release } = heldEffort();
  const changes = [owner.setSessionThinkingLevel(ref, "low"), pickModel(owner)];
  await sent();
  expect(calls).toEqual(["low", { fallbacks: [], thinkingLevel: "low" }]);
  release();
  await Promise.all(changes);
});

test("a model change sends no effort after the effort went to Default", async () => {
  const { owner, calls, release } = heldEffort();
  const changes = [
    owner.setSessionThinkingLevel(ref, "low"),
    owner.setSessionDefault(ref, "effort"),
    pickModel(owner),
  ];
  await sent();
  expect(calls).toEqual(["low", "high", { fallbacks: [], thinkingLevel: undefined }]);
  release();
  await Promise.all(changes);
});

type Change = "low" | "high" | "a" | "b" | "Default";
// The two changes in the order they start, and the record after each pair of results.
// "start" is the record from before both changes.
type Row = readonly [
  PickerKind,
  boolean,
  Change,
  Change,
  Record<"ok ok" | "ok fail" | "fail ok" | "fail fail", string>,
];
const ORDERS: readonly Row[] = [
  [
    "effort",
    true,
    "low",
    "high",
    { "ok ok": "high", "ok fail": "low", "fail ok": "high", "fail fail": "start" },
  ],
  [
    "effort",
    true,
    "low",
    "low",
    { "ok ok": "low", "ok fail": "low", "fail ok": "low", "fail fail": "start" },
  ],
  [
    "effort",
    true,
    "low",
    "Default",
    { "ok ok": "Default", "ok fail": "low", "fail ok": "Default", "fail fail": "start" },
  ],
  [
    "effort",
    true,
    "Default",
    "low",
    { "ok ok": "low", "ok fail": "Default", "fail ok": "low", "fail fail": "start" },
  ],
  [
    "model",
    true,
    "a",
    "b",
    { "ok ok": "picked", "ok fail": "picked", "fail ok": "picked", "fail fail": "start" },
  ],
  [
    "model",
    true,
    "a",
    "Default",
    { "ok ok": "Default", "ok fail": "picked", "fail ok": "Default", "fail fail": "start" },
  ],
  [
    "model",
    true,
    "Default",
    "a",
    { "ok ok": "picked", "ok fail": "Default", "fail ok": "picked", "fail fail": "start" },
  ],
  // With no usable default model, Default makes no driver call and cannot fail.
  [
    "model",
    false,
    "a",
    "Default",
    { "ok ok": "Default", "ok fail": "-", "fail ok": "Default", "fail fail": "-" },
  ],
  [
    "model",
    false,
    "Default",
    "a",
    { "ok ok": "picked", "ok fail": "Default", "fail ok": "-", "fail fail": "-" },
  ],
];

test("two changes of one picker leave the last accepted one recorded", async () => {
  for (const [picker, hasDefault, first, second, ends] of ORDERS) {
    for (const [results, end] of Object.entries(ends)) {
      if (end === "-") continue;
      for (const start of ["Default", picker === "model" ? "picked" : "medium"]) {
        const row = `${picker}${hasDefault ? "" : " (no default model)"}: ${first} then ${second}, ${results}, from ${start}`;
        const held: ((fails: boolean) => void)[] = [];
        let holding = false;
        const call = <T>(value: T) =>
          holding
            ? new Promise<T>((done, fail) => {
                held.push((fails) => (fails ? fail(new Error("refused")) : done(value)));
              })
            : Promise.resolve(value);
        const { owner, picks } = pickHost(
          {
            setSessionModel: (_ref: SessionRef, selection: object) => call(selection),
            setSessionThinkingLevel: (_ref: SessionRef, level: string) => call(level),
          },
          hasDefault ? undefined : { models: [] },
        );
        const change = (value: string) =>
          value === "Default"
            ? owner.setSessionDefault(ref, picker)
            : picker === "model"
              ? owner.setSessionModel(ref, "anthropic", value)
              : owner.setSessionThinkingLevel(ref, value);
        const record = () => {
          const { model, effort } = picks(ref);
          return picker === "model" ? (model ? "picked" : "Default") : (effort ?? "Default");
        };
        if (start !== "Default") await change(start);
        holding = true;
        const made = Promise.allSettled([change(first), change(second)]);
        await sent();
        const outcomes = results.split(" ");
        const calls = hasDefault
          ? outcomes
          : outcomes.filter((_, i) => [first, second][i] !== "Default");
        expect(held).toHaveLength(calls.length);
        for (const [index, outcome] of calls.entries()) {
          held[index]!(outcome === "fail");
          await sent();
        }
        await made;
        expect(record(), row).toBe(end === "start" ? start : end);
      }
    }
  }
});
