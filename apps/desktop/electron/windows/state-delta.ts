import { isDeepStrictEqual } from "node:util";
import {
  DESKTOP_STATE_RECORD_KEYS,
  type DesktopStateDelta,
  type DesktopStateRecordKey,
  type WorkspaceDelta,
} from "../../contracts/desktop-state-delta";
import type {
  DesktopAppState,
  SessionRecord,
  WorkspaceRecord,
} from "../../contracts/desktop-state";

const RECORD_KEYS: ReadonlySet<string> = new Set(DESKTOP_STATE_RECORD_KEYS);

function same(a: unknown, b: unknown): boolean {
  return Object.is(a, b) || isDeepStrictEqual(a, b);
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

function diffWorkspace(
  previous: WorkspaceRecord | undefined,
  next: WorkspaceRecord,
): WorkspaceDelta | undefined {
  const { sessions: nextSessions, ...nextHeader } = next;
  if (!previous) {
    return {
      id: next.id,
      header: nextHeader,
      sessionIds: nextSessions.map((session) => session.id),
      sessions: nextSessions,
    };
  }
  if (previous === next) {
    return undefined;
  }
  const { sessions: previousSessions, ...previousHeader } = previous;
  const previousById = new Map(previousSessions.map((session) => [session.id, session]));
  const changedSessions: SessionRecord[] = [];
  for (const session of nextSessions) {
    if (!same(previousById.get(session.id), session)) {
      changedSessions.push(session);
    }
  }
  const nextIds = nextSessions.map((session) => session.id);
  const headerChanged = !same(previousHeader, nextHeader);
  const idsChanged = !sameIds(
    previousSessions.map((session) => session.id),
    nextIds,
  );
  if (!headerChanged && !idsChanged && changedSessions.length === 0) {
    return undefined;
  }
  return {
    id: next.id,
    ...(headerChanged ? { header: nextHeader } : {}),
    ...(idsChanged ? { sessionIds: nextIds } : {}),
    ...(changedSessions.length > 0 ? { sessions: changedSessions } : {}),
  };
}

export function diffDesktopState(
  previous: DesktopAppState,
  next: DesktopAppState,
): DesktopStateDelta | undefined {
  const prev = previous as unknown as Record<string, unknown>;
  const curr = next as unknown as Record<string, unknown>;
  const set: Record<string, unknown> = {};
  const unset: string[] = [];
  let hasSet = false;
  for (const key of Object.keys(curr)) {
    if (key === "workspaces" || RECORD_KEYS.has(key)) {
      continue;
    }
    if (!Object.hasOwn(prev, key) || !same(prev[key], curr[key])) {
      set[key] = curr[key];
      hasSet = true;
    }
  }
  for (const key of Object.keys(prev)) {
    if (key !== "workspaces" && !RECORD_KEYS.has(key) && !Object.hasOwn(curr, key)) {
      unset.push(key);
    }
  }

  const records: Partial<
    Record<DesktopStateRecordKey, { set: Record<string, unknown>; remove: string[] }>
  > = {};
  let hasRecords = false;
  for (const key of DESKTOP_STATE_RECORD_KEYS) {
    const before = previous[key] as Record<string, unknown>;
    const after = next[key] as Record<string, unknown>;
    if (before === after) {
      continue;
    }
    const entrySet: Record<string, unknown> = {};
    const remove: string[] = [];
    let changed = false;
    for (const entry of Object.keys(after)) {
      if (!Object.hasOwn(before, entry) || !same(before[entry], after[entry])) {
        entrySet[entry] = after[entry];
        changed = true;
      }
    }
    for (const entry of Object.keys(before)) {
      if (!Object.hasOwn(after, entry)) {
        remove.push(entry);
        changed = true;
      }
    }
    if (changed) {
      records[key] = { set: entrySet, remove };
      hasRecords = true;
    }
  }

  let workspaces: DesktopStateDelta["workspaces"];
  if (previous.workspaces !== next.workspaces) {
    const previousById = new Map(previous.workspaces.map((workspace) => [workspace.id, workspace]));
    const changed: WorkspaceDelta[] = [];
    for (const workspace of next.workspaces) {
      const change = diffWorkspace(previousById.get(workspace.id), workspace);
      if (change) {
        changed.push(change);
      }
    }
    const nextIds = next.workspaces.map((workspace) => workspace.id);
    const idsChanged = !sameIds(
      previous.workspaces.map((workspace) => workspace.id),
      nextIds,
    );
    if (idsChanged || changed.length > 0) {
      workspaces = { ...(idsChanged ? { ids: nextIds } : {}), changed };
    }
  }

  if (!hasSet && unset.length === 0 && !hasRecords && !workspaces) {
    return undefined;
  }
  return {
    ...(hasSet ? { set: set as Partial<DesktopAppState> } : {}),
    ...(unset.length > 0 ? { unset: unset as (keyof DesktopAppState)[] } : {}),
    ...(hasRecords ? { records } : {}),
    ...(workspaces ? { workspaces } : {}),
  };
}
