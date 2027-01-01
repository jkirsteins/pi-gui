import { expect, test } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import { appendAssistantDelta } from "../../electron/conversation/app-store-timeline";
import { createConversationOwner } from "../../electron/conversation/app-store-composer";
import { CardClaims } from "../../electron/conversation/card-claims";
import {
  attachmentsToSave,
  type UnsentMessages,
} from "../../electron/conversation/unsent-messages";

const sessionRef: SessionRef = { workspaceId: "ws", sessionId: "sess" };

interface DriverCall {
  readonly kind: "send" | "queue" | "unarchive" | "respond";
  readonly restoresArchived?: boolean;
  readonly input?: { text?: string; literal?: boolean; attachments?: readonly unknown[] };
  readonly messages?: readonly {
    text: string;
    mode: string;
    literal?: boolean;
    attachments?: readonly unknown[];
  }[];
  readonly response?: unknown;
}

function deliveryHost(options: { archived: boolean; status: "idle" | "running" }) {
  const calls: DriverCall[] = [];
  const sessionErrors: string[] = [];
  const host = {
    initialize: async () => undefined,
    conversationState: {
      transcriptCache: new Map<string, readonly unknown[]>(),
      activeAssistantMessageBySession: new Map<string, string>(),
      sessionErrorsBySession: new Map<string, string>(),
      composerDraftsBySession: new Map<string, string>(),
      composerAttachmentsBySession: new Map<string, readonly unknown[]>(),
      unsentMessagesBySession: new Map() as UnsentMessages,
      loadedTranscriptKeys: new Set<string>(["ws:sess"]),
      sessionCommandsBySession: new Map<string, readonly unknown[]>(),
    },
    driver: {
      sendUserMessage: async (
        _ref: SessionRef,
        input: {
          restoresArchived?: boolean;
          text?: string;
          literal?: boolean;
          attachments?: readonly unknown[];
        },
      ) => {
        calls.push({ kind: "send", restoresArchived: input.restoresArchived, input });
      },
      replaceQueuedMessages: async (
        _ref: SessionRef,
        messages: readonly {
          text: string;
          mode: string;
          literal?: boolean;
          attachments?: readonly unknown[];
        }[],
        driverOptions?: { restoresArchived?: boolean },
      ) => {
        calls.push({ kind: "queue", restoresArchived: driverOptions?.restoresArchived, messages });
      },
      unarchiveSession: async () => {
        calls.push({ kind: "unarchive" });
      },
    },
    ensureSessionReady: async () => undefined,
    runtimeForWorkspace: () => undefined,
    sessionFromState: () => ({
      updatedAt: "2026-09-21T00:00:00.000Z",
      title: "Target",
      status: options.status,
      ...(options.archived ? { archivedAt: "2026-09-21T00:00:00.000Z" } : {}),
    }),
    hasPendingQuestion: () => false,
    pendingDialog: (_ref: SessionRef, requestId: string) =>
      requestId === "r"
        ? { kind: "select" as const, requestId: "r", title: "Pick", options: ["A", "B"] }
        : undefined,
    cardClaims: new CardClaims(),
    sendHostUiResponse: async (_ref: SessionRef, response: unknown) => {
      calls.push({ kind: "respond", response });
    },
    getQueuedComposerMessages: (): readonly unknown[] => [],
    passTurnGate: () => Promise.resolve(),
    waitForStartingPrompt: () => Promise.resolve(),
    isThreadPaused: () => false,
    isStoppedForBilling: () => false,
    hasRestoredCard: () => false,
    diskLevel: () => "normal" as const,
    releaseTurn: () => undefined,
    consumeInterruptedRun: () => false,
    noteQueuedTurn: () => undefined,
    getQueuedComposerEditState: () => undefined,
    setQueuedComposerEditState: () => undefined,
    persistComposerAttachments: async (_key: string, _attachments: readonly unknown[]) => undefined,
    persistUiState: async () => undefined,
    unsentMessageTaken: async () => undefined,
    saveUnsentBeforeSend: async () => undefined,
    clearConversationError: () => undefined,
    closePendingQuestions: async () => undefined,
    closeQuestionsForStop: async () => undefined,
    recordUserMessageRecency: () => true,
    publishSelectedTranscriptFor: () => undefined,
    publishComposerAttachments: () => undefined,
    setComposerDraftForSession: () => undefined,
    refreshState: async () => ({}) as never,
    withSessionError: async (_ref: SessionRef, error: unknown) => {
      sessionErrors.push(error instanceof Error ? error.message : String(error));
      return {} as never;
    },
    withError: async () => ({}) as never,
    emit: () => ({}) as never,
  };
  return { host, calls, sessionErrors };
}

