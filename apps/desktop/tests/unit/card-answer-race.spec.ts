import { expect, test } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import { createConversationOwner } from "../../electron/conversation/app-store-composer";
import { CardClaims } from "../../electron/conversation/card-claims";

const ref: SessionRef = { workspaceId: "ws", sessionId: "sess" };
const KEY = "ws:sess";
const CLOSED = "This question was closed before your answer reached it. Your message was not sent.";

type Call = { kind: "queue" | "send" | "respond"; text?: string; response?: unknown };

function gate() {
  let release!: () => void;
  const open = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { open, release };
}

function raceHost(status: "idle" | "running") {
  const calls: Call[] = [];
  const dialogs = new Map<string, unknown>();
  const holds = {
    write: undefined as Promise<void> | undefined,
    respond: undefined as Promise<void> | undefined,
    refuse: undefined as string | undefined,
  };
  const failures = { write: undefined as string | undefined };
  const sessionErrors = new Map<string, { message: string }>();
  const card = (requestId: string) => {
    dialogs.set(requestId, {
      kind: "select",
      requestId,
      title: "Which database?",
      options: ["Postgres", "SQLite"],
    });
  };
  const write = async (kind: "queue" | "send", text: string) => {
    if (holds.write) await holds.write;
    if (failures.write) throw new Error(failures.write);
    calls.push({ kind, text });
  };
  const host = {
    initialize: async () => undefined,
    conversationState: {
      transcriptCache: new Map<string, readonly unknown[]>(),
      activeAssistantMessageBySession: new Map<string, string>(),
      sessionErrorsBySession: sessionErrors,
      composerDraftsBySession: new Map<string, string>(),
      composerAttachmentsBySession: new Map<string, readonly unknown[]>(),
      loadedTranscriptKeys: new Set<string>([KEY]),
      sessionCommandsBySession: new Map<string, readonly unknown[]>(),
    },
    driver: {
      sendUserMessage: async (_ref: SessionRef, input: { text?: string }) =>
        write("send", input.text ?? ""),
      replaceQueuedMessages: async (_ref: SessionRef, messages: readonly { text: string }[]) =>
        write("queue", messages.at(-1)?.text ?? ""),
      unarchiveSession: async () => undefined,
    },
    cardClaims: new CardClaims(),
    ensureSessionReady: async () => undefined,
    runtimeForWorkspace: () => undefined,
    sessionFromState: () => ({
      updatedAt: "2026-09-21T00:00:00.000Z",
      title: "Target",
      status,
    }),
    hasPendingQuestion: () => dialogs.size > 0,
    pendingDialog: (_ref: SessionRef, requestId: string) => dialogs.get(requestId) as never,
    sendHostUiResponse: async (_ref: SessionRef, response: { requestId: string }) => {
      calls.push({ kind: "respond", response });
      dialogs.delete(response.requestId);
      if (holds.respond) await holds.respond;
      if (holds.refuse) throw new Error(holds.refuse);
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
    withSessionError: async (_ref: SessionRef, error: unknown) => {
      sessionErrors.set(KEY, { message: error instanceof Error ? error.message : String(error) });
      return {} as never;
    },
    withError: async () => ({}) as never,
    emit: () => ({}) as never,
  };
  const owner = createConversationOwner(host as never);
  return { host, owner, calls, dialogs, holds, failures, card };
}

test("the first answer wins and a later one changes nothing", async () => {
  const running = raceHost("running");
  running.card("c1");
  const phone = (
    answer:
      { requestId: string; option?: number; text?: string } | { requestId: string; dismiss: true },
  ) => running.owner.answerCardFromPhone(ref, answer);

  const held = gate();
  running.holds.write = held.open;
  const first = phone({ requestId: "c1", option: 0, text: "phone text" });
  await new Promise((resolve) => setImmediate(resolve));
  await expect(
    running.owner.answerQuestionCard(ref, { requestId: "c1", option: "SQLite", text: "desk text" }),
  ).rejects.toThrow(CLOSED);
  await running.owner.closeQuestionCard(ref, { requestId: "c1", cancelled: true });
  expect(await phone({ requestId: "c1", option: 1 })).toEqual({
    ok: false,
    error: "Answered on the phone: Postgres",
  });
  held.release();
  expect(await first).toEqual({ ok: true });
  expect(running.calls).toEqual([
    { kind: "queue", text: "phone text" },
    { kind: "respond", response: { requestId: "c1", value: "Postgres", replied: true } },
  ]);

  const before = running.calls.length;
  await running.owner.answerQuestionCard(ref, { requestId: "c1", option: "SQLite" });
  expect(running.calls).toHaveLength(before);
  expect(await phone({ requestId: "c1", option: 1 })).toEqual({
    ok: false,
    error: "Answered on the phone: Postgres",
  });
  running.holds.write = undefined;

  const idle = raceHost("idle");
  idle.card("c2");
  const respondHeld = gate();
  idle.holds.respond = respondHeld.open;
  const desk = idle.owner.answerQuestionCard(ref, { requestId: "c2", option: "SQLite" });
  await new Promise((resolve) => setImmediate(resolve));
  const lost = { ok: false, error: "Answered on the desktop: SQLite" };
  expect(await idle.owner.answerCardFromPhone(ref, { requestId: "c2", option: 0 })).toEqual(lost);
  expect(await idle.owner.answerCardFromPhone(ref, { requestId: "c2", dismiss: true })).toEqual(
    lost,
  );
  respondHeld.release();
  await desk;
  expect(idle.calls).toEqual([{ kind: "respond", response: { requestId: "c2", value: "SQLite" } }]);

  const text = raceHost("running");
  text.card("c3");
  const textHeld = gate();
  text.holds.write = textHeld.open;
  const deskText = text.owner.answerQuestionCard(ref, { requestId: "c3", text: "neither" });
  await new Promise((resolve) => setImmediate(resolve));
  expect(await text.owner.answerCardFromPhone(ref, { requestId: "c3", option: 0 })).toEqual({
    ok: false,
    error: "Answered on the desktop in text.",
  });
  textHeld.release();
  await deskText;

  const refused = raceHost("running");
  refused.card("c4");
  refused.failures.write = "the driver refused it";
  expect(
    await refused.owner.answerCardFromPhone(ref, { requestId: "c4", option: 0, text: "note" }),
  ).toEqual({ ok: false, error: "the driver refused it" });
  expect(refused.dialogs.has("c4")).toBe(true);
  refused.failures.write = undefined;
  await refused.owner.answerQuestionCard(ref, { requestId: "c4", option: "SQLite" });
  expect(refused.calls).toEqual([
    { kind: "respond", response: { requestId: "c4", value: "SQLite" } },
  ]);

  const stopped = raceHost("running");
  stopped.card("c5");
  stopped.dialogs.delete("c5");
  expect(await stopped.owner.answerCardFromPhone(ref, { requestId: "c5", option: 0 })).toEqual({
    ok: false,
    error: "This card is already closed.",
  });
  expect(stopped.calls).toEqual([]);

  const confirmCard = (made: ReturnType<typeof raceHost>, id: string) => {
    made.dialogs.set(id, { kind: "confirm", requestId: id, title: "Approve?", message: "m" });
  };

  const stale = raceHost("idle");
  confirmCard(stale, "s1");
  const staleHeld = gate();
  stale.holds.respond = staleHeld.open;
  const winner = stale.owner.answerCardFromPhone(ref, { requestId: "s1", option: 0 });
  await new Promise((resolve) => setImmediate(resolve));
  const cancelled = stale.owner.closeQuestionCard(ref, { requestId: "s1", confirmed: false });
  staleHeld.release();
  await cancelled;
  expect(await winner).toEqual({ ok: true });
  expect(stale.calls).toEqual([
    { kind: "respond", response: { requestId: "s1", confirmed: true } },
  ]);

  const board = raceHost("idle");
  confirmCard(board, "b1");
  await board.owner.closeQuestionCard(ref, { requestId: "b1", confirmed: true });
  expect(await board.owner.answerCardFromPhone(ref, { requestId: "b1", option: 0 })).toEqual({
    ok: false,
    error: "Answered on the desktop: Confirm",
  });

  const rejected = raceHost("idle");
  confirmCard(rejected, "x1");
  rejected.holds.refuse = "runtime rejected the response";
  expect(await rejected.owner.answerCardFromPhone(ref, { requestId: "x1", option: 0 })).toEqual({
    ok: false,
    error: "runtime rejected the response",
  });
  expect(await rejected.owner.answerCardFromPhone(ref, { requestId: "x1", option: 0 })).toEqual({
    ok: false,
    error: "This card is already closed.",
  });

  const prompt = raceHost("idle");
  prompt.dialogs.set("prompt", { kind: "input", requestId: "prompt", title: "Name?" });
  await prompt.owner.closeQuestionCard(ref, { requestId: "prompt", value: "typed" });
  expect(prompt.calls).toEqual([
    { kind: "respond", response: { requestId: "prompt", value: "typed" } },
  ]);
});

test("a card the user closes says so to the runtime", async () => {
  const idle = raceHost("idle");
  for (const id of ["desk", "phone"]) idle.card(id);
  for (const id of ["deskConfirm", "phoneConfirm"])
    idle.dialogs.set(id, { kind: "confirm", requestId: id, title: "Approve?", message: "m" });
  await idle.owner.closeQuestionCard(ref, { requestId: "desk", cancelled: true });
  await idle.owner.answerCardFromPhone(ref, { requestId: "phone", dismiss: true });
  await idle.owner.closeQuestionCard(ref, { requestId: "deskConfirm", confirmed: false });
  await idle.owner.answerCardFromPhone(ref, { requestId: "phoneConfirm", dismiss: true });
  expect(idle.calls.map((call) => (call as { response: unknown }).response)).toEqual([
    { requestId: "desk", cancelled: true, byUser: true },
    { requestId: "phone", cancelled: true, byUser: true },
    { requestId: "deskConfirm", confirmed: false, byUser: true },
    { requestId: "phoneConfirm", confirmed: false, byUser: true },
  ]);
});
