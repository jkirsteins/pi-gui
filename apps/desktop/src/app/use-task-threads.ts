import { useMemo, useRef } from "react";
import type {
  DesktopAppState,
  SessionRecord,
  WorkspaceRecord,
} from "../../contracts/desktop-state";
import { modelMark, type ModelMark } from "../features/threads/model-mark";
import { readOnlyEntryOf, taskThreadsOf } from "../../contracts/task-threads";
import {
  quietMark,
  sessionThreadKey,
  threadIndicator,
  type SidebarQuietMark,
  type ThreadIndicator,
  type ThreadSidebarModel,
} from "../../contracts/thread-groups";

interface SessionTarget {
  readonly workspaceId: string;
  readonly sessionId: string;
}

/** The pill row's props for the selected thread's task, and the sidebar's selection, which a worker or helper hands to its lead. */
export function useTaskThreads(
  snapshot: DesktopAppState | null | undefined,
  selectedWorkspace: WorkspaceRecord | undefined,
  selectedSession: SessionRecord | undefined,
  threadSidebarModel: ThreadSidebarModel | undefined,
) {
  /** Set by the app to its select action; the pills and the thread switcher call it. */
  const selectThreadRef = useRef<(target: SessionTarget) => void>(() => {});
  const taskThreads = useMemo(() => {
    if (!snapshot || !selectedWorkspace || !selectedSession) return undefined;
    const threads = taskThreadsOf(snapshot, {
      workspaceId: selectedWorkspace.id,
      sessionId: selectedSession.id,
    });
    return threads?.length ? threads : undefined;
  }, [snapshot, selectedWorkspace, selectedSession]);
  const readOnlyEntry = useMemo(
    () =>
      snapshot && selectedWorkspace && selectedSession
        ? readOnlyEntryOf(snapshot, {
            workspaceId: selectedWorkspace.id,
            sessionId: selectedSession.id,
          })
        : undefined,
    [snapshot, selectedWorkspace, selectedSession],
  );
  const sidebarSelected = useMemo(() => {
    const lead = taskThreads?.[0];
    if (!snapshot || !lead || lead.sessionId === selectedSession?.id) return undefined;
    const workspace = snapshot.workspaces.find((entry) => entry.id === lead.workspaceId);
    const session = workspace?.sessions.find((entry) => entry.id === lead.sessionId);
    return workspace && session ? { workspace, session } : undefined;
  }, [snapshot, taskThreads, selectedSession?.id]);
  const taskIndicators = useMemo(() => {
    const indicators = new Map<string, ThreadIndicator>();
    if (!taskThreads || !threadSidebarModel) return indicators;
    const entries = new Map(
      [...threadSidebarModel.recencyOrder, ...threadSidebarModel.archivedThreads].map(
        (entry) => [sessionThreadKey(entry), entry] as const,
      ),
    );
    for (const thread of taskThreads) {
      const key = `${thread.workspaceId}:${thread.sessionId}`;
      const entry = entries.get(key);
      indicators.set(key, entry ? threadIndicator({ ...entry, children: undefined }) : "none");
    }
    return indicators;
  }, [taskThreads, threadSidebarModel]);
  const taskQuietMarks = useMemo(() => {
    const marks = new Map<string, SidebarQuietMark>();
    if (!taskThreads || !threadSidebarModel) return marks;
    const entries = new Map(
      [...threadSidebarModel.recencyOrder, ...threadSidebarModel.archivedThreads].map(
        (entry) => [sessionThreadKey(entry), entry] as const,
      ),
    );
    for (const thread of taskThreads) {
      const key = `${thread.workspaceId}:${thread.sessionId}`;
      const entry = entries.get(key);
      const mark = entry ? quietMark({ ...entry, children: undefined }) : undefined;
      if (mark) marks.set(key, mark);
    }
    return marks;
  }, [taskThreads, threadSidebarModel]);
  const taskMarks = useMemo(() => {
    const marks = new Map<string, ModelMark>();
    for (const thread of taskThreads ?? []) {
      const session = snapshot?.workspaces
        .find((entry) => entry.id === thread.workspaceId)
        ?.sessions.find((entry) => entry.id === thread.sessionId);
      if (session)
        marks.set(
          `${thread.workspaceId}:${thread.sessionId}`,
          modelMark(session.config?.provider ?? session.modelProvider),
        );
    }
    return marks;
  }, [snapshot, taskThreads]);
  const taskMember =
    taskThreads !== undefined &&
    taskThreads.find((thread) => thread.sessionId === selectedSession?.id)?.role !== "lead";
  const worktreeRemoved = selectedWorkspace?.worktreeRemoved === true;
  return {
    selectThreadRef,
    threadFlags: { taskMember, worktreeRemoved },
    composer: {
      taskThreads,
      readOnlyEntry,
      worktreeRemoved,
      taskIndicators,
      taskQuietMarks,
      taskMarks,
      onSelectThread: (target: SessionTarget) => selectThreadRef.current(target),
    },
    sidebar: {
      selectedWorkspace: sidebarSelected?.workspace ?? selectedWorkspace,
      selectedSession: sidebarSelected?.session ?? selectedSession,
    },
  };
}
