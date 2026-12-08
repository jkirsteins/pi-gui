import { expect, test } from "@playwright/test";
import type { SessionRef, SessionSnapshot, WorkspaceRef } from "@pi-gui/session-driver";
import type {
  DesktopAppState,
  SessionRecord,
  TranscriptMessage,
} from "../../contracts/desktop-state";
import type { ScheduledTaskRecord } from "../../contracts/scheduled-tasks";
import {
  createScheduledTaskOwner,
  withoutTasksOfArchivedThreads,
  type ScheduledTaskOwnerHost,
} from "../../electron/scheduled-tasks/app-store-scheduled-tasks";
import {
  createScheduledTaskRuntimeTools,
  createScheduledTaskToolName,
  updateScheduledTaskToolName,
} from "../../electron/scheduled-tasks/scheduled-task-runtime";

const workspaceId = "ws-1";
const sessionId = "session-1";
const sessionRef: SessionRef = { workspaceId, sessionId };
const workspaceRef: WorkspaceRef = { workspaceId, path: "/tmp" };
const archivedSessionId = "session-archived";
const otherSessionId = "session-2";

interface ScheduledTaskTestHost extends ScheduledTaskOwnerHost {
  tasks: ScheduledTaskRecord[];
  deliverCalls: { readonly sessionRef: SessionRef; readonly text: string }[];
  transcripts: Map<string, TranscriptMessage[]>;
  missingSessionIds: string[];
  archivedSessionIds: string[];
  createSessionCalls: number;
}

function sessionRecord(status: SessionRecord["status"] = "idle"): SessionRecord {
  return {
    id: sessionId,
    title: "Target",
    updatedAt: "2026-09-21T12:00:00.000Z",
    preview: "",
    status,
    hasUnseenUpdate: false,
  };
}

function dueIntervalTask(overrides: Partial<ScheduledTaskRecord> = {}): ScheduledTaskRecord {
  return {
    id: "task-1",
    title: "Ping",
    instruction: "Say ping",
    status: "active",
    schedule: { kind: "interval", everyMs: 60_000 },
    target: { kind: "existing-thread", workspaceId, sessionId },
    createdAt: "2026-09-21T11:00:00.000Z",
    updatedAt: "2026-09-21T11:00:00.000Z",
    nextRunAt: "2026-09-21T12:00:00.000Z",
    runs: [],
    ...overrides,
  };
}

function snapshotFrom(host: ScheduledTaskTestHost, lastError?: string): DesktopAppState {
  return {
    scheduledTasks: host.tasks,
    lastError,
  } as DesktopAppState;
}

function createHost(
  options: {
    readonly tasks?: ScheduledTaskRecord[];
    readonly sessionStatus?: SessionRecord["status"];
    readonly missingSessionIds?: readonly string[];
    readonly deliver?: (sessionRef: SessionRef, text: string) => Promise<string | undefined>;
  } = {},
): ScheduledTaskTestHost {
  const host: ScheduledTaskTestHost = {
    tasks: [...(options.tasks ?? [])],
    deliverCalls: [],
    transcripts: new Map(),
    missingSessionIds: [...(options.missingSessionIds ?? [])],
    archivedSessionIds: [archivedSessionId],
    createSessionCalls: 0,
    driver: {
      createSession: async () => {
        host.createSessionCalls += 1;
        throw new Error("createSession should not run in these tests");
      },
    },
    initialize: async () => undefined,
    scheduledTasks: () => host.tasks,
    replaceScheduledTasks: (tasks) => {
      host.tasks = [...tasks];
    },
    persistScheduledTasks: async () => undefined,
    rescheduleScheduledTasks: () => undefined,
    canWriteScheduledTasks: () => true,
    emit: () => snapshotFrom(host),
    refreshState: async () => snapshotFrom(host),
    withError: async (error) =>
      snapshotFrom(host, error instanceof Error ? error.message : String(error)),
    selectedWorkspaceId: () => workspaceId,
    selectedSessionId: () => sessionId,
    workspaces: () => [],
    workspaceRefFromState: (id) => (id === workspaceId ? workspaceRef : undefined),
    sessionFromState: (ref) => {
      if (ref.workspaceId !== workspaceId || host.missingSessionIds.includes(ref.sessionId)) {
        return undefined;
      }
      if (![sessionId, otherSessionId, archivedSessionId].includes(ref.sessionId)) {
        return undefined;
      }
      const record = { ...sessionRecord(options.sessionStatus), id: ref.sessionId };
      return host.archivedSessionIds.includes(ref.sessionId)
        ? { ...record, archivedAt: "2026-09-21T11:30:00.000Z" }
        : record;
    },
    createForegroundSession: async () => snapshotFrom(host),
    seedSession: (_snapshot: SessionSnapshot) => undefined,
    ensureSessionSubscription: async () => undefined,
    ensureSessionReady: async () => undefined,
    buildCreateSessionOptions: async () => ({}),
    updateComposerDraft: async () => snapshotFrom(host),
    deliverBackgroundInstruction: async (ref, text) => {
      host.deliverCalls.push({ sessionRef: ref, text });
      if (options.deliver) {
        return options.deliver(ref, text);
      }
      const message: TranscriptMessage = {
        id: "msg-1",
        kind: "message",
        role: "user",
        text,
        createdAt: "2026-09-21T12:00:00.400Z",
      };
      host.transcripts.set(`${ref.workspaceId}:${ref.sessionId}`, [message]);
      return message.id;
    },
    transcriptFor: (ref) => host.transcripts.get(`${ref.workspaceId}:${ref.sessionId}`) ?? [],
  };
  return host;
}

