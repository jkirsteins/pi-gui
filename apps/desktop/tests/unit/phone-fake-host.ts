import type { TaskReport } from "../../contracts/task-report";
import os from "node:os";
import path from "node:path";
import type { SessionRef } from "@pi-gui/session-driver";
import type { Message } from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import {
  createEmptyDesktopAppState,
  type DesktopAppState,
  type QueuedComposerMessage,
  type SessionExtensionUiUpdate,
  type SessionRecord,
  type WorkspaceRecord,
} from "../../contracts/desktop-state";
import type {
  BacklogRepository,
  BacklogResult,
  BacklogTaskFull,
  BacklogTaskList,
} from "../../contracts/backlog";
import type { TranscriptMessage } from "../../contracts/timeline-types";
import { readThreadIntent } from "../../electron/workbench/thread-intent";
import type { PhoneViewHost } from "../../electron/remote/phone-view";

export function session(
  id: string,
  title: string,
  extra: Partial<SessionRecord> = {},
): SessionRecord {
  return {
    id,
    title,
    preview: "",
    status: "idle",
    hasUnseenUpdate: false,
    updatedAt: "2026-09-21T12:00:00.000Z",
    ...extra,
  };
}

export function stateOf(
  sessions: readonly SessionRecord[],
  extra: Partial<DesktopAppState> = {},
): DesktopAppState {
  const workspace: WorkspaceRecord = {
    id: "ws",
    name: "Project",
    path: "/tmp/project",
    lastOpenedAt: "2026-01-01T00:00:00.000Z",
    kind: "primary",
    isGitRepository: true,
    usesOpenSpec: false,
    sessions,
  };
  return {
    ...createEmptyDesktopAppState(),
    workspaces: [workspace],
    workspaceOrder: ["ws"],
    ...extra,
  };
}

export function fakeClock() {
  let now = 0;
  const timers: { at: number; callback: () => void; id: number }[] = [];
  let nextId = 0;
  return {
    clock: {
      now: () => now,
      setTimer: (callback: () => void, ms: number) => {
        const id = nextId++;
        timers.push({ at: now + ms, callback, id });
        return id;
      },
      clearTimer: (handle: unknown) => {
        const index = timers.findIndex((timer) => timer.id === handle);
        if (index >= 0) timers.splice(index, 1);
      },
    },
    at: () => now,
    advanceTo(to: number) {
      for (;;) {
        timers.sort((a, b) => a.at - b.at);
        const due = timers[0];
        if (!due || due.at > to) break;
        timers.shift();
        now = due.at;
        due.callback();
      }
      now = to;
    },
  };
}

