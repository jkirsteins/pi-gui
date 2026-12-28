import { expect, test } from "@playwright/test";
import {
  createOrchestrationHostHandlers,
  createRuntimeWorkflowBridge,
  createWorkflowHostHandlers,
  workflowCallerOf,
  createRuntimeOrchestrationBridge,
  createRuntimeScheduledTaskBridge,
  createScheduledTaskHostHandlers,
  scheduledTaskCallerOf,
} from "../../electron/runtime/runtime-bridges";
import { createScheduledTaskRuntimeTools } from "../../electron/scheduled-tasks/scheduled-task-runtime";
import type { OrchestrationRuntimeBridge } from "../../electron/orchestration/orchestration-runtime";
import type { ScheduledTaskRuntimeBridge } from "../../electron/scheduled-tasks/scheduled-task-runtime";
import { createWorkflowOwner } from "../../electron/workflows/app-store-workflows";
import { createProposeEpicPlanTool } from "../../electron/workflows/workflow-runtime";
import type { WorkflowRecord } from "../../contracts/workflows";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { createOrchestrationRuntimeExtension } from "../../electron/orchestration/orchestration-runtime";
import type { ScheduledTaskSchedule } from "../../contracts/scheduled-tasks";

function threadContext(cwd: string, sessionId: string): ExtensionContext {
  return {
    cwd,
    sessionManager: { getSessionId: () => sessionId, getCwd: () => cwd },
  } as unknown as ExtensionContext;
}

function channel(handlers: Record<string, (params: unknown[]) => unknown>) {
  return {
    callMain: async (method: string, params: unknown[]) => {
      const handler = handlers[method];
      if (!handler) throw new Error(`No handler for ${method}`);
      // A structured clone stands in for the message channel.
      return structuredClone(await handler(structuredClone(params)));
    },
    notifyMain: (method: string, params: unknown[]) => {
      void handlers[method]?.(structuredClone(params));
    },
  };
}

const textResult = (text: string) => ({ content: [{ type: "text" as const, text }], details: {} });

test("every orchestration and scheduled-task call reaches main's handler for the calling thread", async () => {
  const seen: { method: string; cwd: string; sessionId: string; input: unknown }[] = [];
  const record =
    (method: string) =>
    (ctx: ExtensionContext, input?: unknown): Promise<never> => {
      seen.push({
        method,
        cwd: ctx.sessionManager.getCwd?.() ?? ctx.cwd,
        sessionId: ctx.sessionManager.getSessionId(),
        input,
      });
      return Promise.resolve(textResult(`result of ${method}`) as never);
    };
  const orchestration: OrchestrationRuntimeBridge = {
    muteNotifications: (ctx) => {
      record("muteNotifications")(ctx).catch(() => undefined);
    },
    archiveTask: record("archiveTask"),
    standDownTask: record("standDownTask"),
    pullRequests: async () => undefined,
    archiveChildThreads: record("archiveChildThreads"),
    createChildThread: record("createChildThread"),
    listThreads: record("listThreads"),
    readThread: record("readThread"),
    sendMessageToThread: record("sendMessageToThread"),
    stopChildThread: record("stopChildThread"),
  };
  const scheduled: ScheduledTaskRuntimeBridge = {
    createScheduledTask: record("createScheduledTask"),
    listScheduledTasks: record("listScheduledTasks"),
    updateScheduledTask: record("updateScheduledTask"),
  };
  const link = channel({
    ...createOrchestrationHostHandlers(orchestration),
    ...createScheduledTaskHostHandlers(scheduled, () => "workspace-1"),
  });
  const runtimeOrchestration = createRuntimeOrchestrationBridge(link.callMain, link.notifyMain);
  const runtimeScheduled = createRuntimeScheduledTaskBridge(link.callMain);
  const ctx = threadContext("/work/project", "session-7");

  runtimeOrchestration.muteNotifications(ctx);
  const results = [
    await runtimeOrchestration.listThreads(ctx, { workspace: "w" }),
    await runtimeOrchestration.readThread(ctx, "t1"),
    await runtimeOrchestration.sendMessageToThread(ctx, { threadId: "t1", message: "hi" }),
    await runtimeOrchestration.stopChildThread(ctx, { threadId: "t1", reason: "done" }),
    await runtimeOrchestration.archiveChildThreads(ctx, ["t1"]),
    await runtimeOrchestration.createChildThread(ctx, { prompt: "p", toolCallId: "c" }),
    await runtimeOrchestration.archiveTask(ctx),
    await runtimeOrchestration.standDownTask(ctx),
    await runtimeScheduled.listScheduledTasks(ctx),
    await runtimeScheduled.updateScheduledTask(ctx, { taskId: "x", patch: { title: "t" } }),
    await runtimeScheduled.createScheduledTask(ctx, {
      title: "t",
      instruction: "i",
      schedule: { kind: "interval", everyMs: 60_000 },
      target: { kind: "new-thread", workspaceId: "workspace-1" },
    }),
  ];

  expect(seen.map((call) => call.method).sort()).toEqual(
    [
      "muteNotifications",
      "listThreads",
      "readThread",
      "sendMessageToThread",
      "stopChildThread",
      "archiveChildThreads",
      "createChildThread",
      "archiveTask",
      "standDownTask",
      "listScheduledTasks",
      "updateScheduledTask",
      "createScheduledTask",
    ].sort(),
  );
  for (const call of seen) {
    expect({ cwd: call.cwd, sessionId: call.sessionId }).toEqual({
      cwd: "/work/project",
      sessionId: "session-7",
    });
  }
  expect(
    results.map((result) => (result as { content: { text: string }[] }).content[0]?.text),
  ).toEqual([
    "result of listThreads",
    "result of readThread",
    "result of sendMessageToThread",
    "result of stopChildThread",
    "result of archiveChildThreads",
    "result of createChildThread",
    "result of archiveTask",
    "result of standDownTask",
    "result of listScheduledTasks",
    "result of updateScheduledTask",
    "result of createScheduledTask",
  ]);
});

