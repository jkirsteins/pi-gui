import { expect, test } from "@playwright/test";
import type {
  Message,
  QueuedMessage,
} from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import {
  QUEUED_MESSAGE_GONE_ERROR,
  type SessionQueuedMessage,
  type SessionRef,
} from "@pi-gui/session-driver";
import type { ComposerAttachment, QueuedComposerMessage } from "../../contracts/desktop-state";
import {
  mergeQueuedComposerMessages,
  toSessionAttachments,
} from "../../electron/application/app-store-utils";
import { createConversationOwner } from "../../electron/conversation/app-store-composer";
import type { QueuedComposerEditState } from "../../electron/conversation/session-state-map";
import { handlePhoneCommand, type PhoneCommandHost } from "../../electron/remote/phone-commands";
import { formatAnnotatedPrompt, queuedPreview } from "../../contracts/annotation-prompt";
import {
  MAX_PLAINTEXT_BYTES,
  messageBytes,
  projectQueue,
  snapshotMessages,
} from "../../electron/remote/phone-projection";
import { PhoneView } from "../../electron/remote/phone-view";
import { fakeClock, fakeHost, session, stateOf } from "./phone-fake-host";

const flush = () => new Promise((resolve) => setImmediate(resolve));

export function queued(
  id: string,
  text: string,
  extra: Partial<QueuedComposerMessage> = {},
): QueuedComposerMessage {
  return {
    id,
    mode: "followUp",
    text,
    attachments: [],
    createdAt: "2026-09-21T12:00:00.000Z",
    updatedAt: "2026-09-21T12:00:00.000Z",
    ...extra,
  };
}

test("queued messages project with the desktop's preview, flags and caps", () => {
  const annotated = formatAnnotatedPrompt([{ quote: "a quote", note: "a note" }], "Look here");
  const long = "x".repeat(3000);
  const attachment = {
    kind: "file",
    name: "a.txt",
    mimeType: "text/plain",
    data: "",
  } as unknown as QueuedComposerMessage["attachments"][number];
  const messages = [
    queued("q1", "Run the tests", { attachments: [attachment, attachment] }),
    queued("q2", "Use X", { mode: "steer" }),
    queued("q3", "!ls"),
    queued("q4", annotated),
    queued("q5", long),
    queued("q6", "six"),
    queued("q7", "seven"),
    queued("q8", "eight"),
    queued("q9", "nine"),
  ];
  const items = projectQueue(messages);
  expect(items.map((item) => item.id)).toEqual(["q1", "q2", "q3", "q4", "q5", "q6", "q7", "q8"]);
  const byId = new Map(items.map((item) => [item.id, item]));
  expect(byId.get("q1")).toMatchObject({
    text: "Run the tests",
    attachments: 2,
    can_steer: true,
    can_edit: true,
  });
  expect(byId.get("q2")?.can_steer).toBeFalsy();
  expect(byId.get("q2")?.can_edit).toBeFalsy();
  expect(items.map((item) => item.steering ?? false)).toEqual(
    items.map((item) => item.id === "q2"),
  );
  expect(byId.get("q3")?.can_steer).toBeFalsy();
  expect(byId.get("q3")?.can_edit).toBeFalsy();
  expect(byId.get("q4")?.text).toBe(queuedPreview(messages[3]!));
  expect(byId.get("q4")?.can_steer).toBe(true);
  expect(byId.get("q4")?.can_edit).toBeFalsy();
  expect(byId.get("q5")?.text).toBe(`${"x".repeat(2048)} [trimmed]`);
  expect(byId.get("q5")?.can_edit).toBeFalsy();
});

test("the phone view sends the open thread's queue and each change to it", async () => {
  const time = fakeClock();
  const sessions = [session("A", "A"), session("B", "B")];
  const fake = fakeHost(stateOf(sessions, { revision: 1 }), time.at);
  fake.queues.set("ws:A", [queued("a1", "first"), queued("a2", "second")]);
  fake.queues.set("ws:B", [queued("b1", "other")]);
  const view = new PhoneView(fake.host, time.clock);
  const last = (): Message => fake.sent[fake.sent.length - 1]!.message;
  const texts = (queue: readonly QueuedMessage[] | undefined) => queue?.map((q) => q.text);

  view.receive({ type: "subscribe", content: { thread: "ws:A" } });
  await flush();
  const snapshot = last();
  if (snapshot.type !== "state_snapshot") throw new Error("expected a snapshot");
  expect(texts(snapshot.content.queue)).toEqual(["first", "second"]);

  const step = async (revision: number, at: number) => {
    fake.setState(stateOf(sessions, { revision }));
    await flush();
    time.advanceTo(at);
    await flush();
  };
  const count = fake.sent.length;

  fake.queues.set("ws:A", [queued("a2", "second")]);
  await step(2, 100);
  expect(fake.sent).toHaveLength(count + 1);
  const change = last();
  if (change.type !== "state_change") throw new Error("expected a change");
  expect(texts(change.content.queue)).toEqual(["second"]);

  fake.queues.set("ws:A", []);
  await step(3, 200);
  const emptied = last();
  if (emptied.type !== "state_change") throw new Error("expected a change");
  expect(emptied.content.queue).toEqual([]);

  const before = fake.sent.length;
  fake.queues.set("ws:B", []);
  await step(4, 300);
  const sentAfter = fake.sent.slice(before);
  expect(
    sentAfter.every(
      (entry) => entry.message.type !== "state_change" || !("queue" in entry.message.content),
    ),
  ).toBe(true);
});

