import { sessionKey } from "@pi-gui/session-driver";
import type { SessionDriverEvent, SessionRef, SessionSnapshot } from "@pi-gui/session-driver";
import type {
  DesktopAppState,
  SessionRecord,
  TranscriptMessage,
  WorkspaceRecord,
} from "../../contracts/desktop-state";
import { hasUnseenSessionUpdate, previewFromTranscript } from "../application/app-store-utils";
import { placeholderStageTag } from "./thread-title-constants";

export function applySessionEventState(
  state: DesktopAppState,
  event: SessionDriverEvent,
  transcriptCache: Map<string, readonly TranscriptMessage[]>,
  runningSinceBySession: Map<string, string>,
  lastViewedAtBySession: Map<string, string>,
): DesktopAppState {
  const key = sessionKey(event.sessionRef);
  // No clone: the cache follows immutable-write discipline (every mutation
  // replaces the array), so this reference is a stable snapshot. Cloning the
  // whole transcript here cost O(thread) allocations per session event.
  const transcript = transcriptCache.get(key) ?? [];
  const preview = previewFromTranscript(transcript);
  const lastViewedAt = lastViewedAtBySession.get(key);

  return {
    ...state,
    workspaces: state.workspaces.map((workspace) =>
      workspace.id === event.sessionRef.workspaceId
        ? {
            ...workspace,
            sessions: workspace.sessions.map((session) =>
              session.id === event.sessionRef.sessionId
                ? updateSessionRecord(session, {
                    snapshot: snapshotForEvent(event),
                    status: statusOfEvent(event) ?? session.status,
                    transcript,
                    preview,
                    runningSince: runningSinceBySession.get(key),
                    lastViewedAt,
                  })
                : session,
            ),
          }
        : workspace,
    ),
    revision: state.revision + 1,
  };
}

export function withLiveSessionStatus(
  workspaces: readonly WorkspaceRecord[],
  live: {
    readonly liveStatusOf: (key: string) => SessionRecord["status"] | undefined;
    readonly runningSinceBySession: ReadonlyMap<string, string>;
    readonly transcriptCache: ReadonlyMap<string, readonly TranscriptMessage[]>;
    readonly lastViewedAtBySession: ReadonlyMap<string, string>;
  },
): WorkspaceRecord[] {
  return workspaces.map((workspace) => {
    let changed = false;
    const sessions = workspace.sessions.map((session) => {
      const key = sessionKey({ workspaceId: workspace.id, sessionId: session.id });
      const status = live.liveStatusOf(key) ?? session.status;
      const runningSince = live.runningSinceBySession.get(key);
      if (status === session.status && runningSince === session.runningSince) return session;
      changed = true;
      return {
        ...session,
        status,
        runningSince,
        hasUnseenUpdate: hasUnseenSessionUpdate(
          status,
          session.updatedAt,
          live.lastViewedAtBySession.get(key),
          live.transcriptCache.get(key) ?? [],
        ),
      };
    });
    return changed ? { ...workspace, sessions } : workspace;
  });
}

export function updateSessionRecord(
  session: SessionRecord,
  options: {
    readonly snapshot?: Partial<
      Pick<SessionSnapshot, "title" | "updatedAt" | "archivedAt" | "preview" | "status" | "config">
    >;
    readonly status?: SessionRecord["status"];
    readonly transcript: readonly TranscriptMessage[];
    readonly preview: string | undefined;
    readonly runningSince: string | undefined;
    readonly lastViewedAt: string | undefined;
  },
): SessionRecord {
  const updatedAt = options.snapshot?.updatedAt ?? session.updatedAt;
  const nextStatus = options.status ?? options.snapshot?.status ?? session.status;
  const snapshotTitle = options.snapshot?.title;
  // Queued session events may predate a rename; the placeholder must not replace a resolved title.
  const title =
    placeholderStageTag(snapshotTitle) !== undefined &&
    placeholderStageTag(session.title) === undefined
      ? session.title
      : (snapshotTitle ?? session.title);
  return {
    ...session,
    title,
    updatedAt,
    lastViewedAt: options.lastViewedAt,
    archivedAt: options.snapshot?.archivedAt ?? session.archivedAt,
    preview: options.preview ?? options.snapshot?.preview ?? session.preview,
    status: nextStatus,
    runningSince: options.runningSince,
    hasUnseenUpdate: hasUnseenSessionUpdate(
      nextStatus,
      updatedAt,
      options.lastViewedAt,
      options.transcript,
    ),
    config: options.snapshot?.config ?? session.config,
  };
}

function snapshotForEvent(event: SessionDriverEvent) {
  switch (event.type) {
    case "sessionOpened":
    case "sessionUpdated":
    case "runCompleted":
      return event.snapshot;
    default:
      return undefined;
  }
}

export function statusOfEvent(event: SessionDriverEvent): SessionRecord["status"] | undefined {
  switch (event.type) {
    case "sessionOpened":
    case "sessionUpdated":
    case "runCompleted":
      return event.snapshot.status;
    case "runFailed":
      return "failed";
    case "sessionClosed":
      return "idle";
    default:
      return undefined;
  }
}

/** Stamps threads whose archive is saved; a record that already has the time keeps it. */
export function withArchivedSessions(
  workspaces: readonly WorkspaceRecord[],
  threads: readonly SessionRef[],
  archivedAt: string,
): WorkspaceRecord[] {
  const keys = new Set(threads.map(sessionKey));
  return workspaces.map((workspace) => ({
    ...workspace,
    sessions: workspace.sessions.map((session) =>
      !session.archivedAt &&
      keys.has(sessionKey({ workspaceId: workspace.id, sessionId: session.id }))
        ? { ...session, archivedAt }
        : session,
    ),
  }));
}