test("queue persist failure pauses without advancing lastRunAt or nextRunAt", async () => {
  const due = dueIntervalTask();
  const host = createHost({
    tasks: [due],
    sessionStatus: "running",
    deliver: async () => {
      throw new Error("Failed to persist queued messages");
    },
  });
  const owner = createScheduledTaskOwner(host);
  await owner.fireDueScheduledTasks(new Date("2026-09-21T12:00:01.000Z"));
  expect(host.deliverCalls).toHaveLength(1);
  expect(host.tasks).toHaveLength(1);
  expect(host.tasks[0]?.status).toBe("paused");
  expect(host.tasks[0]?.lastRunAt).toBeUndefined();
  expect(host.tasks[0]?.nextRunAt).toBeUndefined();
  expect(host.tasks[0]?.runs[0]?.outcome).toBe("failed");
  expect(host.tasks[0]?.lastError).toMatch(/persist queued messages/i);
});

test("successful fire records a started run after background delivery", async () => {
  const due = dueIntervalTask();
  const host = createHost({ tasks: [due] });
  const owner = createScheduledTaskOwner(host);
  await owner.fireDueScheduledTasks(new Date("2026-09-21T12:00:01.000Z"));
  expect(host.deliverCalls).toEqual([{ sessionRef, text: "Say ping" }]);
  expect(host.tasks[0]?.status).toBe("active");
  expect(host.tasks[0]?.lastRunAt).toBe("2026-09-21T12:00:01.000Z");
  expect(host.tasks[0]?.nextRunAt).toBe("2026-09-21T12:01:01.000Z");
  expect(host.tasks[0]?.runs[0]?.outcome).toBe("started");
});

test("a due task is claimed and persisted before its run is delivered", async () => {
  let claimSeenByDelivery: ScheduledTaskRecord | undefined;
  let persistedBeforeDelivery = 0;
  let persisted = 0;
  const host = createHost({
    tasks: [dueIntervalTask()],
    deliver: async () => {
      claimSeenByDelivery = { ...host.tasks[0]! };
      persistedBeforeDelivery = persisted;
      return undefined;
    },
  });
  host.persistScheduledTasks = async () => {
    persisted += 1;
  };
  const owner = createScheduledTaskOwner(host);
  await owner.fireDueScheduledTasks(new Date("2026-09-21T12:00:01.000Z"));
  expect(persistedBeforeDelivery).toBe(1);
  expect(claimSeenByDelivery?.lastRunAt).toBe("2026-09-21T12:00:01.000Z");
  expect(claimSeenByDelivery?.nextRunAt).toBe("2026-09-21T12:01:01.000Z");
});

