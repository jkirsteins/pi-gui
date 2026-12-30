import type { SessionCatalogEntry } from "@pi-gui/catalogs";
import type { AppView, WorkspaceRecord } from "../../contracts/desktop-state";

export interface StartupSelection {
  readonly selectedWorkspaceId: string;
  readonly selectedSessionId: string;
  readonly activeView?: AppView;
}

/**
 * The preferred thread when it exists, even if archived (the user may have opened it from the
 * Archived section). Otherwise the first thread in the workspace that is not archived and not
 * waiting to be archived, or "".
 */
export function resolveSelectedSessionIdFromCatalog(
  workspaceId: string,
  preferredSessionId: string,
  sessions: readonly SessionCatalogEntry[],
  isPendingArchive: (sessionId: string) => boolean = () => false,
): string {
  const workspaceSessions = sessions.filter((session) => session.workspaceId === workspaceId);
  if (
    preferredSessionId &&
    workspaceSessions.some((session) => session.sessionRef.sessionId === preferredSessionId)
  ) {
    return preferredSessionId;
  }
  return (
    workspaceSessions.find(
      (session) => !session.archivedAt && !isPendingArchive(session.sessionRef.sessionId),
    )?.sessionRef.sessionId ?? ""
  );
}

/**
 * What to show at startup: the saved selection, unless the saved thread is archived. Then the
 * New thread screen of its project (the root project for a task worktree).
 */
export function startupSelection(
  saved: { readonly selectedWorkspaceId?: string; readonly selectedSessionId?: string },
  workspaces: readonly WorkspaceRecord[],
): StartupSelection {
  const selectedWorkspaceId = saved.selectedWorkspaceId ?? "";
  const selectedSessionId = saved.selectedSessionId ?? "";
  const workspace = workspaces.find((entry) => entry.id === selectedWorkspaceId);
  const archived = workspace?.sessions.some(
    (session) => session.id === selectedSessionId && session.archivedAt,
  );
  if (!workspace || !archived) {
    return { selectedWorkspaceId, selectedSessionId };
  }
  return {
    selectedWorkspaceId: workspace.rootWorkspaceId ?? workspace.id,
    selectedSessionId: "",
    activeView: "new-thread",
  };
}
