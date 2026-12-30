import { join } from "node:path";
import { createJiti } from "jiti";
import { expect, test } from "@playwright/test";
import {
  QUEUED_MESSAGE_GONE_ERROR,
  type SessionDriverEvent,
  type SessionQueuedMessage,
  type SessionRef,
} from "@pi-gui/session-driver";
import type { ComposerAttachment, QueuedComposerMessage } from "../../contracts/desktop-state";
import { createConversationOwner } from "../../electron/conversation/app-store-composer";
import { appendQueuedUserMessage } from "../../electron/conversation/app-store-timeline";
import type { SessionStateMap as StateMap } from "../../electron/conversation/session-state-map";

const ref: SessionRef = { workspaceId: "ws", sessionId: "thread" };
const key = "ws:thread";
const id = `m-${"a".repeat(32)}`;

const image = (name: string): ComposerAttachment => ({
  kind: "image",
  id: name,
  name: `${name}.png`,
  mimeType: "image/png",
  data: "AAAA",
});

const queuedMessage: QueuedComposerMessage = {
  id,
  mode: "followUp",
  text: "queued",
  attachments: [image("Q")],
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
};

/** The parts of the real store the test calls. */
interface Store {
  conversationOwner: ReturnType<typeof createConversationOwner>;
  getQueuedComposerMessages(ref: SessionRef): readonly QueuedComposerMessage[];
  getQueuedComposerEditState(ref: SessionRef): unknown;
  setQueuedComposerEditState(ref: SessionRef, edit: unknown): void;
  handleSessionEvent(event: SessionDriverEvent): Promise<void>;
  updateQueuedComposerMessages(ref: SessionRef, messages: readonly SessionQueuedMessage[]): void;
}

// jiti, because these modules load the ESM driver package. Uncached, so later specs do not get its copies.
const load = <T>(path: string) =>
  createJiti(__filename, { moduleCache: false }).import(
    join(__dirname, "../../electron", path),
  ) as Promise<T>;

