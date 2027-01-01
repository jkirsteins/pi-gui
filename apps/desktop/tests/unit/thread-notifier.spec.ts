import { expect, test } from "@playwright/test";
import type { HostUiRequest, SessionDriverEvent, SessionRef } from "@pi-gui/session-driver";
import { createEmptyDesktopAppState, type DesktopAppState } from "../../contracts/desktop-state";
import type { ProviderLimitStatus } from "../../contracts/limit-status";
import type { WorkflowView } from "../../contracts/workflows";
import type { BridgeProcess } from "../../electron/remote/bridge-process";
import { phonePushSink, RemoteBridgeOwner } from "../../electron/remote/remote-bridge-owner";
import {
  ThreadNotifier,
  type PhonePush,
  type LimitNotification,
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
    showLimitOnDesktop: async () => undefined,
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
  // A lead's confirmation goes to the workflow thread's agent, so nobody is notified. Its text
  // prompt is the user's, and names the workflow thread.
  emit(hostUi(L, confirm("c2")), state);
  emit(hostUi(L, { kind: "input", requestId: "i1", title: "Name it" }), state);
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

const ejected = (sessionRef: SessionRef, reason: string) =>
  ({ type: "mergeQueueEjected", sessionRef, timestamp, reason }) as SessionDriverEvent;

test("an eject notifies the desktop and the phone once", () => {
  const phone: PhonePush[] = [];
  const { emit, desktop, stop } = recordingNotifier((push) => phone.push(push));
  const state = workflowState();

  emit(ejected(A, "CI failed on a2 after one re-run: lint"), state);
  emit(ejected(V, "CI failed on b2: lint (no run to re-run)"), state);
  emit(ejected(L, "not merged within 30 minutes of the go-ahead"), state);
  stop();

  expect(desktop.map((n) => n.target)).toEqual([A, F]);
  expect(desktop[0]?.body).toBe("Fixing before merge: CI failed on a2 after one re-run: lint");
  expect(phone.map((push) => push.thread)).toEqual(["w1:a", "w1:f"]);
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

  const state = createEmptyDesktopAppState();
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
        content: { thread: "w1:a", title: failed?.title, body: failed?.body },
      },
    },
  ]);
  owner.dispose();

  const off = recordingNotifier(phonePushSink(() => undefined));
  expect(() => off.emit(runFailed(A), state)).not.toThrow();
  off.stop();
  expect(off.desktop.map((n) => n.target)).toEqual([A]);
});

const MERGE_OPTIONS = ["Merge and archive", "Merge, keep open", "Not yet"];
const MERGE_TITLE = "PR #21 is ready. Merge it?";

function selectCard(id: string, options: readonly string[], quickAnswer: boolean): HostUiRequest {
  return {
    kind: "select",
    requestId: id,
    title: MERGE_TITLE,
    options: [...options],
    ...(quickAnswer ? { quickAnswer: true } : {}),
  } as HostUiRequest;
}

function stateWithDialogs(
  base: DesktopAppState,
  owner: SessionRef,
  dialogs: readonly HostUiRequest[],
  quickAnswers: boolean,
): DesktopAppState {
  return {
    ...base,
    quickAnswers,
    sessionExtensionUiBySession: {
      [`${owner.workspaceId}:${owner.sessionId}`]: {
        instanceId: "i",
        statuses: [],
        widgets: [],
        pendingDialogs: dialogs,
        notices: [],
      } as unknown as DesktopAppState["sessionExtensionUiBySession"][string],
    },
  };
}