test("scheduled-task tools and edits work while a fired run is still going", async () => {
  let finishRun: (() => void) | undefined;
  let runStarted: (() => void) | undefined;
  const started = new Promise<void>((resolve) => {
    runStarted = resolve;
  });
  const host = createHost({
    tasks: [dueIntervalTask()],
    deliver: () => {
      runStarted?.();
      return new Promise((resolve) => {
        finishRun = () => resolve(undefined);
      });
    },
  });
  const owner = createScheduledTaskOwner(host);
  const firing = owner.fireDueScheduledTasks(new Date("2026-09-21T12:00:01.000Z"));
  await started;
  const withinRun = <T>(work: Promise<T>) =>
    Promise.race([
      work,
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("blocked until the run finished")), 1_000),
      ),
    ]);
  const listed = await withinRun(owner.listScheduledTasksToolResult());
  expect(listed.details.tasks).toHaveLength(1);
  await withinRun(owner.updateScheduledTask("task-1", { status: "paused" }));
  expect(host.tasks[0]?.status).toBe("paused");
  finishRun?.();
  await firing;
  expect(host.tasks[0]?.status).toBe("paused");
  expect(host.tasks[0]?.runs.map((run) => run.outcome)).toEqual(["started"]);
});

test("the timer is re-armed once a run is claimed, not only when it finishes", async () => {
  let rescheduledDuringRun = 0;
  let rescheduled = 0;
  const host = createHost({
    tasks: [dueIntervalTask()],
    deliver: async () => {
      rescheduledDuringRun = rescheduled;
      return undefined;
    },
  });
  host.rescheduleScheduledTasks = () => {
    rescheduled += 1;
  };
  const owner = createScheduledTaskOwner(host);
  await owner.fireDueScheduledTasks(new Date("2026-09-21T12:00:01.000Z"));
  expect(rescheduledDuringRun).toBe(1);
  expect(rescheduled).toBe(2);
});

test("a failed claim save does not leave the task stuck in flight", async () => {
  const host = createHost({ tasks: [dueIntervalTask()] });
  host.persistScheduledTasks = async () => {
    throw new Error("disk full");
  };
  const owner = createScheduledTaskOwner(host);
  await expect(owner.fireDueScheduledTasks(new Date("2026-09-21T12:00:01.000Z"))).rejects.toThrow(
    "disk full",
  );
  expect(host.deliverCalls).toHaveLength(0);
  host.persistScheduledTasks = async () => undefined;
  await owner.fireDueScheduledTasks(new Date("2026-09-21T12:01:02.000Z"));
  expect(host.deliverCalls).toHaveLength(1);
});

test("a failed claim save still delivers the tasks claimed before it", async () => {
  let persisted = 0;
  const host = createHost({
    tasks: [dueIntervalTask(), dueIntervalTask({ id: "task-2", instruction: "Say pong" })],
  });
  host.persistScheduledTasks = async () => {
    persisted += 1;
    if (persisted === 2) throw new Error("disk full");
  };
  const owner = createScheduledTaskOwner(host);
  await expect(owner.fireDueScheduledTasks(new Date("2026-09-21T12:00:01.000Z"))).rejects.toThrow(
    "disk full",
  );
  expect(host.deliverCalls.map((call) => call.text)).toEqual(["Say ping"]);
  expect(host.tasks.find((task) => task.id === "task-1")?.runs[0]?.outcome).toBe("started");
});

test("a failed save of a run's result is reported", async () => {
  let persisted = 0;
  const host = createHost({ tasks: [dueIntervalTask()] });
  host.persistScheduledTasks = async () => {
    persisted += 1;
    if (persisted === 2) throw new Error("disk full");
  };
  const owner = createScheduledTaskOwner(host);
  await expect(owner.fireDueScheduledTasks(new Date("2026-09-21T12:00:01.000Z"))).rejects.toThrow(
    "disk full",
  );
  expect(host.deliverCalls).toHaveLength(1);
});

test("a run that fails after the task was completed keeps it completed", async () => {
  let failRun: (() => void) | undefined;
  let runStarted: (() => void) | undefined;
  const started = new Promise<void>((resolve) => {
    runStarted = resolve;
  });
  const host = createHost({
    tasks: [dueIntervalTask()],
    deliver: () => {
      runStarted?.();
      return new Promise((_, reject) => {
        failRun = () => reject(new Error("send failed"));
      });
    },
  });
  const owner = createScheduledTaskOwner(host);
  const firing = owner.fireDueScheduledTasks(new Date("2026-09-21T12:00:01.000Z"));
  await started;
  await owner.updateScheduledTask("task-1", { status: "completed" });
  failRun?.();
  await firing;
  expect(host.tasks[0]?.status).toBe("completed");
  expect(host.tasks[0]?.runs.map((run) => run.outcome)).toEqual(["failed"]);
  expect(host.tasks[0]?.lastError).toMatch(/send failed/);
});