export function fakeHost(initial: DesktopAppState, now: () => number = () => 0) {
  let current = initial;
  const stateListeners: ((state: DesktopAppState) => void)[] = [];
  const uiListeners: ((update: SessionExtensionUiUpdate) => void)[] = [];
  const transcripts = new Map<string, readonly TranscriptMessage[]>();
  const taskStates = new Map<string, { understanding?: string }>();
  const queues = new Map<string, readonly QueuedComposerMessage[]>();
  const sent: { at: number; message: Message }[] = [];
  const taskReports: TaskReport[] = [];
  const submitted: { ref: SessionRef; text: string; deliverAs: string | undefined }[] = [];
  const modelChanges: {
    ref: SessionRef;
    provider: string;
    modelId: string;
    billing: string | undefined;
  }[] = [];
  const thinkingChanges: { ref: SessionRef; level: string }[] = [];
  const mergeLeaves: SessionRef[] = [];
  const lanesResumed: string[] = [];
  const mergeQueueRoutes: {
    leave?: (ref: SessionRef) => Promise<unknown>;
    resume?: (laneId: string) => Promise<unknown>;
  } = {};
  const decisions = {
    thread: [] as { ref: SessionRef; type: string; pick: string }[],
    defaults: [] as { workspaceId: string; type: string; value: string }[],
  };
  const backlog = {
    repositories: [] as BacklogRepository[],
    lists: new Map<string, BacklogResult<BacklogTaskList> | Error>(),
    details: new Map<string, BacklogResult<BacklogTaskFull> | Error>(),
    /** Every `watch` call, in order; null stops the watch. */
    watches: [] as (string | null)[],
    onChanged: undefined as (() => void) | undefined,
    /** Calls the last `onChanged`. */
    change() {
      backlog.onChanged?.();
    },
  };
  const noFake = { ok: false, kind: "cli-error", message: "no fake" } as const;
  const answer = <T>(entry: BacklogResult<T> | Error | undefined): BacklogResult<T> => {
    if (entry instanceof Error) throw entry;
    return entry ?? noFake;
  };
  const host: PhoneViewHost = {
    snapshot: () => current,
    subscribe: (listener) => {
      stateListeners.push(listener);
      return () => stateListeners.splice(stateListeners.indexOf(listener), 1);
    },
    subscribeToExtensionUi: (listener) => {
      uiListeners.push(listener);
      return () => uiListeners.splice(uiListeners.indexOf(listener), 1);
    },
    getThreadTranscript: async (ref) => transcripts.get(`${ref.workspaceId}:${ref.sessionId}`),
    threadIntent: (ref) =>
      readThreadIntent(current, ref, {
        transcript: async (target) => transcripts.get(`${target.workspaceId}:${target.sessionId}`),
        taskState: (workspacePath) => taskStates.get(workspacePath),
      }),
    send: (message) => sent.push({ at: now(), message }),
    uploads: { root: path.join(os.tmpdir(), "phone-fake-host-uploads"), measure: () => undefined },
    readProjectIcon: async () => undefined,
    taskReports: () => taskReports,
    loadModels: async () => undefined,
    backlog: {
      listRepositories: async () => backlog.repositories,
      getTasks: async (repositoryId) => answer(backlog.lists.get(repositoryId)),
      getTask: async (repositoryId, taskId) =>
        answer(backlog.details.get(`${repositoryId}:${taskId}`)),
      watch: (repositoryId, onChanged) => {
        backlog.watches.push(repositoryId);
        backlog.onChanged = repositoryId === null ? undefined : onChanged;
      },
    },
    start: {
      snapshot: () => current,
      startThread: async () => ({ workspaceId: "ws", sessionId: "started" }),
    },
    create: { createProject: async () => ({ workspaceId: "ws", sessionId: "created" }) },
    mergeQueue: {
      snapshot: () => current,
      resumeLane: async (laneId) => {
        lanesResumed.push(laneId);
        return mergeQueueRoutes.resume?.(laneId);
      },
    },
    projects: {
      snapshot: () => current,
      runAction: (action) => action(),
      renameWorkspace: async () => current,
      hideWorkspaceIcon: async () => current,
      detectWorkspaceIcon: async () => current,
      removeWorkspace: async () => current,
      removeWorktree: async () => current,
      listProjectScripts: async (workspaceId) => ({
        workspaceId,
        folderName: "",
        groups: [],
        pinnedScriptIds: [],
      }),
      setLeadDecisionDefault: async (workspaceId, type, value) => {
        decisions.defaults.push({ workspaceId, type, value });
        return current;
      },
      startScriptRun: async () => "run-fake",
      stopScriptRun: async () => undefined,
    },
    runs: {
      snapshot: () => current,
      subscribe: () => () => undefined,
      runOutput: async (runId) => ({ runId, text: "", end: 0 }),
      subscribeToOutput: () => () => undefined,
    },
    commands: {
      snapshot: () => current,
      steerQueued: async () => undefined,
      removeQueued: async () => undefined,
      editQueued: async () => undefined,
      queuedMessages: (ref) => queues.get(`${ref.workspaceId}:${ref.sessionId}`) ?? [],
      submit: async (ref, text, deliverAs) => {
        submitted.push({ ref, text, deliverAs });
      },
      stop: async () => undefined,
      archive: async () => current,
      pause: async () => current,
      resume: async () => current,
      leaveMergeQueue: async (ref) => {
        mergeLeaves.push(ref);
        return mergeQueueRoutes.leave?.(ref);
      },
      setModel: async (ref, provider, modelId, billing) => {
        modelChanges.push({ ref, provider, modelId, billing });
      },
      setThinkingLevel: async (ref, level) => {
        thinkingChanges.push({ ref, level });
      },
      setThreadDecision: async (ref, type, pick) => {
        decisions.thread.push({ ref, type, pick });
      },
    },
  };
  return {
    host,
    /** The reports of closed tasks the store holds. */
    taskReports,
    backlog,
    /** The store queue of each thread, by `workspace:session`. */
    queues,
    sent,
    submitted,
    modelChanges,
    thinkingChanges,
    /** Every Leave queue the phone ran, and every lane it resumed. */
    mergeLeaves,
    lanesResumed,
    /** What Leave queue and Resume do besides recording the call. */
    mergeQueueRoutes,
    /** Every call of the store's decision functions, in order. */
    decisions,
    transcripts,
    /** The lifecycle task state of each worktree path; a missing path has none. */
    taskStates,
    setState(next: DesktopAppState) {
      current = next;
      for (const listener of [...stateListeners]) listener(next);
    },
    /** Changes the state without telling a state listener, like an extension UI update does. */
    replaceState(next: DesktopAppState) {
      current = next;
    },
    emitUi(update: SessionExtensionUiUpdate) {
      for (const listener of [...uiListeners]) listener(update);
    },
  };
}