test("a failed queue write on a running thread keeps the reply as failed and removes its row", async () => {
  const { host } = deliveryHost({ archived: false, status: "running" });
  const key = "ws:sess";
  host.conversationState.composerDraftsBySession.set(key, "my reply");
  host.hasPendingQuestion = () => true;
  host.driver.replaceQueuedMessages = async () => {
    throw new Error("runtime went away");
  };
  const owner = createConversationOwner(host as never);
  await owner.submitComposer(sessionRef, "my reply", { messageId: `m-${"1".repeat(32)}` });
  expect(host.conversationState.unsentMessagesBySession.get(key)).toMatchObject([
    { text: "my reply", reason: "runtime went away" },
  ]);
  expect(host.conversationState.composerDraftsBySession.get(key) ?? "").toBe("");
  expect(host.conversationState.transcriptCache.get(key) ?? []).toEqual([]);
});

test("a refused message whose save fails is still a failed message with its image", async () => {
  const { host } = deliveryHost({ archived: false, status: "idle" });
  const key = "ws:sess";
  const { composerAttachmentsBySession, unsentMessagesBySession } = host.conversationState;
  const image = { id: "i1", kind: "image", name: "a.png", mimeType: "image/png", data: "AA==" };
  composerAttachmentsBySession.set(key, [image]);
  const writes: string[][] = [];
  host.persistComposerAttachments = async (_key, attachments) => {
    const saved = attachmentsToSave(attachments as never, unsentMessagesBySession.get(key));
    writes.push(saved.map((attachment) => attachment.id));
    return undefined;
  };
  host.persistUiState = async () => {
    throw new Error("disk full");
  };
  host.driver.sendUserMessage = async () => {
    throw new Error("No API key");
  };
  host.saveUnsentBeforeSend = async () => {
    await host.persistComposerAttachments(key, composerAttachmentsBySession.get(key) ?? []);
  };
  const owner = createConversationOwner(host as never);
  await owner.submitComposer(sessionRef, "with picture", { messageId: `m-${"2".repeat(32)}` });
  expect(unsentMessagesBySession.get(key)).toMatchObject([
    { text: "with picture", reason: "No API key", attachments: [{ id: "i1" }] },
  ]);
  expect(composerAttachmentsBySession.get(key) ?? []).toEqual([]);
  expect(writes.length).toBeGreaterThan(0);
  expect(writes.filter((ids) => !ids.includes("i1"))).toEqual([]);
});

for (const [name, status, retry] of [
  ["a sent message", "idle", false],
  ["a queued message", "running", false],
  ["a Retry", "idle", true],
] as const) {
  test(`${name} is saved before pi gets it`, async () => {
    const { host, calls } = deliveryHost({ archived: false, status });
    const messageId = `m-${"4".repeat(32)}`;
    if (retry) {
      host.conversationState.unsentMessagesBySession.set("ws:sess", [
        { id: messageId, text: "keep me", reason: "disk full", attachments: [] },
      ]);
    }
    Object.assign(host.driver, { hasUserMessage: async () => false });
    let saved!: () => void;
    let saving = "";
    host.saveUnsentBeforeSend = () => {
      const { unsentMessagesBySession } = host.conversationState;
      saving = unsentMessagesBySession.get("ws:sess")?.[0]?.text ?? "";
      return new Promise((resolve) => {
        saved = () => resolve(undefined);
      });
    };
    const owner = createConversationOwner(host as never);
    const sending = owner.submitComposer(sessionRef, "keep me", { messageId, retry });
    await expect.poll(() => saving).toBe("keep me");
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(calls).toEqual([]);
    saved();
    await sending;
    expect(calls).toHaveLength(1);
  });
}

