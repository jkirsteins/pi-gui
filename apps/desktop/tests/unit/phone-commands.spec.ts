import { expect, test } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import type { Message } from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import { createConversationOwner } from "../../electron/conversation/app-store-composer";
import { CardClaims } from "../../electron/conversation/card-claims";
import { messageBytes } from "../../electron/remote/phone-projection";
import { handlePhoneCommand, type PhoneCommandHost } from "../../electron/remote/phone-commands";
import { session, stateOf } from "./phone-fake-host";

type Call = { kind: "submit" | "stop"; ref: SessionRef; text?: string; deliverAs?: string };

function fakeConversation() {
  const calls: Call[] = [];
  const host: PhoneCommandHost = {
    snapshot: () =>
      stateOf([
        session("idle", "Idle"),
        session("busy", "Busy", { status: "running" }),
        session("gone", "Gone", { archivedAt: "2026-09-21T13:00:00.000Z" }),
      ]),
    sendBlock: () => undefined,
    submit: async (ref, text, deliverAs) => {
      calls.push({ kind: "submit", ref, text, ...(deliverAs ? { deliverAs } : {}) });
    },
    stop: async (ref) => {
      calls.push({ kind: "stop", ref });
    },
    isSubThread: () => false,
    answerCard: async () => ({ ok: false, error: "unused" }),
  };
  return { host, calls };
}

const ref = (sessionId: string) => ({ workspaceId: "ws", sessionId });

test("a phone stop for a sub-thread is refused", async () => {
  const calls: SessionRef[] = [];
  const host: PhoneCommandHost = {
    snapshot: () =>
      stateOf([
        session("top", "Top", { status: "running" }),
        session("sub", "Sub", { status: "running" }),
      ]),
    sendBlock: () => undefined,
    submit: async () => undefined,
    stop: async (r) => {
      calls.push(r);
    },
    isSubThread: (r) => r.sessionId === "sub",
    answerCard: async () => ({ ok: false, error: "unused" }),
  };
  expect(handlePhoneCommand(command("1", "ws:sub", { type: "stop" }), host)).toEqual({
    type: "command_result",
    content: { id: "1", ok: false, error: "Stop works only on a top-level thread." },
  });
  expect(handlePhoneCommand(command("2", "ws:top", { type: "stop" }), host)).toMatchObject({
    content: { id: "2", ok: true },
  });
  expect(calls).toEqual([ref("top")]);
});
const command = (id: unknown, thread: unknown, action: unknown) => ({ id, thread, action });
const text = (type: string, value: unknown) => ({ type, content: { text: value } });

test("phone commands are checked and an invalid one changes nothing", async () => {
  const { host, calls } = fakeConversation();
  const ok = (id: string): Message => ({ type: "command_result", content: { id, ok: true } });

  expect(handlePhoneCommand(command("1", "ws:idle", text("send", "hi")), host)).toEqual(ok("1"));
  expect(handlePhoneCommand(command("2", "ws:busy", text("steer", "s")), host)).toEqual(ok("2"));
  expect(handlePhoneCommand(command("3", "ws:busy", text("queue", "q")), host)).toEqual(ok("3"));
  expect(handlePhoneCommand(command("4", "ws:busy", { type: "stop" }), host)).toEqual(ok("4"));
  expect(calls).toEqual([
    { kind: "submit", ref: ref("idle"), text: "hi" },
    { kind: "submit", ref: ref("busy"), text: "s", deliverAs: "steer" },
    { kind: "submit", ref: ref("busy"), text: "q", deliverAs: "followUp" },
    { kind: "stop", ref: ref("busy") },
  ]);

  const invalid = [
    command("a", "nope:nope", text("send", "hi")),
    command("b", "ws:gone", text("send", "hi")),
    command("c", "ws:idle", text("send", "")),
    command("d", "ws:idle", text("send", "   ")),
    command("e", "ws:idle", text("send", "/compact")),
    command("f", "ws:idle", text("queue", "!ls")),
    command("g", "ws:idle", { type: "explode" }),
    command("h", "ws:idle", text("send", 42)),
  ];
  for (const raw of invalid) {
    const answer = await handlePhoneCommand(raw, host);
    expect(answer?.type, raw.id).toBe("command_result");
    if (answer?.type !== "command_result") continue;
    expect(answer.content.id).toBe(raw.id);
    expect(answer.content.ok).toBe(false);
    expect(answer.content.error?.length ?? 0).toBeGreaterThan(0);
  }
  expect(
    handlePhoneCommand({ thread: "ws:idle", action: text("send", "hi") }, host),
  ).toBeUndefined();
  expect(calls).toHaveLength(4);

  const emptyThread = handlePhoneCommand(command("e1", "", text("send", "hi")), host);
  expect(emptyThread).toMatchObject({ type: "command_result", content: { id: "e1", ok: false } });
  const longId = "\u{1F600}".repeat(128);
  const longAnswer = handlePhoneCommand(command(longId, "", { type: "stop" }), host);
  expect(longAnswer).toMatchObject({ type: "command_result", content: { id: longId, ok: false } });
  expect(Buffer.byteLength(JSON.stringify(longAnswer), "utf8")).toBeLessThanOrEqual(65519);
  expect(
    handlePhoneCommand(command("x".repeat(129), "ws:busy", { type: "stop" }), host),
  ).toBeUndefined();
  expect(handlePhoneCommand(command(" ", "ws:idle", text("send", "")), host)).toEqual({
    type: "command_result",
    content: { id: " ", ok: false, error: expect.stringMatching(/\S/) },
  });
  expect(calls).toHaveLength(4);
});

