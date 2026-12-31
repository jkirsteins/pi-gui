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
        getEntries: () => [],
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
  // The send counts as settling only once it is waiting for the reload, so archive after that.
  while (f.record.sendsSettling === 0) await new Promise((resolve) => setImmediate(resolve));
  assert.ok(f.record.reloadInFlight);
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

function stubSessionContext(f: ReturnType<typeof fixture>) {
  Object.assign(f.record.session.sessionManager, {
    buildSessionContext: () => ({ thinkingLevel: "off", model: null }),
    getSessionFile: () => undefined,
  });
  Object.assign(f.supervisor, { syncRecordAfterSessionMutation: async () => undefined });
}

await test("an archive that lands after the guard but before the prompt stops a send that is not the user's", async () => {
  const f = fixture();
  stubSessionContext(f);
  let prompts = 0;
  Object.assign(f.record.session, {
    prompt: async () => {
      prompts += 1;
    },
  });
  // Hold the send's first snapshot write; it is past the guard and about to call pi.
  const sessions = (
    f.supervisor as unknown as {
      catalogs: { sessions: { upsertSession: (v: unknown) => Promise<void> } };
    }
  ).catalogs.sessions;
  const upsert = sessions.upsertSession.bind(sessions);
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let writes = 0;
  sessions.upsertSession = async (value: unknown) => {
    writes += 1;
    if (writes === 1) await held;
    await upsert(value);
  };
  const sending = f.supervisor.sendUserMessage(f.record.ref, { text: "scheduled ping" });
  const outcome = assert.rejects(sending, /The target thread is archived\./);
  while (writes === 0) await new Promise((resolve) => setImmediate(resolve));
  await f.supervisor.archiveSession(f.record.ref);
  const archivedAt = f.record.archivedAt;
  assert.ok(archivedAt);
  release();
  await outcome;
  assert.equal(prompts, 0);
  assert.equal(f.record.archivedAt, archivedAt);
  assert.equal(f.record.promptStarting, false);
  assert.equal(f.record.status, "idle");
  assert.equal(f.record.runningRunId, undefined);
});

await test("a message that is not the user's cannot name an extension command to reach an archived session", async () => {
  const f = fixture();
  stubSessionContext(f);
  let prompts = 0;
  Object.assign(f.record.session, {
    prompt: async () => {
      prompts += 1;
    },
  });
  Object.assign(f.supervisor, {
    isExtensionCommand: (_session: unknown, text: string) => text.startsWith("/test"),
  });
  await f.supervisor.archiveSession(f.record.ref);
  const archivedAt = f.record.archivedAt;
  assert.ok(archivedAt);
  await assert.rejects(
    f.supervisor.sendUserMessage(f.record.ref, { text: "/test now" }),
    /The target thread is archived\./,
  );
  assert.equal(prompts, 0);
  assert.equal(f.record.archivedAt, archivedAt);
  // A card button's command is explicit and was never refused.
  await f.supervisor.sendUserMessage(f.record.ref, {
    text: "/test now",
    extensionCommandOnly: true,
  });
  assert.equal(prompts, 1);
  assert.equal(f.record.archivedAt, archivedAt);
});

await test("a late queue replacement that reuses an accepted id cannot restart a stopped archived thread", async () => {
  const f = queueFixture();
  f.record.runningRunId = "run";
  f.record.status = "running";
  await f.supervisor.replaceQueuedMessages(f.record.ref, [queued("q1", "first")]);
  // Stop clears the queue but not the accepted ids; then the thread is archived.
  f.record.queuedMessages = [];
  f.record.runningRunId = undefined;
  f.record.status = "idle";
  await f.supervisor.archiveSession(f.record.ref);
  const archivedAt = f.record.archivedAt;
  assert.ok(archivedAt);
  for (const options of [undefined, { restoresArchived: true }]) {
    await assert.rejects(
      f.supervisor.replaceQueuedMessages(f.record.ref, [queued("q1", "different text")], options),
      /The target thread is archived\./,
    );
  }
  await f.record.piQueueSync.catch(() => undefined);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(f.record.queuedMessages, []);
  assert.deepEqual(f.started, []);
  assert.equal(f.record.archivedAt, archivedAt);
});

