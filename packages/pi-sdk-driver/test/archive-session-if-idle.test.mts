import test from "node:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { JsonCatalogStore } from "@pi-gui/catalogs/node";
import assert from "node:assert/strict";
import { sessionKey } from "@pi-gui/session-driver";
import { SessionSupervisor } from "../dist/session-supervisor.js";
import { sessionRunOutcome } from "../dist/session-supervisor-utils.js";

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
    billingHolder: {},
    queuedStartScheduled: false,
    restoredRequestIds: new Set<string>(),
    queuedStartRecheck: false,
    sendsSettling: 0,
    queueStepsPending: 0,
    piQueueSync: Promise.resolve() as Promise<unknown>,
    startedQueuedMessageIds: new Set<string>(),
    taken: [],
    unhandedLiteralIds: new Set<string>(),
    acceptedQueuedMessageIds: new Set<string>(),
    reloadInFlight: undefined as Promise<void> | undefined,
    reloadPending: false,
    queuedMessages: [] as unknown[],
    heldThreadMessages: [] as unknown[],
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
      getFollowUpMessages: (): string[] => [],
      // pi's agent holds the newest messages of the record that pi's own queue still counts.
      get agent() {
        const count = this.getFollowUpMessages().length;
        const held = count ? (record.queuedMessages as { id: string }[]).slice(-count) : [];
        return {
          steeringQueue: { messages: [] },
          followUpQueue: { messages: held.map(({ id }) => ({ clientMessageId: id })) },
        };
      },
      clearQueue: () => undefined,
      sessionManager: {
        getEntries: () => [],
        getBranch: () => [{ type: "message", id: "reply-1", message: { role: "assistant" } }],
      },
    },
  };
  const supervisor = new SessionSupervisor({
    catalogStorage: {
      sessions: {
        upsertSession: async (value: unknown) => {
          writes.push(value);
        },
      },
    } as never,
  });
  (supervisor as unknown as { records: Map<string, unknown> }).records.set(
    sessionKey(record.ref),
    record,
  );
  return { supervisor, record, writes, emitted };
}

await test("idle archive preserves history and uses the normal archive/restore persistence path", async () => {
  const f = fixture();
  const history = f.record.session.messages;
  await f.supervisor.archiveSessionIfIdle(f.record.ref);
  assert.ok(f.record.archivedAt);
  assert.equal(f.writes.length, 1);
  assert.deepEqual(f.emitted, ["sessionUpdated"]);
  assert.equal(f.record.session.messages, history);
  await f.supervisor.unarchiveSession(f.record.ref);
  assert.equal(f.record.archivedAt, undefined);
  assert.equal(f.record.session.messages, history);
});

const busyCases: Record<string, (record: ReturnType<typeof fixture>["record"]) => void> = {
  "running turn": (r) => {
    r.runningRunId = "run";
  },
  "prompt about to start": (r) => {
    r.promptStarting = true;
  },
  "streaming or waiting on a tool": (r) => {
    r.session.isStreaming = true;
  },
  compaction: (r) => {
    r.session.isCompacting = true;
  },
  "extension command": (r) => {
    r.extensionCommandsRunning = 1;
  },
  "queued follow-up": (r) => {
    r.queuedMessages = [{ text: "keep working" }];
  },
  "runtime queue": (r) => {
    r.session.pendingMessageCount = 1;
  },
  "scheduled queue start": (r) => {
    r.queuedStartScheduled = true;
  },
  "send waiting for reloads to settle": (r) => {
    r.sendsSettling = 1;
  },
  "taken queue entry": (r) => {
    r.startingQueuedMessage = { text: "next" };
  },
  "run stopped but not yet settled by pi": (r) => {
    Object.assign(r, { runAwaitingSettle: true });
  },
  "pending dialog": (r) => {
    r.pendingHostUiRequests.set("permission", {});
  },
};
for (const [name, mutate] of Object.entries(busyCases)) {
  await test(`idle archive refuses ${name} without a write or cancellation`, async () => {
    const f = fixture();
    mutate(f.record);
    await assert.rejects(f.supervisor.archiveSessionIfIdle(f.record.ref));
    assert.equal(f.record.archivedAt, undefined);
    assert.equal(f.writes.length, 0);
    assert.equal(f.emitted.length, 0);
  });
}
await test("idle archive takes a failed session with nothing in flight", async () => {
  const f = fixture();
  f.record.status = "failed";
  await f.supervisor.archiveSessionIfIdle(f.record.ref);
  assert.ok(f.record.archivedAt);
  assert.equal(f.writes.length, 1);
  assert.deepEqual(f.emitted, ["sessionUpdated"]);
});
await test("idle archive checks after awaiting session loading, not an earlier idle snapshot", async () => {
  const f = fixture();
  const promise = f.supervisor.archiveSessionIfIdle(f.record.ref);
  f.record.promptStarting = true;
  await assert.rejects(promise);
  assert.equal(f.writes.length, 0);
});
await test("idle archive leaves the finished-work decision to the caller", async () => {
  const f = fixture();
  f.record.session.messages = [{ role: "assistant", stopReason: "aborted", content: "partial" }];
  await f.supervisor.archiveSessionIfIdle(f.record.ref);
  assert.ok(f.record.archivedAt);
});
await test("a leftover queue recheck hint after the queue drained does not block archiving", async () => {
  const f = fixture();
  f.record.queuedStartRecheck = true;
  await f.supervisor.archiveSessionIfIdle(f.record.ref);
  assert.ok(f.record.archivedAt);
});