test("an image pasted while a queued message is saved stays in the composer", async () => {
  const { host } = deliveryHost({ archived: false, status: "running" });
  const pasted = {
    id: "pasted",
    kind: "image",
    name: "p.png",
    mimeType: "image/png",
    data: "AA==",
  };
  host.saveUnsentBeforeSend = async () => {
    await Promise.resolve();
    host.conversationState.composerAttachmentsBySession.set("ws:sess", [pasted as never]);
  };
  let written: readonly unknown[] = [];
  host.persistComposerAttachments = async (_key, attachments) => {
    written = attachments;
  };
  const owner = createConversationOwner(host as never);
  await owner.submitComposer(sessionRef, "keep me", { messageId: `m-${"5".repeat(32)}` });
  expect(written).toEqual([pasted]);
});

for (const queueFails of [false, true]) {
  const outcome = queueFails ? "fails" : "takes the message";
  test(`a busy refusal leaves the next draft alone when the queue ${outcome}`, async () => {
    const { host, calls } = deliveryHost({ archived: false, status: "idle" });
    const { composerDraftsBySession, composerAttachmentsBySession, unsentMessagesBySession } =
      host.conversationState;
    const image = (id: string) =>
      ({ id, kind: "image", name: `${id}.png`, mimeType: "image/png", data: "AA==" }) as const;
    const messageId = `m-${"6".repeat(32)}`;
    composerAttachmentsBySession.set("ws:sess", [image("sent")]);
    let typed = false;
    host.saveUnsentBeforeSend = async () => {
      await Promise.resolve();
      if (typed) return;
      typed = true;
      composerDraftsBySession.set("ws:sess", "next draft");
      composerAttachmentsBySession.set("ws:sess", [image("pasted")]);
    };
    host.driver.sendUserMessage = async () => {
      throw Object.assign(new Error("Session is already streaming"), { code: "SESSION_BUSY" });
    };
    if (queueFails) {
      host.driver.replaceQueuedMessages = async () => {
        throw new Error("the queue refused it");
      };
    }
    let written: readonly unknown[] | undefined;
    host.persistComposerAttachments = async (_key, attachments) => {
      written = attachments;
    };
    const owner = createConversationOwner(host as never);
    await owner.submitComposer(sessionRef, "keep me", { messageId });
    expect(composerDraftsBySession.get("ws:sess")).toBe("next draft");
    expect(composerAttachmentsBySession.get("ws:sess")).toEqual([image("pasted")]);
    if (queueFails) {
      expect(unsentMessagesBySession.get("ws:sess")).toMatchObject([
        {
          id: messageId,
          text: "keep me",
          reason: "the queue refused it",
          attachments: [{ id: "sent" }],
        },
      ]);
    } else {
      expect(calls).toMatchObject([
        { kind: "queue", messages: [{ text: "keep me", attachments: [{ name: "sent.png" }] }] },
      ]);
      expect(written).toEqual([image("pasted")]);
    }
  });
}

test("a busy refusal of a queued message's edit leaves the next draft alone", async () => {
  const { host, calls } = deliveryHost({ archived: false, status: "idle" });
  const { composerDraftsBySession } = host.conversationState;
  const queued = { id: "queued", text: "old text", mode: "followUp", attachments: [] };
  host.getQueuedComposerMessages = () => [queued];
  host.getQueuedComposerEditState = () => ({ messageId: "queued" }) as never;
  host.driver.sendUserMessage = async () => {
    composerDraftsBySession.set("ws:sess", "next draft");
    throw Object.assign(new Error("Session is already streaming"), { code: "SESSION_BUSY" });
  };
  const owner = createConversationOwner(host as never);
  await owner.submitComposer(sessionRef, "new text", { messageId: `m-${"7".repeat(32)}` });
  expect(calls).toMatchObject([{ kind: "queue", messages: [{ id: "queued", text: "new text" }] }]);
  expect(composerDraftsBySession.get("ws:sess")).toBe("next draft");
});