test("a one-time task completes after delivery and can be renamed mid-run", async () => {
  let finishRun: (() => void) | undefined;
  let runStarted: (() => void) | undefined;
  const started = new Promise<void>((resolve) => {
    runStarted = resolve;
  });
  const host = createHost({
    tasks: [
      dueIntervalTask({
        schedule: { kind: "once", at: "2026-09-21T12:00:00.000Z" },
      }),
    ],
    deliver: () => {
      runStarted?.();
      return new Promise((resolve) => {
        finishRun = () => resolve(undefined);
      });
    },
  });
  const owner = createScheduledTaskOwner(host);
  const firing = owner.fireDueScheduledTasks(new Date("2026-09-21T12:00:01.000Z"));
  await started;
  const renamed = await owner.updateScheduledTask("task-1", { title: "Renamed" });
  expect(renamed.lastError).toBeUndefined();
  expect(host.tasks[0]?.status).toBe("active");
  finishRun?.();
  await firing;
  expect(host.tasks[0]?.title).toBe("Renamed");
  expect(host.tasks[0]?.status).toBe("completed");
  expect(host.tasks[0]?.runs.map((run) => run.outcome)).toEqual(["started"]);
});

test("invalid timeZone pauses a due task without delivering", async () => {
  const host = createHost({
    tasks: [
      dueIntervalTask({
        schedule: { kind: "daily", hour: 9, minute: 0, timeZone: "Not/A_Zone" },
      }),
    ],
  });
  const owner = createScheduledTaskOwner(host);
  await owner.fireDueScheduledTasks(new Date("2026-09-21T12:00:01.000Z"));
  expect(host.deliverCalls).toHaveLength(0);
  expect(host.tasks[0]?.status).toBe("paused");
  expect(host.tasks[0]?.lastRunAt).toBeUndefined();
  expect(host.tasks[0]?.nextRunAt).toBeUndefined();
});

test("past once create is rejected", async () => {
  const host = createHost();
  const owner = createScheduledTaskOwner(host);
  const state = await owner.createScheduledTask({
    title: "Late",
    instruction: "Too late",
    schedule: { kind: "once", at: "2020-01-01T00:00:00.000Z" },
    target: { kind: "existing-thread", workspaceId, sessionId },
  });
  expect(state.lastError).toMatch(/future/i);
  expect(host.tasks).toHaveLength(0);
});

test("title-only update keeps timezone and nextRunAt", async () => {
  const nextRunAt = "2026-09-22T16:00:00.000Z";
  const host = createHost({
    tasks: [
      dueIntervalTask({
        schedule: { kind: "daily", hour: 9, minute: 0, timeZone: "America/Los_Angeles" },
        nextRunAt,
      }),
    ],
  });
  const owner = createScheduledTaskOwner(host);
  await owner.updateScheduledTask("task-1", { title: "Renamed ping" });
  expect(host.tasks[0]?.title).toBe("Renamed ping");
  expect(host.tasks[0]?.schedule).toEqual({
    kind: "daily",
    hour: 9,
    minute: 0,
    timeZone: "America/Los_Angeles",
  });
  expect(host.tasks[0]?.nextRunAt).toBe(nextRunAt);
});

async function runScheduledTool(
  host: ScheduledTaskTestHost,
  toolName: string,
  params: Record<string, unknown>,
  caller: SessionRef = sessionRef,
) {
  const owner = createScheduledTaskOwner(host);
  const tools = createScheduledTaskRuntimeTools(
    {
      createScheduledTask: (_ctx, input) => owner.createScheduledTaskToolResult(caller, input),
      listScheduledTasks: () => owner.listScheduledTasksToolResult(),
      updateScheduledTask: (_ctx, input) => owner.updateScheduledTaskToolResult(input),
    },
    () => caller,
  );
  const tool = tools.find((entry) => entry.name === toolName);
  if (!tool) {
    throw new Error(`${toolName} missing`);
  }
  return tool.execute("call-1", params, undefined, undefined, {} as never);
}

function runUpdateTool(host: ScheduledTaskTestHost, params: Record<string, unknown>) {
  return runScheduledTool(host, updateScheduledTaskToolName, params);
}