test("a schedule update from a runtime keeps the fields the tool did not change", async () => {
  const existing: ScheduledTaskSchedule = {
    kind: "weekly",
    days: [1, 3],
    hour: 9,
    minute: 0,
    timeZone: "Europe/Riga",
  };
  let updated: ScheduledTaskSchedule | undefined;
  const scheduled: ScheduledTaskRuntimeBridge = {
    createScheduledTask: () => Promise.reject(new Error("unused")),
    listScheduledTasks: () => Promise.reject(new Error("unused")),
    updateScheduledTask: (_ctx, input) => {
      updated = input.resolveSchedule?.(existing);
      return Promise.resolve(textResult("updated") as never);
    },
  };
  const link = channel(createScheduledTaskHostHandlers(scheduled, () => "workspace-1"));
  const tools = createScheduledTaskRuntimeTools(
    createRuntimeScheduledTaskBridge(link.callMain),
    scheduledTaskCallerOf,
  );
  const update = tools.find((tool) => tool.name === "update_scheduled_task")!;
  await update.execute(
    "call-1",
    { task_id: "task-1", time: "21:00" },
    undefined,
    undefined,
    threadContext("/work/project", "session-7"),
  );
  expect(updated).toEqual({ ...existing, hour: 21, minute: 0 });
});