function coldFixture() {
  const f = fixture();
  stubSessionContext(f);
  const ref = f.record.ref;
  (f.supervisor as unknown as { records: Map<string, unknown> }).records.delete(sessionKey(ref));
  const state = {
    entry: {
      sessionRef: ref,
      workspaceId: ref.workspaceId,
      title: "Cold",
      updatedAt: "2026-10-24T00:00:00Z",
      status: "idle",
      sessionFilePath: "/tmp/archived-send-guard-cold.jsonl",
    } as Record<string, unknown>,
    prompts: 0,
    leaseReleases: 0,
    disposals: 0,
    runtimeBuilds: 0,
    buildGate: undefined as Promise<void> | undefined,
    onBuild: undefined as (() => void) | undefined,
    upsertGate: undefined as Promise<void> | undefined,
    onUpsert: undefined as (() => void) | undefined,
  };
  const session = Object.assign(f.record.session, {
    sessionId: ref.sessionId,
    prompt: async () => {
      state.prompts += 1;
    },
  });
  Object.assign(f.supervisor, {
    catalogs: {
      sessions: {
        getSession: async () => ({ ...state.entry }),
        upsertSession: async (value: Record<string, unknown>) => {
          state.onUpsert?.();
          await state.upsertGate;
          state.entry = { ...value };
        },
      },
      workspaces: { getWorkspace: async () => ({ workspaceId: ref.workspaceId, path: "/tmp" }) },
      setSessionFile: async () => undefined,
      getSessionFile: async () => "/tmp/archived-send-guard-cold.jsonl",
    },
    touchWorkspace: async () => undefined,
    claimSessionLease: async () => "/tmp/archived-send-guard-cold.lease",
    releaseLeasePath: async () => {
      state.leaseReleases += 1;
    },
    baseCreateOptions: () => ({}),
    createAgentSessionRuntimeImpl: async () => {
      state.runtimeBuilds += 1;
      state.onBuild?.();
      await state.buildGate;
      return {
        session,
        dispose: async () => {
          state.disposals += 1;
        },
      };
    },
    bindSessionRuntimeOrDispose: async () => undefined,
    reportLoadDiagnostics: () => undefined,
    syncLeaseHeartbeat: () => undefined,
    settleReloadsBeforeSend: async () => undefined,
  });
  return { f, ref, state, session };
}

const ticks = async (count = 10) => {
  for (let i = 0; i < count; i += 1) await new Promise((resolve) => setImmediate(resolve));
};

await test("a cold reopen does not overwrite an archive written while the runtime was being built", async () => {
  const { f, ref, state } = coldFixture();
  let finishBuild!: () => void;
  state.buildGate = new Promise<void>((resolve) => {
    finishBuild = resolve;
  });
  let building!: () => void;
  const buildStarted = new Promise<void>((resolve) => {
    building = resolve;
  });
  state.onBuild = building;
  const sending = f.supervisor.sendUserMessage(ref, { text: "scheduled ping" });
  const outcome = assert.rejects(sending, /The target thread is archived\./);
  await buildStarted;
  const archiving = f.supervisor.archiveSession(ref);
  await ticks();
  finishBuild();
  await outcome;
  await archiving;
  assert.equal(state.prompts, 0);
  assert.ok(state.entry.archivedAt, "the catalog still holds the archive");
});

await test("a cold archive that commits while a reopen is starting is seen by the reopen", async () => {
  const { f, ref, state } = coldFixture();
  let releaseArchive!: () => void;
  state.upsertGate = new Promise<void>((resolve) => {
    releaseArchive = resolve;
  });
  let archiveWriting!: () => void;
  const archiveReachedWrite = new Promise<void>((resolve) => {
    archiveWriting = resolve;
  });
  state.onUpsert = archiveWriting;
  // The archive takes the catalog-only path and stops just before its write commits.
  const archiving = f.supervisor.archiveSession(ref);
  await archiveReachedWrite;
  const sending = f.supervisor.sendUserMessage(ref, { text: "scheduled ping" });
  const outcome = assert.rejects(sending, /The target thread is archived\./);
  // Without exclusion the reopen reads the old entry, builds its record and is done by now.
  await ticks();
  releaseArchive();
  await archiving;
  await outcome;
  assert.equal(state.prompts, 0);
  assert.ok(state.entry.archivedAt, "the catalog still holds the archive");
});