await test("idle archive refuses a send that is still waiting for a reload to settle", async () => {
  const f = fixture();
  let finishReload!: () => void;
  f.record.reloadInFlight = new Promise<void>((resolve) => {
    finishReload = resolve;
  });
  const sending = f.supervisor.sendUserMessage(f.record.ref, { text: "one more thing" });
  await assert.rejects(f.supervisor.archiveSessionIfIdle(f.record.ref), /not archived/);
  assert.equal(f.record.archivedAt, undefined);
  assert.equal(f.writes.length, 0);
  f.record.reloadInFlight = undefined;
  finishReload();
  await sending.catch(() => undefined);
  assert.equal(f.record.sendsSettling, 0);
});

await test("idle archive refuses while a queue change is still being applied", async () => {
  const f = fixture();
  const replacing = f.supervisor.replaceQueuedMessages(f.record.ref, []);
  await assert.rejects(f.supervisor.archiveSessionIfIdle(f.record.ref), /not archived/);
  assert.equal(f.record.archivedAt, undefined);
  await replacing;
  assert.equal(f.record.queueStepsPending, 0);
  await f.supervisor.archiveSessionIfIdle(f.record.ref);
  assert.ok(f.record.archivedAt);
});

await test("a send that started after an archive landed brings the thread back", async () => {
  const f = fixture();
  await f.supervisor.archiveSessionIfIdle(f.record.ref);
  assert.ok(f.record.archivedAt);
  // The fixture has no real pi session, so the prompt itself fails after the send starts.
  await f.supervisor
    .sendUserMessage(f.record.ref, { text: "one more thing", restoresArchived: true })
    .catch(() => undefined);
  assert.equal(f.record.archivedAt, undefined);
});

await test("a queued message starting does not undo the user's archive", async () => {
  const f = fixture();
  await f.supervisor.archiveSession(f.record.ref);
  const archivedAt = f.record.archivedAt;
  assert.ok(archivedAt);
  const supervisor = f.supervisor as unknown as {
    sendReadyMessage(record: unknown, input: { text: string }): Promise<void>;
  };
  await supervisor.sendReadyMessage(f.record, { text: "queued follow-up" }).catch(() => undefined);
  assert.equal(f.record.archivedAt, archivedAt);
});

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

await test("a follow-up queued while an agent archive landed brings the thread back before it starts", async () => {
  const f = queueFixture();
  // The app accepted the follow-up while the child ran, then awaited before queueing it.
  // Meanwhile the child settled and the parent agent archived it.
  await f.supervisor.archiveSessionIfIdle(f.record.ref);
  assert.ok(f.record.archivedAt);
  await f.supervisor.replaceQueuedMessages(f.record.ref, [queued("q1", "one more thing")], {
    restoresArchived: true,
  });
  await f.record.piQueueSync;
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(f.started, [{ text: "one more thing", archived: false }]);
  assert.equal(f.record.archivedAt, undefined);
});

