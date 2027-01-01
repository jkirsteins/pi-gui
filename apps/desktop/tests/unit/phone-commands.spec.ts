import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import type {
  Message,
  ThreadAction,
} from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import { createConversationOwner } from "../../electron/conversation/app-store-composer";
import { CardClaims } from "../../electron/conversation/card-claims";
import { messageBytes } from "../../electron/remote/phone-projection";
import {
  archiveIfLive,
  archiveRefusal,
  handlePhoneCommand,
  phoneSubmitOptions,
  type PhoneCommandHost,
} from "../../electron/remote/phone-commands";
import { PhoneUploads } from "../../electron/remote/phone-uploads";
import type { ComposerAttachment, DesktopAppState } from "../../contracts/desktop-state";
import { session, stateOf } from "./phone-fake-host";

type Call = {
  kind: "submit" | "stop" | "archive";
  ref: SessionRef;
  text?: string;
  deliverAs?: string;
};

function fakeConversation() {
  const calls: Call[] = [];
  const host: PhoneCommandHost = {
    snapshot: () =>
      stateOf([
        session("idle", "Idle"),
        session("busy", "Busy", { status: "running" }),
        session("gone", "Gone", { archivedAt: "2026-09-21T13:00:00.000Z" }),
      ]),
    queuedMessages: () => [],
    steerQueued: async () => undefined,
    removeQueued: async () => undefined,
    editQueued: async () => undefined,
    takeAttachments: async () => ({ error: "unused" }),
    hasMessage: async () => false,
    dropAttachments: () => undefined,
    submit: async (ref, text, deliverAs) => {
      calls.push({ kind: "submit", ref, text, ...(deliverAs ? { deliverAs } : {}) });
    },
    stop: async (ref) => {
      calls.push({ kind: "stop", ref });
      return stateOf([]);
    },
    archive: async (ref) => {
      calls.push({ kind: "archive", ref });
      return { ...stateOf([]), ...(ref.sessionId === "busy" ? { actionError: "Disk full" } : {}) };
    },
    isSubThread: () => false,
    answerCard: async () => ({ ok: false, error: "unused" }),
    setModel: async () => undefined,
    setThinkingLevel: async () => undefined,
  };
  return { host, calls };
}

const ref = (sessionId: string) => ({ workspaceId: "ws", sessionId });