test("the phone push carries the quick answer exactly when the sidebar rule gives the card", async () => {
  const phone: PhonePush[] = [];
  const { emit, desktop, stop } = recordingNotifier((push) => phone.push(push));
  const base = workflowState();

  const r1 = selectCard("r1", MERGE_OPTIONS, true);
  const event1 = hostUi(A, r1);
  const state1 = stateWithDialogs(base, A, [r1], true);
  emit(event1, state1);
  emit(event1, stateWithDialogs(base, A, [r1], false));
  const r2 = selectCard("r2", ["x", "y"], false);
  emit(hostUi(A, r2), stateWithDialogs(base, A, [r2], true));
  const r3 = selectCard("r3", ["a", "b", "c", "d"], true);
  emit(hostUi(A, r3), stateWithDialogs(base, A, [r3], true));
  const r4 = confirm("r4");
  const r5 = selectCard("r5", ["x", "y"], true);
  emit(hostUi(A, r5), stateWithDialogs(base, A, [r4, r5], true));
  const r6 = selectCard("r6", MERGE_OPTIONS, true);
  emit(hostUi(L, r6), stateWithDialogs(base, L, [r6], true));
  stop();

  // r6 is a lead's card: it goes to the workflow thread's agent, so it pushes nothing.
  expect(desktop).toHaveLength(5);
  expect(phone).toHaveLength(5);
  expect(phone.map(({ title, body }) => ({ title, body }))).toEqual(
    desktop.map(({ title, body }) => ({ title, body })),
  );
  expect(phone[0]?.thread).toBe("w1:a");
  expect(phone[0]?.quick).toEqual({ thread: "w1:a", card: "r1", options: MERGE_OPTIONS });
  for (const push of phone.slice(1)) expect("quick" in push).toBe(false);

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
  const running = recordingNotifier(phonePushSink(() => owner));
  running.emit(event1, state1);
  running.stop();
  expect(posts.slice(1)).toEqual([
    {
      type: "input",
      input: {
        type: "push",
        content: {
          thread: "w1:a",
          title: running.desktop[0]?.title,
          body: MERGE_TITLE,
          quick: { thread: "w1:a", card: "r1", options: MERGE_OPTIONS },
        },
      },
    },
  ]);
  owner.dispose();
});

test("a merge notice and a marked Done card reach the Mac and the phone the same way", () => {
  const { store, emit } = fakeStore();
  const desktop: ThreadNotification[] = [];
  const phone: PhonePush[] = [];
  let viewed = false;
  const notifier = new ThreadNotifier({
    store,
    isMuted: () => false,
    isActivelyViewed: () => viewed,
    showOnDesktop: async (notification) => {
      desktop.push(notification);
    },
    showLimitOnDesktop: async () => undefined,
    pushToPhone: (push) => phone.push(push),
  });
  const stop = notifier.start();
  const state = {
    ...createEmptyDesktopAppState(),
    workspaces: [{ id: "w1", sessions: [{ id: "l", title: "ship it" }] }],
    notificationPreferences: { backgroundFailure: false, attentionNeeded: false },
  } as unknown as DesktopAppState;
  const merged = "PR #21 merged into main by the lead's decision. Ships it.";

  notifier.notifyMerge(L, merged, state);
  viewed = true;
  notifier.notifyMerge(L, merged, state);
  emit(
    hostUi(L, {
      kind: "select",
      requestId: "d0",
      title: `${merged} Mark ship it done?`,
      options: ["Done, keep open"],
      alwaysNotify: true,
    }),
    state,
  );
  viewed = false;
  emit(
    hostUi(L, {
      kind: "select",
      requestId: "d1",
      title: `${merged} Mark ship it done?\n\nShips it.`,
      options: ["Done, keep open"],
      alwaysNotify: true,
    }),
    state,
  );
  emit(
    hostUi(L, {
      kind: "select",
      requestId: "d2",
      title: "PR #21 merged. Mark ship it done?",
      options: ["Done, keep open"],
    }),
    state,
  );
  stop();

  expect(desktop.map(({ target, title, body }) => ({ target, title, body }))).toEqual([
    { target: L, title: "ship it", body: merged },
    { target: L, title: "ship it", body: `${merged} Mark ship it done?` },
  ]);
  expect(phone.map(({ thread, title, body }) => ({ thread, title, body }))).toEqual(
    desktop.map(({ title, body }) => ({ thread: "w1:l", title, body })),
  );
});

const mcpWait = (sessionRef: SessionRef, ...servers: string[]) =>
  ({ type: "mcpWaitStarted", sessionRef, timestamp, servers }) as unknown as SessionDriverEvent;

test("a run that starts to wait for an MCP server notifies once and names it", () => {
  const H: SessionRef = { workspaceId: "w1", sessionId: "h" };
  const phone: PhonePush[] = [];
  const { emit, desktop, stop } = recordingNotifier((push) => phone.push(push));
  const state = {
    ...workflowState(),
    workspaces: [
      {
        id: "w1",
        sessions: [
          { id: "a", title: "Plain thread" },
          { id: "h", title: "Helper" },
          { id: "l", title: "Subtask lead" },
        ],
      },
    ],
  } as unknown as DesktopAppState;

  emit(mcpWait(A, "github"), state);
  emit(mcpWait(H, "github", "linear"), state);
  emit(mcpWait(L, "github"), state);
  emit(mcpWait(W, "github"), state);
  emit(mcpWait(V, "github"), state);
  emit(mcpWait(A, "github"), {
    ...state,
    notificationPreferences: { ...state.notificationPreferences, attentionNeeded: false },
  });
  stop();

  const one = 'Waiting for MCP server "github"';
  expect(desktop).toEqual([
    { target: A, title: "Plain thread", body: one },
    { target: H, title: "Helper", body: 'Waiting for MCP servers "github" and "linear"' },
    { target: L, title: "Subtask lead", body: one },
  ]);
  expect(phone).toEqual(
    desktop.map(({ title, body }, index) => ({
      thread: ["w1:a", "w1:h", "w1:l"][index],
      title,
      body,
    })),
  );
});

