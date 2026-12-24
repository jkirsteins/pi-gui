import { expect, test } from "@playwright/test";
import { sessionKey, type SessionDriverEvent, type SessionRef } from "@pi-gui/session-driver";
import type { TranscriptMessage } from "../../contracts/desktop-state";
import { createOrchestrationOwner } from "../../electron/orchestration/app-store-orchestration";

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
      { kind: "message", id: "a", role: "assistant", createdAt: new Date().toISOString(), text: reply },
    ]);
    emit(ref, "idle");
  };
  let onWorkerDelivery: (ref: SessionRef, text: string, messageId?: string) => Promise<void> =
    async () => undefined;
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
    getSessionError: (ref: SessionRef) => errors.get(sessionKey(ref)),
    setSessionError: (ref: SessionRef, message: string) => {
      errors.set(sessionKey(ref), message);
      sessionErrors.push(message);
    },
    isThreadPaused: () => false,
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
      await onWorkerDelivery(ref, text);
    },
    deliverBackgroundInstruction: async (
      ref: SessionRef,
      text: string,
      options: { threadMessage: { id: string } },
    ) => {
      if (ref.sessionId === "lead") {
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
    addCreated: (ref: SessionRef) => {
      createdRef = ref;
      known.add(ref.sessionId);
    },
    send: () => owner.sendMessageToThreadToolResult(lead, { threadId: "child-1", message: "Do it." }),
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