test("a phone message to a read-only thread is refused, a card answer is not", async () => {
  const submitted: string[] = [];
  const answered: string[] = [];
  const host: PhoneCommandHost = {
    snapshot: () =>
      stateOf(
        [
          session("F", "Flow", { archivedAt: "2026-09-21T13:00:00.000Z" }),
          session("L1", "Lead"),
          session("D1", "Designer"),
          session("P", "Plain"),
        ],
        {
          workflows: [
            {
              id: "w",
              workspaceId: "ws",
              sessionId: "F",
              parentTask: "TASK-9",
              parentTitle: "Epic",
              concurrency: 3,
              nodes: [
                {
                  taskId: "TASK-9.1",
                  title: "One",
                  ordinal: 1,
                  waitsOn: [],
                  status: "running",
                  lead: { workspaceId: "ws", sessionId: "L1" },
                },
              ],
            },
          ],
          childThreadLinks: [
            {
              id: "d1",
              parentWorkspaceId: "ws",
              parentSessionId: "L1",
              childWorkspaceId: "ws",
              childSessionId: "D1",
              title: "D1",
              status: "complete",
              role: "designer",
            },
          ],
        },
      ),
    takeAttachments: async () => ({ error: "unused" }),
    hasMessage: async () => false,
    dropAttachments: () => undefined,
    submit: async (r) => {
      submitted.push(r.sessionId);
    },
    stop: async () => stateOf([]),
    archive: async () => stateOf([]),
    isSubThread: () => false,
    answerCard: async (r) => {
      answered.push(r.sessionId);
      return { ok: true };
    },
    setModel: async () => undefined,
    setThinkingLevel: async () => undefined,
  };
  const send = async (id: string, thread: string, action: unknown) =>
    handlePhoneCommand({ id, thread: `ws:${thread}`, action }, host);
  const text = (type: "send" | "steer" | "queue", value: string) => ({
    type,
    content: { text: value },
  });
  const refused = (id: string) => ({
    type: "command_result",
    content: { id, ok: false, error: "This thread is read-only." },
  });
  expect(await send("c1", "L1", text("send", "Hi"))).toEqual(refused("c1"));
  expect(await send("c2", "L1", text("steer", "Use X"))).toEqual(refused("c2"));
  expect(await send("c3", "D1", text("queue", "Then Y"))).toEqual(refused("c3"));
  expect(await send("c4", "P", text("send", "Hi"))).toEqual({
    type: "command_result",
    content: { id: "c4", ok: true },
  });
  expect(await send("c5", "D1", { type: "answer", content: { card: "r1", option: 0 } })).toEqual({
    type: "command_result",
    content: { id: "c5", ok: true },
  });
  expect(submitted).toEqual(["P"]);
  expect(answered).toEqual(["D1"]);
});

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
      return stateOf([]);
    },
    archive: async () => stateOf([]),
    isSubThread: (r) => r.sessionId === "sub",
    answerCard: async () => ({ ok: false, error: "unused" }),
    setModel: async () => undefined,
    setThinkingLevel: async () => undefined,
  };
  expect(handlePhoneCommand(command("1", "ws:sub", { type: "stop" }), host)).toEqual({
    type: "command_result",
    content: { id: "1", ok: false, error: "Stop works only on a top-level thread." },
  });
  expect(await handlePhoneCommand(command("2", "ws:top", { type: "stop" }), host)).toMatchObject({
    content: { id: "2", ok: true },
  });
  expect(calls).toEqual([ref("top")]);
});
const command = (id: unknown, thread: unknown, action: unknown) => ({ id, thread, action });
const text = (type: string, value: unknown) => ({ type, content: { text: value } });

test("a phone archive waits for the store, reports its error and skips archived threads", async () => {
  const { host, calls } = fakeConversation();
  const result = (id: string, error?: string): Message => ({
    type: "command_result",
    content: error === undefined ? { id, ok: true } : { id, ok: false, error },
  });
  const archive = { type: "archive" } as const;
  expect(await handlePhoneCommand(command("1", "ws:idle", archive), host)).toEqual(result("1"));
  expect(await handlePhoneCommand(command("2", "ws:busy", archive), host)).toEqual(
    result("2", "Disk full"),
  );
  expect(await handlePhoneCommand(command("3", "ws:gone", archive), host)).toEqual(
    result("3", "The thread is archived"),
  );
  expect(await handlePhoneCommand(command("4", "ws:nope", archive), host)).toEqual(
    result("4", "Unknown thread"),
  );
  expect(calls).toEqual([
    { kind: "archive", ref: ref("idle") },
    { kind: "archive", ref: ref("busy") },
  ]);
});

test("two archives checked against the same snapshot archive once", async () => {
  const live = stateOf([session("idle", "Idle")]);
  const stale = structuredClone(live);
  const archived: string[] = [];
  const queue: Promise<unknown> = Promise.resolve();
  let tail = queue;
  const { host } = fakeConversation();
  const twoHost: PhoneCommandHost = {
    ...host,
    snapshot: () => stale,
    archive: (r) => {
      const run = tail.then((): typeof live => {
        const refusal = archiveRefusal(live, r);
        if (refusal) return { ...live, actionError: refusal };
        live.workspaces[0]!.sessions[0]!.archivedAt = "2026-09-21T13:00:00.000Z";
        archived.push(r.sessionId);
        return live;
      });
      tail = run;
      return run;
    },
  };
  const results = await Promise.all([
    handlePhoneCommand(command("1", "ws:idle", { type: "archive" }), twoHost),
    handlePhoneCommand(command("2", "ws:idle", { type: "archive" }), twoHost),
  ]);
  expect(archived).toEqual(["idle"]);
  expect(results).toEqual([
    { type: "command_result", content: { id: "1", ok: true } },
    {
      type: "command_result",
      content: { id: "2", ok: false, error: "The thread is archived" },
    },
  ]);
});