function cardConversation() {
  const calls: unknown[] = [];
  const dialogs = new Map<string, unknown>();
  const statuses: Record<string, string> = { idle: "idle", busy: "running" };
  const write =
    (kind: string) =>
    async (r: SessionRef, ...rest: unknown[]) => {
      const input = rest[0] as { text?: string } | readonly { text: string }[];
      const text = Array.isArray(input)
        ? (input as readonly { text: string }[]).at(-1)?.text
        : (input as { text?: string }).text;
      calls.push({ kind, thread: r.sessionId, text });
    };
  const host = {
    initialize: async () => undefined,
    conversationState: {
      transcriptCache: new Map<string, readonly unknown[]>(),
      activeAssistantMessageBySession: new Map<string, string>(),
      sessionErrorsBySession: new Map<string, { message: string }>(),
      composerDraftsBySession: new Map<string, string>(),
      composerAttachmentsBySession: new Map<string, readonly unknown[]>(),
      loadedTranscriptKeys: new Set<string>(["ws:idle", "ws:busy"]),
      sessionCommandsBySession: new Map<string, readonly unknown[]>(),
    },
    driver: {
      sendUserMessage: write("send"),
      replaceQueuedMessages: write("queue"),
      unarchiveSession: async () => undefined,
    },
    cardClaims: new CardClaims(),
    ensureSessionReady: async () => undefined,
    runtimeForWorkspace: () => undefined,
    sessionFromState: (r: SessionRef) => ({
      updatedAt: "2026-09-21T00:00:00.000Z",
      title: "T",
      status: statuses[r.sessionId] ?? "idle",
    }),
    mcpSendBlock: () => undefined,
    hasPendingQuestion: () => dialogs.size > 0,
    pendingDialog: (_r: SessionRef, id: string) => dialogs.get(id) as never,
    sendHostUiResponse: async (r: SessionRef, response: { requestId: string }) => {
      calls.push({ kind: "respond", thread: r.sessionId, response });
      dialogs.delete(response.requestId);
    },
    answerQuickQuestion: async () => ({}) as never,
    getQueuedComposerMessages: (): readonly unknown[] => [],
    passTurnGate: () => Promise.resolve(),
    waitForStartingPrompt: () => Promise.resolve(),
    isThreadPaused: () => false,
    releaseTurn: () => undefined,
    consumeInterruptedRun: () => false,
    noteQueuedTurn: () => undefined,
    getQueuedComposerEditState: () => undefined,
    setQueuedComposerEditState: () => undefined,
    persistComposerAttachments: async () => undefined,
    closePendingQuestions: async () => undefined,
    closeQuestionsForStop: async () => undefined,
    recordUserMessageRecency: () => true,
    publishSelectedTranscriptFor: () => undefined,
    publishComposerAttachments: () => undefined,
    setComposerDraftForSession: () => undefined,
    refreshState: async () => ({}) as never,
    withSessionError: async () => ({}) as never,
    withError: async () => ({}) as never,
    emit: () => ({}) as never,
  };
  const owner = createConversationOwner(host as never);
  let counter = 0;
  const choice = () => {
    const requestId = `choice${counter++}`;
    dialogs.set(requestId, {
      kind: "select",
      requestId,
      title: "Which database?",
      options: ["Postgres", "SQLite"],
    });
    return requestId;
  };
  const confirmation = () => {
    const requestId = `confirm${counter++}`;
    dialogs.set(requestId, {
      kind: "confirm",
      requestId,
      title: "Approve design: Kept",
      message: "Ready.",
    });
    return requestId;
  };
  const phone: PhoneCommandHost = {
    ...fakeConversation().host,
    snapshot: () =>
      stateOf([
        session("idle", "Idle"),
        session("busy", "Busy", { status: "running" }),
        session("gone", "Gone", { archivedAt: "2026-09-21T13:00:00.000Z" }),
      ]),
    answerCard: (r, answer) => owner.answerCardFromPhone(r, answer),
  };
  return { owner, calls, choice, confirmation, phone, dialogs };
}