test("update tool changing only the time keeps a weekly task's days and time zone", async () => {
  const host = createHost({
    tasks: [
      dueIntervalTask({
        schedule: {
          kind: "weekly",
          days: [1, 5],
          hour: 8,
          minute: 30,
          timeZone: "America/New_York",
        },
      }),
    ],
  });
  const result = await runUpdateTool(host, { task_id: "task-1", time: "09:00" });
  expect(result.details).not.toHaveProperty("error");
  expect(host.tasks[0]?.schedule).toEqual({
    kind: "weekly",
    days: [1, 5],
    hour: 9,
    minute: 0,
    timeZone: "America/New_York",
  });
});

test("update tool changing only days or the interval keeps the task's other fields", async () => {
  const weekly = createHost({
    tasks: [
      dueIntervalTask({
        schedule: { kind: "weekly", days: [1], hour: 8, minute: 30, timeZone: "UTC" },
      }),
    ],
  });
  await runUpdateTool(weekly, { task_id: "task-1", days: ["tue", "thu"] });
  expect(weekly.tasks[0]?.schedule).toEqual({
    kind: "weekly",
    days: [2, 4],
    hour: 8,
    minute: 30,
    timeZone: "UTC",
  });

  const interval = createHost({ tasks: [dueIntervalTask()] });
  await runUpdateTool(interval, { task_id: "task-1", every_minutes: 30 });
  expect(interval.tasks[0]?.schedule).toEqual({ kind: "interval", everyMs: 30 * 60_000 });
});

test("update tool with an explicit repeat still replaces the schedule", async () => {
  const host = createHost({
    tasks: [
      dueIntervalTask({
        schedule: { kind: "weekly", days: [1], hour: 8, minute: 30, timeZone: "UTC" },
      }),
    ],
  });
  await runUpdateTool(host, { task_id: "task-1", repeat: "daily", time: "07:15" });
  expect(host.tasks[0]?.schedule).toEqual({
    kind: "daily",
    hour: 7,
    minute: 15,
    timeZone: "UTC",
  });
});

test("update tool infers the schedule kind from the fields it is given", async () => {
  const daily = createHost({
    tasks: [
      dueIntervalTask({
        schedule: { kind: "daily", hour: 8, minute: 30, timeZone: "UTC" },
      }),
    ],
  });
  await runUpdateTool(daily, { task_id: "task-1", days: ["mon", "fri"] });
  expect(daily.tasks[0]?.schedule).toEqual({
    kind: "weekly",
    days: [1, 5],
    hour: 8,
    minute: 30,
    timeZone: "UTC",
  });

  const interval = createHost({ tasks: [dueIntervalTask()] });
  const result = await runUpdateTool(interval, { task_id: "task-1", time: "09:00" });
  expect(result.details).toHaveProperty("error");
  expect(interval.tasks[0]?.schedule).toEqual({ kind: "interval", everyMs: 60_000 });
});

test("a status-only pause or complete works when the target thread is archived", async () => {
  for (const status of ["paused", "completed"] as const) {
    const host = createHost({
      tasks: [
        dueIntervalTask({
          target: { kind: "existing-thread", workspaceId, sessionId: archivedSessionId },
        }),
      ],
    });
    const result = await runUpdateTool(host, { task_id: "task-1", status });
    expect(result.details).not.toHaveProperty("error");
    expect(host.tasks[0]?.status).toBe(status);
    expect(host.tasks[0]?.nextRunAt).toBeUndefined();
    expect(host.tasks[0]?.lastError).toBeUndefined();
  }
});

test("a status-only pause works when the target thread is missing", async () => {
  const host = createHost({ tasks: [dueIntervalTask()], missingSessionIds: [sessionId] });
  const result = await runUpdateTool(host, { task_id: "task-1", status: "paused" });
  expect(result.details).not.toHaveProperty("error");
  expect(host.tasks[0]?.status).toBe("paused");
  expect(host.tasks[0]?.nextRunAt).toBeUndefined();
});

