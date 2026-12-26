import type { SessionRef, SlowEndOfRunStep, TurnCaptureBoundary } from "@pi-gui/session-driver";
import type { HostHandler } from "@pi-gui/pi-sdk-driver/process";
import type { DesktopExtensionViewOwner } from "../extensions/extension-view-owner";
import type { OrchestrationRuntimeBridge } from "../orchestration/orchestration-runtime";
import type { ScheduledTaskRuntimeBridge } from "../scheduled-tasks/scheduled-task-runtime";
import type { WorkflowRuntimeBridge } from "../workflows/workflow-runtime";
import {
  createOrchestrationHostHandlers,
  createScheduledTaskHostHandlers,
  createWorkflowHostHandlers,
  type CallerThread,
} from "./runtime-bridges";

/** Main's answers to the calls a runtime process makes, besides the catalog's. */
export function createMainHostHandlers(options: {
  readonly recordBoundary: (boundary: TurnCaptureBoundary, signal: AbortSignal) => Promise<void>;
  readonly openUrl: (url: string) => void;
  readonly recordSlowEndOfRunStep: (step: SlowEndOfRunStep) => void;
  readonly turnGate: {
    acquire(
      request: { readonly sessionRef: SessionRef; readonly messageId: string },
      signal: AbortSignal,
    ): Promise<void>;
    release(sessionRef: SessionRef, messageId: string): void;
  };
  readonly views: () => DesktopExtensionViewOwner;
  readonly orchestration: OrchestrationRuntimeBridge;
  readonly scheduledTasks: ScheduledTaskRuntimeBridge;
  readonly workflows: WorkflowRuntimeBridge;
  readonly workspaceOfCaller: (caller: CallerThread) => string | undefined;
  readonly onDiagnostic: (source: string, message: string) => void;
}): Record<string, HostHandler> {
  const wrap =
    (handler: (params: unknown[]) => unknown): HostHandler =>
    (params) =>
      handler(params);
  const bridged = {
    ...createOrchestrationHostHandlers(options.orchestration),
    ...createScheduledTaskHostHandlers(options.scheduledTasks, options.workspaceOfCaller),
    ...createWorkflowHostHandlers(options.workflows, options.workspaceOfCaller),
  };
  return {
    ...Object.fromEntries(Object.entries(bridged).map(([name, handler]) => [name, wrap(handler)])),
    "turnCapture.boundary": ([boundary], { signal }) =>
      options.recordBoundary(boundary as TurnCaptureBoundary, signal),
    "endOfRun.slowStep": ([step]) => options.recordSlowEndOfRunStep(step as SlowEndOfRunStep),
    "turnGate.acquire": ([request], { signal }) =>
      options.turnGate.acquire(request as { sessionRef: SessionRef; messageId: string }, signal),
    "turnGate.release": ([sessionRef, messageId]) =>
      options.turnGate.release(sessionRef as SessionRef, messageId as string),
    openUrl: ([url]) => options.openUrl(url as string),
    "views.changed": ([runtime]) => options.views().replaceRuntime(runtime as never),
    "views.invalidated": ([target, generation]) =>
      options.views().invalidateRuntime(target as never, generation as string),
    "views.message": ([connectionId, message]) =>
      options.views().deliverFromRuntime(connectionId as string, message),
    "views.connectionError": ([connectionId, message]) =>
      options.views().connectionFailed(connectionId as string, message as string),
    "views.diagnostic": ([source, message]) =>
      options.onDiagnostic(source as string, message as string),
  };
}
