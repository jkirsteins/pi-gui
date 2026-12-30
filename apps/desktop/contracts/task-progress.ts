import type { SessionRecord, TaskProgressView, WorkspaceRecord } from "./desktop-state";

export interface TaskProgressRow {
  readonly id: string;
  readonly line: string;
  readonly short: string;
  /** The loop text, once, while the loop signal is on; else empty. */
  readonly loops: readonly string[];
}

/** One row for a lead thread with progress (never for the drag overlay), else none. */
export function taskProgressRows(
  session: Pick<SessionRecord, "id" | "taskProgress">,
  overlay: boolean,
): readonly TaskProgressRow[] {
  const progress = session.taskProgress;
  return !progress || overlay
    ? []
    : [
        {
          id: `task-progress-${session.id}`,
          line: progress.line,
          short: progress.short,
          loops: progress.loop ? [progress.loop] : [],
        },
      ];
}

/** The ids of the row's accessible descriptions, space separated; undefined when none. */
export function describedBy(
  workflowProgressId: string | undefined,
  rows: readonly TaskProgressRow[],
): string | undefined {
  const ids = [...(workflowProgressId ? [workflowProgressId] : []), ...rows.map((row) => row.id)];
  return ids.join(" ") || undefined;
}

/** Task progress of every lead, keyed `<workspaceId>:<sessionId>`. */
export function progressByLead(
  workspaces: readonly Pick<WorkspaceRecord, "id" | "sessions">[],
): Record<string, TaskProgressView> {
  return Object.fromEntries(
    workspaces.flatMap((workspace) =>
      workspace.sessions.flatMap((session) =>
        session.taskProgress ? [[`${workspace.id}:${session.id}`, session.taskProgress]] : [],
      ),
    ),
  );
}

export const PROGRESS_STATUS_CLASS = "workflow-board__status workflow-board__status--progress";