/** A running thread with the draft "earlier" and an open edit of the queued message "queued". */
async function conversation() {
  const { DesktopAppStore } = await load<{ DesktopAppStore: { prototype: object } }>(
    "application/app-store.ts",
  );
  const { SessionStateMap } = await load<{ SessionStateMap: new () => StateMap }>(
    "conversation/session-state-map.ts",
  );
  const state = new SessionStateMap();
  let status: "idle" | "running" = "running";
  const driverCalls: SessionQueuedMessage[][] = [];
  const sent: string[] = [];
  const errors: unknown[] = [];
  let refuse = false;
  let whileReadying: (() => Promise<void>) | undefined;
  let whileRenaming: (() => Promise<void>) | undefined;
  const renames: string[] = [];
  const store = Object.assign(Object.create(DesktopAppStore.prototype) as Store, {
    sessionState: state,
    state: { mergeQueue: [], workspaces: [] },
    threadPauses: { holdsSavedQueue: () => false, queueChanged: () => undefined },
    streamingUiPublisher: {
      shouldDefer: () => false,
      cancel: () => undefined,
      observe: () => undefined,
    },
    runtimeByWorkspace: new Map(),
    orchestrationOwner: {
      handleChildSessionEvent: () => undefined,
      hasOrchestrationChildSession: () => false,
      hasOrchestrationParentSession: () => false,
    },
    applyExtensionUiOnlyEvent: async () => false,
    sessionFromState: () => ({ status }),
    markSessionViewedIfActivelyViewed: () => undefined,
    syncDerivedSessionState: (next: unknown) => next,
    schedulePersistUiState: () => undefined,
    emit: () => ({}),
    publishSelectedTranscriptFor: () => undefined,
    emitSessionEvent: async () => undefined,
  });
  const host = {
    initialize: async () => undefined,
    conversationState: state,
    driver: {
      renameSession: async (_ref: SessionRef, title: string) => {
        renames.push(title);
        await whileRenaming?.();
      },
      cancelCurrentRun: async () => store.updateQueuedComposerMessages(ref, []),
      replaceQueuedMessages: async (_ref: SessionRef, messages: SessionQueuedMessage[]) => {
        if (refuse) throw new Error(QUEUED_MESSAGE_GONE_ERROR);
        driverCalls.push(messages);
      },
      sendUserMessage: async (_ref: SessionRef, input: { text: string }) => {
        sent.push(input.text);
      },
    },
    sessionFromState: () => ({ status }),
    ensureSessionReady: async () => whileReadying?.(),
    getLearnedRuntimeCommandCompatibility: () => undefined,
    clearPendingAutoTitle: () => undefined,
    applyLocalSessionUpdate: () => undefined,
    closeQuestionsForStop: async () => undefined,
    runtimeForWorkspace: () => undefined,
    runtimeAcceptsCommands: () => true,
    waitForStartingPrompt: async () => undefined,
    consumeInterruptedRun: () => false,
    isThreadPaused: () => false,
    isStoppedForBilling: () => false,
    hasRestoredCard: () => false,
    diskLevel: () => "ok",
    hasPendingQuestion: () => false,
    getQueuedComposerMessages: () => store.getQueuedComposerMessages(ref),
    getQueuedComposerEditState: () => store.getQueuedComposerEditState(ref),
    setQueuedComposerEditState: (_ref: SessionRef, edit: unknown) =>
      store.setQueuedComposerEditState(ref, edit),
    setComposerDraftForSession: (_ref: SessionRef, text: string) =>
      state.composerDraftsBySession.set(key, text),
    persistComposerAttachments: async () => undefined,
    publishSelectedTranscriptFor: () => undefined,
    recordUserMessageRecency: () => undefined,
    noteQueuedTurn: () => undefined,
    clearConversationError: () => undefined,
    schedulePersistUiState: () => undefined,
    refreshState: async () => ({}),
    withSessionError: async (_ref: SessionRef, error: unknown) => {
      errors.push(error);
      return {};
    },
    emit: () => ({}),
  };
  const owner = createConversationOwner(host as never);
  store.conversationOwner = owner;

  state.queuedComposerMessagesBySession.set(key, [queuedMessage]);
  state.composerDraftsBySession.set(key, "earlier");
  state.composerAttachmentsBySession.set(key, [image("E")]);
  await owner.editQueuedComposerMessage(ref, id);

  return {
    owner,
    state,
    driverCalls,
    sent,
    errors,
    renames,
    whileReadying: (run: () => Promise<void>) => {
      whileReadying = run;
    },
    whileRenaming: (run: () => Promise<void>) => {
      whileRenaming = run;
    },
    deliverShell: () =>
      store.handleSessionEvent({
        type: "queuedMessageStarted",
        sessionRef: ref,
        timestamp: "2026-12-01T00:00:01.000Z",
        message: { ...queuedMessage, text: "!echo hi", attachments: [] },
      } as SessionDriverEvent),
    refuseQueueChanges: () => {
      refuse = true;
    },
    setStatus: (next: typeof status) => {
      status = next;
    },
    deliver: () =>
      store.handleSessionEvent({
        type: "queuedMessageStarted",
        sessionRef: ref,
        timestamp: "2026-12-01T00:00:01.000Z",
        message: { ...queuedMessage, attachments: [] },
      } as SessionDriverEvent),
    draft: () => state.composerDraftsBySession.get(key),
    attachments: () => (state.composerAttachmentsBySession.get(key) ?? []).map((entry) => entry.id),
  };
}