test("a refused queued archive reaches only the phone, not the desktop's error state", async () => {
  const live = stateOf([session("a", "A"), session("b", "B")]);
  const errors: string[] = [];
  const archived: string[] = [];
  const store = {
    snapshot: () => live,
    archivingThreads: () => [],
    archiveSession: async (r: SessionRef) => {
      archived.push(r.sessionId);
      live.workspaces[0]!.sessions.find((s) => s.id === r.sessionId)!.archivedAt =
        "2026-09-21T13:00:00.000Z";
      return live;
    },
    withError: async (error: unknown) => {
      errors.push(String(error));
      return live;
    },
  };
  await archiveIfLive(store, ref("a"));
  await expect(archiveIfLive(store, ref("a"))).rejects.toThrow("The thread is archived");
  await expect(archiveIfLive(store, ref("gone"))).rejects.toThrow("Unknown thread");
  expect(archived).toEqual(["a"]);
  expect(errors).toEqual([]);
});

test("a phone archive of a child whose parent is archiving is refused at once", async () => {
  const live = stateOf([session("parent", "Parent"), session("child", "Child")], {
    childThreadLinks: [
      {
        id: "l1",
        parentWorkspaceId: "ws",
        parentSessionId: "parent",
        childWorkspaceId: "ws",
        childSessionId: "child",
      },
    ] as unknown as DesktopAppState["childThreadLinks"],
  });
  const archived: string[] = [];
  const store = {
    snapshot: () => live,
    archivingThreads: () => [ref("parent")],
    archiveSession: async (r: SessionRef) => {
      archived.push(r.sessionId);
      return live;
    },
  };
  await expect(archiveIfLive(store, ref("child"))).rejects.toThrow("The thread is archived");
  expect(archived).toEqual([]);
});

