import path from "node:path";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { SessionRef } from "@pi-gui/session-driver";
import type { OrchestrationRuntimeBridge } from "../orchestration/orchestration-runtime";
import {
  mergeScheduleFields,
  parseRepeatSchedule,
  type ScheduledTaskCaller,
  type ScheduledTaskRuntimeBridge,
  type ScheduledTaskToolUpdate,
} from "../scheduled-tasks/scheduled-task-runtime";
import type { PlanChange } from "../../contracts/workflows";
import type { WorkflowRuntimeBridge } from "../workflows/workflow-runtime";

/** What a runtime knows about the thread a tool runs in: main resolves the rest. */
export interface CallerThread {
  readonly cwd: string;
  readonly sessionId: string;
}

/** Stands in for the calling thread's workspace id, which only main can resolve. */
export const CALLER_WORKSPACE = "@caller";

export type CallMain = (
  method: string,
  params: unknown[],
  options?: { signal?: AbortSignal },
) => Promise<unknown>;
export type NotifyMain = (method: string, params: unknown[]) => void;
export type BridgeHandler = (params: unknown[]) => unknown;

export function callerThreadOf(ctx: ExtensionContext): CallerThread {
  return {
    cwd: path.resolve(ctx.sessionManager.getCwd?.() ?? ctx.cwd),
    sessionId: ctx.sessionManager.getSessionId(),
  };
}

export function scheduledTaskCallerOf(ctx: ExtensionContext): ScheduledTaskCaller {
  return { workspaceId: CALLER_WORKSPACE, sessionId: callerThreadOf(ctx).sessionId };
}

export function workflowCallerOf(ctx: ExtensionContext): SessionRef {
  return { workspaceId: CALLER_WORKSPACE, sessionId: callerThreadOf(ctx).sessionId };
}

/** The part of an extension context that main's bridges read: the thread's folder and id. */
function contextOf(caller: CallerThread): ExtensionContext {
  return {
    cwd: caller.cwd,
    sessionManager: {
      getSessionId: () => caller.sessionId,
      getCwd: () => caller.cwd,
    },
  } as unknown as ExtensionContext;
}

export function createRuntimeOrchestrationBridge(
  callMain: CallMain,
  notifyMain: NotifyMain,
): OrchestrationRuntimeBridge {
  const call =
    (name: string) =>
    (ctx: ExtensionContext, input?: unknown): Promise<never> =>
      callMain(`orchestration.${name}`, [callerThreadOf(ctx), input]) as Promise<never>;
  return {
    muteNotifications: (ctx) =>
      notifyMain("orchestration.muteNotifications", [callerThreadOf(ctx)]),
    decisionPolicy: call("decisionPolicy"),
    archiveTask: call("archiveTask"),
    archiveTaskPending: call("archiveTaskPending"),
    joinMergeQueue: call("joinMergeQueue"),
    mergeNotice: (ctx, body) =>
      notifyMain("orchestration.mergeNotice", [callerThreadOf(ctx), body]),
    runParentCommand: call("runParentCommand"),
    standDownTask: call("standDownTask"),
    pullRequests: (ctx, signal) =>
      callMain("orchestration.pullRequests", [callerThreadOf(ctx)], { signal }) as never,
    archiveChildThreads: call("archiveChildThreads"),
    createChildThread: call("createChildThread"),
    listThreads: call("listThreads"),
    readThread: call("readThread"),
    sendMessageToThread: call("sendMessageToThread"),
    startThread: call("startThread"),
    stopChildThread: call("stopChildThread"),
  };
}

export function createRuntimeScheduledTaskBridge(callMain: CallMain): ScheduledTaskRuntimeBridge {
  return {
    createScheduledTask: (ctx, input) =>
      callMain("scheduledTasks.create", [callerThreadOf(ctx), input]) as never,
    listScheduledTasks: (ctx) => callMain("scheduledTasks.list", [callerThreadOf(ctx)]) as never,
    updateScheduledTask: (ctx, input) => {
      const { resolveSchedule: _resolveSchedule, ...wire } = input;
      return callMain("scheduledTasks.update", [callerThreadOf(ctx), wire]) as never;
    },
  };
}

export function createRuntimeWorkflowBridge(callMain: CallMain): WorkflowRuntimeBridge {
  return {
    loadBacklog: (_caller, ctx) =>
      callMain("workflows.loadBacklog", [callerThreadOf(ctx)]) as never,
    workflowOf: (_caller, ctx) => callMain("workflows.workflowOf", [callerThreadOf(ctx)]) as never,
    changeWorkflow: (_caller, change, ctx) =>
      callMain("workflows.change", [callerThreadOf(ctx), change]) as never,
    answerQuestion: (_caller, input, ctx) =>
      callMain("workflows.answerQuestion", [callerThreadOf(ctx), input]) as never,
    putQuestion: (_caller, input, ctx) =>
      callMain("workflows.putQuestion", [callerThreadOf(ctx), input]) as never,
    settleUserCard: (_caller, input, ctx) =>
      callMain("workflows.settleUserCard", [callerThreadOf(ctx), input]) as never,
    decisionValues: (_caller, ctx) =>
      callMain("workflows.decisionValues", [callerThreadOf(ctx)]) as never,
    decidesPlanChanges: (_caller, ctx) =>
      callMain("workflows.decidesPlanChanges", [callerThreadOf(ctx)]) as never,
    approve: (_caller, workflow, ctx) =>
      callMain("workflows.approve", [callerThreadOf(ctx), workflow]) as never,
  };
}