test("a failed edit or command loses no text and no image", async () => {
  const key = "ws:sess";
  const image = (id: string) =>
    ({ id, kind: "image", name: `${id}.png`, mimeType: "image/png", data: "AA==" }) as const;
  const composerHost = (status: "idle" | "running", draft: string, attached: string) => {
    const { host } = deliveryHost({ archived: false, status });
    const { composerDraftsBySession, composerAttachmentsBySession } = host.conversationState;
    composerDraftsBySession.set(key, draft);
    composerAttachmentsBySession.set(key, [image(attached)]);
    const saved = { attachments: [] as readonly unknown[] };
    Object.assign(host.conversationState, { endedComposerEditsBySession: new Map() });
    host.persistComposerAttachments = async (_key, attachments) => {
      saved.attachments = attachments;
    };
    Object.assign(host, {
      setComposerDraftForSession: (_ref: SessionRef, text: string) => {
        composerDraftsBySession.set(key, text);
      },
      runtimeAcceptsCommands: () => true,
      getLearnedRuntimeCommandCompatibility: () => undefined,
      beginRuntimeCommandExecution: () => undefined,
      finishRuntimeCommandExecution: () => undefined,
    });
    const attach = (id: string) =>
      composerAttachmentsBySession.set(key, [
        ...(composerAttachmentsBySession.get(key) ?? []),
        image(id),
      ]);
    const held = () => ({
      draft: composerDraftsBySession.get(key),
      attachments: composerAttachmentsBySession.get(key),
      saved: saved.attachments,
    });
    return { host, composerDraftsBySession, attach, held };
  };

  const edit = composerHost("running", "edited", "queued-image");
  let editState: unknown = {
    messageId: "queued",
    queuedText: "queued",
    queuedAttachmentIds: ["queued-image"],
    restoreDraft: "draft",
    restoreAttachments: [image("draft-image")],
  };
  edit.host.getQueuedComposerMessages = () => [
    { id: "queued", text: "queued", mode: "followUp", attachments: [image("queued-image")] },
  ];
  edit.host.getQueuedComposerEditState = () => editState as never;
  edit.host.setQueuedComposerEditState = ((_ref: SessionRef, state: unknown) => {
    editState = state;
  }) as never;
  edit.host.driver.replaceQueuedMessages = async () => {
    edit.attach("added-image");
    throw new Error("the queue refused it");
  };
  await createConversationOwner(edit.host as never).submitComposer(sessionRef, "edited", {
    messageId: `m-${"8".repeat(32)}`,
    editedMessageId: "queued",
  });
  const all = [image("queued-image"), image("draft-image"), image("added-image")];
  expect(edit.held()).toEqual({ draft: "edited\n\ndraft", attachments: all, saved: all });
  expect(editState).toBeUndefined();

  const command = composerHost("idle", "/deploy", "sent-image");
  command.host.conversationState.sessionCommandsBySession.set(key, [
    { name: "deploy", source: "extension" },
  ]);
  command.host.driver.sendUserMessage = async () => {
    command.composerDraftsBySession.set(key, "typed");
    command.attach("added-image");
    throw new Error("the command failed");
  };
  await createConversationOwner(command.host as never).submitComposer(sessionRef, "/deploy", {
    messageId: `m-${"9".repeat(32)}`,
  });
  const both = [image("sent-image"), image("added-image")];
  expect(command.held()).toEqual({ draft: "/deploy\n\ntyped", attachments: both, saved: both });

  const shell = composerHost("idle", "!ls", "one");
  shell.host.driver.sendUserMessage = async () => {
    shell.host.conversationState.composerAttachmentsBySession.set(key, [image("later")]);
    throw new Error("the shell command failed");
  };
  await createConversationOwner(shell.host as never).submitComposer(sessionRef, "!ls", {
    messageId: `m-${"7".repeat(32)}`,
  });
  expect(shell.held()).toMatchObject({ draft: "!ls", attachments: [image("later")] });
});

test("a failure after the thread was removed is not kept", async () => {
  const { host } = deliveryHost({ archived: false, status: "idle" });
  const { unsentMessagesBySession } = host.conversationState;
  let writes = 0;
  host.persistComposerAttachments = async () => {
    writes += 1;
    return undefined;
  };
  host.driver.sendUserMessage = async () => {
    // What removing the thread does: it leaves the state, with its unsent messages.
    host.sessionFromState = () => undefined as never;
    unsentMessagesBySession.clear();
    writes = 0;
    throw new Error("The thread was removed");
  };
  const owner = createConversationOwner(host as never);
  await owner.submitComposer(sessionRef, "too late", { messageId: `m-${"3".repeat(32)}` });
  expect([...unsentMessagesBySession]).toEqual([]);
  expect(writes).toBe(0);
});