function queueConversation(
  seed: readonly QueuedComposerMessage[],
  waitForWrite?: () => Promise<void>,
) {
  const key = "ws:busy";
  let queue = [...seed];
  const driverCalls: SessionQueuedMessage[][] = [];
  const edits = new Map<string, QueuedComposerEditState>();
  const drafts = new Map<string, string>([[key, "typing"]]);
  const attachments = new Map<string, ComposerAttachment[]>();
  const host = {
    initialize: async () => undefined,
    conversationState: {
      transcriptCache: new Map<string, readonly unknown[]>(),
      composerDraftsBySession: drafts,
      composerAttachmentsBySession: attachments,
    },
    driver: {
      replaceQueuedMessages: async (_ref: SessionRef, messages: SessionQueuedMessage[]) => {
        driverCalls.push(messages);
        await waitForWrite?.();
        queue = mergeQueuedComposerMessages(queue, messages);
      },
    },
    sessionFromState: () => ({ status: "running" }),
    getQueuedComposerMessages: () => queue,
    getQueuedComposerEditState: () => edits.get(key),
    setQueuedComposerEditState: (_ref: SessionRef, state: QueuedComposerEditState | undefined) => {
      if (state) edits.set(key, state);
      else edits.delete(key);
    },
    setComposerDraftForSession: (_ref: SessionRef, text: string) => drafts.set(key, text),
    persistComposerAttachments: async () => undefined,
    publishSelectedTranscriptFor: () => undefined,
    refreshState: async () => ({}) as never,
    withSessionError: async () => ({}) as never,
    emit: () => ({}) as never,
  };
  const owner = createConversationOwner(host as never);
  return { owner, host, driverCalls, edits, drafts, queue: () => queue };
}

test("phone queue commands run the desktop's queue actions and leave the desktop composer alone", async () => {
  const attachment: ComposerAttachment = {
    id: "att1",
    kind: "image",
    name: "a.png",
    mimeType: "image/png",
    data: "AAAA",
  };
  const seed = [
    queued("one", "one", { attachments: [attachment] }),
    queued("two", "two"),
    queued("three", "three"),
    queued("shell", "!ls"),
  ];
  const ref: SessionRef = { workspaceId: "ws", sessionId: "busy" };
  const onPhone = queueConversation(seed);
  const onWindow = queueConversation(seed);
  for (const conversation of [onPhone, onWindow]) {
    conversation.edits.set("ws:busy", {
      messageId: "three",
      restoreDraft: "",
      restoreAttachments: [],
    });
  }
  const phone = {
    snapshot: () => stateOf([session("busy", "Busy", { status: "running" })]),
    queuedMessages: () => onPhone.queue(),
    steerQueued: (r: SessionRef, id: string) => onPhone.owner.steerQueuedComposerMessage(r, id),
    removeQueued: (r: SessionRef, id: string) => onPhone.owner.removeQueuedComposerMessage(r, id),
    editQueued: (r: SessionRef, id: string, text: string) =>
      onPhone.owner.replaceQueuedMessageText(r, id, text),
  } as unknown as PhoneCommandHost;
  const run = (id: string, type: string, content: object) =>
    handlePhoneCommand({ id, thread: "ws:busy", action: { type, content } }, phone);
  const ok = (id: string) => ({ type: "command_result", content: { id, ok: true } });
  const refused = (id: string, error: string) => ({
    type: "command_result",
    content: { id, ok: false, error },
  });

  expect(await run("1", "edit_queued", { message: "one", text: "one more" })).toEqual(ok("1"));
  expect(await run("2", "steer_queued", { message: "two" })).toEqual(ok("2"));
  expect(await run("3", "remove_queued", { message: "shell" })).toEqual(ok("3"));

  const last = onPhone.driverCalls.at(-1)!;
  expect(last.map((message) => [message.id, message.mode, message.text])).toEqual([
    ["one", "followUp", "one more"],
    ["two", "steer", "two"],
    ["three", "followUp", "three"],
  ]);
  expect(last[0]!.attachments).toEqual(toSessionAttachments([attachment]));

  await onWindow.owner.steerQueuedComposerMessage(ref, "two");
  await onWindow.owner.removeQueuedComposerMessage(ref, "shell");
  const strip = (messages: SessionQueuedMessage[]) =>
    messages
      .filter((message) => message.id !== "one")
      .map(({ updatedAt: _updatedAt, ...rest }) => rest);
  expect(onPhone.driverCalls).toHaveLength(3);
  expect(strip(onPhone.driverCalls[1]!)).toEqual(strip(onWindow.driverCalls[0]!));
  expect(onPhone.driverCalls[2]!.map((message) => message.id)).toEqual(
    onWindow.driverCalls[1]!.map((message) => message.id),
  );

  expect(onPhone.drafts.get("ws:busy")).toBe("typing");
  expect(onPhone.edits.get("ws:busy")?.messageId).toBe("three");

  const calls = onPhone.driverCalls.length;
  expect(await run("4", "steer_queued", { message: "nope" })).toEqual(
    refused("4", "The queued message is gone."),
  );
  expect(await run("5", "edit_queued", { message: "two", text: "x" })).toEqual(
    refused("5", "This message cannot be edited on the phone."),
  );
  expect(await run("6", "edit_queued", { message: "three", text: "/compact" })).toEqual(
    refused("6", "Commands cannot be sent from the phone"),
  );
  expect(onPhone.driverCalls).toHaveLength(calls);
});