await test("a reopen that fails after building the runtime releases the lease and the runtime", async () => {
  const { f, ref, state, session } = coldFixture();
  Object.assign(session.sessionManager, {
    buildSessionContext: () => {
      throw new Error("config unreadable");
    },
  });
  await assert.rejects(f.supervisor.sendUserMessage(ref, { text: "hello" }), /config unreadable/);
  assert.equal(state.runtimeBuilds, 1);
  assert.equal(state.leaseReleases, 1);
  assert.equal(state.disposals, 1);
  assert.equal(
    (f.supervisor as unknown as { records: Map<string, unknown> }).records.has(sessionKey(ref)),
    false,
  );
});

function streamingFixture() {
  const f = fixture();
  stubSessionContext(f);
  const piQueue: string[] = [];
  Object.assign(f.record, { eventQueue: Promise.resolve(), shellRuns: new Map() });
  Object.assign(f.record.session, {
    isStreaming: true,
    followUp: async (text: string) => {
      piQueue.push(text);
    },
    steer: async () => undefined,
    getFollowUpMessages: () => piQueue,
    clearQueue: () => {
      piQueue.length = 0;
    },
    abortBash: () => undefined,
    abort: async () => undefined,
  });
  f.record.runningRunId = "run";
  f.record.status = "running";
  return { ...f, piQueue };
}

function holdFirstWrite(f: ReturnType<typeof fixture>) {
  const sessions = (
    f.supervisor as unknown as {
      catalogs: { sessions: { upsertSession: (v: unknown) => Promise<void> } };
    }
  ).catalogs.sessions;
  const upsert = sessions.upsertSession.bind(sessions);
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const state = { writes: 0 };
  sessions.upsertSession = async (value: unknown) => {
    state.writes += 1;
    if (state.writes === 1) await held;
    await upsert(value);
  };
  return { release, state };
}

await test("an archive that lands while a queued send waits for an earlier queue step stops it", async () => {
  const f = streamingFixture();
  let finishEarlierStep!: () => void;
  f.record.piQueueSync = new Promise<void>((resolve) => {
    finishEarlierStep = resolve;
  });
  const sending = f.supervisor.sendUserMessage(f.record.ref, {
    text: "scheduled ping",
    deliverAs: "followUp",
  });
  const outcome = assert.rejects(sending, /The target thread is archived\./);
  while (f.record.queueStepsPending === 0) await ticks(1);
  await f.supervisor.archiveSession(f.record.ref);
  const archivedAt = f.record.archivedAt;
  assert.ok(archivedAt);
  finishEarlierStep();
  await outcome;
  assert.deepEqual(f.piQueue, []);
  assert.deepEqual(f.record.queuedMessages, []);
  assert.equal(f.record.archivedAt, archivedAt);
});

await test("a refused send does not undo a Stop that came while it was being saved", async () => {
  const f = streamingFixture();
  const hold = holdFirstWrite(f);
  const sending = f.supervisor.sendUserMessage(f.record.ref, {
    text: "scheduled ping",
    deliverAs: "followUp",
  });
  const outcome = assert.rejects(sending, /The target thread is archived\./);
  while (hold.state.writes === 0) await ticks(1);
  await f.supervisor.cancelCurrentRun(f.record.ref);
  await f.supervisor.archiveSession(f.record.ref);
  assert.equal(f.record.status, "idle");
  assert.equal(f.record.runningRunId, undefined);
  hold.release();
  await outcome;
  assert.equal(f.record.status, "idle");
  assert.equal(f.record.runningRunId, undefined);
  assert.ok(f.record.archivedAt);
});