test("phone commands are checked and an invalid one changes nothing", async () => {
  const { host, calls } = fakeConversation();
  const ok = (id: string): Message => ({ type: "command_result", content: { id, ok: true } });

  expect(await handlePhoneCommand(command("1", "ws:idle", text("send", "hi")), host)).toEqual(
    ok("1"),
  );
  expect(await handlePhoneCommand(command("2", "ws:busy", text("steer", "s")), host)).toEqual(
    ok("2"),
  );
  expect(await handlePhoneCommand(command("3", "ws:busy", text("queue", "q")), host)).toEqual(
    ok("3"),
  );
  expect(await handlePhoneCommand(command("4", "ws:busy", { type: "stop" }), host)).toEqual(
    ok("4"),
  );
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
  const driverCalls: { kind: string; args: unknown[] }[] = [];
  const dialogs = new Map<string, unknown>();
  const statuses: Record<string, string> = { idle: "idle", busy: "running" };
  const write =
    (kind: string) =>
    async (r: SessionRef, ...rest: unknown[]) => {
      driverCalls.push({ kind, args: [r, ...rest] });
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
      unsentMessagesBySession: new Map(),
      loadedTranscriptKeys: new Set<string>(["ws:idle", "ws:busy"]),
      sessionCommandsBySession: new Map<string, readonly unknown[]>(),
    },
    driver: {
      sendUserMessage: write("send"),
      replaceQueuedMessages: write("queue"),
      unarchiveSession: async () => undefined,
      hasUserMessage: async () => false,
    },
    cardClaims: new CardClaims(),
    unsentMessageTaken: async () => undefined,
    ensureSessionReady: async () => undefined,
    runtimeForWorkspace: () => undefined,
    sessionFromState: (r: SessionRef) => ({
      updatedAt: "2026-09-21T00:00:00.000Z",
      title: "T",
      status: statuses[r.sessionId] ?? "idle",
    }),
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
    isStoppedForBilling: () => false,
    hasRestoredCard: () => false,
    diskLevel: () => "normal" as const,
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
  return { owner, host, calls, driverCalls, choice, confirmation, phone, dialogs };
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

test("a phone message with attachments takes the window's path", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "phone-commands-"));
  const onPhone = cardConversation();
  const onWindow = cardConversation();
  const sent: Message[] = [];
  const uploads = new PhoneUploads({
    root: path.join(dir, "remote-uploads"),
    snapshot: () => onPhone.phone.snapshot(),
    measure: () => undefined,
    send: (message) => sent.push(message),
  });
  let taken: readonly ComposerAttachment[] = [];
  const phone: PhoneCommandHost = {
    ...onPhone.phone,
    takeAttachments: (id, thread, ids) => uploads.take(id, thread, ids),
    submit: (r, text, deliverAs, attachments) => {
      taken = attachments;
      return onPhone.owner.submitComposerToSession(
        r,
        text,
        attachments,
        phoneSubmitOptions(deliverAs),
      );
    },
  };
  const upload = async (
    id: string,
    command: string,
    thread: string,
    kind: "image" | "file",
    name: string,
    bytes: Buffer,
  ) => {
    uploads.start({ upload: id, command, thread, kind, name, size: bytes.length });
    uploads.chunk({ upload: id, offset: 0, data: bytes.toString("base64") });
    for (let tries = 0; tries < 400; tries += 1) {
      if (sent.some((m) => m.type === "upload_result" && m.content.upload === id)) return;
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    throw new Error(`no answer for ${id}`);
  };
  const settle = async (count: number, calls: { length: number }) => {
    for (let tries = 0; tries < 400 && calls.length < count; tries += 1) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  };
  const strip = (value: unknown) =>
    JSON.parse(
      JSON.stringify(value, (key, item: unknown) =>
        // restoresArchived follows from the phone mark: a phone message never unarchives a thread.
        key === "sentFrom" ||
        key === "restoresArchived" ||
        key === "id" ||
        key === "createdAt" ||
        key === "updatedAt"
          ? undefined
          : item,
      ),
    ) as unknown;
  const ok = (id: string) => ({ type: "command_result", content: { id, ok: true } });
  const attach = (ids: string[], text: string, type = "send") => ({
    type,
    content: { text, attachments: ids },
  });
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.alloc(30, 7),
  ]);

  await upload("c1-0", "c1", "ws:idle", "image", "a.png", png);
  await upload("c1-1", "c1", "ws:idle", "file", "n.txt", Buffer.from("notes"));
  expect(
    await handlePhoneCommand(command("c1", "ws:idle", attach(["c1-0", "c1-1"], "")), phone),
  ).toEqual(ok("c1"));
  await settle(1, onPhone.driverCalls);
  expect(onPhone.driverCalls).toHaveLength(1);
  const phoneCall = onPhone.driverCalls[0]!;
  expect(phoneCall.kind).toBe("send");
  expect(taken).toHaveLength(2);
  expect(taken[0]).toMatchObject({
    kind: "image",
    name: "a.png",
    mimeType: "image/png",
    data: png.toString("base64"),
  });
  expect(taken[1]).toMatchObject({
    kind: "file",
    name: "n.txt",
    fsPath: path.join(dir, "remote-uploads", "ws_idle", "n.txt"),
  });
  expect(JSON.stringify(phoneCall.args)).toContain('"sentFrom":"phone"');

  onWindow.host.conversationState.composerAttachmentsBySession.set("ws:idle", taken);
  await onWindow.owner.submitComposer(ref("idle"), "");
  await settle(1, onWindow.driverCalls);
  expect(strip(onPhone.driverCalls)).toEqual(strip(onWindow.driverCalls));

  for (const [thread, type, label, kind, name, bytes, id] of [
    ["busy", "steer", "s", "image", "s.png", png, "c2"],
    ["busy", "queue", "q", "file", "q.txt", Buffer.from("queued"), "c3"],
  ] as const) {
    await upload(`${id}-0`, id, `ws:${thread}`, kind, name, bytes);
    const before = onPhone.driverCalls.length;
    expect(
      await handlePhoneCommand(
        command(id, `ws:${thread}`, attach([`${id}-0`], label, type)),
        phone,
      ),
    ).toEqual(ok(id));
    await settle(before + 1, onPhone.driverCalls);
    onWindow.host.conversationState.composerAttachmentsBySession.set(`ws:${thread}`, taken);
    const windowBefore = onWindow.driverCalls.length;
    await onWindow.owner.submitComposer(ref(thread), label, {
      deliverAs: type === "steer" ? "steer" : "followUp",
    });
    await settle(windowBefore + 1, onWindow.driverCalls);
    expect(strip(onPhone.driverCalls.slice(before))).toEqual(
      strip(onWindow.driverCalls.slice(windowBefore)),
    );
    const queued = JSON.stringify(onPhone.driverCalls.at(-1));
    expect(queued).toContain(label);
    expect(queued).toContain('"sentFrom":"phone"');
    expect(queued).toContain(name);
  }

  const callCount = onPhone.driverCalls.length;
  const refused = async (raw: ReturnType<typeof command>) => {
    const answer = await handlePhoneCommand(raw, phone);
    expect(answer).toMatchObject({ type: "command_result", content: { id: raw.id, ok: false } });
    expect(
      (answer as Extract<Message, { type: "command_result" }>).content.error?.length ?? 0,
    ).toBeGreaterThan(0);
  };
  await upload("c4-0", "c4", "ws:idle", "file", "other.txt", Buffer.from("x"));
  await refused(command("i1", "ws:idle", attach(["nope-0"], "")));
  await refused(command("i2", "ws:idle", attach(["c4-0"], "")));
  await upload("c5-0", "c5", "ws:idle", "file", "twice.txt", Buffer.from("x"));
  await refused(command("i3", "ws:idle", attach(["c5-0", "c5-0"], "")));
  await refused(command("i4", "ws:idle", attach(["c1-0"], "")));
  await refused(command("i5", "ws:idle", attach([], "")));
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(onPhone.driverCalls).toHaveLength(callCount);
  await uploads.dispose();
  await fs.rm(dir, { recursive: true, force: true });
});

