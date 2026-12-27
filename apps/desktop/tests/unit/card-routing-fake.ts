import type { SessionRef } from "@pi-gui/session-driver";
import {
  createEmptyDesktopAppState,
  type ChildThreadLink,
  type DesktopAppState,
  type WorkspaceRecord,
} from "../../contracts/desktop-state";
import type { LeadDecisionSettings } from "../../contracts/lead-decisions";
import { cardRoute } from "../../contracts/workflow-cards";
import { workflowView, type WorkflowRecord } from "../../contracts/workflows";
import type { WorkflowOwnerHost } from "../../electron/workflows/app-store-workflows";

export function session(id: string, title = id) {
  return {
    id,
    title,
    preview: "",
    status: "idle" as const,
    hasUnseenUpdate: false,
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

export function workspace(
  id: string,
  kind: "primary" | "worktree",
  sessions: ReturnType<typeof session>[],
): WorkspaceRecord {
  return {
    id,
    name: id,
    path: `/tmp/${id}`,
    lastOpenedAt: "2026-01-01T00:00:00.000Z",
    kind,
    isGitRepository: true,
    usesOpenSpec: kind === "worktree",
    ...(kind === "worktree" ? { rootWorkspaceId: "project" } : {}),
    sessions,
  };
}

/** The `openDialogThreads` and `cardRoute` of a fake host, routed by the real contract function. */
export function cardRoutingFake(input: {
  workflows: () => readonly WorkflowRecord[];
  openThreads: () => readonly SessionRef[];
  workspaces: () => readonly WorkspaceRecord[];
  links?: () => readonly ChildThreadLink[];
  settings?: () => LeadDecisionSettings | undefined;
}): Pick<WorkflowOwnerHost, "openDialogThreads" | "cardRoute"> {
  return {
    openDialogThreads: input.openThreads,
    cardRoute: (owner, dialog) =>
      cardRoute(
        {
          ...createEmptyDesktopAppState(),
          workspaces: [...input.workspaces()],
          childThreadLinks: [...(input.links?.() ?? [])],
          workflows: input.workflows().map(workflowView),
          ...(input.settings?.() ? { leadDecisions: input.settings()! } : {}),
        } as DesktopAppState,
        owner,
        dialog,
      ),
  };
}
