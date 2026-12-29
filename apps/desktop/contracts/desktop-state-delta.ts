import type { DesktopAppState, SessionRecord, WorkspaceRecord } from "./desktop-state";

export const DESKTOP_STATE_RECORD_KEYS = [
  "worktreesByWorkspace",
  "runtimeByWorkspace",
  "sessionCommandsBySession",
  "sessionUsageBySession",
  "sessionExtensionUiBySession",
  "extensionCommandCompatibilityByWorkspace",
  "extensionFlagsByWorkspace",
  "extensionFlagsBySession",
  "lastViewedAtBySession",
  "lastInteractedAtBySession",
  "pinnedAtBySession",
  "mcpWaitsBySession",
] as const;
export type DesktopStateRecordKey = (typeof DESKTOP_STATE_RECORD_KEYS)[number];

export interface WorkspaceDelta {
  readonly id: string;
  /** The workspace's own fields; present when one changed or the workspace is new. */
  readonly header?: Omit<WorkspaceRecord, "sessions">;
  /** Thread ids in order; present when the order or the set of threads changed, or the workspace is new. */
  readonly sessionIds?: readonly string[];
  /** Threads that changed or were added. */
  readonly sessions?: readonly SessionRecord[];
}

export interface DesktopStateDelta {
  /** Top-level values replaced whole (not `workspaces`, not the record keys). */
  readonly set?: Partial<DesktopAppState>;
  /** Optional top-level keys that are gone. */
  readonly unset?: readonly (keyof DesktopAppState)[];
  readonly records?: Partial<
    Record<
      DesktopStateRecordKey,
      { readonly set: Readonly<Record<string, unknown>>; readonly remove: readonly string[] }
    >
  >;
  /** `ids` is present when the order or the set of workspaces changed. */
  readonly workspaces?: {
    readonly ids?: readonly string[];
    readonly changed: readonly WorkspaceDelta[];
  };
}

function splitWorkspace(workspace: WorkspaceRecord): {
  header: Omit<WorkspaceRecord, "sessions">;
  sessions: readonly SessionRecord[];
} {
  const { sessions, ...header } = workspace;
  return { header, sessions };
}

function applyWorkspaceDelta(
  base: WorkspaceRecord | undefined,
  delta: WorkspaceDelta,
): WorkspaceRecord {
  const baseParts = base ? splitWorkspace(base) : undefined;
  const header = delta.header ?? baseParts?.header;
  if (!header) {
    throw new Error(`Workspace change for ${delta.id} has no header and no base workspace`);
  }
  const baseSessions = new Map((baseParts?.sessions ?? []).map((session) => [session.id, session]));
  const changedSessions = new Map((delta.sessions ?? []).map((session) => [session.id, session]));
  const sessionIds = delta.sessionIds ?? baseParts?.sessions.map((session) => session.id) ?? [];
  const sessions = sessionIds.map((id) => {
    const session = changedSessions.get(id) ?? baseSessions.get(id);
    if (!session) {
      throw new Error(`Workspace change for ${delta.id} names unknown thread ${id}`);
    }
    return session;
  });
  return { ...header, sessions };
}

export function applyDesktopStateDelta(
  base: DesktopAppState,
  delta: DesktopStateDelta,
): DesktopAppState {
  const next: Record<string, unknown> = { ...base };
  if (delta.set) {
    Object.assign(next, delta.set);
  }
  for (const key of delta.unset ?? []) {
    delete next[key];
  }
  for (const key of Object.keys(delta.records ?? {}) as DesktopStateRecordKey[]) {
    const change = delta.records?.[key];
    if (!change) {
      continue;
    }
    const record: Record<string, unknown> = { ...(base[key] as Record<string, unknown>) };
    Object.assign(record, change.set);
    for (const entry of change.remove) {
      delete record[entry];
    }
    next[key] = record;
  }
  if (delta.workspaces) {
    const baseById = new Map(base.workspaces.map((workspace) => [workspace.id, workspace]));
    const changedById = new Map(delta.workspaces.changed.map((change) => [change.id, change]));
    const ids = delta.workspaces.ids ?? base.workspaces.map((workspace) => workspace.id);
    next.workspaces = ids.map((id) => {
      const change = changedById.get(id);
      const baseWorkspace = baseById.get(id);
      if (!change) {
        if (!baseWorkspace) {
          throw new Error(`State change names unknown workspace ${id}`);
        }
        return baseWorkspace;
      }
      return applyWorkspaceDelta(baseWorkspace, change);
    });
  }
  return next as unknown as DesktopAppState;
}