test("a queue of JSON-escaped text fits one snapshot", () => {
  const text = "log:" + "\x1b".repeat(2044);
  const queue = projectQueue(Array.from({ length: 8 }, (_, i) => queued(`q${i}`, text)));
  expect(queue).toHaveLength(8);
  expect(queue.every((item) => !item.can_edit)).toBe(true);
  const [snapshot] = snapshotMessages(1, {
    projects: [],
    threads: [],
    cards: [],
    queue,
    limits: [],
    transcript: { thread: "ws:A", entries: [], questions: new Map(), attachments: new Map() },
  });
  expect(messageBytes(snapshot!)).toBeLessThanOrEqual(MAX_PLAINTEXT_BYTES);
});

test("a phone edit refuses a message that a desktop Steer changed while the edit waited", async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const ref: SessionRef = { workspaceId: "ws", sessionId: "busy" };
  const conversation = queueConversation([queued("one", "one")], () => gate);
  const phone = {
    snapshot: () => stateOf([session("busy", "Busy", { status: "running" })]),
    queuedMessages: () => conversation.queue(),
    editQueued: (r: SessionRef, id: string, text: string) =>
      conversation.owner.replaceQueuedMessageText(r, id, text),
  } as unknown as PhoneCommandHost;
  const steering = conversation.owner.steerQueuedComposerMessage(ref, "one");
  await new Promise((resolve) => setImmediate(resolve));
  const editing = handlePhoneCommand(
    {
      id: "1",
      thread: "ws:busy",
      action: { type: "edit_queued", content: { message: "one", text: "changed" } },
    },
    phone,
  );
  release();
  await steering;
  expect(await editing).toEqual({
    type: "command_result",
    content: { id: "1", ok: false, error: "This message cannot be edited on the phone." },
  });
  const [only] = conversation.queue();
  expect([only?.mode, only?.text]).toEqual(["steer", "one"]);
});

test("a message delivered while the transcript loads is not sent to the phone as queued", async () => {
  const time = fakeClock();
  const fake = fakeHost(stateOf([session("A", "A")], { revision: 1 }), time.at);
  fake.queues.set("ws:A", [queued("a1", "first")]);
  fake.host.getThreadTranscript = async () => {
    fake.queues.set("ws:A", []);
    return [
      {
        id: "row-a1",
        kind: "message",
        role: "user",
        text: "first",
        messageId: "a1",
        createdAt: "2026-09-21T12:00:00.000Z",
      },
    ];
  };
  const view = new PhoneView(fake.host, time.clock);
  view.receive({ type: "subscribe", content: { thread: "ws:A" } });
  await flush();
  const snapshot = fake.sent[fake.sent.length - 1]!.message;
  if (snapshot.type !== "state_snapshot") throw new Error("expected a snapshot");
  expect(JSON.stringify(snapshot.content.transcript)).toContain("first");
  expect(snapshot.content.queue ?? []).toEqual([]);
});

test("a phone edit of a delivered message is refused", async () => {
  const conversation = queueConversation([queued("one", "one")]);
  conversation.host.driver.replaceQueuedMessages = async (
    _ref: SessionRef,
    _messages: SessionQueuedMessage[],
    options?: { editedMessageId?: string },
  ) => {
    if (options?.editedMessageId === "one") throw new Error(QUEUED_MESSAGE_GONE_ERROR);
  };
  const phone = {
    snapshot: () => stateOf([session("busy", "Busy", { status: "running" })]),
    queuedMessages: () => conversation.queue(),
    editQueued: (r: SessionRef, id: string, text: string) =>
      conversation.owner.replaceQueuedMessageText(r, id, text),
  } as unknown as PhoneCommandHost;

  const result = await handlePhoneCommand(
    {
      id: "1",
      thread: "ws:busy",
      action: { type: "edit_queued", content: { message: "one", text: "one more" } },
    },
    phone,
  );

  expect(result).toEqual({
    type: "command_result",
    content: { id: "1", ok: false, error: "The queued message is gone." },
  });
});
