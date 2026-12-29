import { sessionKey, type SessionRef } from "@pi-gui/session-driver";

/**
 * The threads that are working: running and with no open dialog, in order. Any open dialog blocks
 * the thread's step, so a thread waiting on one is not working.
 */
export function workingThreadRefs(
  workspaces: readonly {
    readonly id: string;
    readonly sessions: readonly { readonly id: string; readonly status: string }[];
  }[],
  dialogsOf: (key: string) => readonly unknown[],
): SessionRef[] {
  return workspaces.flatMap((workspace) =>
    workspace.sessions
      .filter((session) => session.status === "running")
      .map((session) => ({ workspaceId: workspace.id, sessionId: session.id }))
      .filter((ref) => dialogsOf(sessionKey(ref)).length === 0),
  );
}