test("a repeated phone message gets the accepted answer, and an older phone still sends", async () => {
  const id = `m-${"b".repeat(32)}`;
  const submits: (string | undefined)[] = [];
  const dropped: string[] = [];
  let takes = 0;
  let saved: (() => void) | undefined;
  const host: PhoneCommandHost = {
    ...fakeConversation().host,
    takeAttachments: () => {
      takes += 1;
      return new Promise((resolve) => {
        saved = () => resolve({ attachments: [] });
      });
    },
    dropAttachments: (command) => {
      dropped.push(command);
    },
    submit: async (_ref, _text, _deliverAs, _attachments, messageId) => {
      submits.push(messageId);
    },
  };
  const idle = "ws:idle";
  const withFile = command(id, idle, {
    type: "send",
    content: { text: "look", attachments: [`${id}-0`] },
  });
  const ok = { type: "command_result", content: { id, ok: true } };

  const first = handlePhoneCommand(withFile, host);
  const second = handlePhoneCommand(withFile, host);
  for (let tries = 0; tries < 100 && !saved; tries += 1) await Promise.resolve();
  saved!();
  expect(await first).toEqual(ok);
  expect(await second).toEqual(ok);
  expect(takes).toBe(1);
  expect(submits).toEqual([id]);

  const restarted: PhoneCommandHost = { ...host, hasMessage: async () => true };
  expect(await handlePhoneCommand(withFile, restarted)).toEqual(ok);
  expect(dropped).toEqual([id]);
  expect(submits).toEqual([id]);

  for (const value of ["one", "two"]) {
    expect(await handlePhoneCommand(command("c1", idle, text("send", value)), host)).toEqual({
      type: "command_result",
      content: { id: "c1", ok: true },
    });
  }
  expect(submits).toEqual([id, undefined, undefined]);
});