test("two plans proposed at once through the runtime bridge store one workflow", async () => {
  const saved: WorkflowRecord[] = [];
  const owner = createWorkflowOwner({
    workflows: () => saved,
    saveWorkflows: async (next) => {
      saved.splice(0, saved.length, ...next);
      await Promise.resolve();
    },
    workspacePath: () => undefined,
    isArchived: () => false,
    isArchiving: () => false,
    isRunning: () => false,
    archiveLead: async () => undefined,
    publishWorkflows: () => undefined,
    pendingDialogs: () => [],
    openDialogThreads: () => [],
    decidesPlanChanges: () => false,
    cardRoute: () => undefined,
    appendNote: async () => undefined,
    appendNoteOnce: async () => true,
    appendQuestionRecord: async () => undefined,
    respond: async () => undefined,
    threadTitle: () => "",
    startLead: () => Promise.reject(new Error("unused")),
    deliver: () => Promise.resolve(undefined),
  });
  const backlog = {
    statuses: ["To Do", "Done"],
    tasks: [
      { id: "TASK-1", title: "Epic", status: "To Do", labels: [], dependencies: [] },
      {
        id: "TASK-1.1",
        title: "A",
        status: "To Do",
        parentTaskId: "TASK-1",
        labels: [],
        dependencies: [],
      },
    ],
  };
  const link = channel(
    createWorkflowHostHandlers(
      {
        loadBacklog: async () => backlog as never,
        workflowOf: () => null,
        changeWorkflow: async () => ({ saved: false, reason: "not expected" }),
        decidesPlanChanges: () => false,
        answerQuestion: async () => ({ answered: false, reason: "not expected" }),
        // main's `addWorkflow` awaits initialization, then checks and saves in one step
        approve: async (caller, workflow) => {
          await Promise.resolve();
          return owner.addWorkflow({
            ...workflow,
            ...caller,
            projectWorkspaceId: caller.workspaceId,
          });
        },
      },
      () => "workspace-1",
    ),
  );
  const tool = createProposeEpicPlanTool({
    callerOf: workflowCallerOf,
    ...createRuntimeWorkflowBridge(link.callMain),
  });
  const cards: ((answer: boolean) => void)[] = [];
  const ctx = {
    ...threadContext("/work/project", "session-7"),
    ui: { confirm: () => new Promise<boolean>((resolve) => cards.push(resolve)) },
  } as unknown as ExtensionContext;
  const calls = [1, 2].map(() =>
    tool.execute("call", { parent_task: "TASK-1", milestones: ["All"] }, undefined, undefined, ctx),
  );
  await expect.poll(() => cards.length).toBe(2);
  for (const answer of cards) answer(true);
  const replies = (await Promise.all(calls)).map(
    (result) => (result.content[0] as { text: string }).text,
  );
  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatchObject({ workspaceId: "workspace-1", sessionId: "session-7" });
  expect(replies.filter((text) => text.includes("already runs a workflow"))).toHaveLength(1);
});

test("a merge notice event reaches main for the thread that sent it", async () => {
  const seen: { cwd: string; sessionId: string; body: string }[] = [];
  const bridge = {
    mergeNotice: (ctx: ExtensionContext, body: string) => {
      seen.push({
        cwd: ctx.sessionManager.getCwd?.() ?? ctx.cwd,
        sessionId: ctx.sessionManager.getSessionId(),
        body,
      });
    },
  } as unknown as OrchestrationRuntimeBridge;
  const link = channel(createOrchestrationHostHandlers(bridge));
  const handlers = new Map<string, ((data: unknown) => void)[]>();
  let sessionStart: ((event: unknown, ctx: ExtensionContext) => void) | undefined;
  const pi = {
    registerTool: () => undefined,
    on: (name: string, handler: typeof sessionStart) => {
      if (name === "session_start") sessionStart = handler;
    },
    events: {
      on: (name: string, handler: (data: unknown) => void) => {
        handlers.set(name, [...(handlers.get(name) ?? []), handler]);
      },
      emit: (name: string, data: unknown) => {
        for (const handler of handlers.get(name) ?? []) handler(data);
      },
    },
  } as unknown as ExtensionAPI;
  await createOrchestrationRuntimeExtension(
    createRuntimeOrchestrationBridge(link.callMain, link.notifyMain),
  )(pi);
  sessionStart?.({ type: "session_start" }, threadContext("/work/project", "session-7"));

  pi.events.emit("pi-gui:merge-notice", { sessionId: "another", body: "PR #1 merged." });
  pi.events.emit("pi-gui:merge-notice", { body: "PR #2 merged." });
  pi.events.emit("pi-gui:merge-notice", { sessionId: "session-7", body: "PR #21 merged." });
  await new Promise((resolve) => setTimeout(resolve, 0));

  expect(seen).toEqual([{ cwd: "/work/project", sessionId: "session-7", body: "PR #21 merged." }]);
});