test("a card answer from the phone takes the window's path", async () => {
  const onPhone = cardConversation();
  const onWindow = cardConversation();
  const send = async (id: string, thread: string, action: unknown, card: string) => {
    const content = { card, ...(action as { content?: object }).content };
    return handlePhoneCommand(
      command(id, thread, { type: (action as { type: string }).type, content }),
      onPhone.phone,
    );
  };
  const ok = (id: string) => ({ type: "command_result", content: { id, ok: true } });

  expect(
    await send("1", "ws:idle", { type: "answer", content: { option: 1 } }, onPhone.choice()),
  ).toEqual(ok("1"));
  await onWindow.owner.answerQuestionCard(ref("idle"), {
    requestId: onWindow.choice(),
    option: "SQLite",
  });
  expect(
    await send(
      "2",
      "ws:idle",
      { type: "answer", content: { option: 1, text: "keep it small" } },
      onPhone.choice(),
    ),
  ).toEqual(ok("2"));
  await onWindow.owner.answerQuestionCard(ref("idle"), {
    requestId: onWindow.choice(),
    option: "SQLite",
    text: "keep it small",
  });
  expect(
    await send("3", "ws:idle", { type: "answer", content: { text: "neither" } }, onPhone.choice()),
  ).toEqual(ok("3"));
  await onWindow.owner.answerQuestionCard(ref("idle"), {
    requestId: onWindow.choice(),
    text: "neither",
  });
  expect(await send("4", "ws:idle", { type: "dismiss", content: {} }, onPhone.choice())).toEqual(
    ok("4"),
  );
  await onWindow.owner.closeQuestionCard(ref("idle"), {
    requestId: onWindow.choice(),
    cancelled: true,
  });
  expect(
    await send(
      "5",
      "ws:busy",
      { type: "answer", content: { option: 0, text: "/rename it" } },
      onPhone.confirmation(),
    ),
  ).toEqual(ok("5"));
  await onWindow.owner.answerQuestionCard(ref("busy"), {
    requestId: onWindow.confirmation(),
    option: "Confirm",
    text: "/rename it",
  });
  expect(
    await send("6", "ws:busy", { type: "dismiss", content: {} }, onPhone.confirmation()),
  ).toEqual(ok("6"));
  await onWindow.owner.closeQuestionCard(ref("busy"), {
    requestId: onWindow.confirmation(),
    confirmed: false,
  });

  const normalize = (calls: unknown[]) =>
    JSON.parse(JSON.stringify(calls).replace(/(choice|confirm)\d+/g, "$1")) as unknown;
  expect(onPhone.calls.length).toBeGreaterThan(6);
  expect(normalize(onPhone.calls)).toEqual(normalize(onWindow.calls));

  const callsBefore = onPhone.calls.length;
  const card = onPhone.choice();
  const closed = onPhone.choice();
  onPhone.dialogs.delete(closed);
  const invalid: [string, string, unknown, string][] = [
    ["a", "ws:idle", { type: "answer", content: { text: "   " } }, card],
    ["b", "ws:idle", { type: "answer", content: { option: 2 } }, card],
    ["c", "ws:idle", { type: "answer", content: { option: -1 } }, card],
    ["d", "ws:idle", { type: "answer", content: { option: 1.5 } }, card],
    ["e", "ws:idle", { type: "answer", content: { option: "1" } }, card],
    ["f", "ws:idle", { type: "answer", content: { text: 42 } }, card],
    ["g", "ws:idle", { type: "answer", content: { option: 0 } }, ""],
    ["h", "nope:nope", { type: "answer", content: { option: 0 } }, card],
    ["i", "ws:gone", { type: "answer", content: { option: 0 } }, card],
    ["j", "ws:idle", { type: "answer", content: { option: 0 } }, closed],
  ];
  for (const [id, thread, action, cardId] of invalid) {
    const content = { ...(action as { content: object }).content, card: cardId };
    const answer = await handlePhoneCommand(
      command(id, thread, { type: "answer", content }),
      onPhone.phone,
    );
    expect(answer?.type, id).toBe("command_result");
    if (answer?.type !== "command_result") continue;
    expect(answer.content.ok, id).toBe(false);
    expect(answer.content.error?.length ?? 0, id).toBeGreaterThan(0);
    if (id === "j") expect(answer.content.error).toBe("This card is already closed.");
  }
  expect(onPhone.calls).toHaveLength(callsBefore);
  expect(onPhone.dialogs.has(card)).toBe(true);

  const big = cardConversation();
  const label = "x".repeat(66000);
  big.dialogs.set("big", {
    kind: "select",
    requestId: "big",
    title: "Big?",
    options: [label],
  });
  const pick = (id: string) =>
    handlePhoneCommand(
      command(id, "ws:idle", { type: "answer", content: { card: "big", option: 0 } }),
      big.phone,
    );
  expect(await pick("p1")).toEqual({ type: "command_result", content: { id: "p1", ok: true } });
  const later = await pick("p2");
  expect(later).toMatchObject({ type: "command_result", content: { id: "p2", ok: false } });
  expect(messageBytes(later as Message)).toBeLessThanOrEqual(65519);
  expect(
    (later as Extract<Message, { type: "command_result" }>).content.error?.startsWith(
      "Answered on the phone: ",
    ),
  ).toBe(true);
});