test("a command to a starting thread is refused", () => {
  const calls: unknown[] = [];
  const start = {
    id: "ws:s1",
    workspaceId: "ws",
    sessionId: "s1",
    rootWorkspaceId: "ws",
    environment: "local" as const,
    prompt: "Hi",
    createdAt: "2026-09-21T12:00:00.000Z",
    status: "running" as const,
    steps: [],
  };
  const host: PhoneCommandHost = {
    snapshot: () => stateOf([session("s1", "New thread")], { threadStarts: [start] }),
    takeAttachments: async () => ({ error: "unused" }),
    hasMessage: async () => false,
    dropAttachments: () => undefined,
    submit: async (...args) => {
      calls.push(args);
    },
    stop: async () => stateOf([]),
    archive: async () => stateOf([]),
    answerCard: async () => ({ ok: false, error: "unused" }),
    setModel: async () => undefined,
    setThinkingLevel: async () => undefined,
  };
  expect(handlePhoneCommand(command("1", "ws:s1", text("send", "hi")), host)).toEqual({
    type: "command_result",
    content: { id: "1", ok: false, error: "The thread is still being set up" },
  });
  expect(calls).toEqual([]);
});

test("each MCP action reaches the waiting server, and a closed wait refuses", async () => {
  const calls: unknown[] = [];
  const { host: base } = fakeConversation();
  const host: PhoneCommandHost = {
    ...base,
    snapshot: () =>
      stateOf([session("L", "Lead"), session("H", "Helper")], {
        childThreadLinks: [
          {
            id: "h",
            parentWorkspaceId: "ws",
            parentSessionId: "L",
            childWorkspaceId: "ws",
            childSessionId: "H",
            title: "H",
            status: "running",
            role: "designer",
          },
        ],
        mcpWaitsBySession: {
          "ws:H": [{ id: "m1", server: "srv", state: "needs-sign-in" }],
        },
      }),
    mcpWait: async (target, server, action) => {
      calls.push([target.sessionId, server, action]);
      if (action.type === "finish_sign_in" && action.content.redirect.includes("state=bad")) {
        throw new Error("This sign-in is no longer running. Try again.");
      }
    },
  };
  let commands = 0;
  const send = (thread: string, wait: string, action: unknown) =>
    handlePhoneCommand(
      {
        id: `c${++commands}`,
        thread: `ws:${thread}`,
        action: { type: "mcp", content: { wait, action } },
      },
      host,
    );
  const redirect = "http://127.0.0.1:5000/callback?code=c0de&state=s1";
  const actions = [
    { type: "sign_in" },
    { type: "finish_sign_in", content: { redirect } },
    { type: "cancel_sign_in" },
    { type: "check_again" },
    { type: "skip" },
  ];
  for (const action of actions) {
    expect(await send("H", "m1", action)).toEqual({
      type: "command_result",
      content: { id: `c${commands}`, ok: true },
    });
  }
  expect(calls).toEqual(actions.map((action) => ["H", "srv", action]));

  const refused = await send("H", "m1", {
    type: "finish_sign_in",
    content: { redirect: "http://127.0.0.1:5000/callback?state=bad" },
  });
  expect(refused).toMatchObject({
    content: { ok: false, error: "This sign-in is no longer running. Try again." },
  });

  calls.length = 0;
  for (const [thread, wait] of [
    ["H", "m2"],
    ["L", "m1"],
  ] as const) {
    expect(await send(thread, wait, { type: "skip" })).toMatchObject({
      content: { ok: false, error: "This card is closed." },
    });
  }
  expect(calls).toEqual([]);
});

