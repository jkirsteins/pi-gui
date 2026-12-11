import { useCallback, useMemo, useRef, type MutableRefObject } from "react";
import type { DesktopAppState } from "../../../../contracts/desktop-state";

interface ThreadTarget {
  readonly workspaceId: string;
  readonly sessionId: string;
}

/** The `<workspaceId>:<sessionId>` ids of every thread that is not archived, and a way to open one. */
export function useOpenableThreads(
  snapshot: DesktopAppState | null | undefined,
  selectThreadRef: MutableRefObject<(target: ThreadTarget) => void>,
) {
  const keys = snapshot
    ? snapshot.workspaces
        .flatMap((workspace) =>
          workspace.sessions
            .filter((session) => !session.archivedAt)
            .map((session) => `${workspace.id}:${session.id}`),
        )
        .sort()
        .join("\n")
    : "";
  const openableThreadIds = useMemo(() => new Set(keys === "" ? [] : keys.split("\n")), [keys]);
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const openThread = useCallback(
    (threadId: string) => {
      for (const workspace of snapshotRef.current?.workspaces ?? []) {
        const session = workspace.sessions.find(
          (entry) => !entry.archivedAt && `${workspace.id}:${entry.id}` === threadId,
        );
        if (session) {
          selectThreadRef.current({ workspaceId: workspace.id, sessionId: session.id });
          return;
        }
      }
    },
    [selectThreadRef],
  );
  return { openableThreadIds, openThread };
}