await test("the last archived check and the hand-over to pi are one synchronous step", async () => {
  const f = fixture();
  stubSessionContext(f);
  const archivedAtPrompt: (string | undefined)[] = [];
  Object.assign(f.record.session, {
    prompt: async () => {
      archivedAtPrompt.push(f.record.archivedAt);
    },
  });
  // An archive lands one microtask turn after the send reads the archive state for its last
  // check, the earliest gap a check that itself yields would leave open.
  let archivedAt: string | undefined;
  let landed = false;
  Object.defineProperty(f.record, "archivedAt", {
    configurable: true,
    get() {
      const stack = new Error().stack ?? "";
      if (!landed && /sendCheckedMessage/.test(stack) && !/buildSnapshot/.test(stack)) {
        landed = true;
        queueMicrotask(() => {
          archivedAt = "2026-10-24T00:00:00Z";
        });
      }
      return archivedAt;
    },
    set(value: string | undefined) {
      archivedAt = value;
    },
  });
  await f.supervisor
    .sendUserMessage(f.record.ref, { text: "scheduled ping" })
    .catch(() => undefined);
  assert.ok(landed, "the send read the archive state for its last check");
  assert.ok(archivedAt, "the archive landed during the send");
  assert.deepEqual(
    archivedAtPrompt.filter((value) => value !== undefined),
    [],
    "no prompt reached pi while the record was archived",
  );
});

await test("a refused send leaves a config change that came while it was being saved", async () => {
  const f = streamingFixture();
  let level = "off";
  Object.assign(f.record.session.sessionManager, {
    buildSessionContext: () => ({ thinkingLevel: level, model: null }),
  });
  Object.assign(f.supervisor, {
    applySessionThinkingLevel: () => {
      level = "high";
    },
  });
  f.record.config = undefined;
  const hold = holdFirstWrite(f);
  const sending = f.supervisor.sendUserMessage(f.record.ref, {
    text: "scheduled ping",
    deliverAs: "followUp",
  });
  const outcome = assert.rejects(sending, /The target thread is archived\./);
  while (hold.state.writes === 0) await ticks(1);
  // Not setSessionThinkingLevel: a pick waits for the send that is held here.
  await (
    f.supervisor as unknown as {
      applyThinkingPick(ref: typeof f.record.ref, level: string): Promise<void>;
    }
  ).applyThinkingPick(f.record.ref, "high");
  await f.supervisor.archiveSession(f.record.ref);
  hold.release();
  await outcome;
  assert.deepEqual(f.record.config, { thinkingLevel: "high" });
});

await test("a new queued message that is not the user's is checked again just before it reaches pi", async () => {
  const f = streamingFixture();
  const handed: string[] = [];
  let firstHandOver!: () => void;
  const firstStarted = new Promise<void>((resolve) => {
    firstHandOver = resolve;
  });
  let letFirstGo!: () => void;
  const firstGate = new Promise<void>((resolve) => {
    letFirstGo = resolve;
  });
  Object.assign(f.record.session, {
    followUp: async (text: string) => {
      handed.push(text);
      if (handed.length === 1) {
        firstHandOver();
        await firstGate;
      }
    },
    getFollowUpMessages: () => handed,
    clearQueue: () => {
      handed.length = 0;
    },
  });
  const replacing = f.supervisor.replaceQueuedMessages(f.record.ref, [
    queued("q1", "first"),
    queued("q2", "second"),
  ]);
  const outcome = assert.rejects(replacing, /The target thread is archived\./);
  await firstStarted;
  await f.supervisor.archiveSession(f.record.ref);
  letFirstGo();
  await outcome;
  assert.deepEqual(handed, ["first"]);
  assert.deepEqual(
    f.record.queuedMessages.map((message: { id: string }) => message.id),
    ["q1"],
  );
});

await test("a message already queued does not start in a thread that was archived", async () => {
  const f = queueFixture();
  f.record.runningRunId = "run";
  f.record.status = "running";
  await f.supervisor.replaceQueuedMessages(f.record.ref, [queued("q1", "first")]);
  await f.supervisor.archiveSession(f.record.ref);
  f.record.runningRunId = undefined;
  f.record.status = "idle";
  (
    f.supervisor as unknown as { startQueuedMessageWhenIdle(record: unknown): void }
  ).startQueuedMessageWhenIdle(f.record);
  await f.record.piQueueSync.catch(() => undefined);
  await ticks();
  assert.deepEqual(f.started, []);
  assert.ok(f.record.archivedAt);
});