test("reactivating or rebinding to an archived or missing thread is still refused", async () => {
  const refusal = "Cannot bind a scheduled task to a missing or archived thread.";
  const paused = dueIntervalTask({
    status: "paused",
    nextRunAt: undefined,
    target: { kind: "existing-thread", workspaceId, sessionId: archivedSessionId },
  });
  const reactivate = createHost({ tasks: [paused] });
  const reactivated = await runUpdateTool(reactivate, { task_id: "task-1", status: "active" });
  expect(reactivated.details).toHaveProperty("error", refusal);
  expect(reactivate.tasks[0]).toEqual(paused);

  for (const target of [archivedSessionId, "session-unknown"]) {
    const original = dueIntervalTask();
    const rebind = createHost({ tasks: [original] });
    const rebound = await runUpdateTool(rebind, {
      task_id: "task-1",
      status: "paused",
      session_id: target,
    });
    expect(rebound.details).toHaveProperty("error", refusal);
    expect(rebind.tasks[0]).toEqual(original);
  }
});

test("update tool with session_id and no workspace_id uses the calling thread's workspace", async () => {
  const host = createHost({ tasks: [dueIntervalTask()] });
  const result = await runUpdateTool(host, { task_id: "task-1", session_id: otherSessionId });
  expect(result.details).not.toHaveProperty("error");
  expect(host.tasks[0]?.target).toEqual({
    kind: "existing-thread",
    workspaceId,
    sessionId: otherSessionId,
  });
});

test("session_id current binds the calling thread in create and update", async () => {
  const caller: SessionRef = { workspaceId, sessionId: otherSessionId };
  const host = createHost();
  const created = await runScheduledTool(
    host,
    createScheduledTaskToolName,
    {
      title: "Wake up",
      instruction: "Check the PR",
      repeat: "interval",
      every_minutes: 10,
      session_id: "current",
    },
    caller,
  );
  expect(created.details).not.toHaveProperty("error");
  expect(host.tasks[0]?.target).toEqual({
    kind: "existing-thread",
    workspaceId,
    sessionId: otherSessionId,
  });

  host.tasks = [dueIntervalTask({ target: { kind: "new-thread", workspaceId } })];
  const updated = await runScheduledTool(
    host,
    updateScheduledTaskToolName,
    { task_id: "task-1", session_id: "current" },
    caller,
  );
  expect(updated.details).not.toHaveProperty("error");
  expect(host.tasks[0]?.target).toEqual({
    kind: "existing-thread",
    workspaceId,
    sessionId: otherSessionId,
  });
});

test("deleting the schedules of archived threads matches target or creator and records nothing", async () => {
  const forB = dueIntervalTask({
    id: "task-b",
    target: { kind: "existing-thread", workspaceId, sessionId: otherSessionId },
    originSessionId: otherSessionId,
    runs: [],
  });
  const host = createHost({
    tasks: [
      dueIntervalTask({ id: "task-a-active" }),
      dueIntervalTask({
        id: "task-a-completed",
        status: "completed",
        nextRunAt: undefined,
        completedAt: "2026-09-21T11:40:00.000Z",
      }),
      dueIntervalTask({
        id: "task-a-created",
        status: "paused",
        target: { kind: "new-thread", workspaceId },
        originSessionId: sessionId,
        nextRunAt: undefined,
      }),
      forB,
    ],
  });
  let persisted = 0;
  host.persistScheduledTasks = async () => {
    persisted += 1;
  };
  const owner = createScheduledTaskOwner(host);
  await owner.deleteScheduledTasksOfThreads([sessionRef]);
  expect(persisted).toBe(1);
  expect(host.tasks).toEqual([forB]);
  expect(host.tasks[0]?.runs).toEqual([]);
  expect(host.tasks[0]?.lastError).toBeUndefined();

  host.archivedSessionIds.push(sessionId);
  await owner.fireDueScheduledTasks(new Date("2026-09-21T12:20:00.000Z"));
  expect(host.deliverCalls.map((call) => call.sessionRef.sessionId)).toEqual([otherSessionId]);
});

test("a due task whose target or creator is archived is deleted and never delivered", async () => {
  const notDue = dueIntervalTask({
    id: "task-other",
    target: { kind: "existing-thread", workspaceId, sessionId: otherSessionId },
    nextRunAt: "2026-09-21T13:00:00.000Z",
  });
  const host = createHost({
    tasks: [
      dueIntervalTask({
        id: "task-target",
        target: { kind: "existing-thread", workspaceId, sessionId: archivedSessionId },
      }),
      dueIntervalTask({
        id: "task-creator",
        target: { kind: "new-thread", workspaceId },
        originSessionId: archivedSessionId,
      }),
      notDue,
    ],
  });
  const before = structuredClone(notDue);
  const owner = createScheduledTaskOwner(host);
  await owner.fireDueScheduledTasks(new Date("2026-09-21T12:20:00.000Z"));
  expect(host.tasks).toEqual([before]);
  expect(host.deliverCalls).toEqual([]);
  expect(host.createSessionCalls).toBe(0);
});