test("an overtaken edit gives the drafts and attachments back", async () => {
  const unchanged = await conversation();
  await unchanged.deliver();
  expect(unchanged.draft()).toBe("earlier");
  expect(unchanged.attachments()).toEqual(["E"]);
  expect(unchanged.driverCalls).toHaveLength(0);
  // A late Enter with the unchanged text brings back the earlier draft only.
  await unchanged.owner.submitComposer(ref, "queued", { editedMessageId: id });
  expect(unchanged.draft()).toBe("earlier");
  expect(unchanged.attachments()).toEqual(["E"]);
  expect([unchanged.driverCalls, unchanged.sent]).toEqual([[], []]);

  const changed = await conversation();
  changed.state.composerDraftsBySession.set(key, "changed");
  changed.state.composerAttachmentsBySession.set(key, [image("Q"), image("N")]);
  await changed.deliver();
  expect(changed.draft()).toBe("changed\n\nearlier");
  expect(changed.attachments()).toEqual(["E", "N"]);

  const refused = await conversation();
  appendQueuedUserMessage(refused.state.transcriptCache, ref, {
    ...queuedMessage,
    attachments: [],
  });
  refused.refuseQueueChanges();
  await refused.owner.submitComposer(ref, "changed", {
    deliverAs: "steer",
    editedMessageId: id,
  });
  expect(refused.draft()).toBe("changed\n\nearlier");
  expect(refused.attachments()).toEqual(["E"]);
  expect(refused.errors).toEqual([]);
  expect(refused.state.transcriptCache.get(key)).toMatchObject([{ text: "queued" }]);
  expect([refused.driverCalls, refused.sent]).toEqual([[], []]);

  const late = await conversation();
  await late.deliver();
  late.setStatus("idle");
  await late.owner.submitComposer(ref, "changed", { editedMessageId: id });
  expect(late.draft()).toBe("changed\n\nearlier");
  expect([late.driverCalls, late.sent]).toEqual([[], []]);

  const spaced = await conversation();
  spaced.state.composerDraftsBySession.set(key, "  queued");
  await spaced.deliver();
  expect(spaced.draft()).toBe("earlier");

  const command = await conversation();
  command.whileReadying(command.deliver);
  await command.owner.submitComposer(ref, "/name New Title", { editedMessageId: id });
  expect(command.renames).toEqual([]);
  expect(command.draft()).toBe("/name New Title\n\nearlier");

  // The delivery lands at any step around the check: the command runs before it, or not at all.
  for (let steps = 0; steps <= 8; steps += 1) {
    const racing = await conversation();
    let delivery: Promise<void> | undefined;
    racing.whileReadying(async () => {
      delivery = (async () => {
        for (let step = 0; step < steps; step += 1) await Promise.resolve();
        await racing.deliver();
      })();
    });
    await racing.owner.submitComposer(ref, "/name New Title", { editedMessageId: id });
    await delivery;
    expect([racing.renames, racing.draft()], `${steps} steps`).toEqual(
      racing.renames.length === 0 ? [[], "/name New Title\n\nearlier"] : [["New Title"], "earlier"],
    );
  }

  const during = await conversation();
  during.whileRenaming(during.deliver);
  await during.owner.submitComposer(ref, "/name New Title", { editedMessageId: id });
  expect([during.renames, during.draft()]).toEqual([["New Title"], "earlier"]);

  const failed = await conversation();
  failed.whileRenaming(async () => {
    await failed.deliver();
    throw new Error("rename failed");
  });
  await failed.owner
    .submitComposer(ref, "/name New Title", { editedMessageId: id })
    .catch(() => undefined);
  expect(failed.draft()).toBe("/name New Title\n\nearlier");

  const shell = await conversation();
  await shell.deliverShell();
  expect(shell.draft()).toBe("earlier");
  expect(shell.attachments()).toEqual(["E"]);
  expect(shell.state.transcriptCache.get(key) ?? []).toEqual([]);
});

test("after Stop, Enter sends the text of the open edit", async () => {
  const stopped = await conversation();
  await stopped.owner.cancelCurrentRun(ref);
  stopped.setStatus("idle");
  await stopped.owner.submitComposer(ref, "changed", { editedMessageId: id });
  expect(stopped.sent).toEqual(["changed"]);
});

test("after a delivery and Stop, a late Enter sends nothing", async () => {
  const stopped = await conversation();
  await stopped.deliver();
  await stopped.owner.cancelCurrentRun(ref);
  stopped.setStatus("idle");
  await stopped.owner.submitComposer(ref, "changed", { editedMessageId: id });
  expect(stopped.sent).toEqual([]);
});