const answerId = (digit: string) => `m-${digit.repeat(32)}`;

function phoneAnswer(
  made: ReturnType<typeof cardConversation>,
  id: string,
  thread: string,
  content: Extract<ThreadAction, { type: "answer" }>["content"],
) {
  return handlePhoneCommand(command(id, thread, { type: "answer", content }), made.phone);
}

const answered = (id: string) => ({ type: "command_result", content: { id, ok: true } });
const notAnswered = (id: string, error: string) => ({
  type: "command_result",
  content: { id, ok: false, error },
});

test("a typed card answer is confirmed when the thread takes its text", async () => {
  const made = cardConversation();
  let next = "";
  // pi takes the text, and the turn that it starts shows a card and does not end.
  made.host.driver.sendUserMessage = (async (
    _ref: SessionRef,
    _input: unknown,
    options?: { onAccepted?: () => void },
  ) => {
    next = made.choice();
    options?.onAccepted?.();
    await new Promise<never>(() => undefined);
  }) as never;
  expect(
    await phoneAnswer(made, answerId("1"), "ws:idle", { card: made.choice(), text: "neither" }),
  ).toEqual(answered(answerId("1")));
  expect(await phoneAnswer(made, answerId("2"), "ws:idle", { card: next, option: 0 })).toEqual(
    answered(answerId("2")),
  );

  const refused = cardConversation();
  refused.host.driver.sendUserMessage = async () => {
    throw new Error("the thread refused it");
  };
  const card = refused.choice();
  expect(await phoneAnswer(refused, answerId("3"), "ws:idle", { card, text: "neither" })).toEqual(
    notAnswered(answerId("3"), "the thread refused it"),
  );
  expect(refused.dialogs.has(card)).toBe(false);
});

test("a repeated card answer acts once", async () => {
  const made = cardConversation();
  const card = made.choice();
  const content = { card, option: 1, text: "keep it small" };
  const first = phoneAnswer(made, answerId("1"), "ws:idle", content);
  const during = phoneAnswer(made, answerId("1"), "ws:idle", content);
  expect(await first).toEqual(answered(answerId("1")));
  expect(await during).toEqual(answered(answerId("1")));
  expect(await phoneAnswer(made, answerId("1"), "ws:idle", content)).toEqual(
    answered(answerId("1")),
  );
  expect(made.calls).toEqual([
    { kind: "respond", thread: "idle", response: { requestId: card, value: "SQLite" } },
    { kind: "send", thread: "idle", text: "keep it small" },
  ]);
  expect(await phoneAnswer(made, answerId("2"), "ws:idle", content)).toEqual(
    notAnswered(answerId("2"), "Answered on the phone: SQLite"),
  );

  // The card stays open: the same answer is tried again, and its text goes once.
  const open = cardConversation();
  const openCard = open.choice();
  const pick = open.host.sendHostUiResponse;
  open.host.sendHostUiResponse = async () => {
    throw new Error("the runtime refused it");
  };
  open.host.withError = (async () => ({})) as never;
  const again = { card: openCard, option: 0, text: "note" };
  expect(await phoneAnswer(open, answerId("3"), "ws:busy", again)).toMatchObject({
    content: { ok: false },
  });
  open.host.sendHostUiResponse = pick;
  expect(await phoneAnswer(open, answerId("3"), "ws:busy", again)).toEqual(answered(answerId("3")));
  expect(open.calls).toEqual([
    { kind: "queue", thread: "busy", text: "note" },
    { kind: "respond", thread: "busy", response: { requestId: openCard, value: "Postgres" } },
  ]);

  // After a restart the card and the claim are gone, and the session file has the text.
  const restarted = cardConversation();
  restarted.host.driver.hasUserMessage = async () => true;
  expect(await phoneAnswer(restarted, answerId("1"), "ws:idle", content)).toEqual(
    answered(answerId("1")),
  );
  expect(restarted.calls).toEqual([]);
});