test("a claimed run is not delivered when its creator is archived before delivery", async () => {
  const forB = dueIntervalTask({
    id: "task-from-a",
    target: { kind: "existing-thread", workspaceId, sessionId: otherSessionId },
    originSessionId: sessionId,
  });
  const host = createHost({ tasks: [forB] });
  const owner = createScheduledTaskOwner(host);
  let releaseSave!: () => void;
  const saveHeld = new Promise<void>((resolve) => {
    releaseSave = resolve;
  });
  let saves = 0;
  host.persistScheduledTasks = async () => {
    saves += 1;
    if (saves === 1) await saveHeld;
  };
  const firing = owner.fireDueScheduledTasks(new Date("2026-09-21T12:20:00.000Z"));
  while (saves === 0) await new Promise((resolve) => setTimeout(resolve, 0));
  // The creator is archived while the claim is being saved; its deletion queues behind the claim.
  host.archivedSessionIds.push(sessionId);
  const deleting = owner.deleteScheduledTasksOfThreads([sessionRef]);
  releaseSave();
  await Promise.all([firing, deleting]);
  expect(host.deliverCalls).toEqual([]);
  expect(host.tasks).toEqual([]);
});

test("a run refused because its thread was archived deletes the task", async () => {
  const snapshots: ScheduledTaskRecord[][] = [];
  const host = createHost({
    tasks: [dueIntervalTask()],
    deliver: async () => {
      host.archivedSessionIds.push(sessionId);
      throw new Error("The target thread is archived.");
    },
  });
  host.persistScheduledTasks = async () => {
    snapshots.push(structuredClone(host.tasks));
  };
  const owner = createScheduledTaskOwner(host);
  await owner.fireDueScheduledTasks(new Date("2026-09-21T12:20:00.000Z"));
  expect(host.deliverCalls).toHaveLength(1);
  expect(host.tasks).toEqual([]);
  // What reached storage: the last save removed the task, and none ever held a failed run or an error.
  expect(snapshots.at(-1)).toEqual([]);
  for (const snapshot of snapshots) {
    for (const task of snapshot) {
      expect(task.lastError).toBeUndefined();
      expect(task.runs.filter((run) => run.outcome === "failed")).toEqual([]);
    }
  }
});

test("creating a scheduled task for an archived thread is refused", async () => {
  const host = createHost();
  const result = await runScheduledTool(host, createScheduledTaskToolName, {
    title: "Wake up",
    instruction: "Check the PR",
    repeat: "interval",
    every_minutes: 10,
    session_id: archivedSessionId,
  });
  expect(result.details).toMatchObject({
    error: "Cannot bind a scheduled task to an archived thread.",
  });
  expect(host.tasks).toEqual([]);
});

test("startup sweep matches targets by workspace and session, creators by session", () => {
  const workspaces = [
    {
      id: "ws-a",
      sessions: [{ id: "x", archivedAt: "2026-09-21T11:30:00.000Z" }],
    },
    { id: "ws-b", sessions: [{ id: "x" }] },
  ] as unknown as DesktopAppState["workspaces"];
  const target = (workspace: string, session: string, id: string) =>
    dueIntervalTask({
      id,
      target: { kind: "existing-thread", workspaceId: workspace, sessionId: session },
    });
  const tasks = [
    target("ws-a", "x", "archived-target"),
    target("ws-b", "x", "live-copy-in-other-workspace"),
    target("ws-unknown", "x", "unknown-workspace"),
    dueIntervalTask({
      id: "created-by-archived",
      target: { kind: "new-thread", workspaceId: "ws-b" },
      originSessionId: "x",
    }),
    target("ws-b", "gone", "unknown-thread"),
  ];
  expect(withoutTasksOfArchivedThreads(tasks, workspaces).map((task) => task.id)).toEqual([
    "live-copy-in-other-workspace",
    "unknown-workspace",
    "unknown-thread",
  ]);
});
