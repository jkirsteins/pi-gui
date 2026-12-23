import { expect, test } from "@playwright/test";
import type { HostUiRequest, SessionDriverEvent, SessionRef } from "@pi-gui/session-driver";
import { createEmptyDesktopAppState, type DesktopAppState } from "../../contracts/desktop-state";
import type { WorkflowView } from "../../contracts/workflows";
import type { BridgeProcess } from "../../electron/remote/bridge-process";
import { phonePushSink, RemoteBridgeOwner } from "../../electron/remote/remote-bridge-owner";
import {
  ThreadNotifier,
  type PhonePush,
  type ThreadNotification,
  type ThreadNotifierOptions,
} from "../../electron/platform/thread-notifier";

type Listener = (event: SessionDriverEvent, state: DesktopAppState) => void;

const A: SessionRef = { workspaceId: "w1", sessionId: "a" };
const W: SessionRef = { workspaceId: "w1", sessionId: "w" };
const V: SessionRef = { workspaceId: "w1", sessionId: "v" };
const L: SessionRef = { workspaceId: "w1", sessionId: "l" };
const F: SessionRef = { workspaceId: "w1", sessionId: "f" };

const timestamp = "2026-12-21T00:00:00.000Z";

function fakeStore() {
  const listeners: Listener[] = [];
  return {
    store: {
      subscribeToSessionEvents: (listener: Listener) => {
        listeners.push(listener);
        return () => listeners.splice(listeners.indexOf(listener), 1);
      },
    } as unknown as ThreadNotifierOptions["store"],
    emit: (event: SessionDriverEvent, state: DesktopAppState) => {
      for (const listener of [...listeners]) listener(event, state);
    },
  };
}

const runCompleted = (sessionRef: SessionRef) =>
  ({ type: "runCompleted", sessionRef, timestamp, snapshot: {} }) as unknown as SessionDriverEvent;
const runFailed = (sessionRef: SessionRef) =>
  ({
    type: "runFailed",
    sessionRef,
    timestamp,
    error: { message: "boom" },
  }) as SessionDriverEvent;
const hostUi = (sessionRef: SessionRef, request: HostUiRequest) =>
  ({ type: "hostUiRequest", sessionRef, timestamp, request }) as SessionDriverEvent;
const confirm = (id: string): HostUiRequest => ({
  kind: "confirm",
  requestId: id,
  title: "Approve?",
  message: "Approve the plan",
});
const notice = (id: string, level: "info" | "warning"): HostUiRequest => ({
  kind: "notify",
  requestId: id,
  message: `a ${level} notice`,
  level,
});
const select = (id: string): HostUiRequest => ({
  kind: "select",
  requestId: id,
  title: "Pick one",
  options: ["x", "y"],
});

function workflowState(): DesktopAppState {
  const workflow = {
    id: "wf",
    workspaceId: F.workspaceId,
    sessionId: F.sessionId,
    parentTask: "TASK-1",
    parentTitle: "Epic",
    concurrency: 3,
    nodes: [
      {
        taskId: "TASK-1.1",
        title: "Sub",
        ordinal: 1,
        waitsOn: [],
        status: "running",
        lead: { workspaceId: L.workspaceId, sessionId: L.sessionId },
      },
    ],
  } as unknown as WorkflowView;
  return { ...createEmptyDesktopAppState(), workflows: [workflow] };
}

function recordingNotifier(pushToPhone: (push: PhonePush) => void) {
  const { store, emit } = fakeStore();
  const desktop: ThreadNotification[] = [];
  const stop = new ThreadNotifier({
    store,
    isMuted: (id) => id === W.sessionId,
    isActivelyViewed: (_state, target) => target.sessionId === V.sessionId,
    showOnDesktop: async (notification) => {
      desktop.push(notification);
    },
    pushToPhone,
  }).start();
  return { emit, desktop, stop };
}

test("the phone push follows the desktop notification decision", () => {
  const phone: PhonePush[] = [];
  const { emit, desktop, stop } = recordingNotifier((push) => phone.push(push));
  const state = workflowState();

  emit(runCompleted(A), state);
  emit(hostUi(A, notice("n1", "info")), state);
  emit(runFailed(A), state);
  emit(hostUi(A, confirm("c1")), state);
  emit(hostUi(A, notice("n2", "warning")), state);
  emit(runFailed(W), state);
  emit(hostUi(W, select("s1")), state);
  emit(runFailed(V), state);
  emit(hostUi(L, confirm("c2")), state);
  const off: DesktopAppState = {
    ...state,
    notificationPreferences: { ...state.notificationPreferences, attentionNeeded: false },
  };
  emit(hostUi(A, confirm("c3")), off);
  stop();

  expect(desktop.map((n) => n.target)).toEqual([A, A, A, F]);
  expect(phone.map((push) => push.thread)).toEqual(["w1:a", "w1:a", "w1:a", "w1:f"]);
  expect(phone.map(({ title, body }) => ({ title, body }))).toEqual(
    desktop.map(({ title, body }) => ({ title, body })),
  );
});

test("a pick reaches the running bridge process as a push input", async () => {
  const posts: unknown[] = [];
  const owner = new RemoteBridgeOwner({
    platform: "darwin",
    userDataDir: "/unused",
    settings: () => ({ enabled: true, relayUrl: "ws://127.0.0.1:1" }),
    loadPhones: () => Promise.resolve(undefined),
    savePhones: () => Promise.resolve(),
    setPhones: () => undefined,
    setStatus: () => undefined,
    launch: (): BridgeProcess => ({
      pid: 1,
      postMessage: (message) => posts.push(message),
      onMessage: () => undefined,
      onExit: () => undefined,
      kill: () => undefined,
    }),
    loadIdentity: () => Promise.resolve({ noiseKey: "a", relayKey: "b" }),
  });
  owner.sync();
  await expect.poll(() => posts.length).toBe(1);

  const state: DesktopAppState = {
    ...createEmptyDesktopAppState(),
    workspaces: [
      {
        id: "w1",
        name: "Project",
        path: "/tmp/project",
        lastOpenedAt: "2026-01-01T00:00:00.000Z",
        kind: "primary",
        isGitRepository: true,
        usesOpenSpec: false,
        sessions: [
          {
            id: "other",
            title: "Other",
            preview: "",
            status: "idle",
            hasUnseenUpdate: false,
            updatedAt: timestamp,
          },
        ],
      },
    ],
    workspaceOrder: ["w1"],
    sessionExtensionUiBySession: {
      "w1:other": {
        instanceId: "i",
        statuses: [],
        widgets: [],
        notices: [],
        pendingDialogs: [{ kind: "confirm", requestId: "c", title: "Approve?", message: "ok" }],
      },
    },
  };
  const running = recordingNotifier(phonePushSink(() => owner));
  running.emit(runFailed(A), state);
  running.emit(runCompleted(A), state);
  running.stop();
  const failed = running.desktop[0];
  expect(posts.slice(1)).toEqual([
    {
      type: "input",
      input: {
        type: "push",
        content: { thread: "w1:a", title: failed?.title, body: failed?.body, badge: 1 },
      },
    },
  ]);
  owner.dispose();

  const off = recordingNotifier(phonePushSink(() => undefined));
  expect(() => off.emit(runFailed(A), state)).not.toThrow();
  off.stop();
  expect(off.desktop.map((n) => n.target)).toEqual([A]);
});