test("limit notifications reach both devices and follow the settings", () => {
  const desktop: LimitNotification[] = [];
  const phone: PhonePush[] = [];
  const notifier = new ThreadNotifier({
    store: fakeStore().store,
    isMuted: () => true,
    isActivelyViewed: () => true,
    showOnDesktop: async () => undefined,
    showLimitOnDesktop: async (notification) => {
      desktop.push(notification);
    },
    pushToPhone: (push) => phone.push(push),
  });
  const reset = new Date(Date.now() + 3 * 3_600_000).toISOString();
  const statuses: ProviderLimitStatus[] = [
    { provider: "anthropic", kind: "refused", billing: "plan", resetsAt: reset, stoppedThreads: 0 },
    { provider: "anthropic", kind: "extraUsage", billing: "plan", stoppedThreads: 0 },
    {
      provider: "anthropic",
      kind: "approaching",
      billing: "plan",
      resetsAt: reset,
      windowMinutes: 300,
      usedPercent: 82,
      stoppedThreads: 0,
    },
  ];
  const all = (backgroundFailure: boolean, attentionNeeded: boolean) => {
    const base = createEmptyDesktopAppState();
    const state = {
      ...base,
      notificationPreferences: {
        ...base.notificationPreferences,
        backgroundFailure,
        attentionNeeded,
      },
    };
    for (const status of statuses) notifier.notifyProviderLimit(status, state);
  };

  all(true, true);
  all(false, true);
  all(true, false);

  const reached = "Anthropic plan limit reached";
  const extra = "Anthropic extra usage is billed";
  const near = "Anthropic plan: 82% of 5-hour limit used";
  expect(desktop.map((notification) => notification.title)).toEqual([
    reached,
    extra,
    near,
    extra,
    near,
    reached,
  ]);
  expect(phone).toEqual(desktop.map(({ title, body }) => ({ thread: "limits", title, body })));
});

test("a stalled task notifies the thread the user can write in", () => {
  const { store } = fakeStore();
  const desktop: ThreadNotification[] = [];
  const phone: PhonePush[] = [];
  let viewed = false;
  const muted = new Set([L.sessionId]);
  const notifier = new ThreadNotifier({
    store,
    isMuted: (id) => muted.has(id),
    isActivelyViewed: () => viewed,
    showOnDesktop: async (notification) => {
      desktop.push(notification);
    },
    showLimitOnDesktop: async () => undefined,
    pushToPhone: (push) => phone.push(push),
  });
  const state = {
    ...createEmptyDesktopAppState(),
    workspaces: [
      {
        id: "w1",
        sessions: [
          { id: "a", title: "Regular lead" },
          { id: "f", title: "Epic" },
        ],
      },
    ],
  } as unknown as DesktopAppState;
  const work = (label: string, lead: SessionRef, recipient: SessionRef) => ({
    key: label,
    label,
    lead,
    recipient,
    threads: [],
    waiting: false,
  });
  const silentMs = 135 * 60_000;

  notifier.notifyStalled(work("Implementer", A, A), silentMs, state);
  notifier.notifyStalled(work("TASK-1.1 (Sub)", L, F), silentMs, state);
  viewed = true;
  notifier.notifyStalled(work("Implementer", A, A), silentMs, state);
  viewed = false;
  muted.add(A.sessionId);
  notifier.notifyStalled(work("Implementer", A, A), silentMs, state);
  muted.delete(A.sessionId);
  notifier.notifyStalled(work("Implementer", A, A), silentMs, {
    ...state,
    notificationPreferences: { ...state.notificationPreferences, backgroundFailure: false },
  });

  expect(desktop).toEqual([
    {
      target: A,
      title: "Regular lead",
      body: "Task stalled: Implementer has written nothing for 2 h 15 min.",
    },
    {
      target: F,
      title: "Epic",
      body: "Task stalled: TASK-1.1 (Sub) has written nothing for 2 h 15 min.",
    },
  ]);
  expect(phone).toEqual(
    desktop.map(({ title, body }, index) => ({
      thread: ["w1:a", "w1:f"][index],
      title,
      body,
    })),
  );
});
