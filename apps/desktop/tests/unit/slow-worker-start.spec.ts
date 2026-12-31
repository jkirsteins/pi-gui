import { expect, test } from "@playwright/test";
import { sessionKey, type SessionDriverEvent, type SessionRef } from "@pi-gui/session-driver";
import type { TranscriptMessage } from "../../contracts/desktop-state";
import {
  createOrchestrationOwner,
  toPersistedOrchestrationChildren,
} from "../../electron/orchestration/app-store-orchestration";
import { decodePersistedOrchestrationChild } from "../../electron/persistence/app-store-persistence";

const at = "2026-12-24T00:00:00.000Z";
const lead: SessionRef = { workspaceId: "ws", sessionId: "lead" };
const worker: SessionRef = { workspaceId: "ws", sessionId: "worker" };

type ChildRecord = Record<string, unknown> & { noticeDue?: unknown };

function fixture() {
  const listeners = new Set<(event: SessionDriverEvent) => void>();
  const status = new Map<string, string>([
    [sessionKey(lead), "running"],
    [sessionKey(worker), "idle"],
  ]);
  const transcripts = new Map<string, TranscriptMessage[]>();
  const errors = new Map<string, string>();
  const known = new Set<string>(["lead", "worker"]);
  let children: ChildRecord[] = [
    {
      id: "child-1",
      parentWorkspaceId: "ws",
      parentSessionId: "lead",
      childWorkspaceId: "ws",
      childSessionId: "worker",
      title: "Worker",
      goal: "g",
      status: "idle",
      evidence: [],
      transcript: [],
      latestTranscript: "",
      createdAt: at,
      updatedAt: at,
    },
  ];
  const session = (id: string) => ({
    id,
    title: id,
    status: status.get(sessionKey({ workspaceId: "ws", sessionId: id })) ?? "idle",
    updatedAt: at,
    preview: "",
  });
  const parentDeliveries: string[] = [];
  const workerDeliveries: string[] = [];
  const sessionErrors: string[] = [];
  let reportToLead = false;
  let composerHandlesError = false;
  let onSetSessionError: () => void = () => undefined;
  let hold!: { release: () => void; fail: (message: string) => void; promise: Promise<void> };
  {
    let release!: () => void;
    let reject!: (error: Error) => void;
    const promise = new Promise<void>((resolve, rej) => {
      release = resolve;
      reject = rej;
    });
    hold = { release, fail: (message) => reject(new Error(message)), promise };
  }
  let owner!: ReturnType<typeof createOrchestrationOwner>;
  let createdRef: SessionRef = worker;
  const emit = (ref: SessionRef, s: string) => {
    status.set(sessionKey(ref), s);
    const event = {
      type: "sessionUpdated",
      sessionRef: ref,
      timestamp: at,
      snapshot: { status: s },
    } as unknown as SessionDriverEvent;
    for (const l of listeners) l(event);
    owner.handleChildSessionEvent(event);
  };
  /** The held worker start: the run happens, then ends with a reply. */
  const runWorker = (ref: SessionRef, text: string, reply: string, messageId?: string) => {
    emit(ref, "running");
    transcripts.set(sessionKey(ref), [
      {
        kind: "custom",
        id: "tm",
        createdAt: at,
        customType: "pi-gui.thread-message",
        text,
        ...(messageId ? { threadMessage: { id: messageId } } : {}),
      } as unknown as TranscriptMessage,
      {
        kind: "message",
        id: "a",
        role: "assistant",
        createdAt: new Date().toISOString(),
        text: reply,
      },
    ]);
    emit(ref, "idle");
  };
  let onWorkerDelivery: (
    ref: SessionRef,
    text: string,
    messageId?: string,
  ) => Promise<void> = async () => undefined;
  const host = {
    childStartTimeoutMs: 30,
    initialize: async () => undefined,
    orchestrationChildren: () => children,
    replaceOrchestrationChildren: (next: ChildRecord[]) => (children = [...next]),
    orchestrationState: () => ({
      orchestrationChildren: children,
      workspaces: [
        {
          id: "ws",
          name: "ws",
          path: "/tmp/ws",
          isGitRepository: false,
          sessions: [...known].map(session),
        },
      ],
    }),
    workspaceRefFromState: () => ({ workspaceId: "ws", path: "/tmp/ws", displayName: "ws" }),
    buildCreateSessionOptions: async () => ({}),
    isBuiltinExtensionEnabled: () => false,
    driver: {
      createSession: async () => ({
        ref: createdRef,
        title: "Brief",
        status: "idle",
        preview: "",
        updatedAt: at,
      }),
    },
    seedSession: () => undefined,
    ensureSessionSubscription: async () => undefined,
    ensureSessionReady: async () => undefined,
    refreshState: async () => undefined,
    waitForStartingPrompt: async () => undefined,
    sessionFromState: (ref: SessionRef) => session(ref.sessionId),
    transcriptForKey: (key: string) => transcripts.get(key) ?? [],
    transcriptFor: (ref: SessionRef) => transcripts.get(sessionKey(ref)) ?? [],
    replaceTranscript: (ref: SessionRef, items: TranscriptMessage[]) =>
      transcripts.set(sessionKey(ref), items),
    getSessionError: (ref: SessionRef) => errors.get(sessionKey(ref)),
    setSessionError: (ref: SessionRef, message: string) => {
      errors.set(sessionKey(ref), message);
      sessionErrors.push(message);
      onSetSessionError();
    },
    isThreadPaused: () => false,
    isStoppedForBilling: () => false,
    hasRestoredCard: () => false,
    isHeldByPause: () => false,
    turnStartPending: () => false,
    turnStartGranted: () => false,
    lastRunOutcome: () => "completed",
    getQueuedComposerMessages: () => [],
    persistUiState: async () => undefined,
    schedulePersistUiState: () => undefined,
    subscribeToSessionEvents: (listener: (event: SessionDriverEvent) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    submitComposerToSession: async (ref: SessionRef, text: string) => {
      workerDeliveries.push(text);
      try {
        await onWorkerDelivery(ref, text);
      } catch (error) {
        if (!composerHandlesError) throw error;
        errors.set(sessionKey(ref), (error as Error).message);
      }
    },
    deliverBackgroundInstruction: async (
      ref: SessionRef,
      text: string,
      options: { threadMessage: { id: string } },
    ) => {
      if (ref.sessionId === "lead" && !reportToLead) {
        parentDeliveries.push(text);
        return undefined;
      }
      workerDeliveries.push(text);
      await onWorkerDelivery(ref, text, options.threadMessage.id);
      return undefined;
    },
  };
  owner = createOrchestrationOwner(
    host as unknown as Parameters<typeof createOrchestrationOwner>[0],
  );
  return {
    owner,
    hold,
    parentDeliveries,
    workerDeliveries,
    sessionErrors,
    children: () => children,
    setWorkerDelivery: (fn: typeof onWorkerDelivery) => (onWorkerDelivery = fn),
    runWorker,
    emit,
    setReportToLead: (value: boolean) => {
      reportToLead = value;
    },
    setOnSessionError: (fn: () => void) => {
      onSetSessionError = fn;
    },
    setComposerHandlesError: () => {
      composerHandlesError = true;
    },
    transcript: (ref: SessionRef, items: TranscriptMessage[]) =>
      transcripts.set(sessionKey(ref), items),
    addCreated: (ref: SessionRef) => {
      createdRef = ref;
      known.add(ref.sessionId);
    },
    send: () =>
      owner.sendMessageToThreadToolResult(lead, { threadId: "child-1", message: "Do it." }),
  };
}

test("a slow start is reported as delivered and the parent is woken when the run ends", async () => {
  const f = fixture();
  f.setWorkerDelivery(async (ref, text, id) => {
    await f.hold.promise;
    f.runWorker(ref, text, "Done 7Q", id);
  });
  const result = await f.send();
  expect(result.details?.error).toBeUndefined();
  expect(result.details?.status).toBe("starting");
  const text = (result.content[0] as { text: string }).text;
  expect(text).toContain("Delivered message");
  expect(text).toContain("Do not send the message again");
  expect(text).toContain("[Worker run ended]");
  expect(f.children()[0].noticeDue).toBeDefined();
  expect(f.parentDeliveries).toHaveLength(0);

  f.hold.release();
  await f.hold.promise;
  await f.owner.childNoticesSettled();
  expect(f.workerDeliveries).toHaveLength(1);
  expect(f.parentDeliveries).toHaveLength(1);
  expect(f.parentDeliveries[0]).toContain("Status: completed");
  expect(f.parentDeliveries[0]).toContain("Done 7Q");
  expect(f.children()[0].noticeDue).toBeUndefined();
});

test("a slow first start of a new worker is not an error", async () => {
  const f = fixture();
  const created: SessionRef = { workspaceId: "ws", sessionId: "new-worker" };
  f.addCreated(created);
  f.setWorkerDelivery(async (ref, text) => {
    await f.hold.promise;
    f.runWorker(ref, text, "Brief done 4K");
  });
  const result = await f.owner.createChildThreadToolResult(lead, {
    prompt: "Do the brief.",
    toolCallId: "call-1",
  });
  expect(result.details?.error).toBeUndefined();
  expect(result.details?.deliveryStatus).toBe("starting");
  expect((result.content[0] as { text: string }).text).toContain("initialPrompt: starting");
  expect((result.content[0] as { text: string }).text).toContain("do not create it again");
  expect((result.content[0] as { text: string }).text).toContain("[Worker run ended]");
  await f.owner.childNoticesSettled();
  expect(f.parentDeliveries).toHaveLength(0);

  f.hold.release();
  await f.hold.promise;
  await f.owner.childNoticesSettled();
  expect(f.workerDeliveries).toHaveLength(1);
  expect(f.parentDeliveries).toHaveLength(1);
  expect(f.parentDeliveries[0]).toContain("Status: completed");
  expect(f.parentDeliveries[0]).toContain("Brief done 4K");
});

test("a delivery that fails after a slow start ends with a failed notice", async () => {
  const f = fixture();
  f.setWorkerDelivery(async () => f.hold.promise);
  const result = await f.send();
  expect(result.details?.error).toBeUndefined();
  expect(result.details?.status).toBe("starting");

  f.hold.fail("session load failed");
  await f.hold.promise.catch(() => undefined);
  await new Promise((resolve) => setImmediate(resolve));
  await f.owner.childNoticesSettled();
  expect(f.parentDeliveries).toHaveLength(1);
  expect(f.parentDeliveries[0]).toContain("Status: failed");
  expect(f.sessionErrors).toEqual(["session load failed"]);
  expect(f.children()[0].noticeDue).toBeUndefined();
});

test("a send that fails before the app stops waiting is still an error", async () => {
  const f = fixture();
  f.setWorkerDelivery(async () => {
    throw new Error("session load failed");
  });
  const result = await f.send();
  expect(result.details?.error).toContain("session load failed");
  await f.owner.childNoticesSettled();
  expect(f.children()[0].noticeDue).toBeUndefined();
  expect(f.parentDeliveries).toHaveLength(0);
});

test("a slow start result is not delivered again when its tool call finishes", async () => {
  const f = fixture();
  f.setWorkerDelivery(async () => f.hold.promise);
  const output = await f.send();
  expect(output.details?.status).toBe("starting");
  const callId = "send-call";
  f.transcript(lead, [
    { kind: "tool", callId, toolName: "send_message_to_thread", status: "done" },
  ] as TranscriptMessage[]);
  await f.owner.handleOrchestrationThreadToolResult({
    type: "toolFinished",
    sessionRef: lead,
    callId,
    success: true,
    output,
  } as never);
  expect(f.workerDeliveries).toHaveLength(1);
});

test("a new worker's brief that fails after a slow start ends with a failed notice", async () => {
  const f = fixture();
  const created: SessionRef = { workspaceId: "ws", sessionId: "new-worker" };
  f.addCreated(created);
  f.setComposerHandlesError();
  f.setWorkerDelivery(async () => f.hold.promise);
  const result = await f.owner.createChildThreadToolResult(lead, {
    prompt: "Do the brief.",
    toolCallId: "call-1",
  });
  expect(result.details?.deliveryStatus).toBe("starting");
  f.hold.fail("session load failed");
  await new Promise((resolve) => setImmediate(resolve));
  await f.owner.childNoticesSettled();
  expect(f.parentDeliveries).toHaveLength(1);
  expect(f.parentDeliveries[0]).toContain("Status: failed");
  expect(
    f.children().find((entry) => entry.childSessionId === "new-worker")?.noticeDue,
  ).toBeUndefined();
});

test("a report that fails after a slow start leaves the worker's notice", async () => {
  const f = fixture();
  f.setWorkerDelivery(async () => {
    f.emit(worker, "running");
    await new Promise(() => {});
  });
  expect((await f.send()).details?.status).toBe("starting");
  f.emit(lead, "idle");
  f.setReportToLead(true);
  f.setWorkerDelivery(async () => f.hold.promise);
  const report = await f.owner.sendMessageToThreadToolResult(worker, {
    threadId: "lead",
    message: "Report.",
  });
  expect(report.details?.status).toBe("starting");
  f.hold.fail("session load failed");
  await new Promise((resolve) => setImmediate(resolve));
  f.setReportToLead(false);
  f.runWorker(worker, "Do it.", "Report fallback");
  await f.owner.childNoticesSettled();
  expect(f.parentDeliveries).toHaveLength(1);
  expect(f.parentDeliveries[0]).toContain("Report fallback");
});

test("a late report failure does not bring back a notice already sent", async () => {
  const f = fixture();
  f.setWorkerDelivery(async () => {
    f.emit(worker, "running");
    await new Promise(() => {});
  });
  expect((await f.send()).details?.status).toBe("starting");
  f.emit(lead, "idle");
  f.setReportToLead(true);
  f.setWorkerDelivery(async () => f.hold.promise);
  const report = await f.owner.sendMessageToThreadToolResult(worker, {
    threadId: "lead",
    message: "Report.",
  });
  expect(report.details?.status).toBe("starting");

  // The lead wakes separately and sends new work while the report is still in flight.
  f.emit(lead, "running");
  f.setReportToLead(false);
  f.setWorkerDelivery(async () => undefined);
  const second = await f.owner.sendMessageToThreadToolResult(lead, {
    threadId: "child-1",
    message: "New work.",
  });
  expect(second.details?.error).toBeUndefined();
  f.runWorker(worker, "New work.", "The worker completed both requests.");
  await f.owner.childNoticesSettled();
  expect(f.parentDeliveries).toHaveLength(1);

  f.hold.fail("report delivery failed");
  await new Promise((resolve) => setImmediate(resolve));
  await f.owner.childNoticesSettled();
  expect(f.parentDeliveries).toHaveLength(1);
});

test("requests sent at the same moment keep their own notices", async () => {
  const f = fixture();
  let releaseSecond!: () => void;
  const secondHeld = new Promise<void>((resolve) => {
    releaseSecond = resolve;
  });
  f.setWorkerDelivery(async (ref, text, id) => {
    if (text.endsWith("Do it.")) {
      await f.hold.promise;
    } else {
      await secondHeld;
      f.runWorker(ref, text, "Second run done", id);
    }
  });
  const original = Date.prototype.toISOString;
  Date.prototype.toISOString = () => "2000-01-01T00:00:00.000Z";
  try {
    const [first, second] = await Promise.all([
      f.send(),
      f.owner.sendMessageToThreadToolResult(lead, { threadId: "child-1", message: "New work." }),
    ]);
    expect(first.details?.status).toBe("starting");
    expect(second.details?.status).toBe("starting");
  } finally {
    Date.prototype.toISOString = original;
  }
  f.hold.fail("first delivery failed");
  await new Promise((resolve) => setImmediate(resolve));
  await f.owner.childNoticesSettled();
  releaseSecond();
  await new Promise((resolve) => setImmediate(resolve));
  await f.owner.childNoticesSettled();
  expect(f.parentDeliveries.join("\n")).toContain("Second run done");
  expect(f.parentDeliveries).toHaveLength(1);
  expect(f.children()[0].noticeDue).toBeUndefined();
});

test("a late failure does not take a notice that a newer send installs meanwhile", async () => {
  const f = fixture();
  f.setWorkerDelivery(async () => f.hold.promise);
  expect((await f.send()).details?.status).toBe("starting");
  let releaseSecond!: () => void;
  const secondHeld = new Promise<void>((resolve) => {
    releaseSecond = resolve;
  });
  f.setWorkerDelivery(async (ref, text, id) => {
    await secondHeld;
    f.runWorker(ref, text, "Second run done", id);
  });
  let second!: ReturnType<typeof f.send>;
  f.setOnSessionError(() => {
    second = f.owner.sendMessageToThreadToolResult(lead, {
      threadId: "child-1",
      message: "New work.",
    });
  });
  f.hold.fail("first delivery failed");
  await new Promise((resolve) => setImmediate(resolve));
  expect((await second).details?.status).toBe("starting");
  releaseSecond();
  await new Promise((resolve) => setImmediate(resolve));
  await f.owner.childNoticesSettled();
  expect(f.parentDeliveries.join("\n")).toContain("Second run done");
  expect(f.parentDeliveries).toHaveLength(1);
});

test("an early failure leaves a newer request's notice", async () => {
  const f = fixture();
  let releaseSecond!: () => void;
  const secondHeld = new Promise<void>((resolve) => {
    releaseSecond = resolve;
  });
  let beganSecond!: () => void;
  const secondStarted = new Promise<void>((resolve) => {
    beganSecond = resolve;
  });
  f.setWorkerDelivery(async (ref, text, id) => {
    if (text.endsWith("Do it.")) {
      await f.hold.promise;
    } else {
      beganSecond();
      await secondHeld;
      f.runWorker(ref, text, "Second run done", id);
    }
  });
  const first = f.send();
  const second = f.owner.sendMessageToThreadToolResult(lead, {
    threadId: "child-1",
    message: "New work.",
  });
  await secondStarted;
  f.hold.fail("first delivery failed");
  expect((await first).details?.error).toContain("first delivery failed");
  releaseSecond();
  await second;
  await f.owner.childNoticesSettled();
  expect(f.parentDeliveries.join("\n")).toContain("Second run done");
  expect(f.parentDeliveries).toHaveLength(1);
});

async function startHeldReport(f: ReturnType<typeof fixture>) {
  f.setWorkerDelivery(async () => {
    f.emit(worker, "running");
    await new Promise(() => {});
  });
  expect((await f.send()).details?.status).toBe("starting");
  f.emit(lead, "idle");
  f.setReportToLead(true);
  f.setWorkerDelivery(async () => f.hold.promise);
  const report = await f.owner.sendMessageToThreadToolResult(worker, {
    threadId: "lead",
    message: "Report.",
  });
  expect(report.details?.status).toBe("starting");
}

test("a notice owed while a report is on its way is saved and loaded", async () => {
  const f = fixture();
  await startHeldReport(f);
  const owed = f.children()[0].noticeDue as { id: string; requestedAt: string } | undefined;
  expect(owed).toBeDefined();
  const persisted = toPersistedOrchestrationChildren(
    // The fake host's supervision loop is not a valid saved one, so it is left out.
    f
      .children()
      .map(({ supervisionLoop: _loop, ...child }) => ({ ...child, status: "running" })) as never,
  );
  const decoded = decodePersistedOrchestrationChild(persisted?.[0], "child-1");
  expect(decoded.noticeDue).toEqual({
    id: owed?.id,
    requestedAt: owed?.requestedAt,
    runSeen: false,
  });
});

test("a report still on its way does not cancel the worker's notice", async () => {
  const f = fixture();
  await startHeldReport(f);
  f.hold.release();
  await new Promise((resolve) => setImmediate(resolve));
  f.setReportToLead(false);
  f.runWorker(worker, "Do it.", "Work done 2R.");
  await f.owner.childNoticesSettled();
  expect(f.parentDeliveries).toHaveLength(1);
  expect(f.parentDeliveries[0]).toContain("Status: completed");
  expect(f.children()[0].noticeDue).toBeUndefined();
});

test("a report and a follow-up that both fail still leave the worker's notice", async () => {
  const f = fixture();
  await startHeldReport(f);
  f.emit(lead, "running");
  f.setReportToLead(false);
  let rejectFollowUp!: (error: Error) => void;
  const followUpDelivery = new Promise<void>((_, reject) => {
    rejectFollowUp = reject;
  });
  let beganFollowUp!: () => void;
  const followUpStarted = new Promise<void>((resolve) => {
    beganFollowUp = resolve;
  });
  f.setWorkerDelivery(async () => {
    beganFollowUp();
    await followUpDelivery;
  });
  const followUp = f.owner.sendMessageToThreadToolResult(lead, {
    threadId: "child-1",
    message: "New work.",
  });
  await followUpStarted;
  f.hold.fail("report delivery failed");
  await new Promise((resolve) => setImmediate(resolve));
  rejectFollowUp(new Error("follow-up delivery failed"));
  expect((await followUp).details?.error).toContain("follow-up delivery failed");
  f.runWorker(worker, "Do it.", "The worker completed its original work.");
  await f.owner.childNoticesSettled();
  expect(f.parentDeliveries).toHaveLength(1);
  expect(f.children()[0].noticeDue).toBeUndefined();
});

test("two slow reports from one run end with exactly one notice", async () => {
  const f = fixture();
  await startHeldReport(f);
  let deliverSecond!: () => void;
  const secondReport = new Promise<void>((resolve) => {
    deliverSecond = resolve;
  });
  f.setWorkerDelivery(async () => secondReport);
  const second = await f.owner.sendMessageToThreadToolResult(worker, {
    threadId: "lead",
    message: "Second report.",
  });
  expect(second.details?.status).toBe("starting");
  f.setReportToLead(false);
  f.hold.fail("first report delivery failed");
  await new Promise((resolve) => setImmediate(resolve));
  f.runWorker(worker, "Do it.", "Work completed.");
  await f.owner.childNoticesSettled();
  deliverSecond();
  await new Promise((resolve) => setImmediate(resolve));
  await f.owner.childNoticesSettled();
  expect(f.parentDeliveries).toHaveLength(1);
  expect(f.parentDeliveries[0]).toContain("Status: completed");
});

test("a late failure of an older send leaves a newer request's notice", async () => {
  const f = fixture();
  f.setWorkerDelivery(async () => f.hold.promise);
  expect((await f.send()).details?.status).toBe("starting");
  let delivered!: () => void;
  const began = new Promise<void>((resolve) => {
    delivered = resolve;
  });
  let finishSecond!: () => void;
  const secondHeld = new Promise<void>((resolve) => {
    finishSecond = resolve;
  });
  f.setWorkerDelivery(async (ref, text, id) => {
    delivered();
    await secondHeld;
    f.runWorker(ref, text, "Second run done", id);
  });
  const second = f.owner.sendMessageToThreadToolResult(lead, {
    threadId: "child-1",
    message: "New work.",
  });
  await began;
  f.hold.fail("session load failed");
  await new Promise((resolve) => setImmediate(resolve));
  await f.owner.childNoticesSettled();
  finishSecond();
  await second;
  await f.owner.childNoticesSettled();
  expect(f.parentDeliveries.join("\n")).toContain("Second run done");
  expect(f.parentDeliveries).toHaveLength(1);
});