test("a follow-up queued after a busy refusal keeps the streaming reply in one row", async () => {
  const { host, calls } = deliveryHost({ archived: false, status: "idle" });
  const { transcriptCache, activeAssistantMessageBySession } = host.conversationState;
  appendAssistantDelta(
    transcriptCache as never,
    activeAssistantMessageBySession,
    sessionRef,
    "One assistant ",
  );
  host.driver.sendUserMessage = async () => {
    throw Object.assign(new Error("Session is already streaming"), { code: "SESSION_BUSY" });
  };
  const owner = createConversationOwner(host as never);
  await owner.submitComposer(sessionRef, "follow up after this turn");
  expect(calls.map((entry) => entry.kind)).toEqual(["queue"]);
  appendAssistantDelta(
    transcriptCache as never,
    activeAssistantMessageBySession,
    sessionRef,
    "reply",
  );
  expect(transcriptCache.get("ws:sess")).toMatchObject([
    { role: "assistant", text: "One assistant reply" },
  ]);
});

test("idle card text is sent to the driver as literal", async () => {
  const { host, calls } = deliveryHost({ archived: false, status: "idle" });
  const owner = createConversationOwner(host as never);
  await owner.answerQuestionCard(sessionRef, { requestId: "r", text: "!ls" });
  expect(calls.find((call) => call.kind === "respond")?.response).toEqual({
    requestId: "r",
    cancelled: true,
    replied: true,
  });
  const sends = calls.filter((call) => call.kind === "send");
  expect(sends).toHaveLength(1);
  expect(sends[0]?.input).toMatchObject({ text: "!ls", literal: true });
});

test("card text the driver refuses leaves the card unanswered", async () => {
  const { host, calls, sessionErrors } = deliveryHost({ archived: false, status: "running" });
  host.driver.replaceQueuedMessages = async () => {
    throw new Error("the driver refused it");
  };
  const owner = createConversationOwner(host as never);
  await owner.answerQuestionCard(sessionRef, { requestId: "r", option: "A", text: "keep it" });
  expect(calls.filter((call) => call.kind === "respond")).toEqual([]);
  expect(sessionErrors).toEqual(["the driver refused it"]);
});

test("card text is queued literal and ahead of a queued shell command", async () => {
  const { host, calls } = deliveryHost({ archived: false, status: "running" });
  const stamp = "2026-09-21T00:00:00.000Z";
  host.getQueuedComposerMessages = () => [
    {
      id: "shell",
      mode: "followUp",
      text: "!ls",
      attachments: [],
      createdAt: stamp,
      updatedAt: stamp,
    },
  ];
  const owner = createConversationOwner(host as never);
  await owner.answerQuestionCard(sessionRef, { requestId: "r", option: "A", text: "!keep it" });
  const order = calls.map((call) => call.kind);
  expect(order.indexOf("queue")).toBeGreaterThanOrEqual(0);
  expect(order.indexOf("respond")).toBeGreaterThan(order.indexOf("queue"));
  const queued = calls.find((call) => call.kind === "queue")?.messages ?? [];
  expect(queued.map((message) => [message.text, message.mode, message.literal])).toEqual([
    ["!keep it", "steer", true],
    ["!ls", "followUp", undefined],
  ]);
});

test("card text goes ahead of an earlier queued steer", async () => {
  const { host, calls } = deliveryHost({ archived: false, status: "running" });
  const stamp = "2026-09-21T00:00:00.000Z";
  host.getQueuedComposerMessages = () => [
    {
      id: "prior",
      mode: "steer",
      text: "prior steer",
      attachments: [],
      createdAt: stamp,
      updatedAt: stamp,
    },
  ];
  const owner = createConversationOwner(host as never);
  await owner.answerQuestionCard(sessionRef, { requestId: "r", option: "A", text: "card note" });
  const queued = calls.find((call) => call.kind === "queue")?.messages ?? [];
  expect(queued.map((message) => [message.text, message.literal])).toEqual([
    ["card note", true],
    ["prior steer", undefined],
  ]);
});