/** Main's answers to the runtime's orchestration calls, run by the same bridge main uses today. */
export function createOrchestrationHostHandlers(
  bridge: OrchestrationRuntimeBridge,
): Record<string, BridgeHandler> {
  const run =
    (method: (ctx: ExtensionContext, input: never) => unknown): BridgeHandler =>
    ([caller, input]) =>
      method(contextOf(caller as CallerThread), input as never);
  return {
    "orchestration.muteNotifications": ([caller]) =>
      bridge.muteNotifications(contextOf(caller as CallerThread)),
    "orchestration.decisionPolicy": run(bridge.decisionPolicy),
    "orchestration.archiveTask": run(bridge.archiveTask),
    "orchestration.archiveTaskPending": run(bridge.archiveTaskPending),
    "orchestration.joinMergeQueue": run(bridge.joinMergeQueue),
    "orchestration.mergeNotice": ([caller, body]) =>
      bridge.mergeNotice(contextOf(caller as CallerThread), body as string),
    "orchestration.runParentCommand": run(bridge.runParentCommand),
    "orchestration.standDownTask": run(bridge.standDownTask),
    "orchestration.pullRequests": ([caller]) =>
      bridge.pullRequests(contextOf(caller as CallerThread), new AbortController().signal),
    "orchestration.archiveChildThreads": run(bridge.archiveChildThreads),
    "orchestration.createChildThread": run(bridge.createChildThread),
    "orchestration.listThreads": run(bridge.listThreads),
    "orchestration.readThread": run(bridge.readThread),
    "orchestration.sendMessageToThread": run(bridge.sendMessageToThread),
    "orchestration.startThread": run(bridge.startThread),
    "orchestration.stopChildThread": run(bridge.stopChildThread),
  };
}

type WireUpdate = Omit<ScheduledTaskToolUpdate, "resolveSchedule">;

/** The calling thread's workspace replaces the runtime's stand-in. */
export function createScheduledTaskHostHandlers(
  bridge: ScheduledTaskRuntimeBridge,
  workspaceOfCaller: (caller: CallerThread) => string | undefined,
): Record<string, BridgeHandler> {
  const resolveTarget = <T extends { workspaceId?: string }>(
    target: T,
    caller: CallerThread,
  ): T => {
    if (target.workspaceId !== CALLER_WORKSPACE) return target;
    const workspaceId = workspaceOfCaller(caller);
    if (!workspaceId) throw new Error("Unable to resolve the calling thread's workspace.");
    return { ...target, workspaceId };
  };
  return {
    "scheduledTasks.create": ([caller, input]) => {
      const thread = caller as CallerThread;
      const create = input as Parameters<ScheduledTaskRuntimeBridge["createScheduledTask"]>[1];
      return bridge.createScheduledTask(contextOf(thread), {
        ...create,
        target: resolveTarget(create.target, thread),
      });
    },
    "scheduledTasks.list": ([caller]) =>
      bridge.listScheduledTasks(contextOf(caller as CallerThread)),
    "scheduledTasks.update": ([caller, input]) => {
      const thread = caller as CallerThread;
      const update = input as WireUpdate;
      const fields = update.scheduleFields;
      const patch = update.patch.target
        ? { ...update.patch, target: resolveTarget(update.patch.target, thread) }
        : update.patch;
      return bridge.updateScheduledTask(contextOf(thread), {
        taskId: update.taskId,
        patch,
        ...(fields
          ? {
              resolveSchedule: (existing) =>
                parseRepeatSchedule(mergeScheduleFields(existing, { ...fields })),
              scheduleFields: fields,
            }
          : {}),
      });
    },
  };
}

/** The calling thread's workspace replaces the runtime's stand-in. Each call runs in main's one thread, so `approve`'s check and save stay atomic. */
export function createWorkflowHostHandlers(
  bridge: WorkflowRuntimeBridge,
  workspaceOfCaller: (caller: CallerThread) => string | undefined,
): Record<string, BridgeHandler> {
  const resolve = (caller: unknown): [SessionRef, ExtensionContext] => {
    const thread = caller as CallerThread;
    const workspaceId = workspaceOfCaller(thread);
    if (!workspaceId) throw new Error("Unable to resolve the calling thread's workspace.");
    return [{ workspaceId, sessionId: thread.sessionId }, contextOf(thread)];
  };
  return {
    "workflows.loadBacklog": ([caller]) => bridge.loadBacklog(...resolve(caller)),
    "workflows.workflowOf": ([caller]) => bridge.workflowOf(...resolve(caller)),
    "workflows.change": ([caller, change]) => {
      const [ref, ctx] = resolve(caller);
      return bridge.changeWorkflow(ref, change as PlanChange, ctx);
    },
    "workflows.answerQuestion": ([caller, input]) => {
      const [ref, ctx] = resolve(caller);
      return bridge.answerQuestion(ref, input as never, ctx);
    },
    "workflows.putQuestion": ([caller, input]) => {
      const [ref, ctx] = resolve(caller);
      return bridge.putQuestion(ref, input as never, ctx);
    },
    "workflows.settleUserCard": ([caller, input]) => {
      const [ref, ctx] = resolve(caller);
      return bridge.settleUserCard(ref, input as never, ctx);
    },
    "workflows.decisionValues": ([caller]) => bridge.decisionValues(...resolve(caller)),
    "workflows.decidesPlanChanges": ([caller]) => bridge.decidesPlanChanges(...resolve(caller)),
    "workflows.approve": ([caller, workflow]) => {
      const [ref, ctx] = resolve(caller);
      return bridge.approve(ref, workflow as never, ctx);
    },
  };
}
