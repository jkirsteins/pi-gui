import type { SessionRef } from "@pi-gui/session-driver";
import type { DesktopAppState } from "./desktop-state";
import { taskLeadOf } from "./task-threads";
import { workflowLeadOf } from "./workflow-cards";

type DecisionsControlState = Pick<DesktopAppState, "workspaces" | "childThreadLinks" | "workflows">;

/** A task lead (not a workflow subtask lead) and a workflow thread have a Decisions control. */
export function hasDecisionsControl(state: DecisionsControlState, ref: SessionRef): boolean {
  if (
    state.workflows.some((w) => w.workspaceId === ref.workspaceId && w.sessionId === ref.sessionId)
  )
    return true;
  const lead = taskLeadOf(state, ref);
  if (!lead || lead.workspaceId !== ref.workspaceId || lead.sessionId !== ref.sessionId)
    return false;
  return workflowLeadOf(state.workflows, ref) === undefined;
}