test("a card that takes a note gets the text, and its files go as the user's message", async () => {
  const file = {
    id: "f1",
    kind: "file",
    name: "notes.txt",
    mimeType: "text/plain",
    fsPath: "/tmp/notes.txt",
  };
  const noteCard = {
    kind: "select" as const,
    requestId: "r",
    title: "Pick",
    options: ["A", "B"],
    takesNote: true,
  };
  const { id: _id, ...sentFile } = file;
  const answer = { requestId: "r", option: "A", text: "why", withAttachments: true };
  const steps = (calls: readonly DriverCall[]) =>
    calls.map((call) =>
      call.kind === "respond"
        ? ["respond", call.response]
        : [
            call.kind,
            call.kind === "queue"
              ? (call.messages ?? []).map((m) => [m.text, m.literal, m.attachments])
              : [call.input?.text, call.input?.literal, call.input?.attachments],
          ],
    );
  const prepare = (status: "idle" | "running") => {
    const made = deliveryHost({ archived: false, status });
    made.host.pendingDialog = () => noteCard as never;
    made.host.conversationState.composerAttachmentsBySession.set("ws:sess", [file]);
    return made;
  };

  const running = prepare("running");
  await createConversationOwner(running.host as never).answerQuestionCard(
    sessionRef,
    answer,
    sessionRef,
  );
  expect(steps(running.calls)).toEqual([
    ["queue", [["", true, [sentFile]]]],
    ["respond", { requestId: "r", value: "A", note: "why" }],
  ]);
  expect(running.calls.find((call) => call.kind === "queue")?.messages?.[0]?.mode).toBe("steer");
  expect(
    running.host.conversationState.composerAttachmentsBySession.get("ws:sess"),
  ).toBeUndefined();

  const idle = prepare("idle");
  await createConversationOwner(idle.host as never).answerQuestionCard(
    sessionRef,
    answer,
    sessionRef,
  );
  expect(steps(idle.calls)).toEqual([
    ["respond", { requestId: "r", value: "A", note: "why" }],
    ["send", ["", true, [sentFile]]],
  ]);
  expect(idle.host.conversationState.composerAttachmentsBySession.get("ws:sess")).toBeUndefined();

  const refused = prepare("running");
  refused.host.driver.replaceQueuedMessages = async () => {
    throw new Error("the driver refused it");
  };
  await createConversationOwner(refused.host as never).answerQuestionCard(
    sessionRef,
    answer,
    sessionRef,
  );
  expect(refused.calls.filter((call) => call.kind === "respond")).toEqual([]);
  expect(refused.host.conversationState.composerAttachmentsBySession.get("ws:sess")).toEqual([
    file,
  ]);
});

test("an idle card reply that starts with ! keeps its files", async () => {
  const { host, calls } = deliveryHost({ archived: false, status: "idle" });
  const sentFile = {
    kind: "file",
    name: "notes.txt",
    mimeType: "text/plain",
    fsPath: "/tmp/notes.txt",
  };
  host.conversationState.composerAttachmentsBySession.set("ws:sess", [{ id: "f1", ...sentFile }]);
  await createConversationOwner(host as never).answerQuestionCard(
    sessionRef,
    { requestId: "r", text: "!literal reply", withAttachments: true },
    sessionRef,
  );
  expect(host.conversationState.composerAttachmentsBySession.get("ws:sess")).toBeUndefined();
  expect(calls.find((call) => call.kind === "send")?.input).toMatchObject({
    text: "!literal reply",
    literal: true,
    attachments: [sentFile],
  });
});

test("an answered draft is cleared only while main still holds it", async () => {
  const { host } = deliveryHost({ archived: false, status: "idle" });
  const drafts = host.conversationState.composerDraftsBySession;
  Object.assign(host, {
    schedulePersistUiState: () => undefined,
    setComposerDraftForSession: (ref: SessionRef, draft: string) => {
      const key = `${ref.workspaceId}:${ref.sessionId}`;
      if (draft === "") drafts.delete(key);
      else drafts.set(key, draft);
    },
  });
  const owner = createConversationOwner(host as never);
  drafts.set("ws:sess", "first answer");
  await owner.clearAnsweredComposerDraft(sessionRef, "first answer");
  expect(drafts.get("ws:sess")).toBeUndefined();
  drafts.set("ws:sess", "new reply");
  await owner.clearAnsweredComposerDraft(sessionRef, "first answer");
  expect(drafts.get("ws:sess")).toBe("new reply");
});
