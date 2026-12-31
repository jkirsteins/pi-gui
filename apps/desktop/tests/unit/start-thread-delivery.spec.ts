import { expect, test } from "@playwright/test";
import { sessionKey, type SessionDriverEvent, type SessionRef } from "@pi-gui/session-driver";
import type { TranscriptMessage } from "../../contracts/desktop-state";
import { createOrchestrationOwner } from "../../electron/orchestration/app-store-orchestration";

const at = "2026-12-23T00:00:00.000Z";
const caller: SessionRef = { workspaceId: "ws", sessionId: "caller" };
const started: SessionRef = { workspaceId: "ws", sessionId: "started" };

type Delivery = (
  emit: (event: SessionDriverEvent, apply: () => void) => void,
  state: { status: string; transcript: TranscriptMessage[]; threadMessageId: string },
) => Promise<void>;

function fixture(deliver: Delivery) {
  const listeners = new Set<(event: SessionDriverEvent) => void>();
  const status = new Map<string, string>([
    [sessionKey(caller), "running"],
    [sessionKey(started), "idle"],
  ]);
  const transcripts = new Map<string, TranscriptMessage[]>();
  const session = (id: string) => ({
    id,
    title: id,
    status: status.get(sessionKey({ workspaceId: "ws", sessionId: id })) ?? "idle",
    updatedAt: at,
    preview: "",
  });
  const emit = (event: SessionDriverEvent, apply: () => void) => {
    apply();
    for (const listener of listeners) listener(event);
  };
  const host = {
    orchestrationChildren: () => [],
    orchestrationState: () => ({
      orchestrationChildren: [],
      workspaces: [
        {
          id: "ws",
          name: "ws",
          path: "/tmp/ws",
          isGitRepository: false,
          sessions: [
            session("caller"),
            ...(status.has(sessionKey(started)) ? [session("started")] : []),
          ],
        },
      ],
    }),
    startThread: async () => ({ ref: started, promptDelivered: () => undefined }),
    startThreadPromptGate: async () => undefined,
    waitForStartingPrompt: async () => undefined,
    sessionFromState: (ref: SessionRef) => session(ref.sessionId),
    transcriptFor: (ref: SessionRef) => transcripts.get(sessionKey(ref)) ?? [],
    getSessionError: () => undefined,
    setSessionError: () => undefined,
    isThreadPaused: () => false,
    isStoppedForBilling: () => false,
    hasRestoredCard: () => false,
    diskLevel: () => "normal" as const,
    turnStartPending: () => false,
    getQueuedComposerMessages: () => [],
    persistUiState: async () => undefined,
    schedulePersistUiState: () => undefined,
    subscribeToSessionEvents: (listener: (event: SessionDriverEvent) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    deliverBackgroundInstruction: async (
      ref: SessionRef,
      _text: string,
      options: { threadMessage: { id: string } },
    ) => {
      const key = sessionKey(ref);
      const state = {
        get status() {
          return status.get(key) ?? "idle";
        },
        set status(value: string) {
          status.set(key, value);
        },
        get transcript() {
          return transcripts.get(key) ?? [];
        },
        set transcript(value: TranscriptMessage[]) {
          transcripts.set(key, value);
        },
        threadMessageId: options.threadMessage.id,
      };
      await deliver(emit, state);
    },
  };
  const owner = createOrchestrationOwner(
    host as unknown as Parameters<typeof createOrchestrationOwner>[0],
  );
  return {
    run: () => owner.startThreadToolResult(caller, { title: "Started", prompt: "Do the work." }),
  };
}

const update = (s: string) =>
  ({
    type: "sessionUpdated",
    sessionRef: started,
    timestamp: at,
    snapshot: { status: s },
  }) as unknown as SessionDriverEvent;

test("a run whose events reach main after its prompt call returns is reported as started", async () => {
  let lateEvents: (() => void) | undefined;
  const f = fixture(async (emit, state) => {
    // The driver's running update is acknowledged before pi starts the run.
    emit(update("running"), () => (state.status = "running"));
    // The run ends in pi; its transcript events are still on their way to main.
    lateEvents = () => {
      emit(
        {
          type: "transcriptItemAppended",
          sessionRef: started,
          timestamp: at,
          item: {},
        } as unknown as SessionDriverEvent,
        () => {
          state.transcript = [
            {
              kind: "custom",
              id: "tm",
              createdAt: at,
              customType: "pi-gui.thread-message",
              text: "x",
              threadMessage: { id: state.threadMessageId },
            } as unknown as TranscriptMessage,
          ];
        },
      );
      emit(
        {
          type: "transcriptItemAppended",
          sessionRef: started,
          timestamp: at,
          item: {},
        } as unknown as SessionDriverEvent,
        () => {
          state.transcript = [
            ...state.transcript,
            { kind: "message", id: "a", role: "assistant", createdAt: at, text: "Done." },
          ];
        },
      );
      emit(update("idle"), () => (state.status = "idle"));
    };
  });
  const result = f.run();
  await new Promise((resolve) => setTimeout(resolve, 20));
  lateEvents?.();
  const details = (await result).details;
  expect(details?.error).toBeUndefined();
});

test("a prompt that never reached the thread is still reported as not delivered", async () => {
  const f = fixture(async () => undefined);
  const details = (await f.run()).details;
  expect(details?.error).toContain("its prompt was not delivered");
});

test("a run that fails after its prompt call returns is still reported as not delivered", async () => {
  let lateEvents: (() => void) | undefined;
  const f = fixture(async (emit, state) => {
    emit(update("running"), () => (state.status = "running"));
    lateEvents = () =>
      emit(
        {
          type: "runFailed",
          sessionRef: started,
          timestamp: at,
          error: { message: "scripted failure" },
        } as unknown as SessionDriverEvent,
        () => (state.status = "failed"),
      );
  });
  const result = f.run();
  await new Promise((resolve) => setTimeout(resolve, 20));
  lateEvents?.();
  const details = (await result).details;
  expect(details?.error).toContain("its prompt was not delivered");
  expect(details?.error).toContain("scripted failure");
});

test("a run that fails more than a second after its prompt shows is still reported as not delivered", async () => {
  let showPrompt!: () => void;
  let failRun!: () => void;
  const f = fixture(async (emit, state) => {
    emit(update("running"), () => (state.status = "running"));
    showPrompt = () =>
      emit(update("running"), () => {
        state.transcript = [
          {
            kind: "custom",
            id: "tm",
            createdAt: at,
            customType: "pi-gui.thread-message",
            text: "x",
            threadMessage: { id: state.threadMessageId },
          } as unknown as TranscriptMessage,
        ];
      });
    failRun = () =>
      emit(
        {
          type: "runFailed",
          sessionRef: started,
          timestamp: at,
          error: { message: "scripted failure" },
        } as unknown as SessionDriverEvent,
        () => (state.status = "failed"),
      );
  });
  const result = f.run();
  await new Promise((resolve) => setTimeout(resolve, 20));
  showPrompt();
  await new Promise((resolve) => setTimeout(resolve, 1200));
  failRun();
  const details = (await result).details;
  expect(details?.error).toContain("its prompt was not delivered");
  expect(details?.error).toContain("scripted failure");
});

test("a thread that stops running without showing the prompt is still reported as not delivered", async () => {
  let stop!: () => void;
  const f = fixture(async (emit, state) => {
    emit(update("running"), () => (state.status = "running"));
    stop = () => emit(update("idle"), () => (state.status = "idle"));
  });
  const result = f.run();
  await new Promise((resolve) => setTimeout(resolve, 20));
  stop();
  const details = (await result).details;
  expect(details?.error).toContain("its prompt was not delivered");
});

test("a shown prompt whose run's last update is still on its way at the time limit is reported as started", async () => {
  test.setTimeout(30_000);
  let showPrompt!: () => void;
  const f = fixture(async (emit, state) => {
    emit(update("running"), () => (state.status = "running"));
    showPrompt = () =>
      emit(update("running"), () => {
        state.transcript = [
          {
            kind: "custom",
            id: "tm",
            createdAt: at,
            customType: "pi-gui.thread-message",
            text: "x",
            threadMessage: { id: state.threadMessageId },
          } as unknown as TranscriptMessage,
        ];
      });
  });
  const result = f.run();
  await new Promise((resolve) => setTimeout(resolve, 20));
  showPrompt();
  const details = (await result).details;
  expect(details?.error).toBeUndefined();
});