await test("editing or removing what was already queued keeps the user's archive", async () => {
  const f = queueFixture();
  f.record.runningRunId = "run";
  f.record.status = "running";
  await f.supervisor.replaceQueuedMessages(f.record.ref, [queued("q1", "first")]);
  await f.supervisor.archiveSession(f.record.ref);
  const archivedAt = f.record.archivedAt;
  assert.ok(archivedAt);
  await f.supervisor.replaceQueuedMessages(f.record.ref, [queued("q1", "first, edited")]);
  assert.equal(f.record.archivedAt, archivedAt);
  await f.supervisor.replaceQueuedMessages(f.record.ref, []);
  assert.equal(f.record.archivedAt, archivedAt);
  assert.deepEqual(f.started, []);
});

await test("a late edit of a message Stop cleared does not undo the user's archive", async () => {
  const f = queueFixture();
  f.record.runningRunId = "run";
  f.record.status = "running";
  await f.supervisor.replaceQueuedMessages(f.record.ref, [queued("q1", "first")]);
  // Stop clears the queue; the user then archives; an edit of q1 started before Stop lands.
  f.record.queuedMessages = [];
  await f.supervisor.archiveSession(f.record.ref);
  const archivedAt = f.record.archivedAt;
  await assert.rejects(
    f.supervisor.replaceQueuedMessages(f.record.ref, [queued("q1", "first, edited")]),
    /The target thread is archived\./,
  );
  assert.equal(f.record.archivedAt, archivedAt);
  assert.deepEqual(f.record.queuedMessages, []);
});

await test("idle archive takes a session whose newest reply a Stop marked", async () => {
  const f = fixture();
  // The mark the catalog loaded into the record, on the branch's newest reply.
  Object.assign(f.record, { stoppedReplyId: "reply-1" });
  assert.equal(
    sessionRunOutcome({ session: f.record.session as never, stoppedReplyId: "reply-1" }),
    "stopped",
  );
  await f.supervisor.archiveSessionIfIdle(f.record.ref);
  assert.ok(f.record.archivedAt);
  assert.deepEqual(f.emitted, ["sessionUpdated"]);
});

await test("a failed archive write rolls the archive stamp back so a later snapshot cannot save it", async () => {
  const f = fixture();
  const sessions = (f.supervisor as unknown as { catalogs: { sessions: Record<string, unknown> } })
    .catalogs.sessions;
  let fail = true;
  Object.assign(sessions, {
    upsertSession: async (value: { archivedAt?: string }) => {
      if (fail) throw new Error("disk full");
      f.writes.push(value);
    },
  });
  await assert.rejects(f.supervisor.archiveSessionIfIdle(f.record.ref), /disk full/);
  assert.equal(f.record.archivedAt, undefined);
  assert.equal(f.emitted.length, 0);
  fail = false;
  await (
    f.supervisor as unknown as { persistSnapshot(record: unknown): Promise<void> }
  ).persistSnapshot(f.record);
  assert.equal(f.writes.length, 1);
  assert.equal((f.writes[0] as { archivedAt?: string }).archivedAt, undefined);
});

await test("a failure after the catalog entry committed leaves memory and a fresh catalog reader in agreement", async () => {
  const f = fixture();
  const catalogFilePath = join(await mkdtemp(join(tmpdir(), "archive-late-")), "catalogs.json");
  const real = new JsonCatalogStore({ catalogFilePath });
  Object.assign(f.record, { sessionFile: "/tmp/archive-probe/session.jsonl" });
  Object.assign(f.supervisor, {
    catalogs: Object.assign(Object.create(real) as JsonCatalogStore, {
      setSessionFile: async () => {
        throw new Error("disk full");
      },
    }),
  });
  const outcome = await f.supervisor.archiveSessionIfIdle(f.record.ref).then(
    () => "archived" as const,
    () => "rejected" as const,
  );
  const stored = await new JsonCatalogStore({ catalogFilePath }).sessions.getSession(f.record.ref);
  assert.equal(Boolean(f.record.archivedAt), Boolean(stored?.archivedAt));
  assert.equal(outcome === "archived", Boolean(stored?.archivedAt));
});