function shellFixture() {
  const f = fixture();
  stubSessionContext(f);
  Object.assign(f.record, { shellRuns: new Map(), eventQueue: Promise.resolve() });
  const calls = { hook: 0, executed: 0, recorded: 0, runFailed: 0 };
  Object.assign(f.record.session, {
    extensionRunner: {
      emitUserBash: async () => {
        calls.hook += 1;
        return undefined;
      },
    },
    executeBash: async () => {
      calls.executed += 1;
      return { output: "", exitCode: 0, cancelled: false, truncated: false };
    },
    recordBashResult: () => {
      calls.recorded += 1;
    },
  });
  Object.assign(f.record.session.sessionManager, {
    getLeafEntry: () => undefined,
    getCwd: () => "/tmp",
  });
  f.record.listeners.add((event: { type: string }) => {
    if (event.type === "runFailed") calls.runFailed += 1;
  });
  return { ...f, calls };
}

await test("a shell command that is not the user's is refused, with no extension hook and no recorded result, when the thread is archived while it is being saved", async () => {
  const f = shellFixture();
  const hold = holdFirstWrite(f);
  const sending = f.supervisor.sendUserMessage(f.record.ref, { text: "!echo hi" });
  const outcome = assert.rejects(sending, /The target thread is archived\./);
  while (hold.state.writes === 0) await ticks(1);
  await f.supervisor.archiveSession(f.record.ref);
  hold.release();
  await outcome;
  await ticks();
  assert.deepEqual(f.calls, { hook: 0, executed: 0, recorded: 0, runFailed: 0 });
  assert.ok(f.record.archivedAt);
  assert.equal(f.record.status, "idle");
  assert.equal(f.record.runningRunId, undefined);
  assert.equal((f.record as unknown as { shellRuns: Map<string, unknown> }).shellRuns.size, 0);
});

await test("a shell command that is not the user's does not run when the thread is archived during its extension hook", async () => {
  const f = shellFixture();
  Object.assign(f.record.session.extensionRunner, {
    emitUserBash: async () => {
      f.calls.hook += 1;
      await f.supervisor.archiveSession(f.record.ref);
      return undefined;
    },
  });
  await assert.rejects(
    f.supervisor.sendUserMessage(f.record.ref, { text: "!echo hi" }),
    /The target thread is archived\./,
  );
  assert.equal(f.calls.executed, 0);
  assert.equal(f.calls.recorded, 0);
  assert.ok(f.record.archivedAt);
});

await test("a shell command from the user still runs in a thread it restores", async () => {
  const f = shellFixture();
  await f.supervisor.archiveSession(f.record.ref);
  await f.supervisor.sendUserMessage(f.record.ref, { text: "!echo hi", restoresArchived: true });
  assert.equal(f.calls.executed, 1);
  assert.equal(f.record.archivedAt, undefined);
});

await test("a queued message that starts a turn is checked again after its save, and an archive during the save stops it", async () => {
  const f = streamingFixture();
  f.record.session.isStreaming = false;
  f.record.runningRunId = undefined;
  f.record.status = "idle";
  let prompts = 0;
  const archivedAtPrompt: (string | undefined)[] = [];
  Object.assign(f.record.session, {
    prompt: async () => {
      prompts += 1;
      archivedAtPrompt.push(f.record.archivedAt);
    },
  });
  f.record.queuedMessages = [queued("q1", "queued ping")];
  f.piQueue.push("queued ping");
  const hold = holdFirstWrite(f);
  (
    f.supervisor as unknown as { startQueuedMessageWhenIdle(record: unknown): void }
  ).startQueuedMessageWhenIdle(f.record);
  while (hold.state.writes === 0) await ticks(1);
  await f.supervisor.archiveSession(f.record.ref);
  hold.release();
  await f.record.piQueueSync.catch(() => undefined);
  await ticks(20);
  assert.equal(prompts, 0);
  assert.ok(f.record.archivedAt);
  assert.deepEqual(
    f.record.queuedMessages.map((message: { id: string }) => message.id),
    ["q1"],
  );
});
