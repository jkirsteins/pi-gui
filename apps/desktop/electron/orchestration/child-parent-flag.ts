import type { ExtensionFlagValues, SessionRef } from "@pi-gui/session-driver";
import type { OrchestrationChildThread } from "../../contracts/desktop-state";
import {
  STARTED_BY_FLAG,
  TASK_KIND_FLAG,
  WORKFLOW_LEAD_FLAG,
} from "../../contracts/extension-flags";

export const PARENT_SESSION_FLAG = "pi-gui-parent-session";
export const LIFECYCLE_BUILTIN = "pi-gui-lifecycle";

/** The flag that tells a child thread's extensions its parent. Only the lifecycle built-in registers it. */
export function parentFlag(
  parentSessionId: string,
  isBuiltinEnabled: (name: string) => boolean,
): ExtensionFlagValues | undefined {
  return isBuiltinEnabled(LIFECYCLE_BUILTIN)
    ? { [PARENT_SESSION_FLAG]: parentSessionId }
    : undefined;
}

/** The flag that makes the lifecycle treat a thread as a workflow lead. Only pi-gui sets it, for a thread a workflow names. */
export function workflowLeadFlag(
  workflowSessionId: string,
  isBuiltinEnabled: (name: string) => boolean,
): ExtensionFlagValues | undefined {
  return isBuiltinEnabled(LIFECYCLE_BUILTIN)
    ? { [WORKFLOW_LEAD_FLAG]: workflowSessionId }
    : undefined;
}

/** The flag that starts a thread as a Plan task. Only the lifecycle built-in reads it. */
export function taskKindFlag(
  isBuiltinEnabled: (name: string) => boolean,
): ExtensionFlagValues | undefined {
  return isBuiltinEnabled(LIFECYCLE_BUILTIN) ? { [TASK_KIND_FLAG]: "plan" } : undefined;
}

/** The flag that lets the lifecycle take the lead from the first thread message. Only the lifecycle built-in reads it. */
export function startedByFlag(
  callerThreadId: string,
  isBuiltinEnabled: (name: string) => boolean,
): ExtensionFlagValues | undefined {
  return isBuiltinEnabled(LIFECYCLE_BUILTIN) ? { [STARTED_BY_FLAG]: callerThreadId } : undefined;
}

export function withoutWorkflowLeadFlag(
  flags: ExtensionFlagValues | undefined,
): ExtensionFlagValues | undefined {
  if (!flags) return undefined;
  const { [WORKFLOW_LEAD_FLAG]: _lead, ...rest } = flags;
  return Object.keys(rest).length > 0 ? rest : undefined;
}

/** The flags for opening a session: its saved flags plus the parent flag when it is a listed child, and the workflow lead flag when a workflow names it. */
export function flagsForOpening(
  ref: SessionRef,
  saved: ExtensionFlagValues | undefined,
  children: readonly Pick<
    OrchestrationChildThread,
    "childWorkspaceId" | "childSessionId" | "parentSessionId"
  >[],
  isBuiltinEnabled: (name: string) => boolean,
  workflowSessionOf: (ref: SessionRef) => string | undefined,
): ExtensionFlagValues | undefined {
  const link = children.find(
    (child) => child.childWorkspaceId === ref.workspaceId && child.childSessionId === ref.sessionId,
  );
  const parent = link ? parentFlag(link.parentSessionId, isBuiltinEnabled) : undefined;
  const workflowSession = workflowSessionOf(ref);
  const lead =
    workflowSession === undefined ? undefined : workflowLeadFlag(workflowSession, isBuiltinEnabled);
  const base = withoutWorkflowLeadFlag(saved);
  return parent || lead ? { ...base, ...parent, ...lead } : base;
}
