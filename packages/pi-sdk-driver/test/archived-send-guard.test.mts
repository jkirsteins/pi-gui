import test from "node:test";
import assert from "node:assert/strict";
import { sessionKey } from "@pi-gui/session-driver";
import { SessionSupervisor } from "../dist/session-supervisor.js";

function fixture() {
  const writes: unknown[] = [];
  const emitted: string[] = [];
  const record = {
    ref: { workspaceId: "ws", sessionId: "child" },
    workspace: { workspaceId: "ws", path: "/tmp/archive-probe" },
    title: "Completed child",
    updatedAt: "2026-10-24T00:00:00Z",
    status: "idle",
    archivedAt: undefined as string | undefined,
    runningRunId: undefined as string | undefined,
    promptStarting: false,
    extensionCommandsRunning: 0,
    queuedStartScheduled: false,
    queuedStartRecheck: false,
    sendsSettling: 0,
    queueStepsPending: 0,
    piQueueSync: Promise.resolve() as Promise<unknown>,
    startedQueuedMessageIds: new Set<string>(),
    acceptedQueuedMessageIds: new Set<string>(),
    reloadInFlight: undefined as Promise<void> | undefined,
    reloadPending: false,
    queuedMessages: [] as unknown[],
    startingQueuedMessage: undefined as unknown,
    pendingHostUiRequests: new Map(),
    closed: false,
    listeners: new Set([
      (event: { type: string }) => {
        emitted.push(event.type);
      },
    ]),
    session: {
      isStreaming: false,
      isCompacting: false,
      pendingMessageCount: 0,
      messages: [{ role: "assistant", stopReason: "stop", content: "done" }] as {
        role: string;
        stopReason?: string;
        content: string;
      }[],
      getSteeringMessages: () => [],
      getFollowUpMessages: () => [],
      clearQueue: () => undefined,
      sessionManager: {
        getBranch: () => [{ type: "message", id: "reply-1", message: { role: "assistant" } }],
      },
    },
  };
  // The catalog's stopped-run marks, by session key, as the guarded archive reads them.
  const marks = new Map<string, string>();
  const supervisor = new SessionSupervisor({
    catalogStorage: {
      sessions: {
        upsertSession: async (value: unknown) => {
          writes.push(value);
        },
        setStoppedReplyId: async (ref: { workspaceId: string; sessionId: string }, id?: string) => {
          if (id === undefined) marks.delete(sessionKey(ref));
          else marks.set(sessionKey(ref), id);
        },
        archiveSessionUnlessStopped: async (
          ref: { workspaceId: string; sessionId: string },
          _archivedAt: string,
          newestReplyId: string | undefined,
        ) => newestReplyId === undefined || marks.get(sessionKey(ref)) !== newestReplyId,
      },
    } as never,
  });
  (supervisor as unknown as { records: Map<string, unknown> }).records.set(
    sessionKey(record.ref),
    record,
  );
  return { supervisor, record, writes, emitted, marks };
}

function queueFixture() {
  const f = fixture();
  const piQueue: string[] = [];
  const session = f.record.session as typeof f.record.session & Record<string, unknown>;
  Object.assign(f.record, { eventQueue: Promise.resolve() });
  Object.assign(session, {
    followUp: async (text: string) => {
      piQueue.push(text);
    },
    steer: async () => undefined,
    getFollowUpMessages: () => piQueue,
    clearQueue: () => {
      piQueue.length = 0;
    },
  });
  const started: { text: string; archived: boolean }[] = [];
  Object.assign(f.supervisor, {
    sendReadyMessage: async (record: { archivedAt?: string }, input: { text: string }) => {
      started.push({ text: input.text, archived: Boolean(record.archivedAt) });
    },
  });
  return { ...f, started };
}

function queued(id: string, text: string) {
  return {
    id,
    text,
    mode: "followUp" as const,
    createdAt: "2026-10-26T00:00:00Z",
    updatedAt: "2026-10-26T00:00:00Z",
  };
}

await test("an archive that lands while a send that is not the user's waits is not undone", async () => {
  const f = fixture();
  let finishReload!: () => void;
  f.record.reloadInFlight = new Promise<void>((resolve) => {
    finishReload = resolve;
  });
  let prompts = 0;
  Object.assign(f.record.session.sessionManager, {
    buildSessionContext: () => ({ thinkingLevel: "off", model: null }),
  });
  Object.assign(f.record.session, {
    prompt: async () => {
      prompts += 1;
    },
  });
  const sending = f.supervisor.sendUserMessage(f.record.ref, { text: "scheduled ping" });
  const outcome = assert.rejects(sending, /The target thread is archived\./);
  await f.supervisor.archiveSession(f.record.ref);
  const archivedAt = f.record.archivedAt;
  assert.ok(archivedAt);
  f.record.reloadInFlight = undefined;
  finishReload();
  await outcome;
  assert.equal(f.record.archivedAt, archivedAt);
  assert.equal(prompts, 0);
  assert.equal(f.record.promptStarting, false);
  assert.equal(f.record.status, "idle");
});

await test("a queued message that is not the user's is refused for an archived session", async () => {
  const f = queueFixture();
  f.record.runningRunId = "run";
  f.record.status = "running";
  await f.supervisor.archiveSession(f.record.ref);
  const archivedAt = f.record.archivedAt;
  assert.ok(archivedAt);
  await assert.rejects(
    f.supervisor.replaceQueuedMessages(f.record.ref, [queued("q1", "scheduled ping")]),
    /The target thread is archived\./,
  );
  assert.equal(f.record.archivedAt, archivedAt);
  assert.deepEqual(f.record.queuedMessages, []);
});

await test("a send from the user still brings a thread back from the archive", async () => {
  const idle = fixture();
  await idle.supervisor.archiveSession(idle.record.ref);
  assert.ok(idle.record.archivedAt);
  let prompted = 0;
  Object.assign(idle.record.session.sessionManager, {
    buildSessionContext: () => ({ thinkingLevel: "off", model: null }),
  });
  Object.assign(idle.record.session, {
    prompt: async () => {
      prompted += 1;
    },
  });
  await idle.supervisor
    .sendUserMessage(idle.record.ref, { text: "hello", restoresArchived: true })
    .catch(() => undefined);
  assert.equal(idle.record.archivedAt, undefined);
  assert.equal(prompted, 1);

  const running = queueFixture();
  running.record.runningRunId = "run";
  running.record.status = "running";
  await running.supervisor.archiveSession(running.record.ref);
  assert.ok(running.record.archivedAt);
  await running.supervisor.replaceQueuedMessages(running.record.ref, [queued("q1", "more")], {
    restoresArchived: true,
  });
  assert.equal(running.record.archivedAt, undefined);
  assert.equal(running.record.queuedMessages.length, 1);
});
